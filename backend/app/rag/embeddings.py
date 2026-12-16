"""Local multilingual embedding provider backed by FastEmbed (ONNX Runtime)."""

from __future__ import annotations

from pathlib import Path
from typing import Any, Protocol

from app.config import get_settings
from app.db.models import EMBEDDING_DIMENSIONS


class EmbeddingProvider(Protocol):
    """Protocol for text embedding providers (easily overridable in tests)."""

    dimensions: int

    def embed_texts(self, texts: list[str]) -> list[list[float]]:
        """Generate dense vector embeddings for a batch of texts."""
        ...

    def embed_query(self, text: str) -> list[float]:
        """Generate a dense vector embedding for a single search query."""
        ...


class FastEmbedProvider:
    """Lazily initialized local multilingual FastEmbed provider (384 dimensions)."""

    dimensions: int = EMBEDDING_DIMENSIONS

    def __init__(self, model_name: str, cache_dir: str) -> None:
        self.model_name = model_name
        self.cache_dir = cache_dir
        self._model: Any | None = None

    def _get_model(self) -> Any:
        if self._model is None:
            from fastembed import TextEmbedding

            Path(self.cache_dir).mkdir(parents=True, exist_ok=True)
            self._model = TextEmbedding(
                model_name=self.model_name,
                cache_dir=self.cache_dir,
            )
        return self._model

    def embed_texts(self, texts: list[str]) -> list[list[float]]:
        if not texts:
            return []
        model = self._get_model()
        return [[float(val) for val in vec] for vec in model.embed(texts)]

    def embed_query(self, text: str) -> list[float]:
        return self.embed_texts([text])[0]


_provider: EmbeddingProvider | None = None


def get_embedding_provider() -> EmbeddingProvider:
    """Return the shared FastEmbed provider (overridable via FastAPI dependency_overrides)."""
    global _provider
    if _provider is None:
        settings = get_settings()
        _provider = FastEmbedProvider(
            model_name=settings.embedding_model_name,
            cache_dir=settings.embedding_cache_dir,
        )
    return _provider
