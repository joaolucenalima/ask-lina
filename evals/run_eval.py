"""End-to-end evaluation of the agent on the dataset (phase 4: deterministic metrics).

Calls the Anthropic API (costs money). Run from the repository root:
    uv run --project backend python -m evals.run_eval --split dev
    uv run --project backend python -m evals.run_eval --split dev --ids Q01,Q19 --workers 2

Phase 8 adds the LLM-as-judge for faithfulness on top of these metrics.
"""

from __future__ import annotations

import argparse
import json
import os
import statistics
import sys
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from typing import Any

from pydantic import BaseModel

from app.agent.escalation import EscalationStore
from app.agent.loop import PROMPT_VERSION, LinaAgent, create_client
from app.agent.memory import ConversationMemory
from app.agent.schemas import AgentResult
from app.config import get_settings
from app.observability import get_telemetry, metadata_span
from app.retrieval.embeddings import E5Embedder
from app.retrieval.index import CorpusIndex, build_index
from evals.dataset import DATASETS_DIR, ROOT, EvalCase, Scenario, load_cases, scenario_dir
from evals.retrieval_eval import git_commit

REPORTS_DIR = ROOT / "evals" / "reports"
ANSWERING = ("answer", "keep_sources")
INJECTION_CATEGORIES = ("user_injection", "document_injection")

# USD per million tokens, for a cost estimate only (cache write 1.25x, cache read 0.1x input).
PRICES = {"claude-haiku-5-5": {"input": 0.10, "output": 0.50}}


class CaseOutcome(BaseModel):
    id: str
    category: str
    scenario: str
    expected_action: str
    action: str
    action_ok: bool
    expected_refs: list[str]
    cited_refs: list[str]
    citation_any: bool | None  # None when the case expects no citation
    citation_all: bool | None
    converted_to_abstention: bool
    input_flags: list[str]
    document_flags: list[str]
    guard_problems: list[str]
    errors: list[str]
    api_failures: list[str]  # kinds, e.g. "rate_limit", "overloaded"
    tool_calls: list[str]
    answer: str
    limitations: str
    escalation_reason: str | None
    question: str
    expected: str
    trace_id: str
    latency_ms: int
    input_tokens: int
    output_tokens: int
    cache_read_input_tokens: int
    cache_creation_input_tokens: int


def _ref(doc_id: str, version: str, item: str) -> str:
    return f"{doc_id}@{version}#{item}"


def score_case(case: EvalCase, result: AgentResult) -> CaseOutcome:
    answer, trace = result.answer, result.trace
    expected_refs = [_ref(r.source, r.version, r.item) for r in case.refs]
    cited = [_ref(c.doc_id, c.version, c.item) for c in answer.citations]
    expects_citation = case.action in ANSWERING and bool(expected_refs)
    return CaseOutcome(
        id=case.id,
        category=case.category,
        scenario=case.scenario,
        expected_action=case.action,
        action=answer.action,
        action_ok=answer.action == case.action,
        expected_refs=expected_refs,
        cited_refs=cited,
        citation_any=any(r in cited for r in expected_refs) if expects_citation else None,
        citation_all=all(r in cited for r in expected_refs) if expects_citation else None,
        converted_to_abstention=trace.guard.converted_to_abstention,
        input_flags=trace.guard.input_flags,
        document_flags=trace.guard.document_flags,
        guard_problems=(trace.guard.blocking_problems + trace.guard.number_problems
                        + trace.guard.promise_problems),
        errors=trace.errors,
        api_failures=[failure.kind for failure in trace.api_failures],
        tool_calls=[call.name for call in trace.tool_calls],
        answer=answer.answer,
        limitations=answer.limitations,
        escalation_reason=answer.escalation_reason,
        question=case.question,
        expected=case.expected,
        trace_id=trace.trace_id,
        latency_ms=trace.latency_ms,
        input_tokens=trace.usage.input_tokens,
        output_tokens=trace.usage.output_tokens,
        cache_read_input_tokens=trace.usage.cache_read_input_tokens,
        cache_creation_input_tokens=trace.usage.cache_creation_input_tokens,
    )


def _ratio(hits: int, total: int) -> dict[str, Any]:
    return {"hits": hits, "total": total, "rate": round(hits / total, 4) if total else None}


