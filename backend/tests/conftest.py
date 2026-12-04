import hashlib
from collections.abc import Sequence

import fakeredis
import numpy as np
import pytest

from app.agent.memory import ConversationMemory
from app.config import Settings
from app.retrieval.bm25 import tokenize
from app.retrieval.embeddings import Vectors


class FakeEmbedder:
    """Deterministic hashed bag-of-stems; no model download. Counts passage encodings."""

    name = "fake-embedder"

    def __init__(self, dimensions: int = 256) -> None:
        self.dimensions = dimensions
        self.passage_calls = 0

    def _vector(self, text: str) -> Vectors:
        vector = np.zeros(self.dimensions, dtype=np.float32)
        for token in tokenize(text):
            digest = hashlib.md5(token.encode("utf-8")).digest()
            vector[int.from_bytes(digest[:4], "big") % self.dimensions] += 1.0
        norm = np.linalg.norm(vector)
        return vector / norm if norm else vector

    def encode_passages(self, texts: Sequence[str]) -> Vectors:
        self.passage_calls += 1
        return np.stack([self._vector(text) for text in texts])

    def encode_query(self, text: str) -> Vectors:
        return self._vector(text)


@pytest.fixture
def fake_embedder() -> FakeEmbedder:
    return FakeEmbedder()


@pytest.fixture(autouse=True)
def fake_redis(monkeypatch: pytest.MonkeyPatch) -> fakeredis.FakeRedis:
    """Every test gets its own in-memory Redis: conversations never touch a real server."""
    client = fakeredis.FakeRedis(server=fakeredis.FakeServer(), decode_responses=True)

    def from_settings(cls: type[ConversationMemory], settings: Settings) -> ConversationMemory:
        return cls(client, settings.redis_prefix, settings.memory_retention_days)

    monkeypatch.setattr(ConversationMemory, "from_settings", classmethod(from_settings))
    return client
