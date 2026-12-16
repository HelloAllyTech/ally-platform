"""MESH3: which part of the bot leads a turn, whether the turn is hard, and the
recipe's step limits (`docs/agents-v2/MESH3-STEP0.md` §5, decisions 2 and 3).

One model call writes a turn (`whatsapp-agent-step`). Tables, steps and rules make no
calls of their own, so "a model per part" means the model that writes the turn while
that part leads it. Code decides which part leads, from the run's state only; the
model never names a model:

1. a guided session is waiting on a step → ``procedures:session``;
2. the run has called a list tool on table X → ``tables:X`` (the latest one);
3. the run has searched knowledge → ``knowledge``;
4. otherwise → ``bot`` (the bot's default).

"Hard" (decision 3): the reply check sent the first draft back, or the person asked
two or more questions (ally-be's question counter), or a search found nothing.

"Asked" (tables): the run's first tool call was on that table, so the person's
message was about it from the start, not a side step the model took later.

Nothing here does anything unless ally-be sent ``recipe_limits`` or the route ticket
carries ``parts``; every other run is today's, exactly.
"""

from __future__ import annotations

from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass
from typing import Any, Dict, Iterator, List, Mapping, Optional

from app.core.agent_runtime.session import session_of

#: A list tool's name is ``<kind>_<list key>`` (ally-be's list tools).
_LIST_KINDS = ("find_", "create_", "update_")


@dataclass(frozen=True)
class Leading:
    """The part leading the current call, and what code knows about the turn."""

    ref: str
    hard: bool = False
    asked: bool = False


_LEADING: ContextVar[Optional[Leading]] = ContextVar("ally_leading_part", default=None)


def current_leading() -> Optional[Leading]:
    return _LEADING.get()


@contextmanager
def leading(part: Optional[Leading]) -> Iterator[None]:
    """Name the part leading the calls made inside this block (None: no part)."""
    token = _LEADING.set(part)
    try:
        yield
    finally:
        _LEADING.reset(token)


def _table_of(tool: Optional[str]) -> Optional[str]:
    name = str(tool or "")
    for prefix in _LIST_KINDS:
        if name.startswith(prefix) and len(name) > len(prefix):
            return name[len(prefix) :]
    return None


def _gateway_calls(state: Mapping[str, Any]) -> List[Dict[str, Any]]:
    return [c for c in state.get("tool_calls") or [] if c.get("kind") == "gateway"]


def _search_calls(state: Mapping[str, Any]) -> List[Dict[str, Any]]:
    return [c for c in state.get("tool_calls") or [] if c.get("kind") != "gateway"]


def is_hard(state: Mapping[str, Any]) -> bool:
    """Decision 3, in code: a refused draft, two or more questions, or a miss."""
    if state.get("feedback"):
        return True
    limits = (state.get("bot") or {}).get("recipe_limits") or {}
    if int(limits.get("questions") or 0) >= 2:
        return True
    looked = _search_calls(state)
    return bool(looked) and not any(
        c.get("added") for c in looked if not c.get("refused")
    )


def leading_part(state: Mapping[str, Any]) -> Leading:
    """The part leading the next agent step (see the module's order)."""
    bot = state.get("bot") or {}
    hard = is_hard(state)
    if session_of(bot) is not None:
        return Leading("procedures:session", hard=hard, asked=True)
    tables = [t for t in (_table_of(c.get("tool")) for c in _gateway_calls(state)) if t]
    if tables:
        return Leading(f"tables:{tables[-1]}", hard=hard, asked=tables[0] == tables[-1])
    if _search_calls(state):
        return Leading("knowledge", hard=hard)
    return Leading("bot", hard=hard)


def step_cap(state: Mapping[str, Any], default: int) -> int:
    """Tool steps this run may take: today's cap, lowered by the recipe's limit for
    the reply and for the part leading now. Never raised."""
    limits = (state.get("bot") or {}).get("recipe_limits") or {}
    cap = default
    steps = limits.get("steps")
    if isinstance(steps, int) and steps > 0:
        cap = min(cap, steps)
    parts = limits.get("parts") or {}
    if parts:
        ref = leading_part(state).ref
        part = parts.get(ref)
        if part is None and ":" in ref:
            part = parts.get(ref.split(":", 1)[0])
        if isinstance(part, int) and part > 0:
            cap = min(cap, part)
    return cap
