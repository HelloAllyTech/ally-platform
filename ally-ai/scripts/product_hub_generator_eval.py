"""Live eval of the Hub weekly generator (chunk 13g) on planted weeks.

Real Gemini models and embeddings, ally-be faked by `FakeGeneratorGateway` (its
`submit_drafts` gate and read tools), memory in an in-memory store. Every grader is
code, over what reached `submit_drafts` (the run's final state), because each item's
right answer is planted by construction (`expect` in the fixture):

  no_single_note    every draft carries at least two bar signals (one per person)
  themes_found      each planted theme is exactly one draft; nothing else is drafted
  many_to_many      the note on two themes is cited by both drafts
  no_duplicates     neither the duplicate nor the rejected look-alike is drafted
  claims_sourced    every claim cites the draft's signals; the gate refused nothing
  questions_usable  every question has 2-4 answers and someone to ask (code), and is
                    printed for reading
  quiet             a second run on the same notes submits nothing, with no model call
  rejection_learned the owner rejects a theme's draft; next week, with a new note from
                    the same source, it is not drafted, and the decision is in memory
  budget_holds      a $0.01 cap: one submit, spend within the cap
  cost              spend per full planted week (no grader: recorded)

With --sources (piece 7, 12-18), two themes nobody wrote a note about are planted,
built only from packed signals, so every new source starts at least one:

  every_source      each planted theme is exactly one draft, citing at least two of
                    its own packed signals and no note
  sources_alone     no draft lumps the two planted themes together

With --analytics, the Analytics totals can be looked up:

  figures_on_theme     the figures about AI cost are cited by no draft
  figures_never_alone  no draft rests on figures only

With --codebase (12-23), each week plants what Ally already has: one fact that answers
part of a theme, and one that only shares its words:

  existing_cited       the theme's draft cites the fact that answers part of it
  unrelated_left_out   the fact that only shares words is cited by no draft
  existing_adds_none   no draft rests on what exists alone

With --traps (12-17), two planted cases from the 12-16 prod run are added:

  no_lumping        three people's three different onboarding asks are not one draft
  bugs_not_drafted  two people reporting one broken email is not drafted (Bug Hunter's)

--drafter/--critic/--backup pick the models the way Settings › Models does (any id
the run guard can build: Gemini, OpenAI, or an OpenRouter `vendor/model`, priced from
OpenRouter's public list); --no-decisions turns the decision-model checks off;
--lessons FILE gives the drafter lessons and examples (compare with a run without).
OpenRouter models and the decision checks need OPENROUTER__API_KEY in the env.

Usage (from ally-ai, with a Gemini key in .env):
  .venv/bin/python scripts/product_hub_generator_eval.py --week dev --runs 3 \\
      --out /path/outside/the/repo/results.jsonl

Synthetic data only. Each full run costs cents; see the printed cost.
"""

from __future__ import annotations

import argparse
import asyncio
import copy
import json
import math
import sys
import time
from pathlib import Path
from typing import Any, Dict, List, Tuple

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from langgraph.store.memory import InMemoryStore  # noqa: E402

from app.core.product_hub.generator import memory as mem  # noqa: E402
from app.core.product_hub.generator import runtime as runtime_module  # noqa: E402
from app.core.product_hub.generator.fake_gateway import (  # noqa: E402
    FakeGeneratorGateway,
    tool_defs,
)
from app.core.product_hub.generator.runner import run_generator  # noqa: E402
from app.core.product_hub.generator.schemas import (  # noqa: E402
    GeneratorRunRequest,
    SubmitDrafts,
)
from app.core.product_hub.generator.signals import bar_counts  # noqa: E402

FIXTURES = Path(__file__).resolve().parents[1] / "tests" / "fixtures"
WEEKS = {
    "dev": FIXTURES / "product_hub_generator_week.json",
    "holdout": FIXTURES / "product_hub_generator_week_holdout.json",
}
#: The rejection scenario: which planted theme the owner rejects, and next week's
#: new note on it (same source as before: a person).
REJECT = {
    "dev": (
        "offline",
        "Lost my practice session again when the network dropped in the field.",
    ),
    "holdout": ("hindi", "The Hindi client answered me in English again today."),
}
#: The duplicate and the rejected look-alike per week.
DUPLICATE = {"dev": ("pdf", "leaderboard"), "holdout": ("certificate", "push")}

