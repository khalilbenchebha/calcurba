"""Errors raised by the deterministic engine."""

from __future__ import annotations

from collections.abc import Iterable


class InputValidationError(ValueError):
    """Raised when one or more input values violate the active rules profile."""

    def __init__(self, errors: Iterable[dict[str, str]]) -> None:
        self.errors: list[dict[str, str]] = list(errors)
        message = "; ".join(
            f"{error['field']}: {error['message']}" for error in self.errors
        )
        super().__init__(message or "Invalid input")


class RulesProfileError(ValueError):
    """Raised when a rules profile cannot be loaded or is internally inconsistent."""
