import uuid


def trace_id() -> str:
    return uuid.uuid4().hex[:16]


def event_id() -> str:
    return uuid.uuid4().hex
