"""The PM Agent run as a LangGraph graph (the port of ally-be `PmRunPipeline.execute`).

    START ─► plan ─(Send per lane)─► lane ─► gate ─► critic
          ─► requestion ─► rank ─► submit ─► END

- **plan**: the run's budget split (critic share held back, per-lane cap), as the TS run
  does once it knows its lanes. The lanes are the ones the TS run ran (revisions
  included, read-only), so lane selection and degradation are inputs here, not
  decisions.
- **lane** (parallel, one per lane): the bounded tool loop (`lane.py`).
- **gate**: layers 1 and 2 (deterministic, dedupe) — ally-be's own code through the
  gateway.
- **critic**: the best `critic_max_candidates` by preliminary score, one critic call
  (`critic.py`); fail-closed.
- **requestion**: questions the critic asked for blocked recommendations, validated and
  gated like any candidate, then the batch dedupe over approved + spawned.
- **rank**: the ranker (`ranker.py`) for the slots the TS run had.
- **submit**: one `submit_shadow_result` call. It is a report to the shadow table, not a
  filing: no card, Roadmap entry or Hub row is written anywhere.

No checkpointer: ally-be never re-posts a shadow (its inputs would have drifted), so a
run that dies is recorded as failed rather than resumed, and nothing is paid twice.
Never traced to LangSmith (the runner turns tracing off).
"""

from __future__ import annotations

import operator
import time
from datetime import datetime, timezone
from typing import Annotated, Any, Dict, List

from langchain_core.messages import HumanMessage
from langgraph.graph import END, START, StateGraph
from langgraph.runtime import Runtime
from langgraph.types import Send
from typing_extensions import TypedDict

from app.core.product_pm_agent import critic as critic_mod
from app.core.product_pm_agent.context import ShadowContext
from app.core.product_pm_agent.lane import build_lane_graph, lane_result
from app.core.product_pm_agent.ranker import base_score, rank_candidates
from app.core.strategy_agent.gateway import GATEWAY_RETRY

#: ally-be PM_PIPELINE.MIN_RUN_BUDGET_USD.
MIN_RUN_BUDGET_USD = 0.02


def _merge(a: Dict[str, Any], b: Dict[str, Any]) -> Dict[str, Any]:
    return {**(a or {}), **(b or {})}


def _bool_or(a: Any, b: Any) -> bool:
    return bool(a) or bool(b)


class ShadowState(TypedDict, total=False):
    candidates: Annotated[List[Dict[str, Any]], operator.add]
    lane_logs: Annotated[List[Dict[str, Any]], operator.add]
    evidence: Annotated[Dict[str, Dict[str, Any]], _merge]
    gate_log: Annotated[List[Dict[str, Any]], operator.add]
    pool: List[Dict[str, Any]]
    approved: List[Dict[str, Any]]
    findings: List[Dict[str, Any]]
    critic_log: Dict[str, Any]
    #: Set by any lane (in parallel) or the critic: OR, never overwritten.
    budget_hit: Annotated[bool, _bool_or]
    timed_out: Annotated[bool, _bool_or]
    skip_lanes: bool
    spent_usd: float
    status: str
    error: str


class LaneTask(TypedDict):
    index: int
    spec: Dict[str, Any]


_LANE_GRAPH = build_lane_graph()


async def plan(state: ShadowState, runtime: Runtime[ShadowContext]) -> Dict[str, Any]:
    ctx = runtime.context
    ledger = ctx.llm.ledger
    ledger.set_lane_count(len(ctx.request.lanes))
    has_lanes = bool(ctx.request.lanes)
    # As the TS run: out of time or too little lane budget = no lane runs, and it says
    # why.
    if time.time() >= ctx.run_deadline:
        return {"skip_lanes": True, "timed_out": has_lanes}
    if ledger.lane_remaining_usd < MIN_RUN_BUDGET_USD / 2:
        return {"skip_lanes": True, "budget_hit": has_lanes}
    return {"skip_lanes": False}


def fan_out(state: ShadowState, runtime: Runtime[ShadowContext]):
    ctx = runtime.context
    if state.get("skip_lanes"):
        return "gate"
    sends = [
        Send("lane", {"index": i, "spec": spec.model_dump()})
        for i, spec in enumerate(ctx.request.lanes)
    ]
    return sends or "gate"


