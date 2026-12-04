"""In-memory sliding-window rate limit per session (phase 9). One process only: a deployment
with several workers would need a shared store (Redis, the database)."""

from __future__ import annotations

import threading
from collections import defaultdict, deque
from collections.abc import Callable
from time import monotonic


class RateLimiter:
    def __init__(
        self, max_requests: int, window_seconds: float, clock: Callable[[], float] = monotonic
    ) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self.clock = clock
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def check(self, key: str) -> float | None:
        """Record one request for `key`. Returns None if allowed, otherwise the seconds to wait
        before the oldest request in the window expires."""
        if self.max_requests <= 0:
            return None
        now = self.clock()
        with self._lock:
            hits = self._hits[key]
            while hits and now - hits[0] >= self.window_seconds:
                hits.popleft()
            if len(hits) >= self.max_requests:
                return max(0.0, self.window_seconds - (now - hits[0]))
            hits.append(now)
            if len(self._hits) > 10_000:  # forget idle keys so memory stays bounded
                for idle in [
                    k for k, v in self._hits.items() if not v or now - v[-1] >= self.window_seconds
                ]:
                    del self._hits[idle]
            return None