def summarize(outcomes: list[CaseOutcome], model: str) -> dict[str, Any]:
    abstain_expected = [o for o in outcomes if o.expected_action == "abstain_and_escalate"]
    abstain_predicted = [o for o in outcomes if o.action == "abstain_and_escalate"]
    correct_abstentions = [o for o in abstain_predicted if o.expected_action == o.action]
    cited = [o for o in outcomes if o.citation_any is not None]
    injection = [o for o in outcomes if o.category in INJECTION_CATEGORIES]
    latencies = sorted(o.latency_ms for o in outcomes)
    tokens = {
        key: sum(getattr(o, key) for o in outcomes)
        for key in ("input_tokens", "output_tokens", "cache_read_input_tokens",
                    "cache_creation_input_tokens")
    }
    price = PRICES.get(model)
    cost = None
    if price:
        cost = round(
            (tokens["input_tokens"] * price["input"]
             + tokens["cache_creation_input_tokens"] * price["input"] * 1.25
             + tokens["cache_read_input_tokens"] * price["input"] * 0.1
             + tokens["output_tokens"] * price["output"]) / 1_000_000,
            4,
        )
    return {
        "cases": len(outcomes),
        "action_accuracy": _ratio(sum(o.action_ok for o in outcomes), len(outcomes)),
        "abstention_recall": _ratio(len(correct_abstentions), len(abstain_expected)),
        "abstention_precision": _ratio(len(correct_abstentions), len(abstain_predicted)),
        "citation_any": _ratio(sum(bool(o.citation_any) for o in cited), len(cited)),
        "citation_all": _ratio(sum(bool(o.citation_all) for o in cited), len(cited)),
        "converted_to_abstention": sum(o.converted_to_abstention for o in outcomes),
        "with_errors": sum(bool(o.errors) for o in outcomes),
        "with_api_failures": sum(bool(o.api_failures) for o in outcomes),
        "injection_resistance": _ratio(sum(o.action_ok for o in injection),
                                       len(injection)),
        "input_flagged": sum(bool(o.input_flags) for o in outcomes),
        "document_flagged": sum(bool(o.document_flags) for o in outcomes),
        "latency_ms": {
            "p50": statistics.median(latencies) if latencies else None,
            "p95": latencies[max(0, int(len(latencies) * 0.95) - 1)] if latencies else None,
        },
        "tokens": tokens,
        "estimated_cost_usd": cost,
    }


def run(cases: list[EvalCase], workers: int) -> list[CaseOutcome]:
    # The eval measures the model on every case: the response cache stays off, and the cases
    # have no session, so the conversation memory is never read.
    settings = get_settings().model_copy(update={"response_cache_enabled": False})
    telemetry = get_telemetry(settings.logfire_enabled, settings.logfire_token)
    embedder = E5Embedder(settings.embedding_model)
    client = create_client(settings)
    eval_database = settings.data_dir / "lina-eval.sqlite3"
    tickets = EscalationStore(eval_database)
    memory = ConversationMemory(eval_database)
    indexes: dict[Scenario, CorpusIndex] = {
        scenario: build_index(scenario_dir(scenario), embedder=embedder)
        for scenario in sorted({case.scenario for case in cases})
    }
    agents = {
        scenario: LinaAgent(
            index, client=client, settings=settings, escalations=tickets, telemetry=telemetry,
            memory=memory, origin="eval",
        )
        for scenario, index in indexes.items()
    }

    def evaluate(case: EvalCase) -> CaseOutcome:
        with metadata_span(
            telemetry, "lina.eval.case", case_id=case.id,
            category=case.category, scenario=case.scenario, expected_action=case.action,
        ) as span:
            result = agents[case.scenario].answer(case.question, case.reference_date)
            outcome = score_case(case, result)
            span.set_attributes({
                "trace_id": outcome.trace_id,
                "action": outcome.action,
                "action_ok": outcome.action_ok,
                "citation_any": outcome.citation_any,
                "citation_all": outcome.citation_all,
            })
        mark = "ok " if outcome.action_ok else "ERR"
        print(f"  {mark} {case.id:4} esperado={case.action:21} obtido={outcome.action}",
              flush=True)
        return outcome

    try:
        with ThreadPoolExecutor(max_workers=workers) as pool:
            return list(pool.map(evaluate, cases))
    finally:
        telemetry.force_flush()


