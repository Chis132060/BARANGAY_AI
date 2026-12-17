"""Supabase token verification and API authorization helpers."""

from typing import Any, Optional
import asyncio
import time
import os

import httpx
from fastapi import HTTPException, Header

from core.config import settings


async def verify_access_token(token: str) -> Optional[dict[str, Any]]:
    """Verify a bearer token with Supabase Auth and return its user record."""
    if not settings.SUPABASE_URL or not settings.SUPABASE_ANON_KEY:
        raise HTTPException(status_code=503, detail="Authentication is not configured")
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            response = await client.get(
                f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1/user",
                headers={"apikey": settings.SUPABASE_ANON_KEY, "Authorization": f"Bearer {token}"},
            )
        if response.status_code != 200:
            return None
        user = response.json()
        return user if isinstance(user, dict) and user.get("id") else None
    except httpx.HTTPError:
        raise HTTPException(status_code=503, detail="Unable to verify authentication")


async def authenticated_user(authorization: Optional[str]) -> Optional[dict[str, Any]]:
    if not authorization or not authorization.startswith("Bearer "):
        return None
    return await verify_access_token(authorization[7:].strip())


async def require_user(authorization: Optional[str]) -> dict[str, Any]:
    user = await authenticated_user(authorization)
    if not user:
        raise HTTPException(status_code=401, detail="Authentication required")
    return user


def require_document_manager(user_id: str, action: str = "create") -> str:
    """Authorize knowledge operations from the database, never token metadata."""
    if action not in {"create", "edit", "approve"}:
        raise HTTPException(status_code=403, detail="Invalid document action")
    if not settings.SUPABASE_SERVICE_KEY:
        raise HTTPException(status_code=503, detail="Authorization is not configured")
    try:
        from services.supabase_service import get_supabase_client
        db = get_supabase_client()
        result = db.table("users").select("role_id,role:roles(name)").eq("id",user_id).maybe_single().execute()
        account = result.data or {}
        role = account.get("role")
        if isinstance(role,list):
            role = role[0] if role else None
        name = role.get("name") if isinstance(role,dict) else None
        if name not in {"Super Admin","Barangay Captain","Secretary","Staff"}:
            raise HTTPException(status_code=403, detail="Document management permission required")
        rows = db.table("permissions").select(f"module,can_{action}").eq("role_id",account["role_id"]).in_("module",["documents","*"]).execute().data or []
        if not any(row.get(f"can_{action}") is True for row in rows):
            raise HTTPException(status_code=403, detail="Document management permission required")
        return name
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=503, detail="Unable to verify document permissions")


# Best-effort worker-local quota; production also needs a shared edge/Redis quota.
_voice_quota: dict[str, tuple[int, float]] = {}
_chat_windows: dict[str, dict[str, tuple[int, float]]] = {}
_voice_quota_lock = asyncio.Lock()
VOICE_WINDOW_SECONDS = 60
VOICE_QUOTA_PER_MINUTE = max(1, min(120, int(os.getenv("VOICE_QUOTA_PER_MINUTE", "12"))))
CHAT_QUOTA_PER_MINUTE = max(1, min(60, int(os.getenv("CHAT_QUOTA_PER_MINUTE", "8"))))
CHAT_QUOTA_PER_HOUR = max(1, min(600, int(os.getenv("CHAT_QUOTA_PER_HOUR", "40"))))
CHAT_QUOTA_PER_DAY = max(1, min(2000, int(os.getenv("CHAT_QUOTA_PER_DAY", "120"))))


async def require_chat_access(authorization: Optional[str]) -> dict[str, Any]:
    """Require a verified user and bound billable chat requests per worker."""
    user = await require_user(authorization)
    await enforce_chat_quota(user["id"])
    return user


async def enforce_chat_quota(user_id: str) -> None:
    """Limit billable chat per minute, hour, and day after auth and local safety handling."""
    now = time.monotonic()
    limits = (
        ("min", 60, CHAT_QUOTA_PER_MINUTE, "Chat usage limit reached. Sandali lang po — naabot na ang limit ng tanong kada minuto. Subukan ulit pagkalipas ng ilang segundo."),
        ("hour", 3600, CHAT_QUOTA_PER_HOUR, "Chat usage limit reached. Naabot na ang limit ng tanong kay Ate Sora para sa oras na ito. Pakisubukan muli mamaya."),
        ("day", 86400, CHAT_QUOTA_PER_DAY, "Chat usage limit reached. Naabot na ang daily chat limit mo kay Ate Sora para sa araw na ito. Bukas po ulit."),
    )
    async with _voice_quota_lock:
        if len(_chat_windows) > 10000:
            for uid, buckets in list(_chat_windows.items()):
                if all(exp <= now for _, exp in buckets.values()):
                    del _chat_windows[uid]
        user_buckets = _chat_windows.setdefault(user_id, {})
        for label, window_sec, limit, msg in limits:
            count, expiry = user_buckets.get(label, (0, now + window_sec))
            if expiry <= now:
                count, expiry = 0, now + window_sec
            if count >= limit:
                retry_after = max(1, int(expiry - now) + 1)
                raise HTTPException(
                    status_code=429,
                    detail=msg,
                    headers={"Retry-After": str(retry_after)},
                )
        for label, window_sec, _, _ in limits:
            count, expiry = user_buckets.get(label, (0, now + window_sec))
            if expiry <= now:
                count, expiry = 0, now + window_sec
            user_buckets[label] = (count + 1, expiry)


async def require_voice_access(authorization: Optional[str] = Header(default=None)) -> dict[str, Any]:
    """Require a valid token and bound costly voice requests per worker."""
    user = await require_user(authorization)
    now = time.monotonic()
    async with _voice_quota_lock:
        if len(_voice_quota) > 10000:
            for key, (_, expiry) in list(_voice_quota.items()):
                if expiry <= now:
                    del _voice_quota[key]
        count, expiry = _voice_quota.get(user["id"], (0, now + VOICE_WINDOW_SECONDS))
        if expiry <= now:
            count, expiry = 0, now + VOICE_WINDOW_SECONDS
        if count >= VOICE_QUOTA_PER_MINUTE:
            raise HTTPException(status_code=429, detail="Voice usage limit reached. Please try again shortly.")
        _voice_quota[user["id"]] = (count + 1, expiry)
    return user

