"""The reviewer subagent: the goal spec, checked per draft, side by side.

    plan --Send(draft)--> review_one (parallel) --> report

Small slips are put right first (`slips.py`), an answer left empty is written once
more, and an unsourced claim gets one repair try (`sourcing.py`, all 12-25). Code
checks come next (rule 3), and a draft that fails any is dropped without a review:

- the summary has at most two sentences; every required PRD section is filled;
- every claim cites at least one signal of the draft; every note is from the run's
  inputs and every other signal came back from a gateway tool in this run;
- the theme meets the evidence bar on its own signals, unless a person picked it;
- every question has 2 to 4 proposed answers;
- not a theme it already proposed (its draft waits with the product owner, or became
  an Opportunity);
- like a rejected one (an Opportunity, or a draft the product owner rejected; the
  decision model, asked about every one, says the same change:
  decisions.SAME_CHANGE_MIN) only with a signal from a source the rejected one did
  not use.

Then one model call answers the goal spec's three judgement questions (supported,
not a duplicate, fits strategy). A "no" to the first or last drops the draft. A
duplicate needs both models (12-25, `overlap`): when only one says so, the draft goes
to the product owner with a remark naming the other work. Every drop keeps its reason
for the run report (owner, 12-15: a draft that fails is dropped).

With the Opportunity case's criteria (the checklist people edit in Settings), the same
call says whether each answer passes its check. The answers that don't are rewritten
once, from the same signals, and the draft is reviewed again. What still fails never
drops the draft: it goes to the product owner marked not met, and ally-be doesn't
count it as evidence.
"""

from __future__ import annotations

import json
import re
import time
from datetime import datetime
from typing import Any, Dict, List, Optional, Set, Tuple

from langchain_core.messages import AIMessage
from langgraph.graph import END, START, StateGraph
from langgraph.types import Send

from app.core.product_hub.generator.decisions import (
    SAME_CHANGE_MIN,
    SAME_CHANGE_SHOWN,
    same_change,
)
from app.core.product_hub.generator.drafter import read_claims, readable_ids
from app.core.product_hub.generator.memory import match_by_notes, note_ids_of
from app.core.product_hub.generator.runtime import NOT_GOOD, HubRun
from app.core.product_hub.generator.signals import (
    BELOW_BAR,
    CONTEXT_SOURCES,
    PERSON,
    PERSON_SOURCES,
    SIZING_SOURCES,
    keys_named,
    meets_bar,
    packed_ref,
    sentences,
    shown,
)
from app.core.product_hub.generator.slips import tidy
from app.core.product_hub.generator.sourcing import source_or_remove, unsourced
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


#: Rewrites of the answers that fail the checklist, before the draft goes on.
CHECKLIST_REWRITES = 1

CHECKLIST_ASK = (
    "\n\nAlso judge the draft's prd against caseCriteria, one entry per criterion key "
    "in `checklist`: yes only when the answer passes its check as worded. An answer "
    "that says something is unknown, or only restates the check, is a no. For a no, "
    "the evidence is one plain sentence saying what is missing."
)


#: 12-23: asked only when Settings' definitions came with the run.
GOOD_ASK = (
    "\n\nAlso answer good_opportunity: by the definitions, is this a good opportunity, "
    "neither too big nor too small? Say no only when a definition plainly rules it "
    "out; a missing detail is not a no, and neither is repeating other work, which is "
    "not_duplicate's question alone. For a no, the evidence is one plain sentence "
    'that starts "This looks too big, because", "This looks too small, because" or '
    '"This doesn\'t look like an opportunity yet, because" and names what shows it.'
)


def review_schema(keys: List[str], good: bool = False) -> Dict[str, Any]:
    """The review's answer, with one judgement per criterion when there are any, and
    one against the definitions when they were sent."""
    one = REVIEW_SCHEMA["properties"]["supported"]
    base = REVIEW_SCHEMA
    if good:
        base = {
            **base,
            "properties": {**base["properties"], "good_opportunity": one},
            "required": [*base["required"], "good_opportunity"],
        }
    if not keys:
        return base
    return {
        **base,
        "properties": {
            **base["properties"],
            "checklist": {
                "type": "object",
                "properties": {k: one for k in keys},
                "required": list(keys),
            },
        },
        "required": [*base["required"], "checklist"],
    }


