"""Tests for numeric and structural verification."""

from __future__ import annotations

from collections.abc import Callable

from ai.prompt_builder import build_prompt
from ai.schema import AICommentary, AIRecommendation, AISection
from ai.verifier import normalize_number, verify_commentary
from engine.models import CalculationResult
from engine.rules_loader import LoadedRules


def _commentary(
    text: str,
    finding_code: str = "surface_remainder",
    title: str = "Lecture",
) -> AICommentary:
    return AICommentary(
        title="Note",
        sections=[AISection(id="programme", title=title, text=text)],
        recommendations=[
            AIRecommendation(
                finding_code=finding_code,
                title="Recommandation",
                text="Ajuster le programme.",
            )
        ],
        source="llm",
        verified=False,
    )


def test_normalize_french_number() -> None:
    assert normalize_number("1\u202f234,56") == 1234.56
    assert normalize_number("25 000") == 25_000


def test_hallucinated_number_is_rejected(
    run_calc: Callable[..., CalculationResult], rules: LoadedRules
) -> None:
    result = run_calc()
    prompt = build_prompt(result, rules.profile)
    report = verify_commentary(
        _commentary("Le programme compte 999 logements."),
        approved=prompt.approved,
        allowed_finding_codes=prompt.finding_codes,
    )
    assert not report.ok
    assert any("nombres non approuvés" in problem for problem in report.problems)


def test_approved_number_is_accepted(
    run_calc: Callable[..., CalculationResult], rules: LoadedRules
) -> None:
    result = run_calc()
    prompt = build_prompt(result, rules.profile)
    report = verify_commentary(
        _commentary("Le programme compte 400 logements."),
        approved=prompt.approved,
        allowed_finding_codes=prompt.finding_codes,
    )
    assert report.ok, report.problems


def test_unknown_finding_code_is_rejected(
    run_calc: Callable[..., CalculationResult], rules: LoadedRules
) -> None:
    result = run_calc()
    prompt = build_prompt(result, rules.profile)
    report = verify_commentary(
        _commentary("Le programme compte 400 logements.", finding_code="inventé"),
        approved=prompt.approved,
        allowed_finding_codes=prompt.finding_codes,
    )
    assert not report.ok
    assert any("finding" in problem for problem in report.problems)


def test_unresolved_placeholder_is_rejected(
    run_calc: Callable[..., CalculationResult], rules: LoadedRules
) -> None:
    result = run_calc()
    prompt = build_prompt(result, rules.profile)
    report = verify_commentary(
        _commentary("Le programme compte {{ dwellings_planned }} logements."),
        approved=prompt.approved,
        allowed_finding_codes=prompt.finding_codes,
    )
    assert not report.ok
    assert any("placeholders" in problem for problem in report.problems)
