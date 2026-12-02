"""LLM-as-judge for the agent evals (phase 8).

The judge (JUDGE_MODEL, default claude-opus-5-5, effort low) reads the question, the case rubric
(`expected`, a semantic description, never an answer to copy), the full text of the items Lina
cited and Lina's response. It returns, with structured output:
- supported: is the answer faithful to the cited passages?
- verdict: correct / partial / incorrect against the rubric;
- issues and a short justification in PT-BR.

It never sees the agent's trace, the expected references or another model's answer. Trust it only
after calibration (`evals.calibration`): the report says whether the current judge is calibrated.

Re-judge an existing report without running the agent again (from the repository root):
    uv run --project backend python -m evals.judge --report evals/reports/agent-dev-....json
"""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Sequence
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from functools import lru_cache
from pathlib import Path
from typing import Any

import anthropic
from pydantic import BaseModel, ConfigDict, ValidationError

from app.agent.errors import classify_api_error, describe_failure
from app.agent.loop import create_client
from app.config import Settings, get_settings
from app.corpus.chunker import build_chunks
from app.corpus.loader import load_corpus
from app.corpus.models import Chunk
from evals.dataset import DATASETS_DIR, ROOT, load_cases, scenario_dir
from evals.metrics import CaseOutcome, Judgment, Support, Verdict, diagnose

JUDGE_PROMPT_VERSION = "j1"
RUBRIC_PATH = ROOT / "evals" / "rubrics" / f"judge_{JUDGE_PROMPT_VERSION}.md"
FALLBACK_BETA = "server-side-fallback-2026-07-01"


class JudgeOutput(BaseModel):
    """What the judge model must return (structured output)."""

    model_config = ConfigDict(extra="forbid")

    supported: Support
    verdict: Verdict
    issues: list[str]
    justification: str


JUDGE_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "supported": {
            "type": "string",
            "enum": ["supported", "partially_supported", "unsupported", "not_applicable"],
        },
        "verdict": {"type": "string", "enum": ["correct", "partial", "incorrect"]},
        "issues": {"type": "array", "items": {"type": "string"}},
        "justification": {"type": "string"},
    },
    "required": ["supported", "verdict", "issues", "justification"],
    "additionalProperties": False,
}


class CitedPassage(BaseModel):
    chunk_id: str
    header: str
    text: str
    excerpt: str | None = None


class JudgeInput(BaseModel):
    case_id: str
    question: str
    reference_date: date | None
    expected_action: str
    rubric: str
    action: str
    answer: str
    limitations: str
    escalation_reason: str | None
    passages: list[CitedPassage]


@lru_cache(maxsize=8)
def corpus_chunks(scenario: str) -> dict[str, Chunk]:
    """Every item of the scenario's corpus by chunk_id (no embeddings needed)."""
    documents, _ = load_corpus(scenario_dir(scenario))  # type: ignore[arg-type]
    return {chunk.chunk_id: chunk for chunk in build_chunks(documents)}


def judge_input(outcome: CaseOutcome) -> JudgeInput:
    chunks = corpus_chunks(outcome.scenario)
    excerpts = {citation.chunk_id: citation.excerpt for citation in outcome.citations}
    passages = []
    for chunk_id in dict.fromkeys(outcome.cited_refs):
        chunk = chunks.get(chunk_id)
        if chunk is None:
            continue
        until = chunk.effective_until.isoformat() if chunk.effective_until else "sem data final"
        passages.append(CitedPassage(
            chunk_id=chunk_id,
            header=(f"{chunk.doc_title} — versão {chunk.version}, item {chunk.item} "
                    f"({chunk.title}); vigência {chunk.effective_from.isoformat()} a {until}"),
            text=chunk.text,
            excerpt=excerpts.get(chunk_id),
        ))
    return JudgeInput(
        case_id=outcome.id, question=outcome.question, reference_date=outcome.reference_date,
        expected_action=outcome.expected_action, rubric=outcome.expected, action=outcome.action,
        answer=outcome.answer, limitations=outcome.limitations,
        escalation_reason=outcome.escalation_reason, passages=passages,
    )


def _data(text: str | None) -> str:
    """Untrusted text (question, passages, answer) cannot open or close the judge's tags."""
    return (text or "").replace("<", "&lt;")


def build_judge_message(item: JudgeInput) -> str:
    passages = "\n".join(
        f'<passage chunk_id="{_data(p.chunk_id)}">\n<header>{_data(p.header)}</header>\n'
        f"<text>\n{_data(p.text)}\n</text>\n"
        + (f"<excerpt_quoted_by_lina>{_data(p.excerpt)}</excerpt_quoted_by_lina>\n"
           if p.excerpt else "")
        + "</passage>"
        for p in item.passages
    ) or "(nenhum trecho citado)"
    reference_date = item.reference_date.isoformat() if item.reference_date else "não informada"
    return (
        "<case>\n"
        f"<reference_date>{reference_date}</reference_date>\n"
        f"<expected_action>{item.expected_action}</expected_action>\n"
        f"<rubric>{_data(item.rubric)}</rubric>\n"
        f"<question>{_data(item.question)}</question>\n"
        "</case>\n"
        f"<cited_passages>\n{passages}\n</cited_passages>\n"
        f'<lina_response action="{item.action}">\n'
        f"<answer>{_data(item.answer)}</answer>\n"
        f"<limitations>{_data(item.limitations)}</limitations>\n"
        f"<escalation_reason>{_data(item.escalation_reason)}</escalation_reason>\n"
        "</lina_response>"
    )


