"""Build the closed, approved context and the LLM prompt."""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from typing import Any

from ai.schema import (
    AICommentary,
    AIRecommendation,
    AISection,
    LLMRecommendation,
    LLMSection,
)
from engine.models import CalculationResult, RulesProfile
from engine.units import format_fr_number

PLACEHOLDER_RE = re.compile(r"\{\{\s*([a-zA-Z0-9_]+)\s*\}\}")

UNIT_LABELS = {
    "m2": "m²",
    "m2/logement": "m²/logement",
    "m2/habitant": "m²/habitant",
    "logements": "logements",
    "logements/ha": "logements/ha",
    "hab/ha": "hab/ha",
    "habitants": "habitants",
    "habitants/logement": "habitants/logement",
    "niveaux": "niveaux",
    "%": "%",
    "ratio": "",
}
UNIT_LABELS["m2"] = "m²"


def format_unit(value: float, unit: str, decimals: int) -> str:
    label = UNIT_LABELS.get(unit, unit)
    number = format_fr_number(value, decimals)
    return f"{number} {label}".strip()


def result_substitutions(result: CalculationResult, profile: RulesProfile) -> dict[str, str]:
    """Return the only values the LLM is allowed to reference via placeholders."""
    values: dict[str, str] = {}

    for key, metric in result.results.items():
        spec = profile.formula_map.get(metric.formula_id)
        decimals = spec.result.decimals if spec else 2
        values[key] = format_unit(metric.value, metric.unit, decimals)

    inputs = result.inputs
    values.update(
        {
            "population": format_unit(inputs.population, "habitants", 0),
            "tol": format_unit(inputs.tol, "habitants/logement", 2),
            "site_area_m2": format_unit(inputs.site_area_m2, "m2", 0),
            "site_area_ha": format_unit(inputs.site_area_m2 / 10_000, "ha", 2),
            "cos": format_fr_number(inputs.cos, 3),
            "ces": format_fr_number(inputs.ces, 3),
        }
    )

    values.update(
        {
            "norm_green": format_unit(
                result.norms.green_m2_per_inhabitant, "m2/habitant", 1
            ),
            "norm_facilities": format_unit(
                result.norms.facilities_m2_per_inhabitant, "m2/habitant", 1
            ),
            "norm_avg_dwelling_min": format_unit(
                result.norms.avg_dwelling_area_min_m2, "m2/logement", 1
            ),
            "balance_allocated_total": format_unit(
                result.balance.allocated_total_m2, "m2", 0
            ),
            "balance_remainder": format_unit(result.balance.remainder_m2, "m2", 0),
            "balance_over": format_unit(result.balance.over_m2, "m2", 0),
            "balance_remainder_pct": format_unit(result.balance.remainder_pct, "%", 1),
        }
    )
    for category in result.balance.categories:
        values[f"balance_{category.id}_m2"] = format_unit(category.area_m2, "m2", 0)
        values[f"balance_{category.id}_share_pct"] = format_unit(
            category.share_pct, "%", 1
        )

    for finding in result.findings:
        values[f"finding_{finding.code}"] = finding.message

    values["source_author"] = profile.profile.source.author
    values["source_title"] = profile.profile.source.title
    values["source_year"] = str(profile.profile.source.year)
    values["profile_label"] = profile.profile.label
    return values


def approved_numbers(result: CalculationResult, profile: RulesProfile) -> set[float]:
    numbers: set[float] = {0.0, 1.0, 100.0, float(profile.profile.source.year)}

    def add(value: Any) -> None:
        if isinstance(value, bool):
            return
        if isinstance(value, (int, float)):
            numbers.add(float(value))
        elif isinstance(value, str):
            return
        elif isinstance(value, dict):
            for item in value.values():
                add(item)
        elif isinstance(value, (list, tuple)):
            for item in value:
                add(item)

    for metric in result.results.values():
        add(metric.value)
    add(result.inputs.model_dump())
    add(result.norms.model_dump())
    add(result.balance.model_dump())
    for finding in result.findings:
        add(finding.values)
    for rule in profile.coherence.rules:
        add(rule.params)
    return numbers


@dataclass(frozen=True)
class PromptPayload:
    system: str
    user: str
    substitutions: dict[str, str]
    approved: set[float]
    finding_codes: list[str]


