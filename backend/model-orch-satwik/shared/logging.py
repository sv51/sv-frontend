from __future__ import annotations

import json
import os
import time
from dataclasses import asdict, dataclass, field
from pathlib import Path


@dataclass
class DecisionLog:
    trace_id: str
    game_id: str
    hand_id: str
    player_id: str
    street: str
    provider: str
    model: str
    latency_ms: float
    tokens_in: int = 0
    tokens_out: int = 0
    action: str = ""
    raise_amount: int | None = None
    confidence: float = 0.0
    error: str | None = None
    fallback_used: bool = False
    ts: float = field(default_factory=time.time)

    def to_dict(self) -> dict:
        return {k: v for k, v in asdict(self).items() if v is not None}


_LOG_DIR = Path(os.getenv("POKER_LOG_DIR", "logs"))


def _ensure_log_dir() -> Path:
    _LOG_DIR.mkdir(parents=True, exist_ok=True)
    return _LOG_DIR


def append_decision_log(log: DecisionLog) -> None:
    path = _ensure_log_dir() / "decisions.jsonl"
    with open(path, "a") as f:
        f.write(json.dumps(log.to_dict()) + "\n")
