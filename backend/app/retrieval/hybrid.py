"""Hybrid search: BM25 and dense rankings fused with Reciprocal Rank Fusion (RRF)."""

from __future__ import annotations

from collections.abc import Sequence
from datetime import date
from typing import Literal

import numpy as np
from pydantic import BaseModel

from app.corpus.models import Chunk
from app.retrieval.bm25 import BM25Index
from app.retrieval.embeddings import Embedder, Vectors
from app.retrieval.validity import Status, status_at

SearchMode = Literal["hybrid", "bm25", "dense"]


class RetrievedPassage(BaseModel):
    chunk_id: str
    doc_id: str
    doc_title: str
    version: str
    item: str
    title: str
    text: str
    header: str
    status: Status
    is_effective: bool
    effective_from: date
    effective_until: date | None
    superseded_by: str | None
    score: float | None = None

    @classmethod
    def from_chunk(cls, chunk: Chunk, reference_date: date, score: float | None = None) -> (
        RetrievedPassage
    ):
        status = status_at(chunk, reference_date)
        return cls(
            chunk_id=chunk.chunk_id,
            doc_id=chunk.doc_id,
            doc_title=chunk.doc_title,
            version=chunk.version,
            item=chunk.item,
            title=chunk.title,
            text=chunk.text,
            header=chunk.header,
            status=status,
            is_effective=status == "effective",
            effective_from=chunk.effective_from,
            effective_until=chunk.effective_until,
            superseded_by=chunk.superseded_by,
            score=score,
        )


def reciprocal_rank_fusion(rankings: Sequence[Sequence[int]], k: int) -> dict[int, float]:
    """Sum 1 / (k + rank) over every ranking a candidate appears in (rank starts at 1)."""
    scores: dict[int, float] = {}
    for ranking in rankings:
        for rank, candidate in enumerate(ranking, start=1):
            scores[candidate] = scores.get(candidate, 0.0) + 1.0 / (k + rank)
    return scores


class HybridRetriever:
    def __init__(
        self,
        chunks: Sequence[Chunk],
        embedder: Embedder,
        passage_vectors: Vectors,
        candidates: int = 20,
        rrf_k: int = 60,
    ) -> None:
        if len(passage_vectors) != len(chunks):
            raise ValueError("one passage vector per chunk is required")
        self.chunks = list(chunks)
        self._embedder = embedder
        self._vectors = passage_vectors
        self._bm25 = BM25Index([chunk.lexical_text for chunk in self.chunks])
        self._candidates = candidates
        self._rrf_k = rrf_k
        self._versions: dict[tuple[str, str], list[int]] = {}
        for index, chunk in enumerate(self.chunks):
            self._versions.setdefault((chunk.doc_id, chunk.item), []).append(index)

    def _scope(self, doc_id: str | None) -> list[int]:
        return [
            index
            for index, chunk in enumerate(self.chunks)
            if doc_id is None or chunk.doc_id == doc_id
        ]

    def _effective_counterpart(self, index: int, reference_date: date) -> int | None:
        """The version of the same (doc_id, item) in force on the date, if any."""
        chunk = self.chunks[index]
        return next(
            (
                candidate
                for candidate in self._versions[(chunk.doc_id, chunk.item)]
                if status_at(self.chunks[candidate], reference_date) == "effective"
            ),
            None,
        )

    def _resolve(self, ranking: list[int], reference_date: date, include_history: bool) -> (
        list[int]
    ):
        """Without history, replace every match by the effective version of the same item and
        drop items with no effective version (added later or removed). A question worded like
        an old or future version ("dez dias úteis", "R$ 22") still reaches the rule in force."""
        if include_history:
            return ranking[: self._candidates]
        resolved: list[int] = []
        for index in ranking:
            effective = self._effective_counterpart(index, reference_date)
            if effective is not None and effective not in resolved:
                resolved.append(effective)
        return resolved[: self._candidates]

    def _bm25_ranking(self, query: str, scope: list[int]) -> list[int]:
        scores = self._bm25.scores(query)
        return sorted((index for index in scope if scores[index] > 0), key=lambda i: -scores[i])

    def _dense_ranking(self, query: str, scope: list[int]) -> list[int]:
        if not scope:
            return []
        similarities = self._vectors[scope] @ self._embedder.encode_query(query)
        order = np.argsort(-similarities, kind="stable")
        return [scope[position] for position in order]

    def search(
        self,
        query: str,
        reference_date: date,
        top_n: int = 5,
        include_history: bool = False,
        doc_id: str | None = None,
        mode: SearchMode = "hybrid",
    ) -> list[RetrievedPassage]:
        scope = self._scope(doc_id)
        rankings = []
        if mode in ("hybrid", "bm25"):
            rankings.append(self._bm25_ranking(query, scope))
        if mode in ("hybrid", "dense"):
            rankings.append(self._dense_ranking(query, scope))
        rankings = [self._resolve(ranking, reference_date, include_history) for ranking in rankings]

        fused = reciprocal_rank_fusion(rankings, self._rrf_k)
        best = sorted(fused, key=lambda index: (-fused[index], index))[:top_n]
        return [
            RetrievedPassage.from_chunk(self.chunks[index], reference_date, round(fused[index], 6))
            for index in best
        ]
