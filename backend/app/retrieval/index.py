"""Corpus index: the single entry point for search, exact item lookup and document listing."""

from __future__ import annotations

from datetime import date
from pathlib import Path

from app.config import Settings, get_settings
from app.corpus.chunker import build_chunks
from app.corpus.loader import load_corpus
from app.corpus.models import Document
from app.retrieval.catalog import DocumentCatalog, DocumentSummary
from app.retrieval.embeddings import E5Embedder, Embedder, cached_passage_vectors
from app.retrieval.hybrid import HybridRetriever, RetrievedPassage, SearchMode
from app.retrieval.validity import status_at


class CorpusIndex:
    def __init__(
        self,
        documents: list[Document],
        corpus_version: str,
        retriever: HybridRetriever,
        top_n: int = 5,
    ) -> None:
        self.documents = documents
        self.corpus_version = corpus_version
        self.retriever = retriever
        self.top_n = top_n
        self._by_key = {
            (chunk.doc_id, chunk.version, chunk.item): chunk for chunk in retriever.chunks
        }

    def search(
        self,
        query: str,
        reference_date: date,
        top_n: int | None = None,
        include_history: bool = False,
        doc_id: str | None = None,
        mode: SearchMode = "hybrid",
    ) -> list[RetrievedPassage]:
        return self.retriever.search(
            query,
            reference_date,
            top_n=top_n or self.top_n,
            include_history=include_history,
            doc_id=doc_id,
            mode=mode,
        )

    def get_item(self, doc_id: str, item: str, reference_date: date) -> RetrievedPassage | None:
        """Return the version of the item in force on the date, or None if there is none."""
        for chunk in self.retriever.chunks:
            if (
                chunk.doc_id == doc_id
                and chunk.item == item
                and status_at(chunk, reference_date) == "effective"
            ):
                return RetrievedPassage.from_chunk(chunk, reference_date)
        return None

    def get_item_version(
        self, doc_id: str, version: str, item: str, reference_date: date
    ) -> RetrievedPassage | None:
        """Exactly this version of the item, whatever its status on the date (for display:
        the status says whether it is in force). None if it does not exist."""
        chunk = self._by_key.get((doc_id, version, item))
        return RetrievedPassage.from_chunk(chunk, reference_date) if chunk else None

    def get_document(self, doc_id: str, version: str) -> Document | None:
        return next(
            (d for d in self.documents if (d.doc_id, d.version) == (doc_id, version)), None
        )

    @property
    def catalog(self) -> DocumentCatalog:
        return DocumentCatalog(self.documents, self.corpus_version)

    def list_effective_documents(self, reference_date: date) -> list[DocumentSummary]:
        return self.catalog.list_documents(reference_date)

    def has_item(self, doc_id: str, version: str, item: str) -> bool:
        return (doc_id, version, item) in self._by_key


def build_index(
    corpus_dir: Path | None = None,
    embedder: Embedder | None = None,
    settings: Settings | None = None,
) -> CorpusIndex:
    settings = settings or get_settings()
    documents, corpus_version = load_corpus(corpus_dir or settings.corpus_dir)
    chunks = build_chunks(documents)
    embedder = embedder or E5Embedder(settings.embedding_model)
    vectors = cached_passage_vectors(
        embedder, [chunk.search_text for chunk in chunks], settings.cache_dir
    )
    retriever = HybridRetriever(
        chunks,
        embedder,
        vectors,
        candidates=settings.retrieval_candidates,
        rrf_k=settings.rrf_k,
    )
    return CorpusIndex(documents, corpus_version, retriever, top_n=settings.retrieval_top_n)
