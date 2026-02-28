# Model Orchestration Pipeline — Agent Poker

Backend service for configuring LLM poker agents. Users select a model, configure system prompts, adjust risk tolerance, set temperature, and choose a personality — then the orchestrator assembles everything into a deployment-ready payload.

## Architecture

```
backend/model-orch-smit/
├── app/
│   ├── __init__.py              # Flask app factory
│   ├── config.py                # Model registry, GPU tiers, defaults
│   ├── models/
│   │   └── agent_config.py      # AgentConfig data model
│   ├── routes/
│   │   ├── agents.py            # CRUD + prompt assembly endpoints
│   │   └── models.py            # Model listing, presets, defaults
│   ├── services/
│   │   ├── orchestrator.py      # Core logic: CRUD, prompt assembly
│   │   └── validation.py        # Input validation with detailed errors
│   └── presets/
│       ├── personalities.py     # 6 poker personality profiles
│       └── prompts.py           # 4 system prompt templates
├── run.py                       # Entry point
├── requirements.txt
└── README.md
```

## Quick Start

```bash
cd backend/model-orch-smit
pip install -r requirements.txt
python3 -m flask --app run:app run --port 5000
```

## Model Strategy

### Open-Source Models (Default — Enabled)

All default models are HuggingFace open-weight models intended to run on **Modal** GPU infrastructure:

| Model | HF Repo | Params | GPU | Context |
|-------|---------|--------|-----|---------|
| Mistral 7B Instruct (**default**) | `mistralai/Mistral-7B-Instruct-v0.3` | 7B | T4 | 32K |
| Llama 3.1 8B Instruct | `meta-llama/Llama-3.1-8B-Instruct` | 8B | T4 | 128K |
| Llama 3.1 70B Instruct | `meta-llama/Llama-3.1-70B-Instruct` | 70B | A100-80GB | 128K |
| Phi-3 Mini (4K) | `microsoft/Phi-3-mini-4k-instruct` | 3.8B | T4 | 4K |
| Qwen 2.5 7B Instruct | `Qwen/Qwen2.5-7B-Instruct` | 7B | T4 | 128K |
| Gemma 2 9B IT | `google/gemma-2-9b-it` | 9B | A10G | 8K |

### API Models (Disabled — Enable Later)

GPT-4o, GPT-4o Mini, Claude 3.5 Sonnet, Claude 3 Haiku, Gemini 1.5 Pro are registered but disabled. To enable, set `"enabled": True` in `config.py` and configure API keys.

## API Reference

### Models & Configuration

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/models` | List enabled models (filter: `?type=open_source\|api`, `?enabled_only=false`) |
| `GET` | `/api/models/grouped` | All models grouped by type with enabled/disabled counts |
| `GET` | `/api/models/gpu-tiers` | Modal GPU tier specs (T4 through H100) |
| `GET` | `/api/presets/personalities` | List 6 personality profiles |
| `GET` | `/api/presets/prompts` | List system prompt templates |
| `GET` | `/api/defaults` | Default configuration values |

### Agent CRUD

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/agents` | Create a new agent |
| `GET` | `/api/agents` | List all agents |
| `GET` | `/api/agents/<id>` | Get a specific agent |
| `PUT` | `/api/agents/<id>` | Update an agent |
| `DELETE` | `/api/agents/<id>` | Delete an agent |
| `POST` | `/api/agents/<id>/assemble` | Preview the fully-assembled prompt |

### Create Agent — Request Body

```json
{
  "name": "Bluffer Bot",
  "model": "mistral-7b-instruct",
  "system_prompt": "",
  "temperature": 1.2,
  "risk_score": 0.85,
  "personality": "chaotic",
  "personality_traits": {
    "aggression": 0.9,
    "bluff_frequency": 0.8,
    "patience": 0.2,
    "adaptability": 0.3,
    "risk_tolerance": 0.75,
    "trash_talk": 0.95
  }
}
```

Only `name` is required. Everything else falls back to defaults (Mistral 7B, balanced personality, 0.7 temperature, 0.5 risk).

### Assemble Response Example

`POST /api/agents/<id>/assemble` returns the complete payload ready for inference dispatch:

```json
{
  "agent_id": "...",
  "agent_name": "Bluffer Bot",
  "model": "mistral-7b-instruct",
  "model_type": "open_source",
  "temperature": 1.2,
  "risk_score": 0.85,
  "personality": "chaotic",
  "assembled_system_prompt": "You are a poker-playing AI agent in a Texas Hold'em tournament...\n\nYou are an unpredictable, chaotic poker player...\n\nYou have an extremely high risk tolerance...",
  "modal_config": {
    "hf_repo_id": "mistralai/Mistral-7B-Instruct-v0.3",
    "recommended_gpu": "T4",
    "context_window": 32768
  }
}
```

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

## Path to Modal Deployment

The `modal_config` in the assemble response provides all the metadata needed to deploy on Modal. Here is the roadmap:

### Step 1: Install Modal and authenticate

```bash
pip install modal
modal token new
```

### Step 2: Create a Modal inference function

```python
import modal

app = modal.App("poker-agent-inference")

@app.function(
    gpu="T4",
    image=modal.Image.debian_slim().pip_install(
        "transformers", "torch", "accelerate", "vllm"
    ),
)
def run_inference(hf_repo_id: str, system_prompt: str, user_message: str, temperature: float):
    from vllm import LLM, SamplingParams

    llm = LLM(model=hf_repo_id)
    params = SamplingParams(temperature=temperature, max_tokens=512)
    output = llm.generate([f"[INST] {system_prompt}\n\n{user_message} [/INST]"], params)
    return output[0].outputs[0].text
```

### Step 3: Call from Flask using the assembled payload

```python
assembled = orchestrator.assemble_prompt(agent)
modal_cfg = assembled["modal_config"]

result = modal.Function.lookup("poker-agent-inference", "run_inference").remote(
    hf_repo_id=modal_cfg["hf_repo_id"],
    system_prompt=assembled["assembled_system_prompt"],
    user_message=game_state_json,  # from game engine
    temperature=assembled["temperature"],
)
```

### Step 4: Connect to Game Engine and Supermemory

- **Game Engine** sends board state (cards, pot, stacks, actions) as the user message to each agent
- **Supermemory** provides retrieval-augmented context (opponent history, past hand summaries) injected before the user message
- The orchestrator's `assemble_prompt` already produces everything needed for the system prompt side — the game engine and memory layers only need to supply the dynamic user-message content

## Future Work

- [ ] Wire up Modal inference calls (open-source models)
- [ ] Enable API models with key management
- [ ] Game engine integration (board state → agent decisions)
- [ ] Supermemory context injection for opponent modeling
- [ ] Persistent storage (SQLite/Postgres) replacing in-memory dict
- [ ] WebSocket support for real-time game updates
