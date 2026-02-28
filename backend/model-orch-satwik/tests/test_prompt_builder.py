"""Tests for the prompt builder."""

from __future__ import annotations

from services.inference.prompt_builder import build_messages, build_retry_message
from services.memory.schema import ContextSnippet, MemoryEventType
from tests.fixtures import flop_cbet_decision, preflop_open_raise


class TestPromptBuilder:
    def test_builds_two_messages(self):
        req, cfg = preflop_open_raise()
        msgs = build_messages(req, cfg)
        assert len(msgs) == 2
        assert msgs[0]["role"] == "system"
        assert msgs[1]["role"] == "user"

    def test_system_contains_json_schema(self):
        req, cfg = preflop_open_raise()
        msgs = build_messages(req, cfg)
        assert "JSON" in msgs[0]["content"]
        assert "fold" in msgs[0]["content"]

    def test_user_contains_game_state(self):
        req, cfg = preflop_open_raise()
        msgs = build_messages(req, cfg)
        user = msgs[1]["content"]
        assert "Kh" in user
        assert "Kd" in user
        assert "preflop" in user.lower()
        assert "Legal actions" in user

    def test_includes_agent_persona(self):
        req, cfg = preflop_open_raise()
        cfg.prompt = "Play like Phil Ivey. Be unpredictable."
        msgs = build_messages(req, cfg)
        assert "Phil Ivey" in msgs[0]["content"]

    def test_includes_memory_snippets(self):
        req, cfg = flop_cbet_decision()
        snippets = [
            ContextSnippet(
                event_id="e1",
                event_type=MemoryEventType.OPPONENT_NOTE,
                content="agent_beta folds to cbets 70% of the time",
                relevance_score=0.9,
                ts=0.0,
            ),
        ]
        msgs = build_messages(req, cfg, memory_snippets=snippets)
        user = msgs[1]["content"]
        assert "folds to cbets" in user
        assert "Memory" in user

    def test_includes_style_params(self):
        req, cfg = preflop_open_raise()
        msgs = build_messages(req, cfg)
        user = msgs[1]["content"]
        assert "Risk appetite" in user
        assert "Deception tendency" in user

    def test_retry_message(self):
        msgs = build_retry_message('{"bad json', "Expecting comma")
        assert len(msgs) == 2
        assert "invalid JSON" in msgs[0]["content"].lower() or "invalid" in msgs[0]["content"].lower()
        assert "Expecting comma" in msgs[1]["content"]
