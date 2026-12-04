"""Tiny in-process sliding-window limiter for authentication endpoints.

The counters live in memory, so a single-node deployment is assumed: multiple
workers or replicas keep independent windows. This is deliberate — the goal is
to slow down brute-force attempts on a self-hosted instance, not to provide a
distributed quota service.
"""

from __future__ import annotations

import threading
import time
from collections import deque
from collections.abc import Callable


class SlidingWindowLimiter:
    """Count events per key over a rolling time window."""

    def __init__(
        self,
        limit: int,
        window_s: float,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        if limit < 1:
            raise ValueError("limit must be >= 1")
        if window_s <= 0:
            raise ValueError("window_s must be > 0")
        self.limit = limit
        self.window_s = window_s
        self._clock = clock
        self._events: dict[str, deque[float]] = {}
        self._lock = threading.Lock()

    def is_limited(self, key: str) -> bool:
        """Return True when the key already reached the limit."""
        with self._lock:
            events = self._prune(key, self._clock())
            return len(events) >= self.limit

    def record(self, key: str) -> None:
        """Record one event for the key."""
        with self._lock:
            now = self._clock()
            self._prune(key, now).append(now)

    def retry_after(self, key: str) -> int:
        """Seconds until the oldest event leaves the window (0 when free)."""
        with self._lock:
            now = self._clock()
            events = self._prune(key, now)
            if not events:
                return 0
            remaining = self.window_s - (now - events[0])
            return max(1, int(remaining) + 1)

    def reset(self, key: str) -> None:
        """Forget every event for the key (used after a successful login)."""
        with self._lock:
            self._events.pop(key, None)

    def clear(self) -> None:
        with self._lock:
            self._events.clear()

    def _prune(self, key: str, now: float) -> deque[float]:
        events = self._events.get(key)
        if events is None:
            events = deque()
            self._events[key] = events
        cutoff = now - self.window_s
        while events and events[0] <= cutoff:
            events.popleft()
        return events
