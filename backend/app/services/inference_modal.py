"""Modal vLLM inference — HuggingFace models on Modal GPUs.

Models are downloaded once to a persistent Modal Volume, so cold starts
only pay the download cost the first time. After that, the container
loads directly from the cached weights.

Deploy:   cd backend && modal deploy app/services/inference_modal.py
Warmup:   cd backend && modal run app/services/inference_modal.py::download_models
Test:     cd backend && modal run app/services/inference_modal.py
"""

import modal

MINUTES = 60

app = modal.App("agent-poker-inference")

# Persistent volume for cached model weights — survives container restarts
model_cache = modal.Volume.from_name("poker-model-cache", create_if_missing=True)
CACHE_DIR = "/model-cache"

# Models and their GPU requirements.
# 7-8B models need L4 (24GB) — T4 (16GB) OOMs on float16 weights + KV cache.
MODELS = {
    "mistralai/Mistral-7B-Instruct-v0.3": "L4",
    "meta-llama/Llama-3.1-8B-Instruct": "L4",
    "Qwen/Qwen2.5-32B-Instruct": "A100-40GB",
    "Qwen/Qwen3.5-27B": "A100-40GB",
    "meta-llama/Llama-3.1-70B-Instruct": "A100-80GB",
    "meta-llama/Llama-4-Scout-17B-16E-Instruct": "H100",
    "mistralai/Devstral-Small-2-24B-Instruct-2512": "A100-40GB",
}

vllm_image = (
    modal.Image.debian_slim(python_version="3.11")
    .pip_install(
        "vllm>=0.6.0",
        "torch>=2.4.0",
        "transformers>=4.44.0",
        "huggingface-hub>=0.25.0",
    )
)


# ── Model download (run once per model) ──────────────────────────────────────

@app.function(
    image=vllm_image,
    volumes={CACHE_DIR: model_cache},
    timeout=30 * MINUTES,
    secrets=[modal.Secret.from_name("agent-poker-keys")],
)
def download_model(hf_repo_id: str):
    """Download a model to the persistent volume. Only needs to run once."""
    import os
    os.environ["HF_HOME"] = CACHE_DIR
    os.environ["HUGGINGFACE_HUB_CACHE"] = CACHE_DIR

    from huggingface_hub import snapshot_download
    print(f"Downloading {hf_repo_id} to {CACHE_DIR}...")
    snapshot_download(
        hf_repo_id,
        cache_dir=CACHE_DIR,
        token=os.environ.get("HF_TOKEN"),
    )
    model_cache.commit()
    print(f"Done: {hf_repo_id}")


# ── Inference functions (one per GPU tier) ───────────────────────────────────
# Each tier gets its own function so Modal allocates the right GPU.

def _run_vllm(hf_repo_id: str, messages: list, temperature: float,
              max_tokens: int) -> dict:
    """Shared inference logic used by all GPU-tier functions."""
    import os
    os.environ["HF_HOME"] = CACHE_DIR
    os.environ["HUGGINGFACE_HUB_CACHE"] = CACHE_DIR
    os.environ.setdefault("VLLM_WORKER_MULTIPROC_METHOD", "spawn")

    from vllm import LLM, SamplingParams

    gpu_mem = 0.90
    if "70b" in hf_repo_id.lower():
        gpu_mem = 0.95
    if "Scout" in hf_repo_id:
        gpu_mem = 0.95

    llm = LLM(
        model=hf_repo_id,
        trust_remote_code=True,
        max_model_len=2048,
        gpu_memory_utilization=gpu_mem,
        enforce_eager=True,
        download_dir=CACHE_DIR,
    )

    tokenizer = llm.get_tokenizer()
    try:
        prompt = tokenizer.apply_chat_template(
            messages, tokenize=False, add_generation_prompt=True
        )
    except Exception:
        parts = []
        for msg in messages:
            role = msg.get("role", "user")
            content = msg.get("content", "")
            if role == "system":
                parts.append(f"[INST] <<SYS>>\n{content}\n<</SYS>>\n")
            elif role == "user":
                parts.append(f"[INST] {content} [/INST]\n")
            elif role == "assistant":
                parts.append(f"{content}\n")
        prompt = "".join(parts)

    params = SamplingParams(
        temperature=max(temperature, 0.01),
        max_tokens=max_tokens,
        top_p=0.9,
        stop=["```\n", "\n\n\n"],
    )

    outputs = llm.generate([prompt], params)
    text = outputs[0].outputs[0].text.strip()

    return {
        "raw_response": text,
        "tokens_used": len(outputs[0].outputs[0].token_ids),
        "prompt_tokens": len(outputs[0].prompt_token_ids),
        "finish_reason": outputs[0].outputs[0].finish_reason,
    }


