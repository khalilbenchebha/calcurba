"""Tests for AI orchestration, fallback and guardrails."""

from __future__ import annotations

import json
from collections.abc import Callable

from ai.fallback import build_fallback
from ai.schema import LLMOutput
from ai.service import AIService
from ai.verifier import verify_commentary
from engine.models import CalculationResult
from engine.rules_loader import LoadedRules


class FakeClient:
    def __init__(self, payload: dict[str, object] | str) -> None:
        self.payload = payload
        self.calls = 0

    def complete(self, system: str, user: str) -> str:
        self.calls += 1
        if isinstance(self.payload, str):
            return self.payload
        return json.dumps(self.payload, ensure_ascii=False)


def _valid_payload() -> dict[str, object]:
    return {
        "sections": [
            {
                "id": "programme",
                "title": "Programme",
                "text": "Le programme compte {{ dwellings_planned }} pour {{ population }}.",
            }
        ],
        "recommendations": [
            {
                "finding_code": "surface_remainder",
                "title": "Surface restante",
                "text": "Le reste est de {{ balance_remainder }}.",
            }
        ],
    }


def test_no_client_uses_verified_fallback(
    run_calc: Callable[..., CalculationResult], rules: LoadedRules
) -> None:
    result = run_calc()
    commentary = AIService(rules.profile).explain(result, "Test")
    assert commentary.source == "fallback"
    assert commentary.verified is True
    assert commentary.fallback_reason


def test_valid_llm_output_is_verified(
    run_calc: Callable[..., CalculationResult], rules: LoadedRules
) -> None:
    result = run_calc()
    client = FakeClient(_valid_payload())
    commentary = AIService(rules.profile, client=client, model="fake").explain(result, "Test")

    assert client.calls == 1
    assert commentary.source == "llm"
    assert commentary.verified is True
    assert "400" in commentary.sections[0].text
    assert "{{" not in commentary.sections[0].text
    assert commentary.recommendations[0].finding_code == "surface_remainder"


def test_hallucinated_number_falls_back(
    run_calc: Callable[..., CalculationResult], rules: LoadedRules
) -> None:
    result = run_calc()
    payload = _valid_payload()
    payload["sections"][0]["text"] = "Le programme compte 999 logements."  # type: ignore[index]
    commentary = AIService(rules.profile, client=FakeClient(payload)).explain(result, "Test")

    assert commentary.source == "fallback"
    assert commentary.verified is True
    assert commentary.fallback_reason is not None
    assert "nombres non approuvés" in commentary.fallback_reason


def test_invalid_json_falls_back(
    run_calc: Callable[..., CalculationResult], rules: LoadedRules
) -> None:
    result = run_calc()
    commentary = AIService(rules.profile, client=FakeClient("pas du json")).explain(result)
    assert commentary.source == "fallback"
    assert "invalide" in (commentary.fallback_reason or "")


def test_unknown_placeholder_falls_back(
    run_calc: Callable[..., CalculationResult], rules: LoadedRules
) -> None:
    result = run_calc()
    payload = _valid_payload()
    payload["sections"][0]["text"] = "Valeur {{ inconnue }}."  # type: ignore[index]
    commentary = AIService(rules.profile, client=FakeClient(payload)).explain(result)
    assert commentary.source == "fallback"


def test_fallback_passes_its_own_verifier(
    run_calc: Callable[..., CalculationResult], rules: LoadedRules
) -> None:
    result = run_calc()
    from ai.prompt_builder import build_prompt

    prompt = build_prompt(result, rules.profile)
    commentary = build_fallback(result, rules.profile)
    report = verify_commentary(
        commentary,
        approved=prompt.approved,
        allowed_finding_codes=prompt.finding_codes,
        max_words=rules.profile.ai.limits.max_words,
        max_recommendations=rules.profile.ai.limits.max_recommendations,
    )
    assert report.ok, report.problems


def test_llm_schema_rejects_extra_keys() -> None:
    import pytest
    from pydantic import ValidationError

    with pytest.raises(ValidationError):
        LLMOutput.model_validate(
            {
                "sections": [{"id": "a", "title": "b", "text": "c", "extra": 1}],
                "recommendations": [],
            }
        )
