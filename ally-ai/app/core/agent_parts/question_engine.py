"""The shared question engine (port-langgraph.md §3): gaps in, a ranked bench out.

    START → draft ─(lookups)→ precheck × N (Send) → rank → END
                  └(none)───────────────────────────→ rank

- `draft`: the drafter role (one structured call through the run guard) turns
  the caller's gaps into candidates. Each candidate carries the selector's
  factor scores, a format, an optional `researchQuery` and an insight the
  person answering can learn from (Strategy chunk 19). The caller renders the
  gaps (for the Strategy Agent: open issues, unknown elements, weak hypotheses,
  re-checks, drift, comments, structure proposals; for the Hub: unmet
  criteria) and what recent cards already taught into the prompt.
- `precheck`: research before asking (rule 4). The top look-up-able candidates
  (a `researchQuery`, owner-only below a threshold, by impact) each go to the
  caller's `lookup` in parallel with `Send`. Answered → the draft is dropped
  (its evidence is the answer); partly → the draft is kept and built on the
  evidence; not answerable → kept.
- `rank`: the deterministic rank and diversity pass (`ranker.py`), limited to
  the bench size.

The engine writes nothing. The caller proposes the bench (the Strategy Agent
through `propose_questions`, whose code checks formats and insights again).
"""

from __future__ import annotations

import operator
import time
from dataclasses import dataclass, field
from typing import Annotated, Any, Awaitable, Callable, Dict, List, Optional, TypedDict

from langgraph.graph import END, START, StateGraph
from langgraph.graph.state import CompiledStateGraph
from langgraph.runtime import Runtime
from langgraph.types import Send

from app.core.agent_parts.ranker import RankContext, rank_candidates
from app.core.strategy_agent.guard import RunGuard
from app.core.strategy_agent.schemas import RoleSpec

#: `lookup(candidate)` → {"outcome": answered|partly|not_answerable, "evidenceIds": [...]}  # noqa: E501
Lookup = Callable[[Dict[str, Any]], Awaitable[Dict[str, Any]]]
#: `clean(raw)` → a usable draft, or None.
Clean = Callable[[Dict[str, Any]], Optional[Dict[str, Any]]]

MAX_CANDIDATES = 40


@dataclass
class QuestionEngineContext:
    guard: RunGuard
    drafter_role: RoleSpec
    lookup: Optional[Lookup] = None
    clean: Optional[Clean] = None
    rank: RankContext = field(default_factory=RankContext)
    #: Bench size: the most drafts that come out.
    limit: int = 22
    #: How many candidates research may try first (spec §7.2).
    precheck_top: int = 6
    #: A candidate this owner-only or more is never looked up.
    precheck_owner_only_below: float = 0.6
    drafter_role_name: str = "selector"
    #: Appended to the prompt for one more drafter call when the first answer left no
    #: usable candidate (none, or all dropped by `clean`). None: no second call.
    redraft: Optional[str] = None


class QuestionEngineState(TypedDict, total=False):
    #: The drafter's user message (the caller renders gaps and context into it).
    prompt: str
    candidates: List[Dict[str, Any]]
    retire: List[Dict[str, Any]]
    prechecks: Annotated[List[Dict[str, Any]], operator.add]
    bench: List[Dict[str, Any]]
    answered: List[Dict[str, Any]]
    steps: Annotated[List[Dict[str, Any]], operator.add]
    status: str
    error: Optional[str]
    budget: bool


def _step(name: str, status: str, started: float, **extra: Any) -> Dict[str, Any]:
    return {
        "name": name,
        "status": status,
        "ms": int((time.monotonic() - started) * 1000),
        "cost_usd": 0.0,
        "log": [],
        **extra,
    }


def _cleaned(value: Optional[Dict[str, Any]], clean: Optional[Clean]) -> Dict[str, Any]:
    raw = [c for c in ((value or {}).get("candidates") or []) if isinstance(c, dict)]
    kept: List[Dict[str, Any]] = []
    for c in raw[:MAX_CANDIDATES]:
        out = clean(c) if clean else c
        if out:
            kept.append(out)
    return {"raw": len(raw), "kept": kept}


async def draft(
    state: QuestionEngineState, runtime: Runtime[QuestionEngineContext]
) -> Dict[str, Any]:
    ctx = runtime.context
    started = time.monotonic()
    prompt = state.get("prompt") or ""
    res = await ctx.guard.structured(ctx.drafter_role_name, ctx.drafter_role, prompt)
    cost = res.cost_usd
    log: List[Dict[str, Any]] = [{"status": res.status, "calls": res.calls}]
    got = _cleaned(res.value, ctx.clean) if res.status == "ok" else None
    if got is not None:
        log[0].update(raw=got["raw"], candidates=len(got["kept"]))
    if got is not None and not got["kept"] and ctx.redraft:
        # Nothing usable came back (the drafter ignored the shape or the open
        # checks): one more call, told what a usable candidate needs.
        res = await ctx.guard.structured(
            ctx.drafter_role_name, ctx.drafter_role, f"{prompt}\n\n{ctx.redraft}"
        )
        cost += res.cost_usd
        log.append({"status": res.status, "calls": res.calls, "redraft": True})
        got = _cleaned(res.value, ctx.clean) if res.status == "ok" else None
        if got is not None:
            log[-1].update(raw=got["raw"], candidates=len(got["kept"]))
    step = _step(
        "questions",
        {"ok": "done", "budget": "budget"}.get(res.status, "failed"),
        started,
        cost_usd=round(cost, 4),
        model=res.model,
        log=log,
        error=res.error,
    )
    if res.status != "ok" or got is None:
        return {
            "steps": [step],
            "candidates": [],
            "status": "budget_spent" if res.status == "budget" else "failed",
            "budget": res.status == "budget",
            "error": res.error,
        }
    value = res.value or {}
    return {
        "steps": [step],
        "candidates": got["kept"],
        "retire": [r for r in (value.get("retire") or []) if isinstance(r, dict)],
    }


