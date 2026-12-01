"""Local dense embeddings (multilingual E5) with a disk cache for passage vectors."""

from __future__ import annotations

import hashlib
import threading
from collections.abc import Sequence
from pathlib import Path
from typing import TYPE_CHECKING, Protocol

import numpy as np
from numpy.typing import NDArray

if TYPE_CHECKING:
    from sentence_transformers import SentenceTransformer

Vectors = NDArray[np.float32]


class Embedder(Protocol):
    """Anything that turns passages and queries into L2-normalized vectors."""

    name: str

    def encode_passages(self, texts: Sequence[str]) -> Vectors: ...

    def encode_query(self, text: str) -> Vectors: ...


class E5Embedder:
    """sentence-transformers wrapper using the E5 'passage: ' / 'query: ' prefixes."""

    def __init__(self, model_name: str, query_cache_size: int = 1024) -> None:
        self.name = model_name
        self._model: SentenceTransformer | None = None
        self._query_cache: dict[str, Vectors] = {}
        self._query_cache_size = query_cache_size
        self._lock = threading.Lock()  # model loading and the query cache are shared

    def _load(self) -> SentenceTransformer:
        with self._lock:
            return self._load_unlocked()

    def _load_unlocked(self) -> SentenceTransformer:
        if self._model is None:
            from sentence_transformers import SentenceTransformer

            try:  # use the local Hugging Face cache without touching the network
                self._model = SentenceTransformer(self.name, device="cpu", local_files_only=True)
            except OSError:  # first run: download the model
                self._model = SentenceTransformer(self.name, device="cpu")
        return self._model

    def _encode(self, texts: list[str]) -> Vectors:
        vectors = self._load().encode(texts, normalize_embeddings=True, convert_to_numpy=True)
        return np.asarray(vectors, dtype=np.float32)

    def encode_passages(self, texts: Sequence[str]) -> Vectors:
        return self._encode([f"passage: {text}" for text in texts])

    def encode_query(self, text: str) -> Vectors:
        with self._lock:
            cached = self._query_cache.get(text)
        if cached is None:
            cached = self._encode([f"query: {text}"])[0]
            with self._lock:
                if len(self._query_cache) >= self._query_cache_size:
                    self._query_cache.pop(next(iter(self._query_cache)))
                self._query_cache[text] = cached
        return cached


def cached_passage_vectors(embedder: Embedder, texts: Sequence[str], cache_dir: Path) -> Vectors:
    """Encode passages once per (model, exact texts) and reuse the vectors from disk."""
    digest = hashlib.sha256("\x1f".join([embedder.name, *texts]).encode("utf-8")).hexdigest()
    path = cache_dir / "embeddings" / f"{digest[:32]}.npy"
    if path.is_file():
        vectors = np.load(path)
        if vectors.shape[0] == len(texts):
            return np.asarray(vectors, dtype=np.float32)

    vectors = embedder.encode_passages(texts)
    path.parent.mkdir(parents=True, exist_ok=True)
    np.save(path, vectors)
    return vectors
