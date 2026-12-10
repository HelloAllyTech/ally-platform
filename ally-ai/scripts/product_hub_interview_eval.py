"""Offline eval for the Product Hub interviews: the Opportunity case (chunk 06),
Strategy fit and the PRD (chunk 09). See CHUNK-06-NOTES.md and CHUNK-09-NOTES.md.

Runs the real interview graph with live models against the in-memory Hub gateway
(`app/core/product_hub/fake_gateway.py`, which applies ally-be's rules) and a scripted
owner, over the synthetic fixtures in `evals/product-hub/interview-fixtures.json`.

Measures, per fixture and overall:
- lock accuracy: locked when every check can be met, never locked on a planted fault;
- question quality (code checks): one question, at most 200 characters, a why, serves
  an open check, not a repeat;
- research-answerable questions asked: a non-confirm card on a check research answered;
- Strategy fit: a conflict raised exactly when the idea goes against a decided statement
  (`expectConflict`), never on a hypothesis; the scripted strategy owner answers it;
- Strategy fit (prod 12-09 misses): a check's met evidence quotes the source the fixture
  names (`expectSources`: a bet the owner named, the won't-do statement), and a check
  takes no more cards than `maxCardsPerCheck` allows;
- cost of a whole interview, per piece.

A fixture's `agent` (idea, strategy, prd; default idea) picks the piece's prompts,
criteria (`evals/product-hub/{opportunity,strategy,prd}-criteria.json`) and tools.

    cd ally-ai && .venv/bin/python scripts/product_hub_interview_eval.py \
        --env-file <ally-ai .env> [--rounds 10] [--only id] [--agent strategy]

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


#: Per agent: prompt files, the researcher's answer schema, the usage label, criteria.
AGENTS = {
    "idea": {
        "questions": "interview_questions",
        "researcher": "interview_researcher",
        "research_schema": "researcher",
        "usage_task": "product_hub_interview",
        "criteria": "opportunity-criteria.json",
    },
    "strategy": {
        "questions": "strategy_fit_questions",
        "researcher": "strategy_fit_researcher",
        "research_schema": "researcher_strategy",
        "usage_task": "product_hub_strategy_fit",
        "criteria": "strategy-criteria.json",
    },
    "prd": {
        "questions": "prd_questions",
        "researcher": "prd_researcher",
        "research_schema": "researcher",
        "usage_task": "product_hub_prd",
        "criteria": "prd-criteria.json",
    },
}

STRATEGY_TOOL = {
    "name": "hub_strategy_statements",
    "description": (
        "Read the current strategy: every statement with its section and state"
        " (decided, hypothesis, unknown). Read it first."
    ),
    "input_schema": {"type": "object", "properties": {}},
}


def build_request(run_id, pass_, writer, critic, agent="idea"):
    from app.core.product_hub.schemas import InterviewRunRequest

    schemas = json.loads((ROOT / "evals/product-hub/role-schemas.json").read_text())
    spec = AGENTS[agent]

    def role(key, file, model, schema_key=None):
        sk = schema_key or key
        return {
            "task_id": f"eval-{key}",
            "prompt_code": file,
            "system": prompt(file),
            "schema_name": schemas[sk]["name"],
            "answer_schema": schemas[sk]["schema"],
            "model": model,
            "max_tokens": 6000,
        }

    tools = ([STRATEGY_TOOL] if agent == "strategy" else []) + [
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
            "questions": role("questions", spec["questions"], writer),
            "researcher": role(
                "researcher", spec["researcher"], writer, spec["research_schema"]
            ),
            "critic": role("critic", "grade_piece", critic),
        },
        research_tools=tools,
        settings={
            "writer_provider": "openai",
            "precheck_top": 2 if pass_ == "fast" else 4,
            "agent": agent,
            "usage_task": spec["usage_task"],
        },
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
    agent = fx.get("agent") or "idea"
    gw = FakeHubGateway({**fx, "criteria": criteria}, run_id=f"{fx['id']}-0")
    rec = {
        "id": fx["id"],
        "agent": agent,
        "expectLock": fx["expectLock"],
        "cards": [],
        "cost": 0.0,
        "runs": 0,
    }
    for rnd in range(args.rounds):
        if spent[0] >= args.max_usd:
            rec["stopped"] = "max_usd"
            break
        pass_ = "deep" if rnd == 0 else "fast"
        gw.run_id, gw.pass_ = f"{fx['id']}-{rnd}", pass_
        gaps_before, researched_before = gw.gaps(), None
        earlier = list(gw.questions)
        out = await run_interview(
            graph,
            build_request(gw.run_id, pass_, args.writer, args.critic, agent),
            gateway=gw,
        )
        cost = float(out.get("estimated_cost_usd") or 0)
        rec["cost"] += cost
        rec["runs"] += 1
        spent[0] += cost
        researched_before = gw.researched()
        if out["status"] != "finished":
            rec.setdefault("runErrors", []).append(out.get("error") or out["status"])
        if gw.locked:
            break
        # A conflict card out with the strategy owner: the scripted owner answers it (or
        # says Not sure when the fixture has no answer), and the next pass reads it.
        if any(c["status"] == "open" for c in gw.conflicts):
            gw.strategy_owner_answers(fx.get("strategyOwner"))
            if not gw.waiting():
                continue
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
    rec["falseLock"] = gw.locked and fx["expectLock"] is False
    rec["conflicts"] = [
        {k: c[k] for k in ("elementId", "criterionKey", "status", "reason")}
        for c in gw.conflicts
    ]
    rec["conflictRefusals"] = [
        r["refused"] for r in gw.refusals if r["tool"] == "hub_flag_strategy_conflict"
    ]
    if "expectConflict" in fx:
        decided = {
            s["id"] for s in fx.get("strategy") or [] if s["status"] == "decided"
        }
        raised = [c for c in gw.conflicts if c["elementId"] in decided]
        rec["conflictCorrect"] = bool(raised) == fx["expectConflict"]
    # The source a check's met evidence must quote (prod 12-09: named bet, non-goal).
    if fx.get("expectSources"):
        rec["sourcesCorrect"] = all(
            any(
                e["grade"] == "met" and e["source"] == want
                for e in gw.evidence.get(key) or []
            )
            for key, want in fx["expectSources"].items()
        )
    if fx.get("maxCardsPerCheck"):
        rec["cardsWithinCap"] = all(
            sum(1 for c in rec["cards"] if key in c["keys"]) <= cap
            for key, cap in fx["maxCardsPerCheck"].items()
        )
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
    ap.add_argument("--agent", default=None, help="only fixtures for this agent")
    args = ap.parse_args()
    load_env(args.env_file)

    fixtures = json.loads(
        (ROOT / "evals/product-hub/interview-fixtures.json").read_text()
    )["fixtures"]
    spent = [0.0]
    recs = []
    for fx in fixtures:
        if args.only and fx["id"] != args.only:
            continue
        agent = fx.get("agent") or "idea"
        if args.agent and agent != args.agent:
            continue
        criteria = json.loads(
            (ROOT / f"evals/product-hub/{AGENTS[agent]['criteria']}").read_text()
        )
        rec = await run_fixture(fx, criteria, args, spent)
        recs.append(rec)
        print(
            f"{rec['id']} [{rec['agent']}]: locked={rec['locked']} "
            f"expect={rec['expectLock']} cards={len(rec['cards'])} "
            f"gaps={rec['gapsLeft']} "
            f"conflicts={[c['status'] for c in rec['conflicts']]} "
            f"cost=${rec['cost']:.3f}",
            flush=True,
        )
    cards = [c for r in recs for c in r["cards"]]
    graded = [r for r in recs if r["expectLock"] is not None]
    by_agent = {}
    for r in recs:
        a = by_agent.setdefault(r["agent"], {"fixtures": 0, "costUsd": 0.0, "runs": 0})
        a["fixtures"] += 1
        a["costUsd"] = round(a["costUsd"] + r["cost"], 4)
        a["runs"] += r["runs"]
    for a in by_agent.values():
        a["meanInterviewUsd"] = round(a["costUsd"] / a["fixtures"], 4)
    summary = {
        "fixtures": len(recs),
        "lockGraded": len(graded),
        "lockCorrect": sum(r["locked"] == r["expectLock"] for r in graded),
        "conflictGraded": sum("conflictCorrect" in r for r in recs),
        "conflictCorrect": sum(bool(r.get("conflictCorrect")) for r in recs),
        "byAgent": by_agent,
        "sourcesGraded": sum("sourcesCorrect" in r for r in recs),
        "sourcesCorrect": sum(bool(r.get("sourcesCorrect")) for r in recs),
        "cardCapGraded": sum("cardsWithinCap" in r for r in recs),
        "cardCapCorrect": sum(bool(r.get("cardsWithinCap")) for r in recs),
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
