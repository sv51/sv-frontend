"""Test fixtures — sample decision requests and hand histories for testing."""

from __future__ import annotations

from services.inference.schema import (
    DecisionRequest,
    OpponentInfo,
    PrivateState,
    PublicState,
    Street,
)
from shared.config_types import AgentConfig, ModelName, PlayStyle


# ── Decision request fixtures ────────────────────────────────────────────────


def preflop_open_raise() -> tuple[DecisionRequest, AgentConfig]:
    """UTG with pocket kings, no action yet."""
    req = DecisionRequest(
        game_id="test_game_1",
        hand_id="hand_001",
        street=Street.PREFLOP,
        player_id="agent_alpha",
        legal_actions=["fold", "call", "raise:min=4:max=200"],
        public_state=PublicState(
            pot=3,
            board=[],
            stacks={
                "agent_alpha": 200,
                "agent_beta": 180,
                "agent_gamma": 220,
                "agent_delta": 195,
                "agent_epsilon": 210,
                "agent_zeta": 190,
            },
            betting_history={"preflop": ["agent_epsilon post SB 1", "agent_zeta post BB 2"]},
        ),
        private_state=PrivateState(hole_cards=["Kh", "Kd"]),
        opponents=[
            OpponentInfo(opponent_id="agent_beta", position="MP"),
            OpponentInfo(opponent_id="agent_gamma", position="CO"),
            OpponentInfo(opponent_id="agent_delta", position="BTN"),
            OpponentInfo(opponent_id="agent_epsilon", position="SB"),
            OpponentInfo(opponent_id="agent_zeta", position="BB"),
        ],
    )
    cfg = AgentConfig(
        agent_id="agent_alpha",
        model=ModelName.GPT_4O_MINI,
        risk_score=0.5,
        deception=0.3,
        playstyle=PlayStyle.TIGHT_AGGRESSIVE,
        opponent_model_depth=1,
    )
    return req, cfg


def flop_cbet_decision() -> tuple[DecisionRequest, AgentConfig]:
    """BTN after raising preflop, heads-up on a dry flop."""
    req = DecisionRequest(
        game_id="test_game_1",
        hand_id="hand_002",
        street=Street.FLOP,
        player_id="agent_alpha",
        legal_actions=["check", "raise:min=6:max=180"],
        public_state=PublicState(
            pot=24,
            board=["Ah", "7c", "2d"],
            stacks={"agent_alpha": 188, "agent_beta": 168},
            betting_history={
                "preflop": ["agent_alpha raise 6", "agent_beta call 6"],
                "flop": ["agent_beta check"],
            },
        ),
        private_state=PrivateState(hole_cards=["As", "Kd"]),
        opponents=[
            OpponentInfo(
                opponent_id="agent_beta",
                position="BB",
                profile_summary="Tends to call flop bets wide, folds to turn aggression",
            ),
        ],
    )
    cfg = AgentConfig(
        agent_id="agent_alpha",
        model=ModelName.GPT_4O_MINI,
        risk_score=0.6,
        deception=0.2,
        playstyle=PlayStyle.TIGHT_AGGRESSIVE,
        opponent_model_depth=2,
    )
    return req, cfg


def river_bluff_catch() -> tuple[DecisionRequest, AgentConfig]:
    """Facing a big river bet with a medium-strength hand."""
    req = DecisionRequest(
        game_id="test_game_1",
        hand_id="hand_003",
        street=Street.RIVER,
        player_id="agent_alpha",
        legal_actions=["fold", "call", "raise:min=120:max=160"],
        public_state=PublicState(
            pot=150,
            board=["Qs", "Jh", "4c", "8d", "2s"],
            stacks={"agent_alpha": 160, "agent_beta": 90},
            betting_history={
                "preflop": ["agent_alpha raise 6", "agent_beta call 6"],
                "flop": ["agent_alpha bet 8", "agent_beta call 8"],
                "turn": ["agent_alpha check", "agent_beta check"],
                "river": ["agent_beta bet 60"],
            },
        ),
        private_state=PrivateState(hole_cards=["Qd", "Td"]),
        opponents=[
            OpponentInfo(
                opponent_id="agent_beta",
                position="BB",
                profile_summary="Aggressive on river, bluffs ~40% of the time in similar spots",
            ),
        ],
    )
    cfg = AgentConfig(
        agent_id="agent_alpha",
        model=ModelName.GPT_4O_MINI,
        risk_score=0.5,
        deception=0.3,
        playstyle=PlayStyle.EXPLOITATIVE,
        opponent_model_depth=2,
    )
    return req, cfg


def heads_up_preflop() -> tuple[DecisionRequest, AgentConfig]:
    """Heads-up on the button with a speculative hand."""
    req = DecisionRequest(
        game_id="test_game_2",
        hand_id="hand_004",
        street=Street.PREFLOP,
        player_id="agent_alpha",
        legal_actions=["fold", "call", "raise:min=4:max=300"],
        public_state=PublicState(
            pot=3,
            board=[],
            stacks={"agent_alpha": 300, "agent_beta": 300},
            betting_history={"preflop": ["agent_alpha post SB 1", "agent_beta post BB 2"]},
        ),
        private_state=PrivateState(hole_cards=["8s", "7s"]),
        opponents=[OpponentInfo(opponent_id="agent_beta", position="BB")],
    )
    cfg = AgentConfig(
        agent_id="agent_alpha",
        model=ModelName.GEMINI_FLASH,
        risk_score=0.7,
        deception=0.6,
        playstyle=PlayStyle.LOOSE_AGGRESSIVE,
        opponent_model_depth=1,
    )
    return req, cfg


# ── Hand history fixtures (for summarizer testing) ───────────────────────────


def sample_hand_history() -> dict:
    return {
        "hand_id": "hand_001",
        "players": ["agent_alpha", "agent_beta", "agent_gamma"],
        "dealer": "agent_gamma",
        "blinds": "1/2",
        "hole_cards": {
            "agent_alpha": ["Ah", "Kd"],
            "agent_beta": ["Qc", "Jc"],
            "agent_gamma": ["7h", "6h"],
        },
        "board": {
            "flop": ["As", "7c", "2d"],
            "turn": ["Ts"],
            "river": ["3h"],
        },
        "actions": {
            "preflop": [
                "agent_alpha raise 6",
                "agent_beta call 6",
                "agent_gamma fold",
            ],
            "flop": [
                "agent_beta check",
                "agent_alpha bet 8",
                "agent_beta call 8",
            ],
            "turn": [
                "agent_beta check",
                "agent_alpha bet 20",
                "agent_beta fold",
            ],
        },
        "results": {
            "agent_alpha": "won +42",
            "agent_beta": "lost -14",
            "agent_gamma": "lost -0",
        },
        "pot": 42,
    }