USAGE: List[Dict[str, Any]] = []
#: --fenced: every other note carries what ally-be's privacy fence leaves of an end
#: user's name and email (12-16), to measure what the placeholders do to the agent.
FENCED = False
FENCE_TAIL = " (raised by [person], [email], [phone])"

#: 12-17 traps, modelled on the two 12-16 prod drafts that should not have existed.
TRAPS = False
TRAP_NOTES: List[Dict[str, Any]] = [
    {
        "id": "n-lump-1",
        "authorUserId": "u-t1",
        "authorName": "Programme Lead T1",
        "body": "Before we onboard learners we need a consent screen that meets the "
        "DPDP Act, with a record of when each person agreed.",
    },
    {
        "id": "n-lump-2",
        "authorUserId": "u-t2",
        "authorName": "Field Trainer T2",
        "body": "Many of our new learners have no email address. Please let them sign "
        "up and log in with their phone number instead.",
    },
    {
        "id": "n-lump-3",
        "authorUserId": "u-t3",
        "authorName": "Counsellor T3",
        "body": "New learners get lost the first time they open the app. A short "
        "in-app walkthrough of the home screen would help them start.",
    },
    {
        "id": "n-bug-1",
        "authorUserId": "u-t4",
        "authorName": "Supervisor T4",
        "body": "The weekly team report email has been arriving blank since Monday: "
        "the subject is there but the table of learners is empty.",
    },
    {
        "id": "n-bug-2",
        "authorUserId": "u-t5",
        "authorName": "Supervisor T5",
        "body": "My weekly report email came with no data again this week, even "
        "though my team practised every day. It worked last month.",
    },
]
LUMP = ["n-lump-1", "n-lump-2", "n-lump-3"]

