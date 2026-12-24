"""The Hub's piece interviews (Product Hub chunk 06; Strategy fit and PRD, chunk 09).

One graph for every interviewing agent: ally-be picks the piece and sends that agent's
prompts, answer schemas and research tools (`settings.agent`: idea, strategy or prd).
The Strategy fit researcher also reads the strategy (`hub_strategy_statements`) and may
list conflicts with it; each goes to `hub_flag_strategy_conflict`, where ally-be decides
in code whether it is one (only a decided statement) and files the card for the
strategy owner. The interview never argues a conflict.

    START → research → grade ─(locked / nothing open)→ report → END
        grade → questions ─(research answered some)→ regrade → ask → report
        questions ─(otherwise)→ ask → report

- `research` (deep pass only): the shared researcher over the open checks, with the
  allowlisted source tools (code catalogue, code search, wiki; chunk 10o adds analytics
  aggregates, the Product Manual, interviews, bug reports, the old Roadmap and UX
  signals). Findings are recorded through `hub_record_research`, each with its source
  (rule 5). Then, when ally-be sent a `web_researcher` role, a capped web search for
  outside facts; the pages it returned are recorded first (`hub_record_web_results`)
  so a web finding counts only when it cites one.
- `grade`: the shared critic, on a provider other than the question drafter's, grades
  the open checks against Hub sources (the idea's words, linked ideas, the owner's
  answers, research findings). Its verdicts go to `hub_submit_grades`, where ally-be
  checks every quote and decides the lock (rule 3). No verdict changes nothing.
- `questions`: the shared question engine. Gaps are the unmet required checks; its
  research pre-check looks up the look-up-able candidates first (rule 4) and drops
  what research answered; code ranks the rest.
- `regrade`: when the pre-check recorded findings, the critic grades again (the case
  may lock without asking anything).
- `ask`: the best candidate goes to `hub_ask_question` (ally-be refuses one research
  answered, one asked before, one that serves no gap); on a refusal the next is tried.
  One card per run: the owner answers it, and that answer starts the next (fast) run.

State lives in ally-be (HP4): every node reads the idea's current state through
`hub_interview_context`. The checkpoint (thread = run id) only lets a resumed run skip
finished nodes. Write call ids are `{run}:research`, `:grades:{n}`, `:pre:{n}`,
`:ask:{n}` and `{research call id}:conflict:{i}`, so a retried node never writes twice.
"""

from __future__ import annotations

import json
import operator
import time
from contextlib import contextmanager
from dataclasses import dataclass
from typing import Annotated, Any, Dict, Iterator, List, Optional, TypedDict

from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.graph import END, START, StateGraph
from langgraph.graph.state import CompiledStateGraph
from langgraph.runtime import Runtime

from app.core.agent_parts.critic import critique, independent_model
from app.core.agent_parts.question_engine import (
    QuestionEngineContext,
    build_question_engine,
)
from app.core.agent_parts.ranker import RankContext
from app.core.agent_parts.researcher import (
    ResearchBrief,
    SubmitSpec,
    ToolSpec,
    research,
)
from app.core.llm.dispatch import infer_provider_from_model
from app.core.llm_usage.tasks import LLMTask
from app.core.product_hub.schemas import InterviewRunRequest
from app.core.strategy_agent.gateway import GATEWAY_RETRY, StrategyGateway
from app.core.strategy_agent.guard import RunGuard

QUESTIONS = "questions"
RESEARCHER = "researcher"
#: Chunk 10o: the deep pass's web search loop (sent only when the Hub setting allows).
WEB_RESEARCHER = "web_researcher"
CRITIC = "critic"
#: How many ranked candidates `ask` tries before giving up.
MAX_ASK_TRIES = 4
#: Chunk 10q: cards one round may try to ask (up to 3 questions plus confirms; ally-be
#: enforces the round's caps and refuses the rest with `batch_full`).
MAX_ROUND_TRIES = 8
#: The share of a run's cap research leaves for grading and asking.
ASKING_SHARE = 0.25
MODEL_NODE_TIMEOUT_S = 300.0
RESEARCH_TIMEOUT_S = 600.0
SOURCE_CHARS = 4000


class InterviewState(TypedDict, total=False):
    steps: Annotated[List[Dict[str, Any]], operator.add]
    refusals: Annotated[List[Dict[str, Any]], operator.add]
    gaps: List[str]
    #: Gaps a card may still serve (not yet asked ASKS_PER_CHECK times).
    askable: List[str]
    locked: bool
    found_by_precheck: int
    bench: List[Dict[str, Any]]
    asked: Optional[str]
    #: Chunk 10q: every card of the round this run asked.
    asked_all: List[str]
    findings: int
    answered_by_research: int
    #: 12-23: outside facts research named as missing: all a web search is for.
    outside_facts: List[Dict[str, Any]]
    status: str
    error: Optional[str]


@dataclass
class InterviewContext:
    request: InterviewRunRequest
    guard: RunGuard
    gateway: StrategyGateway

    def role(self, name: str):
        return self.request.roles.get(name)

    def setting(self, key: str, default: Any) -> Any:
        return self.request.settings.get(key, default)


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


async def _context(ctx: InterviewContext, first: bool = False) -> Dict[str, Any]:
    """`first`: the person's own words only, before ally-be's sweep."""
    out = await ctx.gateway.call(
        "hub_interview_context", {"wordsOnly": True} if first else {}
    )
    if not isinstance(out, dict) or out.get("ok") is not True:
        raise RuntimeError(f"hub_interview_context: {out}")
    return out


