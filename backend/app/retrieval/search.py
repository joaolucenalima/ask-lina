"""Command line to try the retrieval by hand.

Examples (from backend/):
    uv run python -m app.retrieval.search "qual o prazo de resposta a reclamações?" --date 2026-10-28
    uv run python -m app.retrieval.search "tarifa de extrato histórico" --history --full
    uv run python -m app.retrieval.search --item regulamento 5.2 --date 2026-09-15
    uv run python -m app.retrieval.search --list --date 2027-01-15
"""

from __future__ import annotations

import argparse
import os
import sys
from collections.abc import Sequence
from datetime import date
from typing import get_args

from app.config import Settings, get_settings
from app.corpus.models import describe_validity
from app.retrieval.embeddings import Embedder
from app.retrieval.hybrid import RetrievedPassage, SearchMode
from app.retrieval.index import CorpusIndex, build_index

SCENARIOS = ("adversarial", "conflict", "conflict_with_priority", "no_fees")
PREVIEW_CHARS = 110
STATUS_LABELS = {"effective": "VIGENTE", "superseded": "SUBSTITUÍDO", "future": "FUTURO"}


def _parse_date(value: str) -> date:
    try:
        return date.fromisoformat(value)
    except ValueError as error:
        raise argparse.ArgumentTypeError(f"data inválida '{value}', use AAAA-MM-DD") from error


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="python -m app.retrieval.search",
        description="Busca trechos na base documental fictícia (RAG da Lina).",
    )
    parser.add_argument("query", nargs="?", help="frase ou pergunta a buscar")
    parser.add_argument(
        "--date", type=_parse_date, default=date.today(),
        help="data de referência AAAA-MM-DD (padrão: hoje)",
    )
    parser.add_argument("--top-n", type=int, default=None, help="quantidade de resultados")
    parser.add_argument(
        "--history", action="store_true", help="inclui versões antigas e futuras, marcadas"
    )
    parser.add_argument("--mode", choices=get_args(SearchMode), default="hybrid")
    parser.add_argument("--doc", help="restringe a um documento (doc_id), ex.: kyc")
    parser.add_argument("--scenario", choices=SCENARIOS, help="usa uma variante de teste")
    parser.add_argument("--full", action="store_true", help="mostra o texto completo")
    parser.add_argument(
        "--item", nargs=2, metavar=("DOC_ID", "ITEM"), help="busca exata do item vigente"
    )
    parser.add_argument("--list", action="store_true", help="lista os documentos vigentes")
    return parser


def _format_passage(position: int, passage: RetrievedPassage, full: bool) -> str:
    score = f"{passage.score:.4f}" if passage.score is not None else "  -   "
    marker = "" if passage.is_effective else f"  [{STATUS_LABELS[passage.status]}]"
    text = passage.text if full or len(passage.text) <= PREVIEW_CHARS else (
        passage.text[:PREVIEW_CHARS].rstrip() + "…"
    )
    lines = [f"{position:>2}. {score}  {passage.chunk_id}{marker}", f"    {passage.header}"]
    if passage.superseded_by and not passage.is_effective:
        lines.append(f"    substituído por: {passage.superseded_by}")
    lines.append(f"    {text}")
    return "\n".join(lines)


def run(args: argparse.Namespace, index: CorpusIndex) -> int:
    scenario = args.scenario or "official"
    print(f"data de referência: {args.date.isoformat()} | base: {scenario}\n")

    if args.list:
        for document in index.list_effective_documents(args.date):
            validity = describe_validity(document.effective_from, document.effective_until)
            print(
                f"- {document.doc_id}@{document.version}  {document.title}\n"
                f"  {validity} | itens: {', '.join(document.items)}"
            )
        return 0

    if args.item:
        doc_id, number = args.item
        passage = index.get_item(doc_id, number, args.date)
        if passage is None:
            print(f"Nenhuma versão vigente de {doc_id} item {number} em {args.date}.")
            return 1
        print(_format_passage(1, passage, full=True))
        return 0

    results = index.search(
        args.query,
        args.date,
        top_n=args.top_n,
        include_history=args.history,
        doc_id=args.doc,
        mode=args.mode,
    )
    if not results:
        print("Nenhum trecho encontrado.")
        return 1
    print(f'busca: "{args.query}" | modo: {args.mode}\n')
    print("\n\n".join(_format_passage(i, p, args.full) for i, p in enumerate(results, start=1)))
    return 0


def main(
    argv: Sequence[str] | None = None,
    embedder: Embedder | None = None,
    settings: Settings | None = None,
) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    if not args.list and not args.item and not args.query:
        parser.error("informe uma frase, --item DOC_ID ITEM ou --list")

    # Quiet model loading: no download progress bars or advisory warnings.
    for name, value in (
        ("HF_HUB_DISABLE_PROGRESS_BARS", "1"),
        ("HF_HUB_DISABLE_SYMLINKS_WARNING", "1"),
        ("TRANSFORMERS_VERBOSITY", "error"),
        ("TQDM_DISABLE", "1"),
    ):
        os.environ.setdefault(name, value)

    settings = settings or get_settings()
    corpus_dir = settings.scenarios_dir / args.scenario if args.scenario else settings.corpus_dir
    index = build_index(corpus_dir, embedder, settings)
    return run(args, index)


if __name__ == "__main__":
    sys.exit(main())
