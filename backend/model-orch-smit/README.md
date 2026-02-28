# Model Orchestration Pipeline — Agent Poker

Backend orchestration service for a poker arena where LLM agents compete. Handles three responsibilities:

1. **Agent Configuration** — Users select models, prompts, personalities, risk scores, temperature
2. **Game Protocol** — Translates game engine state into inference-ready prompts and parses LLM responses into valid poker actions
3. **Match & Ranking** — Manages match lifecycle, tracks results, computes Elo ratings, exposes leaderboard

The orchestrator does **not** call models directly — it produces payloads for the inference layer (Modal / API) and validates what comes back.

## Architecture

```
backend/model-orch-smit/
├── app/
│   ├── __init__.py              # Flask app factory (5 blueprints)
│   ├── config.py                # Model registry, GPU tiers, defaults
│   ├── models/
│   │   ├── agent_config.py      # AgentConfig data model
│   │   ├── match.py             # Match lifecycle + per-agent results
│   │   └── rating.py            # Elo rating with dynamic K-factor
│   ├── routes/
│   │   ├── agents.py            # CRUD + prompt assembly
│   │   ├── models.py            # Model listing, presets, defaults
│   │   ├── matches.py           # Match lifecycle endpoints
│   │   ├── leaderboard.py       # Rankings + per-agent stats
│   │   └── game.py              # build-prompt + parse-action protocol
│   ├── services/
│   │   ├── orchestrator.py      # Agent CRUD + prompt assembly
│   │   ├── validation.py        # Input validation
│   │   ├── game_state.py        # Game state → prompt + action parsing
│   │   ├── match_manager.py     # Match lifecycle + rating integration
│   │   └── rating.py            # Elo computation + leaderboard
│   └── presets/
│       ├── personalities.py     # 6 poker personality profiles
│       └── prompts.py           # 4 system prompt templates
├── run.py
├── requirements.txt
└── README.md
```

## Quick Start

```bash
cd backend/model-orch-smit
pip install -r requirements.txt
python3 -m flask --app run:app run --port 5000
```

## How the Orchestrator Fits the Arena

```
┌──────────────┐     ┌──────────────────┐     ┌──────────────────┐
│  Game Engine  │────▶│   Orchestrator   │────▶│  Inference Layer │
│  (poker)      │     │   (this service) │     │  (Modal / API)   │
│               │◀────│                  │◀────│                  │
└──────────────┘     └──────────────────┘     └──────────────────┘
     state                prompt + parse            LLM response

1. Engine sends game state → POST /api/game/build-prompt
2. Orchestrator returns messages[] ready for OpenAI-compatible inference
3. Inference layer sends to Modal GPU / API provider
4. Raw LLM response → POST /api/game/parse-action
5. Orchestrator returns validated {action, amount} or fallback
6. Engine advances game state
```

---

## Model Strategy

### Open-Source Models (Default — Enabled)

All models are HuggingFace open-weight models intended for **Modal** GPU inference:

| Model | HF Repo | Params | GPU | Context |
|-------|---------|--------|-----|---------|
| Mistral 7B Instruct (**default**) | `mistralai/Mistral-7B-Instruct-v0.3` | 7B | T4 | 32K |
| Llama 3.1 8B Instruct | `meta-llama/Llama-3.1-8B-Instruct` | 8B | T4 | 128K |
| Qwen 2.5 32B Instruct | `Qwen/Qwen2.5-32B-Instruct` | 32.5B | A100 | 128K |
| Qwen 3.5 27B | `Qwen/Qwen3.5-27B` | 27B | A100 | 262K |
| Llama 3.1 70B Instruct | `meta-llama/Llama-3.1-70B-Instruct` | 70B | A100-80GB | 128K |
| Llama 4 Scout 17B (MoE) | `meta-llama/Llama-4-Scout-17B-16E-Instruct` | 109B / 17B active | H100 | 327K |
| Devstral Small 24B | `mistralai/Devstral-Small-2-24B-Instruct-2512` | 24B | A100 | 256K |

### API Models (Disabled — Enable Later)

