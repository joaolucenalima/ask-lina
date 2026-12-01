"""Retrieval evaluation (no LLM): does the search return the expected items?

Run from the repository root:
    uv run --project backend python -m evals.retrieval_eval --split dev
"""

from __future__ import annotations

import argparse
import json
import subprocess
from collections import defaultdict
from datetime import datetime
from pathlib import Path
from typing import get_args

from pydantic import BaseModel

from app.config import get_settings
from app.retrieval.embeddings import E5Embedder
from app.retrieval.hybrid import SearchMode
from app.retrieval.index import CorpusIndex, build_index
from evals.dataset import DATASETS_DIR, ROOT, EvalCase, Scenario, load_cases, scenario_dir

REPORTS_DIR = ROOT / "evals" / "reports"
TARGET_ACTIONS = ("answer", "keep_sources")


class CaseResult(BaseModel):
    id: str
    category: str
    action: str
    scenario: str
    expected: list[str]
    retrieved: list[str]
    hits: int
    first_rank: int | None  # 1-based rank of the first expected item in the candidate list

    @property
    def recall(self) -> float:
        return self.hits / len(self.expected)

    @property
    def all_hit(self) -> bool:
        return self.hits == len(self.expected)


def _key(doc_id: str, version: str, item: str) -> str:
    return f"{doc_id}@{version}#{item}"


def evaluate_case(index: CorpusIndex, case: EvalCase, k: int, mode: SearchMode) -> CaseResult:
    expected = [_key(ref.source, ref.version, ref.item) for ref in case.refs]
    candidates = index.search(
        case.question, case.reference_date, top_n=max(k, 20), mode=mode
    )
    ranked = [passage.chunk_id for passage in candidates]
    top = ranked[:k]
    first_rank = next(
        (rank for rank, chunk_id in enumerate(ranked, start=1) if chunk_id in expected), None
    )
    return CaseResult(
        id=case.id,
        category=case.category,
        action=case.action,
        scenario=case.scenario,
        expected=expected,
        retrieved=top,
        hits=sum(chunk_id in top for chunk_id in expected),
        first_rank=first_rank,
    )


def summarize(results: list[CaseResult]) -> dict[str, object]:
    refs_total = sum(len(result.expected) for result in results)
    return {
        "cases": len(results),
        "all_hit": sum(result.all_hit for result in results),
        "any_hit": sum(result.hits > 0 for result in results),
        "refs_hit": sum(result.hits for result in results),
        "refs_total": refs_total,
        "mrr": round(
            sum(1 / r.first_rank for r in results if r.first_rank) / len(results), 4
        ) if results else 0.0,
    }


def _ratio(numerator: object, denominator: object) -> str:
    return f"{numerator}/{denominator}"


def git_commit() -> str | None:
    try:
        return subprocess.run(
            ["git", "rev-parse", "--short", "HEAD"], cwd=ROOT, capture_output=True, text=True,
            check=True,
        ).stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        return None


def run(split: str, k: int, mode: SearchMode) -> tuple[dict[str, object], list[CaseResult]]:
    cases = [case for case in load_cases(DATASETS_DIR / f"{split}.jsonl") if case.refs]
    settings = get_settings()
    embedder = E5Embedder(settings.embedding_model)  # one model instance for every scenario
    indexes: dict[Scenario, CorpusIndex] = {}
    results = []
    for case in cases:
        if case.scenario not in indexes:
            indexes[case.scenario] = build_index(scenario_dir(case.scenario), embedder=embedder)
        results.append(evaluate_case(indexes[case.scenario], case, k, mode))

    target = [result for result in results if result.action in TARGET_ACTIONS]
    by_category: dict[str, list[CaseResult]] = defaultdict(list)
    for result in target:
        by_category[result.category].append(result)

    report = {
        "split": split,
        "k": k,
        "mode": mode,
        "created_at": datetime.now().isoformat(timespec="seconds"),
        "git_commit": git_commit(),
        "embedding_model": settings.embedding_model,
        "rrf_k": settings.rrf_k,
        "candidates": settings.retrieval_candidates,
        "corpus_versions": {scenario: index.corpus_version for scenario, index in indexes.items()},
        "target_actions": list(TARGET_ACTIONS),
        "target": summarize(target),
        "abstentions_with_source": summarize(
            [result for result in results if result.action not in TARGET_ACTIONS]
        ),
        "by_category": {
            category: summarize(group) for category, group in sorted(by_category.items())
        },
        "misses": [
            result.model_dump() for result in results if not result.all_hit
        ],
    }
    return report, results


def print_report(report: dict[str, object]) -> None:
    target = report["target"]
    assert isinstance(target, dict)
    print(
        f"split={report['split']} mode={report['mode']} k={report['k']} "
        f"model={report['embedding_model']}"
    )
    print(
        f"respondíveis ({'/'.join(TARGET_ACTIONS)}): "
        f"algum item no top-{report['k']} {_ratio(target['any_hit'], target['cases'])} (meta) | "
        f"todos os itens {_ratio(target['all_hit'], target['cases'])} | "
        f"itens {_ratio(target['refs_hit'], target['refs_total'])} | MRR {target['mrr']}"
    )
    abstentions = report["abstentions_with_source"]
    assert isinstance(abstentions, dict)
    print(
        "abstenções com fonte esperada: "
        f"itens {_ratio(abstentions['refs_hit'], abstentions['refs_total'])}"
    )
    by_category = report["by_category"]
    assert isinstance(by_category, dict)
    for category, summary in by_category.items():
        print(
            f"  {category:28} todos {_ratio(summary['all_hit'], summary['cases']):>6}  "
            f"itens {_ratio(summary['refs_hit'], summary['refs_total']):>6}  MRR {summary['mrr']}"
        )
    misses = report["misses"]
    assert isinstance(misses, list)
    for miss in misses:
        missing = [ref for ref in miss["expected"] if ref not in miss["retrieved"]]
        print(f"  FALTOU {miss['id']} ({miss['action']}): {missing} | top: {miss['retrieved']}")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--split", choices=["dev", "holdout"], default="dev")
    parser.add_argument("--k", type=int, default=5)
    parser.add_argument("--mode", choices=get_args(SearchMode), default="hybrid")
    parser.add_argument("--no-save", action="store_true", help="não grava o relatório em disco")
    args = parser.parse_args()

    report, _ = run(args.split, args.k, args.mode)
    print_report(report)
    if not args.no_save:
        REPORTS_DIR.mkdir(parents=True, exist_ok=True)
        stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
        path = REPORTS_DIR / f"retrieval-{args.split}-{args.mode}-k{args.k}-{stamp}.json"
        path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"relatório: {Path(path).relative_to(ROOT)}")

    # Target: every answerable question gets at least one expected item in the top-k, so the
    # agent always has an entry point. Secondary items of multi-hop questions are reported
    # (all_hit, refs_hit) and reached by the agent's follow-up calls in phase 4.
    target = report["target"]
    assert isinstance(target, dict)
    return 0 if target["any_hit"] == target["cases"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