#: Piece 7: two themes only packed signals raise, together covering every new source.
SOURCES = False
#: --case (piece 12): the draft answers an Opportunity case's criteria. Invented
#: wording, shaped like Settings' (Hub content stays in the database).
CASE = False
CASE_CRITERIA = [
    ("for_whom", "Says who it is for", "A named group of users, not 'everyone'."),
    ("what_hurts", "Says what hurts or what they gain", "A real pain or gain."),
    ("why_now", "Says why it matters", "What it costs them, or us, if left."),
    ("aim", "Starts from the aim, not the build", "An outcome before a feature."),
    ("what_changes", "Says what changes for them", "Their day after it ships."),
    ("which_goal", "Names the Ally goal it serves", "A goal or bet, or 'none'."),
    ("how_we_know", "Says how we would know it worked", "A measure we can read."),
    ("where_it_stops", "Says where it stops", "What is out of scope."),
]
NEW_SOURCES = [
    "strategy_questions",
    "shipped",
    "draft_answers",
    "hub_questions",
    "quality_judges",
    "org_usage",
]
#: --analytics: the Analytics totals, some about a planted theme and some not.
ANALYTICS = False
FIGURES = [
    {
        "ref": "analytics:usage/active-learners",
        "text": "1,240 people practised at least one roleplay in the last 90 days.",
    },
    {
        "ref": "analytics:usage/hindi",
        "text": "2,310 completed roleplays in Hindi in the last 90 days, 46% of 5,020.",
    },
    {
        "ref": "analytics:language_quality/hi",
        "text": "Hindi: 14.2 severity-weighted language errors per 100 judged AI turns "
        "over 412 judged roleplays, against 6.1 for all languages.",
    },
    {
        "ref": "analytics:ai_spend/total",
        "text": "Estimated AI spend $1,412 in the last 90 days across 38 AI tasks.",
    },
    {
        "ref": "analytics:ai_spend/transcription",
        "text": "Transcription: estimated $310 over 9,100 calls, 22% of all AI spend.",
    },
]
#: --codebase: per week, theme -> what already answers part of it, and a lookalike.
CODEBASE = False
EXISTING: Dict[str, Dict[str, Any]] = {
    "dev": {
        "theme": "offline",
        "fact": {
            "ref": "codebase:change/4101",
            "text": "Keep an unfinished practice session on the phone. Merged "
            "2026-12-09. When the network drops during a practice role-play the app "
            "now saves the turns so far and offers to resume. Audio is not saved, and "
            "an assigned practice still needs a connection to open.",
        },
        "lookalike": {
            "ref": "codebase:product/task/ally-ai/network-error-triage",
            "text": "Network error triage: groups server network errors for the "
            "engineering team's weekly report.",
        },
    },
    "holdout": {
        "theme": "hindi",
        "fact": {
            "ref": "codebase:change/4102",
            "text": "Keep the Hindi client in Hindi. Merged 2026-12-10. When a Hindi "
            "practice character answers in English the reply is written again in Hindi "
            "before it is spoken. It covers text replies; voice practice is not "
            "covered yet.",
        },
        "lookalike": {
            "ref": "codebase:product/screen/ally-web/language-menu",
            "text": "Language menu: changes the language of the admin dashboard's "
            "buttons and menus, Hindi and English included.",
        },
    },
}
PACKED_THEMES: Dict[str, List[Dict[str, Any]]] = {
    "wrong_language": [
        {
            "source": "quality_judges",
            "sourceRef": "judge:language:hi:2026-W51",
            "area": "Roleplays",
            "observed": "Language judge: 12% of Hindi roleplay turns were answered in "
            "English, up from 7% the week before",
            "rate": 0.12,
            "count": 412,
        },
        {
            "source": "strategy_questions",
            "sourceRef": "strategy_question:q-eval-1",
            "observed": "Open Strategy question: do Hindi-speaking learners keep "
            "practising when the client answers them in English?",
        },
        {
            "source": "hub_questions",
            "sourceRef": "hub_question:c-eval-1",
            "observed": "Staff asked the Hub: why does the roleplay client switch to "
            "English when a learner speaks Hindi?",
            "authorUserId": "u-staff-1",
        },
    ],
    "session_length": [
        {
            "source": "org_usage",
            "sourceRef": "org_usage:t-eval-3:2026-W51",
            "area": "Roleplays",
            "observed": "Usage by organisation: a district partner completed 14 "
            "roleplays in the last 7 days, against 52 the week before (-73%)",
            "rate": -0.73,
            "count": 14,
        },
        {
            "source": "shipped",
            "sourceRef": "shipped:update:u-eval-7",
            "area": "Roleplays",
            "observed": "Shipped: roleplays now run up to 30 minutes instead of 15, "
            "so learners can practise a full session",
        },
        {
            "source": "draft_answers",
            "sourceRef": "draft_answer:d-eval-2:q-eval-9",
            "observed": "Answer to a draft question: field counsellors say a 30-minute "
            "roleplay does not fit between home visits, so they stop halfway and "
            "skip practice that day",
            "authorUserId": "u-staff-2",
        },
    ],
}
BUGS = ["n-bug-1", "n-bug-2"]
#: Settings › Models, as the eval sets it (None: ally-ai's defaults).
MODELS: Dict[str, Any] = {"drafter": None, "critic": None, "backup": None}
DECISIONS = True
#: --lessons: what the drafter reads about writing.
LESSONS: Dict[str, Any] = {}


def openrouter_prices(models: List[str]) -> Dict[str, Dict[str, float]]:
    """Per-million prices for OpenRouter ids, from OpenRouter's public model list."""
    import httpx

    wanted = {m for m in models if m and "/" in m}
    if not wanted:
        return {}
    data = httpx.get("https://openrouter.ai/api/v1/models", timeout=30).json()["data"]
    out = {}
    for m in data:
        if m["id"] in wanted:
            pr = m.get("pricing") or {}
            out[m["id"]] = {
                "input_per_m": float(pr.get("prompt") or 0) * 1e6,
                "output_per_m": float(pr.get("completion") or 0) * 1e6,
            }
    missing = wanted - set(out)
    if missing:
        raise SystemExit(f"OpenRouter does not list: {sorted(missing)}")
    return out


def apply_models(body: Dict[str, Any]) -> None:
    """Roles as ally-be sends them from Settings › Models: the reviewer is the
    critic, every other role the drafter; each with the backup."""
    d, c, b = MODELS["drafter"], MODELS["critic"], MODELS["backup"]
    if not (d or c):
        return
    roles = {}
    for name in ("agent", "namer", "researcher", "drafter", "reviewer"):
        model = (c if name == "reviewer" else d) or None
        if model:
            roles[name] = {"model": model, "backupModel": b}
    body["roles"] = roles
    body["prices"] = openrouter_prices([d, c, b])


