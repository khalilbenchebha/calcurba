"""Shared report context for PDF, DOCX and HTML exports."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from ai.schema import AICommentary
from engine.models import CalculationResult, RulesProfile
from engine.units import format_fr_number

INPUT_LABELS: dict[str, str] = {
    "population": "Population",
    "tol": "Taille moyenne des ménages (TOL)",
    "site_area_m2": "Surface du site",
    "cos": "COS",
    "ces": "CES",
    "green_m2_per_inhabitant": "Norme espaces verts",
    "facilities_m2_per_inhabitant": "Norme équipements",
}

METRIC_ORDER = [
    "dwellings_exact",
    "dwellings_planned",
    "built_footprint_m2",
    "floor_area_m2",
    "avg_levels",
    "avg_dwelling_area_m2",
    "density_hab_per_ha",
    "dwellings_per_ha",
    "floor_area_per_inhabitant_m2",
    "green_required_m2",
    "green_allocated_m2",
    "green_actual_m2_per_inhabitant",
    "facilities_required_m2",
    "facilities_allocated_m2",
    "facilities_actual_m2_per_inhabitant",
    "roads_m2",
    "other_allocated_m2",
    "allocated_total_m2",
    "balance_remainder_m2",
    "balance_remainder_pct",
    "balance_over_m2",
]


def unit_label(unit: str) -> str:
    return {
        "m2": "m²",
        "m2/habitant": "m²/habitant",
        "m2/logement": "m²/logement",
        "hab/ha": "hab/ha",
        "logements/ha": "logements/ha",
        "logements": "logements",
        "habitants": "habitants",
        "niveaux": "niveaux",
        "%": "%",
        "ratio": "",
    }.get(unit, unit)


def display_metric(value: float, unit: str, decimals: int | None = None) -> str:
    if decimals is None:
        decimals = 0 if unit in {"m2", "habitants", "logements"} else 2
    label = unit_label(unit)
    number = format_fr_number(value, decimals)
    if unit == "m2":
        return f"{format_fr_number(value, 0)} m²"
    if unit == "m2/habitant":
        return f"{format_fr_number(value, 1)} m²/habitant"
    if unit == "m2/logement":
        return f"{format_fr_number(value, 1)} m²/logement"
    if unit == "hab/ha":
        return f"{format_fr_number(value, 0)} hab/ha"
    if unit == "logements/ha":
        return f"{format_fr_number(value, 1)} logements/ha"
    if unit == "logements":
        return f"{format_fr_number(value, 0)} logements"
    if unit == "niveaux":
        return f"{format_fr_number(value, 2)} niveaux"
    if unit == "%":
        return f"{format_fr_number(value, 1)} %"
    return f"{number} {label}".strip()


@dataclass(frozen=True)
class ReportContext:
    result: CalculationResult
    profile: RulesProfile
    commentary: AICommentary
    scenario_name: str

    @property
    def title(self) -> str:
        return f"Note de programmation — {self.scenario_name}"

    @property
    def subtitle(self) -> str:
        source = self.profile.profile.source
        return (
            f"Profil {self.profile.profile.label} v{self.profile.profile.version} — "
            f"{source.author}, {source.title}, {source.year}"
        )

    def input_rows(self) -> list[tuple[str, str]]:
        inputs = self.result.inputs
        rows: list[tuple[str, str]] = []
        for key, label in INPUT_LABELS.items():
            value = getattr(inputs, key)
            if value is None:
                continue
            if key == "site_area_m2":
                hectares = format_fr_number(value / 10_000, 2)
                rows.append(
                    (label, f"{format_fr_number(value, 0)} m² ({hectares} ha)")
                )
            elif key == "population":
                rows.append((label, f"{format_fr_number(value, 0)} habitants"))
            elif key == "tol":
                rows.append((label, format_fr_number(value, 2)))
            elif key in {"cos", "ces"}:
                rows.append((label, format_fr_number(value, 3)))
            elif key.startswith("green"):
                rows.append((label, f"{format_fr_number(value, 1)} m²/habitant"))
            elif key.startswith("facilities"):
                rows.append((label, f"{format_fr_number(value, 1)} m²/habitant"))
            else:
                rows.append((label, str(value)))
        return rows

    def result_rows(self) -> list[tuple[str, str, str]]:
        rows: list[tuple[str, str, str]] = []
        for key in METRIC_ORDER:
            metric = self.result.results.get(key)
            if metric is None:
                continue
            spec = self.profile.formula_map.get(metric.formula_id)
            label = spec.label if spec else key
            rows.append((label, display_metric(metric.value, metric.unit), metric.unit))
        for key, metric in self.result.results.items():
            if key not in METRIC_ORDER:
                spec = self.profile.formula_map.get(metric.formula_id)
                rows.append(
                    (
                        spec.label if spec else key,
                        display_metric(metric.value, metric.unit),
                        metric.unit,
                    )
                )
        return rows

    def balance_rows(self) -> list[tuple[str, str, str]]:
        rows: list[tuple[str, str, str]] = []
        for category in self.result.balance.categories:
            rows.append(
                (
                    category.label,
                    f"{format_fr_number(category.area_m2, 0)} m²",
                    f"{format_fr_number(category.share_pct, 1)} %",
                )
            )
        total_share = (
            self.result.balance.allocated_total_m2
            / self.result.balance.site_area_m2
            * 100
        )
        rows.append(
            (
                "Total affecté",
                f"{format_fr_number(self.result.balance.allocated_total_m2, 0)} m²",
                f"{format_fr_number(total_share, 1)} %",
            )
        )
        label = "Reste non affecté" if self.result.balance.remainder_m2 >= 0 else "Dépassement"
        amount = (
            self.result.balance.remainder_m2
            if self.result.balance.remainder_m2 >= 0
            else self.result.balance.over_m2
        )
        rows.append(
            (
                label,
                f"{format_fr_number(amount, 0)} m²",
                f"{format_fr_number(abs(self.result.balance.remainder_pct), 1)} %",
            )
        )
        return rows

    def finding_rows(self) -> list[dict[str, Any]]:
        return [finding.model_dump(mode="json") for finding in self.result.findings]

    def formula_rows(self) -> list[tuple[str, str, str, str]]:
        rows: list[tuple[str, str, str, str]] = []
        seen: set[str] = set()
        for trace in self.result.formula_traces:
            if trace.formula_id in seen:
                continue
            seen.add(trace.formula_id)
            spec = self.profile.formula_map.get(trace.formula_id)
            rows.append(
                (
                    spec.label if spec else trace.formula_id,
                    trace.expression,
                    trace.substituted,
                    trace.source_ref,
                )
            )
        return rows
