import time
import httpx

try:
    from langchain_google_genai import GoogleGenerativeAIEmbeddings
except (ImportError, OSError):
    GoogleGenerativeAIEmbeddings = None

from ..interfaces import EmbeddingProvider, EmbeddingRequest, EmbeddingResponse
from core.config import settings
from services.ai.rate_limiter import cache_key, gemini_quota_guard


class GeminiEmbeddingProvider(EmbeddingProvider):
    def __init__(self):
        self._name = "gemini"
        self._model = "gemini-embedding-2"
        self._dimension = 3072
        self._space_id = "gemini-embedding-2-v1"
        self._client = None
        if settings.GEMINI_API_KEY and GoogleGenerativeAIEmbeddings is not None:
            self._client = GoogleGenerativeAIEmbeddings(
                model=f"models/{self._model}",
                google_api_key=settings.GEMINI_API_KEY
            )

    @property
    def name(self) -> str:
        return self._name
        
    @property
    def space_id(self) -> str:
        return self._space_id
        
    @property
    def dimension(self) -> int:
        return self._dimension

    def is_available(self) -> bool:
        return bool(self._client is not None or settings.GEMINI_API_KEY)

    def embed(self, request: EmbeddingRequest) -> EmbeddingResponse:
        if not self.is_available():
            raise RuntimeError("Gemini Embedding Provider not configured.")

        # Reuse cached single-query embeddings to prevent burning Gemini quota on repeated resident questions.
        single_key = cache_key(self._space_id, request.texts[0]) if len(request.texts) == 1 else None
        if single_key:
            cached = gemini_quota_guard.embed_cache.get(single_key)
            if cached is not None:
                return EmbeddingResponse(
                    embeddings=[cached],
                    provider=self.name,
                    model=self._model,
                    dimension=self.dimension,
                    latency_ms=0,
                )

        gemini_quota_guard.embed_bucket.acquire(allow_wait=False)
        start = time.time()
        try:
            if self._client is not None:
                embeddings = self._client.embed_documents(request.texts)
            else:
                response = httpx.post(
                    f"https://generativelanguage.googleapis.com/v1beta/models/{self._model}:batchEmbedContents",
                    headers={"x-goog-api-key": settings.GEMINI_API_KEY},
                    json={
                        "requests": [
                            {"model": f"models/{self._model}", "content": {"parts": [{"text": text}]}, "outputDimensionality": self._dimension}
                            for text in request.texts
                        ]
                    },
                    timeout=30.0,
                )
                if response.status_code == 429:
                    retry_after = float(response.headers.get("Retry-After") or 60.0)
                    gemini_quota_guard.embed_bucket.record_upstream_429(retry_after)
                response.raise_for_status()
                embeddings = [item["values"] for item in response.json().get("embeddings", [])]
        except Exception as err:
            if "429" in str(err) or "too many requests" in str(err).lower() or "quota" in str(err).lower():
                gemini_quota_guard.embed_bucket.record_upstream_429(60.0)
            raise
        latency = int((time.time() - start) * 1000)
        if single_key and len(embeddings) == 1:
            gemini_quota_guard.embed_cache.set(single_key, embeddings[0])
        
        return EmbeddingResponse(
            embeddings=embeddings,
            provider=self.name,
            model=self._model,
            dimension=self.dimension,
            latency_ms=latency
        )
