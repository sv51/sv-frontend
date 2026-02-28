"""Tests for schema validation — ensures contracts are tight."""

from __future__ import annotations

import pytest
from pydantic import ValidationError

from services.inference.schema import (
    ActionType,
    DecisionRequest,
    DecisionResponse,
    LLMActionOutput,
    PrivateState,
    PublicState,
    Street,
)
from services.memory.schema import (
    AgentProfile,
    HandSummaryPayload,
    MemoryEvent,
    MemoryEventType,
    OpponentNotePayload,
    WriteEventRequest,
)
from shared.config_types import AgentConfig, ModelName, PlayStyle


class TestDecisionRequest:
    def test_valid_request(self):
        req = DecisionRequest(
            game_id="g1",
            hand_id="h1",
            street=Street.PREFLOP,
            player_id="p1",
            legal_actions=["fold", "call"],
            public_state=PublicState(
                pot=10,
                stacks={"p1": 100, "p2": 100},
            ),
            private_state=PrivateState(hole_cards=["Ah", "Kd"]),
        )
        assert req.street == Street.PREFLOP
        assert len(req.trace_id) == 16

    def test_invalid_street(self):
        with pytest.raises(ValidationError):
            DecisionRequest(
                game_id="g1",
                hand_id="h1",
                street="invalid",
                player_id="p1",
                legal_actions=["fold"],
                public_state=PublicState(pot=10, stacks={}),
                private_state=PrivateState(hole_cards=["Ah", "Kd"]),
            )

    def test_empty_legal_actions_rejected(self):
        with pytest.raises(ValidationError):
            DecisionRequest(
                game_id="g1",
                hand_id="h1",
                street=Street.FLOP,
                player_id="p1",
                legal_actions=[],
                public_state=PublicState(pot=10, stacks={}),
                private_state=PrivateState(hole_cards=["Ah", "Kd"]),
            )

    def test_hole_cards_count(self):
        with pytest.raises(ValidationError):
            PrivateState(hole_cards=["Ah"])

    def test_board_max_five(self):
        with pytest.raises(ValidationError):
            PublicState(
                pot=10,
                stacks={},
                board=["Ah", "Kd", "Qs", "Jh", "Td", "2c"],
            )


class TestDecisionResponse:
    def test_valid_fold(self):
        resp = DecisionResponse(
            trace_id="abc123",
            action=ActionType.FOLD,
            confidence=0.8,
        )
        assert resp.raise_amount is None

    def test_raise_requires_amount(self):
        with pytest.raises(ValidationError):
            DecisionResponse(
                trace_id="abc123",
                action=ActionType.RAISE,
                confidence=0.5,
            )

    def test_raise_with_amount(self):
        resp = DecisionResponse(
            trace_id="abc123",
            action=ActionType.RAISE,
            raise_amount=50,
            confidence=0.7,
        )
        assert resp.raise_amount == 50


class TestLLMActionOutput:
    def test_parse_json(self):
        raw = '{"action": "raise", "amount": 40, "rationale_tags": ["value"], "confidence": 0.8, "reasoning": "strong hand"}'
        out = LLMActionOutput.model_validate_json(raw)
        assert out.action == "raise"
        assert out.amount == 40

    def test_minimal_json(self):
        raw = '{"action": "fold"}'
        out = LLMActionOutput.model_validate_json(raw)
        assert out.action == "fold"
        assert out.amount == 0
        assert out.confidence == 0.5


class TestMemorySchemas:
    def test_hand_summary_payload(self):
        p = HandSummaryPayload(
            position="BTN",
            hole_cards=["Ah", "Kd"],
            board=["Qs", "Jh", "Td"],
            actions_taken=["raise 3bb", "cbet"],
            result="won +100",
            pot_size=200,
            lessons=["Don't slowplay top pair"],
        )
        assert p.pot_size == 200

    def test_opponent_note(self):
        n = OpponentNotePayload(
            opponent_id="opp1",
            tag="folds to 3bet",
            confidence=0.8,
        )
        assert n.tag == "folds to 3bet"

    def test_memory_event(self):
        evt = MemoryEvent(
            game_id="g1",
            agent_id="a1",
            event_type=MemoryEventType.HAND_SUMMARY,
            payload={"position": "BTN", "result": "won"},
        )
        assert evt.event_type == MemoryEventType.HAND_SUMMARY
        assert len(evt.event_id) == 32

    def test_agent_profile_defaults(self):
        p = AgentProfile(agent_id="a1")
        assert p.vpip == 0.25
        assert p.pfr == 0.18
        assert p.hands_played == 0


class TestAgentConfig:
    def test_valid_config(self):
        cfg = AgentConfig(
            agent_id="a1",
            model=ModelName.GPT_4O,
            risk_score=0.7,
            deception=0.5,
            playstyle=PlayStyle.LOOSE_AGGRESSIVE,
        )
        assert cfg.opponent_model_depth == 1

    def test_risk_score_bounds(self):
        with pytest.raises(ValidationError):
            AgentConfig(
                agent_id="a1",
                model=ModelName.GPT_4O,
                risk_score=1.5,
            )

    def test_all_models(self):
        for model in ModelName:
            cfg = AgentConfig(agent_id="test", model=model)
            assert cfg.model == model
