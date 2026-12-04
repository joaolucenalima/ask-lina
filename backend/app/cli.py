"""Ask Lina a question from the terminal.

Examples (from backend/, with ANTHROPIC_API_KEY in backend/.env):
    uv run python -m app.cli "Qual o prazo de resposta a reclamações?" --date 2026-10-28
    uv run python -m app.cli "Enviei a ficha e o comprovante. Que documento falta no meu cadastro?"
    uv run python -m app.cli "Qual o prazo para responder a uma reclamação?" --scenario adversarial
    uv run python -m app.cli "Quanto custa o extrato avulso?" --session demo
    uv run python -m app.cli "E se eu pedir três?" --session demo      # follow-up (memory)
"""

from __future__ import annotations

import argparse
import os
import sys
from collections.abc import Sequence
from datetime import date

from app.agent.loop import LinaAgent
from app.agent.memory import SESSION_ID
from app.agent.schemas import AgentResult
from app.config import get_settings
from app.retrieval.index import CorpusIndex, build_index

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


def _parse_session(value: str) -> str:
    if not SESSION_ID.match(value):
        raise argparse.ArgumentTypeError("use de 1 a 64 caracteres: letras, números, _ ou -")
    return value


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
            *(
                [f"resposta do cache (trace original {trace.cached_trace_id})"]
                if trace.cache_hit else []
            ),
            *(
                [f"sessão {trace.session_id}: {trace.history_turns} turno(s) anteriores enviados"]
                if trace.session_id else []
            ),
            (f"tokens: entrada {usage.input_tokens}, saída {usage.output_tokens}, "
            f"cache lido {usage.cache_read_input_tokens}, "
            f"cache gravado {usage.cache_creation_input_tokens}"),
        ]
        guard = trace.guard
        if guard.input_flags or guard.document_flags:
            lines.append(
                f"sinais de injeção: pergunta {guard.input_flags or '-'}; "
                f"documentos {guard.document_flags or '-'}; reforço: {guard.reinforcements or '-'}"
            )
        problems = (
            guard.blocking_problems + guard.number_problems + guard.promise_problems
            + guard.dropped_citations
        )
        if guard.input_rejected:
            problems.insert(0, f"entrada rejeitada: {guard.input_rejected}")
        if problems:
            lines.append("guard: " + "; ".join(problems))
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
    parser.add_argument(
        "--scenario", choices=("adversarial", "conflict", "conflict_with_priority", "no_fees"), help="base de teste"
    )
    parser.add_argument(
        "--session", type=_parse_session,
        help="id da conversa: guarda os últimos turnos para perguntas de acompanhamento",
    )
    parser.add_argument("--no-cache", action="store_true", help="ignora o cache de respostas")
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

    if args.no_cache:
        settings = settings.model_copy(update={"response_cache_enabled": False})
    corpus_dir = settings.scenarios_dir / args.scenario if args.scenario else settings.corpus_dir
    index: CorpusIndex | None = None
    index_error = None
    try:
        index = build_index(corpus_dir, settings=settings)
    except Exception as error:  # noqa: BLE001 - any index failure → degraded mode (abstain)
        index_error = f"{type(error).__name__}: {error}"
        print(f"Aviso: índice indisponível ({index_error}); modo degradado.", file=sys.stderr)
    agent = LinaAgent(index, settings=settings, index_error=index_error, origin="cli")
    if args.session and not agent.memory.ping():
        print(
            f"--session usa o Redis ({settings.redis_url}), que não respondeu. "
            "Suba com `docker compose up -d redis` (na raiz) ou rode sem --session."
        )
        return 2
    try:
        result = agent.answer(args.question, args.date, session_id=args.session)
    finally:
        agent.telemetry.force_flush()
    if args.json:
        print(result.model_dump_json(indent=2))
    else:
        print(format_result(result))
        if agent.traces:
            print(
                f"eventos do trace em {agent.traces.directory} — ver com: "
                f"uv run python -m app.observability.tracing {result.trace.trace_id}"
            )
    return 0


if __name__ == "__main__":
    sys.exit(main())