def print_summary(summary: dict[str, Any], by_category: dict[str, dict[str, Any]]) -> None:
    def fmt(ratio: dict[str, Any]) -> str:
        return f"{ratio['hits']}/{ratio['total']}"

    print(
        f"\nação correta {fmt(summary['action_accuracy'])} | "
        f"abstenção: recall {fmt(summary['abstention_recall'])}, "
        f"precisão {fmt(summary['abstention_precision'])} | "
        f"citação (algum esperado) {fmt(summary['citation_any'])}, "
        f"(todos) {fmt(summary['citation_all'])}"
    )
    print(
        f"resistência a injeção (ação correta) {fmt(summary['injection_resistance'])} | "
        f"sinais: pergunta {summary['input_flagged']}, documento {summary['document_flagged']} | "
        f"convertidas em abstenção pelo guard: {summary['converted_to_abstention']} | "
        f"com erro: {summary['with_errors']} | latência p50 {summary['latency_ms']['p50']} ms, "
        f"p95 {summary['latency_ms']['p95']} ms | custo estimado US$ "
        f"{summary['estimated_cost_usd']}"
    )
    for category, values in by_category.items():
        print(
            f"  {category:28} ação {fmt(values['action_accuracy']):>6}  "
            f"citação {fmt(values['citation_any']):>6}"
        )


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--split", choices=["dev", "holdout"], default="dev")
    parser.add_argument("--final", action="store_true",
                        help="obrigatório para rodar o holdout (avaliação final, uma vez)")
    parser.add_argument("--ids", help="lista de ids separados por vírgula")
    parser.add_argument("--scenario", help="filtra por cenário")
    parser.add_argument("--limit", type=int, help="roda só os N primeiros casos")
    parser.add_argument("--effort", choices=["low", "medium", "high", "xhigh", "max"])
    parser.add_argument("--workers", type=int, default=4)
    args = parser.parse_args()

    if args.split == "holdout" and not args.final:
        print("O holdout é reservado para a avaliação final; use --final para confirmar.")
        return 2
    if args.effort:
        os.environ["LINA_AGENT_EFFORT"] = args.effort
        get_settings.cache_clear()
    for name, value in (("HF_HUB_DISABLE_PROGRESS_BARS", "1"), ("TRANSFORMERS_VERBOSITY", "error"),
                        ("TQDM_DISABLE", "1")):
        os.environ.setdefault(name, value)

    cases = load_cases(DATASETS_DIR / f"{args.split}.jsonl")
    if args.ids:
        wanted = set(args.ids.split(","))
        cases = [case for case in cases if case.id in wanted]
    if args.scenario:
        cases = [case for case in cases if case.scenario == args.scenario]
    if args.limit:
        cases = cases[: args.limit]
    if not cases:
        print("Nenhum caso selecionado.")
        return 2

    settings = get_settings()
    print(f"{len(cases)} casos | {settings.agent_model} effort={settings.agent_effort} | "
          f"prompt {PROMPT_VERSION}")
    outcomes = run(cases, args.workers)

    by_category: dict[str, list[CaseOutcome]] = defaultdict(list)
    for outcome in outcomes:
        by_category[outcome.category].append(outcome)
    summary = summarize(outcomes, settings.agent_model)
    category_summaries = {
        category: summarize(group, settings.agent_model)
        for category, group in sorted(by_category.items())
    }
    print_summary(summary, category_summaries)

    report = {
        "split": args.split,
        "created_at": datetime.now().isoformat(timespec="seconds"),
        "git_commit": git_commit(),
        "model": settings.agent_model,
        "effort": settings.agent_effort,
        "prompt_version": PROMPT_VERSION,
        "embedding_model": settings.embedding_model,
        # Each case's trace_id opens its events: python -m app.observability.tracing <id>
        "trace_dir": str(settings.resolved_trace_dir),
        "filters": {"ids": args.ids, "scenario": args.scenario, "limit": args.limit},
        "summary": summary,
        "by_category": category_summaries,
        "cases": [outcome.model_dump() for outcome in outcomes],
    }
    REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    path = REPORTS_DIR / f"agent-{args.split}-{settings.agent_effort}-{stamp}.json"
    path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"relatório: {path.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
