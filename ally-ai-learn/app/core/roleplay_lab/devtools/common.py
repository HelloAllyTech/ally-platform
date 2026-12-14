"""What the roleplay tools share: the model meter, finding a roleplay, and
building a roleplay at a scripted moment exactly as the case runner does.

**The model meter.** Every tool hands a :class:`ModelMeter` to
:class:`~app.core.roleplay_lab.practice.TextLab` as its ``make_model``. The
meter builds each agent's model with :class:`LabModel` and the roleplay's own
arguments, unchanged (its model, temperature, lane and task): it only listens
to the usage each call reports, to count calls and cost, and notes which model
serves which agent. A tool never names a model for a roleplay's agent; a probe
that did gave a misleading 0/20.
"""

from __future__ import annotations

import json
import logging
import os
import re
import secrets
import statistics
import sys
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable, Dict, List, Mapping, Optional, Sequence, Tuple, Type

from app.core.roleplay_lab import models as lab_models
from app.core.roleplay_lab.contract import Roleplay
from app.core.roleplay_lab.models import LabModel
from app.core.roleplay_lab.practice import TextLab, find_roleplay
from app.ingredients import cases as kit
from app.ingredients.cases import Case

#: USD per 1M tokens (input, output), to estimate what a tool spent. A copy of
#: the OpenAI rows of ally-be's ``src/lab/constants/lab-pricing.constants.ts``;
#: approximate, for knowing what a run costs, not for billing.
PRICES: Dict[str, Tuple[float, float]] = {
    "gpt-4o": (2.5, 10.0),
    "gpt-4o-mini": (0.15, 0.6),
    "gpt-5": (1.25, 10.0),
    "gpt-5.4": (2.5, 15.0),
    "gpt-5.4-mini": (0.75, 4.5),
}
#: How many model calls a tool keeps in flight at once.
CONCURRENT = 12


# -- the model meter -----------------------------------------------------------


@dataclass
class Served:
    """Which model serves one agent, as the roleplay's code asked for it."""

    agent: str
    task: str
    provider: str
    model: str
    temperature: str


@dataclass
class Usage:
    calls: int = 0
    prompt: int = 0
    completion: int = 0
    #: Calls whose model has no price here.
    unpriced: int = 0
    cost: float = 0.0


def _client_model(client: Any, asked: Optional[str]) -> str:
    for name in ("_model", "model_name", "model"):
        value = getattr(client, name, None)
        if isinstance(value, str) and value:
            return value
    instance = getattr(client, "llm_instance", None)
    value = getattr(instance, "model_name", None) or getattr(instance, "model", None)
    return value if isinstance(value, str) and value else (asked or "?")


def _temperature(model: str, asked: Optional[float]) -> str:
    from app.llms.factory import model_supports_temperature

    if not model_supports_temperature(model):
        return "model default (takes none)"
    return "provider default" if asked is None else f"{asked:g}"


class ModelMeter:
    """``make_model`` for a :class:`TextLab`: the roleplay's own models, with
    calls and cost counted. ``base`` is :class:`LabModel`; tests pass a fake
    factory, which is called as it is (it records no usage)."""

    def __init__(self, base: Callable[..., Any] = LabModel) -> None:
        self.base = base
        self.served: Dict[str, Served] = {}
        self.usage: Dict[str, Usage] = {}

    def __call__(self, **kwargs: Any) -> Any:
        if self.base is LabModel:
            model = LabModel(**kwargs, emit=self._emit)
        else:
            model = self.base(**kwargs)
        self._note(kwargs, model)
        return model

    def _note(self, kwargs: Mapping[str, Any], model: Any) -> None:
        agent = str(kwargs.get("agent", "?"))
        if agent in self.served:
            return
        client = getattr(model, "client", None)
        name = _client_model(client, kwargs.get("model"))
        task = getattr(getattr(model, "task", None), "value", None)
        if task is None:
            task = kwargs.get("task")
            task = getattr(task, "value", task) or (
                "roleplay_lab_turn" if kwargs.get("hot") else "roleplay_lab_agent"
            )
        self.served[agent] = Served(
            agent=agent,
            task=str(task),
            provider=str(getattr(client, "provider", "?")),
            model=name,
            temperature=_temperature(name, kwargs.get("temperature")),
        )

    def _emit(self, response: Any, **kwargs: Any) -> None:
        try:
            self.count(response, kwargs.get("llm_client"))
        finally:
            lab_models._default_emit(response, **kwargs)

    def count(self, response: Any, client: Any) -> None:
        """Add one call's usage (a LangChain message) to its model's total."""
        from app.core.llm_usage.extract import extract_usage_from_aimessage

        name = _client_model(client, None)
        usage = self.usage.setdefault(name, Usage())
        usage.calls += 1
        tokens = extract_usage_from_aimessage(response)
        if not tokens:
            return
        prompt, completion = tokens[0], tokens[1]
        usage.prompt += prompt
        usage.completion += completion
        price = PRICES.get(name)
        if price is None:
            usage.unpriced += 1
            return
        usage.cost += prompt / 1e6 * price[0] + completion / 1e6 * price[1]

    @property
    def cost(self) -> float:
        return sum(u.cost for u in self.usage.values())

    def models_text(self) -> str:
        """The header every tool prints first: which model serves each agent."""
        lines = ["Models (as the roleplay's own code asks for them):"]
        width = max([len(s.agent) for s in self.served.values()] + [5])
        for s in self.served.values():
            lines.append(
                f"  {s.agent:<{width}}  {s.model:<14} {s.provider:<7} "
                f"temperature {s.temperature} · {s.task}"
            )
        others = sorted({s.provider for s in self.served.values()} - {"openai"})
        if others:
            lines.append(
                f"  ⚠ served by {', '.join(others)}, not OpenAI: is OPENAI_API_KEY "
                "set? Results here will not match a real call."
            )
        return "\n".join(lines)

    def cost_text(self) -> str:
        if not self.usage:
            return "Cost: no model calls."
        parts = []
        for name, u in sorted(self.usage.items()):
            parts.append(
                f"{name} {u.calls} calls, {u.prompt:,} in / {u.completion:,} out"
                + (f" ({u.unpriced} unpriced)" if u.unpriced else "")
            )
        return f"Cost: about ${self.cost:.3f} · " + "; ".join(parts)

    def to_json(self) -> Dict[str, Any]:
        return {
            "models": [vars(s) for s in self.served.values()],
            "usage": {k: vars(v) for k, v in self.usage.items()},
            "costUsd": round(self.cost, 4),
        }