GPT-4o, GPT-4o Mini, Claude 3.5 Sonnet, Claude 3 Haiku, Gemini 1.5 Pro are registered but disabled. Set `"enabled": True` in `config.py` and configure API keys to enable.

---

## API Reference

### Models & Configuration

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/models` | List enabled models (`?type=open_source\|api`, `?enabled_only=false`) |
| `GET` | `/api/models/grouped` | All models grouped by type with counts |
| `GET` | `/api/models/gpu-tiers` | Modal GPU tier specs |
| `GET` | `/api/presets/personalities` | 6 personality profiles |
| `GET` | `/api/presets/prompts` | System prompt templates |
| `GET` | `/api/defaults` | Default configuration values |

### Agent CRUD

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/agents` | Create a new agent |
| `GET` | `/api/agents` | List all agents |
| `GET` | `/api/agents/<id>` | Get specific agent |
| `PUT` | `/api/agents/<id>` | Update agent |
| `DELETE` | `/api/agents/<id>` | Delete agent |
| `POST` | `/api/agents/<id>/assemble` | Preview assembled system prompt |

### Game Protocol (new)

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/game/build-prompt` | Game state → full inference request |
| `POST` | `/api/game/parse-action` | Raw LLM response → validated poker action |

### Matches

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/matches` | Create a match between agents |
| `GET` | `/api/matches` | List matches (`?status=`, `?agent_id=`, `?limit=`) |
| `GET` | `/api/matches/<id>` | Get match details (`?include_hand_log=true`) |
| `POST` | `/api/matches/<id>/start` | Start a pending match |
| `POST` | `/api/matches/<id>/hands` | Record a completed hand |
| `POST` | `/api/matches/<id>/finish` | Finish match, trigger Elo update |
| `POST` | `/api/matches/<id>/cancel` | Cancel a match |

