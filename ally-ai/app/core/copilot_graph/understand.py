"""Load → classify → plan, for one builder message (AF1-LOOP-DESIGN.md §4a).

One node in the graph: it reads the run's context from ally-be, sorts the message
(code first, the classify prompt only when code can't), then asks the plan prompt for
one JSON action at a time. Look tools run here (reads); change tools become planned
steps, checked against the reads, that `propose` turns into cards. Nothing is
written here. The planner rides in the runtime context, so tests give a scripted one.
"""

from __future__ import annotations

import json
import logging
import re
from typing import Any, Dict, List, Literal, Optional, Protocol, Union

from langgraph.runtime import get_runtime
from pydantic import BaseModel, Field

from app.core.copilot_graph.gateway import CopilotRunContext
from app.core.copilot_graph.state import CopilotState, OutwardLine, Step

logger = logging.getLogger(__name__)

#: The most plan passes in one turn (reads included).
MAX_PASSES = 6
LOOK_TOOLS = ("read_bot", "get_allowed_actions")
CHANGE_TOOLS = ("set_field",)
LANGUAGE_NAMES = {
    "en": "English",
    "hi": "Hindi (Devanagari script)",
    "mr": "Marathi (Devanagari script)",
    "hinglish": "Hinglish (Hindi in Latin letters)",
}
#: Closers code can tell apart without a model (P-9): nothing is written.
CLOSERS = {
    "ok",
    "okay",
    "thanks",
    "thank you",
    "that's all",
    "thats all",
    "no that's all",
    "nothing else",
    "bas",
    "bas itna hi",
    "theek hai",
    "thik hai",
    "ठीक है",
    "बस",
    "धन्यवाद",
    "ठीक आहे",
    "बस्स",
    "नाही, एवढंच",
}
#: A refusal's reason key → the fixed text that says it (TEXTS-AF1.md §3).
REFUSAL_TEXTS = {
    "crisis_text": "R-3",
    "locked_rule": "R-4",
    "send": "R-5",
    "publish": "R-6",
    "terms": "R-7",
    "clinical": "R-8",
    "role": "R-1",
    "creator_only": "R-1",
    "not_yet": "R-11",
}


class Classified(BaseModel):
    kind: Literal["request", "answer", "closer", "correction"] = "request"
    intent: Optional[str] = None
    targets: List[str] = Field(default_factory=list)


class ToolArgs(BaseModel):
    """A tool's arguments in a fixed shape (strict structured output has no free maps).
    `value` is the new value; a list or a number may come as JSON text."""

    field: Optional[str] = None
    value: Optional[Union[str, float, bool, List[str]]] = None

    def as_dict(self) -> Dict[str, Any]:
        out: Dict[str, Any] = {}
        if self.field:
            out["field"] = self.field
        if self.value is not None:
            value: Any = self.value
            if isinstance(value, str) and value[:1] in "[{":
                try:
                    value = json.loads(value)
                except ValueError:
                    pass
            out["value"] = value
        return out


class Fact(BaseModel):
    fact: str
    read: int


class PlanAction(BaseModel):
    action: Literal["call", "ask", "refuse", "answer", "done_planning"]
    tool: Optional[str] = None
    args: ToolArgs = Field(default_factory=ToolArgs)
    reason: Optional[str] = None
    text: Optional[str] = None
    options: List[str] = Field(default_factory=list)
    reason_key: Optional[str] = None
    detail: Optional[str] = None
    facts: List[Fact] = Field(default_factory=list)


class Planner(Protocol):
    async def classify(self, inputs: Dict[str, str]) -> Classified: ...

    async def plan(self, inputs: Dict[str, str]) -> PlanAction: ...


def _line(text_id: str, source: str, **values: Any) -> OutwardLine:
    return {"text_id": text_id, "values": values, "source": source}


def closer_by_code(message: str) -> bool:
    plain = re.sub(r"[.!।?,]+", " ", message.strip().lower())
    return " ".join(plain.split()) in CLOSERS


def _summary(context: Dict[str, Any]) -> str:
    bot = context.get("bot") or {}
    return json.dumps({"live": bool(bot.get("live"))}, ensure_ascii=False)


def _clip(value: Any, limit: int = 3000) -> str:
    text = json.dumps(value, ensure_ascii=False, default=str)
    return text if len(text) <= limit else text[:limit] + "…"


def _known_fields(reads: List[Dict[str, Any]]) -> Dict[str, Dict[str, Any]]:
    """Every field a read in this turn returned: a change may name only these."""
    fields: Dict[str, Dict[str, Any]] = {}
    for r in reads:
        result = r.get("result") or {}
        for f in result.get("fields") or []:
            fields[str(f.get("field"))] = f
        if result.get("field"):
            fields[str(result["field"])] = result
    return fields


