"""Policy Inference contract — the canonical request/response for every poker decision."""

from __future__ import annotations

from enum import Enum

from pydantic import BaseModel, Field, field_validator, model_validator

from shared.ids import trace_id as _gen_trace


# ── Enums ────────────────────────────────────────────────────────────────────


class Street(str, Enum):
    PREFLOP = "preflop"
    FLOP = "flop"
    TURN = "turn"
    RIVER = "river"


class ActionType(str, Enum):
    FOLD = "fold"
    CALL = "call"
    CHECK = "check"
    RAISE = "raise"
    ALL_IN = "all_in"


# ── Request (engine → inference) ─────────────────────────────────────────────


class PublicState(BaseModel):
    pot: int = Field(ge=0)
    board: list[str] = Field(default_factory=list, max_length=5)
    stacks: dict[str, int] = Field(description="player_id → chip count")
    betting_history: dict[str, list[str]] = Field(
        default_factory=dict,
        description="street → list of action strings",
    )

    @field_validator("board")
    @classmethod
    def validate_cards(cls, v: list[str]) -> list[str]:
        for card in v:
            if len(card) not in (2, 3):
                raise ValueError(f"Invalid card format: {card}")
        return v


class PrivateState(BaseModel):
    hole_cards: list[str] = Field(min_length=2, max_length=2)


class OpponentInfo(BaseModel):
    opponent_id: str
    position: str = ""
    profile_summary: str = ""


class DecisionRequest(BaseModel):
    """What the engine sends for every agent decision point."""

    trace_id: str = Field(default_factory=_gen_trace)
    game_id: str
    hand_id: str
    street: Street
    player_id: str
    legal_actions: list[str] = Field(
        min_length=1,
        description='e.g. ["fold", "call", "raise:min=40:max=120"]',
    )
    public_state: PublicState
    private_state: PrivateState
    opponents: list[OpponentInfo] = Field(default_factory=list)
    agent_config_id: str = Field(default="", description="Lookup key for AgentConfig")


# ── Response (inference → engine) ────────────────────────────────────────────


class RationaleTag(str, Enum):
    VALUE = "value"
    BLUFF = "bluff"
    SEMI_BLUFF = "semi_bluff"
    THIN_VALUE = "thin_value"
    PROTECTION = "protection"
    EXPLOIT = "exploit"
    POT_CONTROL = "pot_control"
    TRAP = "trap"


class DecisionResponse(BaseModel):
    """What inference returns — the agent's chosen action."""

    trace_id: str
    action: ActionType
    raise_amount: int | None = Field(default=None, ge=0)
    confidence: float = Field(ge=0.0, le=1.0, default=0.5)
    rationale_tags: list[RationaleTag] = Field(default_factory=list)
    reasoning: str = Field(default="", description="Short reasoning trace for analytics")
    fallback_used: bool = False

    @model_validator(mode="after")
    def raise_requires_amount(self) -> "DecisionResponse":
        if self.action == ActionType.RAISE and self.raise_amount is None:
            raise ValueError("raise_amount required when action is raise")
        return self


# ── LLM raw output schema (what we ask the model to produce) ────────────────


class LLMActionOutput(BaseModel):
    """Strict schema we enforce on LLM JSON output."""

    action: str = Field(description="fold|call|check|raise|all_in")
    amount: int = Field(default=0, ge=0)
    rationale_tags: list[str] = Field(default_factory=list)
    confidence: float = Field(ge=0.0, le=1.0, default=0.5)
    reasoning: str = ""