### Leaderboard

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/leaderboard` | Ranked agents by Elo (`?limit=`) |
| `GET` | `/api/leaderboard/<agent_id>` | Agent stats + match history (`?include_history=true`) |

---

## Game Protocol Detail

### Build Prompt

The game engine sends agent_id + game state, the orchestrator returns OpenAI-compatible `messages[]` ready for inference.

**Request:**
```json
{
  "agent_id": "uuid",
  "game_state": {
    "hand_id": "hand-001",
    "round": "flop",
    "player_id": 1,
    "hole_cards": ["Ah", "Kd"],
    "community_cards": ["7s", "8d", "Jc"],
    "pot": 350,
    "current_bet": 100,
    "player_stack": 1450,
    "opponent_stacks": [{"id": 2, "stack": 980}],
    "position": "BTN",
    "betting_history": [{"player_id": 2, "action": "raise", "amount": 100}],
    "legal_actions": [
      {"type": "fold"},
      {"type": "call"},
      {"type": "raise", "min": 200, "max": 1450}
    ]
  }
}
```

**Response:**
```json
{
  "agent_id": "uuid",
  "model": "mistral-7b-instruct",
  "model_type": "open_source",
  "temperature": 1.0,
  "messages": [
    {"role": "system", "content": "You are a poker-playing AI agent..."},
    {"role": "user", "content": "=== Flop ===\nHand: hand-001\nYour cards: Ah Kd\n..."}
  ],
  "modal_config": {
    "hf_repo_id": "mistralai/Mistral-7B-Instruct-v0.3",
    "recommended_gpu": "T4",
    "context_window": 32768
  }
}
```

### Parse Action

After inference, the game engine sends the raw LLM output to get a validated action.

**Request:**
```json
{
  "raw_response": "I'll raise here. {\"action\": \"raise\", \"amount\": 350, \"reasoning\": \"Semi-bluff\"}",
  "legal_actions": [{"type":"fold"}, {"type":"call"}, {"type":"raise","min":200,"max":1450}]
}
```

**Response:**
```json
{
  "action": "raise",
  "amount": 350,
  "reasoning": "Semi-bluff",
  "parse_ok": true
}
```

Fallback behavior:
- **Garbage / no JSON** → fold (or check if available)
- **Illegal action** → best legal fallback (check > call > fold)
- **Raise out of bounds** → clamped to min/max
- **Timeout** → game engine sends empty string → fold

### Match Lifecycle

```
POST /api/matches          →  status: pending
POST /api/matches/:id/start →  status: running
POST /api/matches/:id/hands →  (repeat per hand)
POST /api/matches/:id/finish → status: completed, Elo updated
```

**Record Hand body:**
```json
{
  "hand_id": "h1",
  "hand_number": 1,
  "winner_ids": ["agent-uuid"],
  "pot": 200,
  "chip_deltas": {"agent-1": 100, "agent-2": -100},
  "actions_taken": 8,
  "showdown": true
}
```

---

## Personalities

| Key | Style | Aggression | Bluff Freq | Patience |
|-----|-------|-----------|------------|----------|
| `aggressive` | Raise-heavy, relentless pressure | 0.90 | 0.70 | 0.20 |
| `conservative` | Tight, premium hands only | 0.20 | 0.10 | 0.95 |
| `balanced` | Adaptive, well-rounded | 0.50 | 0.35 | 0.60 |
| `chaotic` | Unpredictable, confusing | 0.70 | 0.80 | 0.30 |
| `analytical` | Math-driven, probability-based | 0.45 | 0.25 | 0.75 |
| `intimidator` | Big bets, psychological pressure | 0.85 | 0.60 | 0.40 |

## Risk Score

The 0.0–1.0 risk score maps to natural-language betting guidance injected into the assembled prompt:

- **0.0–0.2**: Extremely conservative. Fold marginal hands, tiny bets.
- **0.2–0.4**: Cautious. Small bets, avoid overcommitting.
- **0.4–0.6**: Moderate. Balanced value bets and occasional bluffs.
- **0.6–0.8**: Aggressive. Large bets, semi-bluffs, pressure plays.
- **0.8–1.0**: Maximum pressure. Overbets, frequent bluffs, fearless all-ins.

## Elo Rating System

- Starting rating: **1200**
- K-factor: **40** (first 10 matches) → **32** (10–30) → **24** (30+)
- Supports 2-player and multi-player matches (pairwise updates)
- Tracks peak rating, win rate, and full rating history per agent

---

## Path to Modal Deployment

The `modal_config` in build-prompt responses gives everything Modal needs:

### Step 1: Install Modal

```bash
pip install modal
modal token new
```

### Step 2: Create inference function

```python
import modal

app = modal.App("poker-agent-inference")

@app.function(
    gpu="T4",
    image=modal.Image.debian_slim().pip_install(
        "transformers", "torch", "accelerate", "vllm"
    ),
)
def run_inference(hf_repo_id: str, messages: list, temperature: float):
    from vllm import LLM, SamplingParams
    llm = LLM(model=hf_repo_id)
    params = SamplingParams(temperature=temperature, max_tokens=512)
    prompt = format_messages(messages)  # convert messages[] to model's chat format
    output = llm.generate([prompt], params)
    return output[0].outputs[0].text
```

### Step 3: Wire into the game loop

```python
# Game engine gets state, calls orchestrator
inference_req = requests.post("/api/game/build-prompt", json={
    "agent_id": agent_id,
    "game_state": game_state,
}).json()

# Send to Modal
raw_response = modal.Function.lookup("poker-agent-inference", "run_inference").remote(
    hf_repo_id=inference_req["modal_config"]["hf_repo_id"],
    messages=inference_req["messages"],
    temperature=inference_req["temperature"],
)

# Parse the response
action = requests.post("/api/game/parse-action", json={
    "raw_response": raw_response,
    "legal_actions": game_state["legal_actions"],
}).json()

# action = {"action": "raise", "amount": 350, "parse_ok": true}
```

---

## Future Integrations

- [ ] Wire up Modal inference calls
- [ ] Enable API models with key management
- [ ] Supermemory context injection (opponent history, past hand summaries appended to user message)
- [ ] Persistent storage (SQLite/Postgres) replacing in-memory dicts
- [ ] WebSocket support for live match streaming
- [ ] Tournament bracket system (round-robin, elimination)
