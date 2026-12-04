"""Judge calibration against human labels (phase 8). Dev reports only, never the holdout.

1. Sample cases from a dev report and write a labeling sheet (no API call):
       uv run --project backend python -m evals.calibration sample --report evals/reports/X.json
   → evals/calibration/labels-dev.jsonl (fill human_verdict / human_supported by hand)
   → evals/calibration/labels-dev.md (the same cases, easy to read)
2. Label by hand, reading the question, rubric, cited passages and answer. Do not look at the
   judge's verdict first.
3. Run the judge on the labeled cases and measure agreement (calls JUDGE_MODEL):
       uv run --project backend python -m evals.calibration score
   → evals/calibration/judge-calibration.json, read by every later report.

The judge counts as calibrated with at least 10 labels, verdict agreement >= 80% and Cohen's
kappa >= 0.6, for the same judge model, effort and judge prompt version.
"""

from __future__ import annotations

import argparse
import json
import random
import sys
from collections import Counter, defaultdict
from collections.abc import Sequence
from datetime import datetime
from pathlib import Path
from typing import Any

from pydantic import BaseModel

from evals.dataset import ROOT
from evals.metrics import CaseOutcome, Judgment, Support, Verdict, ratio

CALIBRATION_DIR = ROOT / "evals" / "calibration"
LABELS_PATH = CALIBRATION_DIR / "labels-dev.jsonl"
RESULT_PATH = CALIBRATION_DIR / "judge-calibration.json"
MIN_LABELS = 10
MIN_AGREEMENT = 0.8
MIN_KAPPA = 0.6
VERDICTS: tuple[Verdict, ...] = ("correct", "partial", "incorrect")


class LabelItem(BaseModel):
    case_id: str
    human_verdict: Verdict | None = None
    human_supported: Support | None = None
    human_notes: str = ""
    category: str
    source_report: str
    outcome: CaseOutcome


# --- sampling -------------------------------------------------------------------------------


def _spread_categories(group: list[CaseOutcome]) -> list[CaseOutcome]:
    """One case per category first, then the repeated categories."""
    first: list[CaseOutcome] = []
    rest: list[CaseOutcome] = []
    seen: set[str] = set()
    for outcome in group:
        (rest if outcome.category in seen else first).append(outcome)
        seen.add(outcome.category)
    return first + rest


def sample_outcomes(outcomes: list[CaseOutcome], n: int, seed: int = 7) -> list[CaseOutcome]:
    """Stratified sample: round-robin over (outcome bucket, action) so successes, failures,
    abstentions and guard conversions all appear, with categories spread inside each bucket."""
    rng = random.Random(seed)
    groups: dict[tuple[str, str], list[CaseOutcome]] = defaultdict(list)
    for outcome in outcomes:
        bucket = "ok" if (outcome.diagnosis or "ok") == "ok" and outcome.action_ok else "problem"
        groups[(bucket, outcome.action)].append(outcome)
    for key, group in groups.items():
        rng.shuffle(group)
        groups[key] = _spread_categories(group)
    keys = sorted(groups)
    picked: list[CaseOutcome] = []
    while len(picked) < min(n, len(outcomes)):
        for key in keys:
            if groups[key] and len(picked) < n:
                picked.append(groups[key].pop(0))
    return sorted(picked, key=lambda o: o.id)


def write_sheet(items: list[LabelItem], labels_path: Path) -> Path:
    from evals.judge import build_judge_message, judge_input

    labels_path.parent.mkdir(parents=True, exist_ok=True)
    labels_path.write_text(
        "".join(item.model_dump_json() + "\n" for item in items), encoding="utf-8"
    )
    lines = [
        "# Ficha de rotulagem do juiz (dev)",
        "",
        ("Para cada caso, preencha em `labels-dev.jsonl` os campos `human_verdict` "
        "(`correct`/`partial`/`incorrect`) e `human_supported` (`supported`/"
        "`partially_supported`/`unsupported`/`not_applicable`), com os mesmos critérios de "
        "`evals/rubrics/judge_j1.md`. Abaixo está exatamente o que o juiz vai ler."),
        "",
    ]
    for item in items:
        lines += [
            f"## {item.case_id} · {item.category}", "", "```text",
            build_judge_message(judge_input(item.outcome)), "```", "",
        ]
    sheet = labels_path.with_suffix(".md")
    sheet.write_text("\n".join(lines), encoding="utf-8")
    return sheet


# --- scoring --------------------------------------------------------------------------------


def cohen_kappa(pairs: list[tuple[str, str]], labels: Sequence[str]) -> float | None:
    if not pairs:
        return None
    total = len(pairs)
    observed = sum(a == b for a, b in pairs) / total
    first = Counter(a for a, _ in pairs)
    second = Counter(b for _, b in pairs)
    expected = sum(first[label] * second[label] for label in labels) / (total * total)
    if expected >= 1:
        return 1.0
    return round((observed - expected) / (1 - expected), 3)


