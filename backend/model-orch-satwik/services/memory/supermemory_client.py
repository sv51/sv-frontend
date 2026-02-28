"""Supermemory client — write events, retrieve context, manage agent profiles.

Supermemory is used as the vector store + retrieval layer. Each agent gets
its own memory space. Events are stored as structured documents, and
retrieval uses semantic search to pull relevant context per decision.
"""

from __future__ import annotations

import json
import os
import time

import httpx
from tenacity import retry, stop_after_attempt, wait_exponential

from services.memory.schema import (
    AgentProfile,
    ContextSnippet,
    GetContextRequest,
    GetContextResponse,
    MemoryEvent,
    MemoryEventType,
    UpdateProfileRequest,
    WriteEventRequest,
)
from shared.ids import event_id


_SUPERMEMORY_BASE = os.getenv("SUPERMEMORY_API_URL", "https://api.supermemory.ai")
_SUPERMEMORY_KEY = os.getenv("SUPERMEMORY_API_KEY", "")

_PROFILE_COLLECTION = "agent_profiles"
_EVENTS_COLLECTION = "game_events"


class SupermemoryClient:
    def __init__(
        self,
        base_url: str | None = None,
        api_key: str | None = None,
        timeout: float = 10.0,
    ) -> None:
        self._base = (base_url or _SUPERMEMORY_BASE).rstrip("/")
        self._api_key = api_key or _SUPERMEMORY_KEY
        self._client = httpx.AsyncClient(
            base_url=self._base,
            headers={
                "Authorization": f"Bearer {self._api_key}",
                "Content-Type": "application/json",
            },
            timeout=timeout,
        )

    async def close(self) -> None:
        await self._client.aclose()

    # ── Write ────────────────────────────────────────────────────────────

    @retry(stop=stop_after_attempt(3), wait=wait_exponential(min=0.5, max=4))
    async def write_event(self, req: WriteEventRequest) -> str:
        """Store a memory event. Returns the event_id."""
        evt = MemoryEvent(
            event_id=event_id(),
            game_id=req.game_id,
            agent_id=req.agent_id,
            event_type=req.event_type,
            payload=req.payload,
            ts=req.ts,
        )

        content = self._event_to_searchable_text(evt)

        resp = await self._client.post(
            "/v3/memories",
            json={
                "content": content,
                "metadata": {
                    "event_id": evt.event_id,
                    "game_id": evt.game_id,
                    "agent_id": evt.agent_id,
                    "event_type": evt.event_type.value,
                    "ts": evt.ts,
                    **evt.payload,
                },
                "spaces": [self._agent_space(evt.agent_id)],
            },
        )
        resp.raise_for_status()
        return evt.event_id

    async def write_events_batch(self, events: list[WriteEventRequest]) -> list[str]:
        """Write multiple events. Returns list of event_ids."""
        ids = []
        for evt in events:
            eid = await self.write_event(evt)
            ids.append(eid)
        return ids

    # ── Read / Retrieve ──────────────────────────────────────────────────

    @retry(stop=stop_after_attempt(2), wait=wait_exponential(min=0.5, max=2))
    async def get_context(self, req: GetContextRequest) -> GetContextResponse:
        """Semantic search over an agent's memory space."""
        resp = await self._client.post(
            "/v3/search",
            json={
                "query": req.query,
                "spaces": [self._agent_space(req.agent_id)],
                "limit": req.top_k,
                "filters": {"game_id": req.game_id} if req.game_id else {},
            },
        )
        resp.raise_for_status()
        data = resp.json()

        snippets = []
        for result in data.get("results", []):
            metadata = result.get("metadata", {})
            evt_type = metadata.get("event_type", "HAND_SUMMARY")
            try:
                event_type = MemoryEventType(evt_type)
            except ValueError:
                event_type = MemoryEventType.HAND_SUMMARY

            snippets.append(
                ContextSnippet(
                    event_id=metadata.get("event_id", ""),
                    event_type=event_type,
                    content=result.get("content", ""),
                    relevance_score=result.get("score", 0.0),
                    ts=metadata.get("ts", 0.0),
                )
            )

        return GetContextResponse(agent_id=req.agent_id, snippets=snippets)

    async def get_decision_context(
        self,
        game_id: str,
        agent_id: str,
        opponents: list[str],
        street: str,
        board: list[str],
    ) -> list[ContextSnippet]:
        """Build retrieval queries for a decision point and return merged snippets."""
        queries = []

        for opp in opponents[:3]:
            queries.append(f"How does {opp} play on {street}? Tendencies and patterns.")

        queries.append(f"My leaks and mistakes in similar spots on {street}.")

        if board:
            board_str = " ".join(board)
            queries.append(f"Similar board textures to {board_str}. Past results and lessons.")

        all_snippets: list[ContextSnippet] = []
        seen_ids: set[str] = set()

        for query in queries:
            req = GetContextRequest(
                game_id="",  # search across all games for this agent
                agent_id=agent_id,
                query=query,
                top_k=3,
            )
            resp = await self.get_context(req)
            for snippet in resp.snippets:
                if snippet.event_id not in seen_ids:
                    seen_ids.add(snippet.event_id)
                    all_snippets.append(snippet)

        all_snippets.sort(key=lambda s: s.relevance_score, reverse=True)
        return all_snippets[:8]

    # ── Agent profile ────────────────────────────────────────────────────

    async def get_agent_profile(self, agent_id: str) -> AgentProfile | None:
        """Fetch the agent's long-lived profile."""
        resp = await self._client.post(
            "/v3/search",
            json={
                "query": f"agent profile for {agent_id}",
                "spaces": [self._profile_space()],
                "limit": 1,
                "filters": {"agent_id": agent_id},
            },
        )
        resp.raise_for_status()
        data = resp.json()

        results = data.get("results", [])
        if not results:
            return None

        metadata = results[0].get("metadata", {})
        try:
            return AgentProfile(**metadata)
        except Exception:
            return AgentProfile(agent_id=agent_id)

    async def update_agent_profile(self, req: UpdateProfileRequest) -> None:
        """Update the agent profile with new deltas (upsert)."""
        existing = await self.get_agent_profile(req.agent_id)
        if existing is None:
            existing = AgentProfile(agent_id=req.agent_id)

        profile_data = existing.model_dump()
        profile_data.update(req.deltas)

        content = (
            f"Agent profile for {req.agent_id}. "
            f"Style: {profile_data.get('style_tags', [])}. "
            f"VPIP: {profile_data.get('vpip', 0):.0%}, "
            f"PFR: {profile_data.get('pfr', 0):.0%}, "
            f"AF: {profile_data.get('aggression_factor', 0):.1f}. "
            f"Leaks: {profile_data.get('known_leaks', [])}. "
            f"Summary: {profile_data.get('rolling_summary', '')}."
        )

        await self._client.post(
            "/v3/memories",
            json={
                "content": content,
                "metadata": profile_data,
                "spaces": [self._profile_space()],
                "update_if_exists": True,
            },
        )

    # ── Helpers ──────────────────────────────────────────────────────────

    @staticmethod
    def _agent_space(agent_id: str) -> str:
        return f"agent_{agent_id}_events"

    @staticmethod
    def _profile_space() -> str:
        return _PROFILE_COLLECTION

    @staticmethod
    def _event_to_searchable_text(evt: MemoryEvent) -> str:
        """Convert a structured event into a text string for embedding."""
        parts = [f"[{evt.event_type.value}]"]

        payload = evt.payload
        if evt.event_type == MemoryEventType.HAND_SUMMARY:
            parts.append(
                f"Hand in position {payload.get('position', '?')}: "
                f"cards {payload.get('hole_cards', [])}, "
                f"board {payload.get('board', [])}, "
                f"result {payload.get('result', '?')}. "
                f"Key: {payload.get('key_decision', '')}. "
                f"Lessons: {', '.join(payload.get('lessons', []))}."
            )
        elif evt.event_type == MemoryEventType.OPPONENT_NOTE:
            parts.append(
                f"Opponent {payload.get('opponent_id', '?')}: "
                f"{payload.get('tag', '')}. "
                f"{payload.get('notes', '')}."
            )
        elif evt.event_type == MemoryEventType.SELF_LEARNING:
            parts.append(
                f"Leak: {payload.get('leak', '')}. "
                f"Fix: {payload.get('fix', '')}."
            )
        elif evt.event_type == MemoryEventType.TOURNAMENT_STATE:
            parts.append(
                f"Bankroll: {payload.get('bankroll', 0)}, "
                f"streak: {payload.get('streak', '')}."
            )
        else:
            parts.append(json.dumps(payload)[:300])

        return " ".join(parts)