@contextmanager
def _usage_task(guard: RunGuard, task: str) -> Iterator[None]:
    """The grading judge's calls are labelled `product_hub_grade_piece` in `llm_usage`,
    inside the same run cap as the interview's other calls."""
    before = guard.usage_task
    guard.usage_task = task
    try:
        yield
    finally:
        guard.usage_task = before


def _criteria(c: Dict[str, Any], keys: List[str]) -> List[Dict[str, Any]]:
    return [x for x in c.get("criteria") or [] if x.get("key") in keys]


# ── Prompts (data only; the role texts come from ally-be's Skills Store) ─────────


def built_on_lines(c: Dict[str, Any]) -> List[str]:
    """What the pieces this one builds on settled (chunk 09): a PRD reads the locked
    Opportunity case and Strategy fit, so it never asks what they already answered."""
    lines: List[str] = []
    for b in c.get("builtOn") or []:
        lines.append(f"{b.get('piece')} (locked):")
        for x in b.get("settled") or []:
            quote = x.get("evidence")
            lines.append(f"- {x.get('label')}" + (f': "{quote}"' if quote else ""))
    return ["", "<built_on>", *lines, "</built_on>"] if lines else []


def conflict_lines(c: Dict[str, Any]) -> List[str]:
    rows = c.get("conflicts") or []
    if not rows:
        return []
    lines = ["", "<with_the_strategy_owner>"]
    for x in rows:
        answer = x.get("answer")
        lines.append(
            f"- [{x.get('criterionKey')}] \"{x.get('statement')}\" → {x.get('status')}"
            + (f": {answer}" if answer else "")
        )
    lines.append(
        "Checks still out with the strategy owner are theirs to decide; never ask "
        "the idea's owner about them or argue the statement."
    )
    lines.append("</with_the_strategy_owner>")
    return lines


def drafter_message(c: Dict[str, Any]) -> str:
    enough = set(c.get("askedEnough") or [])
    gaps = [g for g in c.get("gaps") or [] if g not in enough]
    researched = set(c.get("researched") or [])
    aside = c.get("setAside") or {}
    plan = set(c.get("evidencePlan") or [])
    piece = (c.get("piece") or {}).get("name")
    lines = [
        *([f"Piece: {piece}", ""] if piece else []),
        "<idea>",
        f"Title: {(c.get('idea') or {}).get('title', '')}",
        str((c.get("idea") or {}).get("words", "")),
        "</idea>",
        *built_on_lines(c),
        *conflict_lines(c),
        "",
        "<open_checks>",
    ]
    plan_of = {s.get("key"): s for s in c.get("plan") or [] if isinstance(s, dict)}
    for x in _criteria(c, gaps):
        note = []
        step = plan_of.get(x["key"]) or {}
        if step.get("decision") == "confirm":
            note.append(
                "plan: confirm (one tap). Propose this answer on a confirm card: "
                f"\"{step.get('statement', '')}\" "
                f"(from {step.get('source', 'research')})"
            )
        elif step.get("decision") == "ask":
            note.append("plan: ask, with 2-5 options and one recommended")
        if x["key"] in researched and step.get("decision") != "confirm":
            note.append(
                "research answered this: only a confirm card"
                " (confirms=true, the finding in researchNote)"
            )
        if x["key"] in aside:
            note.append("the owner said Not sure or Skip: ask it last, another way")
        if x["key"] in plan:
            note.append(
                "research found no source: one card asks for the evidence plan"
                " (\"There's no evidence for this yet. What experiment would show"
                ' it?"); never ask for sources again'
            )
        lines.append(
            f"- {x['key']}: {x.get('label')}. Check: {x.get('check')}. "
            f"Now: {x.get('verdict')}"
            + (f" ({x.get('shortfall')})" if x.get("shortfall") else "")
            + (f" [{'; '.join(note)}]" if note else "")
        )
    lines.append("</open_checks>")
    lines += answer_first_lines(c)
    if c.get("research"):
        lines += ["", "<research_found>"]
        lines += [
            f"- {r['criterionKey']} ({r['outcome']}"
            + (
                f", confidence {float(r['confidence']):.2f}"
                if isinstance(r.get("confidence"), (int, float))
                else ""
            )
            + f", {r['sourceLabel']}): {r['text']}"
            for r in c["research"]
        ]
        lines.append("</research_found>")
    if c.get("questions"):
        lines += ["", "<asked_before>"]
        for q in c["questions"]:
            answer = q.get("answer") or ""
            lines.append(
                f"- [{','.join(q.get('criterionKeys') or [])}] {q.get('text')} "
                f"→ {q.get('status')}" + (f": {answer}" if answer else "")
            )
        lines.append("</asked_before>")
    lines.append("\n" + draft_rule(open_keys(c)))
    return "\n".join(lines)


def answer_first_lines(c: Dict[str, Any]) -> List[str]:
    """Chunk 10q: what the drafter proposes answers from: answers to linked checks,
    what this piece also settles, and the names-only catalog and the strategy's bets."""
    lines: List[str] = []
    linked = c.get("linkedAnswers") or []
    if linked:
        lines += ["", "<answered_once>"]
        lines += [
            f"- {x.get('criterionKey')}: asked once as \"{x.get('answeredAs')}\"; "
            f"the answer: {x.get('answer')} (confirm it, never ask afresh)"
            for x in linked
        ]
        lines.append("</answered_once>")
    also = c.get("alsoSettles") or []
    if also:
        lines += ["", "<asked_once_for_later_pieces>"]
        lines += [f"- {x.get('criterionKey')}: {x.get('also')}" for x in also]
        lines.append("</asked_once_for_later_pieces>")
    cat = c.get("catalog") or {}
    if cat.get("roles") or cat.get("orgTypes") or cat.get("bets"):
        lines += ["", "<option_sources>"]
        if cat.get("roles"):
            lines.append("Ally's roles: " + ", ".join(cat["roles"]))
        if cat.get("orgTypes"):
            lines.append("Org types Ally serves: " + ", ".join(cat["orgTypes"]))
        for b in cat.get("bets") or []:
            lines.append(
                f"Bet ({'decided' if b.get('decided') else 'working'}): {b.get('text')}"
            )
        lines.append("</option_sources>")
    batch = c.get("batch") or {}
    if batch:
        lines.append(
            f"\nOne round asks at most {batch.get('questions', 3)} questions plus "
            f"{batch.get('confirms', 3)} confirm cards: rank the best first."
        )
    return lines


