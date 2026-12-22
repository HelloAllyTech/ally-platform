"""The reviewer subagent: the goal spec, checked per draft, side by side.

    plan --Send(draft)--> review_one (parallel) --> report

Code checks first (rule 3), and a draft that fails any is dropped without a model call:

- the summary has at most two sentences; every required PRD section is filled;
- every claim cites at least one signal of the draft; every note is from the run's
  inputs and every other signal came back from a gateway tool in this run;
- the theme meets the evidence bar on its own signals;
- every question has 2 to 4 proposed answers and at least one named person;
- not a theme it already proposed (its draft waits with the product owner, or became
  an Opportunity);
- not a duplicate of an open or accepted Opportunity (the decision model, asked
  about every one, says the same change: decisions.SAME_CHANGE_MIN); like a
  rejected one (an
  Opportunity, or a draft the product owner rejected) only with a signal from a
  source the rejected one did not use.

Then one model call answers the goal spec's three judgement questions (supported,
not a duplicate, fits strategy). Any "no" drops the draft. Every drop keeps its
reason for the run report (owner, 12-15: a draft that fails is dropped).
"""

from __future__ import annotations

import json
import time
from datetime import datetime
from typing import Any, Dict, List, Optional, Set

from langchain_core.messages import AIMessage
from langgraph.graph import END, START, StateGraph
from langgraph.types import Send

from app.core.product_hub.generator.decisions import (
    SAME_CHANGE_MIN,
    SAME_CHANGE_SHOWN,
    same_change,
)
from app.core.product_hub.generator.memory import match_by_notes, note_ids_of
from app.core.product_hub.generator.runtime import HubRun
from app.core.product_hub.generator.signals import (
    PERSON,
    PERSON_SOURCES,
    keys_named,
    meets_bar,
    packed_ref,
    sentences,
)
from app.core.product_hub.generator.state import SubagentState

REVIEW_SCHEMA: Dict[str, Any] = {
    "type": "object",
    "properties": {
        k: {
            "type": "object",
            "properties": {
                "answer": {"type": "string", "enum": ["yes", "no"]},
                "evidence": {"type": "string"},
            },
            "required": ["answer", "evidence"],
        }
        for k in ("supported", "not_duplicate", "fits_strategy")
    },
    "required": ["supported", "not_duplicate", "fits_strategy"],
}


def after(when: Any, since: Optional[str]) -> bool:
    """True when `when` is later than `since`; with no `since`, anything is."""
    if not since:
        return True
    try:
        a = datetime.fromisoformat(str(when).replace("Z", "+00:00"))
        b = datetime.fromisoformat(str(since).replace("Z", "+00:00"))
        if (a.tzinfo is None) != (b.tzinfo is None):
            a, b = a.replace(tzinfo=None), b.replace(tzinfo=None)
        return a > b
    except ValueError:
        return False


