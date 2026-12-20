"""
Lightweight thread-safe in-memory sliding-window rate limiter.
Protects auth, invitation, and AI agent execution endpoints from abuse.
"""

import time
import threading
from collections import defaultdict, deque
from typing import Deque, Dict, Tuple
from fastapi import HTTPException, Request


class RateLimiter:
    def __init__(self):
        self._buckets: Dict[str, Deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def check(self, key: str, limit: int, window_seconds: int) -> Tuple[bool, int]:
        now = time.time()
        cutoff = now - window_seconds
        with self._lock:
            q = self._buckets[key]
            while q and q[0] < cutoff:
                q.popleft()
            if len(q) >= limit:
                retry_after = max(1, int(q[0] + window_seconds - now) + 1)
                return False, retry_after
            q.append(now)
            return True, 0

    def reset(self) -> None:
        with self._lock:
            self._buckets.clear()


rate_limiter = RateLimiter()


def enforce_rate_limit(
    request: Request,
    scope: str,
    limit: int = 30,
    window_seconds: int = 60,
    subject_id: str | None = None,
) -> None:
    """Raises HTTP 429 when caller exceeds the configured sliding-window quota."""
    if os.getenv("DISABLE_RATE_LIMITS", "").lower() in ("1", "true"):
        return
    client_ip = request.client.host if request.client else "unknown"
    actor = subject_id or client_ip
    ok, retry_after = rate_limiter.check(f"{scope}:{actor}", limit=limit, window_seconds=window_seconds)
    if not ok:
        raise HTTPException(
            status_code=429,
            detail=f"Rate limit exceeded for {scope}. Please retry in {retry_after}s.",
            headers={"Retry-After": str(retry_after)},
        )


import os  # noqa: E402