def plan_log(c: Dict[str, Any]) -> List[Dict[str, Any]]:
    """The settle plan as the run record keeps it: every decision and its confidence
    (never a statement's words)."""
    return [
        {
            "key": s.get("key"),
            "decision": s.get("decision"),
            "confidence": s.get("confidence"),
            "reason": str(s.get("reason") or "")[:120],
        }
        for s in c.get("plan") or []
        if isinstance(s, dict)
    ]


def research_keys(c: Dict[str, Any], deep: bool) -> List[str]:
    """What research looks up this pass. A deep pass: every gap research hasn't
    answered. Any other pass (chunk 10q): the gaps nothing has looked at yet."""
    if deep:
        return [k for k in c.get("gaps") or [] if k not in (c.get("researched") or [])]
    return [k for k in c.get("unresearched") or [] if k in (c.get("gaps") or [])]


def open_keys(c: Dict[str, Any]) -> List[str]:
    """The open checks a card may serve now: gaps not asked enough, criteria order."""
    enough = set(c.get("askedEnough") or [])
    gaps = [g for g in c.get("gaps") or [] if g not in enough]
    return [x["key"] for x in _criteria(c, gaps)]


def draft_rule(keys: List[str]) -> str:
    return (
        "Draft up to 6 candidates, at least one for each open check. Every candidate's "
        f"criterionKeys lists the open checks it serves, from: {', '.join(keys)}; "
        "its topic is one of them. A candidate without them is dropped."
    )


def redraft_note(keys: List[str]) -> str:
    return (
        "Your last answer had no usable candidate: each needs text and criterionKeys "
        f"naming open checks ({', '.join(keys)}). For a check research answered, draft "
        "a confirm card. " + draft_rule(keys)
    )


#: The question drafter thinks at this level on Gemini 3+ (12-11 prod: at the default
#: it spent ~7,500 of its 8,000 output tokens thinking and was cut off before writing a
#: card).
DRAFTER_THINKING_LEVEL = "low"


def drafter_role(role: Any, keys: List[str]) -> Any:
    """The drafter's role with its answer shape narrowed to this run's open checks:
    `criterionKeys` and `topic` may only name them (when the shape has those fields),
    thinking at `DRAFTER_THINKING_LEVEL` unless ally-be named a level."""
    if hasattr(role, "model_copy") and not getattr(role, "thinking_level", None):
        role = role.model_copy(update={"thinking_level": DRAFTER_THINKING_LEVEL})
    try:
        item = role.answer_schema["properties"]["candidates"]["items"]
        props = item["properties"]
    except (KeyError, TypeError):
        return role
    if not keys or "criterionKeys" not in props:
        return role
    narrowed = {
        **props,
        "criterionKeys": {
            **props["criterionKeys"],
            "items": {"type": "string", "enum": list(keys)},
            "minItems": 1,
        },
    }
    if "topic" in props:
        narrowed["topic"] = {**props["topic"], "enum": list(keys)}
    schema = {
        **role.answer_schema,
        "properties": {
            **role.answer_schema["properties"],
            "candidates": {
                **role.answer_schema["properties"]["candidates"],
                "items": {**item, "properties": narrowed},
            },
        },
    }
    return role.model_copy(update={"answer_schema": schema})


#: What each evidence rule asks of the judge's quotes, in words (ally-be's `ruleMet`).
#: Prod 12-09: given only the rule's code name, the judge quoted an owner's answer that
#: named a decided bet but not the bet itself (so the Hub asked to accept the idea
#: "outside the bets"), and met a "won't do" check only after a second "no conflict"
#: card.
#: `answer` keeps its code name: the Opportunity case's checks read as before.
#: `two_sources` ("Backed by evidence, or a plan to gather it"; owner, 12-10; ally-be
#: `twoSourcesWay`): one checkable source of an Ally-internal kind, or an evidence plan.
EVIDENCE_RULES = {
    "two_sources": (
        'quote at least one checkable source (kind="source") of Ally\'s own:'
        " analytics, user interviews, bug reports, the Product Manual, the Roadmap,"
        " code, the wiki, a linked idea or the strategy. A person's answer may be"
        " quoted beside it as its own evidence item. A person's answer alone, a web"
        " source alone, or the two together never meet it: a web source is outside"
        " facts, not evidence that Ally's users need it. When no evidence exists yet,"
        ' a person\'s answer labelled "Evidence plan" meets it on its own only if it'
        " names what will be tried, with whom, the result expected, and the result"
        " that would change their mind; quote it as one evidence item, and grade it"
        " partly_met when any of the four is missing."
    ),
    "source": (
        'quote a checkable source (kind="source"); a person\'s answer alone never meets'
        " it, though it may point you to the source. When the check is that the idea"
        " does not go against a set of statements (such as what the strategy says the"
        " company won't do): if the idea goes against any of them, or might, it is"
        " never met; only when it plainly goes against none, quote the statement(s)"
        " you checked it against and say in reason why none applies. When the"
        " strategy itself says no such statement has been decided yet, quote that"
        " statement: with nothing decided, the idea goes against none, so it is"
        " met. Never quote a researcher's summary in place of the statements."
    ),
    # Chunk 10q: the idea is its owner's answer. A check it already states is met
    # from its words, as a card answer saying the same would be; no repeat card.
    "answer": (
        "quote a person's answer (kind=\"answer\"). The idea, in its owner's words, is"
        " their answer: when it says what the check asks, even briefly or in passing,"
        " the check is met, exactly as a card answer saying the same would meet it;"
        " do not ask the owner to repeat themselves. The caution about opinions applies"
        " to whether users need something, not to what the owner means (who it is for,"
        " what hurts, the goal, what changes, what is in scope). A checkable source"
        ' (kind="source") that states it plainly for this idea also meets it. Any'
        " of the person's words count, whichever card they answered; when they only"
        " imply it, grade it partly_met and quote the words that imply it."
    ),
    "answer_and_source": (
        'quote both a person\'s answer (kind="answer") and a checkable source'
        ' (kind="source") that bears it out, as two evidence items. When the answer'
        " names a strategy statement, quote that statement from its own source too."
    ),
}


