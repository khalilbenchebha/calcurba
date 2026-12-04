"""Unit conversion and French number formatting helpers."""

from __future__ import annotations

import math
from decimal import ROUND_HALF_UP, Decimal

HA_TO_M2 = 10_000.0
NARROW_NO_BREAK_SPACE = "\u202f"


def hectares_to_m2(value: float) -> float:
    """Convert hectares to square metres."""
    return float(value) * HA_TO_M2


def m2_to_hectares(value: float) -> float:
    """Convert square metres to hectares."""
    return float(value) / HA_TO_M2


def format_fr_number(value: float, decimals: int = 0) -> str:
    """Format a number with French separators using half-up rounding.

    Examples: ``100000 -> "100 000"``, ``1234.56 -> "1 234,56"``.
    """
    if decimals < 0:
        raise ValueError("decimals must be >= 0")
    if not math.isfinite(value):
        return str(value)

    quantum = Decimal("1").scaleb(-decimals)
    number = Decimal(str(value)).quantize(quantum, rounding=ROUND_HALF_UP)
    if number == 0:
        number = abs(number)

    text = f"{number:,.{decimals}f}"
    return text.replace(",", NARROW_NO_BREAK_SPACE).replace(".", ",")


def format_m2(value: float) -> str:
    return f"{format_fr_number(value, 0)} m²"


def format_ha(value: float) -> str:
    return f"{format_fr_number(value, 2)} ha"


def format_ratio(value: float) -> str:
    return format_fr_number(value, 3)


def format_pct(value: float) -> str:
    return f"{format_fr_number(value, 1)} %"
