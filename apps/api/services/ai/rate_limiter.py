"""Multi-tier rate limiting, quota budgets, 429 cooldowns, and TTL caches to protect Gemini API quota."""
from collections import OrderedDict, deque
import hashlib
import os
import threading
import time
from typing import Any, Dict, Optional, Tuple


class GeminiQuotaExceededError(RuntimeError):
    """Raised when local Gemini RPM/RPD/TPM protection blocks a call to preserve quota."""

    def __init__(self, message: str, retry_after_seconds: int = 15):
        super().__init__(message)
        self.retry_after_seconds = max(1, int(retry_after_seconds))


class _SlidingBucket:
    def __init__(self, rpm: int, rpd: int, max_wait_seconds: float = 4.0):
        self.rpm = max(1, rpm)
        self.rpd = max(1, rpd)
        self.max_wait_seconds = max(0.0, max_wait_seconds)
        self._minute_hits: deque[float] = deque()
        self._day_hits: deque[float] = deque()
        self._cooldown_until: float = 0.0
        self._lock = threading.Lock()
        self.blocked_count = 0
        self.allowed_count = 0

    def _prune(self, now: float) -> None:
        minute_cutoff = now - 60.0
        day_cutoff = now - 86400.0
        while self._minute_hits and self._minute_hits[0] <= minute_cutoff:
            self._minute_hits.popleft()
        while self._day_hits and self._day_hits[0] <= day_cutoff:
            self._day_hits.popleft()

    def record_upstream_429(self, cooldown_seconds: float = 45.0) -> None:
        with self._lock:
            now = time.monotonic()
            self._cooldown_until = max(self._cooldown_until, now + max(5.0, cooldown_seconds))

    def acquire(self, allow_wait: bool = True) -> None:
        deadline = time.monotonic() + (self.max_wait_seconds if allow_wait else 0.0)
        while True:
            wait_for = 0.0
            with self._lock:
                now = time.monotonic()
                self._prune(now)
                if now < self._cooldown_until:
                    rem = int(self._cooldown_until - now) + 1
                    self.blocked_count += 1
                    raise GeminiQuotaExceededError(
                        f"Gemini provider is cooling down after upstream rate limit. Retry in {rem}s.",
                        retry_after_seconds=rem,
                    )
                if len(self._day_hits) >= self.rpd:
                    self.blocked_count += 1
                    raise GeminiQuotaExceededError(
                        "Daily Gemini request budget reached. Falling back or retry later.",
                        retry_after_seconds=300,
                    )
                if len(self._minute_hits) < self.rpm:
                    self._minute_hits.append(now)
                    self._day_hits.append(now)
                    self.allowed_count += 1
                    return
                oldest = self._minute_hits[0]
                wait_for = max(0.05, (oldest + 60.0) - now)
                if not allow_wait or (now + wait_for) > deadline:
                    self.blocked_count += 1
                    raise GeminiQuotaExceededError(
                        f"Gemini per-minute quota limit ({self.rpm} RPM) reached. Retry in {int(wait_for) + 1}s.",
                        retry_after_seconds=int(wait_for) + 1,
                    )
            time.sleep(min(wait_for, 0.5))

    def snapshot(self) -> Dict[str, Any]:
        with self._lock:
            now = time.monotonic()
            self._prune(now)
            return {
                "rpm_limit": self.rpm,
                "rpm_used": len(self._minute_hits),
                "rpm_remaining": max(0, self.rpm - len(self._minute_hits)),
                "rpd_limit": self.rpd,
                "rpd_used": len(self._day_hits),
                "rpd_remaining": max(0, self.rpd - len(self._day_hits)),
                "cooldown_seconds_remaining": max(0, int(self._cooldown_until - now)),
                "allowed_total": self.allowed_count,
                "blocked_total": self.blocked_count,
            }

    def reset(self) -> None:
        with self._lock:
            self._minute_hits.clear()
            self._day_hits.clear()
            self._cooldown_until = 0.0
            self.blocked_count = 0
            self.allowed_count = 0


class TTLLRUCache:
    """Thread-safe bounded LRU + TTL cache for query embeddings and public grounded answers."""

    def __init__(self, max_items: int = 300, ttl_seconds: float = 900.0):
        self.max_items = max(1, max_items)
        self.ttl_seconds = max(1.0, ttl_seconds)
        self._store: OrderedDict[str, Tuple[float, Any]] = OrderedDict()
        self._lock = threading.Lock()
        self.hits = 0
        self.misses = 0

    def get(self, key: str) -> Optional[Any]:
        now = time.monotonic()
        with self._lock:
            entry = self._store.get(key)
            if entry is None:
                self.misses += 1
                return None
            exp, value = entry
            if exp <= now:
                del self._store[key]
                self.misses += 1
                return None
            self._store.move_to_end(key)
            self.hits += 1
            return value

    def set(self, key: str, value: Any) -> None:
        exp = time.monotonic() + self.ttl_seconds
        with self._lock:
            self._store[key] = (exp, value)
            self._store.move_to_end(key)
            while len(self._store) > self.max_items:
                self._store.popitem(last=False)

    def clear(self) -> None:
        with self._lock:
            self._store.clear()
            self.hits = 0
            self.misses = 0

    def stats(self) -> Dict[str, Any]:
        with self._lock:
            total = self.hits + self.misses
            return {
                "size": len(self._store),
                "max_items": self.max_items,
                "ttl_seconds": int(self.ttl_seconds),
                "hits": self.hits,
                "misses": self.misses,
                "hit_rate_pct": round(100.0 * self.hits / total, 1) if total else 0.0,
            }


def cache_key(*parts: str) -> str:
    joined = "\x1f".join(" ".join((p or "").casefold().split()) for p in parts)
    return hashlib.sha256(joined.encode("utf-8")).hexdigest()


class GeminiQuotaGuard:
    """Centralized quota protection + caching singleton for Ate Sora."""

    def __init__(self):
        self.chat_bucket = _SlidingBucket(
            rpm=int(os.getenv("GEMINI_CHAT_RPM_LIMIT", "12")),
            rpd=int(os.getenv("GEMINI_CHAT_RPD_LIMIT", "1000")),
            max_wait_seconds=float(os.getenv("GEMINI_CHAT_MAX_WAIT_SECONDS", "3.0")),
        )
        self.embed_bucket = _SlidingBucket(
            rpm=int(os.getenv("GEMINI_EMBED_RPM_LIMIT", "60")),
            rpd=int(os.getenv("GEMINI_EMBED_RPD_LIMIT", "1500")),
            max_wait_seconds=0.0,
        )
        self.embed_cache = TTLLRUCache(
            max_items=int(os.getenv("GEMINI_EMBED_CACHE_MAX", "500")),
            ttl_seconds=float(os.getenv("GEMINI_EMBED_CACHE_TTL_SECONDS", "1800")),
        )
        self.response_cache = TTLLRUCache(
            max_items=int(os.getenv("SORA_RESPONSE_CACHE_MAX", "250")),
            ttl_seconds=float(os.getenv("SORA_RESPONSE_CACHE_TTL_SECONDS", "900")),
        )

    def stats(self) -> Dict[str, Any]:
        return {
            "gemini_chat": self.chat_bucket.snapshot(),
            "gemini_embeddings": self.embed_bucket.snapshot(),
            "embedding_cache": self.embed_cache.stats(),
            "response_cache": self.response_cache.stats(),
        }

    def reset_all(self) -> None:
        self.chat_bucket.reset()
        self.embed_bucket.reset()
        self.embed_cache.clear()
        self.response_cache.clear()


gemini_quota_guard = GeminiQuotaGuard()
