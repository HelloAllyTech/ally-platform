"""Shared fakes for the Roleplay Lab tests: no LiveKit room, no model."""

from __future__ import annotations

import asyncio
import json
from typing import Any, Awaitable, Dict, List, Optional

from app.core.roleplay_lab.activity import ActivityLog


class Spawner:
    """Collects spawned coroutines so a test can run them when it chooses."""

    def __init__(self) -> None:
        self.pending: List[Awaitable[Any]] = []
        self.names: List[str] = []

    def __call__(self, coro: Awaitable[Any], name: str) -> None:
        self.pending.append(coro)
        self.names.append(name)

    async def drain(self) -> None:
        while self.pending:
            await self.pending.pop(0)

    def close(self) -> None:
        for coro in self.pending:
            coro.close()  # type: ignore[attr-defined]
        self.pending.clear()


class Published:
    """A publish function that records every packet, decoded."""

    def __init__(self, *, fail: bool = False) -> None:
        self.messages: List[Dict[str, Any]] = []
        self.fail = fail

    async def __call__(self, payload: bytes) -> None:
        if self.fail:
            raise RuntimeError("room gone")
        self.messages.append(json.loads(payload.decode("utf-8")))

    def of_type(self, kind: str) -> List[Dict[str, Any]]:
        return [m for m in self.messages if m.get("type") == kind]


def make_log(
    published: Optional[Published] = None, spawner: Optional[Spawner] = None
) -> ActivityLog:
    """An ActivityLog on a fixed clock that publishes into ``published``."""
    ticks = iter(float(i) for i in range(10_000))
    return ActivityLog(
        published if published is not None else Published(),
        spawner if spawner is not None else Spawner(),
        clock=lambda: next(ticks),
    )


class FakeStructuredModel:
    """Stands in for a LabModel's ``structured``: answers from a queue."""

    def __init__(self, *answers: Any) -> None:
        self.answers = list(answers)
        self.calls: List[List[Any]] = []

    async def structured(self, schema: Any, messages: List[Any]) -> Any:
        self.calls.append(list(messages))
        answer = self.answers.pop(0) if self.answers else None
        if isinstance(answer, BaseException):
            raise answer
        if isinstance(answer, dict):
            return schema.model_validate(answer)
        return answer


class Gate:
    """An awaitable that blocks until released (for ordering tests)."""

    def __init__(self) -> None:
        self._event = asyncio.Event()

    def release(self) -> None:
        self._event.set()

    async def wait(self) -> None:
        await self._event.wait()
