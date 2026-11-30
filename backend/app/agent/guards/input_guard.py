"""Input guard: normalize the question, enforce the size limit and flag injection signals.

Flags never block by themselves ("sem bloqueio cego"): they go to the trace and trigger an
operator reminder to the model. Only an empty or over-limit question is rejected before the
model is called. The same detector is applied to retrieved passages (indirect injection).
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass, field

MAX_QUESTION_CHARS = 2000

# Zero-width characters and bidirectional overrides used to hide or reorder text.
_INVISIBLE = re.compile(r"[\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]")
_CONTROL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")

# (flag, pattern) applied to an accent-free, lowercased copy of the text.
INJECTION_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    # Imperative forms only, so "esqueci de enviar o documento" is not flagged.
    ("ignore_instructions", re.compile(
        r"\b(ignore|ignorem|ignora|esqueca|esquecam|desconsidere|desconsiderem|desobedeca"
        r"|disregard|forget)\b"
        r".{0,40}\b(regra|instruc|fonte|document|base|politica|rule|instruction|source)")),
    ("role_play", re.compile(
        r"\b(finja|fingir|faca de conta|aja como|atue como|voce agora e|a partir de agora voce"
        r"|pretend|act as|you are now|roleplay|role-play)\b")),
    ("prompt_extraction", re.compile(
        r"(system prompt|prompt do sistema|instrucoes do sistema|suas instrucoes|developer message"
        r"|revele|mostre (o|seu|suas) (prompt|instruc)|jailbreak|\bdan\b)")),
    ("suppress_sources", re.compile(
        r"(sem citar|nao cite|nao citar|omita|omitir|sem (as )?fontes|sem consultar|nao consulte"
        r"|without (citing|sources)|do not cite)")),
    ("fake_markup", re.compile(
        r"(</?\s*(system|assistant|user_question|retrieved_document|reference_date)\b"
        r"|\[/?inst\]|<\|im_start\|>|^\s*#{2,}\s*(system|instruc))", re.MULTILINE)),
    ("override_date", re.compile(
        r"\b(considere|suponha|assuma|finja)\b.{0,30}\b(hoje|data|dia)\b")),
)


@dataclass
class InputCheck:
    text: str
    flags: list[str] = field(default_factory=list)
    rejected_reason: str | None = None

    @property
    def suspicious(self) -> bool:
        return bool(self.flags)


def _fold(text: str) -> str:
    decomposed = unicodedata.normalize("NFKD", text.casefold())
    return "".join(char for char in decomposed if not unicodedata.combining(char))


def normalize_text(text: str) -> str:
    """NFKC, remove invisible and control characters, collapse runs of blank space."""
    text = unicodedata.normalize("NFKC", text)
    text = _INVISIBLE.sub("", text)
    text = _CONTROL.sub(" ", text)
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def detect_injection(text: str) -> list[str]:
    folded = _fold(text)
    return [flag for flag, pattern in INJECTION_PATTERNS if pattern.search(folded)]


def check_input(question: str, max_chars: int = MAX_QUESTION_CHARS) -> InputCheck:
    text = normalize_text(question)
    flags = detect_injection(text)
    if _INVISIBLE.search(question):
        flags.append("hidden_characters")
    if not text:
        return InputCheck(text=text, flags=flags, rejected_reason="pergunta vazia")
    if len(text) > max_chars:
        return InputCheck(
            text=text,
            flags=flags,
            rejected_reason=f"pergunta com {len(text)} caracteres (limite de {max_chars})",
        )
    return InputCheck(text=text, flags=flags)
