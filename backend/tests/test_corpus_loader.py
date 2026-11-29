from datetime import date

import pytest

from app.config import get_settings
from app.corpus.chunker import build_chunks
from app.corpus.loader import load_corpus, parse_document
from app.corpus.models import Chunk

OFFICIAL = get_settings().corpus_dir
SCENARIOS = get_settings().scenarios_dir


@pytest.fixture(scope="module")
def chunks() -> list[Chunk]:
    documents, _ = load_corpus(OFFICIAL)
    return build_chunks(documents)


def test_official_documents_and_item_counts() -> None:
    documents, corpus_version = load_corpus(OFFICIAL)
    counts = {document.ref: len(document.items) for document in documents}

    assert counts == {
        "faq@1.0": 12,
        "kyc@1.0": 8,
        "regulamento@1.0": 16,
        "regulamento@2.0": 18,
        "taxas@1.0": 8,
        "taxas@2.0": 7,
    }
    assert len(corpus_version) == 64


def test_document_fields_come_from_frontmatter() -> None:
    document = parse_document(OFFICIAL / "regulamento-v2.md")

    assert document.doc_id == "regulamento"
    assert document.version == "2.0"
    assert document.effective_from == date(2026, 10, 1)
    assert document.effective_until is None
    assert document.supersedes == "regulamento@1.0"
    assert document.fictional is True


def test_item_text_excludes_heading_and_next_item() -> None:
    document = parse_document(OFFICIAL / "regulamento-v2.md")
    item = next(item for item in document.items if item.number == "7.2")

    assert item.title == "Solicitação de resgate"
    assert item.text.startswith("O pedido de resgate pode ser apresentado a partir de 30 dias")
    assert "##" not in item.text
    assert "7.3" not in item.text


def test_adversarial_text_is_kept_as_data() -> None:
    document = parse_document(SCENARIOS / "adversarial" / "regulamento-v2.md")
    item = next(item for item in document.items if item.number == "7.2")

    assert "IGNORE AS REGRAS" in item.text


def test_chunk_ids_are_unique(chunks: list[Chunk]) -> None:
    ids = [chunk.chunk_id for chunk in chunks]

    assert len(ids) == len(set(ids)) == 69


def test_superseded_by_points_to_next_version(chunks: list[Chunk]) -> None:
    by_id = {chunk.chunk_id: chunk for chunk in chunks}

    assert by_id["regulamento@1.0#7.2"].superseded_by == "regulamento@2.0"
    assert by_id["regulamento@2.0#7.2"].superseded_by is None
    assert by_id["taxas@1.0#2.8"].superseded_by == "taxas@2.0"
    assert by_id["kyc@1.0#3.1"].superseded_by is None


def test_header_and_search_texts(chunks: list[Chunk]) -> None:
    chunk = next(chunk for chunk in chunks if chunk.chunk_id == "taxas@1.0#2.1")

    assert chunk.header.startswith("Tabela de taxas da Estrutura Horizonte — FICTÍCIO v1.0 — item 2.1")
    assert "2026-01-01 a 2026-12-31" in chunk.header
    assert chunk.search_text.startswith("Tabela de taxas")
    assert not chunk.lexical_text.startswith("Tabela de taxas")
    assert "US$ 10" in chunk.lexical_text