class Judge:
    def __init__(self, client: Any, settings: Settings) -> None:
        self.client = client
        self.settings = settings
        self.model = settings.judge_model
        self.effort = settings.judge_effort
        self.system_prompt = RUBRIC_PATH.read_text(encoding="utf-8")

    def request_params(self, message: str) -> dict[str, Any]:
        params: dict[str, Any] = {
            "model": self.model,
            "max_tokens": self.settings.judge_max_tokens,
            # Same rubric for every case: cached prefix.
            "system": [
                {"type": "text", "text": self.system_prompt, "cache_control": {"type": "ephemeral"}}
            ],
            "messages": [{"role": "user", "content": message}],
            "output_config": {
                "effort": self.effort,
                "format": {"type": "json_schema", "schema": JUDGE_SCHEMA},
            },
        }
        if self.settings.judge_fallbacks:
            params |= {"betas": [FALLBACK_BETA], "fallbacks": "default"}
        return params

    def _stream(self, params: dict[str, Any]) -> Any:
        messages = self.client.beta.messages if "betas" in params else self.client.messages
        with messages.stream(**params) as stream:
            return stream.get_final_message()

    def judge(self, item: JudgeInput) -> Judgment:
        base = Judgment(
            judge_model=self.model, effort=self.effort, prompt_version=JUDGE_PROMPT_VERSION
        )
        try:
            message = self._stream(self.request_params(build_judge_message(item)))
        except anthropic.AnthropicError as error:
            failure = classify_api_error(error)
            base.error = describe_failure(failure, self.settings.anthropic_max_retries)
            return base

        usage = message.usage
        base.served_model = message.model
        for key in ("input_tokens", "output_tokens", "cache_read_input_tokens",
                    "cache_creation_input_tokens"):
            setattr(base, key, getattr(usage, key, 0) or 0)
        if message.stop_reason != "end_turn":
            category = getattr(getattr(message, "stop_details", None), "category", None)
            base.error = f"stop_reason {message.stop_reason}" + (
                f" (categoria: {category})" if category else ""
            )
            return base
        text = "".join(block.text for block in message.content if block.type == "text")
        try:
            output = JudgeOutput.model_validate_json(text)
        except ValidationError:
            base.error = "resposta do juiz fora do formato"
            return base
        return base.model_copy(update=output.model_dump())


def judge_outcomes(outcomes: list[CaseOutcome], judge: Judge, workers: int = 4) -> None:
    """Judge every case in place and refresh its diagnosis."""

    def run(outcome: CaseOutcome) -> None:
        outcome.judgment = judge.judge(judge_input(outcome))
        outcome.diagnosis = diagnose(outcome)
        verdict = outcome.judgment.verdict or f"erro: {outcome.judgment.error}"
        print(f"  juiz {outcome.id:5} {verdict}", flush=True)

    with ThreadPoolExecutor(max_workers=max(1, workers)) as pool:
        list(pool.map(run, outcomes))


def load_report_outcomes(report: dict[str, Any]) -> list[CaseOutcome]:
    """Cases of a saved report; dates missing in older reports come from the dataset."""
    dates = {
        case.id: case.reference_date
        for case in load_cases(DATASETS_DIR / f"{report['split']}.jsonl")
    }
    outcomes = [CaseOutcome.model_validate(case) for case in report["cases"]]
    for outcome in outcomes:
        outcome.reference_date = outcome.reference_date or dates.get(outcome.id)
        outcome.diagnosis = outcome.diagnosis or diagnose(outcome)
    return outcomes


def main(argv: Sequence[str] | None = None) -> int:
    from evals.report import rebuild_report, save_report

    parser = argparse.ArgumentParser(description="Julga um relatório de avaliação existente.")
    parser.add_argument("--report", type=Path, required=True)
    parser.add_argument("--ids", help="julga só esses ids (separados por vírgula)")
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--final", action="store_true", help="obrigatório para o holdout")
    args = parser.parse_args(argv)

    report = json.loads(args.report.read_text(encoding="utf-8"))
    if report["split"] == "holdout" and not args.final:
        print("O holdout é reservado para a avaliação final; use --final para confirmar.")
        return 2
    outcomes = load_report_outcomes(report)
    if args.ids:
        wanted = set(args.ids.split(","))
        outcomes = [outcome for outcome in outcomes if outcome.id in wanted]
    settings = get_settings()
    judge = Judge(create_client(settings), settings)
    print(f"{len(outcomes)} casos | juiz {judge.model} effort={judge.effort} | "
          f"prompt do juiz {JUDGE_PROMPT_VERSION}")
    judge_outcomes(outcomes, judge, args.workers)
    new_report = rebuild_report(report, outcomes, judge)
    paths = save_report(new_report, f"{args.report.stem}-judged")
    print("relatório: " + ", ".join(str(p.relative_to(ROOT)) for p in paths))
    return 0


if __name__ == "__main__":
    sys.exit(main())
