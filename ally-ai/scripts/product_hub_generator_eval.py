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
                    the same source, it is not drafted, and the lesson is in memory
  budget_holds      a $0.01 cap: one submit, spend within the cap
  cost              spend per full planted week (no grader: recorded)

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


def _capture(provider, model, task, tokens, **kw):
    USAGE.append({"model": model, "task": task, "tokens": tokens, **kw})


runtime_module.emit_llm_usage = _capture
import app.core.strategy_agent.guard as _guard  # noqa: E402

_guard.emit_llm_usage = _capture


def load(week: str) -> Tuple[Dict[str, Any], Dict[str, Any], Dict[str, Any]]:
    w = json.loads(WEEKS[week].read_text())
    body = copy.deepcopy(w["request"])
    topics = {n["id"]: n.pop("topics") for n in body["notes"]}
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
    return body, corpus, {"expect": w["expect"], "topics": topics, "authors": authors}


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
    extra = [d.theme_key for d in p.drafts if not (cited(d) & planted)]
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
            "lesson": (learned.get(f"d-{week}-{run_no}") or {}).get("lesson"),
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
    a = ap.parse_args()
    global FENCED
    FENCED = a.fenced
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
