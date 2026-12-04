"""Grounded AI orchestration with deterministic fallback."""

from __future__ import annotations

from typing import Protocol

from ai.client import AIClientError, parse_json_content
from ai.fallback import build_fallback
from ai.prompt_builder import (
    build_prompt,
    finalize_commentary,
    unknown_placeholders,
)
from ai.schema import AICommentary, LLMOutput
from ai.verifier import verify_commentary
from engine.models import CalculationResult, RulesProfile


class CompletionClient(Protocol):
    def complete(self, system: str, user: str) -> str: ...
    def chat(self, messages: list[dict[str, str]]) -> str: ...


class AIService:
    def __init__(
        self,
        profile: RulesProfile,
        client: CompletionClient | None = None,
        model: str | None = None,
    ) -> None:
        self.profile = profile
        self.client = client
        self.model = model

    def chat(self, messages: list[dict[str, str]]) -> str:
        if self.client is None:
            raise AIClientError("Aucun fournisseur LLM configuré.")
        return self.client.chat(messages)

    def explain(
        self,
        result: CalculationResult,
        scenario_name: str | None = None,
    ) -> AICommentary:
        fallback = build_fallback(
            result,
            self.profile,
            scenario_name=scenario_name,
            reason="Aucun fournisseur LLM configuré.",
        )
        if self.client is None:
            return fallback

        prompt = build_prompt(result, self.profile, scenario_name)
        try:
            raw = self.client.complete(prompt.system, prompt.user)
            llm_output = LLMOutput.model_validate(parse_json_content(raw))
            sections, recommendations = finalize_commentary(
                llm_output.sections,
                llm_output.recommendations,
                prompt.substitutions,
            )
            commentary = AICommentary(
                title=f"Note de lecture — {scenario_name or 'Scénario sans nom'}",
                sections=sections,
                recommendations=recommendations,
                source="llm",
                verified=False,
                model=self.model,
            )
            joined = "\n".join(
                [section.title for section in sections]
                + [section.text for section in sections]
            )
            unresolved = unknown_placeholders(joined)
            if unresolved:
                return build_fallback(
                    result,
                    self.profile,
                    scenario_name=scenario_name,
                    reason="Placeholders inconnus dans la sortie du modèle.",
                )
            verification = verify_commentary(
                commentary,
                approved=prompt.approved,
                allowed_finding_codes=prompt.finding_codes,
                max_words=self.profile.ai.limits.max_words,
                max_recommendations=self.profile.ai.limits.max_recommendations,
            )
            if not verification.ok:
                reason = "Vérification échouée : " + "; ".join(verification.problems)
                return build_fallback(
                    result,
                    self.profile,
                    scenario_name=scenario_name,
                    reason=reason,
                )
            return commentary.model_copy(update={"verified": True})
        except (AIClientError, ValueError, TypeError) as exc:
            return build_fallback(
                result,
                self.profile,
                scenario_name=scenario_name,
                reason=f"Sortie IA invalide : {exc}",
            )
