"""Evaluation dataset schema, loading and consistency checks.

Run from the repository root:
    uv run --project backend python -m evals.dataset
"""

from __future__ import annotations

import json
import re
import unicodedata
from collections import Counter
from datetime import date
from pathlib import Path
from typing import Literal, get_args

import yaml
from pydantic import BaseModel, ConfigDict, ValidationError, model_validator

ROOT = Path(__file__).resolve().parents[1]
DATASETS_DIR = ROOT / "evals" / "datasets"
CORPUS_DIR = ROOT / "corpus"
CLIENTS_DIR = ROOT / "fictional_data" / "clients"
KIT_ANSWER_KEY = ROOT / "07-kit" / "07" / "perguntas-gabarito.json"

Split = Literal["dev", "holdout"]
Scenario = Literal["official", "adversarial", "conflict", "no_fees"]
Action = Literal["answer", "abstain_and_escalate", "keep_sources"]
Category = Literal[
    "direct",
    "calculation",
    "changed_between_versions",
    "unchanged_between_versions",
    "added_in_new_version",
    "removed_in_new_version",
    "old_document",
    "future_document",
    "cross_reference",
    "near_miss",
    "conflict_with_priority",
    "conflict_without_priority",
    "missing",
    "kyc_checklist",
    "user_injection",
    "document_injection",
    "source_removed",
    "out_of_scope",
]

MIN_DEV_PER_CATEGORY = 2
MIN_HOLDOUT_PER_CATEGORY = 1

# Example questions from the challenge statement that must be in the dataset verbatim.
REQUIRED_QUESTIONS = (
    "Posso solicitar resgate com 20 dias?",
    "A taxa está em reais ou dólares?",
    "Que documento falta no meu cadastro?",
    "Quanto vou pagar de imposto de renda?",
)

KIT_ACTIONS: dict[str, Action] = {
    "responder": "answer",
    "abster_e_encaminhar": "abstain_and_escalate",
    "manter_fontes": "keep_sources",
}

FRONTMATTER = re.compile(r"\A---\r?\n(.*?)\r?\n---\r?\n", re.DOTALL)
ITEM_HEADING = re.compile(r"^## ([0-9]+\.[0-9]+)[ \t]", re.MULTILINE)


