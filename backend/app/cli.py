"""Ask Lina a question from the terminal.

Examples (from backend/, with ANTHROPIC_API_KEY in backend/.env):
    uv run python -m app.cli "Posso pedir resgate com 20 dias?" --date 2026-10-28
    uv run python -m app.cli "Que documento falta no meu cadastro?" --client client-001
    uv run python -m app.cli "Posso pedir resgate logo depois de comprar?" --scenario adversarial
"""

from __future__ import annotations

import argparse
import os
import sys
from collections.abc import Sequence
from datetime import date

from app.agent.loop import LinaAgent
from app.agent.schemas import AgentResult
from app.config import get_settings
from app.retrieval.index import build_index

ACTION_LABELS = {
    "answer": "Respondido",
    "abstain_and_escalate": "Encaminhado a humano",
    "keep_sources": "Fontes mantidas",
}


def _parse_date(value: str) -> date:
    try:
        return date.fromisoformat(value)
    except ValueError as error:
        raise argparse.ArgumentTypeError(f"data inválida '{value}', use AAAA-MM-DD") from error


def format_result(result: AgentResult, show_trace: bool = True) -> str:
    answer, trace = result.answer, result.trace
    lines = [
        (f"Lina · {ACTION_LABELS[answer.action]} · data de referência "
        f"{answer.reference_date.isoformat()}"),
        "",
        answer.answer,
    ]
    if answer.citations:
        lines += ["", "Fontes:"]
        lines += [
            f'  - {c.doc_id} v{c.version}, item {c.item}: "{c.excerpt}"' for c in answer.citations
        ]
    if answer.limitations:
        lines += ["", f"Limites da informação: {answer.limitations}"]
    if answer.ticket_id:
        lines += [
            "",
            (f"Encaminhamento: {answer.ticket_id} ({answer.escalation_category}) — "
            f"{answer.escalation_reason}"),
        ]
    if show_trace:
        tools = ", ".join(
            f"{call.name}({', '.join(f'{k}={v!r}' for k, v in call.input.items())})"
            + (" [erro]" if call.is_error else "")
            for call in trace.tool_calls
        ) or "nenhuma"
        usage = trace.usage
        lines += [
            "",
            (f"trace {trace.trace_id} · {trace.model} effort={trace.effort} · "
            f"iterações {trace.iterations} · {trace.latency_ms} ms"),
            f"tools: {tools}",
            (f"tokens: entrada {usage.input_tokens}, saída {usage.output_tokens}, "
            f"cache lido {usage.cache_read_input_tokens}, "
            f"cache gravado {usage.cache_creation_input_tokens}"),
        ]
        if trace.guard.dropped_citations or trace.guard.blocking_problems:
            lines.append(
                "guard: " + "; ".join(trace.guard.blocking_problems + trace.guard.dropped_citations)
            )
        if trace.errors:
            lines.append("erros: " + "; ".join(trace.errors))
    return "\n".join(lines)


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m app.cli", description="Pergunte à Lina.")
    parser.add_argument("question", help="pergunta do investidor ou assessor")
    parser.add_argument(
        "--date", type=_parse_date, default=date.today(),
        help="data de referência AAAA-MM-DD (padrão: hoje)",
    )
    parser.add_argument("--client", help="cliente fictício da sessão, ex.: client-001")
    parser.add_argument(
        "--scenario", choices=("adversarial", "conflict", "no_fees"), help="base de teste"
    )
    parser.add_argument("--json", action="store_true", help="imprime resposta e trace em JSON")
    args = parser.parse_args(argv)

    for name, value in (
        ("HF_HUB_DISABLE_PROGRESS_BARS", "1"),
        ("TRANSFORMERS_VERBOSITY", "error"),
        ("TQDM_DISABLE", "1"),
    ):
        os.environ.setdefault(name, value)

    settings = get_settings()
    if settings.anthropic_api_key is None and not os.environ.get("ANTHROPIC_API_KEY"):
        print("Defina ANTHROPIC_API_KEY em backend/.env (veja .env.example na raiz).")
        return 2

    corpus_dir = settings.scenarios_dir / args.scenario if args.scenario else settings.corpus_dir
    agent = LinaAgent(build_index(corpus_dir), settings=settings)
    try:
        result = agent.answer(args.question, args.date, args.client)
    finally:
        agent.telemetry.force_flush()
    if args.json:
        print(result.model_dump_json(indent=2))
    else:
        print(format_result(result))
    return 0


if __name__ == "__main__":
    sys.exit(main())
