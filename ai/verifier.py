"""Strict numeric and structural verification of generated commentary."""

from __future__ import annotations

import re
from dataclasses import dataclass

from ai.prompt_builder import PLACEHOLDER_RE, commentary_text, unknown_placeholders
from ai.schema import AICommentary

NUMBER_RE = re.compile(
    r"(?<![\w])[-+]?\d{1,3}(?:[ \u00a0\u202f]\d{3})*(?:[.,]\d+)?(?![\w])"
)
SPACE_RE = re.compile(r"[\s\u00a0\u202f]")


@dataclass(frozen=True)
class VerificationResult:
    ok: bool
    problems: tuple[str, ...]
    numbers: tuple[float, ...]


def numeric_tokens(text: str) -> list[str]:
    return [match.group(0) for match in NUMBER_RE.finditer(text)]


def normalize_number(token: str) -> float:
    cleaned = SPACE_RE.sub("", token).replace(",", ".")
    return float(cleaned)


def _decimals(token: str) -> int:
    cleaned = token.replace(",", ".")
    return len(cleaned.split(".", 1)[1]) if "." in cleaned else 0


def _close_enough(value: float, approved: set[float], decimals: int) -> bool:
    tolerance = max(0.0005, 0.5 * (10 ** -decimals))
    return any(abs(value - candidate) <= tolerance for candidate in approved)


def verify_commentary(
    commentary: AICommentary,
    approved: set[float],
    allowed_finding_codes: list[str],
    max_words: int = 700,
    max_recommendations: int = 5,
) -> VerificationResult:
    problems: list[str] = []
    text = commentary_text(commentary)

    if commentary.source == "llm" and PLACEHOLDER_RE.search(text):
        problems.append("placeholders non résolus")
    unresolved = unknown_placeholders(text)
    if unresolved:
        problems.append(f"placeholders inconnus: {', '.join(unresolved)}")
    if len(commentary.sections) > 4:
        problems.append("trop de sections")
    if len(commentary.recommendations) > max_recommendations:
        problems.append("trop de recommandations")
    if len(text.split()) > max_words:
        problems.append("commentaire trop long")

    allowed = set(allowed_finding_codes)
    for recommendation in commentary.recommendations:
        if recommendation.finding_code not in allowed:
            problems.append(
                f"recommandation sans finding autorisé: {recommendation.finding_code}"
            )
        if not recommendation.title.strip() or not recommendation.text.strip():
            problems.append("recommandation vide")

    seen: set[str] = set()
    parsed: list[float] = []
    for token in numeric_tokens(text):
        value = normalize_number(token)
        parsed.append(value)
        if not _close_enough(value, approved, _decimals(token)):
            seen.add(token)
    if seen:
        problems.append("nombres non approuvés: " + ", ".join(sorted(seen)))

    return VerificationResult(
        ok=not problems, problems=tuple(problems), numbers=tuple(parsed)
    )