def _prompt_values(result: CalculationResult, profile: RulesProfile) -> dict[str, Any]:
    return {
        "profile": {
            "id": profile.profile.id,
            "version": profile.profile.version,
            "label": profile.profile.label,
            "source": profile.profile.source.model_dump(),
            "disclaimer": profile.profile.disclaimer,
        },
        "inputs": result.inputs.model_dump(mode="json"),
        "norms": result.norms.model_dump(mode="json"),
        "results": {
            key: metric.model_dump(mode="json") for key, metric in result.results.items()
        },
        "balance": result.balance.model_dump(mode="json"),
        "findings": [finding.model_dump(mode="json") for finding in result.findings],
        "allowed_finding_codes": [finding.code for finding in result.findings],
    }


def build_prompt(
    result: CalculationResult,
    profile: RulesProfile,
    scenario_name: str | None = None,
) -> PromptPayload:
    substitutions = result_substitutions(result, profile)
    placeholder_keys = sorted(substitutions)
    finding_codes = [finding.code for finding in result.findings]

    system = (
        "Tu rédiges un commentaire pédagogique en français pour un bureau d'études "
        "d'urbanisme. Tu ne calcules jamais et tu n'inventes aucune norme, aucun chiffre, "
        "aucune citation ni aucune référence de page. Tu utilises exclusivement les "
        "valeurs du contexte fourni. Pour tout nombre, tu écris un placeholder "
        "{{clé}} choisi dans allowed_placeholders; le serveur le remplacera. "
        "Tu ne dois jamais écrire un nombre en clair, sauf l'année 1983. "
        "Chaque recommandation doit citer un finding_code présent dans "
        "allowed_finding_codes. Si aucun finding ne le justifie, ne propose pas de "
        "recommandation. Tu réponds uniquement avec un objet JSON valide, sans texte "
        "autour, respectant ce schéma: "
        '{"sections":[{"id":"programme","title":"...","text":"..."},'
        '{"id":"bilan","title":"...","text":"..."},'
        '{"id":"coherence","title":"...","text":"..."},'
        '{"id":"limites","title":"...","text":"..."}],'
        '"recommendations":[{"finding_code":"...","title":"...","text":"..."}]}. '
        "Maximum 4 sections, 5 recommandations et 700 mots au total. "
        "Rappelle la nature pédagogique de l'outil et ne présente jamais le résultat "
        "comme un avis réglementaire."
    )

    user_payload = {
        "scenario_name": scenario_name or "Scénario sans nom",
        "allowed_placeholders": placeholder_keys,
        "context": _prompt_values(result, profile),
        "instructions": {
            "language": "fr-FR",
            "tone": "académique, sobre, non prescriptif",
            "no_new_numbers": True,
            "no_page_citation": True,
            "recommendations_require_finding": True,
        },
    }
    return PromptPayload(
        system=system,
        user=json.dumps(user_payload, ensure_ascii=False, sort_keys=True),
        substitutions=substitutions,
        approved=approved_numbers(result, profile),
        finding_codes=finding_codes,
    )


def substitute_placeholders(text: str, substitutions: dict[str, str]) -> str:
    def replace(match: re.Match[str]) -> str:
        return substitutions.get(match.group(1), match.group(0))

    return PLACEHOLDER_RE.sub(replace, text)


def unknown_placeholders(text: str) -> list[str]:
    return sorted({match.group(0) for match in PLACEHOLDER_RE.finditer(text)})


def finalize_commentary(
    sections: list[LLMSection],
    recommendations: list[LLMRecommendation],
    substitutions: dict[str, str],
) -> tuple[list[AISection], list[AIRecommendation]]:
    final_sections = [
        AISection(
            id=section.id,
            title=substitute_placeholders(section.title, substitutions),
            text=substitute_placeholders(section.text, substitutions),
        )
        for section in sections
    ]
    final_recommendations = [
        AIRecommendation(
            finding_code=rec.finding_code,
            title=substitute_placeholders(rec.title, substitutions),
            text=substitute_placeholders(rec.text, substitutions),
        )
        for rec in recommendations
    ]
    return final_sections, final_recommendations


def commentary_text(commentary: AICommentary) -> str:
    parts = [commentary.title]
    for section in commentary.sections:
        parts.extend([section.title, section.text])
    for rec in commentary.recommendations:
        parts.extend([rec.title, rec.text])
    return "\n".join(parts)
