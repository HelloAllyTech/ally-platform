"""One lane: a bounded tool loop that ends in exactly one structured submission.

The port of ally-be `PmLaneRunner.run` (pm-agent/lane/pm-lane-runner.ts) as a LangGraph
subgraph:

    think ──► research ──► think          (read tools through the gateway)
      │  └──► validate ──► think | END    (one repair round; what is valid is kept)
      └────► think | END                  (nudge, refused tool, out of time)

Bounds, all enforced here and none trusted to the model: `max_passes` passes (the last
offers only the submit tool), a per-pass tool cap, the lane's wall clock and the run
ledger (a pass that cannot reserve ends the lane with `budget`). Validation is ally-be's
own `checkCandidate`, through the gateway (`pm_check_candidates`), so a candidate passes
here exactly when it would pass in the TypeScript lane.
"""

from __future__ import annotations

import asyncio
import json
import time
from typing import Any, Dict, List, Literal, Optional

from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, ToolMessage
from langgraph.graph import END, START, StateGraph
from langgraph.runtime import Runtime
from typing_extensions import TypedDict

from app.core.product_pm_agent.context import ShadowContext
from app.core.product_pm_agent.llm import restore_args, stop_reason
from app.core.product_pm_agent.schemas import LaneSpec
from app.core.strategy_agent.gateway import GATEWAY_RETRY

REPAIR_NOTE = (
    "Some candidates failed validation (errors below). Call submit_candidates once "
    "more with the corrected candidates — fix the listed fields, cite only evidence "
    "ids returned by tools in this run, or drop the candidate. Candidates that fail "
    "again are discarded."
)
SUBMIT_ONLY_NOTE = (
    "Not run: research is over and only submit_candidates is available now. Call "
    "submit_candidates with your candidates (an empty list is a valid answer)."
)
NUDGE = "Call submit_candidates now. Nothing written outside it is used."


class LaneState(TypedDict, total=False):
    spec: Dict[str, Any]
    deadline: float
    messages: List[BaseMessage]
    passes: int
    force_submit: bool
    nudged: bool
    repaired: bool
    repair_errors: List[str]
    kept: List[Dict[str, Any]]
    discarded: List[List[str]]
    outcome: str
    tool_calls: int
    evidence: Dict[str, Dict[str, Any]]
    #: Where `think` sends the lane next.
    route: str
    #: The submit call waiting for validation (its id and raw candidates).
    pending_submit: Optional[Dict[str, Any]]
    #: Research calls waiting to run.
    pending_tools: List[Dict[str, Any]]
    cost_usd: float
    calls: List[Dict[str, Any]]
    #: Why the lane's last model call failed, when it did.
    error: Optional[str]


def _spec(state: LaneState) -> LaneSpec:
    return LaneSpec(**state["spec"])


