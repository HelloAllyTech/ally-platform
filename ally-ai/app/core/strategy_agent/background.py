"""Drift and target organisations on LangGraph (port chunk 17; spec §8, chunk 12).

Three run kinds the Strategy Agent runs in the background, each its own graph:

    drift:            START → research → check → report → END
    targets_sort:     START → sort ⟲ → focus → report → END
    targets_research: START → fit ⟲ → report → END

- **drift** (ally-be `StrategyPassesService.driftCheck`): the shared researcher
  over the read tools on what changed lately and on stale evidence; what it
  finds is stored with `add_evidence`, and the stale evidence it re-checked is
  superseded. Then the drift checker (the shared critic with the drift prompt
  and DRIFT_TOOL, no writer to avoid, as in-process) and its items become
  `drift` issues through `record_drift`. No verdict fails the run, as the
  in-process structured call's failure does.
- **targets_sort** (`StrategyTargetsService.sort`): one structured sorter call
  per batch of unsorted organisations; the tags are stored by the batch's ids,
  which ally-ai keeps and the model never sees (it answers by index). Two
  failed batches in a row fail the run. When anything was tagged, one call
  suggests a focus segment; a failed suggestion only means the owner picks
  unaided.
- **targets_research** (`StrategyTargetsService.research`): the shared web
  researcher scores fit for the next organisations in the owner's focus, its
  searches charged up front. An organisation with no answer is marked failed.

Organisation data reaches a model only as the text ally-be renders
(`background_context`): scrubbed, people columns never stored (rule 1).
Every phase text is rendered by ally-be's in-process code, so both engines
send the same bytes, and every write goes through the gateway to the
in-process cleaners. Call ids: `{run}:ev:drift:{n}`, `:stale`, `:drift`,
`:tags:{first org id}`, `:focus`, `:fit:{org id}`.

These kinds have their own request model and endpoint
(`/api/v1/strategy-agent/background-runs`) so `schemas.py`, which the Product
Hub imports, stays as it is.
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
from pydantic import BaseModel, Field

from app.core.agent_parts.critic import critique as run_critic
from app.core.agent_parts.researcher import (
    ResearchBrief,
    ResearchOutcome,
    SubmitSpec,
    ToolSpec,
    research,
)
from app.core.strategy_agent.deep_pass import store_evidence
from app.core.strategy_agent.gateway import GATEWAY_RETRY, StrategyGateway
from app.core.strategy_agent.guard import RunGuard
from app.core.strategy_agent.schemas import StrategyRunRequest, ToolDef

RESEARCHER = "researcher"
DRIFT = "drift"
SORTER = "sorter"
FOCUS = "focus"
WEB_RESEARCHER = "web_researcher"

RESEARCH_TIMEOUT_S = 1500.0
MODEL_NODE_TIMEOUT_S = 600.0
#: One organisation's web research: a few searches and up to four model calls.
FIT_TIMEOUT_S = 600.0


# --------------------------------------------------------------------- contract


class DriftInputs(BaseModel):
    #: The read tools drift research may use (and the token allows).
    research_tools: List[ToolDef] = Field(default_factory=list)
    research_allowed: bool = True
    researcher_max_steps: int = 8


class TargetInputs(BaseModel):
    #: Sorter batches one run tags; the rest wait for the next run.
    max_sort_batches: int = 30
    #: Organisations one research run tries, and each one's web searches.
    research_per_run: int = 25
    web_searches: int = 3
    web_search_usd: float = 0.01
    research_max_steps: int = 4


class BackgroundRunRequest(StrategyRunRequest):
    """A drift or target run. The same contract as `StrategyRunRequest`
    (token, cap, prices, roles), with its own kinds and inputs."""

    kind: Literal[  # type: ignore[assignment]
        "drift", "targets_sort", "targets_research"
    ]
    drift: Optional[DriftInputs] = None
    targets: Optional[TargetInputs] = None


@dataclass
class BackgroundContext:
    request: BackgroundRunRequest
    guard: RunGuard
    gateway: StrategyGateway

    @property
    def drift(self) -> DriftInputs:
        return self.request.drift or DriftInputs()

    @property
    def targets(self) -> TargetInputs:
        return self.request.targets or TargetInputs()


class BackgroundState(TypedDict, total=False):
    steps: Annotated[List[Dict[str, Any]], operator.add]
    refusals: Annotated[List[Dict[str, Any]], operator.add]
    #: targets_sort: batches done, failures in a row, organisations tagged.
    batches: int
    failures: int
    tagged: int
    #: targets_research: organisations tried this run (ids), and how many got a fit.
    tried: List[str]
    researched: int
    status: str
    error: Optional[str]


# ---------------------------------------------------------------------- helpers


def _step(name: str, status: str, started: float, **extra: Any) -> Dict[str, Any]:
    return {
        "name": name,
        "status": status,
        "ms": int((time.monotonic() - started) * 1000),
        "cost_usd": 0.0,
        "log": [],
        **extra,
    }


def _refusal(tool: str, answer: Any) -> Optional[Dict[str, Any]]:
    if isinstance(answer, dict) and "refused" in answer:
        return {"tool": tool, "reason": str(answer["refused"])[:300]}
    return None


def _failed(answer: Any) -> Optional[str]:
    if not isinstance(answer, dict):
        return "no answer"
    if "refused" in answer:
        return str(answer["refused"])
    if answer.get("ok") is False:
        return str(answer.get("error"))
    return None


async def _context(ctx: BackgroundContext, part: str, **extra: Any) -> Dict[str, Any]:
    out = await ctx.gateway.call("background_context", {"part": part, **extra})
    problem = _failed(out)
    if problem:
        raise RuntimeError(f"background_context {part}: {problem}")
    return out


def _stop(
    steps: List[Dict[str, Any]],
    status: str,
    error: Optional[str],
    refusals: Optional[List[Dict[str, Any]]] = None,
) -> Command:
    return Command(
        update={
            "steps": steps,
            "refusals": refusals or [],
            "status": status,
            "error": error,
        },
        goto="report",
    )


def _write_failed(step: Dict[str, Any], tool: str, answer: Any) -> Optional[Command]:
    problem = _failed(answer)
    if not problem:
        return None
    r = _refusal(tool, answer)
    return _stop([step], "failed", f"{tool}: {problem}", [r] if r else [])


def _research_step(name: str, started: float, out: ResearchOutcome, **log: Any):
    status = {"ok": "done", "budget": "budget", "unavailable": "skipped"}.get(
        out.status, out.status
    )
    return _step(
        name,
        status,
        started,
        cost_usd=round(out.cost_usd, 4),
        log=[
            {
                "status": out.status,
                "activity": out.activity[:30],
                "calls": out.calls,
                **log,
            }
        ],
        error=out.error,
    )


async def report(state: BackgroundState, runtime: Runtime[BackgroundContext]):
    return {"status": state.get("status") or "finished"}


# ------------------------------------------------------------------------ drift


async def drift_research_node(
    state: BackgroundState, runtime: Runtime[BackgroundContext]
) -> Command[Literal["check", "report"]]:
    ctx = runtime.context
    started = time.monotonic()
    role = ctx.request.roles.get(RESEARCHER)
    if not ctx.drift.research_allowed or role is None:
        note = "budget level stops research" if role else "no researcher role"
        return Command(
            update={
                "steps": [_step("research", "skipped", started, log=[{"note": note}])]
            },
            goto="check",
        )
    brief = await _context(ctx, "drift_research")
    out = await research(
        guard=ctx.guard,
        role_name=RESEARCHER,
        role=role,
        brief=ResearchBrief(
            [str(q) for q in brief.get("questions") or []],
            str(brief.get("context") or ""),
        ),
        tools=[
            ToolSpec(t.name, t.description, t.input_schema)
            for t in ctx.drift.research_tools
        ],
        call_tool=lambda name, args: ctx.gateway.call(name, args),
        submit=SubmitSpec(
            name=role.schema_name,
            description="Submit what you found. Call once, at the end.",
            input_schema=role.answer_schema,
        ),
        max_steps=int(brief.get("maxSteps") or ctx.drift.researcher_max_steps),
    )
    stored = await store_evidence(
        ctx, out.submission, f"{ctx.request.run_id}:ev:drift"  # type: ignore[arg-type]
    )
    refusals = list(stored["refusals"])
    superseded = 0
    stale = [str(i) for i in brief.get("staleIds") or []]
    # As in-process: re-checked stale evidence is superseded once research
    # found evidence.
    if stored["evidenceIds"] and stale:
        res = await ctx.gateway.call(
            "supersede_stale_evidence",
            {"evidenceIds": stale},
            call_id=f"{ctx.request.run_id}:stale",
        )
        if r := _refusal("supersede_stale_evidence", res):
            refusals.append(r)
        superseded = int(res.get("superseded") or 0) if isinstance(res, dict) else 0
    step = _research_step(
        "research",
        started,
        out,
        evidence=len(stored["evidenceIds"]),
        superseded=superseded,
    )
    if out.status == "budget":
        return _stop([step], "budget_spent", out.error, refusals)
    return Command(update={"steps": [step], "refusals": refusals}, goto="check")


async def drift_check_node(
    state: BackgroundState, runtime: Runtime[BackgroundContext]
) -> Command[Literal["report"]]:
    ctx = runtime.context
    started = time.monotonic()
    role = ctx.request.roles.get(DRIFT)
    if role is None:
        return _stop([], "failed", "No drift role in the request.")
    material = await _context(ctx, "drift_critic")
    verdict = await run_critic(
        guard=ctx.guard,
        role_name=DRIFT,
        role=role,
        material=str(material.get("user") or ""),
    )
    step = _step(
        "drift",
        "done" if verdict.ok else ("budget" if verdict.budget else "failed"),
        started,
        cost_usd=round(verdict.cost_usd, 4),
        model=verdict.model,
        log=[{"calls": verdict.calls}],
        error=verdict.reason,
    )
    if not verdict.ok:
        return _stop(
            [step],
            "budget_spent" if verdict.budget else "failed",
            verdict.reason or "The drift check gave no answer.",
        )
    items = [d for d in (verdict.value or {}).get("drift") or [] if isinstance(d, dict)]
    out = await ctx.gateway.call(
        "record_drift", {"drift": items}, call_id=f"{ctx.request.run_id}:drift"
    )
    if stop := _write_failed(step, "record_drift", out):
        return stop
    step["log"].append({"items": len(items), "issues": out.get("issues", 0)})
    return Command(update={"steps": [step]}, goto="report")


def build_drift_graph(
    checkpointer: Optional[BaseCheckpointSaver] = None,
) -> CompiledStateGraph:
    g = StateGraph(BackgroundState, context_schema=BackgroundContext)
    g.add_node(
        "research",
        drift_research_node,
        retry_policy=GATEWAY_RETRY,
        timeout=RESEARCH_TIMEOUT_S,
    )
    g.add_node(
        "check",
        drift_check_node,
        retry_policy=GATEWAY_RETRY,
        timeout=MODEL_NODE_TIMEOUT_S,
    )
    g.add_node("report", report)
    g.add_edge(START, "research")
    g.add_edge("report", END)
    return g.compile(checkpointer=checkpointer)


# ----------------------------------------------------------------- targets_sort


async def sort_node(
    state: BackgroundState, runtime: Runtime[BackgroundContext]
) -> Command[Literal["sort", "focus", "report"]]:
    ctx = runtime.context
    started = time.monotonic()
    batches = int(state.get("batches") or 0)
    tagged = int(state.get("tagged") or 0)
    failures = int(state.get("failures") or 0)
    role = ctx.request.roles.get(SORTER)
    if role is None:
        return _stop([], "failed", "No sorter role in the request.")
    if batches >= ctx.targets.max_sort_batches:
        return Command(goto="focus" if tagged else "report")
    batch = await _context(ctx, "sort_batch")
    org_ids = [str(i) for i in batch.get("orgIds") or []]
    if batch.get("done") or not org_ids:
        return Command(goto="focus" if tagged else "report")
    name = f"sort {batches + 1}"
    res = await ctx.guard.structured(SORTER, role, str(batch.get("user") or ""))
    if res.status == "ok" and not (
        isinstance((res.value or {}).get("orgs"), list) and res.value["orgs"]
    ):
        # In-process `validate`: an empty answer is a failed batch.
        res.status, res.error = "failed", "Return one entry for every organisation."
    step = _step(
        name,
        {"ok": "done", "budget": "budget"}.get(res.status, "failed"),
        started,
        cost_usd=round(res.cost_usd, 4),
        model=res.model,
        log=[{"orgs": len(org_ids), "calls": res.calls}],
        error=res.error,
    )
    if res.status == "budget":
        return _stop([step], "budget_spent", res.error)
    if res.status != "ok":
        failures += 1
        if failures >= 2:
            return _stop([step], "failed", res.error or "The sorter failed twice.")
        # The same organisations come back next time: they are still unsorted.
        return Command(
            update={"steps": [step], "batches": batches + 1, "failures": failures},
            goto="sort",
        )
    out = await ctx.gateway.call(
        "save_target_tags",
        {"orgIds": org_ids, "orgs": res.value["orgs"]},
        call_id=f"{ctx.request.run_id}:tags:{org_ids[0]}",
    )
    if stop := _write_failed(step, "save_target_tags", out):
        return stop
    saved = int(out.get("saved") or 0)
    step["log"].append({"tagged": saved})
    return Command(
        update={
            "steps": [step],
            "batches": batches + 1,
            "failures": 0,
            "tagged": tagged + saved,
        },
        goto="sort",
    )


async def focus_node(
    state: BackgroundState, runtime: Runtime[BackgroundContext]
) -> Command[Literal["report"]]:
    ctx = runtime.context
    started = time.monotonic()
    role = ctx.request.roles.get(FOCUS)
    if role is None:
        return Command(
            update={"steps": [_step("focus", "skipped", started)]}, goto="report"
        )
    text = await _context(ctx, "focus")
    res = await ctx.guard.structured(FOCUS, role, str(text.get("user") or ""))
    step = _step(
        "suggest focus",
        {"ok": "done", "budget": "budget"}.get(res.status, "failed"),
        started,
        cost_usd=round(res.cost_usd, 4),
        model=res.model,
        log=[{"calls": res.calls}],
        error=res.error,
    )
    if res.status == "budget":
        return _stop([step], "budget_spent", res.error)
    if res.status != "ok":
        # The tags are saved; a missing suggestion only means the owner picks unaided.
        return Command(update={"steps": [step]}, goto="report")
    out = await ctx.gateway.call(
        "save_target_focus",
        {"focus": res.value or {}},
        call_id=f"{ctx.request.run_id}:focus",
    )
    if r := _refusal("save_target_focus", out):
        return Command(update={"steps": [step], "refusals": [r]}, goto="report")
    step["log"].append({"saved": bool(isinstance(out, dict) and out.get("saved"))})
    return Command(update={"steps": [step]}, goto="report")


def build_targets_sort_graph(
    checkpointer: Optional[BaseCheckpointSaver] = None,
) -> CompiledStateGraph:
    g = StateGraph(BackgroundState, context_schema=BackgroundContext)
    g.add_node(
        "sort", sort_node, retry_policy=GATEWAY_RETRY, timeout=MODEL_NODE_TIMEOUT_S
    )
    g.add_node(
        "focus", focus_node, retry_policy=GATEWAY_RETRY, timeout=MODEL_NODE_TIMEOUT_S
    )
    g.add_node("report", report)
    g.add_edge(START, "sort")
    g.add_edge("report", END)
    return g.compile(checkpointer=checkpointer)


# ------------------------------------------------------------- targets_research


async def fit_node(
    state: BackgroundState, runtime: Runtime[BackgroundContext]
) -> Command[Literal["fit", "report"]]:
    ctx = runtime.context
    started = time.monotonic()
    tried = list(state.get("tried") or [])
    researched = int(state.get("researched") or 0)
    role = ctx.request.roles.get(WEB_RESEARCHER)
    if role is None:
        return Command(
            update={
                "steps": [
                    _step("research", "skipped", started, log=[{"note": "no web role"}])
                ]
            },
            goto="report",
        )
    if len(tried) >= ctx.targets.research_per_run:
        return Command(goto="report")
    nxt = await _context(ctx, "research_next", skip=tried)
    org_id = str(nxt.get("orgId") or "")
    if nxt.get("done") or not org_id:
        return Command(goto="report")
    name = f"research {len(tried) + 1}"
    out = await research(
        guard=ctx.guard,
        role_name=WEB_RESEARCHER,
        role=role,
        # ally-be's text already names the organisation and the strategy.
        brief=ResearchBrief([str(nxt.get("user") or "")]),
        tools=[],
        call_tool=None,
        submit=SubmitSpec(
            name=role.schema_name,
            description=(
                "Submit how well the organisation fits Ally, once, when you have "
                "checked enough."
            ),
            input_schema=role.answer_schema,
        ),
        max_steps=ctx.targets.research_max_steps,
        web_searches=ctx.targets.web_searches,
        web_search_usd=ctx.targets.web_search_usd,
    )
    step = _research_step(name, started, out)
    if out.status == "unavailable":
        # No web model here: nothing is written, the organisation waits.
        return _stop([step], "failed", out.error)
    if out.submission is None and out.status == "budget":
        return _stop([step], "budget_spent", out.error)
    saved = await ctx.gateway.call(
        "save_target_fit",
        {"orgId": org_id, "fit": out.submission},
        call_id=f"{ctx.request.run_id}:fit:{org_id}",
    )
    if stop := _write_failed(step, "save_target_fit", saved):
        return stop
    step["log"].append({"fit": saved.get("status")})
    return Command(
        update={
            "steps": [step],
            "tried": tried + [org_id],
            "researched": researched + (1 if out.submission is not None else 0),
        },
        goto="fit",
    )


def build_targets_research_graph(
    checkpointer: Optional[BaseCheckpointSaver] = None,
) -> CompiledStateGraph:
    g = StateGraph(BackgroundState, context_schema=BackgroundContext)
    g.add_node("fit", fit_node, retry_policy=GATEWAY_RETRY, timeout=FIT_TIMEOUT_S)
    g.add_node("report", report)
    g.add_edge(START, "fit")
    g.add_edge("report", END)
    return g.compile(checkpointer=checkpointer)


BUILDERS = {
    "drift": build_drift_graph,
    "targets_sort": build_targets_sort_graph,
    "targets_research": build_targets_research_graph,
}

#: LangGraph's step limit per run: a sort run is at most `max_sort_batches` + 2 steps,
#: a research run `research_per_run` + 1.
RECURSION_LIMIT = 80
