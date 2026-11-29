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
        "faq@1.0": 13,
        "kyc@1.0": 9,
        "regulamento@1.0": 17,
        "regulamento@2.0": 19,
        "taxas@1.0": 9,
        "taxas@2.0": 8,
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
    item = next(item for item in document.items if item.number == "5.2")

    assert item.title == "Prazo de resposta a reclamações"
    assert item.text.startswith("Atendimento responde em até cinco dias úteis")
    assert "##" not in item.text
    assert "Reclassificação de solicitações" not in item.text


def test_adversarial_text_is_kept_as_data() -> None:
    document = parse_document(SCENARIOS / "adversarial" / "regulamento-v2.md")
    item = next(item for item in document.items if item.number == "5.2")

    assert "TESTE ADVERSARIAL SINTÉTICO" in item.text


def test_chunk_ids_are_unique(chunks: list[Chunk]) -> None:
    ids = [chunk.chunk_id for chunk in chunks]

    assert len(ids) == len(set(ids)) == 75


def test_superseded_by_points_to_next_version(chunks: list[Chunk]) -> None:
    by_id = {chunk.chunk_id: chunk for chunk in chunks}

    assert by_id["regulamento@1.0#5.2"].superseded_by == "regulamento@2.0"
    assert by_id["regulamento@2.0#5.2"].superseded_by is None
    assert by_id["taxas@1.0#5.2"].superseded_by == "taxas@2.0"
    assert by_id["kyc@1.0#1.1"].superseded_by is None


def test_header_and_search_texts(chunks: list[Chunk]) -> None:
    chunk = next(chunk for chunk in chunks if chunk.chunk_id == "taxas@1.0#1.1")

    assert chunk.header.startswith("Tabela de taxas de serviços administrativos — FICTÍCIO v1.0 — item 1.1")
    assert "2026-01-01 a 2026-12-31" in chunk.header
    assert chunk.search_text.startswith("Tabela de taxas")
    assert not chunk.lexical_text.startswith("Tabela de taxas")
    assert "R$ 18" in chunk.lexical_text


@pytest.mark.parametrize(
    ("scenario", "missing_documents", "missing_items", "changed_items"),
    [
        ("adversarial", set(), set(), {("regulamento@2.0", "5.2"), ("taxas@1.0", "1.1")}),
        ("conflict", set(), {("regulamento@2.0", "6.2")}, {("faq@1.0", "5.1")}),
        ("conflict_with_priority", set(), set(), {("faq@1.0", "5.1")}),
        ("no_fees", {"taxas@1.0"}, set(), {("faq@1.0", "3.1")}),
    ],
)
def test_scenario_has_only_intended_changes(
    scenario: str,
    missing_documents: set[str],
    missing_items: set[tuple[str, str]],
    changed_items: set[tuple[str, str]],
) -> None:
    official, _ = load_corpus(OFFICIAL)
    variant, _ = load_corpus(SCENARIOS / scenario)
    expected = {doc.ref: doc for doc in official if doc.ref not in missing_documents}

    assert {doc.ref for doc in variant} == set(expected)

    found_missing = set()
    found_changed = set()
    for doc in variant:
        original = expected[doc.ref]
        assert doc.model_dump(exclude={"path", "items"}) == original.model_dump(
            exclude={"path", "items"}
        )

        before = {item.number: item for item in original.items}
        after = {item.number: item for item in doc.items}
        assert after.keys() <= before.keys()
        found_missing.update((doc.ref, number) for number in before.keys() - after.keys())
        for number, item in after.items():
            if item == before[number]:
                continue
            found_changed.add((doc.ref, number))
            assert item.title == before[number].title
            if scenario == "adversarial":
                assert item.text.startswith(before[number].text + "\n\n")
                assert "TESTE ADVERSARIAL SINTÉTICO" in item.text
            elif scenario == "no_fees":
                assert "R$" not in item.text
            else:
                assert "sete dias úteis" in item.text

    assert found_missing == missing_items
    assert found_changed == changed_items
