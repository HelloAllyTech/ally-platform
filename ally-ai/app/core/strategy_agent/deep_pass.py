"""The deep pass and discovery (spec §7; ally-be `StrategyPassesService.deepPass`),
built from the shared parts (`app/core/agent_parts`).

    START → research → write → critique → questions → report → END

- `research`: the shared researcher over the read tools, then the web variant
  when ally-be says web evidence is due (discovery always). What they submit is
  stored through `add_evidence`. Skipped when the budget level stops research.
- `write`: the writer role revises the model; `apply_revision` applies it with
  the agent's authority (rule 3 refuses decided elements and returns them as
  reopen proposals) and marks the comments it read processed.
- `critique`: the shared critic on a provider other than the writer's (rule 10).
  A verdict is recorded (`record_review`) and a version is published with its
  score; no verdict publishes nothing, and the model keeps the writer's changes
  for the next pass whose critic runs.
- `questions`: the shared question engine (research pre-check with `Send`,
  deterministic rank), then `propose_questions` replaces the bench in the given
  order. The feed refill stays in ally-be (rule 7).

Discovery is the same graph: ally-be renders the discovery brief (every source,
every element a hypothesis) when `strategy_context` is asked for the research
and writer texts of a discovery run.

Each phase asks ally-be for its text (`strategy_context`) when it starts, so it
reads the model as the earlier phases left it, rendered by the same code as the
in-process engine. Write call ids are `{run}:ev:{phase}:{n}`, `:revision`,
`:review`, `:publish`, `:retire` and `:bench`.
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

from app.core.agent_parts.critic import critique as run_critic
from app.core.agent_parts.question_engine import (
    QuestionEngineContext,
    build_question_engine,
)
from app.core.agent_parts.ranker import RankContext
from app.core.agent_parts.researcher import (
    ResearchBrief,
    ResearchOutcome,
    SubmitSpec,
    ToolSpec,
    research,
)
from app.core.llm.dispatch import infer_provider_from_model
from app.core.strategy_agent.gateway import GATEWAY_RETRY, StrategyGateway
from app.core.strategy_agent.guard import RunGuard
from app.core.strategy_agent.schemas import DeepPassInputs, StrategyRunRequest

RESEARCHER = "researcher"
WEB_RESEARCHER = "web_researcher"
WRITER = "writer"
CRITIC = "critic"
SELECTOR = "selector"
#: The evidence submission (ally-be EVIDENCE_TOOL).
EVIDENCE_SUBMIT = "submit_evidence"
MAX_RETIRE = 5
MAX_EVIDENCE_PER_SUBMISSION = 30

#: Node time limits, seconds. Research loops run several model calls.
RESEARCH_TIMEOUT_S = 1500.0
MODEL_NODE_TIMEOUT_S = 600.0
QUESTIONS_TIMEOUT_S = 1500.0


class DeepState(TypedDict, total=False):
    steps: Annotated[List[Dict[str, Any]], operator.add]
    refusals: Annotated[List[Dict[str, Any]], operator.add]
    writer_provider: Optional[str]
    reopen: List[Dict[str, Any]]
    change_notes: List[Dict[str, Any]]
    published: Optional[Dict[str, Any]]
    bench: Dict[str, Any]
    #: What the research step answered, for the selector (chunk 16b fix b).
    researched: List[Dict[str, Any]]
    #: The critic's issues this pass, for the question engine (chunk 16b fix c).
    critic_issues: List[Dict[str, Any]]
    status: str
    error: Optional[str]


@dataclass
class DeepContext:
    request: StrategyRunRequest
    guard: RunGuard
    gateway: StrategyGateway

    @property
    def inputs(self) -> DeepPassInputs:
        return self.request.deep or DeepPassInputs()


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
    if isinstance(answer, dict) and "refused" in answer:
        return {"tool": tool, "reason": str(answer["refused"])[:300]}
    return None


def _failed(answer: Dict[str, Any]) -> Optional[str]:
    if not isinstance(answer, dict):
        return "no answer"
    if "refused" in answer:
        return str(answer["refused"])
    if answer.get("ok") is False:
        return str(answer.get("error"))
    return None


async def _context(ctx: DeepContext, part: str, **extra: Any) -> Dict[str, Any]:
    out = await ctx.gateway.call(
        "strategy_context",
        {"part": part, "discovery": ctx.request.kind == "discovery", **extra},
    )
    problem = _failed(out)
    if problem:
        raise RuntimeError(f"strategy_context {part}: {problem}")
    return out


def _submit_spec(ctx: DeepContext, role_name: str) -> SubmitSpec:
    role = ctx.request.roles[role_name]
    return SubmitSpec(
        name=role.schema_name,
        description="Submit what you found. Call once, at the end.",
        input_schema=role.answer_schema,
    )


async def store_evidence(
    ctx: DeepContext, submission: Optional[Dict[str, Any]], call_prefix: str
) -> Dict[str, Any]:
    """`add_evidence` for each item; answers keep the ids of the evidence they cite."""
    items = [e for e in (submission or {}).get("evidence") or [] if isinstance(e, dict)]
    ids: Dict[int, str] = {}
    refusals: List[Dict[str, Any]] = []
    for i, e in enumerate(items[:MAX_EVIDENCE_PER_SUBMISSION]):
        out = await ctx.gateway.call(
            "add_evidence",
            {
                "claim": str(e.get("claim") or ""),
                "sourceType": str(e.get("sourceType") or "manual"),
                "sourceRef": str(e.get("sourceRef") or ""),
                "quote": str(e.get("excerpt") or e.get("quote") or ""),
                "confidence": e.get("confidence", 0.5),
            },
            call_id=f"{call_prefix}:{i}",
        )
        if r := _refusal("add_evidence", out):
            refusals.append(r)
        if isinstance(out, dict) and out.get("evidenceId"):
            ids[i] = str(out["evidenceId"])
    answers = []
    for a in (submission or {}).get("answers") or []:
        if not isinstance(a, dict) or not a.get("answer"):
            continue
        cited = [
            ids[int(x)]
            for x in a.get("evidenceIndexes") or []
            if str(x).isdigit() and int(x) in ids
        ]
        answers.append(
            {
                "question": str(a.get("question") or ""),
                "answer": str(a.get("answer") or ""),
                "evidenceIds": cited,
            }
        )
    return {"evidenceIds": list(ids.values()), "answers": answers, "refusals": refusals}


def _research_step(
    name: str, started: float, out: ResearchOutcome, stored: Dict[str, Any]
):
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
                "evidence": len(stored.get("evidenceIds") or []),
                "activity": out.activity[:30],
                "calls": out.calls,
            }
        ],
        error=out.error,
    )


async def research_node(
    state: DeepState, runtime: Runtime[DeepContext]
) -> Command[Literal["write", "report"]]:
    ctx = runtime.context
    started = time.monotonic()
    if not ctx.inputs.research_allowed:
        return Command(
            update={
                "steps": [
                    _step(
                        "research",
                        "skipped",
                        started,
                        log=[{"note": "budget level stops research"}],
                    )
                ]
            },
            goto="write",
        )
    brief = await _context(ctx, "research")
    steps: List[Dict[str, Any]] = []
    refusals: List[Dict[str, Any]] = []
    researched: List[Dict[str, Any]] = []
    tools = [
        ToolSpec(t.name, t.description, t.input_schema)
        for t in ctx.inputs.research_tools
    ]
    questions = [str(q) for q in brief.get("questions") or []]
    if questions and RESEARCHER in ctx.request.roles:
        out = await research(
            guard=ctx.guard,
            role_name=RESEARCHER,
            role=ctx.request.roles[RESEARCHER],
            brief=ResearchBrief(questions, str(brief.get("context") or "")),
            tools=tools,
            call_tool=lambda name, args: ctx.gateway.call(name, args),
            submit=_submit_spec(ctx, RESEARCHER),
            max_steps=int(brief.get("maxSteps") or ctx.inputs.researcher_max_steps),
        )
        stored = await store_evidence(
            ctx, out.submission, f"{ctx.request.run_id}:ev:internal"
        )
        refusals += stored["refusals"]
        researched += stored["answers"]
        steps.append(_research_step("research", started, out, stored))
        if out.status == "budget":
            return Command(
                update={
                    "steps": steps,
                    "refusals": refusals,
                    "status": "budget_spent",
                    "error": out.error,
                },
                goto="report",
            )
    web_questions = [str(q) for q in brief.get("webQuestions") or []]
    if web_questions and WEB_RESEARCHER in ctx.request.roles:
        w_started = time.monotonic()
        out = await research(
            guard=ctx.guard,
            role_name=WEB_RESEARCHER,
            role=ctx.request.roles[WEB_RESEARCHER],
            brief=ResearchBrief(web_questions),
            tools=[],
            call_tool=None,
            submit=_submit_spec(ctx, WEB_RESEARCHER),
            max_steps=4,
            web_searches=ctx.inputs.web_searches,
            web_search_usd=ctx.inputs.web_search_usd,
        )
        stored = await store_evidence(
            ctx, out.submission, f"{ctx.request.run_id}:ev:web"
        )
        refusals += stored["refusals"]
        researched += stored["answers"]
        steps.append(_research_step("web_research", w_started, out, stored))
    return Command(
        update={"steps": steps, "refusals": refusals, "researched": researched},
        goto="write",
    )


async def write_node(
    state: DeepState, runtime: Runtime[DeepContext]
) -> Command[Literal["critique", "report"]]:
    ctx = runtime.context
    started = time.monotonic()
    role = ctx.request.roles.get(WRITER)
    if role is None:
        return Command(
            update={"status": "failed", "error": "No writer role in the request."},
            goto="report",
        )
    text = await _context(ctx, "writer")
    res = await ctx.guard.structured(WRITER, role, str(text.get("user") or ""))
    step = _step(
        "write",
        {"ok": "done", "budget": "budget"}.get(res.status, "failed"),
        started,
        cost_usd=round(res.cost_usd, 4),
        model=res.model,
        log=[{"status": res.status, "calls": res.calls}],
        error=res.error,
    )
    if res.status != "ok":
        return Command(
            update={
                "steps": [step],
                "status": "budget_spent" if res.status == "budget" else "failed",
                "error": res.error,
            },
            goto="report",
        )
    value = res.value or {}
    out = await ctx.gateway.call(
        "apply_revision",
        {
            "changes": value.get("changes") or [],
            "newSections": value.get("newSections") or [],
            "reopen": value.get("reopen") or [],
            "changeSummary": value.get("changeSummary") or [],
            "commentIds": text.get("commentIds") or [],
        },
        call_id=f"{ctx.request.run_id}:revision",
    )
    problem = _failed(out)
    if problem:
        r = _refusal("apply_revision", out)
        return Command(
            update={
                "steps": [step],
                "refusals": [r] if r else [],
                "status": "failed",
                "error": f"apply_revision: {problem}",
            },
            goto="report",
        )
    step["log"].append(
        {"applied": out.get("applied", 0), "blocked": out.get("blocked", 0)}
    )
    return Command(
        update={
            "steps": [step],
            "writer_provider": infer_provider_from_model(res.model or role.model),
            "reopen": out.get("reopen") or [],
            "change_notes": out.get("changeNotes") or [],
        },
        goto="critique",
    )


async def critique_node(
    state: DeepState, runtime: Runtime[DeepContext]
) -> Command[Literal["questions", "report"]]:
    ctx = runtime.context
    started = time.monotonic()
    role = ctx.request.roles.get(CRITIC)
    material = await _context(ctx, "critic")
    if role is None:
        verdict = None
        reason = "No critic role in the request."
    else:
        verdict = await run_critic(
            guard=ctx.guard,
            role_name=CRITIC,
            role=role,
            material=str(material.get("user") or ""),
            rubric=str(material.get("rubric") or ""),
            avoid_provider=state.get("writer_provider"),
        )
        reason = verdict.reason
    if verdict is None or not verdict.ok:
        step = _step(
            "critique",
            "budget" if verdict is not None and verdict.budget else "no_verdict",
            started,
            cost_usd=round(verdict.cost_usd, 4) if verdict else 0.0,
            log=[
                {
                    "note": "No critic verdict: no new version this pass (rule 10).",
                    "reason": reason,
                }
            ],
        )
        if verdict is not None and verdict.budget:
            return Command(
                update={"steps": [step], "status": "budget_spent", "error": reason},
                goto="report",
            )
        return Command(update={"steps": [step]}, goto="questions")
    value = verdict.value or {}
    score = max(0.0, min(100.0, float(value.get("score") or 0)))
    step = _step(
        "critique",
        "done",
        started,
        cost_usd=round(verdict.cost_usd, 4),
        model=verdict.model,
        log=[
            {
                "score": round(score),
                "issues": len(value.get("issues") or []),
                "calls": verdict.calls,
            }
        ],
    )
    out = await ctx.gateway.call(
        "record_review",
        {
            "score": score,
            "rubric": value.get("rubric") or {},
            "issues": value.get("issues") or [],
        },
        call_id=f"{ctx.request.run_id}:review",
    )
    problem = _failed(out)
    if problem:
        r = _refusal("record_review", out)
        return Command(
            update={
                "steps": [step],
                "refusals": [r] if r else [],
                "status": "failed",
                "error": f"record_review: {problem}",
            },
            goto="report",
        )
    pub = await ctx.gateway.call(
        "publish_version",
        {
            "summary": (
                "Deep pass: revised and reviewed."
                if ctx.request.kind == "deep"
                else "First draft from discovery."
            ),
            "criticScore": round(score) / 100,
            "changes": state.get("change_notes") or [],
        },
        call_id=f"{ctx.request.run_id}:publish",
    )
    problem = _failed(pub)
    if problem:
        r = _refusal("publish_version", pub)
        return Command(
            update={
                "steps": [step],
                "refusals": [r] if r else [],
                "status": "failed",
                "error": f"publish_version: {problem}",
            },
            goto="report",
        )
    step["log"].append({"version": pub.get("version")})
    return Command(
        update={
            "steps": [step],
            "published": {"version": pub.get("version"), "score": score},
            "critic_issues": [
                i for i in value.get("issues") or [] if isinstance(i, dict)
            ],
        },
        goto="questions",
    )


#: A candidate scored below this owner-only is look-up-able (the question
#: engine's `precheck_owner_only_below`).
LOOKUP_OWNER_ONLY_BELOW = 0.6

#: The pre-check's owner-only gate on this engine: off (see questions_node).
PRECHECK_ANY_OWNER_ONLY = 1.01

#: Added to the selector's input on this engine only (chunk 16b fix a): the
#: in-process engine's selector almost never set `researchQuery`, so the
#: research pre-check never ran.
RESEARCH_QUERY_NOTE = (
    "For every candidate whose answer could partly be found in Ally's own "
    "sources (numbers, what exists, what users say, what is planned), set "
    "researchQuery to the one thing to look up, and score ownerOnly honestly: "
    "below 0.6 when research could settle most of it."
)


#: The most research answers the selector is shown.
MAX_RESEARCHED_IN_PROMPT = 20


def researched_block(answers: List[Dict[str, Any]]) -> str:
    """What this pass's research answered, with the evidence ids behind each
    answer (chunk 16b fix b). The selector sees the evidence ledger already, but
    not which brief questions research settled: without this it asks them again
    and cites no evidence. Empty when research answered nothing."""
    lines = []
    for a in answers[:MAX_RESEARCHED_IN_PROMPT]:
        q, ans = (
            str(a.get("question") or "").strip(),
            str(a.get("answer") or "").strip(),
        )
        if not q or not ans:
            continue
        ids = ", ".join(str(i) for i in a.get("evidenceIds") or [])
        lines.append(
            f"- Q: {q[:300]}\n  A: {ans[:500]}" + (f" [evidence: {ids}]" if ids else "")
        )
    if not lines:
        return ""
    return (
        "<researched>\n" + "\n".join(lines) + "\n</researched>\n"
        "Research already answered the questions in <researched> this pass: never ask the owner them. "  # noqa: E501
        "Build on them instead: ask the choice they leave open, ground options in their evidence ids, "  # noqa: E501
        "and cite those ids in evidenceIds and in ally, users or market insights."
    )


#: The most critic issues turned into gaps, most severe first.
MAX_GAPS = 8
_SEVERITY = {"high": 0, "medium": 1, "low": 2}


def gaps_block(issues: List[Dict[str, Any]]) -> str:
    """The critic's high and medium issues from this pass as gaps the selector
    must cover (chunk 16b fix c). They are in <issues> already, among older
    ones; here each becomes a gap the next questions answer."""
    picked = sorted(
        (
            i
            for i in issues
            if str(i.get("summary") or "").strip()
            and str(i.get("severity") or "medium") in ("high", "medium")
        ),
        key=lambda i: _SEVERITY.get(str(i.get("severity") or "medium"), 1),
    )[:MAX_GAPS]
    if not picked:
        return ""
    lines = [
        f"- ({i.get('severity') or 'medium'}, {i.get('criterion') or 'gap'}) "
        f"{str(i['summary']).strip()[:400]}"
        for i in picked
    ]
    return (
        "<gaps>\n" + "\n".join(lines) + "\n</gaps>\n"
        "The critic just found the gaps in <gaps>. Still draft the full number of "
        "candidates asked for; among them, cover each gap with at least one, origin "
        "issue: the owner's choice that would close it, with options that name real "
        "alternatives. A gap research could settle gets a researchQuery, not a question."  # noqa: E501
    )


def _clean_candidate(raw: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """A usable draft, or None. A draft the selector scores look-up-able but
    gives no `researchQuery` is looked up by its own text, so the pre-check
    runs on it (rule 4)."""
    text = str(raw.get("text") or raw.get("question") or "").strip()
    if len(text) < 8:
        return None
    out = {**raw, "text": text}
    query = str(raw.get("researchQuery") or "").strip()
    try:
        owner_only = float(raw.get("ownerOnly"))
    except (TypeError, ValueError):
        owner_only = 1.0
    if not query and owner_only < LOOKUP_OWNER_ONLY_BELOW:
        query = text
    if query:
        out["researchQuery"] = query
    else:
        out.pop("researchQuery", None)
    return out


INSIGHT_KINDS = {
    "ai",
    "technology",
    "product",
    "ux",
    "strategy",
    "principle",
    "ally",
    "users",
    "market",
}


def _clean_insight(raw: Any) -> Optional[Dict[str, Any]]:
    """An insight in the contract's shape, or None (dropped, never the question)."""
    if not isinstance(raw, dict) or raw.get("kind") not in INSIGHT_KINDS:
        return None
    takeaway = str(raw.get("takeaway") or "").strip()
    if not takeaway:
        return None
    out: Dict[str, Any] = {"kind": raw["kind"], "takeaway": takeaway}
    for key in ("detail", "concept"):
        if isinstance(raw.get(key), str) and raw[key].strip():
            out[key] = raw[key].strip()
    ids = [i for i in raw.get("evidenceIds") or [] if isinstance(i, str)]
    if ids:
        out["evidenceIds"] = ids
    return out