def rewrite_schema(keys: List[str]) -> Dict[str, Any]:
    return {
        "type": "object",
        "properties": {
            "answers": {
                "type": "object",
                "properties": {k: {"type": "string"} for k in keys},
                "required": list(keys),
            },
            "claims": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "section": {"type": "string", "enum": list(keys)},
                        "text": {"type": "string"},
                        "signalRefs": {"type": "array", "items": {"type": "string"}},
                    },
                    "required": ["section", "text", "signalRefs"],
                },
            },
        },
        "required": ["answers", "claims"],
    }


def checklist_of(value: Dict[str, Any], keys: List[str]) -> List[Dict[str, Any]]:
    """Every criterion judged; one the reviewer left out is not met (never assumed)."""
    raw = value.get("checklist")
    raw = raw if isinstance(raw, dict) else {}
    out = []
    for k in keys:
        v = raw.get(k)
        v = v if isinstance(v, dict) else {}
        met = v.get("answer") == "yes"
        why = str(v.get("evidence") or "").strip()[:300]
        out.append(
            {"key": k, "met": met, "why": "" if met else why or "It was not checked."}
        )
    return out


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
    picked: bool = False,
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
    bare = unsourced(draft)
    if bare:
        return f"claim without a cited signal: {bare[0]['text'][:60]!r}"
    # ally-be's gate drops a draft whose claim cites a signal it does not list (12-18:
    # the drafter did that on 1 of 4 eval runs), so the reviewer sends it back first.
    stray = [r for c in claims for r in c.get("signalRefs") or [] if r not in signals]
    if stray:
        return f"a claim cites {stray[0]}, a signal the draft does not list"
    support = [s for s in signals.values() if s.get("bears") != "contradicts"]
    # A person who picked it has weighed how little there is (ally-be's gate agrees).
    missing = None if picked else meets_bar(support, req.evidence_bar)
    if missing:
        return f"{BELOW_BAR}: {missing}"
    for q in draft.get("questions") or []:
        if not 2 <= len(q.get("proposedAnswers") or []) <= 4:
            return f"question without 2 to 4 proposed answers: {q['text'][:60]!r}"
    for o in draft.get("duplicates") or []:
        # The decision model's P(same change) against every open Opportunity, never
        # cosine (12-17: unrelated pairs reached 0.86, true duplicates ranked 6th to
        # 39th). Work nobody turned down waits for the reviewer's word (`overlap`).
        if o["sameChange"] < SAME_CHANGE_MIN or not turned_down(o):
            continue
        # A manual Opportunity started as a person's idea: its known source is a person.
        known = PERSON_SOURCES | SIZING_SOURCES | CONTEXT_SOURCES
        if not ({s.get("source") for s in support} - known):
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


def turned_down(o: Dict[str, Any]) -> bool:
    return bool(o.get("rejectedFeedback")) or str(o.get("stage") or "").lower() in (
        "rejected",
        "closed_rejected",
    )


def overlap(
    draft: Dict[str, Any], reviewer_says: bool, evidence: str
) -> Tuple[Optional[str], Optional[str]]:
    """What the other work means for this draft: (why it is dropped, or the remark it
    goes to the product owner with). The two models judge only whether it is the same
    change; both must say so to drop it, and code decides what its stage means."""
    found = [
        o
        for o in draft.get("duplicates") or []
        if o["sameChange"] >= SAME_CHANGE_MIN and not turned_down(o)
    ]
    support = [s for s in draft["signals"] if s.get("bears") != "contradicts"]

    def released(o: Dict[str, Any]) -> bool:
        return str(o.get("stage") or "").lower() == "released"

    def raised_since(o: Dict[str, Any]) -> bool:
        """Someone wrote about it after it was released."""
        return any(
            s.get("noteId") and after(s.get("seenAt"), o.get("releasedAt"))
            for s in support
        )

    def name(o: Dict[str, Any]) -> str:
        title = str(o["title"]).strip()[:80]
        code = f"{o['code']}, " if o.get("code") else ""
        return f"{code}\u201c{title}\u201d"

    if reviewer_says:
        for o in found:
            if not released(o):
                return (
                    f"duplicate of {o.get('code') or 'an Opportunity'} "
                    f"({o['title'][:60]})",
                    None,
                )
            if not raised_since(o):
                return f"already released as {o.get('code')} ({o['title'][:60]})", None
    elif not found:
        return None, None
    # What the reviewer named, when the decision model found nothing.
    codes = re.findall(r"OPP-\d+", evidence)
    named = found or [
        o
        for o in [*(draft.get("duplicates") or []), *(draft.get("similar") or [])]
        if o.get("code") in codes
    ]
    if not named:
        return None, "This may overlap with other work on the Roadmap."
    # Open work matters more to the decision than finished work.
    o = sorted(named, key=released)[0]
    if released(o):
        return None, f"This may overlap with {name(o)}, which is already released."
    if turned_down(o):
        return None, f"This may overlap with {name(o)}, which was turned down."
    return None, f"This may overlap with {name(o)}."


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
            "releasedAt": o.released_at,
            "sameChange": round(p, 3),
        }
        for o, p in zip(opps, ps)
        if p >= SAME_CHANGE_SHOWN
    ]
    return sorted(found, key=lambda o: -o["sameChange"])


