"""Small, shared Gemini retry budget; never log SDK exception text or prompts.

Three 20-second HTTP attempts at most, only for 429/503/504, with at most
0.75 seconds of exponential jittered backoff in total. SDK retries are disabled
by both callers. Two in-flight operations per worker and a five-second cooldown
after exhausted transient failures avoid piling up requests during an outage.
"""
from __future__ import annotations

import logging
import math
import random
import threading
import time
from collections.abc import Callable
from email.utils import parsedate_to_datetime
from typing import TypeVar

log = logging.getLogger("uvicorn.error")
HTTP_TIMEOUT_MS = 20_000
MAX_ATTEMPTS = 3
RETRYABLE = {429, 503, 504}
_slots = threading.BoundedSemaphore(2)
_lock = threading.Lock()
_cooldown_until = 0.0
T = TypeVar("T")


class GeminiBusy(RuntimeError):
    """Use the existing fallback rather than queueing another paid request."""


def status_code(exc: Exception) -> int | None:
    for value in (getattr(exc, "code", None), getattr(exc, "status_code", None),
                  getattr(getattr(exc, "response", None), "status_code", None)):
        if isinstance(value, int) and not isinstance(value, bool) and 100 <= value <= 599:
            return value
    return None


def retry_after_seconds(exc: Exception) -> float | None:
    """Read Retry-After seconds or HTTP-date without logging response details."""
    response = getattr(exc, "response", None)
    headers = getattr(response, "headers", {})
    try:
        raw = headers.get("retry-after", "")
        try:
            value = float(raw)
        except (TypeError, ValueError):
            value = max(0, parsedate_to_datetime(raw).timestamp() - time.time())
        return value if math.isfinite(value) and value >= 0 else None
    except (TypeError, ValueError, AttributeError, OverflowError):
        return None


def generate_with_retry(operation: str, generate: Callable[[], T]) -> T:
    global _cooldown_until
    # Only internal operation labels enter logs; no user text or exception repr.
    label = operation if operation in {"parse", "explain"} else "unknown"
    with _lock:
        cooling_down = time.monotonic() < _cooldown_until
    if cooling_down or not _slots.acquire(blocking=False):
        log.info("Gemini operation=%s event=busy fallback=true", label)
        raise GeminiBusy("Gemini temporarily busy; use deterministic fallback")
    try:
        for attempt in range(1, MAX_ATTEMPTS + 1):
            with _lock:
                cooling_down = time.monotonic() < _cooldown_until
            if cooling_down:
                log.info("Gemini operation=%s event=cooldown fallback=true", label)
                raise GeminiBusy("Gemini temporarily busy; use deterministic fallback")
            try:
                return generate()
            except Exception as exc:
                status = status_code(exc)
                if status not in RETRYABLE or attempt == MAX_ATTEMPTS:
                    if status in RETRYABLE:
                        with _lock:
                            _cooldown_until = max(_cooldown_until, time.monotonic() + 5.0)
                    log.warning("Gemini operation=%s event=failed status=%s attempts=%d fallback=true",
                                label, status if status is not None else "unavailable", attempt)
                    raise
                ceiling = 0.25 * 2 ** (attempt - 1)
                retry_after = retry_after_seconds(exc)
                if retry_after is not None and retry_after > ceiling:
                    # Do not sleep for a long provider-requested wait, or retry early.
                    with _lock:
                        _cooldown_until = max(_cooldown_until, time.monotonic() + min(300, max(5, retry_after)))
                    log.warning("Gemini operation=%s event=retry_after status=%d attempts=%d fallback=true",
                                label, status, attempt)
                    raise
                delay = max(random.uniform(ceiling / 2, ceiling), retry_after or 0)
                log.info("Gemini operation=%s event=retry status=%d attempt=%d delay_ms=%d",
                         label, status, attempt, round(delay * 1000))
                time.sleep(delay)
    finally:
        _slots.release()
