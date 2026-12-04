"""Turn documents into one chunk per numbered item."""

from __future__ import annotations

from collections import defaultdict

from app.corpus.models import Chunk, Document


def next_versions(documents: list[Document]) -> dict[str, str | None]:
    """`<doc_id>@<version>` of each document → ref of the next version of the same document."""
    versions: dict[str, list[Document]] = defaultdict(list)
    for document in documents:
        versions[document.doc_id].append(document)

    next_version: dict[str, str | None] = {}
    for group in versions.values():
        group.sort(key=lambda document: document.effective_from)
        for current, following in zip(group, [*group[1:], None], strict=True):
            next_version[current.ref] = following.ref if following else None
    return next_version


def build_chunks(documents: list[Document]) -> list[Chunk]:
    next_version = next_versions(documents)
    return [
        Chunk(
            chunk_id=f"{document.ref}#{item.number}",
            doc_id=document.doc_id,
            doc_title=document.title,
            version=document.version,
            item=item.number,
            title=item.title,
            text=item.text,
            effective_from=document.effective_from,
            effective_until=document.effective_until,
            superseded_by=next_version[document.ref],
        )
        for document in documents
        for item in document.items
    ]
