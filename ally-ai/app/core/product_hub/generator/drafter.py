"""The drafter subagent: one structured call per theme, side by side.

    plan --Send(theme)--> draft_one (parallel) --> report

Each call writes the draft PRD (every required section), a two-sentence summary,
claims with the refs that support them, the strategy goal it serves (or none), and
questions with proposed answers and people to ask. The people are chosen from
candidates code computed (rule 3): the authors of the theme's notes, people listed for
an expertise in Settings, and the leaders and workers of similar Opportunities.
Just before it, `lookup.py` reads what Ally already has. Code keeps only refs from the
theme and recipients from those candidates; the reviewer checks the rest.
"""

from __future__ import annotations

import json
import re
import time
from typing import Any, Dict, List, Optional

from langchain_core.messages import AIMessage
from langgraph.graph import END, START, StateGraph
from langgraph.types import Send

from app.core.product_hub.generator.lookup import look_up
from app.core.product_hub.generator.mini_prd import (
    MINI_PRD_SCHEMA,
    read_mini_prd,
    rejections_for,
)
from app.core.product_hub.generator.runtime import BudgetSpentError, HubRun
from app.core.product_hub.generator.signals import cosine, keys_named
from app.core.product_hub.generator.state import SubagentState

#: Similar Opportunities shown to the drafter (and whose people are candidates).
SIMILAR_TOP = 3
SIMILAR_SIM = 0.70
#: Drafts per call beyond the run's limit, so a reviewer drop can be replaced.
SPARE_DRAFTS = 2


def draft_schema(
    sections: List[str],
    labels: Optional[Dict[str, str]] = None,
    type_keys: Optional[List[str]] = None,
) -> Dict[str, Any]:
    labels = labels or {}
    question_props: Dict[str, Any] = {
        "text": {"type": "string"},
        "proposedAnswers": {"type": "array", "items": {"type": "string"}},
        "recipients": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "userId": {"type": "string"},
                    "why": {
                        "type": "string",
                        "enum": ["author", "expertise", "similar_work"],
                    },
                },
                "required": ["userId", "why"],
            },
        },
    }
    if labels:
        question_props["criterionKey"] = {
            "type": "string",
            "description": "The criterion this question would settle, or 'none'.",
        }
    schema: Dict[str, Any] = {
        "type": "object",
        "properties": {
            "title": {"type": "string"},
            "summary": {"type": "string", "description": "At most two sentences."},
            "strategyGoalId": {
                "type": "string",
                "description": "The goal id it serves, or 'none'.",
            },
            "prd": {
                "type": "object",
                "properties": {
                    s: (
                        {"type": "string", "description": labels[s]}
                        if s in labels
                        else {"type": "string"}
                    )
                    for s in sections
                },
                "required": list(sections),
            },
            "miniPrd": MINI_PRD_SCHEMA,
            "claims": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "section": {"type": "string"},
                        "text": {"type": "string"},
                        "signalRefs": {"type": "array", "items": {"type": "string"}},
                    },
                    "required": ["section", "text", "signalRefs"],
                },
            },
            "questions": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": question_props,
                    "required": ["text", "proposedAnswers", "recipients"],
                },
            },
        },
        "required": [
            "title",
            "summary",
            "strategyGoalId",
            "prd",
            "miniPrd",
            "claims",
            "questions",
        ],
    }
    if type_keys:
        schema["properties"]["typeKey"] = {
            "type": "string",
            "enum": list(type_keys),
            "description": "The idea type this is.",
        }
        schema["required"].append("typeKey")
    return schema


_UUID = re.compile(
    r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", re.I
)


def readable_ids(text: str, goals: Dict[str, str]) -> str:
    """No raw ids in an answer people read (12-18, prod: "(Goal fd73...)"): a goal id,
    with a "goal" before it, becomes the goal's statement in quotes; any other id goes.
    """

    def swap(m: "re.Match[str]") -> str:
        words = goals.get(m.group(2))
        return f"\u201c{words.strip()}\u201d" if words else ""

    out = re.sub(r"(?i)\b(goal\s+)?(" + _UUID.pattern + ")", swap, text)
    out = re.sub(r"\(\s*\)", "", out)
    out = re.sub(r"[ \t]{2,}", " ", out)
    return re.sub(r" ([.,;:)])", r"\1", out).strip()


#: What people read on an answer with no claim. The model sometimes sends it as one.
NO_SOURCE = "no source yet"