@app.function(
    image=vllm_image,
    gpu="L4",
    volumes={CACHE_DIR: model_cache},
    timeout=5 * MINUTES,
    scaledown_window=10 * MINUTES,
    secrets=[modal.Secret.from_name("agent-poker-keys")],
)
@modal.concurrent(max_inputs=16)
def infer_l4(hf_repo_id: str, messages: list, temperature: float = 0.7,
             max_tokens: int = 512) -> dict:
    """Inference on L4 GPU — 24GB VRAM for 7-8B models."""
    return _run_vllm(hf_repo_id, messages, temperature, max_tokens)


@app.function(
    image=vllm_image,
    gpu="A100-40GB",
    volumes={CACHE_DIR: model_cache},
    timeout=5 * MINUTES,
    scaledown_window=10 * MINUTES,
    secrets=[modal.Secret.from_name("agent-poker-keys")],
)
@modal.concurrent(max_inputs=32)
def infer_a100(hf_repo_id: str, messages: list, temperature: float = 0.7,
               max_tokens: int = 512) -> dict:
    """Inference on A100-40GB (24-32B models)."""
    return _run_vllm(hf_repo_id, messages, temperature, max_tokens)


@app.function(
    image=vllm_image,
    gpu="A100-80GB",
    volumes={CACHE_DIR: model_cache},
    timeout=5 * MINUTES,
    scaledown_window=10 * MINUTES,
    secrets=[modal.Secret.from_name("agent-poker-keys")],
)
@modal.concurrent(max_inputs=32)
def infer_a100_80(hf_repo_id: str, messages: list, temperature: float = 0.7,
                  max_tokens: int = 512) -> dict:
    """Inference on A100-80GB (70B models)."""
    return _run_vllm(hf_repo_id, messages, temperature, max_tokens)


@app.function(
    image=vllm_image,
    gpu="H100",
    volumes={CACHE_DIR: model_cache},
    timeout=5 * MINUTES,
    scaledown_window=10 * MINUTES,
    secrets=[modal.Secret.from_name("agent-poker-keys")],
)
@modal.concurrent(max_inputs=32)
def infer_h100(hf_repo_id: str, messages: list, temperature: float = 0.7,
               max_tokens: int = 512) -> dict:
    """Inference on H100 (MoE / largest models)."""
    return _run_vllm(hf_repo_id, messages, temperature, max_tokens)


# ── Router: picks the right GPU function based on model ──────────────────────

GPU_TO_FUNC = {
    "T4": "infer_l4",
    "L4": "infer_l4",
    "A10G": "infer_l4",
    "A100-40GB": "infer_a100",
    "A100": "infer_a100",
    "A100-80GB": "infer_a100_80",
    "H100": "infer_h100",
}

@app.function(image=vllm_image, timeout=5 * MINUTES,
              secrets=[modal.Secret.from_name("agent-poker-keys")])
def run_inference(hf_repo_id: str, messages: list, temperature: float = 0.7,
                  max_tokens: int = 512, gpu: str = "A100") -> dict:
    """Router: dispatches to the right GPU-tier function.

    This is the function that modal_workers.py calls via Function.from_name().
    """
    gpu_key = gpu if gpu in GPU_TO_FUNC else "A100-40GB"
    func_name = GPU_TO_FUNC.get(gpu_key, "infer_a100")

    fn = modal.Function.from_name("agent-poker-inference", func_name)
    return fn.remote(hf_repo_id, messages, temperature, max_tokens)


# ── Entrypoints ──────────────────────────────────────────────────────────────

@app.local_entrypoint()
def main():
    """Smoke test: send a poker prompt to Mistral 7B on a T4."""
    messages = [
        {
            "role": "system",
            "content": (
                "You are a poker agent. Respond with ONLY a JSON object: "
                '{"action": "fold|check|call|raise", "amount": <int or null>, '
                '"reasoning": "<brief>"}'
            ),
        },
        {
            "role": "user",
            "content": (
                "=== Pre-Flop ===\n"
                "Your cards: Ah Kd\n"
                "Board: (none yet)\n"
                "Position: Button (Dealer)\n"
                "Pot: 30  |  Current bet: 20  |  Your stack: 980\n"
                "Legal actions: fold | call | raise (min 40, max 980)\n\n"
                "Decide your action now."
            ),
        },
    ]

    print("Calling Mistral 7B on L4...")
    result = infer_l4.remote(
        hf_repo_id="mistralai/Mistral-7B-Instruct-v0.3",
        messages=messages,
        temperature=0.7,
        max_tokens=256,
    )
    print(f"Response: {result['raw_response']}")
    print(f"Tokens: {result['tokens_used']}")
    print(f"Finish: {result['finish_reason']}")
