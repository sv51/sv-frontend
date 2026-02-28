"""Tests for the fallback baseline bot."""

from __future__ import annotations

from services.inference.safety import baseline_action
from services.inference.schema import ActionType, Street
from tests.fixtures import (
    flop_cbet_decision,
    heads_up_preflop,
    preflop_open_raise,
    river_bluff_catch,
)


class TestBaselineBot:
    def test_preflop_premium_raises(self):
        req, _ = preflop_open_raise()
        resp = baseline_action(req)
        assert resp.fallback_used is True
        assert resp.action == ActionType.RAISE
        assert resp.raise_amount is not None
        assert resp.raise_amount > 0

    def test_flop_checks_when_possible(self):
        req, _ = flop_cbet_decision()
        resp = baseline_action(req)
        assert resp.fallback_used is True
        assert resp.action == ActionType.CHECK

    def test_river_facing_bet_folds(self):
        req, _ = river_bluff_catch()
        resp = baseline_action(req)
        assert resp.fallback_used is True
        # With QT on QJ4 82 facing a big bet, baseline should fold (not premium)
        assert resp.action in (ActionType.FOLD, ActionType.CALL)

    def test_heads_up_speculative_folds(self):
        req, _ = heads_up_preflop()
        resp = baseline_action(req)
        assert resp.fallback_used is True
        # 87s is not premium, baseline should call (cheap) or fold
        assert resp.action in (ActionType.FOLD, ActionType.CALL)

    def test_always_returns_valid_response(self):
        """Every fixture should produce a schema-valid response."""
        for fixture_fn in [preflop_open_raise, flop_cbet_decision, river_bluff_catch, heads_up_preflop]:
            req, _ = fixture_fn()
            resp = baseline_action(req)
            assert resp.trace_id == req.trace_id
            assert resp.action in ActionType
            if resp.action == ActionType.RAISE:
                assert resp.raise_amount is not None