# -- the terminal --------------------------------------------------------------


def quiet_logs(verbose: bool = False) -> None:
    """Keep the worker's logs out of a tool's output: on stderr, and only
    warnings unless ``verbose``."""
    level = logging.INFO if verbose else logging.WARNING
    root = logging.getLogger()
    root.setLevel(level)
    for handler in root.handlers:
        if isinstance(handler, logging.StreamHandler) and handler.stream is sys.stdout:
            handler.setStream(sys.stderr)
    for name in ("app", "httpx", "openai", "livekit"):
        logging.getLogger(name).setLevel(level)


# -- finding things ------------------------------------------------------------


async def dry_build(
    roleplay_cls: Type[Roleplay],
    meter: "ModelMeter",
    *,
    player: bool = False,
    judge: Optional[Tuple[str, str]] = None,
) -> None:
    """Build a roleplay's agents through the same path a run does, calling no
    model, so a tool can print which model serves each before anything runs.
    ``player`` adds the practice player as a practice run builds it; ``judge``
    is ``(agent, model)`` for a judge built as the case runner builds its."""
    from app.core.llm_usage.tasks import LLMTask
    from app.core.roleplay_lab.practice import PLAYER_TEMPERATURE

    lab = TextLab(roleplay_cls.manifest, room_name="dry-run", make_model=meter)
    await roleplay_cls().run(lab)
    await lab.drain()
    if player:
        lab.model(
            "player", temperature=PLAYER_TEMPERATURE, task=LLMTask.ROLEPLAY_LAB_PRACTICE
        )
    if judge is not None:
        meter(
            room="dry-run",
            roleplay_id=roleplay_cls.manifest.id,
            agent=judge[0],
            hot=False,
            temperature=0.0,
            model=judge[1],
            language_code="en-IN",
            task=LLMTask.ROLEPLAY_LAB_JUDGE,
        )


def roleplay_or_exit(name: str) -> Type[Roleplay]:
    cls = find_roleplay(name)
    if cls is None:
        raise SystemExit(f"No roleplay {name!r} in the registry.")
    return cls


def case_or_exit(roleplay_cls: Type[Roleplay], case_id: str) -> Case:
    for case in kit.load_cases(roleplay_cls):
        if case.id.upper() == case_id.upper():
            return case
    raise SystemExit(f"{roleplay_cls.manifest.code} has no case {case_id!r}.")


def room(prefix: str, roleplay_cls: Type[Roleplay]) -> str:
    return f"{prefix}-{roleplay_cls.manifest.id}-{secrets.token_hex(3)}"


def key_problem() -> Optional[str]:
    """Why real model calls cannot run here, or None."""
    if not os.environ.get("OPENAI_API_KEY", "").strip():
        return (
            "OPENAI_API_KEY is not set. Set it (behind the cloud proxy, "
            "OPENAI_API_KEY=proxy-injected) so every agent runs on its own model; "
            "without it the worker falls back to a local model."
        )
    return None


# -- a scripted moment ---------------------------------------------------------