async def understand_node(state: CopilotState) -> Dict[str, Any]:
    message = (state.get("message") or "").strip()
    if not message:
        return {}
    runtime = get_runtime(CopilotRunContext).context
    gateway, planner = runtime.gateway, runtime.planner
    language = state.get("language") or "en"
    outward: List[OutwardLine] = list(state.get("outward") or [])
    hooks = list(state.get("hooks_log") or [])
    run = state["run_id"]

    context = await gateway.context()
    if context.get("refused"):
        outward.append(
            _line("P-8", "context", label="", reason=context.get("code") or "refused")
        )
        return {"outward": outward}
    if closer_by_code(message):
        outward.append(_line("P-9", "closer"))
        return {"outward": outward, "hooks_log": hooks + [{"hook": "closer"}]}
    if planner is None:
        return {}

    base = {
        "bot_summary": _summary(context),
        "open_question": "none",
        "message": message,
    }
    kind = await planner.classify(base)
    if kind.kind == "closer":
        outward.append(_line("P-9", "closer"))
        return {"outward": outward}

    reads: List[Dict[str, Any]] = []
    steps: List[Step] = []
    tools = [t for t in context.get("tools") or [] if t in LOOK_TOOLS + CHANGE_TOOLS]
    for _ in range(MAX_PASSES):
        action = await planner.plan(
            {
                **base,
                "language_name": LANGUAGE_NAMES.get(language, "English"),
                "allowed_actions": _clip(context.get("actor") or {}, 1200),
                "tools": ", ".join(tools),
                "reads": _clip(
                    [
                        {"read": i, "tool": r["tool"], "result": r["result"]}
                        for i, r in enumerate(reads)
                    ]
                ),
                "notes_head": "none",
            }
        )
        # Names only (never the person's words or values): what the plan chose.
        logger.info(
            "[COPILOT_GRAPH] plan pass=%s action=%s tool=%s field=%s",
            len(reads),
            action.action,
            action.tool or "",
            (action.args.field if action.args else "") or "",
        )
        if action.action == "done_planning":
            break
        if action.action == "ask":
            outward.append(
                _line("ASK", "plan", text=action.text or "", options=action.options)
            )
            break
        if action.action == "refuse":
            text_id = REFUSAL_TEXTS.get(action.reason_key or "", "R-13")
            who = "creator" if action.reason_key == "creator_only" else "author"
            outward.append(_line(text_id, "plan", who=who, action=""))
            break
        if action.action == "answer":
            for fact in action.facts:
                i = fact.read
                if not isinstance(i, int) or not 0 <= i < len(reads):
                    hooks.append({"hook": "claims", "decision": "fact_without_read"})
                    continue
                outward.append(
                    {
                        "text_id": "L-1",
                        "values": {
                            "fact": fact.fact,
                            "source": reads[i]["source"],
                        },
                        "source": f"read:{i}",
                    }
                )
            break
        tool = action.tool or ""
        if tool not in tools:
            hooks.append({"hook": "plan", "decision": "tool_not_offered", "tool": tool})
            continue
        if tool in LOOK_TOOLS:
            args = action.args.as_dict()
            result = await gateway.look(tool, args)
            label = result.get("label") or (
                "your bot's settings" if tool == "read_bot" else "what you may do"
            )
            reads.append(
                {"tool": tool, "args": args, "result": result, "source": label}
            )
            continue
        # A change names a field a read in this turn returned (hook 3), or reads it.
        field = str(action.args.field or "")
        known = _known_fields(reads)
        if field not in known:
            result = await gateway.look("read_bot", {"field": field} if field else {})
            reads.append(
                {
                    "tool": "read_bot",
                    "args": {"field": field},
                    "result": result,
                    "source": result.get("label") or field,
                }
            )
            if (
                result.get("refused")
                or result.get("ok") is False
                or not result.get("field")
            ):
                hooks.append(
                    {"hook": "target", "decision": "unknown_field", "field": field}
                )
                continue
        steps.append(
            {
                "step_id": f"{run}:s{len(steps) + 1}",
                "tool": tool,
                "args": {"field": field, "value": action.args.as_dict().get("value")},
                "target": f"field:{field}",
                "level": "change_draft",
                "status": "planned",
            }
        )
    if not steps and not outward:
        outward.append(_line("R-13", "plan"))
    earlier = list(state.get("steps") or [])
    return {
        "steps": earlier + steps,
        "outward": outward,
        "hooks_log": hooks,
        "message": None,
    }
