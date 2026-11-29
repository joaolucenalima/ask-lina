from pathlib import Path

import pytest

from app.corpus.validator import OFFICIAL_CORPUS, CorpusValidationError, validate_corpus

SCENARIOS = OFFICIAL_CORPUS.parent / "scenarios"

DOCUMENT = """---
doc_id: regulamento
title: Regulamento de teste — FICTÍCIO
version: "1.0"
effective_from: 2026-01-01
effective_until: 2026-09-30
supersedes: null
fictional: true
---

## 5.2 Solicitações

O prazo é 10 dias.
"""


def write_document(directory: Path, name: str = "regulamento-v1.md", content: str = DOCUMENT) -> Path:
    path = directory / name
    path.write_text(content, encoding="utf-8")
    return path


def test_valid_document_has_deterministic_version(tmp_path: Path) -> None:
    document = write_document(tmp_path)

    version = validate_corpus(tmp_path)
    assert version == validate_corpus(tmp_path)
    assert len(version) == 64

    document.write_text(DOCUMENT.replace("10 dias", "11 dias"), encoding="utf-8")
    assert validate_corpus(tmp_path) != version


def test_item_title_can_have_one_character(tmp_path: Path) -> None:
    write_document(tmp_path, content=DOCUMENT.replace("## 5.2 Solicitações", "## 5.2 A"))

    assert len(validate_corpus(tmp_path)) == 64


@pytest.mark.parametrize(
    ("content", "message"),
    [
        (DOCUMENT.replace("title:", "missing_title:"), "title"),
        (DOCUMENT.replace('version: "1.0"', "missing_version: 1"), "version"),
        (DOCUMENT.replace("effective_from:", "missing_start:"), "effective_from"),
        (DOCUMENT.replace("effective_until:", "missing_end:"), "effective_until"),
        (DOCUMENT.replace("2026-09-30", "2025-09-30"), "fim de vigência"),
        (DOCUMENT.replace("FICTÍCIO", "INTERNO"), "FICTÍCIO"),
        (DOCUMENT.replace("fictional: true", "fictional: false"), "FICTÍCIO"),
        (DOCUMENT.replace("## 5.2 Solicitações", "## Solicitações"), "item numerado"),
        (DOCUMENT.replace("## 5.2 Solicitações", "## 5.2 "), "item numerado"),
        (DOCUMENT.replace("## 5.2 Solicitações", "## 5.2"), "item numerado"),
        (DOCUMENT.replace("supersedes: null", "supersedes: []"), "supersedes"),
        (DOCUMENT.replace("2026-01-01", "2026-02-30"), "frontmatter YAML inválido"),
        (DOCUMENT.removeprefix("---\n"), "frontmatter"),
    ],
)
def test_invalid_document_is_rejected(tmp_path: Path, content: str, message: str) -> None:
    write_document(tmp_path, content=content)

    with pytest.raises(CorpusValidationError, match=message):
        validate_corpus(tmp_path)


def test_overlapping_versions_are_rejected_at_shared_boundary(tmp_path: Path) -> None:
    write_document(tmp_path)
    later = DOCUMENT.replace('version: "1.0"', 'version: "2.0"')
    later = later.replace("2026-01-01", "2026-09-30")
    later = later.replace("2026-09-30\nsupersedes", "2027-01-01\nsupersedes")
    write_document(tmp_path, "regulamento-v2.md", later)

    with pytest.raises(CorpusValidationError, match="vigências sobrepostas"):
        validate_corpus(tmp_path)


def test_open_ended_version_rejects_later_version(tmp_path: Path) -> None:
    write_document(tmp_path, content=DOCUMENT.replace("effective_until: 2026-09-30", "effective_until: null"))
    later = DOCUMENT.replace('version: "1.0"', 'version: "2.0"')
    later = later.replace("2026-01-01", "2027-01-01")
    later = later.replace("2026-09-30", "null")
    write_document(tmp_path, "regulamento-v2.md", later)

    with pytest.raises(CorpusValidationError, match="vigências sobrepostas"):
        validate_corpus(tmp_path)


def test_adjacent_versions_are_valid(tmp_path: Path) -> None:
    write_document(tmp_path)
    later = DOCUMENT.replace('version: "1.0"', 'version: "2.0"')
    later = later.replace("2026-01-01", "2026-10-01")
    later = later.replace("2026-09-30", "null")
    write_document(tmp_path, "regulamento-v2.md", later)

    assert len(validate_corpus(tmp_path)) == 64


def test_only_direct_markdown_files_affect_version(tmp_path: Path) -> None:
    write_document(tmp_path)
    version = validate_corpus(tmp_path)
    (tmp_path / "README.txt").write_text("ignored", encoding="utf-8")
    scenario = tmp_path / "scenarios"
    scenario.mkdir()
    write_document(scenario, content="invalid")

    assert validate_corpus(tmp_path) == version


def test_official_corpus_is_valid() -> None:
    assert len(validate_corpus(OFFICIAL_CORPUS)) == 64


@pytest.mark.parametrize("scenario", ["adversarial", "conflict", "conflict_with_priority", "no_fees"])
def test_scenario_corpora_are_valid_and_differ_from_official(scenario: str) -> None:
    version = validate_corpus(SCENARIOS / scenario)

    assert version != validate_corpus(OFFICIAL_CORPUS)


def test_empty_corpus_is_rejected(tmp_path: Path) -> None:
    with pytest.raises(CorpusValidationError, match="nenhum documento"):
        validate_corpus(tmp_path)