def _rule_words(rule: Any) -> str:
    said = EVIDENCE_RULES.get(str(rule))
    return f"To meet it, {said}" if said else f"(evidence: {rule})"


def grader_inputs(c: Dict[str, Any], keys: List[str]) -> Dict[str, str]:
    rubric = "\n".join(
        f"- {x['key']}: {x.get('label')}. Met when: {x.get('check')} "
        f"{_rule_words(x.get('evidenceRule'))}"
        for x in _criteria(c, keys)
    )
    sources = "\n\n".join(
        f'<source id="{s["id"]}"'
        + (f' kind="{s["kind"]}"' if s.get("kind") else "")
        + f' label="{s.get("label", "")}">\n'
        f"{str(s.get('text', ''))[:SOURCE_CHARS]}\n</source>"
        for s in c.get("sources") or []
    )
    return {
        "rubric": rubric,
        "material": f"<sources>\n{sources}\n</sources>\n\nGrade each rubric criterion.",
    }


#: What the run already looked up, as the researcher's brief carries it (12-15).
LOOKED_UP_CHARS = 9000


def looked_up_lines(c: Dict[str, Any]) -> List[str]:
    """12-15: what ally-be's sweep (and earlier tools) already looked up for this run,
    each citable by its source and sourceRef, so research builds on it instead of
    starting from nothing and only looks further where it is thin."""
    lines: List[str] = []
    for h in c.get("lookedUp") or []:
        if not isinstance(h, dict):
            continue
        source = str(h.get("source") or "").strip()
        if not source:
            continue
        ref = str(h.get("sourceRef") or "").strip()
        text = " ".join(str(h.get("text") or "").split())
        head = f"- {source}" + (f" [sourceRef: {ref}]" if ref else "")
        lines.append(head + (f": {text}" if text else ""))
    if not lines:
        return []
    body = "\n".join(lines)[:LOOKED_UP_CHARS]
    return [
        "",
        "<already_looked_up>",
        "Every source below was already looked up for this idea. Cite any of "
        "them (sourceLabel = the text before the colon; sourceRef where shown). "
        "Look further with the tools where these are thin or off-topic.",
        body,
        "</already_looked_up>",
    ]


def research_context(c: Dict[str, Any]) -> str:
    words = str((c.get("idea") or {}).get("words", ""))
    extra = "\n".join(built_on_lines(c) + conflict_lines(c)).strip()
    head = (words + ("\n\n" + extra if extra else ""))[:SOURCE_CHARS]
    looked = "\n".join(looked_up_lines(c)).strip()
    return head + ("\n\n" + looked if looked else "")


def research_brief(c: Dict[str, Any], keys: List[str]) -> ResearchBrief:
    title = (c.get("idea") or {}).get("title", "")
    return ResearchBrief(
        questions=[
            f"[{x['key']}] For the idea \"{title}\": {x.get('label')}. {x.get('check')}"
            for x in _criteria(c, keys)
        ],
        context=research_context(c),
    )


def _submit_spec(ctx: InterviewContext) -> SubmitSpec:
    role = ctx.role(RESEARCHER)
    return SubmitSpec(
        name=role.schema_name,
        description="Submit what you found, once.",
        input_schema=role.answer_schema,
    )


def _tools(ctx: InterviewContext) -> List[ToolSpec]:
    return [
        ToolSpec(t.name, t.description, t.input_schema)
        for t in ctx.request.research_tools
    ]


@contextmanager
def _held_for_asking(ctx: InterviewContext) -> Iterator[None]:
    """Research may not spend what grading and the question need (12-23, live: 2 of 6
    interviews spent the whole cap on research and web search, and asked nothing)."""
    guard = ctx.guard
    if guard is None:
        yield
        return
    cap = guard.cap_usd
    guard.cap_usd = cap * (1 - ASKING_SHARE)
    try:
        yield
    finally:
        guard.cap_usd = cap


async def _record_findings(
    ctx: InterviewContext, submission: Optional[Dict[str, Any]], call_id: str
) -> Dict[str, Any]:
    conflicts = await _flag_conflicts(ctx, submission, call_id)
    findings = [
        f for f in (submission or {}).get("findings") or [] if isinstance(f, dict)
    ]
    if not findings:
        return {
            "recorded": [],
            "answered": 0,
            "conflicts": conflicts,
            "sent": 0,
            "dropped": 0,
            "droppedReasons": [],
        }
    out = await ctx.gateway.call(
        "hub_record_research", {"findings": findings}, call_id=call_id
    )
    recorded = list(out.get("recorded") or []) if isinstance(out, dict) else []
    answered = sum(1 for f in findings if f.get("outcome") == "answered")
    return {
        "recorded": recorded,
        "answered": answered if recorded else 0,
        "conflicts": conflicts,
        # What ally-be dropped and why (unknown_check, source_not_returned, …), so a
        # step that sent findings and recorded none says why.
        "sent": len(findings),
        "dropped": int(out.get("dropped") or 0) if isinstance(out, dict) else 0,
        "droppedReasons": (
            list(out.get("droppedReasons") or [])[:10] if isinstance(out, dict) else []
        ),
    }