async def lane(task: LaneTask, runtime: Runtime[ShadowContext]) -> Dict[str, Any]:
    ctx = runtime.context
    spec = task["spec"]
    deadline = min(ctx.run_deadline, time.time() + ctx.request.limits.lane_timeout_s)
    final = await _LANE_GRAPH.ainvoke(
        {
            "spec": spec,
            "deadline": deadline,
            "messages": [HumanMessage(content=spec["user_message"])],
            "passes": 0,
        },
        context=ctx,
        # think + research per pass, plus validate/repair: well inside this.
        config={"recursion_limit": 4 * ctx.request.limits.max_passes + 10},
    )
    log = {"lane": spec["lane"], "index": task["index"], **lane_result(final)}
    candidates = [
        {**c, "_order": (task["index"], n)}
        for n, c in enumerate(final.get("kept") or [])
    ]
    return {
        "candidates": candidates,
        "lane_logs": [log],
        "evidence": final.get("evidence") or {},
        "budget_hit": log["outcome"] == "budget",
        "timed_out": log["outcome"] == "timeout",
    }


def _strip(c: Dict[str, Any]) -> Dict[str, Any]:
    return {k: v for k, v in c.items() if not k.startswith("_")}


async def gate(state: ShadowState, runtime: Runtime[ShadowContext]) -> Dict[str, Any]:
    ctx = runtime.context
    # Lane order, as the TS run collects them (revisions first): the batch dedupe keeps
    # the first.
    ordered = sorted(
        state.get("candidates") or [], key=lambda c: tuple(c.get("_order") or (0, 0))
    )
    pool = [_strip(c) for c in ordered]
    res = await ctx.gateway.call("pm_gate_candidates", {"candidates": pool})
    passed_idx = res.get("passed") if isinstance(res.get("passed"), list) else []
    passed = [pool[i] for i in passed_idx if isinstance(i, int) and 0 <= i < len(pool)]
    # The critic reviews the best `critic_max_candidates` by preliminary score.
    now = datetime.now(timezone.utc)
    evidence = state.get("evidence") or {}
    weights = ctx.request.rank.category_weights
    scored = sorted(
        enumerate(passed),
        key=lambda item: (-base_score(item[1], evidence, weights, now)[0], item[0]),
    )
    top = [c for _, c in scored[: ctx.request.limits.critic_max_candidates]]
    return {
        "pool": top,
        "gate_log": [
            {
                "layer": "deterministic+dedupe",
                "in": len(pool),
                "passed": len(passed),
                "failed": res.get("failed") or [],
                **(
                    {"error": res.get("refused") or res.get("error")}
                    if "passed" not in res
                    else {}
                ),
            }
        ],
    }


async def critic(state: ShadowState, runtime: Runtime[ShadowContext]) -> Dict[str, Any]:
    ctx = runtime.context
    pool = state.get("pool") or []
    if not pool:
        return {
            "approved": [],
            "critic_log": {"outcome": "skipped", "reviewed": 0, "passed": 0},
        }
    review = await critic_mod.review(ctx, pool, state.get("evidence") or {})
    pass_idx = {v["index"] for v in review["verdicts"] if v["pass"]}
    graded_at = datetime.now(timezone.utc).isoformat()
    approved = []
    for index, candidate in enumerate(pool):
        if index not in pass_idx:
            continue
        if candidate.get("kind") == "recommendation":
            candidate = {
                **candidate,
                "roadmapReadiness": {
                    "criteria": list(ctx.request.critic.readiness_ids),
                    "failed": [],
                    "gradedAt": graded_at,
                },
            }
        approved.append(candidate)
    spawned_raw = [
        {
            "source": pool[v["index"]],
            "question": {"scope": "feature", **v["missingKnowledge"]},
        }
        for v in review["verdicts"]
        if v.get("missingKnowledge")
    ]
    return {
        "approved": approved,
        "budget_hit": review["outcome"] == "budget",
        "critic_log": {
            "outcome": review["outcome"],
            "reviewed": len(pool),
            "passed": len(approved),
            "failed": [
                {
                    "title": str(
                        (pool[v["index"]].get("payload") or {}).get("title", "")
                    )[:120],
                    "reasons": v["reasons"][:8],
                }
                for v in review["verdicts"]
                if not v["pass"]
            ],
            "noVerdict": len(pool) - len(review["verdicts"]),
            "costUsd": round(review["cost_usd"], 4),
            "_spawn": spawned_raw,
        },
    }


