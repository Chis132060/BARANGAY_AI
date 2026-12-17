import time
from typing import Any, Dict, List

import httpx
from langchain_core.messages import AIMessage, SystemMessage

try:
    from langchain_google_genai import ChatGoogleGenerativeAI
except (ImportError, OSError):
    ChatGoogleGenerativeAI = None

from core.config import settings
from services.ai.interfaces import AIRequest, AIResponse
from services.ai.providers.base_provider import BaseLangchainProvider
from services.ai.rate_limiter import gemini_quota_guard


class GeminiProvider(BaseLangchainProvider):
    @property
    def name(self) -> str:
        return "gemini"

    def is_available(self) -> bool:
        return bool(settings.GEMINI_API_KEY)

    def _get_model(self, request: AIRequest):
        if ChatGoogleGenerativeAI is None:
            raise RuntimeError("LangChain gRPC client unavailable; use REST transport.")
        return ChatGoogleGenerativeAI(
            model=settings.GEMINI_MODEL,
            google_api_key=settings.GEMINI_API_KEY,
            temperature=request.temperature,
            max_output_tokens=request.max_tokens,
            timeout=settings.AI_PROVIDER_TIMEOUT_MS / 1000.0,
            max_retries=0,
        )

    def generate(self, request: AIRequest, request_id: str) -> AIResponse:
        if not settings.GEMINI_API_KEY:
            raise RuntimeError("GEMINI_API_KEY is not configured.")

        system_parts: List[Dict[str, str]] = []
        contents: List[Dict[str, Any]] = []
        for msg in request.messages:
            text = str(msg.content)
            if isinstance(msg, SystemMessage):
                system_parts.append({"text": text})
            else:
                role = "model" if isinstance(msg, AIMessage) else "user"
                contents.append({"role": role, "parts": [{"text": text}]})

        generation_config: Dict[str, Any] = {
            "temperature": request.temperature,
            "maxOutputTokens": max(request.max_tokens, 4096),
            "thinkingConfig": {"thinkingLevel": "MINIMAL"},
        }
        if isinstance(request.response_format, dict) and request.response_format.get("type") == "json_object":
            generation_config["responseMimeType"] = "application/json"

        payload: Dict[str, Any] = {
            "contents": contents or [{"role": "user", "parts": [{"text": ""}]}],
            "generationConfig": generation_config,
        }
        if system_parts:
            payload["systemInstruction"] = {"parts": system_parts}

        gemini_quota_guard.chat_bucket.acquire(allow_wait=True)
        start_time = time.time()
        response = httpx.post(
            f"https://generativelanguage.googleapis.com/v1beta/models/{settings.GEMINI_MODEL}:generateContent",
            headers={"x-goog-api-key": settings.GEMINI_API_KEY},
            json=payload,
            timeout=max(settings.AI_PROVIDER_TIMEOUT_MS / 1000.0, 25.0),
        )
        if response.status_code == 429:
            retry_after = float(response.headers.get("Retry-After") or 30.0)
            gemini_quota_guard.chat_bucket.record_upstream_429(retry_after)
        response.raise_for_status()
        data = response.json()
        latency_ms = int((time.time() - start_time) * 1000)

        candidates = data.get("candidates") or []
        first_cand = candidates[0] if candidates and isinstance(candidates[0], dict) else {}
        finish_reason = first_cand.get("finishReason")
        parts = first_cand.get("content", {}).get("parts", [])
        text_content = "".join(
            p.get("text", "")
            for p in parts
            if isinstance(p, dict) and not p.get("thought")
        )
        if not text_content:
            text_content = "".join(p.get("text", "") for p in parts if isinstance(p, dict))
        if not text_content.strip():
            block_reason = (data.get("promptFeedback") or {}).get("blockReason")
            raise RuntimeError(
                f"Gemini returned empty output (finishReason={finish_reason}, blockReason={block_reason})"
            )
        meta = data.get("usageMetadata") or {}
        prompt_tokens = meta.get("promptTokenCount")
        completion_tokens = meta.get("candidatesTokenCount")
        usage = None
        if isinstance(prompt_tokens, int) and isinstance(completion_tokens, int):
            usage = {
                "inputTokens": prompt_tokens,
                "outputTokens": completion_tokens,
                "totalTokens": prompt_tokens + completion_tokens,
            }

        return AIResponse(
            content=text_content,
            provider=self.name,
            model=settings.GEMINI_MODEL,
            latency_ms=latency_ms,
            request_id=request_id,
            usage=usage,
        )