def code_checks(
    run: HubRun,
    draft: Dict[str, Any],
    theme: Dict[str, Any],
    rejected_sources: Optional[Set[str]],
    already_proposed: Optional[str] = None,
    rejected_at: Optional[str] = None,
) -> Optional[str]:
    """The first failed acceptance check, in words, or None."""
    req = run.request
    if already_proposed:
        return (
            f"already proposed in {already_proposed} (waiting with the product owner "
            "or accepted)"
        )
    note_ids = {n.id for n in req.notes}
    packed_refs = {packed_ref(s.source_ref) for s in req.signals}
    if not draft.get("summary"):
        return "no summary"
    if sentences(draft["summary"]) > 2:
        return "summary is longer than two sentences"
    empty = [s for s, v in (draft.get("prd") or {}).items() if not v]
    if empty:
        return f"PRD section(s) left empty: {', '.join(empty)}"
    signals = {s["ref"]: s for s in draft.get("signals") or []}
    # Piece 9: a 👍 candidate's stored signals are this draft run's inputs.
    chosen = {x.ref for c in req.candidates for x in c.signals}
    for s in signals.values():
        if s["ref"] in chosen:
            continue
        if s.get("noteId") and s["noteId"] not in note_ids:
            return f"signal {s['ref']} is not a note from this run's inputs"
        if s.get("packed") and s["ref"] not in packed_refs:
            return f"signal {s['ref']} is not a signal from this run's inputs"
        if (
            not s.get("noteId")
            and not s.get("packed")
            and s.get("sourceRef") not in run.returned_refs
        ):
            return f"signal {s['ref']} did not come from a tool in this run"
    claims = draft.get("claims") or []
    if not claims:
        return "no claims"
    unsourced = [c["text"][:60] for c in claims if not c.get("signalRefs")]
    if unsourced:
        return f"claim without a cited signal: {unsourced[0]!r}"
    # ally-be's gate drops a draft whose claim cites a signal it does not list (12-18:
    # the drafter did that on 1 of 4 eval runs), so the reviewer sends it back first.
    stray = [r for c in claims for r in c.get("signalRefs") or [] if r not in signals]
    if stray:
        return f"a claim cites {stray[0]}, a signal the draft does not list"
    support = [s for s in signals.values() if s.get("bears") != "contradicts"]
    missing = meets_bar(support, req.evidence_bar)
    if missing:
        return f"below the evidence bar: {missing}"
    for q in draft.get("questions") or []:
        if not 2 <= len(q.get("proposedAnswers") or []) <= 4:
            return f"question without 2 to 4 proposed answers: {q['text'][:60]!r}"
        if not q.get("recipients"):
            return f"question with no one to ask: {q['text'][:60]!r}"
    for o in draft.get("duplicates") or []:
        # The decision model's P(same change) against every open Opportunity, never
        # cosine (12-17: unrelated pairs reached 0.86, true duplicates ranked 6th to
        # 39th). Without an answer the reviewer model's not_duplicate judges alone.
        if o["sameChange"] < SAME_CHANGE_MIN:
            continue
        rejected = bool(o.get("rejectedFeedback")) or str(
            o.get("stage") or ""
        ).lower() in ("rejected", "closed_rejected")
        if not rejected:
            return (
                f"duplicate of {o.get('code') or 'an Opportunity'} ({o['title'][:60]})"
            )
        # A manual Opportunity started as a person's idea: its known source is a person.
        if not ({s.get("source") for s in support} - PERSON_SOURCES):
            return (
                f"like rejected {o.get('code') or 'an Opportunity'}, with no evidence "
                "from a source "
                "it did not use"
            )
    if rejected_sources is not None:
        # Only evidence that arrived after the decision can reopen it: a note
        # created since, from a source the rejected draft did not use. What
        # research happens to find differs run to run, so it never reopens one.
        new = {
            s.get("source")
            for s in support
            if (s.get("noteId") or s.get("packed"))
            and after(s.get("seenAt"), rejected_at)
        } - rejected_sources
        if not new:
            return (
                "the product owner rejected this theme before; no evidence from a "
                "new source"
            )
    return None


async def duplicates_of(
    run: HubRun, key: str, draft: Dict[str, Any]
) -> List[Dict[str, Any]]:
    """The open Opportunities the decision model calls possibly the same change as
    this finished draft (its title and summary), most likely first; [] when the
    check could not run."""
    opps = run.request.opportunities
    ps = await same_change(
        run,
        key,
        f"{draft.get('title') or ''}. {draft.get('summary') or ''}",
        [(o.title, o.problem) for o in opps],
    )
    if ps is None:
        return []
    found = [
        {
            "code": o.code,
            "title": o.title,
            "problem": o.problem[:400],
            "stage": o.stage,
            "rejectedFeedback": o.rejected_feedback,
            "sameChange": round(p, 3),
        }
        for o, p in zip(opps, ps)
        if p >= SAME_CHANGE_SHOWN
    ]
    return sorted(found, key=lambda o: -o["sameChange"])


