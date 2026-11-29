"""Retrieval eval (no LLM) with pydantic_evals, uploaded to Logfire as an experiment.

Same task as `evals.retrieval_eval` (hybrid search over the scenario corpus, raw question
text), but each case becomes a Logfire experiment case with deterministic evaluators.

Run from the repository root:
    uv run --project backend python -m evals.logfire_retrieval_eval --split dev [--limit 3]
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass
from datetime import date

import logfire
from pydantic import BaseModel
from pydantic_evals import Case, Dataset
from pydantic_evals.evaluators import Evaluator, EvaluatorContext

from app.config import get_settings
from app.retrieval.embeddings import E5Embedder
from app.retrieval.index import CorpusIndex, build_index
from evals.dataset import DATASETS_DIR, ROOT, EvalCase, Scenario, load_cases, scenario_dir
from evals.retrieval_eval import TARGET_ACTIONS

DATASET_NAME = "lina-retrieval"
LOGFIRE_DIR = ROOT / "backend" / ".logfire"  # project credential written by the Logfire CLI


class RetrievalInput(BaseModel):
    question: str
    reference_date: date
    scenario: Scenario


class RetrievalMetadata(BaseModel):
    category: str
    action: str


@dataclass
class AnyExpectedInTopK(Evaluator[RetrievalInput, list[str], RetrievalMetadata]):
    """Phase 3 target: at least one expected item in the top-k (entry point for the agent)."""

    k: int = 5

    def evaluate(self, ctx: EvaluatorContext[RetrievalInput, list[str], RetrievalMetadata]) -> bool:
        return any(chunk_id in (ctx.expected_output or []) for chunk_id in ctx.output[: self.k])


@dataclass
class RecallAtK(Evaluator[RetrievalInput, list[str], RetrievalMetadata]):
    k: int = 5

    def evaluate(
        self, ctx: EvaluatorContext[RetrievalInput, list[str], RetrievalMetadata]
    ) -> float:
        expected = ctx.expected_output or []
        top = ctx.output[: self.k]
        return sum(chunk_id in top for chunk_id in expected) / len(expected) if expected else 0.0


@dataclass
class ReciprocalRank(Evaluator[RetrievalInput, list[str], RetrievalMetadata]):
    def evaluate(
        self, ctx: EvaluatorContext[RetrievalInput, list[str], RetrievalMetadata]
    ) -> float:
        expected = set(ctx.expected_output or [])
        for rank, chunk_id in enumerate(ctx.output, start=1):
            if chunk_id in expected:
                return 1 / rank
        return 0.0


def _to_case(case: EvalCase) -> Case[RetrievalInput, list[str], RetrievalMetadata]:
    return Case(
        name=case.id,
        inputs=RetrievalInput(
            question=case.question, reference_date=case.reference_date, scenario=case.scenario
        ),
        expected_output=[f"{ref.source}@{ref.version}#{ref.item}" for ref in case.refs],
        metadata=RetrievalMetadata(category=case.category, action=case.action),
    )


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--split", choices=["dev"], default="dev")  # holdout: final eval only
    parser.add_argument("--k", type=int, default=5)
    parser.add_argument("--limit", type=int, default=None, help="only the first N cases (smoke)")
    args = parser.parse_args()

    logfire.configure(data_dir=LOGFIRE_DIR, service_name="lina-evals")

    cases = [
        case
        for case in load_cases(DATASETS_DIR / f"{args.split}.jsonl")
        if case.action in TARGET_ACTIONS
    ][: args.limit]

    settings = get_settings()
    embedder = E5Embedder(settings.embedding_model)
    # Built up front so index construction does not inflate the first case's duration.
    indexes: dict[Scenario, CorpusIndex] = {
        scenario: build_index(scenario_dir(scenario), embedder=embedder)
        for scenario in sorted({case.scenario for case in cases})
    }

    def hybrid_search(inputs: RetrievalInput) -> list[str]:
        passages = indexes[inputs.scenario].search(
            inputs.question, inputs.reference_date, top_n=max(args.k, 20), mode="hybrid"
        )
        return [passage.chunk_id for passage in passages]

    dataset = Dataset[RetrievalInput, list[str], RetrievalMetadata](
        name=DATASET_NAME,
        cases=[_to_case(case) for case in cases],
        evaluators=[AnyExpectedInTopK(k=args.k), RecallAtK(k=args.k), ReciprocalRank()],
    )
    report = dataset.evaluate_sync(
        hybrid_search,
        name=f"{args.split}-hybrid-k{args.k}",
        max_concurrency=1,  # shared embedder/index cache
        metadata={"split": args.split, "k": args.k, "embedding_model": settings.embedding_model},
    )
    report.print(include_input=False, include_output=False)
    print(logfire.url_from_eval(report))
    logfire.force_flush()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
