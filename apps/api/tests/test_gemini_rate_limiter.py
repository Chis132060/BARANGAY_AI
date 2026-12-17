"""Unit tests for Ate Sora Gemini rate limiting, per-user quotas, 429 cooldowns, and TTL caches."""
import pytest
from fastapi import HTTPException

from core import auth
from services.ai.error_classifier import classify_error
from services.ai.interfaces import AIErrorType
from services.ai.rate_limiter import (
    GeminiQuotaExceededError,
    TTLLRUCache,
    _SlidingBucket,
    cache_key,
    gemini_quota_guard,
)


def test_sliding_bucket_enforces_rpm_and_rpd_and_cooldown():
    bucket = _SlidingBucket(rpm=2, rpd=3, max_wait_seconds=0.0)
    bucket.acquire(allow_wait=False)
    bucket.acquire(allow_wait=False)
    with pytest.raises(GeminiQuotaExceededError) as exc:
        bucket.acquire(allow_wait=False)
    assert exc.value.retry_after_seconds >= 1
    snap = bucket.snapshot()
    assert snap["rpm_used"] == 2
    assert snap["rpm_remaining"] == 0
    assert snap["blocked_total"] == 1

    bucket.reset()
    bucket.record_upstream_429(cooldown_seconds=30.0)
    with pytest.raises(GeminiQuotaExceededError):
        bucket.acquire(allow_wait=False)
    assert bucket.snapshot()["cooldown_seconds_remaining"] >= 25


def test_ttl_lru_cache_hits_and_eviction():
    cache = TTLLRUCache(max_items=2, ttl_seconds=60.0)
    k1 = cache_key("tgl", "Ano ang benefits ng senior citizen?")
    k2 = cache_key("tgl", "   ano ang   benefits ng senior citizen? ")
    assert k1 == k2

    assert cache.get(k1) is None
    cache.set(k1, {"answer": "RA 9994"})
    assert cache.get(k2) == {"answer": "RA 9994"}

    cache.set(cache_key("a"), 1)
    cache.set(cache_key("b"), 2)  # evicts k1 (LRU)
    assert cache.get(k1) is None
    assert cache.stats()["hits"] == 1
    assert cache.stats()["misses"] == 2


@pytest.mark.asyncio
async def test_per_user_chat_quota_enforces_minute_and_hour_limits(monkeypatch):
    auth._chat_windows.clear()
    monkeypatch.setattr(auth, "CHAT_QUOTA_PER_MINUTE", 2)
    monkeypatch.setattr(auth, "CHAT_QUOTA_PER_HOUR", 5)
    monkeypatch.setattr(auth, "CHAT_QUOTA_PER_DAY", 10)

    uid = "00000000-0000-4000-8000-00000000cafe"
    await auth.enforce_chat_quota(uid)
    await auth.enforce_chat_quota(uid)
    with pytest.raises(HTTPException) as exc:
        await auth.enforce_chat_quota(uid)
    assert exc.value.status_code == 429
    assert int(exc.value.headers["Retry-After"]) >= 1
    auth._chat_windows.clear()


def test_error_classifier_distinguishes_503_from_content_policy():
    err = RuntimeError("Server error '503 Service Unavailable' for url 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent'")
    assert classify_error(err) == AIErrorType.SERVER_ERROR

    rpm_err = GeminiQuotaExceededError("Gemini per-minute quota limit (12 RPM) reached. Retry in 10s.")
    assert classify_error(rpm_err) == AIErrorType.RATE_LIMITED


def test_quota_guard_stats_shape():
    gemini_quota_guard.reset_all()
    stats = gemini_quota_guard.stats()
    assert set(stats.keys()) == {"gemini_chat", "gemini_embeddings", "embedding_cache", "response_cache"}
    assert stats["gemini_chat"]["rpm_limit"] >= 1
    assert stats["gemini_embeddings"]["rpm_limit"] >= 1