async def _flag_conflicts(
    ctx: InterviewContext, submission: Optional[Dict[str, Any]], call_id: str
) -> int:
    """Strategy fit only: each conflict the researcher listed goes to ally-be, which
    files it for the strategy owner when the statement is decided, or refuses it."""
    if ctx.setting("agent", "idea") != "strategy":
        return 0
    filed = 0
    rows = [c for c in (submission or {}).get("conflicts") or [] if isinstance(c, dict)]
    for i, c in enumerate(rows[:3]):
        body = {k: c.get(k) for k in ("elementId", "criterionKey", "reason")}
        out = await ctx.gateway.call(
            "hub_flag_strategy_conflict", body, call_id=f"{call_id}:conflict:{i}"
        )
        if isinstance(out, dict) and out.get("ok"):
            filed += 1
    return filed


# ── Nodes ─────────────────────────────────────────────────────────────────────


async def research_node(state: InterviewState, runtime: Runtime[InterviewContext]):
    if state.get("asked"):
        # The question is already on screen: nothing left to keep money for.
        return await _research_all(runtime.context)
    with _held_for_asking(runtime.context):
        return await _research_all(runtime.context)


async def _research_all(ctx: InterviewContext) -> Dict[str, Any]:
    started = time.monotonic()
    deep = ctx.request.pass_ == "deep"
    every_pass = bool(ctx.setting("research_every_pass", False))
    if (
        (not deep and not every_pass)
        or ctx.role(RESEARCHER) is None
        # 12-23: an earlier run is still looking things up for this idea.
        or ctx.setting("research_under_way", False)
    ):
        return {"steps": [_step("research", "skipped", started)], "findings": 0}
    c = await _context(ctx)
    # Chunk 10q, answer first: research runs before every round, on what is still
    # unresearched (fewer steps on a fast pass).
    keys = research_keys(c, deep)
    if not keys:
        return {"steps": [_step("research", "skipped", started)], "findings": 0}
    out = await research(
        guard=ctx.guard,
        role_name=RESEARCHER,
        role=ctx.role(RESEARCHER),
        brief=research_brief(c, keys),
        tools=_tools(ctx),
        call_tool=lambda name, args: ctx.gateway.call(name, args),
        submit=_submit_spec(ctx),
        max_steps=int(
            ctx.setting("researcher_max_steps", 8)
            if deep
            else ctx.setting("fast_researcher_max_steps", 4)
        ),
    )
    stored = await _record_findings(
        ctx, out.submission, f"{ctx.request.run_id}:research"
    )
    status = {"ok": "done", "budget": "budget"}.get(out.status, out.status)
    steps = [
        _step(
            "research",
            status,
            started,
            cost_usd=round(out.cost_usd, 4),
            log=[
                {
                    "status": out.status,
                    "activity": out.activity[:12],
                    "sent": stored["sent"],
                    "recorded": len(stored["recorded"]),
                    "dropped": stored["dropped"],
                    "droppedReasons": stored["droppedReasons"],
                    "conflicts": stored["conflicts"],
                }
            ],
            error=out.error,
        )
    ]
    facts = (out.submission or {}).get("outsideFacts")
    return {
        "steps": steps,
        "findings": len(stored["recorded"]),
        "outside_facts": [f for f in facts or [] if isinstance(f, dict)],
    }


async def web_node(state: InterviewState, runtime: Runtime[InterviewContext]):
    """Last, with any question already on screen, so nobody waits for it."""
    ctx = runtime.context
    if ctx.role(WEB_RESEARCHER) is None:
        return {}
    web = await _web_research(ctx, state.get("outside_facts") or [])
    return {
        "steps": [web["step"]],
        "findings": int(state.get("findings") or 0) + web["recorded"],
    }


def without_outside_facts(schema: Dict[str, Any]) -> Dict[str, Any]:
    """The findings' shape for the web search itself: it asks for no further search."""
    props = {
        k: v for k, v in (schema.get("properties") or {}).items() if k != "outsideFacts"
    }
    required = [k for k in schema.get("required") or [] if k != "outsideFacts"]
    return {
        **schema,
        "properties": props,
        **({"required": required} if "required" in schema else {}),
    }