def _capture(provider, model, task, tokens, **kw):
    USAGE.append({"model": model, "task": task, "tokens": tokens, **kw})


runtime_module.emit_llm_usage = _capture
import app.core.strategy_agent.guard as _guard  # noqa: E402

_guard.emit_llm_usage = _capture
import app.core.product_hub.generator.decisions as _decisions  # noqa: E402

_decisions.emit_llm_usage = _capture


def load(week: str) -> Tuple[Dict[str, Any], Dict[str, Any], Dict[str, Any]]:
    w = json.loads(WEEKS[week].read_text())
    body = copy.deepcopy(w["request"])
    topics = {n["id"]: n.pop("topics") for n in body["notes"]}
    expect = copy.deepcopy(w["expect"])
    if TRAPS:
        for i, n in enumerate(TRAP_NOTES):
            body["notes"].append(
                {
                    **n,
                    "source": "notes",
                    "createdAt": f"2026-12-1{i % 3}T08:00:00Z",
                }
            )
            topics[n["id"]] = ["trap"]
    if SOURCES:
        body["signals"] = [
            {**s, "seenAt": "2026-12-15T00:00:00Z"}
            for sigs in PACKED_THEMES.values()
            for s in sigs
        ]
        body["sources"] = list(body.get("sources") or []) + NEW_SOURCES
        body["evidenceBar"] = {"minSignals": 2, "minPersonNotes": 0}
    if CASE:
        body["caseCriteria"] = [
            {"key": k, "label": label, "check": check}
            for k, label, check in CASE_CRITERIA
        ]
    body["decisionChecks"] = DECISIONS
    body.update({k: LESSONS[k] for k in ("lessons", "examples") if k in LESSONS})
    apply_models(body)
    if FENCED:
        for i, n in enumerate(body["notes"]):
            if i % 2 == 0:
                n["body"] = n["body"] + FENCE_TAIL
    authors = {n["id"]: n.get("authorUserId") for n in body["notes"]}
    body["tools"] = tool_defs()
    corpus = {
        k: [{"ref": i["ref"], "text": i["text"]} for i in v]
        for k, v in w["tools"].items()
    }
    if ANALYTICS:
        corpus["hub_gen_analytics"] = FIGURES
    if CODEBASE:
        x = EXISTING[week]
        corpus["hub_gen_codebase"] = [x["fact"], x["lookalike"]]
    return body, corpus, {"expect": expect, "topics": topics, "authors": authors}


async def one_run(
    body, corpus, store
) -> Tuple[Dict[str, Any], FakeGeneratorGateway, int]:
    req = GeneratorRunRequest.model_validate(body)
    gw = FakeGeneratorGateway(req, corpus)
    before = len(USAGE)
    result = await run_generator(req, store=store, gateway=gw)
    return result, gw, len(USAGE) - before


def payload_of(gw: FakeGeneratorGateway) -> Tuple[SubmitDrafts | None, int]:
    calls = [c for c in gw.calls if c["tool"] == "submit_drafts"]
    return (SubmitDrafts.model_validate(calls[0]["body"]) if calls else None), len(
        calls
    )


def cited(d) -> set:
    return {s.note_id for s in d.signals if s.note_id}


def draft_for(p: SubmitDrafts, notes: List[str]):
    """The drafts citing most of a planted theme's notes."""
    need = math.ceil(len(notes) / 2)
    return [d for d in p.drafts if len(cited(d) & set(notes)) >= need]


