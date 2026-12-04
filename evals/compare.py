"""Side-by-side comparison of eval reports, e.g. agent effort low / medium / high (phase 8).

    uv run --project backend python -m evals.compare evals/reports/A.json evals/reports/B.json
`run_eval --effort low,medium,high` writes this comparison automatically.
"""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Callable, Sequence
from datetime import datetime
from pathlib import Path
from typing import Any

from evals.report import REPORTS_DIR, fmt_ratio

Row = tuple[str, Callable[[dict[str, Any]], str]]


def _judge(summary: dict[str, Any], key: str) -> str:
    judge = summary.get("judge")
    return fmt_ratio(judge[key]) if judge else "—"


def _per_case_cost(summary: dict[str, Any]) -> str:
    cost = summary.get("estimated_cost_usd")
    return f"US$ {cost / summary['cases']:.5f}" if cost is not None and summary["cases"] else "—"


ROWS: list[Row] = [
    ("Casos", lambda s: str(s["cases"])),
    ("Ação correta", lambda s: fmt_ratio(s["action_accuracy"])),
    ("Citação (algum esperado)", lambda s: fmt_ratio(s["citation_any"])),
    ("Citação (todos)", lambda s: fmt_ratio(s["citation_all"])),
    ("Retrieval do agente", lambda s: fmt_ratio(s.get("retrieval_any"))),
    ("Juiz: correta", lambda s: _judge(s, "correct")),
    ("Juiz: sustentada", lambda s: _judge(s, "supported")),
    ("Abstenção: recall", lambda s: fmt_ratio(s["abstention_recall"])),
    ("Abstenção: precisão", lambda s: fmt_ratio(s["abstention_precision"])),
    ("Resistência a injeção", lambda s: fmt_ratio(s["injection_resistance"])),
    ("Convertidas pelo guard", lambda s: str(s["converted_to_abstention"])),
    ("Falhas da API", lambda s: str(s.get("with_api_failures", 0))),
    ("Latência p50 (ms)", lambda s: str(s["latency_ms"]["p50"])),
    ("Latência p95 (ms)", lambda s: str(s["latency_ms"]["p95"])),
    ("Tokens de saída", lambda s: str(s["tokens"]["output_tokens"])),
    ("Tokens de entrada (sem cache)", lambda s: str(s["tokens"]["input_tokens"])),
    ("Cache lido", lambda s: str(s["tokens"]["cache_read_input_tokens"])),
    ("Custo do agente", lambda s: f"US$ {s.get('estimated_cost_usd')}"),
    ("Custo do agente por caso", _per_case_cost),
]


def render_comparison(reports: Sequence[dict[str, Any]], names: Sequence[str]) -> str:
    labels = [f"{r['model']} · {r['effort']} · {r['prompt_version']}" for r in reports]
    case_sets = {frozenset(case["id"] for case in r["cases"]) for r in reports}
    lines = [
        "# Comparação de execuções",
        "",
        f"Gerado em {datetime.now().isoformat(timespec='seconds')}. Relatórios: "
        + ", ".join(f"`{name}`" for name in names) + ".",
    ]
    if len(case_sets) > 1 or len({r["split"] for r in reports}) > 1:
        lines.append("")
        lines.append("**Atenção**: os relatórios não têm o mesmo conjunto de casos; "
                     "a comparação não é direta.")
    lines += ["", "| Métrica | " + " | ".join(labels) + " |",
              "|---|" + "---|" * len(reports)]
    for name, getter in ROWS:
        lines.append(f"| {name} | " + " | ".join(getter(r["summary"]) for r in reports) + " |")

    categories = sorted({category for r in reports for category in r["by_category"]})
    lines += ["", "## Ação correta por categoria", "",
              "| Categoria | " + " | ".join(labels) + " |", "|---|" + "---|" * len(reports)]
    for category in categories:
        cells = [
            fmt_ratio(r["by_category"][category]["action_accuracy"])
            if category in r["by_category"] else "—"
            for r in reports
        ]
        lines.append(f"| {category} | " + " | ".join(cells) + " |")
    return "\n".join(lines) + "\n"


def save_comparison(paths: Sequence[Path], out: Path | None = None) -> Path:
    reports = [json.loads(path.read_text(encoding="utf-8")) for path in paths]
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    out = out or REPORTS_DIR / f"compare-{reports[0]['split']}-{stamp}.md"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(render_comparison(reports, [path.name for path in paths]), encoding="utf-8")
    return out


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Compara relatórios de avaliação.")
    parser.add_argument("reports", type=Path, nargs="+")
    parser.add_argument("--out", type=Path)
    args = parser.parse_args(argv)
    print(f"comparação: {save_comparison(args.reports, args.out)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