async def think(state: LaneState, runtime: Runtime[ShadowContext]) -> Dict[str, Any]:
    ctx = runtime.context
    spec = _spec(state)
    limits = ctx.request.limits
    passes = state.get("passes", 0)
    messages = list(state.get("messages") or [])
    if passes >= limits.max_passes:
        return {"route": "end"}
    if time.time() >= state["deadline"]:
        return {"route": "end", "outcome": "timeout"}
    pass_no = passes + 1
    final = bool(state.get("force_submit")) or pass_no >= limits.max_passes
    tools = [spec.submit_tool] if final else [*spec.tools, spec.submit_tool]
    step = await ctx.llm.step(
        scope="lane",
        lane=spec.lane,
        choice=ctx.request.models["lane"],
        task_id=spec.task_id,
        prompt_code=spec.prompt_code,
        system=spec.system,
        messages=messages,
        tools=tools,
        max_tokens=limits.submit_max_tokens if final else limits.lane_max_tokens,
        timeout_s=min(limits.call_timeout_s, state["deadline"] - time.time()),
        final=final,
    )
    out: Dict[str, Any] = {
        "passes": pass_no,
        "cost_usd": state.get("cost_usd", 0.0) + step.cost_usd,
        "calls": [*(state.get("calls") or []), *step.calls],
    }
    if step.status == "budget":
        return {**out, "route": "end", "outcome": "budget"}
    if step.status == "failed" or step.message is None:
        return {**out, "route": "end", "outcome": "failed", "error": step.error}
    msg: AIMessage = step.message
    stop = stop_reason(msg)
    if stop == "invalid_tool_call" and not state.get("nudged"):
        return {**out, "nudged": True, "route": "think"}
    # A pass cut off at max tokens may hold a half-written call: nothing in it is
    # trusted.
    uses = [] if stop == "max_tokens" else list(msg.tool_calls or [])
    schemas = {t.name: t.input_schema for t in tools}
    uses = [
        {**u, "args": restore_args(schemas.get(u.get("name")), u.get("args") or {})}
        for u in uses
    ]
    submit = next((u for u in uses if u.get("name") == spec.submit_tool.name), None)

    if submit:
        return {
            **out,
            "messages": [*messages, msg],
            "pending_submit": {
                "id": submit.get("id"),
                "args": submit.get("args") or {},
                "others": [u.get("id") for u in uses if u is not submit],
            },
            "route": "validate",
        }
    if not uses:
        if state.get("force_submit"):
            return {**out, "route": "end"}
        return {
            **out,
            "messages": [*messages, HumanMessage(content=NUDGE)],
            "force_submit": True,
            "nudged": True,
            "route": "think",
        }
    if final:
        # A submit-only pass that called something else: refused without running, and
        # said so.
        return {
            **out,
            "messages": [
                *messages,
                msg,
                *[
                    ToolMessage(
                        content=SUBMIT_ONLY_NOTE,
                        tool_call_id=u.get("id") or "",
                        status="error",
                    )
                    for u in uses
                ],
            ],
            "route": "think",
        }
    return {
        **out,
        "messages": [*messages, msg],
        "pending_tools": uses,
        "route": "research",
    }


async def research(state: LaneState, runtime: Runtime[ShadowContext]) -> Dict[str, Any]:
    ctx = runtime.context
    spec = _spec(state)
    allowed = {t.name for t in spec.tools}
    cap = ctx.request.limits.max_tool_calls_per_pass
    uses = state.get("pending_tools") or []
    ran = 0

    async def one(index: int, use: Dict[str, Any]) -> Dict[str, Any]:
        nonlocal ran
        name = use.get("name") or ""
        if index >= cap:
            return {
                "ok": False,
                "modelResult": f"Not run: at most {cap} tool calls per pass.",
                "evidence": [],
            }
        if name not in allowed:
            return {
                "ok": False,
                "modelResult": (
                    f'Not run: "{name}" is not available in this lane.'
                    " Tools are read-only."
                ),
                "evidence": [],
            }
        ran += 1
        res = await ctx.gateway.call(name, dict(use.get("args") or {}))
        if not isinstance(res, dict) or "refused" in res or "modelResult" not in res:
            return {
                "ok": False,
                "modelResult": json.dumps(
                    {
                        "ok": False,
                        "tool": name,
                        "error": str(
                            res.get("refused") or res.get("error") or "failed"
                        )[:300],
                        "note": (
                            "The lookup failed; do not conclude the source is empty."
                        ),
                    }
                ),
                "evidence": [],
            }
        return res

    outcomes = await asyncio.gather(*(one(i, u) for i, u in enumerate(uses)))
    evidence = dict(state.get("evidence") or {})
    for res in outcomes:
        for item in res.get("evidence") or []:
            if isinstance(item, dict) and item.get("id"):
                evidence[str(item["id"])] = item
    tool_messages = [
        ToolMessage(
            content=str(res.get("modelResult") or ""),
            tool_call_id=use.get("id") or "",
            **({} if res.get("ok") else {"status": "error"}),
        )
        for use, res in zip(uses, outcomes)
    ]
    return {
        "messages": [*(state.get("messages") or []), *tool_messages],
        "evidence": evidence,
        "tool_calls": state.get("tool_calls", 0) + ran,
        "pending_tools": [],
    }


