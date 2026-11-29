"""Output guard, citation part (phase 4). Phase 5 adds number and forbidden-promise checks.

A citation is accepted only if it points to a passage returned by a tool in this run, that
passage is in force on the reference date, the metadata matches, and the excerpt is a literal
(normalized) substring of the passage text.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass, field

from app.agent.schemas import Citation, ModelAnswer
from app.retrieval.hybrid import RetrievedPassage

MIN_EXCERPT_CHARS = 8


def normalize(text: str) -> str:
    text = unicodedata.normalize("NFKC", text).casefold()
    text = text.replace("“", '"').replace("”", '"').replace("’", "'")
    text = re.sub(r"[\s…]+", " ", text)
    return text.strip(" .;:,\"'")


@dataclass
class CitationCheck:
    valid: list[Citation] = field(default_factory=list)
    dropped: list[str] = field(default_factory=list)  # removed, answer can still stand
    blocking: list[str] = field(default_factory=list)  # answer cannot stand


def check_citations(answer: ModelAnswer, retrieved: dict[str, RetrievedPassage]) -> CitationCheck:
    check = CitationCheck()
    for citation in answer.citations:
        passage = retrieved.get(citation.chunk_id)
        label = citation.chunk_id
        if passage is None:
            check.blocking.append(f"{label}: trecho não devolvido pelas ferramentas nesta pergunta")
            continue
        if not passage.is_effective:
            check.blocking.append(f"{label}: versão não vigente na data ({passage.status})")
            continue
        if (citation.doc_id, citation.version, citation.item) != (
            passage.doc_id, passage.version, passage.item
        ):
            check.dropped.append(f"{label}: documento/versão/item não conferem com o chunk_id")
            continue
        excerpt = normalize(citation.excerpt)
        if len(excerpt) < MIN_EXCERPT_CHARS or excerpt not in normalize(passage.text):
            check.dropped.append(f"{label}: trecho citado não aparece literalmente no item")
            continue
        check.valid.append(citation)
    return check
