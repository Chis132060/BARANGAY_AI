import time
import httpx

try:
    from langchain_google_genai import GoogleGenerativeAIEmbeddings
except (ImportError, OSError):
    GoogleGenerativeAIEmbeddings = None

from ..interfaces import EmbeddingProvider, EmbeddingRequest, EmbeddingResponse
from core.config import settings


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

        start = time.time()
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
            response.raise_for_status()
            embeddings = [item["values"] for item in response.json().get("embeddings", [])]
        latency = int((time.time() - start) * 1000)
        
        return EmbeddingResponse(
            embeddings=embeddings,
            provider=self.name,
            model=self._model,
            dimension=self.dimension,
            latency_ms=latency
        )
