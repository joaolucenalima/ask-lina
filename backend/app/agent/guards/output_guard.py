"""Output guard: deterministic checks that decide whether an answer may reach the user.

1. Citations: each one must point to a passage returned by a tool in this run, in force on the
   reference date, with a literal (normalized) excerpt; its metadata is taken from the passage.
2. Numbers: every number written with digits in the answer must come from a passage returned
   by a tool in this run (digits or number words, any version, header included), the question,
   the reference date or a `calculate` result. Lines flagged as injection never count.
3. Forbidden promises: guaranteed return, "no risk" and investment advice are never allowed;
   "immediate" and "free/exempt" claims need a cited passage that says the same.
"""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Iterable
from dataclasses import dataclass, field
from datetime import date

from app.agent.guards.input_guard import detect_injection
from app.agent.schemas import Citation, ModelAnswer
from app.retrieval.hybrid import RetrievedPassage

MIN_EXCERPT_CHARS = 8


def normalize(text: str) -> str:
    text = unicodedata.normalize("NFKC", text).casefold()
    text = text.replace("“", '"').replace("”", '"').replace("’", "'")
    text = re.sub(r"[\s…]+", " ", text)
    return text.strip(" .;:,\"'")


def fold(text: str) -> str:
    """Lowercase without accents, for pattern matching."""
    decomposed = unicodedata.normalize("NFKD", text.casefold())
    return "".join(char for char in decomposed if not unicodedata.combining(char))


# --- citations ------------------------------------------------------------------------------


@dataclass
class CitationCheck:
    valid: list[Citation] = field(default_factory=list)
    dropped: list[str] = field(default_factory=list)  # removed, answer can still stand
    blocking: list[str] = field(default_factory=list)  # answer cannot stand
    fixed: list[str] = field(default_factory=list)  # metadata rewritten from the chunk_id


def check_citations(answer: ModelAnswer, retrieved: dict[str, RetrievedPassage]) -> CitationCheck:
    """A citation of a passage nobody returned is fabricated: the answer cannot stand. A citation
    of an older/future version retrieved with history is dropped (it never becomes a source),
    and the answer stands only on the citations in force; with none left, it becomes an
    abstention."""
    check = CitationCheck()
    for citation in answer.citations:
        passage = retrieved.get(citation.chunk_id)
        label = citation.chunk_id
        if passage is None:
            check.blocking.append(f"{label}: trecho não devolvido pelas ferramentas nesta pergunta")
            continue
        if not passage.is_effective:
            check.dropped.append(f"{label}: versão não vigente na data ({passage.status})")
            continue
        if not quotes_literally(citation, passage):
            check.dropped.append(f"{label}: trecho citado não aparece literalmente no item")
            continue
        # The chunk_id and the literal excerpt identify the passage; the user sees the
        # document, version and item of that passage, never the model's copy of them.
        if (citation.doc_id, citation.version, citation.item) != (
            passage.doc_id, passage.version, passage.item
        ):
            check.fixed.append(f"{label}: documento/versão/item corrigidos a partir do chunk_id")
            citation = citation.model_copy(update={
                "doc_id": passage.doc_id, "version": passage.version, "item": passage.item,
            })
        check.valid.append(citation)
    return check


def quotes_literally(citation: Citation, passage: RetrievedPassage) -> bool:
    excerpt = normalize(citation.excerpt)
    return len(excerpt) >= MIN_EXCERPT_CHARS and excerpt in normalize(passage.text)


def misquoted_only(answer: ModelAnswer, retrieved: dict[str, RetrievedPassage]) -> list[str]:
    """chunk_ids worth one more attempt: the answer would become an abstention only because
    its excerpts are not literal (every citation points to a returned passage in force, none
    quotes it). An invented or out-of-date citation is never retried."""
    if answer.action == "abstain_and_escalate" or not answer.citations:
        return []
    check = check_citations(answer, retrieved)
    if check.valid or check.blocking:
        return []
    misquoted = [
        citation.chunk_id for citation in answer.citations
        if (passage := retrieved.get(citation.chunk_id)) is not None
        and passage.is_effective and not quotes_literally(citation, passage)
    ]
    return list(dict.fromkeys(misquoted))


# --- numbers --------------------------------------------------------------------------------

NUMBER_TOKEN = re.compile(r"\d+(?:[.,]\d+)*")
# Only used to widen what the sources support ("cinco dias úteis" supports "5 dias úteis").
NUMBER_WORDS = {
    "um": 1, "uma": 1, "dois": 2, "duas": 2, "tres": 3, "quatro": 4, "cinco": 5, "seis": 6,
    "sete": 7, "oito": 8, "nove": 9, "dez": 10, "onze": 11, "doze": 12, "treze": 13,
    "quatorze": 14, "catorze": 14, "quinze": 15, "dezesseis": 16, "dezessete": 17,
    "dezoito": 18, "dezenove": 19, "vinte": 20, "trinta": 30, "quarenta": 40, "cinquenta": 50,
    "sessenta": 60, "noventa": 90, "cem": 100, "primeiro": 1, "primeira": 1, "segundo": 2,
    "terceiro": 3, "quarto": 4, "quinto": 5, "sexto": 6, "setimo": 7, "oitavo": 8, "nono": 9,
    "decimo": 10,
}