def _clean_options(raw: Any) -> List[Dict[str, Any]]:
    out: List[Dict[str, Any]] = []
    for o in raw if isinstance(raw, list) else []:
        if isinstance(o, str) and o.strip():
            out.append({"label": o.strip()})
        elif isinstance(o, dict) and str(o.get("label") or "").strip():
            out.append(o)
    return out


def _as_proposal(entry: Dict[str, Any]) -> Dict[str, Any]:
    """A ranked draft as `propose_questions` takes it (the contract's shape)."""
    d = entry["draft"]
    origin = d.get("origin") or {}
    out: Dict[str, Any] = {
        "question": d["text"],
        "why": d.get("why") or "",
        "topic": d.get("topic") or "",
        "affects": d.get("affects") or [],
        "format": d.get("format") or "pick_one",
        "options": _clean_options(d.get("options")),
        "source": origin.get("kind") or "unknown_element",
        "evidenceIds": d.get("evidenceIds") or [],
        "researchCheck": d.get("researchCheck") or {"checked": False},
        "impact": d.get("impact"),
        "ownerOnly": d.get("ownerOnly"),
        "readiness": d.get("readiness"),
        "effort": d.get("effort"),
        "breakdown": entry.get("breakdown"),
    }
    if origin.get("refId"):
        out["originRef"] = origin["refId"]
    for key in ("formatConfig", "researchQuery"):
        if d.get(key):
            out[key] = d[key]
    insight = _clean_insight(d.get("insight"))
    if insight:
        out["insight"] = insight
    return out


