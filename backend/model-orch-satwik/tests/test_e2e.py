"""End-to-end simulation runner.

Tests the full pipeline: fixtures → prompt build → (mock) inference → response validation.
Run with: pytest tests/test_e2e.py -v
"""

from __future__ import annotations

import json

import pytest

from services.inference.prompt_builder import build_messages
from services.inference.safety import baseline_action
from services.inference.schema import (
    ActionType,
    DecisionResponse,
    LLMActionOutput,
)
from tests.fixtures import (
    flop_cbet_decision,
    heads_up_preflop,
    preflop_open_raise,
    river_bluff_catch,
    sample_hand_history,
)


ALL_FIXTURES = [
    preflop_open_raise,
    flop_cbet_decision,
    river_bluff_catch,
    heads_up_preflop,
]


class TestE2ESimulation:
    """Runs fixtures through the full local pipeline (without hitting real APIs)."""

    @pytest.mark.parametrize("fixture_fn", ALL_FIXTURES, ids=lambda f: f.__name__)
    def test_prompt_builds_successfully(self, fixture_fn):
        req, cfg = fixture_fn()
        msgs = build_messages(req, cfg)
        assert len(msgs) == 2
        combined = msgs[0]["content"] + msgs[1]["content"]
        assert len(combined) < 5000, "Prompt too large"

    @pytest.mark.parametrize("fixture_fn", ALL_FIXTURES, ids=lambda f: f.__name__)
    def test_fallback_always_valid(self, fixture_fn):
        req, _ = fixture_fn()
        resp = baseline_action(req)
        assert isinstance(resp, DecisionResponse)
        assert resp.fallback_used is True
        assert resp.action in ActionType

    def test_mock_llm_response_parses(self):
        """Simulate a well-formed LLM response and validate parsing."""
        mock_output = json.dumps({
            "action": "raise",
            "amount": 12,
            "rationale_tags": ["value"],
            "confidence": 0.85,
            "reasoning": "Top pair top kicker, value bet flop",
        })
        parsed = LLMActionOutput.model_validate_json(mock_output)
        assert parsed.action == "raise"
        assert parsed.amount == 12

    def test_mock_llm_fold_response(self):
        mock_output = json.dumps({
            "action": "fold",
            "amount": 0,
            "rationale_tags": [],
            "confidence": 0.9,
            "reasoning": "No equity, fold to aggression",
        })
        parsed = LLMActionOutput.model_validate_json(mock_output)
        assert parsed.action == "fold"

    def test_mock_llm_invalid_json_caught(self):
        bad_output = "I think we should raise here because..."
        with pytest.raises(Exception):
            LLMActionOutput.model_validate_json(bad_output)

    def test_hand_history_fixture_complete(self):
        hh = sample_hand_history()
        assert "hand_id" in hh
        assert "players" in hh
        assert "actions" in hh
        assert len(hh["players"]) >= 2

    @pytest.mark.parametrize("fixture_fn", ALL_FIXTURES, ids=lambda f: f.__name__)
    def test_prompt_size_budget(self, fixture_fn):
        """Prompt should stay under token budget (~2000 tokens ≈ 8000 chars)."""
        req, cfg = fixture_fn()
        msgs = build_messages(req, cfg)
        total_chars = sum(len(m["content"]) for m in msgs)
        assert total_chars < 8000, f"Prompt too large: {total_chars} chars"