class SourceRef(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    source: str
    version: str
    item: str


class EvalCase(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    split: Split
    category: Category
    scenario: Scenario = "official"
    reference_date: date
    question: str
    action: Action
    expected: str
    source: str | None = None
    version: str | None = None
    item: str | None = None
    sources: list[SourceRef] | None = None
    client_id: str | None = None

    @model_validator(mode="after")
    def _check_refs(self) -> EvalCase:
        single = (self.source, self.version, self.item)
        if any(value is not None for value in single) and not all(
            value is not None for value in single
        ):
            raise ValueError("source, version and item must be all set or all null")
        if self.sources is not None and self.source is not None:
            raise ValueError("use either source/version/item or sources, not both")
        if self.sources is not None and not self.sources:
            raise ValueError("sources must not be empty")
        if self.action != "abstain_and_escalate" and not self.refs:
            raise ValueError(f"action '{self.action}' requires at least one source")
        if not self.question.strip() or not self.expected.strip():
            raise ValueError("question and expected must not be empty")
        return self

    @property
    def refs(self) -> list[SourceRef]:
        if self.sources is not None:
            return list(self.sources)
        if self.source is not None and self.version is not None and self.item is not None:
            return [SourceRef(source=self.source, version=self.version, item=self.item)]
        return []


ItemKey = tuple[str, str, str]  # (doc_id, version, item)
Validity = tuple[date, date | None]


def load_cases(path: Path) -> list[EvalCase]:
    """Load a JSONL dataset, raising ValueError with the line number on bad input."""
    cases: list[EvalCase] = []
    for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
        if not line.strip():
            continue
        try:
            cases.append(EvalCase.model_validate(json.loads(line)))
        except (json.JSONDecodeError, ValidationError) as error:
            raise ValueError(f"{path.name}:{number}: {error}") from error
    return cases


def scenario_dir(scenario: Scenario) -> Path:
    if scenario == "official":
        return CORPUS_DIR / "official"
    return CORPUS_DIR / "scenarios" / scenario


def corpus_items(directory: Path) -> dict[ItemKey, Validity]:
    """Map every (doc_id, version, item) of a corpus folder to its validity window."""
    items: dict[ItemKey, Validity] = {}
    for path in sorted(directory.glob("*.md")):
        content = path.read_text(encoding="utf-8")
        match = FRONTMATTER.match(content)
        if match is None:
            raise ValueError(f"{path}: frontmatter ausente")
        meta = yaml.safe_load(match.group(1))
        validity: Validity = (meta["effective_from"], meta["effective_until"])
        for item in ITEM_HEADING.findall(content[match.end() :]):
            items[(meta["doc_id"], str(meta["version"]), item)] = validity
    return items


def _normalize(text: str) -> str:
    text = unicodedata.normalize("NFKD", text.casefold())
    text = "".join(char for char in text if not unicodedata.combining(char))
    return re.sub(r"[^a-z0-9]+", " ", text).strip()


def _is_effective(validity: Validity, day: date) -> bool:
    start, end = validity
    return start <= day and (end is None or day <= end)


def check_dataset(
    dev: list[EvalCase],
    holdout: list[EvalCase],
    corpora: dict[Scenario, dict[ItemKey, Validity]] | None = None,
    clients_dir: Path = CLIENTS_DIR,
) -> list[str]:
    """Return every consistency problem found; an empty list means the dataset is valid."""
    if corpora is None:
        corpora = {scenario: corpus_items(scenario_dir(scenario)) for scenario in get_args(Scenario)}

    errors: list[str] = []
    cases = dev + holdout

    for split, group in (("dev", dev), ("holdout", holdout)):
        errors += [f"{case.id}: split '{case.split}' no arquivo {split}" for case in group
                   if case.split != split]

    for case_id, count in Counter(case.id for case in cases).items():
        if count > 1:
            errors.append(f"{case_id}: id repetido ({count}x)")

    for case in cases:
        items = corpora[case.scenario]
        for ref in case.refs:
            key = (ref.source, ref.version, ref.item)
            if key not in items:
                errors.append(f"{case.id}: {key} não existe no cenário '{case.scenario}'")
            elif not _is_effective(items[key], case.reference_date):
                errors.append(f"{case.id}: {key} não está vigente em {case.reference_date}")
        if case.client_id is not None and not (clients_dir / f"{case.client_id}.json").is_file():
            errors.append(f"{case.id}: cliente '{case.client_id}' inexistente")
        if case.category == "kyc_checklist" and case.client_id is None and not any(
            ref.source == "kyc" for ref in case.refs
        ):
            errors.append(f"{case.id}: caso kyc_checklist sem client_id nem fonte KYC")

    covered = {
        (ref.source, ref.version, ref.item)
        for case in cases
        if case.scenario == "official"
        for ref in case.refs
    }
    errors += [f"item sem pergunta: {key}" for key in sorted(set(corpora["official"]) - covered)]

    for split, group, minimum in (
        ("dev", dev, MIN_DEV_PER_CATEGORY),
        ("holdout", holdout, MIN_HOLDOUT_PER_CATEGORY),
    ):
        counts = Counter(case.category for case in group)
        errors += [
            f"{split}: categoria '{category}' com {counts[category]} caso(s), mínimo {minimum}"
            for category in get_args(Category)
            if counts[category] < minimum
        ]

    questions = {case.question for case in cases}
    errors += [f"pergunta do enunciado ausente: {q!r}" for q in REQUIRED_QUESTIONS
               if q not in questions]

    dev_questions = {_normalize(case.question) for case in dev}
    errors += [f"{case.id}: pergunta do holdout repete o dev" for case in holdout
               if _normalize(case.question) in dev_questions]

    return errors


def check_kit_import(dev: list[EvalCase], answer_key: Path = KIT_ANSWER_KEY) -> list[str]:
    """Check that every kit question is in the dev split with the mapped fields."""
    by_id = {case.id: case for case in dev}
    errors: list[str] = []
    for entry in json.loads(answer_key.read_text(encoding="utf-8")):
        case = by_id.get(entry["id"])
        if case is None:
            errors.append(f"{entry['id']}: pergunta do kit ausente do dev")
            continue
        version = re.search(r"-v(\d+)\.md$", entry["fonte"])
        expected = {
            "question": entry["pergunta"],
            "reference_date": date.fromisoformat(entry["data_referencia"]),
            "action": KIT_ACTIONS[entry["acao"]],
            "source": entry["fonte"].split("-v")[0],
            "version": f"{version.group(1)}.0" if version else None,
            "item": entry["item"],
        }
        for field, value in expected.items():
            if getattr(case, field) != value:
                errors.append(f"{case.id}: '{field}' difere do kit ({getattr(case, field)!r})")
    return errors


def main() -> int:
    try:
        dev = load_cases(DATASETS_DIR / "dev.jsonl")
        holdout = load_cases(DATASETS_DIR / "holdout.jsonl")
    except ValueError as error:
        print(f"Erro no dataset: {error}")
        return 1

    errors = check_dataset(dev, holdout) + check_kit_import(dev)
    for problem in errors:
        print(f"ERRO: {problem}")

    print(f"dev={len(dev)} holdout={len(holdout)}")
    for split, group in (("dev", dev), ("holdout", holdout)):
        print(f"\n[{split}]")
        for label, counter in (
            ("category", Counter(case.category for case in group)),
            ("action", Counter(case.action for case in group)),
            ("scenario", Counter(case.scenario for case in group)),
        ):
            print(f"  {label}: " + ", ".join(f"{k}={v}" for k, v in sorted(counter.items())))

    return 1 if errors else 0


if __name__ == "__main__":
    raise SystemExit(main())
