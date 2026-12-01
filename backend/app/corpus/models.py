"""Data models for corpus documents, their numbered items and searchable chunks."""

from __future__ import annotations

from datetime import date
from pathlib import Path

from pydantic import BaseModel, ConfigDict


def describe_validity(effective_from: date, effective_until: date | None) -> str:
    """Validity window in Portuguese, e.g. 'vigente desde 2026-10-01'."""
    if effective_until is None:
        return f"vigente desde {effective_from.isoformat()}"
    return f"vigência de {effective_from.isoformat()} a {effective_until.isoformat()}"


class Item(BaseModel):
    """A numbered item (`## N.N Title`) as written in a document."""

    model_config = ConfigDict(frozen=True)

    number: str
    title: str
    text: str


class Document(BaseModel):
    """A corpus document. Field names match the frontmatter keys one to one."""

    model_config = ConfigDict(frozen=True)

    doc_id: str
    title: str
    version: str
    effective_from: date
    effective_until: date | None
    supersedes: str | None
    fictional: bool
    path: Path
    items: tuple[Item, ...]

    @property
    def ref(self) -> str:
        return f"{self.doc_id}@{self.version}"


class Chunk(BaseModel):
    """One searchable unit: exactly one item of one document version."""

    model_config = ConfigDict(frozen=True)

    chunk_id: str  # "<doc_id>@<version>#<item>"
    doc_id: str
    doc_title: str
    version: str
    item: str
    title: str
    text: str
    effective_from: date
    effective_until: date | None
    superseded_by: str | None  # "<doc_id>@<version>" of the next version, if any

    @property
    def header(self) -> str:
        """Context line shown to the model next to the item text."""
        return (
            f"{self.doc_title} v{self.version} — item {self.item} {self.title} — "
            f"{describe_validity(self.effective_from, self.effective_until)}"
        )

    @property
    def search_text(self) -> str:
        """Text for the dense embeddings (dates left out to avoid numeric noise)."""
        return f"{self.doc_title} — item {self.item} {self.title}\n{self.text}"

    @property
    def lexical_text(self) -> str:
        """Text for BM25: without the document title, which repeats in every item of the
        document and would only dilute term weights."""
        return f"{self.title}\n{self.text}"