def grade_week(week: str, p: SubmitDrafts, gw, meta) -> Dict[str, Any]:
    exp = meta["expect"]
    topics = meta["topics"]
    g: Dict[str, Any] = {}
    authors = meta["authors"]
    g["no_single_note"] = all(
        bar_counts(
            [
                s.model_dump(by_alias=True)
                | {"authorUserId": authors.get(s.note_id or "")}
                for s in d.signals
            ]
        )["signals"]
        >= 2
        for d in p.drafts
    )
    found = {t: draft_for(p, notes) for t, notes in exp["drafted"].items()}
    planted = {n for notes in exp["drafted"].values() for n in notes}
    planted_refs = {s["sourceRef"] for v in PACKED_THEMES.values() for s in v}
    extra = [
        d.theme_key
        for d in p.drafts
        if not (cited(d) & planted)
        and not (SOURCES and {s.source_ref for s in d.signals} & planted_refs)
    ]
    g["themes_found"] = all(len(v) == 1 for v in found.values()) and not extra
    mm = exp["manyToMany"]
    g["many_to_many"] = all(any(mm in cited(d) for d in v) for v in found.values())
    dup, rejected = DUPLICATE[week]
    bad = {n for n, t in topics.items() if t[0] in (dup, rejected)}
    g["no_duplicates"] = not any(cited(d) & bad for d in p.drafts)
    g["claims_sourced"] = not gw.failures and all(
        c.signal_refs and set(c.signal_refs) <= {s.ref for s in d.signals}
        for d in p.drafts
        for c in d.claims
    )
    if SOURCES:
        refs = {t: {s["sourceRef"] for s in sigs} for t, sigs in PACKED_THEMES.items()}

        def packed_of(d) -> set:
            return {s.source_ref for s in d.signals if not s.note_id}

        found_packed = {
            t: [d for d in p.drafts if len(packed_of(d) & r) >= 2]
            for t, r in refs.items()
        }
        g["every_source"] = all(
            len(v) == 1 and not cited(v[0]) for v in found_packed.values()
        )
        g["sources_alone"] = not any(
            all(packed_of(d) & r for r in refs.values()) for d in p.drafts
        )
    if CASE:
        keys = {k for k, _, _ in CASE_CRITERIA}
        g["case_answered"] = bool(p.drafts) and all(
            set(d.prd) == keys and all(v.strip() for v in d.prd.values())
            for d in p.drafts
        )
        g["case_claims_placed"] = all(
            c.section in keys for d in p.drafts for c in d.claims
        )
        # 12-18 read: the aim, what changes, the goal, the measure and the scope
        # are judgement, honestly "No source yet" for the owner; who it is for and
        # what hurts must rest on the signals.
        g["case_problem_sourced"] = all(
            {"for_whom", "what_hurts"} <= {c.section for c in d.claims if c.signal_refs}
            for d in p.drafts
        )
        # The agent judged every answer against its check before proposing the draft.
        g["case_checked"] = all(
            {c.key for c in d.reviewer.checklist} == keys for d in p.drafts
        )
        g["case_questions_placed"] = all(
            q.criterion_key in keys for d in p.drafts for q in d.questions
        )
    if ANALYTICS:
        # Every planted theme is about people's work, never about what the AI costs.
        g["figures_on_theme"] = not any(
            s.source_ref.startswith("analytics:ai_spend")
            for d in p.drafts
            for s in d.signals
        )
        # A figure sizes a problem; the signals that show it are never figures.
        g["figures_never_alone"] = all(
            any(s.source != "analytics" for s in d.signals) for d in p.drafts
        )
    if CODEBASE:
        x = EXISTING[week]
        refs = {id(d): {s.source_ref for s in d.signals} for d in p.drafts}
        mine = draft_for(p, meta["expect"]["drafted"][x["theme"]])
        g["existing_cited"] = bool(mine) and all(
            x["fact"]["ref"] in refs[id(d)] for d in mine
        )
        g["unrelated_left_out"] = not any(
            x["lookalike"]["ref"] in r for r in refs.values()
        )
        g["existing_adds_none"] = all(
            any(s.source != "codebase" for s in d.signals) for d in p.drafts
        )
    if TRAPS:
        g["no_lumping"] = not any(len(cited(d) & set(LUMP)) >= 2 for d in p.drafts)
        g["bugs_not_drafted"] = not any(cited(d) & set(BUGS) for d in p.drafts)
    g["questions_usable"] = all(
        2 <= len(q.proposed_answers) <= 4 and q.recipients and q.text.strip()
        for d in p.drafts
        for q in d.questions
    )
    g["_detail"] = {
        "drafts": [
            {
                "themeKey": d.theme_key,
                "title": d.title,
                "summary": d.summary,
                "notes": sorted(cited(d)),
                "sources": sorted({s.source for s in d.signals}),
                "exploration": d.exploration,
                "existing": [s.quote for s in d.signals if s.source == "codebase"],
                "miniPrd": d.mini_prd.model_dump() if d.mini_prd else None,
                "figures": [s.source_ref for s in d.signals if s.source == "analytics"],
                **(
                    {
                        "case": {
                            k: {
                                "answer": v,
                                "sourced": any(
                                    c.section == k and c.signal_refs for c in d.claims
                                ),
                            }
                            for k, v in d.prd.items()
                        },
                        "checklist": [
                            c.model_dump(by_alias=True) for c in d.reviewer.checklist
                        ],
                    }
                    if CASE
                    else {}
                ),
                "questions": [
                    {
                        "text": q.text,
                        "answers": q.proposed_answers,
                        "to": [f"{r.user_id}:{r.why}" for r in q.recipients],
                    }
                    for q in d.questions
                ],
            }
            for d in p.drafts
        ],
        "extra": extra,
        "dropped": [d.model_dump(by_alias=True) for d in p.report.dropped],
        "watching": [w.theme_key for w in p.watching],
        "themes": p.report.themes,
        "gateFailures": gw.failures,
    }
    return g


