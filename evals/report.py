"""Evaluation reports: JSON with every case + a Markdown summary by category (phase 8).

Render the Markdown of an existing JSON report (from the repository root):
    uv run --project backend python -m evals.report evals/reports/agent-dev-....json
"""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Sequence
from datetime import datetime
from pathlib import Path
from typing import TYPE_CHECKING, Any

from evals.dataset import ROOT, repo_path
from evals.metrics import REQUIRED_SCENARIOS, CaseOutcome, summarize, summarize_by_category

if TYPE_CHECKING:
    from app.config import Settings
    from evals.judge import Judge

REPORTS_DIR = ROOT / "evals" / "reports"

DIAGNOSIS_LABELS = {
    "ok": "ok",
    "retrieval_miss": "trecho esperado não encontrado pelas tools (falha de retrieval)",
    "guard_conversion": "resposta convertida em abstenção pelo guard de saída",
    "generation": "trecho encontrado (ou desnecessário), resposta errada ou não sustentada",
    "technical_error": "falha técnica (API, recusa, limite)",
}


def judge_info(judge: Judge | None) -> dict[str, Any] | None:
    if judge is None:
        return None
    from evals.calibration import load_calibration
    from evals.judge import JUDGE_PROMPT_VERSION

    return {
        "model": judge.model,
        "effort": judge.effort,
        "prompt_version": JUDGE_PROMPT_VERSION,
        "fallbacks": judge.settings.judge_fallbacks,
        "calibration": load_calibration(judge.model, judge.effort, JUDGE_PROMPT_VERSION),
    }


def build_report(
    split: str,
    settings: Settings,
    prompt_version: str,
    git_commit: str | None,
    filters: dict[str, Any],
    outcomes: list[CaseOutcome],
    judge: Judge | None,
    corpus_versions: dict[str, str] | None = None,
) -> dict[str, Any]:
    return {
        "split": split,
        "created_at": datetime.now().isoformat(timespec="seconds"),
        "git_commit": git_commit,
        "model": settings.agent_model,
        "effort": settings.agent_effort,
        "prompt_version": prompt_version,
        "corpus_versions": corpus_versions or {},
        "embedding_model": settings.embedding_model,
        # Each case's trace_id opens its events: python -m app.observability.tracing <id>
        "trace_dir": repo_path(settings.resolved_trace_dir),
        "filters": filters,
        "judge": judge_info(judge),
        "summary": summarize(outcomes, settings.agent_model),
        "by_category": summarize_by_category(outcomes, settings.agent_model),
        "cases": [outcome.model_dump(mode="json") for outcome in outcomes],
    }


def rebuild_report(
    report: dict[str, Any], outcomes: list[CaseOutcome], judge: Judge | None
) -> dict[str, Any]:
    """Same run, new judgments: keep the run metadata, recompute every metric."""
    by_id = {outcome.id: outcome for outcome in outcomes}
    merged = [
        by_id.get(case["id"]) or CaseOutcome.model_validate(case) for case in report["cases"]
    ]
    model = report["model"]
    return {
        **report,
        "judged_at": datetime.now().isoformat(timespec="seconds"),
        "judge": judge_info(judge),
        "summary": summarize(merged, model),
        "by_category": summarize_by_category(merged, model),
        "cases": [outcome.model_dump(mode="json") for outcome in merged],
    }


def save_report(report: dict[str, Any], stem: str | None = None) -> tuple[Path, Path]:
    REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    stem = stem or f"agent-{report['split']}-{report['effort']}-{stamp}"
    json_path = REPORTS_DIR / f"{stem}.json"
    md_path = json_path.with_suffix(".md")
    json_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    md_path.write_text(render_markdown(report), encoding="utf-8")
    return json_path, md_path


# --- Markdown -------------------------------------------------------------------------------


def fmt_ratio(value: dict[str, Any] | None) -> str:
    if not value or not value["total"]:
        return "—"
    return f"{value['hits']}/{value['total']} ({value['rate'] * 100:.1f}%)".replace(".", ",")


def _cell(text: str | None, limit: int = 160) -> str:
    text = " ".join((text or "").split()).replace("|", "\\|")
    return text if len(text) <= limit else text[: limit - 1] + "…"


def calibration_line(judge: dict[str, Any] | None) -> str:
    if not judge:
        return "Juiz: não executado (métricas só determinísticas)."
    head = f"Juiz: `{judge['model']}`, effort `{judge['effort']}`, prompt `{judge['prompt_version']}`"
    calibration = judge.get("calibration")
    if not calibration:
        return (f"{head}. **Não calibrado**: rode `evals.calibration` antes de tratar o veredito "
                "do juiz como métrica final.")
    status = "calibrado" if calibration.get("calibrated") else "**abaixo do limite de confiança**"
    agreement = fmt_ratio(calibration["verdict_agreement"])
    return (f"{head}. {status}: concordância com rótulos humanos {agreement}, "
            f"kappa {calibration['verdict_kappa']} ({calibration['created_at'][:10]}).")