def read_claims(raw: Any, signals: Dict[str, Dict[str, Any]]) -> List[Dict[str, Any]]:
    """The claims as the draft keeps them. A claim cites only this theme's signals that
    are sent with the draft (evidence against it is not), and one left with none fails
    review. The words "No source yet" are not a claim (12-22: good drafts were dropped
    for them)."""
    citable = {r for r, s in signals.items() if s.get("bears") != "contradicts"}
    return [
        {
            "section": str(c.get("section") or ""),
            "text": str(c["text"]).strip(),
            "signalRefs": [r for r in (c.get("signalRefs") or []) if r in citable],
        }
        for c in (raw if isinstance(raw, list) else [])
        if isinstance(c, dict)
        and str(c.get("text") or "").strip()
        and str(c["text"]).strip().strip(".").lower() != NO_SOURCE
    ]


def theme_signals(state: SubagentState, key: str) -> Dict[str, Dict[str, Any]]:
    theme = (state.get("themes") or {})[key]
    out = dict(theme["signals"])
    for f in (state.get("findings") or {}).get(key) or []:
        out.setdefault(f["ref"], f)
    return out


def candidates(
    run: HubRun,
    signals: Dict[str, Dict[str, Any]],
    similar: List[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    """Who may be asked, and why (code, rule 3)."""
    req = run.request
    names = {p.user_id: p.name for p in req.people}
    out: Dict[tuple, Dict[str, Any]] = {}
    for s in signals.values():
        uid = s.get("authorUserId")
        if uid and s.get("noteId"):
            out[(uid, "author")] = {
                "userId": uid,
                "name": s.get("authorName") or names.get(uid) or uid,
                "why": "author",
            }
    for p in req.people:
        if p.expertise:
            out[(p.user_id, "expertise")] = {
                "userId": p.user_id,
                "name": p.name,
                "why": "expertise",
                "expertise": p.expertise,
            }
    for o in similar:
        for uid in [o.get("leaderUserId"), *(o.get("workerUserIds") or [])]:
            # ally-be accepts packed people or note authors only.
            if uid and uid in names:
                out[(uid, "similar_work")] = {
                    "userId": uid,
                    "name": names.get(uid) or uid,
                    "why": "similar_work",
                    "opportunity": o["code"],
                }
    return list(out.values())


async def similar_opportunities(run: HubRun, theme: Dict[str, Any]):
    opps = run.request.opportunities
    if not opps:
        return []
    texts = [f"{theme['title']}. {theme['problem']}"] + [
        f"{o.title}. {o.problem}" for o in opps
    ]
    vectors = await run.embed(texts)
    scored = sorted(
        ((cosine(vectors[0], v), o) for v, o in zip(vectors[1:], opps)),
        key=lambda x: -x[0],
    )
    return [
        {
            "code": o.code,
            "title": o.title,
            "problem": o.problem[:400],
            "stage": o.stage,
            "rejectedFeedback": o.rejected_feedback,
            "leaderUserId": o.leader_user_id,
            "workerUserIds": o.worker_user_ids,
            "similarity": round(sim, 3),
        }
        for sim, o in scored[:SIMILAR_TOP]
        if sim >= SIMILAR_SIM
    ]


async def past_rejections(run: HubRun, theme: Dict[str, Any]) -> List[Dict[str, Any]]:
    """What the product owner turned down before, and why, for this theme's draft."""
    past = [f for f in run.request.feedback if f.title]
    if not past:
        return []
    vectors = await run.embed(
        [f"{theme['title']}. {theme['problem']}"]
        + [f"{f.title}. {(f.prd or '')[:600]}" for f in past]
    )
    return rejections_for(past, [cosine(vectors[0], v) for v in vectors[1:]])


def build_drafter_graph(run: HubRun):
    req = run.request
    # Piece 12: with the Opportunity case's criteria, the draft answers them, as the
    # manual interview does; otherwise the older PRD sections.
    case = list(req.case_criteria)
    labels = {c.key: c.label for c in case}
    sections = (
        [c.key for c in case]
        or list(req.prd_sections)
        or [
            "problem",
            "users",
            "evidence",
            "scope",
        ]
    )
    goal_ids = {g.id for g in req.strategy.goals}

    def plan(state: SubagentState):
        themes = state.get("themes") or {}
        asked = state["messages"][-1].content if state.get("messages") else ""
        eligible = [k for k, t in themes.items() if t.get("meetsBar")]
        keys = keys_named(str(asked), eligible) or eligible
        keys = keys[: max(0, req.max_drafts) + SPARE_DRAFTS]
        if not keys:
            return [Send("report", {"key": ""})]
        return [
            Send(
                "draft_one",
                {
                    "key": k,
                    "themes": themes,
                    "findings": state.get("findings") or {},
                },
            )
            for k in keys
        ]

    async def draft_one(state: SubagentState) -> Dict[str, Any]:
        key = state["key"]
        theme = state["themes"][key]
        started = time.monotonic()
        signals = theme_signals(state, key)
        try:
            similar = await similar_opportunities(run, theme)
            rejected = await past_rejections(run, theme)
        except BudgetSpentError:
            run.stopped_for_budget = True
            run.step(f"draft:{key}", "budget", started)
            return {}
        people = candidates(run, signals, similar)
        signals.update(await look_up(run, key, theme, signals))
        role = run.roles["drafter"].model_copy(
            update={
                "answer_schema": draft_schema(
                    sections, labels, [t.key for t in req.types]
                ),
                "schema_name": "submit_draft",
            }
        )
        body = {
            "theme": {"key": key, "title": theme["title"], "problem": theme["problem"]},
            "signals": [
                {
                    "ref": r,
                    "source": s.get("source"),
                    "text": (s.get("text") or s.get("quote") or "")[:800],
                    **({"bears": s["bears"]} if s.get("bears") else {}),
                }
                for r, s in signals.items()
            ],
            **(
                {
                    "caseCriteria": [
                        {"key": c.key, "label": c.label, "check": c.check} for c in case
                    ]
                }
                if case
                else {"requiredSections": sections}
            ),
            **(
                {"types": [{"key": t.key, "name": t.name} for t in req.types]}
                if req.types
                else {}
            ),
            "strategyGoals": [
                {"id": g.id, "statement": g.statement} for g in req.strategy.goals
            ],
            "similarOpportunities": similar,
            **({"rejectedBefore": rejected} if rejected else {}),
            "peopleYouMayAsk": people,
            **(
                {
                    "questionLimits": {
                        "atLeast": req.question_limits.min,
                        "atMost": req.question_limits.max,
                    }
                }
                if req.question_limits
                else {}
            ),
        }
        out = await run.guard.structured(
            "drafter",
            role,
            "Write the draft Opportunity for this theme.\n\n"
            + json.dumps(body, ensure_ascii=False),
        )
        if out.status == "budget":
            run.stopped_for_budget = True
        run.step(
            f"draft:{key}",
            out.status,
            started,
            cost_usd=round(out.cost_usd, 4),
            model=out.model,
            error=out.error,
        )
        v = out.value or {}
        if out.status != "ok" or not v:
            return {}
        allowed = {(p["userId"], p["why"]) for p in people}
        goal = str(v.get("strategyGoalId") or "none")
        goal_words = {g.id: g.statement for g in req.strategy.goals}
        claims = read_claims(v.get("claims"), signals)
        questions = [
            {
                "text": str(q.get("text") or "").strip(),
                "proposedAnswers": [
                    str(a).strip()
                    for a in q.get("proposedAnswers") or []
                    if str(a).strip()
                ],
                "recipients": [
                    {"userId": r["userId"], "why": r["why"]}
                    for r in q.get("recipients") or []
                    if isinstance(r, dict)
                    and (r.get("userId"), r.get("why")) in allowed
                ],
                **(
                    {"criterionKey": q["criterionKey"]}
                    if q.get("criterionKey") in labels
                    else {}
                ),
            }
            for q in v.get("questions") or []
            if isinstance(q, dict) and str(q.get("text") or "").strip()
        ]
        type_key = str(v.get("typeKey") or "")
        draft = {
            "themeKey": key,
            **({"typeKey": type_key} if type_key in {t.key for t in req.types} else {}),
            "title": str(v.get("title") or theme["title"]).strip(),
            "summary": str(v.get("summary") or "").strip(),
            "prd": {
                s: readable_ids(
                    str((v.get("prd") or {}).get(s) or "").strip(), goal_words
                )
                for s in sections
            },
            "miniPrd": read_mini_prd(
                v.get("miniPrd"), signals, lambda t: readable_ids(t, goal_words)
            ),
            "signals": list(signals.values()),
            "claims": claims,
            "questions": questions,
            "strategyGoalId": goal if goal in goal_ids else None,
            "exploration": goal not in goal_ids,
            "similar": similar,
        }
        return {"drafts": {key: draft}}

    def report(state: SubagentState) -> Dict[str, Any]:
        drafts = state.get("drafts") or {}
        text = (
            "Drafted: "
            + ", ".join(
                f"{k} ("
                + (
                    "exploration"
                    if d.get("exploration")
                    else f"goal {d.get('strategyGoalId')}"
                )
                + ")"
                for k, d in drafts.items()
            )
            if drafts
            else "Nothing drafted."
        )
        if run.stopped_for_budget:
            text += "\nThe run's budget is spent: finish now."
        return {"messages": [AIMessage(content=text)]}

    g = StateGraph(SubagentState)
    g.add_node("draft_one", draft_one)
    g.add_node("report", report)
    g.add_conditional_edges(START, plan, ["draft_one", "report"])
    g.add_edge("draft_one", "report")
    g.add_edge("report", END)
    return g.compile(name="product_hub_drafter")
