"""Memory Service contract — event types, write/read interfaces."""

from __future__ import annotations

import time
from enum import Enum
from typing import Any

from pydantic import BaseModel, Field

from shared.ids import event_id as _gen_event_id


# ── Event types ──────────────────────────────────────────────────────────────


class MemoryEventType(str, Enum):
    HAND_SUMMARY = "HAND_SUMMARY"
    OPPONENT_NOTE = "OPPONENT_NOTE"
    SELF_LEARNING = "SELF_LEARNING"
    TOURNAMENT_STATE = "TOURNAMENT_STATE"
    STRATEGY_ADJUSTMENT = "STRATEGY_ADJUSTMENT"


# ── Event payloads ───────────────────────────────────────────────────────────


class HandSummaryPayload(BaseModel):
    position: str
    hole_cards: list[str]
    board: list[str]
    actions_taken: list[str]
    result: str  # "won +450" / "lost -200"
    pot_size: int
    key_decision: str = ""
    lessons: list[str] = Field(default_factory=list, max_length=5)


class OpponentNotePayload(BaseModel):
    opponent_id: str
    tag: str  # e.g. "overbluffs river", "folds to 3bet"
    evidence_hand_ids: list[str] = Field(default_factory=list)
    confidence: float = Field(ge=0.0, le=1.0, default=0.6)
    street: str = ""
    notes: str = ""


class SelfLearningPayload(BaseModel):
    leak: str  # e.g. "calling too wide from BTN"
    fix: str  # e.g. "tighten BTN calling range vs UTG 3bet"
    severity: float = Field(ge=0.0, le=1.0, default=0.5)
    evidence_hand_ids: list[str] = Field(default_factory=list)


class TournamentStatePayload(BaseModel):
    bankroll: int
    rank: int | None = None
    hands_played: int = 0
    win_rate: float = 0.0
    streak: str = ""  # "W3", "L2", etc.


class StrategyAdjustmentPayload(BaseModel):
    trigger: str
    old_approach: str
    new_approach: str
    reason: str


# ── Memory event (what gets written) ────────────────────────────────────────


class MemoryEvent(BaseModel):
    event_id: str = Field(default_factory=_gen_event_id)
    game_id: str
    agent_id: str
    event_type: MemoryEventType
    payload: dict[str, Any]
    ts: float = Field(default_factory=time.time)


# ── Agent profile (long-lived, updated periodically) ────────────────────────


class AgentProfile(BaseModel):
    agent_id: str
    risk_appetite: float = Field(ge=0.0, le=1.0, default=0.5)
    bluff_tendency: float = Field(ge=0.0, le=1.0, default=0.3)
    exploit_depth: int = Field(ge=0, le=3, default=1)
    vpip: float = Field(ge=0.0, le=1.0, default=0.25, description="Voluntarily put in pot %")
    pfr: float = Field(ge=0.0, le=1.0, default=0.18, description="Pre-flop raise %")
    aggression_factor: float = Field(ge=0.0, default=1.5)
    hands_played: int = 0
    rolling_summary: str = ""
    known_leaks: list[str] = Field(default_factory=list)
    style_tags: list[str] = Field(default_factory=list)


# ── Memory service interface requests/responses ─────────────────────────────


class WriteEventRequest(BaseModel):
    game_id: str
    agent_id: str
    event_type: MemoryEventType
    payload: dict[str, Any]
    ts: float = Field(default_factory=time.time)


class GetContextRequest(BaseModel):
    game_id: str
    agent_id: str
    query: str
    top_k: int = Field(ge=1, le=20, default=5)


class ContextSnippet(BaseModel):
    event_id: str
    event_type: MemoryEventType
    content: str
    relevance_score: float = Field(ge=0.0, le=1.0)
    ts: float


class GetContextResponse(BaseModel):
    agent_id: str
    snippets: list[ContextSnippet]


class UpdateProfileRequest(BaseModel):
    agent_id: str
    deltas: dict[str, Any]