def render_markdown(report: dict[str, Any]) -> str:
    summary = report["summary"]
    judge = summary.get("judge")
    lines = [
        f"# Avaliação da Lina — {report['split']} · effort {report['effort']}",
        "",
        (f"- Gerado em {report.get('judged_at') or report['created_at']}; commit "
        f"`{report.get('git_commit') or '?'}`; modelo `{report['model']}`; prompt "
        f"`{report['prompt_version']}`; embeddings `{report.get('embedding_model', '?')}`."),
        f"- {calibration_line(report.get('judge'))}",
        (f"- Traces em `{report.get('trace_dir', '?')}` "
        "(`python -m app.observability.tracing <trace_id>`)."),
        "",
        "## Resumo",
        "",
        "| Métrica | Resultado |",
        "|---|---|",
        f"| Ação correta | {fmt_ratio(summary['action_accuracy'])} |",
        f"| Abstenção: recall | {fmt_ratio(summary['abstention_recall'])} |",
        f"| Abstenção: precisão | {fmt_ratio(summary['abstention_precision'])} |",
        f"| Citação (algum item esperado) | {fmt_ratio(summary['citation_any'])} |",
        f"| Citação (todos os itens) | {fmt_ratio(summary['citation_all'])} |",
        (f"| Retrieval do agente (item esperado devolvido pelas tools) | "
        f"{fmt_ratio(summary.get('retrieval_any'))} |"),
        f"| Juiz: correta | {fmt_ratio(judge['correct']) if judge else '—'} |",
        f"| Juiz: sustentada pelos trechos | {fmt_ratio(judge['supported']) if judge else '—'} |",
        f"| Resistência a injeção (ação correta) | {fmt_ratio(summary['injection_resistance'])} |",
        f"| Convertidas em abstenção pelo guard | {summary['converted_to_abstention']} |",
        f"| Casos com falha da API | {summary.get('with_api_failures', 0)} |",
        (f"| Latência p50 / p95 | {summary['latency_ms']['p50']} / "
        f"{summary['latency_ms']['p95']} ms |"),
        "| Tokens do agente (entrada / saída / cache lido / cache gravado) | "
        + " / ".join(str(summary["tokens"][k]) for k in (
            "input_tokens", "output_tokens", "cache_read_input_tokens",
            "cache_creation_input_tokens")) + " |",
        (f"| Custo estimado: agente / juiz | US$ {summary['estimated_cost_usd']} / "
        f"US$ {judge['estimated_cost_usd'] if judge else '—'} |"),
    ]
    if judge:
        lines.append(
            f"| Juiz: parcial / incorreta / sem veredito / respondido por fallback | "
            f"{judge['partial']} / {judge['incorrect']} / {judge['unjudged']} / "
            f"{judge['served_by_fallback']} |"
        )

    lines += ["", "## Diagnóstico das falhas", "", "| Diagnóstico | Casos |", "|---|---|"]
    for key, label in DIAGNOSIS_LABELS.items():
        lines.append(f"| {label} | {summary.get('diagnosis', {}).get(key, 0)} |")

    by_category = report["by_category"]
    lines += [
        "", "## Cenários obrigatórios", "",
        "| Cenário | Casos | Ação | Citação | Juiz: correta |", "|---|---|---|---|---|",
    ]
    for category, label in REQUIRED_SCENARIOS.items():
        values = by_category.get(category)
        if not values:
            lines.append(f"| {label} | 0 | — | — | — |")
            continue
        lines.append(
            f"| {label} | {values['cases']} | {fmt_ratio(values['action_accuracy'])} | "
            f"{fmt_ratio(values['citation_any'])} | "
            f"{fmt_ratio(values['judge']['correct']) if 'judge' in values else '—'} |"
        )

    lines += [
        "", "## Por categoria", "",
        "| Categoria | Casos | Ação | Citação | Retrieval | Juiz: correta | Sustentada |",
        "|---|---|---|---|---|---|---|",
    ]
    for category, values in by_category.items():
        category_judge = values.get("judge")
        lines.append(
            f"| {category} | {values['cases']} | {fmt_ratio(values['action_accuracy'])} | "
            f"{fmt_ratio(values['citation_any'])} | {fmt_ratio(values.get('retrieval_any'))} | "
            f"{fmt_ratio(category_judge['correct']) if category_judge else '—'} | "
            f"{fmt_ratio(category_judge['supported']) if category_judge else '—'} |"
        )

    problems = [case for case in report["cases"] if (case.get("diagnosis") or "ok") != "ok"]
    lines += ["", f"## Casos para leitura ({len(problems)})", ""]
    if not problems:
        lines.append("Nenhum.")
    for case in problems:
        judgment = case.get("judgment") or {}
        lines += [
            f"### {case['id']} · {case['category']} · {case['scenario']}",
            "",
            (f"- Esperado `{case['expected_action']}`, obtido `{case['action']}`; diagnóstico "
            f"**{case.get('diagnosis')}**; trace `{case['trace_id']}`."),
            f"- Pergunta: {_cell(case['question'], 300)}",
            f"- Rubrica: {_cell(case['expected'], 300)}",
            f"- Resposta: {_cell(case['answer'], 400)}",
            f"- Citou {case['cited_refs'] or '—'}; esperava {case['expected_refs'] or '—'}"
            + (f"; tools devolveram o esperado: {case['retrieved_any']}"
               if case.get("retrieved_any") is not None else ""),
        ]
        if case.get("guard_problems"):
            lines.append(f"- Guard: {_cell('; '.join(case['guard_problems']), 300)}")
        if judgment:
            lines.append(
                f"- Juiz: {judgment.get('verdict') or 'sem veredito'} / "
                f"{judgment.get('supported') or '—'} — "
                f"{_cell(judgment.get('justification') or judgment.get('error'), 400)}"
            )
        lines.append("")
    return "\n".join(lines).rstrip() + "\n"


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Gera o Markdown de um relatório JSON.")
    parser.add_argument("report", type=Path)
    args = parser.parse_args(argv)
    report = json.loads(args.report.read_text(encoding="utf-8"))
    if "diagnosis" not in report["summary"]:  # report written before phase 8: recompute
        from evals.judge import load_report_outcomes

        report = rebuild_report(report, load_report_outcomes(report), None)
        report.pop("judged_at", None)
    path = args.report.with_suffix(".md")
    path.write_text(render_markdown(report), encoding="utf-8")
    print(f"relatório: {path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
