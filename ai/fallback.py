"""Deterministic French fallback commentary, rendered with Jinja2."""

from __future__ import annotations

from pathlib import Path

from jinja2 import Environment, FileSystemLoader, StrictUndefined

from ai.prompt_builder import result_substitutions
from ai.schema import AICommentary, AIRecommendation, AISection
from engine.models import CalculationResult, RulesProfile

TEMPLATE_DIR = Path(__file__).resolve().parent / "templates"
_env = Environment(
    loader=FileSystemLoader(TEMPLATE_DIR),
    undefined=StrictUndefined,
    autoescape=False,
    trim_blocks=True,
    lstrip_blocks=True,
)


def _synthesis(result: CalculationResult, substitutions: dict[str, str]) -> str:
    template = _env.get_template("fallback_fr.jinja2")
    return template.render(
        dwellings=substitutions["dwellings_planned"],
        population=substitutions["population"],
        density=substitutions["density_hab_per_ha"],
        floor_area=substitutions["floor_area_m2"],
        footprint=substitutions["built_footprint_m2"],
        levels=substitutions["avg_levels"],
        average_dwelling=substitutions["avg_dwelling_area_m2"],
    )


def build_fallback(
    result: CalculationResult,
    profile: RulesProfile,
    scenario_name: str | None = None,
    reason: str | None = None,
) -> AICommentary:
    substitutions = result_substitutions(result, profile)
    name = scenario_name or "Scénario sans nom"

    sections = [
        AISection(
            id="programme",
            title="Lecture du programme",
            text=_synthesis(result, substitutions),
        ),
        AISection(
            id="bilan",
            title="Bilan foncier",
            text=(
                f"Le total affecté est de {substitutions['balance_allocated_total']} "
                f"sur {substitutions['site_area_m2']}. Le reste non affecté représente "
                f"{substitutions['balance_remainder']}, soit "
                f"{substitutions['balance_remainder_pct']} de la surface du site."
            ),
        ),
    ]

    if result.findings:
        coherence_lines = []
        for finding in result.findings:
            coherence_lines.append(f"{finding.title} : {finding.message}")
        sections.append(
            AISection(
                id="coherence",
                title="Points de cohérence",
                text="\n".join(coherence_lines),
            )
        )
    else:
        sections.append(
            AISection(
                id="coherence",
                title="Points de cohérence",
                text="Aucune alerte de cohérence n'est déclenchée par le profil actif.",
            )
        )

    sections.append(
        AISection(
            id="limites",
            title="Méthode et limites",
            text=(
                "Cette note est produite par des règles déterministes et le profil "
                f"{profile.profile.label}. Elle ne remplace ni un PLU, ni une étude de "
                "faisabilité, ni un avis réglementaire. Les références de page de "
                "l'ouvrage source restent à vérifier avant usage académique."
            ),
        )
    )

    recommendations = []
    for finding in result.findings:
        if finding.severity == "info":
            continue
        recommendations.append(
            AIRecommendation(
                finding_code=finding.code,
                title=finding.title,
                text=finding.remediation,
            )
        )
    recommendations = recommendations[: profile.ai.limits.max_recommendations]

    return AICommentary(
        title=f"Note de lecture — {name}",
        sections=sections,
        recommendations=recommendations,
        source="fallback",
        verified=True,
        model=None,
        fallback_reason=reason,
    )