async def _web_research(
    ctx: InterviewContext, named: List[Dict[str, Any]]
) -> Dict[str, Any]:
    """The web search, for outside facts only (chunk 10o; 12-23: only when needed).

    Research names the outside facts the idea lacks; ally-be decides which are worth a
    search (`hub_plan_web_search`: about something outside Ally, two at most, or what
    the person asked for) and writes the step the page shows. None: no search. Each
    fact is one grounded search (Gemini with Google Search). The pages the grounding
    metadata names go to `hub_record_web_results` first (never the model's words);
    ally-be then keeps only findings that cite one of them, with a `web:<url>` ref. A
    search that failed charges the run nothing.
    """
    started = time.monotonic()
    run_id = ctx.request.run_id
    plan = await ctx.gateway.call(
        "hub_plan_web_search", {"facts": named[:5]}, call_id=f"{run_id}:web:plan"
    )
    facts = [
        f
        for f in ((plan.get("facts") if isinstance(plan, dict) else None) or [])
        if isinstance(f, dict) and f.get("fact")
    ]
    searches = min(len(facts), int(ctx.setting("web_searches", 0) or 0))
    if searches <= 0:
        return {
            "step": _step(
                "web_research", "skipped", started, log=[{"named": len(named)}]
            ),
            "recorded": 0,
        }
    facts = facts[:searches]
    c = await _context(ctx)
    note = str(ctx.setting("web_note", "") or "")
    submit = _submit_spec(ctx)
    out = await research(
        guard=ctx.guard,
        role_name=WEB_RESEARCHER,
        role=ctx.role(WEB_RESEARCHER),
        brief=ResearchBrief(
            [f"[{f.get('criterionKey') or '?'}] {f['fact']}" for f in facts],
            context=(note + "\n\n" + research_context(c)).strip(),
        ),
        tools=[],
        call_tool=None,
        submit=SubmitSpec(
            name=submit.name,
            description=submit.description,
            input_schema=without_outside_facts(submit.input_schema),
        ),
        max_steps=4,
        web_searches=searches,
        web_search_usd=float(ctx.setting("web_search_usd", 0.01) or 0.01),
    )
    if out.web_results:
        await ctx.gateway.call(
            "hub_record_web_results",
            {"results": out.web_results},
            call_id=f"{run_id}:web:seen",
        )
    stored = (
        await _record_findings(ctx, out.submission, f"{run_id}:research:web")
        if out.web_results
        else {"recorded": [], "answered": 0, "conflicts": 0, "dropped": 0}
    )
    status = {"ok": "done", "budget": "budget"}.get(out.status, out.status)
    return {
        "step": _step(
            "web_research",
            status,
            started,
            cost_usd=round(out.cost_usd, 4),
            log=[
                {
                    "status": out.status,
                    "pages": len(out.web_results),
                    "recorded": len(stored["recorded"]),
                    "dropped": stored["dropped"],
                    "droppedReasons": stored.get("droppedReasons", []),
                }
            ],
            error=out.error,
        ),
        "recorded": len(stored["recorded"]),
    }


async def _grade_only(
    ctx: InterviewContext, name: str, n: int, first: bool = False
) -> Dict[str, Any]:
    started = time.monotonic()
    c = await _context(ctx, first)
    gaps = list(c.get("gaps") or [])
    if (c.get("piece") or {}).get("state") == "locked" or not gaps:
        return {
            "steps": [_step(name, "skipped", started)],
            "gaps": gaps,
            "locked": (c.get("piece") or {}).get("state") == "locked",
        }
    role = ctx.role(CRITIC)
    if role is None:
        return {"steps": [_step(name, "skipped", started)], "gaps": gaps}
    inputs = grader_inputs(c, gaps)
    writer = ctx.setting("writer_provider", None) or (
        infer_provider_from_model(ctx.role(QUESTIONS).model)
        if ctx.role(QUESTIONS)
        else None
    )
    if ctx.setting("critic_independence", "provider") == "model":
        # Chunk 10q, Google only: the critic is independent of the drafter by model.
        writer = None
        role = independent_model(role, ctx.role(QUESTIONS))
        if role is None:
            return {"steps": [_step(name, "no_verdict", started)], "gaps": gaps}
    with _usage_task(ctx.guard, LLMTask.PRODUCT_HUB_GRADE_PIECE.value):
        verdict = await critique(
            guard=ctx.guard,
            role_name=CRITIC,
            role=role,
            material=inputs["material"],
            rubric=inputs["rubric"],
            avoid_provider=writer,
        )
    step = _step(
        name,
        "done" if verdict.ok else ("budget" if verdict.budget else "no_verdict"),
        started,
        cost_usd=round(verdict.cost_usd, 4),
        model=verdict.model,
        error=verdict.reason,
    )
    if not verdict.ok:
        # No verdict: nothing changes (the piece stays as it is).
        return {
            "steps": [step],
            "gaps": gaps,
            **({"status": "budget_spent"} if verdict.budget else {}),
        }
    out = await ctx.gateway.call(
        "hub_submit_grades",
        {
            "model": verdict.model,
            "verdicts": (verdict.value or {}).get("verdicts") or [],
        },
        call_id=f"{ctx.request.run_id}:grades:{n}",
    )
    refusals = [r] if (r := _refusal("hub_submit_grades", out)) else []
    if isinstance(out, dict) and out.get("ok"):
        step["log"] = [
            {k: out.get(k) for k in ("recorded", "proposed", "ignored", "state")}
        ]
        gaps = list(out.get("gaps") or [])
    return {
        "steps": [step],
        "refusals": refusals,
        "gaps": gaps,
        "locked": isinstance(out, dict) and out.get("state") == "locked",
    }


async def _grade(
    ctx: InterviewContext, name: str, n: int, first: bool = False
) -> Dict[str, Any]:
    out = await _grade_only(ctx, name, n, first)
    enough = set((await _context(ctx, first)).get("askedEnough") or [])
    return {**out, "askable": [g for g in out.get("gaps") or [] if g not in enough]}


async def grade_node(state: InterviewState, runtime: Runtime[InterviewContext]):
    return await _grade(runtime.context, "grade", 1)


async def first_grade_node(state: InterviewState, runtime: Runtime[InterviewContext]):
    """12-23: the person's own words are read before anything is looked up."""
    out = await _grade(runtime.context, "first_grade", 0, first=True)
    # Too little left to grade says nothing about the run: research still goes ahead.
    out.pop("status", None)
    return out


async def regrade_node(state: InterviewState, runtime: Runtime[InterviewContext]):
    return await _grade(runtime.context, "regrade", 2)


