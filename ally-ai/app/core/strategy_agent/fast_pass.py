"""The fast pass: read the owner's answers, update the model, retire the cards
they made pointless (spec §7.4; ally-be `StrategyPassesService.fastPass`).

    START → interpret ─(nothing decisive)──────────────→ report → END
                      ├(budget / failed)───────────────→ report
                      └→ apply → retire → publish ─────→ report

- `interpret`: the interpreter role, one structured call through the run guard.
- `apply`: `apply_answer_changes` — ally-be applies the changes with the owner's
  authority of this batch's answers only (rule 3), with the in-process code.
- `retire`: `supersede_questions` for the cards the interpreter retired (only
  cards it was shown), then `add_followups` (at most 2, to the bench).
- `publish`: `publish_version` when a change applied (a fast pass publishes owner
  decisions with the last critic score; the gateway checks rule 10).
- `report`: the final step row, and the result.

The bench refill stays in ally-be, in the answer's transaction (rule 7); after
the result, ally-be marks the answers processed and tops the feed up.

Checkpointed with thread id = run id: a resumed run skips finished nodes, and
the write nodes' call ids let the gateway replay a write a dead node had made.
"""

from __future__ import annotations

import operator
import time
from dataclasses import dataclass
from typing import Annotated, Any, Dict, List, Literal, Optional, TypedDict

from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.graph import END, START, StateGraph
from langgraph.graph.state import CompiledStateGraph
from langgraph.runtime import Runtime
from langgraph.types import Command

from app.core.strategy_agent.gateway import GATEWAY_RETRY, StrategyGateway
from app.core.strategy_agent.guard import RunGuard
from app.core.strategy_agent.schemas import StrategyRunRequest

INTERPRETER = "interpreter"
#: Node time limits, seconds. The interpreter's call limit in-process is 180 s;
#: with its one repair turn and a backup model it gets more.
INTERPRET_TIMEOUT_S = 420.0
GATEWAY_NODE_TIMEOUT_S = 120.0
MAX_SUPERSEDE = 10
MAX_FOLLOWUPS = 2


class FastState(TypedDict, total=False):
    steps: Annotated[List[Dict[str, Any]], operator.add]
    refusals: Annotated[List[Dict[str, Any]], operator.add]
    interpretation: Optional[Dict[str, Any]]
    applied: List[Dict[str, Any]]
    status: str
    error: Optional[str]


@dataclass
class FastContext:
    request: StrategyRunRequest
    guard: RunGuard
    gateway: StrategyGateway


def _step(name: str, status: str, started: float, **extra: Any) -> Dict[str, Any]:
    return {
        "name": name,
        "status": status,
        "ms": int((time.monotonic() - started) * 1000),
        "cost_usd": 0.0,
        "log": [],
        **extra,
    }


