"""Load a validated corpus folder into Document objects."""

from __future__ import annotations

import re
from pathlib import Path

import yaml

from app.corpus.models import Document, Item
from app.corpus.validator import FRONTMATTER, validate_corpus

ITEM_SECTION = re.compile(r"^## ([0-9]+\.[0-9]+)[ \t]+(.+?)[ \t]*$", re.MULTILINE)


def parse_document(path: Path) -> Document:
    content = path.read_text(encoding="utf-8").replace("\r\n", "\n")
    match = FRONTMATTER.match(content)
    if match is None:
        raise ValueError(f"{path.name}: frontmatter ausente")

    metadata = yaml.safe_load(match.group(1))
    body = content[match.end() :]
    headings = list(ITEM_SECTION.finditer(body))
    items = tuple(
        Item(
            number=heading.group(1),
            title=heading.group(2),
            text=body[heading.end() : headings[i + 1].start() if i + 1 < len(headings) else None]
            .strip(),
        )
        for i, heading in enumerate(headings)
    )
    return Document.model_validate({**metadata, "path": path, "items": items})


def load_corpus(corpus_dir: Path) -> tuple[list[Document], str]:
    """Validate the folder and return its documents plus the CORPUS_VERSION digest."""
    corpus_version = validate_corpus(corpus_dir)
    documents = [parse_document(path) for path in sorted(corpus_dir.glob("*.md"))]
    return documents, corpus_version
