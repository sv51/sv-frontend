from __future__ import annotations

"""
Modal worker lifecycle management.

This module defines the interface for spinning up model workers on Modal GPUs.
Actual Modal calls are stubbed — the structure is ready for when Modal is wired up.

Each worker serves a specific model and can handle multiple agent requests.
Workers are kept warm for the duration of a match to minimize cold-start latency.
"""

import uuid
from datetime import datetime, timezone
from enum import Enum


class WorkerStatus(Enum):
    PENDING = "pending"
    STARTING = "starting"
    WARM = "warm"
    BUSY = "busy"
    STOPPING = "stopping"
    STOPPED = "stopped"
    ERROR = "error"


class ModelWorker:
    def __init__(self, model_key: str, hf_repo_id: str, gpu: str, table_id: str):
        self.id = str(uuid.uuid4())
        self.model_key = model_key
        self.hf_repo_id = hf_repo_id
        self.gpu = gpu
        self.table_id = table_id
        self.status = WorkerStatus.PENDING
        self.requests_served = 0
        self.last_request_at: str | None = None
        self.created_at = datetime.now(timezone.utc).isoformat()
        self.error_message: str | None = None

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "model_key": self.model_key,
            "hf_repo_id": self.hf_repo_id,
            "gpu": self.gpu,
            "table_id": self.table_id,
            "status": self.status.value,
            "requests_served": self.requests_served,
            "last_request_at": self.last_request_at,
            "created_at": self.created_at,
            "error_message": self.error_message,
        }


_workers: dict[str, ModelWorker] = {}


def spin_up(model_key: str, hf_repo_id: str, gpu: str, table_id: str) -> ModelWorker:
    """
    Request a new model worker on Modal.
    STUB: In production, this calls modal.Function or modal.Cls to start a GPU container.
    """
    worker = ModelWorker(model_key, hf_repo_id, gpu, table_id)
    worker.status = WorkerStatus.WARM  # stub: pretend it's immediately warm
    _workers[worker.id] = worker
    return worker


def get_worker(worker_id: str) -> ModelWorker | None:
    return _workers.get(worker_id)


def get_worker_for_table(table_id: str, model_key: str) -> ModelWorker | None:
    """Find a warm worker for a specific table and model."""
    for w in _workers.values():
        if w.table_id == table_id and w.model_key == model_key and w.status == WorkerStatus.WARM:
            return w
    return None


def get_or_create_worker(model_key: str, hf_repo_id: str, gpu: str, table_id: str) -> ModelWorker:
    existing = get_worker_for_table(table_id, model_key)
    if existing:
        return existing
    return spin_up(model_key, hf_repo_id, gpu, table_id)


def call_inference(worker: ModelWorker, messages: list[dict], temperature: float,
                   max_tokens: int = 512) -> dict:
    """
    Send an inference request to a Modal worker.
    STUB: Returns a placeholder. In production, this calls the Modal function remotely.

    Returns: {"raw_response": str, "latency_ms": int, "tokens_used": int}
    """
    worker.status = WorkerStatus.BUSY
    worker.requests_served += 1
    worker.last_request_at = datetime.now(timezone.utc).isoformat()

    # ── STUB: Replace with actual Modal call ────────────────────────────
    # result = modal.Function.lookup("poker-inference", "run").remote(
    #     hf_repo_id=worker.hf_repo_id,
    #     messages=messages,
    #     temperature=temperature,
    #     max_tokens=max_tokens,
    # )
    stub_response = {
        "raw_response": '{"action": "call", "reasoning": "[STUB] Modal inference not connected yet."}',
        "latency_ms": 0,
        "tokens_used": 0,
        "stub": True,
    }
    # ────────────────────────────────────────────────────────────────────

    worker.status = WorkerStatus.WARM
    return stub_response


def stop_worker(worker_id: str) -> bool:
    worker = _workers.get(worker_id)
    if not worker:
        return False
    worker.status = WorkerStatus.STOPPED
    return True


def stop_table_workers(table_id: str) -> int:
    """Stop all workers for a table (called when match ends)."""
    count = 0
    for w in _workers.values():
        if w.table_id == table_id and w.status in (WorkerStatus.WARM, WorkerStatus.BUSY):
            w.status = WorkerStatus.STOPPED
            count += 1
    return count


def list_workers(table_id: str | None = None) -> list[ModelWorker]:
    if table_id:
        return [w for w in _workers.values() if w.table_id == table_id]
    return list(_workers.values())


def health_check() -> dict:
    total = len(_workers)
    warm = sum(1 for w in _workers.values() if w.status == WorkerStatus.WARM)
    busy = sum(1 for w in _workers.values() if w.status == WorkerStatus.BUSY)
    return {"total": total, "warm": warm, "busy": busy}