def build_reviewer_graph(run: HubRun, memory_themes: Dict[str, Dict[str, Any]]):
    req = run.request
    case = list(req.case_criteria)
    case_keys = [c.key for c in case]
    required = {c.key for c in case if c.required}
    optional = set(case_keys) - required
    #: The themes a person picked; the agent's own picks keep every rule.
    picked = {
        c.theme_key
        for c in req.candidates
        if (req.owner_chosen if c.picked is None else c.picked)
    }

    async def rewrite(
        key: str, draft: Dict[str, Any], unmet: List[Dict[str, Any]]
    ) -> Optional[Dict[str, Any]]:
        """The draft with its failing answers written again from the same signals, or
        None when the call gave nothing new."""
        started = time.monotonic()
        failing = {x["key"]: x["why"] for x in unmet}
        role = run.roles["drafter"].model_copy(
            update={
                "answer_schema": rewrite_schema(list(failing)),
                "schema_name": "submit_rewrite",
            }
        )
        body = {
            "title": draft["title"],
            "summary": draft["summary"],
            "answers": draft["prd"],
            "failed": [
                {
                    "key": c.key,
                    "label": c.label,
                    "check": c.check,
                    "missing": failing[c.key],
                }
                for c in case
                if c.key in failing
            ],
            "signals": [
                {
                    "ref": s["ref"],
                    "source": s.get("source"),
                    "text": shown(s),
                }
                for s in draft["signals"]
            ],
            "strategyGoals": [
                {"id": g.id, "statement": g.statement} for g in req.strategy.goals
            ],
        }
        out = await run.guard.structured(
            "drafter",
            role,
            "These answers of your draft failed their checks. Write only those again, "
            "from the signals only, in one to three plain sentences each. Where the "
            "signals can't settle one, say plainly what is unknown: never invent it. "
            "Add a claim, with its refs, for each fact you newly rely on.\n\n"
            + json.dumps(body, ensure_ascii=False),
        )
        if out.status == "budget":
            run.stopped_for_budget = True
        run.step(
            f"rewrite:{key}",
            out.status,
            started,
            cost_usd=round(out.cost_usd, 4),
            model=out.model,
            error=out.error,
        )
        v = out.value or {}
        goals = {g.id: g.statement for g in req.strategy.goals}
        given = v.get("answers") if isinstance(v.get("answers"), dict) else {}
        answers = {
            k: readable_ids(str(given.get(k) or "").strip(), goals) for k in failing
        }
        answers = {k: t for k, t in answers.items() if t and t != draft["prd"].get(k)}
        if out.status != "ok" or not answers:
            return None
        claims = [
            c
            for c in read_claims(
                v.get("claims"), {s["ref"]: s for s in draft["signals"]}
            )
            if c["section"] in answers and c["signalRefs"]
        ]
        return {
            **draft,
            "prd": {**draft["prd"], **answers},
            # A rewritten answer's old claims no longer describe it.
            "claims": [c for c in draft["claims"] if c["section"] not in answers]
            + claims,
        }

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
        draft = tidy(draft, optional)
        blank = [
            {"key": k, "why": "It was left empty."}
            for k in case_keys
            if k in draft["prd"] and not draft["prd"][k]
        ]
        if blank and not proposed and not run.stopped_for_budget:
            draft = await rewrite(key, draft, blank) or draft
        if req.decision_checks and req.opportunities and not proposed:
            draft = {**draft, "duplicates": await duplicates_of(run, key, draft)}

        def check(d: Dict[str, Any]) -> Optional[str]:
            return code_checks(
                run,
                d,
                theme,
                rejected_sources,
                proposed,
                rejected_at=remembered.get("rejectedAt"),
                picked=key in picked,
            )

        reason = check(draft)
        if unsourced(draft) and not run.stopped_for_budget:
            # One try, unless the draft fails another check anyway.
            sourced = [c for c in draft["claims"] if c.get("signalRefs")]
            other = check({**draft, "claims": sourced}) if sourced else None
            fixed = None if other else await source_or_remove(run, key, draft)
            if fixed:
                draft = tidy(fixed, optional)
                reason = check(draft)
            else:
                reason = other or reason
        if reason:
            run.step(f"review:{key}", "dropped", started, reason=reason)
            return {"verdicts": {key: {"passed": False, "reason": reason}}}
        verdict = await judge(key, draft, remembered, rejected_sources)
        for _ in range(CHECKLIST_REWRITES):
            unmet = [
                x
                for x in (verdict.get("reviewer") or {}).get("checklist") or []
                if not x["met"] and x["key"] in required
            ]
            if not verdict["passed"] or not unmet or run.stopped_for_budget:
                break
            better = await rewrite(key, draft, unmet)
            # The rewrite may not break a rule the first version kept.
            if not better or check(better):
                break
            again = await judge(key, better, remembered, rejected_sources)
            # Never lose a good draft to its rewrite: keep the version that passed.
            if not again["passed"] or unmet_count(again) >= unmet_count(verdict):
                break
            draft, verdict = better, again
        return {"verdicts": {key: verdict}, "drafts": {key: draft}}

    def unmet_count(verdict: Dict[str, Any]) -> int:
        items = (verdict.get("reviewer") or {}).get("checklist") or []
        return sum(1 for x in items if not x["met"] and x["key"] in required)

    async def judge(
        key: str,
        draft: Dict[str, Any],
        remembered: Dict[str, Any],
        rejected_sources: Optional[Set[str]],
    ) -> Dict[str, Any]:
        """One model review of one version of a draft, as a verdict."""
        started = time.monotonic()
        role = run.roles["reviewer"].model_copy(
            update={
                "answer_schema": review_schema(case_keys, bool(req.definitions)),
                "schema_name": "submit_review",
            }
        )
        body = {
            "draft": {
                k: draft[k]
                for k in ("title", "summary", "prd", "miniPrd", "claims", "questions")
                if k in draft
            },
            **(
                {
                    "caseCriteria": [
                        {"key": c.key, "label": c.label, "check": c.check} for c in case
                    ]
                }
                if case
                else {}
            ),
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
                    "text": shown(s),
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
            "Review this draft against the goal spec."
            + (CHECKLIST_ASK if case else "")
            + (GOOD_ASK if req.definitions else "")
            + "\n\n"
            + json.dumps(body, ensure_ascii=False),
        )
        if out.status != "ok" or not out.value:
            if out.status == "budget":
                run.stopped_for_budget = True
            reason = f"not reviewed ({out.status})"
            run.step(f"review:{key}", out.status, started, reason=reason)
            return {"passed": False, "reason": reason}
        v = out.value
        yes = {
            k: str((v.get(k) or {}).get("answer")) == "yes"
            for k in ("supported", "not_duplicate", "fits_strategy")
        }
        notes = "; ".join(
            f"{k}: {(v.get(k) or {}).get('evidence', '')}"[:200] for k in yes
        )
        drop, remark = overlap(
            draft,
            not yes["not_duplicate"],
            str((v.get("not_duplicate") or {}).get("evidence") or ""),
        )
        yes["not_duplicate"] = drop is None
        reviewer = {
            "supported": yes["supported"],
            "notDuplicate": yes["not_duplicate"],
            "fitsStrategy": yes["fits_strategy"],
            "notes": notes[:600],
            **({"checklist": checklist_of(v, case_keys)} if case else {}),
        }
        failed = [k for k, ok in yes.items() if not ok]
        good = v.get("good_opportunity") or {}
        misfit = (
            str(good.get("evidence") or "").strip()[:500] or NOT_GOOD
            if req.definitions and str(good.get("answer")) == "no"
            else None
        )
        if misfit and key in picked:
            # The product owner asked for this one: they read why it doesn't fit.
            remark = " ".join(x for x in (misfit, remark) if x)
            misfit = None
        if remark:
            reviewer["remark"] = remark
        if misfit and not failed:
            run.step(f"review:{key}", "dropped", started, reason=misfit)
            return {
                "passed": False,
                "reason": f"{NOT_GOOD}: {misfit}",
                "unfit": misfit,
            }
        said = "; ".join(
            str((v.get(k) or {}).get("evidence", ""))[:160]
            for k in failed
            if k != "not_duplicate"
        )
        verdict = {
            "passed": not failed,
            "reviewer": reviewer,
            "reason": (
                drop
                or (
                    f"reviewer said no to {', '.join(failed)}: {said}"
                    if failed
                    else None
                )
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
        return verdict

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
