"""Slows down guessing passwords and flooding people with emails.

Counts are kept in memory, so each server process counts for itself and a restart clears them.
"""
import math
import time
from collections import defaultdict, deque
from typing import Deque, Dict

from fastapi import HTTPException, Request


class RateLimiter:
    def __init__(self):
        self._events: Dict[str, Deque[float]] = defaultdict(deque)
        self._last_cleanup = time.monotonic()

    def _recent(self, key: str, window: int) -> Deque[float]:
        events, now = self._events[key], time.monotonic()
        while events and events[0] <= now - window:
            events.popleft()
        return events

    def check(self, key: str, limit: int, window: int) -> None:
        """Raise 429 when the limit is reached. Does not count this request."""
        events = self._recent(key, window)
        if len(events) >= limit:
            wait = max(1, math.ceil(events[0] + window - time.monotonic()))
            minutes = math.ceil(wait / 60)
            raise HTTPException(
                status_code=429, headers={"Retry-After": str(wait)},
                detail=f"Too many attempts. Please try again in {minutes} minute{'' if minutes == 1 else 's'}.")

    def count(self, key: str) -> None:
        self._events[key].append(time.monotonic())
        self._cleanup()

    def hit(self, key: str, limit: int, window: int) -> None:
        self.check(key, limit, window)
        self.count(key)

    def forget(self, key: str) -> None:
        self._events.pop(key, None)

    def reset(self) -> None:
        self._events.clear()

    def _cleanup(self) -> None:
        """Drop keys nobody used for a day, or the list would grow forever."""
        now = time.monotonic()
        if now - self._last_cleanup < 3600:
            return
        self._last_cleanup = now
        for key in [k for k, events in self._events.items() if not events or events[-1] < now - 86400]:
            del self._events[key]


limiter = RateLimiter()


def client_ip(request: Request) -> str:
    """The connecting address. Headers such as X-Forwarded-For are not read here, because anyone can send
    them; behind a proxy, start uvicorn with --proxy-headers and --forwarded-allow-ips."""
    return request.client.host if request.client else "unknown"