def lookups(state: QuestionEngineState, ctx: QuestionEngineContext) -> List[int]:
    """Indexes of the candidates research tries first: look-up-able, by impact."""
    if ctx.lookup is None:
        return []
    pool = [
        (i, c)
        for i, c in enumerate(state.get("candidates") or [])
        if c.get("researchQuery")
        and float(c.get("ownerOnly") or 0) < ctx.precheck_owner_only_below
    ]
    pool.sort(key=lambda ic: -float(ic[1].get("impact") or 0))
    return [i for i, _ in pool[: ctx.precheck_top]]


def fan_out(state: QuestionEngineState, runtime: Runtime[QuestionEngineContext]):
    if state.get("status") in ("failed", "budget_spent"):
        return END
    picked = lookups(state, runtime.context)
    if not picked:
        return "rank"
    cands = state.get("candidates") or []
    return [Send("precheck", {"index": i, "candidate": cands[i]}) for i in picked]


async def precheck(item: Dict[str, Any], runtime: Runtime[QuestionEngineContext]):
    ctx = runtime.context
    started = time.monotonic()
    try:
        assert ctx.lookup is not None
        found = await ctx.lookup(item["candidate"])
    except (
        Exception
    ) as e:  # noqa: BLE001 - a failed look-up leaves the question as it is
        found = {"outcome": "not_checked", "error": f"{type(e).__name__}: {e}"[:200]}
    return {
        "prechecks": [
            {
                "index": item["index"],
                "outcome": str(found.get("outcome") or "not_answerable"),
                "evidenceIds": list(found.get("evidenceIds") or []),
                "costUsd": float(found.get("costUsd") or 0),
                "budget": bool(found.get("budget")),
            }
        ],
        "steps": [
            _step(
                "precheck",
                "done",
                started,
                cost_usd=round(float(found.get("costUsd") or 0), 4),
                log=[{"index": item["index"], "outcome": found.get("outcome")}],
            )
        ],
    }


def settle(
    candidates: List[Dict[str, Any]], prechecks: List[Dict[str, Any]]
) -> Dict[str, List[Dict[str, Any]]]:
    """Apply research outcomes: answered drops, partly builds on the evidence."""
    by_index = {p["index"]: p for p in prechecks}
    kept: List[Dict[str, Any]] = []
    answered: List[Dict[str, Any]] = []
    for i, c in enumerate(candidates):
        p = by_index.get(i)
        if p is None or p["outcome"] == "not_checked":
            kept.append({**c, "researchCheck": {"checked": False}})
            continue
        ev = p["evidenceIds"]
        if p["outcome"] == "answered":
            answered.append(
                {
                    **c,
                    "researchCheck": {
                        "checked": True,
                        "outcome": "answered",
                        "evidenceIds": ev,
                    },
                }
            )
            continue
        outcome = "partly" if p["outcome"] == "partly" else "not_answerable"
        kept.append(
            {
                **c,
                "evidenceIds": list(
                    dict.fromkeys([*(c.get("evidenceIds") or []), *ev])
                ),
                "researchCheck": {
                    "checked": True,
                    "outcome": outcome,
                    "evidenceIds": ev,
                },
            }
        )
    return {"kept": kept, "answered": answered}


async def rank(state: QuestionEngineState, runtime: Runtime[QuestionEngineContext]):
    ctx = runtime.context
    started = time.monotonic()
    out = settle(state.get("candidates") or [], state.get("prechecks") or [])
    bench = rank_candidates(out["kept"], ctx.rank, ctx.limit)
    return {
        "bench": bench,
        "answered": out["answered"],
        "status": "finished",
        "steps": [
            _step(
                "rank",
                "done",
                started,
                log=[
                    {
                        "kept": len(out["kept"]),
                        "answeredByResearch": len(out["answered"]),
                        "prechecked": len(state.get("prechecks") or []),
                        "bench": len(bench),
                    }
                ],
            )
        ],
    }


def build_question_engine() -> CompiledStateGraph:
    g = StateGraph(QuestionEngineState, context_schema=QuestionEngineContext)
    g.add_node("draft", draft)
    g.add_node("precheck", precheck)
    g.add_node("rank", rank)
    g.add_edge(START, "draft")
    g.add_conditional_edges("draft", fan_out, ["precheck", "rank", END])
    g.add_edge("precheck", "rank")
    g.add_edge("rank", END)
    return g.compile()