def agreement(items: list[LabelItem], judgments: dict[str, Judgment]) -> dict[str, Any]:
    verdict_pairs = [
        (item.human_verdict, judgments[item.case_id].verdict)
        for item in items
        if item.human_verdict and judgments[item.case_id].verdict
    ]
    support_pairs = [
        (item.human_supported, judgments[item.case_id].supported)
        for item in items
        if item.human_supported and judgments[item.case_id].supported
    ]
    confusion = {
        human: {judge: sum(1 for h, j in verdict_pairs if (h, j) == (human, judge))
                for judge in VERDICTS}
        for human in VERDICTS
    }
    hits = sum(h == j for h, j in verdict_pairs)
    kappa = cohen_kappa([(h, j) for h, j in verdict_pairs if h and j], VERDICTS)  # type: ignore[misc]
    rate = hits / len(verdict_pairs) if verdict_pairs else 0.0
    return {
        "labels": len(verdict_pairs),
        "unjudged": sum(1 for item in items if not judgments[item.case_id].verdict),
        "verdict_agreement": ratio(hits, len(verdict_pairs)),
        "verdict_kappa": kappa,
        "supported_agreement": ratio(sum(h == j for h, j in support_pairs), len(support_pairs)),
        "confusion_human_x_judge": confusion,
        "disagreements": [
            {
                "case_id": item.case_id,
                "human": item.human_verdict,
                "judge": judgments[item.case_id].verdict,
                "justification": judgments[item.case_id].justification,
                "human_notes": item.human_notes,
            }
            for item in items
            if item.human_verdict and judgments[item.case_id].verdict != item.human_verdict
        ],
        "calibrated": (
            len(verdict_pairs) >= MIN_LABELS and rate >= MIN_AGREEMENT
            and (kappa or 0) >= MIN_KAPPA
        ),
        "thresholds": {"min_labels": MIN_LABELS, "min_agreement": MIN_AGREEMENT,
                       "min_kappa": MIN_KAPPA},
    }


def load_calibration(
    model: str, effort: str, prompt_version: str, path: Path = RESULT_PATH
) -> dict[str, Any] | None:
    """The saved calibration, only if it was made for this same judge."""
    if not path.exists():
        return None
    result: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))
    if (result.get("judge_model"), result.get("effort"), result.get("prompt_version")) != (
        model, effort, prompt_version
    ):
        return None
    return {
        key: result[key]
        for key in ("created_at", "labels", "verdict_agreement", "verdict_kappa",
                    "supported_agreement", "calibrated")
    }


def load_labels(path: Path) -> list[LabelItem]:
    return [
        LabelItem.model_validate_json(line)
        for line in path.read_text(encoding="utf-8").splitlines() if line.strip()
    ]


# --- CLI ------------------------------------------------------------------------------------


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Calibração do juiz com rótulos humanos.")
    commands = parser.add_subparsers(dest="command", required=True)
    sample = commands.add_parser("sample", help="sorteia casos de um relatório dev para rotular")
    sample.add_argument("--report", type=Path, required=True)
    sample.add_argument("--n", type=int, default=12)
    sample.add_argument("--seed", type=int, default=7)
    sample.add_argument("--out", type=Path, default=LABELS_PATH)
    sample.add_argument("--force", action="store_true", help="sobrescreve rótulos existentes")
    score = commands.add_parser("score", help="roda o juiz nos casos rotulados (chama a API)")
    score.add_argument("--labels", type=Path, default=LABELS_PATH)
    score.add_argument("--workers", type=int, default=4)
    args = parser.parse_args(argv)

    from evals.judge import load_report_outcomes

    if args.command == "sample":
        report = json.loads(args.report.read_text(encoding="utf-8"))
        if report["split"] != "dev":
            print("A calibração usa só relatórios do dev (o holdout fica para a avaliação final).")
            return 2
        if args.out.exists() and not args.force:
            print(f"{args.out} já existe (pode ter rótulos); use --force para sobrescrever.")
            return 2
        resolved = args.report.resolve()
        source = str(resolved.relative_to(ROOT) if resolved.is_relative_to(ROOT) else resolved)
        outcomes = sample_outcomes(load_report_outcomes(report), args.n, args.seed)
        items = [
            LabelItem(case_id=o.id, category=o.category, source_report=source, outcome=o)
            for o in outcomes
        ]
        sheet = write_sheet(items, args.out)
        print(f"{len(items)} casos: rotule {args.out} (leitura em {sheet})")
        return 0

    from app.agent.loop import create_client
    from app.config import get_settings
    from evals.judge import JUDGE_PROMPT_VERSION, Judge, judge_input

    items = [item for item in load_labels(args.labels) if item.human_verdict]
    if len(items) < MIN_LABELS:
        print(f"Só {len(items)} casos rotulados; são necessários pelo menos {MIN_LABELS}.")
        return 2
    settings = get_settings()
    judge = Judge(create_client(settings), settings)
    print(f"{len(items)} rótulos | juiz {judge.model} effort={judge.effort} "
          f"prompt {JUDGE_PROMPT_VERSION}")
    from concurrent.futures import ThreadPoolExecutor

    with ThreadPoolExecutor(max_workers=max(1, args.workers)) as pool:
        results = list(pool.map(lambda item: judge.judge(judge_input(item.outcome)), items))
    judgments = {item.case_id: result for item, result in zip(items, results, strict=True)}
    result = {
        "created_at": datetime.now().isoformat(timespec="seconds"),
        "judge_model": judge.model,
        "effort": judge.effort,
        "prompt_version": JUDGE_PROMPT_VERSION,
        "labels_file": str(args.labels),
        **agreement(items, judgments),
    }
    RESULT_PATH.parent.mkdir(parents=True, exist_ok=True)
    RESULT_PATH.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    verdict = result["verdict_agreement"]
    print(f"concordância {verdict['hits']}/{verdict['total']} | kappa {result['verdict_kappa']} | "
          f"calibrado: {'sim' if result['calibrated'] else 'não'}")
    for item in result["disagreements"]:
        print(f"  {item['case_id']}: humano={item['human']} juiz={item['judge']} — "
              f"{item['justification'][:160]}")
    print(f"resultado: {RESULT_PATH.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