def build_reviewer_graph(run: HubRun, memory_themes: Dict[str, Dict[str, Any]]):
    req = run.request

    def plan(state: SubagentState):
        drafts = state.get("drafts") or {}
        done = state.get("verdicts") or {}
        asked = state["messages"][-1].content if state.get("messages") else ""
        keys = keys_named(str(asked), list(drafts)) or list(drafts)
        keys = [k for k in keys if k not in done]
        if not keys:
            return [Send("report", {"key": ""})]
        return [
            Send(
                "review_one",
                {"key": k, "drafts": drafts, "themes": state.get("themes") or {}},
            )
            for k in keys
        ]

    async def review_one(state: SubagentState) -> Dict[str, Any]:
        key = state["key"]
        draft = state["drafts"][key]
        theme = (state.get("themes") or {}).get(key) or {}
        started = time.monotonic()
        remembered = memory_themes.get(key) or {}
        if remembered.get("status") not in ("rejected", "drafted"):
            # Renamed since? The same notes mean the same theme.
            alias = match_by_notes(memory_themes, note_ids_of(theme.get("refs") or []))
            if alias:
                remembered = memory_themes[alias]
        rejected_sources = (
            set(remembered.get("sources") or [PERSON])
            if remembered.get("status") == "rejected"
            else None
        )
        proposed = (
            str(remembered.get("runId") or "an earlier run")
            if remembered.get("status") == "drafted"
            else None
        )
        if req.decision_checks and req.opportunities and not proposed:
            draft = {**draft, "duplicates": await duplicates_of(run, key, draft)}
        reason = code_checks(
            run,
            draft,
            theme,
            rejected_sources,
            proposed,
            rejected_at=remembered.get("rejectedAt"),
        )
        if reason:
            run.step(f"review:{key}", "dropped", started, reason=reason)
            return {"verdicts": {key: {"passed": False, "reason": reason}}}
        role = run.roles["reviewer"].model_copy(
            update={"answer_schema": REVIEW_SCHEMA, "schema_name": "submit_review"}
        )
        body = {
            "draft": {
                k: draft[k] for k in ("title", "summary", "prd", "claims", "questions")
            },
            "strategyGoal": next(
                (
                    g.statement
                    for g in req.strategy.goals
                    if g.id == draft.get("strategyGoalId")
                ),
                None,
            ),
            "signals": [
                {
                    "ref": s["ref"],
                    "source": s.get("source"),
                    "text": (s.get("text") or s.get("quote") or "")[:600],
                }
                for s in draft["signals"]
            ],
            "similarOpportunities": (draft.get("duplicates") or [])
            + (draft.get("similar") or []),
            "rejectedBefore": (
                {
                    "title": remembered.get("title"),
                    "feedback": remembered.get("rejectedFeedback"),
                    "sources": sorted(rejected_sources or []),
                }
                if rejected_sources is not None
                else None
            ),
        }
        out = await run.guard.structured(
            "reviewer",
            role,
            "Review this draft against the goal spec.\n\n"
            + json.dumps(body, ensure_ascii=False),
        )
        if out.status != "ok" or not out.value:
            if out.status == "budget":
                run.stopped_for_budget = True
            reason = f"not reviewed ({out.status})"
            run.step(f"review:{key}", out.status, started, reason=reason)
            return {"verdicts": {key: {"passed": False, "reason": reason}}}
        v = out.value
        yes = {
            k: str((v.get(k) or {}).get("answer")) == "yes"
            for k in ("supported", "not_duplicate", "fits_strategy")
        }
        notes = "; ".join(
            f"{k}: {(v.get(k) or {}).get('evidence', '')}"[:200] for k in yes
        )
        reviewer = {
            "supported": yes["supported"],
            "notDuplicate": yes["not_duplicate"],
            "fitsStrategy": yes["fits_strategy"],
            "notes": notes[:600],
        }
        failed = [k for k, ok in yes.items() if not ok]
        verdict = {
            "passed": not failed,
            "reviewer": reviewer,
            "reason": (
                "reviewer said no to "
                + ", ".join(failed)
                + ": "
                + "; ".join(
                    str((v.get(k) or {}).get("evidence", ""))[:160] for k in failed
                )
                if failed
                else None
            ),
        }
        run.step(
            f"review:{key}",
            "passed" if not failed else "dropped",
            started,
            cost_usd=round(out.cost_usd, 4),
            model=out.model,
            reason=verdict["reason"],
        )
        return {"verdicts": {key: verdict}}

    def report(state: SubagentState) -> Dict[str, Any]:
        verdicts = state.get("verdicts") or {}
        lines: List[str] = [
            f"- {k}: " + ("passed" if v["passed"] else f"dropped ({v['reason']})")
            for k, v in verdicts.items()
        ]
        text = "Reviewed:\n" + "\n".join(lines) if lines else "Nothing to review."
        return {"messages": [AIMessage(content=text)]}

    g = StateGraph(SubagentState)
    g.add_node("review_one", review_one)
    g.add_node("report", report)
    g.add_conditional_edges(START, plan, ["review_one", "report"])
    g.add_edge("review_one", "report")
    g.add_edge("report", END)
    return g.compile(name="product_hub_reviewer")