def _refusal(tool: str, answer: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    if "refused" in answer:
        return {"tool": tool, "reason": str(answer["refused"])[:300]}
    return None


async def interpret(
    state: FastState, runtime: Runtime[FastContext]
) -> Command[Literal["apply", "report"]]:
    ctx = runtime.context
    started = time.monotonic()
    inputs = ctx.request.fast
    if inputs is None or not inputs.answer_ids:
        return Command(
            update={
                "steps": [
                    _step(
                        "interpret",
                        "skipped",
                        started,
                        log=[{"note": "no decisive answers"}],
                    )
                ],
                "status": "finished",
            },
            goto="report",
        )
    role = ctx.request.roles.get(INTERPRETER)
    if role is None:
        return Command(
            update={"status": "failed", "error": "No interpreter role in the request."},
            goto="report",
        )
    res = await ctx.guard.structured(INTERPRETER, role, inputs.user)
    status = {"ok": "done", "budget": "budget"}.get(res.status, "failed")
    step = _step(
        "interpret",
        status,
        started,
        cost_usd=round(res.cost_usd, 4),
        model=res.model,
        log=[
            {
                "status": res.status,
                "costUsd": round(res.cost_usd, 4),
                "calls": res.calls,
            }
        ],
        error=res.error,
    )
    if res.status == "budget":
        return Command(
            update={"steps": [step], "status": "budget_spent", "error": res.error},
            goto="report",
        )
    if res.status != "ok":
        return Command(
            update={"steps": [step], "status": "failed", "error": res.error},
            goto="report",
        )
    return Command(update={"steps": [step], "interpretation": res.value}, goto="apply")


async def apply(state: FastState, runtime: Runtime[FastContext]) -> Dict[str, Any]:
    ctx = runtime.context
    started = time.monotonic()
    value = state.get("interpretation") or {}
    answer = await ctx.gateway.call(
        "apply_answer_changes",
        {"changes": value.get("changes") or []},
        call_id=f"{ctx.request.run_id}:apply",
    )
    refused = _refusal("apply_answer_changes", answer)
    if refused or answer.get("ok") is False:
        error = refused["reason"] if refused else str(answer.get("error"))
        return {
            "steps": [_step("apply", "failed", started, error=error)],
            "refusals": [refused] if refused else [],
            "status": "failed",
            "error": f"apply_answer_changes: {error}",
        }
    applied = answer.get("applied") or []
    return {
        "steps": [
            _step(
                "apply",
                "done",
                started,
                log=[{"applied": len(applied), "blocked": answer.get("blocked", 0)}],
            )
        ],
        "applied": applied,
    }


async def retire(state: FastState, runtime: Runtime[FastContext]) -> Dict[str, Any]:
    ctx = runtime.context
    if state.get("status") == "failed":
        return {}
    started = time.monotonic()
    value = state.get("interpretation") or {}
    shown = set(ctx.request.fast.question_ids if ctx.request.fast else [])
    items = []
    for s in value.get("supersede") or []:
        qid = str((s or {}).get("questionId") or "")
        if qid in shown:
            items.append({"questionId": qid, "reason": str(s.get("reason") or "")})
    log: Dict[str, Any] = {}
    refusals: List[Dict[str, Any]] = []
    if items:
        out = await ctx.gateway.call(
            "supersede_questions",
            {"items": items[:MAX_SUPERSEDE]},
            call_id=f"{ctx.request.run_id}:supersede",
        )
        log["superseded"] = out.get("superseded", 0)
        if r := _refusal("supersede_questions", out):
            refusals.append(r)
    follow = [f for f in (value.get("followUps") or []) if isinstance(f, dict)]
    if follow:
        out = await ctx.gateway.call(
            "add_followups",
            {"drafts": follow[:MAX_FOLLOWUPS]},
            call_id=f"{ctx.request.run_id}:followups",
        )
        log["followUps"] = out.get("added", 0)
        if r := _refusal("add_followups", out):
            refusals.append(r)
    return {
        "steps": [_step("retire", "done", started, log=[log])],
        "refusals": refusals,
    }


async def publish(state: FastState, runtime: Runtime[FastContext]) -> Dict[str, Any]:
    ctx = runtime.context
    applied = state.get("applied") or []
    if state.get("status") == "failed" or not applied:
        return {}
    started = time.monotonic()
    value = state.get("interpretation") or {}
    notes = [n for n in (value.get("changeSummary") or []) if isinstance(n, dict)]
    out = await ctx.gateway.call(
        "publish_version",
        {
            "summary": "Owner answers applied.",
            "changes": notes or applied,
        },
        call_id=f"{ctx.request.run_id}:publish",
    )
    refused = _refusal("publish_version", out)
    if refused or out.get("ok") is False:
        error = refused["reason"] if refused else str(out.get("error"))
        return {
            "steps": [_step("publish", "failed", started, error=error)],
            "refusals": [refused] if refused else [],
            "status": "failed",
            "error": f"publish_version: {error}",
        }
    return {
        "steps": [
            _step("publish", "done", started, log=[{"version": out.get("version")}])
        ]
    }


async def report(state: FastState, runtime: Runtime[FastContext]) -> Dict[str, Any]:
    return {"status": state.get("status") or "finished"}


def build_fast_pass_graph(
    checkpointer: Optional[BaseCheckpointSaver] = None,
) -> CompiledStateGraph:
    g = StateGraph(FastState, context_schema=FastContext)
    g.add_node("interpret", interpret, timeout=INTERPRET_TIMEOUT_S)
    g.add_node(
        "apply", apply, retry_policy=GATEWAY_RETRY, timeout=GATEWAY_NODE_TIMEOUT_S
    )
    g.add_node(
        "retire", retire, retry_policy=GATEWAY_RETRY, timeout=GATEWAY_NODE_TIMEOUT_S
    )
    g.add_node(
        "publish", publish, retry_policy=GATEWAY_RETRY, timeout=GATEWAY_NODE_TIMEOUT_S
    )
    g.add_node("report", report)
    g.add_edge(START, "interpret")
    g.add_edge("apply", "retire")
    g.add_edge("retire", "publish")
    g.add_edge("publish", "report")
    g.add_edge("report", END)
    return g.compile(checkpointer=checkpointer)
