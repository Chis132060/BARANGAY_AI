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
        if ChatGoogleGenerativeAI is not None:
            return super().generate(request, request_id)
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

        payload: Dict[str, Any] = {
            "contents": contents or [{"role": "user", "parts": [{"text": ""}]}],
            "generationConfig": {
                "temperature": request.temperature,
                "maxOutputTokens": request.max_tokens,
            },
        }
        if system_parts:
            payload["systemInstruction"] = {"parts": system_parts}

        start_time = time.time()
        response = httpx.post(
            f"https://generativelanguage.googleapis.com/v1beta/models/{settings.GEMINI_MODEL}:generateContent",
            headers={"x-goog-api-key": settings.GEMINI_API_KEY},
            json=payload,
            timeout=settings.AI_PROVIDER_TIMEOUT_MS / 1000.0,
        )
        response.raise_for_status()
        data = response.json()
        latency_ms = int((time.time() - start_time) * 1000)

        parts = data.get("candidates", [{}])[0].get("content", {}).get("parts", [])
        text_content = "".join(p.get("text", "") for p in parts if isinstance(p, dict))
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