_SPEAKER = re.compile(r"^\s*([^:]{1,40}):\s*(.+)$")


def read_history(path: str) -> Tuple[Tuple[Tuple[str, str], ...], Dict[str, Any]]:
    """A call so far from a file: JSON (a list of ``[speaker, text]``, or
    ``{"history": [...], "state": {...}, "unlocked": [...]}``) or text lines
    ``Counselor: ...`` / ``<anyone else>: ...``. Speakers other than the
    counselor are the character."""
    raw = Path(path).read_text(encoding="utf-8")
    extra: Dict[str, Any] = {}
    try:
        data = json.loads(raw)
    except ValueError:
        data = None
    lines: List[Tuple[str, str]] = []
    if data is not None:
        items = data.get("history", []) if isinstance(data, dict) else data
        if isinstance(data, dict):
            extra = {k: data[k] for k in ("state", "unlocked") if k in data}
        for item in items:
            speaker, text = (
                (item.get("speaker"), item.get("text"))
                if isinstance(item, dict)
                else item
            )
            lines.append((_who(str(speaker)), str(text)))
    else:
        for line in raw.splitlines():
            match = _SPEAKER.match(line)
            if match:
                lines.append((_who(match.group(1)), match.group(2).strip()))
    return tuple(lines), extra


def _who(speaker: str) -> str:
    return (
        "counselor"
        if speaker.strip().lower() in ("counselor", "counsellor", "user", "you")
        else "character"
    )


def moment(
    *,
    line: str,
    case: Optional[Case] = None,
    history: Sequence[Tuple[str, str]] = (),
    state: Optional[Mapping[str, float]] = None,
    unlocked: Sequence[str] = (),
) -> Case:
    """The moment to try a line at, as a scripted case: a case's own history
    and state (with ``line`` instead of its move), or a history from a file."""
    if case is not None:
        return Case(
            id=case.id,
            title=case.title,
            behaviour=case.behaviour,
            expect=case.expect,
            history=case.history,
            state={**case.state, **(state or {})},
            unlocked=tuple(case.unlocked) + tuple(unlocked),
            move=line,
        )
    return Case(
        id="PROBE",
        title="probe",
        history=tuple(history),
        state=dict(state or {}),
        unlocked=tuple(unlocked),
        move=line,
    )


async def start_at(
    roleplay_cls: Type[Roleplay],
    case: Case,
    *,
    make_model: Callable[..., Any],
    room_name: str,
) -> Tuple[TextLab, Any]:
    """A roleplay built and brought to a scripted case's moment, as
    ``case_runner.run_scripted`` does it, before the counselor's line: the
    opening line and the history in the call and the transcript, the feelings
    and open secrets set. No model is called. (A test checks this stays the
    same as the runner's.)"""
    lab = TextLab(roleplay_cls.manifest, room_name=room_name, make_model=make_model)
    roleplay: Any = roleplay_cls()
    await roleplay.run(lab)
    await lab.drain()
    if lab.call is None or getattr(roleplay, "mind", None) is None:
        raise RuntimeError(f"{roleplay_cls.manifest.code} never started its call")
    kit.set_start(roleplay.mind.state, case)
    lab.call.seed(
        [("user" if who == "counselor" else "assistant", t) for who, t in case.history]
    )
    roleplay.transcript.extend(
        ("counselor" if who == "counselor" else roleplay.speaker, t)
        for who, t in case.history
    )
    roleplay.learner_turns += sum(1 for who, _ in case.history if who == "counselor")
    return lab, roleplay


def observer_context(roleplay: Any) -> Tuple[str, str]:
    """The previous counselor line and the character's last line, as the call
    loop gives them to the observer for the next counselor line."""
    previous = next(
        (t for r, t in reversed(roleplay.transcript) if r == "counselor"), ""
    )
    client = next(
        (t for r, t in reversed(roleplay.transcript) if r == roleplay.speaker), ""
    )
    return previous, client


def feelings(state: Any) -> Dict[str, float]:
    return {name: getattr(state, name) for name in state.FEELINGS}


# -- tallies -------------------------------------------------------------------


@dataclass
class Tally:
    """How often each thing happened over ``runs`` runs."""

    runs: int = 0
    counts: Counter = field(default_factory=Counter)

    def add(self, items: Sequence[str]) -> None:
        self.runs += 1
        for item in set(items):
            self.counts[item] += 1

    def of(self, item: str) -> int:
        return self.counts[item]

    def text(self, item: str) -> str:
        return f"{item} {self.counts[item]}/{self.runs}"


def spread(values: Sequence[float]) -> str:
    if not values:
        return "?"
    low, high = min(values), max(values)
    middle = statistics.median(values)
    return f"{middle:.2f}" if low == high else f"{middle:.2f} ({low:.2f}–{high:.2f})"
