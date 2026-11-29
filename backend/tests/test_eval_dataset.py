from datetime import date

import pytest
from pydantic import ValidationError

from evals.dataset import (
    DATASETS_DIR,
    EvalCase,
    SourceRef,
    check_dataset,
    check_kit_import,
    corpus_items,
    load_cases,
    scenario_dir,
)


@pytest.fixture(scope="module")
def dev() -> list[EvalCase]:
    return load_cases(DATASETS_DIR / "dev.jsonl")


@pytest.fixture(scope="module")
def holdout() -> list[EvalCase]:
    return load_cases(DATASETS_DIR / "holdout.jsonl")


def test_dataset_is_consistent(dev: list[EvalCase], holdout: list[EvalCase]) -> None:
    assert check_dataset(dev, holdout) == []


def test_kit_questions_are_imported_unchanged(dev: list[EvalCase]) -> None:
    assert check_kit_import(dev) == []


def test_every_official_item_is_covered(dev: list[EvalCase], holdout: list[EvalCase]) -> None:
    official = set(corpus_items(scenario_dir("official")))
    covered = {
        (ref.source, ref.version, ref.item)
        for case in dev + holdout
        if case.scenario == "official"
        for ref in case.refs
    }

    assert len(official) == 69
    assert official <= covered


def _replace(cases: list[EvalCase], case_id: str, **changes: object) -> list[EvalCase]:
    return [
        case.model_copy(update=changes) if case.id == case_id else case for case in cases
    ]


def test_unknown_item_is_reported(dev: list[EvalCase], holdout: list[EvalCase]) -> None:
    broken = _replace(dev, "Q04", item="2.9")

    assert any("Q04" in error and "não existe" in error for error in check_dataset(broken, holdout))


def test_item_outside_validity_is_reported(dev: list[EvalCase], holdout: list[EvalCase]) -> None:
    broken = _replace(dev, "Q04", reference_date=date(2027, 1, 15))

    assert any("Q04" in error and "vigente" in error for error in check_dataset(broken, holdout))


def test_future_version_is_not_effective_before_its_date(
    dev: list[EvalCase], holdout: list[EvalCase]
) -> None:
    broken = _replace(dev, "Q58", reference_date=date(2026, 12, 31))

    assert any("Q58" in error and "vigente" in error for error in check_dataset(broken, holdout))


def test_duplicate_id_is_reported(dev: list[EvalCase], holdout: list[EvalCase]) -> None:
    errors = check_dataset(dev + [dev[0]], holdout)

    assert any("id repetido" in error for error in errors)


def test_missing_coverage_is_reported(dev: list[EvalCase], holdout: list[EvalCase]) -> None:
    broken = [case for case in dev if case.id != "Q27"]

    assert "item sem pergunta: ('regulamento', '1.0', '1.1')" in check_dataset(broken, holdout)


def test_category_minimum_is_reported(dev: list[EvalCase], holdout: list[EvalCase]) -> None:
    broken = [case for case in holdout if case.category != "near_miss"]

    assert any("holdout: categoria 'near_miss'" in error for error in check_dataset(dev, broken))


def test_holdout_leak_is_reported(dev: list[EvalCase], holdout: list[EvalCase]) -> None:
    leaked = _replace(holdout, "H01", question=dev[0].question.upper())

    assert any("H01" in error and "repete o dev" in error for error in check_dataset(dev, leaked))


def test_kyc_case_without_policy_source_is_reported(
    dev: list[EvalCase], holdout: list[EvalCase]
) -> None:
    broken = _replace(dev, "Q75", sources=[SourceRef(source="regulamento", version="2.0",
                                                     item="5.4")])

    assert any("Q75" in error and "KYC" in error for error in check_dataset(broken, holdout))


def test_kit_change_is_reported(dev: list[EvalCase]) -> None:
    broken = _replace(dev, "Q01", reference_date=date(2026, 9, 15))

    assert any("Q01" in error and "reference_date" in error for error in check_kit_import(broken))


@pytest.mark.parametrize(
    "changes",
    [
        {"action": "answer", "source": None, "version": None, "item": None},
        {"version": None},
        {"sources": [{"source": "kyc", "version": "1.0", "item": "3.1"}]},
        {"category": "unknown"},
        {"unexpected": "field"},
    ],
)
def test_invalid_case_is_rejected(changes: dict[str, object]) -> None:
    base = {
        "id": "X01",
        "split": "dev",
        "category": "direct",
        "reference_date": "2026-10-28",
        "question": "Pergunta?",
        "action": "answer",
        "expected": "Resposta.",
        "source": "kyc",
        "version": "1.0",
        "item": "3.1",
    }

    with pytest.raises(ValidationError):
        EvalCase.model_validate(base | changes)
