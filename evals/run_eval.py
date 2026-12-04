"""End-to-end evaluation of the agent on the dataset (phases 4 and 8).

Calls the Anthropic API (costs money): the agent (Haiku 5.5) on every case and, unless
--no-judge, the LLM-as-judge (JUDGE_MODEL, Opus 5.5) on every answer. Run from the repo root:
    uv run --project backend python -m evals.run_eval --split dev
    uv run --project backend python -m evals.run_eval --split dev --ids Q01,Q19 --no-judge
    uv run --project backend python -m evals.run_eval --split dev --effort low,medium,high

Each run writes evals/reports/agent-<split>-<effort>-<timestamp>.json and .md; several efforts
also write compare-<split>-<timestamp>.md. Metrics are n/N by category (see evals/metrics.py).
"""

from __future__ import annotations

import argparse
import os
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

from app.agent.escalation import EscalationStore
from app.agent.loop import PROMPT_VERSION, LinaAgent, create_client
from app.agent.memory import ConversationMemory
from app.config import Settings, get_settings
from app.observability import get_telemetry, metadata_span
from app.retrieval.embeddings import E5Embedder
from app.retrieval.index import CorpusIndex, build_index
from evals.compare import save_comparison
from evals.dataset import DATASETS_DIR, ROOT, EvalCase, Scenario, load_cases, scenario_dir
from evals.judge import JUDGE_PROMPT_VERSION, Judge, judge_outcomes
from evals.metrics import CaseOutcome, score_case
from evals.report import build_report, fmt_ratio, save_report
from evals.retrieval_eval import git_commit

EFFORTS = ("low", "medium", "high", "xhigh", "max")


def eval_settings(effort: str | None = None) -> Settings:
    """The eval measures the model on every case: the response cache stays off."""
    update: dict[str, Any] = {"response_cache_enabled": False}
    if effort:
        update["agent_effort"] = effort
    return get_settings().model_copy(update=update)


def run(
    cases: list[EvalCase], workers: int, settings: Settings | None = None,
    corpus_versions: dict[str, str] | None = None,
) -> list[CaseOutcome]:
    # The cases have no session, so the conversation memory is never read.
    settings = settings or eval_settings()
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
    if corpus_versions is not None:
        corpus_versions.update({scenario: index.corpus_version
                                for scenario, index in indexes.items()})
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
                "diagnosis": outcome.diagnosis,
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


def print_summary(report: dict[str, Any]) -> None:
    summary = report["summary"]
    judge = summary.get("judge")
    print(
        f"\nação correta {fmt_ratio(summary['action_accuracy'])} | abstenção: recall "
        f"{fmt_ratio(summary['abstention_recall'])}, precisão "
        f"{fmt_ratio(summary['abstention_precision'])} | citação "
        f"{fmt_ratio(summary['citation_any'])} | retrieval {fmt_ratio(summary['retrieval_any'])}"
    )
    if judge:
        print(f"juiz: correta {fmt_ratio(judge['correct'])}, sustentada "
              f"{fmt_ratio(judge['supported'])}, sem veredito {judge['unjudged']} | custo do "
              f"juiz US$ {judge['estimated_cost_usd']}")
    print(
        f"injeção {fmt_ratio(summary['injection_resistance'])} | guard converteu "
        f"{summary['converted_to_abstention']} | diagnóstico {summary['diagnosis']} | "
        f"p50 {summary['latency_ms']['p50']} ms, p95 {summary['latency_ms']['p95']} ms | "
        f"custo do agente US$ {summary['estimated_cost_usd']}"
    )
    for category, values in report["by_category"].items():
        category_judge = values.get("judge")
        print(f"  {category:28} ação {fmt_ratio(values['action_accuracy']):>16}  "
              f"citação {fmt_ratio(values['citation_any']):>16}"
              + (f"  juiz {fmt_ratio(category_judge['correct'])}" if category_judge else ""))


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--split", choices=["dev", "holdout"], default="dev")
    parser.add_argument("--final", action="store_true",
                        help="obrigatório para rodar o holdout (avaliação final, uma vez)")
    parser.add_argument("--ids", help="lista de ids separados por vírgula")
    parser.add_argument("--scenario", help="filtra por cenário")
    parser.add_argument("--limit", type=int, help="roda só os N primeiros casos")
    parser.add_argument("--effort", help="effort do agente; vários separados por vírgula "
                                         "(ex.: low,medium,high) geram uma comparação")
    parser.add_argument("--no-judge", action="store_true", help="pula o LLM-as-judge")
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--judge-workers", type=int, default=4)
    args = parser.parse_args(argv)

    if args.split == "holdout" and not args.final:
        print("O holdout é reservado para a avaliação final; use --final para confirmar.")
        return 2
    efforts = [e.strip() for e in args.effort.split(",")] if args.effort else [None]
    unknown = [e for e in efforts if e and e not in EFFORTS]
    if unknown:
        print(f"effort inválido: {', '.join(unknown)} (use {', '.join(EFFORTS)})")
        return 2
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

    filters = {"ids": args.ids, "scenario": args.scenario, "limit": args.limit}
    commit = git_commit()
    report_paths: list[Path] = []
    for effort in efforts:
        settings = eval_settings(effort)
        judge = None if args.no_judge else Judge(create_client(settings), settings)
        print(f"\n{len(cases)} casos | {settings.agent_model} effort={settings.agent_effort} | "
              f"prompt {PROMPT_VERSION}"
              + (f" | juiz {judge.model} effort={judge.effort} prompt {JUDGE_PROMPT_VERSION}"
                 if judge else " | sem juiz"))
        corpus_versions: dict[str, str] = {}
        outcomes = run(cases, args.workers, settings, corpus_versions)
        if judge:
            judge_outcomes(outcomes, judge, args.judge_workers)
        report = build_report(args.split, settings, PROMPT_VERSION, commit, filters, outcomes,
                              judge, corpus_versions)
        print_summary(report)
        json_path, md_path = save_report(report)
        report_paths.append(json_path)
        print(f"relatório: {json_path.relative_to(ROOT)} e {md_path.name}")

    if len(report_paths) > 1:
        print(f"comparação: {save_comparison(report_paths).relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