async def validate(state: LaneState, runtime: Runtime[ShadowContext]) -> Dict[str, Any]:
    ctx = runtime.context
    spec = _spec(state)
    pending = state.get("pending_submit") or {}
    raw = pending.get("args", {}).get("candidates")
    errors: List[str] = []
    valid: List[Dict[str, Any]] = []
    discarded = list(state.get("discarded") or [])
    if not isinstance(raw, list):
        errors.append("candidates: must be an array")
    else:
        res = await ctx.gateway.call(
            "pm_check_candidates",
            {
                "lane": spec.lane,
                "candidates": raw[: spec.max_candidates],
                "max_candidates": spec.max_candidates,
                "forced": spec.forced,
            },
        )
        for index, item in enumerate(res.get("results") or []):
            if item.get("candidate"):
                valid.append(item["candidate"])
            else:
                errs = [str(e) for e in item.get("errors") or []]
                errors.extend(f"candidate {index}: {e}" for e in errs)
                discarded.append(errs)
        if "results" not in res:
            errors.append(
                f"validation unavailable: {res.get('refused') or res.get('error')}"
            )
    kept = list(state.get("kept") or [])
    if not errors or state.get("repaired"):
        kept = [*kept, *valid]
        return {
            "kept": kept,
            "discarded": discarded,
            "outcome": "ok" if (kept or not errors) else "discarded",
            "pending_submit": None,
            "route": "end",
        }
    # One repair round: the valid ones are kept, the model resubmits only the rest.
    note = REPAIR_NOTE + "\n" + "\n".join(errors[:30])
    if valid:
        note += f"\n{len(valid)} valid candidate(s) were kept; do not resubmit them."
    replies = [
        ToolMessage(content=note, tool_call_id=pending.get("id") or "", status="error")
    ]
    replies += [
        ToolMessage(
            content="Not run: submit_candidates was called in the same turn.",
            tool_call_id=i or "",
            status="error",
        )
        for i in pending.get("others") or []
    ]
    return {
        "kept": valid,
        "discarded": [],
        "repaired": True,
        "repair_errors": [e[:200] for e in errors[:10]],
        "messages": [*(state.get("messages") or []), *replies],
        "force_submit": True,
        "pending_submit": None,
        "route": "think",
    }


def _after_think(
    state: LaneState,
) -> Literal["think", "research", "validate", "__end__"]:
    route = state.get("route")
    if route in ("think", "research", "validate"):
        return route  # type: ignore[return-value]
    return END


def _after_validate(state: LaneState) -> Literal["think", "__end__"]:
    return "think" if state.get("route") == "think" else END


def build_lane_graph():
    return (
        StateGraph(LaneState, context_schema=ShadowContext)
        .add_node("think", think)
        .add_node("research", research, retry_policy=GATEWAY_RETRY)
        .add_node("validate", validate, retry_policy=GATEWAY_RETRY)
        .add_edge(START, "think")
        .add_conditional_edges("think", _after_think)
        .add_edge("research", "think")
        .add_conditional_edges("validate", _after_validate)
        .compile(checkpointer=False)
    )


def lane_result(state: LaneState) -> Dict[str, Any]:
    """The lane's outcome as the parent graph keeps it (and as ally-be's laneLog
    writes it)."""
    kept = state.get("kept") or []
    outcome = state.get("outcome") or ("ok" if kept else "no_submit")
    return {
        "outcome": outcome,
        "candidates": len(kept),
        "discarded": len(state.get("discarded") or []),
        "repaired": bool(state.get("repaired")),
        "repairErrors": state.get("repair_errors") or [],
        "passes": state.get("passes", 0),
        "toolCalls": state.get("tool_calls", 0),
        "costUsd": round(state.get("cost_usd", 0.0), 4),
        **({"error": str(state["error"])[:300]} if state.get("error") else {}),
    }
