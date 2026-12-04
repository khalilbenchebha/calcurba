"""Unit conversion and French formatting tests."""

from __future__ import annotations

import pytest

from engine.units import (
    NARROW_NO_BREAK_SPACE,
    format_fr_number,
    format_ha,
    format_m2,
    format_pct,
    format_ratio,
    hectares_to_m2,
    m2_to_hectares,
)


def test_hectare_round_trip() -> None:
    assert hectares_to_m2(2.5) == 25_000
    assert m2_to_hectares(25_000) == 2.5
    assert m2_to_hectares(hectares_to_m2(12.345)) == pytest.approx(12.345)


@pytest.mark.parametrize(
    ("value", "decimals", "expected"),
    [
        (100_000, 0, "100 000"),
        (1_234.56, 2, "1 234,56"),
        (0.0, 2, "0,00"),
        (-1_234.5, 1, "-1 234,5"),
        (2.857142, 3, "2,857"),
        (45.05, 1, "45,1"),
        (45.04, 1, "45,0"),
    ],
)
def test_format_fr_number(value: float, decimals: int, expected: str) -> None:
    rendered = format_fr_number(value, decimals)
    assert rendered.replace(NARROW_NO_BREAK_SPACE, " ") == expected


def test_format_helpers() -> None:
    assert format_m2(35_000).replace(NARROW_NO_BREAK_SPACE, " ") == "35 000 m²"
    assert format_ha(2.5) == "2,50 ha"
    assert format_ratio(0.35) == "0,350"
    assert format_pct(25.04) == "25,0 %"


def test_format_rejects_negative_decimals() -> None:
    with pytest.raises(ValueError):
        format_fr_number(1.0, -1)