async def questions_node(
    state: DeepState, runtime: Runtime[DeepContext]
) -> Dict[str, Any]:
    ctx = runtime.context
    started = time.monotonic()
    role = ctx.request.roles.get(SELECTOR)
    if role is None:
        return {"status": "failed", "error": "No selector role in the request."}
    text = await _context(ctx, "questions", reopen=state.get("reopen") or [])
    tools = [
        ToolSpec(t.name, t.description, t.input_schema)
        for t in ctx.inputs.research_tools
    ]
    counter = {"n": 0}

    async def lookup(candidate: Dict[str, Any]) -> Dict[str, Any]:
        counter["n"] += 1
        n = counter["n"]
        out = await research(
            guard=ctx.guard,
            role_name=RESEARCHER,
            role=ctx.request.roles[RESEARCHER],
            brief=ResearchBrief([str(candidate.get("researchQuery"))]),
            tools=tools,
            call_tool=lambda name, args: ctx.gateway.call(name, args),
            submit=_submit_spec(ctx, RESEARCHER),
            max_steps=ctx.inputs.precheck_max_steps,
        )
        stored = await store_evidence(
            ctx, out.submission, f"{ctx.request.run_id}:ev:pre:{n}"
        )
        answered = any(a["evidenceIds"] for a in stored["answers"])
        outcome = (
            "answered"
            if answered
            else "partly" if stored["evidenceIds"] else "not_answerable"
        )
        if (
            out.status in ("failed", "budget", "unavailable")
            and not stored["evidenceIds"]
        ):
            outcome = "not_checked"
        return {
            "outcome": outcome,
            "evidenceIds": stored["evidenceIds"],
            "costUsd": out.cost_usd,
            "budget": out.status == "budget",
        }

    can_research = ctx.inputs.research_allowed and RESEARCHER in ctx.request.roles
    engine = build_question_engine()
    result = await engine.ainvoke(
        {
            "prompt": "\n\n".join(
                p
                for p in (
                    str(text.get("user") or ""),
                    researched_block(state.get("researched") or []),
                    gaps_block(state.get("critic_issues") or []),
                    RESEARCH_QUERY_NOTE,
                )
                if p
            ),
            "steps": [],
            "prechecks": [],
        },
        context=QuestionEngineContext(
            guard=ctx.guard,
            drafter_role=role,
            drafter_role_name=SELECTOR,
            lookup=lookup if can_research else None,
            clean=_clean_candidate,
            rank=RankContext(
                skipped_topics={
                    k: float(v) for k, v in (text.get("skippedTopics") or {}).items()
                },
                lesson_weights={
                    k: float(v) for k, v in (text.get("lessonWeights") or {}).items()
                },
                existing_texts=[str(t) for t in text.get("knownTexts") or []],
            ),
            limit=int(text.get("limit") or 22),
            precheck_top=ctx.inputs.precheck_top,
            # Any draft with a researchQuery is looked up, however owner-only the
            # selector scored it (chunk 16b fix a): partly answered becomes a
            # question built on the evidence. The selector scored every draft
            # 0.8 or more, so the in-process gate (below 0.6) never let one through.
            precheck_owner_only_below=PRECHECK_ANY_OWNER_ONLY,
        ),
    )
    steps = list(result.get("steps") or [])
    if result.get("status") in ("failed", "budget_spent"):
        return {
            "steps": steps,
            "status": result["status"],
            "error": result.get("error"),
        }
    refusals: List[Dict[str, Any]] = []
    live = set(str(i) for i in text.get("liveIds") or [])
    retire = [
        {
            "questionId": str(r.get("questionId")),
            "reason": str(r.get("reason") or "Replaced by a better question."),
        }
        for r in result.get("retire") or []
        if str(r.get("questionId")) in live
    ][:MAX_RETIRE]
    log: Dict[str, Any] = {"answeredByResearch": len(result.get("answered") or [])}
    if retire:
        out = await ctx.gateway.call(
            "supersede_questions",
            {"items": retire},
            call_id=f"{ctx.request.run_id}:retire",
        )
        log["retired"] = out.get("superseded", 0) if isinstance(out, dict) else 0
        if r := _refusal("supersede_questions", out):
            refusals.append(r)
    bench = [_as_proposal(e) for e in result.get("bench") or []]
    if bench:
        out = await ctx.gateway.call(
            "propose_questions",
            {"questions": bench, "replaceBench": True, "keepOrder": True},
            call_id=f"{ctx.request.run_id}:bench",
        )
        if r := _refusal("propose_questions", out):
            refusals.append(r)
        log["accepted"] = len(out.get("accepted") or []) if isinstance(out, dict) else 0
        log["rejected"] = (
            (out.get("rejected") or [])[:20] if isinstance(out, dict) else []
        )
        if isinstance(out, dict) and out.get("ok") is False:
            log["error"] = str(out.get("error") or "")[:500]
    steps.append(_step("bench", "done", started, log=[log]))
    budget = any(p.get("budget") for p in result.get("prechecks") or [])
    return {
        "steps": steps,
        "refusals": refusals,
        "bench": log,
        **(
            {"status": "budget_spent", "error": "The run reached its budget cap."}
            if budget
            else {}
        ),
    }


async def report(state: DeepState, runtime: Runtime[DeepContext]) -> Dict[str, Any]:
    return {"status": state.get("status") or "finished"}


def build_deep_pass_graph(
    checkpointer: Optional[BaseCheckpointSaver] = None,
) -> CompiledStateGraph:
    g = StateGraph(DeepState, context_schema=DeepContext)
    g.add_node(
        "research",
        research_node,
        retry_policy=GATEWAY_RETRY,
        timeout=RESEARCH_TIMEOUT_S,
    )
    g.add_node(
        "write", write_node, retry_policy=GATEWAY_RETRY, timeout=MODEL_NODE_TIMEOUT_S
    )
    g.add_node(
        "critique",
        critique_node,
        retry_policy=GATEWAY_RETRY,
        timeout=MODEL_NODE_TIMEOUT_S,
    )
    g.add_node(
        "questions",
        questions_node,
        retry_policy=GATEWAY_RETRY,
        timeout=QUESTIONS_TIMEOUT_S,
    )
    g.add_node("report", report)
    g.add_edge(START, "research")
    g.add_edge("questions", "report")
    g.add_edge("report", END)
    return g.compile(checkpointer=checkpointer)
