# Agent Poker — Model Orchestration & Memory Services

Inference hosting (Modal), memory (Supermemory), and prompt engineering for LLM poker agents.

## Architecture

```
services/
  inference/                 # Policy Inference service
    modal_app.py             # Modal deployment (FastAPI)
    schema.py                # DecisionRequest/Response contracts
    prompt_builder.py        # Assembles LLM prompts from game state + memory
    safety.py                # Fallback baseline bot (tight/passive)
    caching.py               # In-memory response cache
    providers/
      base.py                # BaseProvider ABC
      openai_provider.py     # OpenAI + compatible APIs (Qwen, Mistral, Llama)
      gemini_provider.py     # Google Gemini
      local_provider.py      # Local models (Ollama, vLLM)
  memory/
    supermemory_client.py    # Supermemory integration
    schema.py                # Memory event types & contracts
    summarizer.py            # Post-hand summarization pipeline
shared/
  config_types.py            # AgentConfig, ModelConfig, enums
  logging.py                 # Decision logging (JSONL)
  ids.py                     # ID generation
tests/
  fixtures.py                # Sample game states for testing
  test_schemas.py            # Contract validation tests
  test_safety.py             # Fallback bot tests
  test_prompt_builder.py     # Prompt construction tests
  test_e2e.py                # End-to-end simulation
```

## Integration Contracts

### A. Policy Inference (engine → inference)

**Request** (`DecisionRequest`):
- `game_id`, `hand_id`, `street` (preflop/flop/turn/river)
- `player_id`, `legal_actions` (e.g. `["fold", "call", "raise:min=40:max=120"]`)
- `public_state`: pot, stacks, board, betting history
- `private_state`: hole cards
- `opponents`: ids + optional profile summaries

**Response** (`DecisionResponse`):
- `action`: fold/call/check/raise/all_in
- `raise_amount` (if raising)
- `confidence` (0–1)
- `rationale_tags`: value/bluff/exploit/etc.
- `fallback_used`: whether the baseline bot was used

### B. Memory Service (orchestration → memory)

- `write_event(game_id, agent_id, event_type, payload)` — store structured events
- `get_context(game_id, agent_id, query, top_k)` — semantic retrieval
- `get_agent_profile(agent_id)` — long-lived style profile
- `update_agent_profile(agent_id, deltas)` — post-hand learning

## Setup

```bash
cd backend/model-orch-satwik

# Create venv and install
python -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"

# Copy env and fill in keys
cp .env.example .env

# Run tests
pytest tests/ -v

# Deploy to Modal
modal deploy services/inference/modal_app.py
```

## Supported Models

| Model | Provider | Config key |
|-------|----------|------------|
| GPT-4o / GPT-4o-mini | OpenAI | `gpt-4o`, `gpt-4o-mini` |
| Claude Sonnet / Haiku | Anthropic (via OpenAI compat) | `claude-3-5-sonnet-*` |
| Gemini Flash / Pro | Google | `gemini-2.0-flash`, `gemini-2.0-pro` |
| Qwen 72B | Alibaba (DashScope) | `qwen-2.5-72b` |
| Mistral Large | Mistral | `mistral-large-latest` |
| Llama 70B | Together.ai | `llama-3.3-70b` |

## Agent Parameters

| Parameter | Range | Description |
|-----------|-------|-------------|
| `risk_score` | 0.0–1.0 | 0=nit, 1=maniac |
| `deception` | 0.0–1.0 | Bluff/slowplay tendency |
| `playstyle` | TAG/LAG/TP/LP/GTO/EXPLOIT | Base strategy archetype |
| `opponent_model_depth` | 0–3 | Levels of thinking |
| `prompt` | string | User-defined persona/strategy |

## What the engine team needs to provide

- Canonical hand history object (see `tests/fixtures.py:sample_hand_history()` for expected format)
- Legal actions generator output format (see `DecisionRequest.legal_actions`)

## What orchestration needs to provide

- Where `AgentConfig` lives (prompt/model params per agent)
- When memory hooks run (pre-decision retrieval, post-hand write)