def clean_for(keys: List[str]):
    """The drafter's candidates as the engine keeps them: text, and the open checks
    they serve (`criterionKeys` kept to `keys`; a bare `topic` naming one counts)."""
    allowed = set(keys)

    def _clean(candidate: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        text = str(candidate.get("text") or "").strip()
        named = [str(k) for k in candidate.get("criterionKeys") or [] if k]
        if not named and candidate.get("topic"):
            named = [str(candidate["topic"])]
        serving = [k for k in dict.fromkeys(named) if k in allowed]
        if not text or not serving:
            return None
        topic = str(candidate.get("topic") or "")
        return {
            **candidate,
            "text": text[:500],
            "criterionKeys": serving,
            "topic": topic if topic in serving else serving[0],
            "origin": {"kind": "gap"},
        }

    return _clean


async def questions_node(state: InterviewState, runtime: Runtime[InterviewContext]):
    return await _questions(runtime.context)


async def first_questions_node(
    state: InterviewState, runtime: Runtime[InterviewContext]
):
    out = await _questions(runtime.context, first=True)
    # A draft that failed here is tried again after research.
    return {k: v for k, v in out.items() if k not in ("status", "error")}


async def _questions(ctx: InterviewContext, first: bool = False) -> Dict[str, Any]:
    role = ctx.role(QUESTIONS)
    if role is None:
        return {"status": "failed", "error": "No questions role in the request."}
    c = await _context(ctx, first)
    counter = {"n": 0, "answered": 0}

    async def lookup(candidate: Dict[str, Any]) -> Dict[str, Any]:
        counter["n"] += 1
        out = await research(
            guard=ctx.guard,
            role_name=RESEARCHER,
            role=ctx.role(RESEARCHER),
            brief=ResearchBrief(
                [
                    f"[{(candidate.get('criterionKeys') or ['?'])[0]}] "
                    f"{candidate.get('researchQuery')}"
                ],
                context=research_context(c),
            ),
            tools=_tools(ctx),
            call_tool=lambda name, args: ctx.gateway.call(name, args),
            submit=_submit_spec(ctx),
            max_steps=int(ctx.setting("precheck_max_steps", 5)),
        )
        stored = await _record_findings(
            ctx, out.submission, f"{ctx.request.run_id}:pre:{counter['n']}"
        )
        counter["answered"] += stored["answered"]
        if out.status in ("failed", "budget", "unavailable") and not stored["recorded"]:
            outcome = "not_checked"
        elif stored["answered"]:
            outcome = "answered"
        elif stored["recorded"]:
            outcome = "partly"
        else:
            outcome = "not_answerable"
        return {
            "outcome": outcome,
            "evidenceIds": stored["recorded"],
            "costUsd": out.cost_usd,
            "budget": out.status == "budget",
        }

    known = [str(q.get("text") or "") for q in c.get("questions") or []]
    keys = open_keys(c)
    # Chunk 10q: every settle decision (with its confidence) goes in the run record.
    settle = (
        [_step("settle", "done", time.monotonic(), log=plan_log(c))]
        if c.get("plan")
        else []
    )
    result = await build_question_engine().ainvoke(
        {"prompt": drafter_message(c), "steps": [], "prechecks": []},
        context=QuestionEngineContext(
            guard=ctx.guard,
            drafter_role=drafter_role(role, keys),
            drafter_role_name=QUESTIONS,
            # The first question never waits for a lookup.
            lookup=lookup if ctx.role(RESEARCHER) and not first else None,
            clean=clean_for(keys),
            redraft=redraft_note(keys) if keys else None,
            rank=RankContext(
                skipped_topics={
                    k: float(v) for k, v in (c.get("setAside") or {}).items()
                },
                existing_texts=known,
            ),
            limit=MAX_ROUND_TRIES,
            precheck_top=int(ctx.setting("precheck_top", 2)),
            # Chunk 10q: the Hub prechecks every candidate with a lookup.
            precheck_owner_only_below=float(
                ctx.setting("precheck_owner_only_below", 0.6)
            ),
        ),
    )
    steps = settle + list(result.get("steps") or [])
    if result.get("status") in ("failed", "budget_spent"):
        return {
            "steps": steps,
            "status": result["status"],
            "error": result.get("error"),
        }
    return {
        "steps": steps,
        "bench": [e["draft"] for e in result.get("bench") or []],
        "found_by_precheck": counter["answered"],
        "answered_by_research": len(result.get("answered") or []),
    }


async def ask_node(state: InterviewState, runtime: Runtime[InterviewContext]):
    return await _ask(state, runtime.context, "ask")


async def first_ask_node(state: InterviewState, runtime: Runtime[InterviewContext]):
    return await _ask(state, runtime.context, "first_ask")


async def _ask(
    state: InterviewState, ctx: InterviewContext, name: str
) -> Dict[str, Any]:
    started = time.monotonic()
    if state.get("locked"):
        return {"steps": [_step(name, "skipped", started)], "asked": None}
    refusals: List[Dict[str, Any]] = []
    # Chunk 10q: one round, up to `batch_questions` questions plus `batch_confirms`
    # confirm cards, one card per check. ally-be holds the caps (`batch_full`).
    want_q = int(ctx.setting("batch_questions", 1))
    want_c = int(ctx.setting("batch_confirms", 0))
    asked: List[str] = []
    got = {"question": 0, "confirm": 0}
    served: set = set()
    tries = 0
    for i, draft in enumerate((state.get("bench") or [])[:MAX_ROUND_TRIES]):
        if got["question"] >= want_q and got["confirm"] >= want_c:
            break
        keys = [str(k) for k in draft.get("criterionKeys") or []]
        if keys and all(k in served for k in keys):
            continue
        kind = "confirm" if draft.get("confirms") else "question"
        if want_c > 0 and got[kind] >= (want_c if kind == "confirm" else want_q):
            continue
        body = {
            k: draft.get(k)
            for k in (
                "criterionKeys",
                "text",
                "why",
                "researchNote",
                "confirms",
                "sources",
                "format",
                "multi",
                "options",
                "noOptionsReason",
                "formatConfig",
                "researchCheck",
            )
            if draft.get(k) is not None
        }
        tries += 1
        out = await ctx.gateway.call(
            "hub_ask_question", body, call_id=f"{ctx.request.run_id}:{name}:{i}"
        )
        if isinstance(out, dict) and out.get("ok"):
            asked.append(str(out.get("questionId")))
            got["confirm" if out.get("format") == "confirm" else "question"] += 1
            served.update(keys)
            if want_q <= 1 and want_c <= 0:
                break
            continue
        if r := _refusal("hub_ask_question", out):
            refusals.append(r)
            if r["reason"] in ("question_waiting", "piece_locked"):
                break
    if asked:
        if ctx.setting("ask_first", False):
            # From here the run only looks things up: an answer may start its own pass.
            await ctx.gateway.call(
                "hub_keep_looking", {}, call_id=f"{ctx.request.run_id}:keep_looking"
            )
        return {
            "steps": [
                _step(
                    name,
                    "done",
                    started,
                    log=[{"tries": tries, "asked": len(asked), **got}],
                )
            ],
            "refusals": refusals,
            "asked": asked[0],
            "asked_all": asked,
        }
    return {
        "steps": [_step(name, "nothing", started, log=[{"refusals": refusals}])],
        "refusals": refusals,
        "asked": None,
    }


async def report(state: InterviewState, runtime: Runtime[InterviewContext]):
    status = state.get("status") or "finished"
    return {"status": status if status != "running" else "finished"}


# ── Routing ───────────────────────────────────────────────────────────────────


async def begin(state: InterviewState, runtime: Runtime[InterviewContext]):
    return {}


def at_start(state: InterviewState, runtime: Runtime[InterviewContext]) -> str:
    return "first_grade" if runtime.context.setting("ask_first", False) else "research"


def _can_ask(state: InterviewState) -> bool:
    # No askable check: every open one was asked enough (it waits for a person to pass
    # it on), or the agent writes it.
    return not state.get("locked") and bool(
        state.get("gaps") and state.get("askable", state.get("gaps"))
    )


def after_first_grade(state: InterviewState, runtime: Runtime[InterviewContext]) -> str:
    if _can_ask(state):
        return "first_questions"
    # After an answer that cleared everything, the draft is next: the first pass
    # already looked things up.
    return "research" if runtime.context.request.pass_ == "deep" else "web"


def after_research(state: InterviewState) -> str:
    # A question is on screen: what research found is read with its answer.
    return "web" if state.get("asked") else "grade"


def after_grade(state: InterviewState) -> str:
    if state.get("status") == "budget_spent":
        return "report"
    return "questions" if _can_ask(state) else "web"


def after_questions(state: InterviewState) -> str:
    if state.get("status") in ("failed", "budget_spent"):
        return "report"
    return "regrade" if state.get("found_by_precheck") else "ask"


def build_interview_graph(
    checkpointer: Optional[BaseCheckpointSaver] = None,
) -> CompiledStateGraph:
    g = StateGraph(InterviewState, context_schema=InterviewContext)
    g.add_node(
        "research",
        research_node,
        retry_policy=GATEWAY_RETRY,
        timeout=RESEARCH_TIMEOUT_S,
    )
    g.add_node(
        "grade", grade_node, retry_policy=GATEWAY_RETRY, timeout=MODEL_NODE_TIMEOUT_S
    )
    g.add_node(
        "questions",
        questions_node,
        retry_policy=GATEWAY_RETRY,
        timeout=RESEARCH_TIMEOUT_S,
    )
    g.add_node(
        "regrade",
        regrade_node,
        retry_policy=GATEWAY_RETRY,
        timeout=MODEL_NODE_TIMEOUT_S,
    )
    g.add_node(
        "ask", ask_node, retry_policy=GATEWAY_RETRY, timeout=MODEL_NODE_TIMEOUT_S
    )
    for name, node in (
        ("first_grade", first_grade_node),
        ("first_questions", first_questions_node),
        ("first_ask", first_ask_node),
        ("web", web_node),
    ):
        g.add_node(name, node, retry_policy=GATEWAY_RETRY, timeout=MODEL_NODE_TIMEOUT_S)
    g.add_node("begin", begin)
    g.add_node("report", report)
    g.add_edge(START, "begin")
    g.add_conditional_edges("begin", at_start, ["first_grade", "research"])
    g.add_conditional_edges(
        "first_grade", after_first_grade, ["first_questions", "research", "web"]
    )
    g.add_edge("first_questions", "first_ask")
    g.add_edge("first_ask", "research")
    g.add_conditional_edges("research", after_research, ["grade", "web"])
    g.add_conditional_edges("grade", after_grade, ["questions", "web", "report"])
    g.add_conditional_edges("questions", after_questions, ["regrade", "ask", "report"])
    g.add_edge("regrade", "ask")
    g.add_edge("ask", "web")
    g.add_edge("web", "report")
    g.add_edge("report", END)
    return g.compile(checkpointer=checkpointer)


def outcome_of(state: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "asked": state.get("asked"),
        "askedCount": len(
            state.get("asked_all") or ([1] if state.get("asked") else [])
        ),
        "locked": bool(state.get("locked")),
        "gapsLeft": len(state.get("gaps") or []),
        "findings": int(state.get("findings") or 0),
        "answeredByResearch": int(state.get("answered_by_research") or 0),
    }


def dumps(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, default=str)
