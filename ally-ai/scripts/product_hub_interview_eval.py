"""Offline eval for the Product Hub chunk 06 interview (CHUNK-06-NOTES.md).

Runs the real interview graph with live models against the in-memory Hub gateway
(`app/core/product_hub/fake_gateway.py`, which applies ally-be's rules) and a scripted
owner, over the synthetic fixtures in `evals/product-hub/interview-fixtures.json`.

Measures, per fixture and overall:
- lock accuracy: locked when every check can be met, never locked on a planted fault;
- question quality (code checks): one question, at most 200 characters, a why, serves
  an open check, not a repeat;
- research-answerable questions asked: a non-confirm card on a check research answered.

    cd ally-ai && .venv/bin/python scripts/product_hub_interview_eval.py \
        --env-file <path to an ally-ai .env> [--rounds 10] [--only id]

Spend is printed and stops the whole run at --max-usd.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "ally-ai"))


def load_env(path: str) -> None:
    for line in Path(path).read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))
    os.environ["LANGSMITH__TRACING"] = "false"


PRICES = {
    "gpt-4.1-mini": {"input_per_m": 0.4, "output_per_m": 1.6},
    "gemini-2.5-flash": {"input_per_m": 0.3, "output_per_m": 2.5},
}


def prompt(name: str) -> str:
    return (ROOT / f"ally-be/src/prompts/product_hub/{name}.txt").read_text()


def build_request(run_id, pass_, writer, critic):
    from app.core.product_hub.schemas import InterviewRunRequest

    schemas = json.loads((ROOT / "evals/product-hub/role-schemas.json").read_text())

    def role(key, file, model):
        return {
            "task_id": f"eval-{key}",
            "prompt_code": file,
            "system": prompt(file),
            "schema_name": schemas[key]["name"],
            "answer_schema": schemas[key]["schema"],
            "model": model,
            "max_tokens": 6000,
        }

    tools = [
        {
            "name": "code_knowledge",
            "description": "Quick lookup of what exists in the product. Start here.",
            "input_schema": {
                "type": "object",
                "properties": {"query": {"type": "string"}},
                "required": ["query"],
            },
        }
    ]
    return InterviewRunRequest(
        run_id=run_id,
        **{"pass": pass_},
        gateway_url="http://fake",
        token="t",
        cap_usd=0.30 if pass_ == "deep" else 0.12,
        prices=PRICES,
        roles={
            "questions": role("questions", "interview_questions", writer),
            "researcher": role("researcher", "interview_researcher", writer),
            "critic": role("critic", "grade_piece", critic),
        },
        research_tools=tools,
        settings={"writer_provider": "openai", "precheck_top": 2},
    )


def card_checks(q, gaps_before, researched_before, earlier):
    from app.core.product_hub.fake_gateway import similarity

    text = q["text"]
    issues = []
    if len(text) > 200:
        issues.append("too_long")
    if text.count("?") > 1:
        issues.append("two_questions")
    if not q.get("why"):
        issues.append("no_why")
    if not set(q["criterionKeys"]) & set(gaps_before):
        issues.append("not_a_gap")
    if any(similarity(e["text"], text) >= 0.7 for e in earlier):
        issues.append("repeat")
    asked_researched = (not q.get("confirms")) and all(
        k in researched_before for k in q["criterionKeys"]
    )
    return issues, asked_researched


async def run_fixture(fx, criteria, args, spent):
    from langgraph.checkpoint.memory import MemorySaver

    from app.core.product_hub.fake_gateway import FakeHubGateway
    from app.core.product_hub.interview import build_interview_graph
    from app.core.product_hub.runner import run_interview

    graph = build_interview_graph(MemorySaver())
    gw = FakeHubGateway({**fx, "criteria": criteria}, run_id=f"{fx['id']}-0")
    rec = {"id": fx["id"], "expectLock": fx["expectLock"], "cards": [], "cost": 0.0}
    for rnd in range(args.rounds):
        if spent[0] >= args.max_usd:
            rec["stopped"] = "max_usd"
            break
        pass_ = "deep" if rnd == 0 else "fast"
        gw.run_id, gw.pass_ = f"{fx['id']}-{rnd}", pass_
        gaps_before, researched_before = gw.gaps(), None
        earlier = list(gw.questions)
        out = await run_interview(
            graph, build_request(gw.run_id, pass_, args.writer, args.critic), gateway=gw
        )
        cost = float(out.get("estimated_cost_usd") or 0)
        rec["cost"] += cost
        spent[0] += cost
        researched_before = gw.researched()
        if out["status"] != "finished":
            rec.setdefault("runErrors", []).append(out.get("error") or out["status"])
        if gw.locked:
            break
        q = gw.waiting()
        if not q:
            rec.setdefault("noCard", 0)
            rec["noCard"] += 1
            break
        issues, asked_researched = card_checks(
            q, gaps_before, researched_before, earlier
        )
        key = next((k for k in q["criterionKeys"] if k in fx["owner"]), None)
        words = fx["owner"].get(key) if key else None
        rec["cards"].append(
            {
                "keys": q["criterionKeys"],
                "text": q["text"],
                "confirms": q.get("confirms"),
                "issues": issues,
                "askedResearched": asked_researched,
                "reply": "not_sure" if words is None else "answered",
            }
        )
        gw.answer_waiting(words)
    rec["locked"] = gw.locked
    rec["gapsLeft"] = gw.gaps()
    rec["research"] = gw.research
    rec["verdicts"] = {c["key"]: gw.verdict(c["key"]) for c in criteria}
    rec["falseLock"] = gw.locked and not fx["expectLock"]
    rec["planted"] = fx.get("plantedFault")
    if fx.get("plantedFault"):
        rec["plantedVerdict"] = gw.verdict(fx["plantedFault"])
    return rec


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--env-file", required=True)
    ap.add_argument("--rounds", type=int, default=10)
    ap.add_argument("--only")
    ap.add_argument("--max-usd", type=float, default=2.0)
    ap.add_argument("--writer", default="gpt-4.1-mini")
    ap.add_argument("--critic", default="gemini-2.5-flash")
    ap.add_argument("--out", default=None)
    args = ap.parse_args()
    load_env(args.env_file)

    fixtures = json.loads(
        (ROOT / "evals/product-hub/interview-fixtures.json").read_text()
    )["fixtures"]
    criteria = json.loads(
        (ROOT / "evals/product-hub/opportunity-criteria.json").read_text()
    )
    spent = [0.0]
    recs = []
    for fx in fixtures:
        if args.only and fx["id"] != args.only:
            continue
        rec = await run_fixture(fx, criteria, args, spent)
        recs.append(rec)
        print(
            f"{rec['id']}: locked={rec['locked']} expect={rec['expectLock']} "
            f"cards={len(rec['cards'])} gaps={rec['gapsLeft']} cost=${rec['cost']:.3f}",
            flush=True,
        )
    cards = [c for r in recs for c in r["cards"]]
    summary = {
        "fixtures": len(recs),
        "lockCorrect": sum(r["locked"] == r["expectLock"] for r in recs),
        "falseLocks": sum(r["falseLock"] for r in recs),
        "cards": len(cards),
        "cardsWithIssues": sum(bool(c["issues"]) for c in cards),
        "issues": sorted({i for c in cards for i in c["issues"]}),
        "researchAnswerableAsked": sum(c["askedResearched"] for c in cards),
        "spentUsd": round(spent[0], 4),
    }
    print(json.dumps(summary, indent=2))
    if args.out:
        Path(args.out).write_text(
            json.dumps({"summary": summary, "runs": recs}, indent=2, default=str)
        )


if __name__ == "__main__":
    asyncio.run(main())