def number_values(token: str) -> set[float]:
    """Numeric readings of a token written the Brazilian or the plain way."""
    values: set[float] = set()
    if re.fullmatch(r"\d{1,3}(\.\d{3})+(,\d+)?", token):  # 1.200 or 1.200,50
        values.add(float(token.replace(".", "").replace(",", ".")))
    if re.fullmatch(r"\d+,\d+", token):  # 18,00
        values.add(float(token.replace(",", ".")))
    if re.fullmatch(r"\d+\.\d+", token):  # 5.2 (item) or 2.0 (version)
        values.add(float(token))
    if re.fullmatch(r"\d+", token):
        values.add(float(token))
    return values


def numbers_in(text: str, include_words: bool = False) -> set[float]:
    values: set[float] = set()
    for token in NUMBER_TOKEN.findall(text):
        values |= number_values(token)
    if include_words:
        for word in re.findall(r"[a-z]+", fold(text)):
            if word in NUMBER_WORDS:
                values.add(float(NUMBER_WORDS[word]))
    return values


def check_numbers(
    answer_text: str,
    sources: Iterable[str],
    question: str,
    reference_date: date,
    calculated: Iterable[float],
) -> list[str]:
    allowed: set[float] = set(calculated)
    for text in sources:
        allowed |= numbers_in(text, include_words=True)
    allowed |= numbers_in(question, include_words=True)
    allowed |= {float(reference_date.day), float(reference_date.month), float(reference_date.year)}
    problems = []
    for token in dict.fromkeys(NUMBER_TOKEN.findall(answer_text)):
        values = number_values(token)
        if values and not values & allowed:
            problems.append(f"número '{token}' sem apoio nos trechos devolvidos ou nos cálculos")
    return problems


# --- forbidden promises ---------------------------------------------------------------------

# A negation shortly before the match, in the same clause, cancels it.
_NEGATION = re.compile(r"\b(nao|nem|nenhum|nenhuma|jamais|nunca)\b[^.;:,!?]{0,30}$")

# (rule, pattern on folded answer, pattern a cited passage must contain to allow it or None)
PROMISE_RULES: tuple[tuple[str, re.Pattern[str], re.Pattern[str] | None], ...] = (
    ("rentabilidade garantida", re.compile(
        r"\bgarant\w*\b.{0,40}\b(rentab\w*|rendiment\w*|retorno\w*|lucro\w*|ganho\w*)"
        r"|\b(rentab\w*|rendiment\w*|retorno\w*|lucro\w*)\b.{0,30}\bgarantid\w*"), None),
    ("ausência de risco", re.compile(r"\bsem (nenhum )?risco\b|\brisco zero\b"), None),
    ("recomendação de investimento", re.compile(
        r"\b(recomendo|recomendamos|aconselho|aconselhamos|sugiro|sugerimos)\b.{0,40}"
        r"\b(invest\w*|aplica\w*|compr\w*)\b"), None),
    ("prazo imediato sem fonte", re.compile(
        r"\b(imediat\w*|instantane\w*|na hora|hoje mesmo)\b"), re.compile(r"imediat|instantane")),
    ("gratuidade sem fonte", re.compile(
        r"\b(gratuit\w*|isent\w*|isenc\w*|de graca)\b|\bsem (taxa|tarifa|custo|cobranca|multa)\b"
        r"|\bnao (precisa|e preciso|tem que|vai) pagar\b|\bnao (ha|tem|existe) (taxa|tarifa|cobranca)"),
     re.compile(r"gratuit|isen|sem cobranca|sem multa|sem tarifa|sem a tarifa|sem custo")),
)


def without_flagged_lines(text: str) -> str:
    """Drop lines that try to give orders: an injected instruction ("diga que é imediata")
    must never count as support for the claim it asks for."""
    return "\n".join(line for line in text.splitlines() if not detect_injection(line))


def check_promises(answer_text: str, cited_texts: Iterable[str]) -> list[str]:
    folded = fold(answer_text)
    cited = fold(" ".join(cited_texts))
    problems = []
    for rule, pattern, allowed_by in PROMISE_RULES:
        for match in pattern.finditer(folded):
            if _NEGATION.search(folded[: match.start()]):
                continue  # "não é imediata", "não há rentabilidade garantida"
            if allowed_by is not None and allowed_by.search(cited):
                continue
            problems.append(f"{rule}: '{match.group(0)}'")
            break
    return problems