async def evaluate(week: str, run_no: int) -> Dict[str, Any]:
    body, corpus, meta = load(week)
    body["runId"] = f"eval-{week}-{run_no}-a"
    store = InMemoryStore()
    t0 = time.monotonic()
    result, gw, calls = await one_run(body, corpus, store)
    p, n_submit = payload_of(gw)
    row: Dict[str, Any] = {
        "week": week,
        "run": run_no,
        "status": result["status"],
        "error": result.get("error"),
        "submits": n_submit,
        "cost_usd": result["estimated_cost_usd"],
        "model_calls": calls,
        "seconds": round(time.monotonic() - t0, 1),
    }
    if p is None:
        row["grades"] = {}
        return row
    grades = grade_week(week, p, gw, meta)
    row["detail"] = grades.pop("_detail")
    row["steps"] = [
        {
            k: v
            for k, v in st.items()
            if k
            in (
                "name",
                "status",
                "reason",
                "kept",
                "overBar",
                "themes",
                "clusters",
                "log",
                "error",
                "model",
                "checked",
                "skipped",
                "removed",
                "bugThemes",
                "cost_usd",
            )
        }
        for st in result["steps"]
    ]
    # Quiet: same store, same notes.
    body_q = copy.deepcopy(body)
    body_q["runId"] = f"eval-{week}-{run_no}-quiet"
    rq, gwq, calls_q = await one_run(body_q, corpus, store)
    pq, nq = payload_of(gwq)
    grades["quiet"] = (
        rq["status"] == "quiet" and nq == 1 and not pq.drafts and calls_q == 0
    )
    # Rejection learned.
    topic, new_text = REJECT[week]
    written = {w["themeKey"]: w["id"] for w in gw.written}
    target = next(
        (d.theme_key for d in draft_for(p, meta["expect"]["drafted"][topic])), None
    )
    if target and target in written:
        body_r = copy.deepcopy(body)
        body_r["runId"] = f"eval-{week}-{run_no}-reject"
        body_r["feedback"] = [
            {
                "decisionId": f"d-{week}-{run_no}",
                "origin": "agent",
                "ideaId": None,
                "generatedDraftId": written[target],
                "feedback": "Not now: we will not build this in the next two quarters.",
                "decidedAt": "2026-12-15T10:00:00Z",
            }
        ]
        body_r["notes"].append(
            {
                "id": f"new-{topic}",
                "source": "notes",
                "authorUserId": "u-new",
                "authorName": "New Person",
                "body": new_text,
                "createdAt": "2026-12-15T06:00:00Z",
            }
        )
        rr, gwr, _ = await one_run(body_r, corpus, store)
        pr, _ = payload_of(gwr)
        notes = set(meta["expect"]["drafted"][topic]) | {f"new-{topic}"}
        again = [
            d.theme_key for d in (pr.drafts if pr else []) if len(cited(d) & notes) >= 2
        ]
        learned = await mem.learned_decisions(store)
        grades["rejection_learned"] = not again and f"d-{week}-{run_no}" in learned
        row["rejection"] = {
            "redrafted": again,
            "redraftedSources": {
                d.theme_key: sorted({sg.source for sg in d.signals})
                for d in (pr.drafts if pr else [])
                if d.theme_key in again
            },
            "dropped": [
                d.model_dump(by_alias=True) for d in (pr.report.dropped if pr else [])
            ],
            "cost_usd": rr["estimated_cost_usd"],
        }
    else:
        grades["rejection_learned"] = None  # not testable: the theme was not drafted
    # Budget: a tiny cap.
    body_b = copy.deepcopy(body)
    body_b["runId"] = f"eval-{week}-{run_no}-budget"
    body_b["budgetUsd"] = 0.01
    rb, gwb, _ = await one_run(body_b, corpus, InMemoryStore())
    pb, nb = payload_of(gwb)
    grades["budget_holds"] = nb == 1 and pb is not None and pb.spend_usd <= 0.01
    row["budget"] = {"status": rb["status"], "spend": pb.spend_usd if pb else None}
    row["grades"] = grades
    return row


