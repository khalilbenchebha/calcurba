"""Tests for the in-process authentication rate limiter."""

from __future__ import annotations

import pytest

from api.ratelimit import SlidingWindowLimiter


def test_blocks_after_limit_and_frees_after_window() -> None:
    now = [0.0]
    limiter = SlidingWindowLimiter(2, 60, clock=lambda: now[0])

    assert not limiter.is_limited("k")
    limiter.record("k")
    limiter.record("k")
    assert limiter.is_limited("k")

    now[0] = 60.5
    assert not limiter.is_limited("k")


def test_keys_are_independent() -> None:
    limiter = SlidingWindowLimiter(1, 60)
    limiter.record("a")
    assert limiter.is_limited("a")
    assert not limiter.is_limited("b")


def test_reset_clears_events() -> None:
    limiter = SlidingWindowLimiter(1, 30)
    limiter.record("k")
    assert limiter.is_limited("k")
    limiter.reset("k")
    assert not limiter.is_limited("k")
    assert limiter.retry_after("k") == 0


def test_retry_after_reports_remaining_time() -> None:
    now = [10.0]
    limiter = SlidingWindowLimiter(1, 30, clock=lambda: now[0])
    limiter.record("k")
    assert 1 <= limiter.retry_after("k") <= 31
    now[0] = 41.0
    assert limiter.retry_after("k") == 0


def test_invalid_configuration_is_rejected() -> None:
    with pytest.raises(ValueError):
        SlidingWindowLimiter(0, 60)
    with pytest.raises(ValueError):
        SlidingWindowLimiter(1, 0)