async def requestion(
    state: ShadowState, runtime: Runtime[ShadowContext]
) -> Dict[str, Any]:
    """The critic's questions: ally-be's checkCandidate (no evidence needed), then the
    gate over approved + spawned (which is the TS batch dedupe; approved ones already
    passed the layers).
    """
    ctx = runtime.context
    log = dict(state.get("critic_log") or {})
    spawn = log.pop("_spawn", [])
    approved = list(state.get("approved") or [])
    spawned: List[Dict[str, Any]] = []
    for item in spawn:
        source = item["source"]
        res = await ctx.gateway.call(
            "pm_check_candidates",
            {
                "lane": source.get("lane"),
                "candidates": [
                    {
                        "kind": "question",
                        "category": source.get("category"),
                        "question": item["question"],
                    }
                ],
                "max_candidates": 1,
            },
        )
        for r in res.get("results") or []:
            if r.get("candidate"):
                spawned.append({**r["candidate"], "unblocks": True})
    if spawned:
        combined = approved + spawned
        res = await ctx.gateway.call("pm_gate_candidates", {"candidates": combined})
        keep = (
            res.get("passed")
            if isinstance(res.get("passed"), list)
            else list(range(len(approved)))
        )
        approved = [
            combined[i] for i in keep if isinstance(i, int) and 0 <= i < len(combined)
        ]
        log["spawnedQuestions"] = sum(1 for c in approved if c.get("unblocks"))
    return {"approved": approved, "critic_log": log}


async def rank(state: ShadowState, runtime: Runtime[ShadowContext]) -> Dict[str, Any]:
    ctx = runtime.context
    spec = ctx.request.rank
    ranked = rank_candidates(
        state.get("approved") or [],
        state.get("evidence") or {},
        spec.category_weights,
        spec.slots,
        spec.max_questions,
        datetime.now(timezone.utc),
    )
    evidence = state.get("evidence") or {}
    for c in ranked:
        ids = (c.get("payload") or {}).get("evidenceIds") or []
        c["evidenceSources"] = sorted(
            {evidence[str(i)]["source"] for i in ids if str(i) in evidence}
        )
    return {"findings": ranked}


async def submit(state: ShadowState, runtime: Runtime[ShadowContext]) -> Dict[str, Any]:
    ctx = runtime.context
    spent = ctx.llm.ledger.spent
    status = "budget_spent" if state.get("budget_hit") else "finished"
    log = {
        "lanes": state.get("lane_logs") or [],
        "gate": state.get("gate_log") or [],
        "critic": state.get("critic_log") or {},
        "funnel": {
            "laneCandidates": len(state.get("candidates") or []),
            "afterGate": (
                state.get("gate_log", [{}])[0].get("passed", 0)
                if state.get("gate_log")
                else 0
            ),
            "reviewed": len(state.get("pool") or []),
            "approved": len(state.get("approved") or []),
            "ranked": len(state.get("findings") or []),
        },
        "timedOut": bool(state.get("timed_out")),
        "evidenceItems": len(state.get("evidence") or {}),
        "models": {k: v.model_dump() for k, v in ctx.request.models.items()},
        "capUsd": ctx.request.cap_usd,
    }
    await ctx.gateway.call(
        "submit_shadow_result",
        {
            "spentUsd": spent,
            "status": status,
            "findings": [
                {
                    "kind": c.get("kind"),
                    "category": c.get("category"),
                    "lane": c.get("lane"),
                    "payload": c.get("payload") or {},
                    "rank": c.get("rank"),
                    "evidenceSources": c.get("evidenceSources") or [],
                }
                for c in state.get("findings") or []
            ],
            "log": log,
        },
        call_id=f"{ctx.request.run_id}:submit",
    )
    return {"status": status, "spent_usd": spent}


def build_shadow_graph():
    return (
        StateGraph(ShadowState, context_schema=ShadowContext)
        .add_node("plan", plan)
        .add_node("lane", lane)
        .add_node("gate", gate, retry_policy=GATEWAY_RETRY)
        .add_node("critic", critic)
        .add_node("requestion", requestion, retry_policy=GATEWAY_RETRY)
        .add_node("rank", rank)
        .add_node("submit", submit, retry_policy=GATEWAY_RETRY)
        .add_edge(START, "plan")
        .add_conditional_edges("plan", fan_out, ["lane", "gate"])
        .add_edge("lane", "gate")
        .add_edge("gate", "critic")
        .add_edge("critic", "requestion")
        .add_edge("requestion", "rank")
        .add_edge("rank", "submit")
        .add_edge("submit", END)
        .compile(checkpointer=False)
    )