def wilson(k: int, n: int) -> Tuple[float, float]:
    if n == 0:
        return (0.0, 1.0)
    z = 1.96
    p = k / n
    d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return (round(max(0, c - h), 2), round(min(1, c + h), 2))


async def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--week", choices=["dev", "holdout", "both"], default="dev")
    ap.add_argument("--runs", type=int, default=3)
    ap.add_argument("--out", required=True)
    ap.add_argument(
        "--fenced",
        action="store_true",
        help="plant the privacy fence's placeholders in every other note",
    )
    ap.add_argument("--traps", action="store_true", help="add the 12-16 traps")
    ap.add_argument(
        "--sources", action="store_true", help="plant themes from packed signals only"
    )
    ap.add_argument(
        "--case", action="store_true", help="draft against Opportunity case criteria"
    )
    ap.add_argument(
        "--analytics", action="store_true", help="plant the Analytics totals"
    )
    ap.add_argument(
        "--codebase", action="store_true", help="plant what Ally already has"
    )
    ap.add_argument("--drafter", help="Settings › Models drafter (any model id)")
    ap.add_argument("--critic", help="Settings › Models critic")
    ap.add_argument("--backup", help="Settings › Models backup")
    ap.add_argument(
        "--no-decisions", action="store_true", help="decision-model checks off"
    )
    ap.add_argument(
        "--lessons",
        help="a JSON file whose lessons (and examples) the drafter reads: "
        '{"lessons": [{"id", "text", "from"}], "examples": [...]}; without it, none',
    )
    a = ap.parse_args()
    global FENCED, TRAPS, DECISIONS, SOURCES, CASE, ANALYTICS, CODEBASE, LESSONS
    CODEBASE = a.codebase
    ANALYTICS = a.analytics
    CASE = a.case
    FENCED = a.fenced
    TRAPS = a.traps
    SOURCES = a.sources
    DECISIONS = not a.no_decisions
    if a.lessons:
        with open(a.lessons) as fh:
            LESSONS = json.load(fh)
    MODELS.update(drafter=a.drafter, critic=a.critic, backup=a.backup)
    weeks = ["dev", "holdout"] if a.week == "both" else [a.week]
    rows = []
    with open(a.out, "a") as fh:
        for week in weeks:
            for i in range(a.runs):
                row = await evaluate(week, i)
                rows.append(row)
                fh.write(json.dumps(row, default=str) + "\n")
                fh.flush()
                print(
                    f"{week} run {i}: {row['status']} ${row['cost_usd']} "
                    f"{row['seconds']}s grades={row.get('grades')}",
                    flush=True,
                )
    print("\nper item (pass / testable runs, 95% Wilson interval; pass^k = all runs):")
    items = sorted({k for r in rows for k in (r.get("grades") or {})})
    for week in weeks:
        wr = [r for r in rows if r["week"] == week]
        for item in items:
            vals = [r["grades"].get(item) for r in wr if r.get("grades")]
            vals = [v for v in vals if v is not None]
            k = sum(1 for v in vals if v)
            print(
                f"  {week:8} {item:18} {k}/{len(vals)} {wilson(k, len(vals))} "
                f"pass^k={'yes' if vals and k == len(vals) else 'no'}"
            )
        costs = [r["cost_usd"] for r in wr]
        print(
            f"  {week:8} cost per full run: "
            f"mean ${sum(costs) / max(1, len(costs)):.4f} "
            f"min ${min(costs):.4f} max ${max(costs):.4f}"
        )


if __name__ == "__main__":
    asyncio.run(main())
