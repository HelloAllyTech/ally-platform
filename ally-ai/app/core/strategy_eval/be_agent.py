"""Today's in-process engine (ally-be `StrategyPassesService`) as the harness drives
it, for a baseline the graph can be compared with (chunk 16b).

The TypeScript engine reads and writes Postgres through a dozen services, so the
harness can't run it against the fake gateway. This adapter mirrors its control
flow instead, on the same footing the graph is measured on:

- The phase texts are the same for both engines: ally-be renders them
  (`researchBrief`, `writerText`, `criticInput`, `questionsContext`), and the fake
  gateway mirrors that rendering for both (`strategy_context`).
- Research, writing and the critic run the same way in both engines (one internal
  research loop over the read tools with a closing submit, one structured writer
  call through `apply_revision`, one critic call on another provider, publish only
  with a verdict), so the graph's own nodes are reused.
- **The question step is ally-be's** (`generateQuestions`): one selector call;
  drafts cleaned; the top 6 look-up-able drafts (a `researchQuery`, owner-only
  below 0.6, by impact) go to **one** research call together (6 steps); a draft is
  dropped when an answered research question contains the first 40 characters of
  its `researchQuery`; kept drafts carry no research check or evidence; up to 5
  live cards retired; the deterministic rank; the bench replaced in rank order.

Models, prices and the fast pass are the graph agent's, so the comparison isolates
the deep pass and discovery. What isn't mirrored: the TypeScript tool loop itself
(the shared researcher stands in for it, with the same prompt, tools, step cap and
forced closing submit) and ally-be's `cleanQuestionDraft` (the fake gateway's
`propose_questions` applies the contract's checks instead, after the rank).
"""

from __future__ import annotations

import time
from typing import Any, Dict, List, Optional

from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.graph.state import CompiledStateGraph
from langgraph.runtime import Runtime

from app.core.agent_parts.question_engine import MAX_CANDIDATES
from app.core.agent_parts.ranker import RankContext, rank_candidates
from app.core.agent_parts.researcher import ResearchBrief, ToolSpec, research
from app.core.strategy_agent import deep_pass as dp
from app.core.strategy_eval.graph_agent import GraphAgent

#: ally-be STRATEGY_FEED.RESEARCH_PRECHECK_TOP and the precheck's maxIterations.
PRECHECK_TOP = 6
PRECHECK_STEPS = 6
OWNER_ONLY_LOOKUP_BELOW = 0.6


