"""Document catalog: versions, validity and full item text, with no embeddings.

It only needs the loaded corpus, so the documents endpoints work without the agent (and
without ANTHROPIC_API_KEY). Validity comes from `validity.status_at`, like everywhere else.
"""

from __future__ import annotations

from datetime import date
from pathlib import Path

from pydantic import BaseModel

from app.corpus.chunker import next_versions
from app.corpus.loader import load_corpus
from app.corpus.models import Document
from app.retrieval.validity import Status, status_at


class ItemTitle(BaseModel):
    item: str
    title: str


class DocumentSummary(BaseModel):
    doc_id: str
    title: str
    version: str
    effective_from: date
    effective_until: date | None
    items: list[str]
    status: Status
    is_effective: bool
    supersedes: str | None  # version this one replaces
    superseded_by: str | None  # version that replaces this one
    item_titles: list[ItemTitle]


class ItemText(BaseModel):
    item: str
    title: str
    text: str


class DocumentVersion(BaseModel):
    doc_id: str
    title: str
    version: str
    effective_from: date
    effective_until: date | None
    status: Status
    is_effective: bool
    supersedes: str | None
    superseded_by: str | None
    effective_version: str | None  # version of this document in force on the date, if any
    items: list[ItemText]


def _version_of(ref: str | None) -> str | None:
    """`regulamento@1.0` → `1.0`."""
    return ref.rpartition("@")[2] if ref else None


class DocumentCatalog:
    def __init__(self, documents: list[Document], corpus_version: str) -> None:
        self.documents = documents
        self.corpus_version = corpus_version
        self._next = next_versions(documents)

    @classmethod
    def from_dir(cls, corpus_dir: Path) -> DocumentCatalog:
        return cls(*load_corpus(corpus_dir))

    def _effective_version(self, doc_id: str, reference_date: date) -> str | None:
        return next(
            (
                d.version
                for d in self.documents
                if d.doc_id == doc_id and status_at(d, reference_date) == "effective"
            ),
            None,
        )

    def _summary(self, document: Document, reference_date: date) -> DocumentSummary:
        status = status_at(document, reference_date)
        return DocumentSummary(
            doc_id=document.doc_id,
            title=document.title,
            version=document.version,
            effective_from=document.effective_from,
            effective_until=document.effective_until,
            items=[item.number for item in document.items],
            status=status,
            is_effective=status == "effective",
            supersedes=_version_of(document.supersedes),
            superseded_by=_version_of(self._next[document.ref]),
            item_titles=[ItemTitle(item=i.number, title=i.title) for i in document.items],
        )

    def list_documents(
        self, reference_date: date, include_history: bool = False
    ) -> list[DocumentSummary]:
        summaries = [self._summary(document, reference_date) for document in self.documents]
        return summaries if include_history else [s for s in summaries if s.is_effective]

    def get_version(
        self, doc_id: str, version: str, reference_date: date
    ) -> DocumentVersion | None:
        document = next(
            (d for d in self.documents if (d.doc_id, d.version) == (doc_id, version)), None
        )
        if document is None:
            return None
        summary = self._summary(document, reference_date)
        return DocumentVersion(
            **summary.model_dump(exclude={"items", "item_titles"}),
            effective_version=self._effective_version(doc_id, reference_date),
            items=[ItemText(item=i.number, title=i.title, text=i.text) for i in document.items],
        )
