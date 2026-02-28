"""Simple in-memory response cache keyed on game state hashes.

Useful for deterministic replay and reducing duplicate calls
during testing/development. Not intended for production caching
of unique game states.
"""

from __future__ import annotations

import hashlib
import json
from collections import OrderedDict
from threading import Lock


class ResponseCache:
    def __init__(self, max_size: int = 1024) -> None:
        self._cache: OrderedDict[str, str] = OrderedDict()
        self._max_size = max_size
        self._lock = Lock()

    @staticmethod
    def _key(messages: list[dict[str, str]], model: str) -> str:
        blob = json.dumps({"model": model, "messages": messages}, sort_keys=True)
        return hashlib.sha256(blob.encode()).hexdigest()[:24]

    def get(self, messages: list[dict[str, str]], model: str) -> str | None:
        k = self._key(messages, model)
        with self._lock:
            if k in self._cache:
                self._cache.move_to_end(k)
                return self._cache[k]
        return None

    def put(self, messages: list[dict[str, str]], model: str, response: str) -> None:
        k = self._key(messages, model)
        with self._lock:
            self._cache[k] = response
            self._cache.move_to_end(k)
            if len(self._cache) > self._max_size:
                self._cache.popitem(last=False)