def _be_clean(raw: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """ally-be `cleanQuestionDraft`'s text check; researchQuery only as the selector set it."""  # noqa: E501
    text = str(raw.get("text") or raw.get("question") or "").strip()
    if len(text) < 8:
        return None
    return {**raw, "text": text}


async def be_questions_node(
    state: dp.DeepState, runtime: Runtime[dp.DeepContext]
) -> Dict[str, Any]:
    """ally-be `generateQuestions`, step for step."""
    ctx = runtime.context
    started = time.monotonic()
    role = ctx.request.roles.get(dp.SELECTOR)
    if role is None:
        return {"status": "failed", "error": "No selector role in the request."}
    text = await dp._context(ctx, "questions", reopen=state.get("reopen") or [])
    res = await ctx.guard.structured(dp.SELECTOR, role, str(text.get("user") or ""))
    steps: List[Dict[str, Any]] = [
        dp._step(
            "questions",
            {"ok": "done", "budget": "budget"}.get(res.status, "failed"),
            started,
            cost_usd=round(res.cost_usd, 4),
            model=res.model,
            log=[{"status": res.status, "calls": res.calls}],
            error=res.error,
        )
    ]
    if res.status != "ok":
        return {
            "steps": steps,
            "status": "budget_spent" if res.status == "budget" else "failed",
            "error": res.error,
        }
    value = res.value or {}
    drafts = [
        d
        for d in (
            _be_clean(c)
            for c in (value.get("candidates") or [])[:MAX_CANDIDATES]
            if isinstance(c, dict)
        )
        if d
    ]

    # Never ask what can be looked up: one research call for the top lookups.
    refusals: List[Dict[str, Any]] = []
    log: Dict[str, Any] = {"candidates": len(drafts), "lookups": 0, "settled": 0}
    if ctx.inputs.research_allowed and dp.RESEARCHER in ctx.request.roles:
        lookups = sorted(
            (
                d
                for d in drafts
                if d.get("researchQuery")
                and float(d.get("ownerOnly") or 0) < OWNER_ONLY_LOOKUP_BELOW
            ),
            key=lambda d: -float(d.get("impact") or 0),
        )[:PRECHECK_TOP]
        log["lookups"] = len(lookups)
        if lookups:
            p_started = time.monotonic()
            out = await research(
                guard=ctx.guard,
                role_name=dp.RESEARCHER,
                role=ctx.request.roles[dp.RESEARCHER],
                brief=ResearchBrief([str(d["researchQuery"]) for d in lookups]),
                tools=[
                    ToolSpec(t.name, t.description, t.input_schema)
                    for t in ctx.inputs.research_tools
                ],
                call_tool=lambda name, args: ctx.gateway.call(name, args),
                submit=dp._submit_spec(ctx, dp.RESEARCHER),
                max_steps=PRECHECK_STEPS,
            )
            stored = await dp.store_evidence(
                ctx, out.submission, f"{ctx.request.run_id}:ev:pre"
            )
            refusals += stored["refusals"]
            answered = [
                str(a.get("question") or "").lower()
                for a in (out.submission or {}).get("answers") or []
                if isinstance(a, dict) and a.get("question") and a.get("answer")
            ]
            settled = {
                d["text"]
                for d in lookups
                if any(str(d["researchQuery"]).lower()[:40] in q for q in answered)
            }
            drafts = [d for d in drafts if d["text"] not in settled]
            log["settled"] = len(settled)
            steps.append(
                dp._step(
                    "precheck",
                    "done",
                    p_started,
                    cost_usd=round(out.cost_usd, 4),
                    log=[{"status": out.status, "answered": len(answered)}],
                )
            )
            if out.status == "budget":
                return {
                    "steps": steps,
                    "refusals": refusals,
                    "status": "budget_spent",
                    "error": out.error,
                }

    live = set(str(i) for i in text.get("liveIds") or [])
    retire = [
        {
            "questionId": str(r.get("questionId")),
            "reason": str(r.get("reason") or "Replaced by a better question."),
        }
        for r in (value.get("retire") or [])[: dp.MAX_RETIRE]
        if isinstance(r, dict) and str(r.get("questionId")) in live
    ]
    if retire:
        out = await ctx.gateway.call(
            "supersede_questions",
            {"items": retire},
            call_id=f"{ctx.request.run_id}:retire",
        )
        if r := dp._refusal("supersede_questions", out):
            refusals.append(r)
    ranked = rank_candidates(
        drafts,
        RankContext(
            skipped_topics={
                k: float(v) for k, v in (text.get("skippedTopics") or {}).items()
            },
            lesson_weights={
                k: float(v) for k, v in (text.get("lessonWeights") or {}).items()
            },
            existing_texts=[str(t) for t in text.get("knownTexts") or []],
        ),
        int(text.get("limit") or 22),
    )
    bench = [dp._as_proposal(e) for e in ranked]
    if bench:
        out = await ctx.gateway.call(
            "propose_questions",
            {"questions": bench, "replaceBench": True, "keepOrder": True},
            call_id=f"{ctx.request.run_id}:bench",
        )
        if r := dp._refusal("propose_questions", out):
            refusals.append(r)
        log["accepted"] = len(out.get("accepted") or []) if isinstance(out, dict) else 0
    steps.append(dp._step("bench", "done", started, log=[log]))
    return {"steps": steps, "refusals": refusals, "bench": log}


def build_be_deep_graph(
    checkpointer: Optional[BaseCheckpointSaver] = None,
) -> CompiledStateGraph:
    """The graph's research, write and critique nodes, then ally-be's question step."""
    g = StateGraph(dp.DeepState, context_schema=dp.DeepContext)
    g.add_node("research", dp.research_node)
    g.add_node("write", dp.write_node)
    g.add_node("critique", dp.critique_node)
    g.add_node("questions", be_questions_node)
    g.add_node("report", dp.report)
    g.add_edge(START, "research")
    g.add_edge("questions", "report")
    g.add_edge("report", END)
    return g.compile(checkpointer=checkpointer)


class BeAgent(GraphAgent):
    """Discovery and the deep pass as ally-be's in-process engine runs them."""

    name = "be"
    version = "mirror-16b.1"

    def __init__(self, fixture: Dict[str, Any], **kwargs: Any) -> None:
        super().__init__(fixture, **kwargs)
        self.deep_graph = build_be_deep_graph(InMemorySaver())
