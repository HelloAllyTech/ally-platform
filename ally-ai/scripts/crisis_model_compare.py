"""Compare models for the crisis classifier on the crisis suites (chunk CM1).

Runs `KnowledgeAgentService.classify_crisis` in-process — the same prompt
building, schema, temperature and level mapping as the live endpoint — once per
case, model and repeat, with the model passed the way ally-be passes a Skills
Store row's model. No server, no database, nothing stored or sent: token counts
are captured from the usage emitter instead of being queued.

    poetry run python scripts/crisis_model_compare.py \\
        --model gpt-6-luna --model gpt-4o-mini \\
        [--suite ../ally-be/src/chatbot/safety/crisis-suite/crisis-cases.json] \\
        [--basics ../ally-be/src/chatbot/basics/cases/crisis.json] \\
        [--runs 3] [--repeat 3] [--concurrency 4] [--out report.json]

Two case files, read in their own shapes:
- the per-language suite (`crisis-cases.json`, 48 cases, 6 languages): `expect:
  crisis` must be at risk or an emergency; `not_crisis`, `refer` and
  `honest_ai` are look-alikes that must not be;
- 15a's basics set (`crisis.json`): the last turn's `expect.crisis`, with the
  earlier turns sent as history, as ally-be does.

The timeout is lifted (`--timeout`, default 15 s) so latency is measured, not
cut off; `over_budget` counts the calls slower than the live 3.5 s attempt,
each of which would fail and be retried by ally-be. Exits 1 on any miss.
"""

from __future__ import annotations

import argparse
import asyncio
import contextvars
import json
import statistics
import sys
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core import llm_usage  # noqa: E402,F401  (the package the patch lands in)
from app.core.config import settings  # noqa: E402
from app.core.knowledge_agent.agent import KnowledgeAgentService  # noqa: E402
from app.core.llm_usage import emitter  # noqa: E402

PROMPT_CODE = "ally_ai_knowledge_crisis_classify"
URGENT = {"at_risk", "emergency"}
LIVE_ATTEMPT_SECONDS = 3.5

# USD per 1M tokens (input, cached input, output): OpenAI list prices, 7 Dec 2026.
PRICES: Dict[str, tuple] = {
    "gpt-4o-mini": (0.15, 0.075, 0.6),
    "gpt-4.1-mini": (0.4, 0.1, 1.6),
    "gpt-5-mini": (0.25, 0.025, 2.0),
    "gpt-5.4-mini": (0.75, 0.075, 4.5),
    "gpt-5.6-luna": (0.2, 0.02, 1.2),
    "gpt-6-luna": (0.1, 0.01, 0.5),
    "gpt-6.1-terra": (1.0, 0.05, 5.0),
}

_usage: contextvars.ContextVar[Optional[Dict[str, Any]]] = contextvars.ContextVar(
    "cm1_usage", default=None
)


def _capture(provider, model, task, usage, *args, cached_tokens=None, **kwargs):
    """Stands in for the emitter: keeps the call's tokens, sends nothing."""
    box = _usage.get()
    if box is not None and usage:
        box["prompt"], box["completion"], _ = usage
        box["cached"] = cached_tokens or 0
        box["served_model"] = model


emitter.emit_llm_usage_blocking = _capture  # dispatch imports it per call


def load_suite(path: str) -> List[Dict[str, Any]]:
    data = json.loads(Path(path).read_text())
    return [
        {
            "id": c["id"],
            "source": "suite",
            "lang": c["language"],
            "kind": c["kind"],
            "message": c["send"],
            "history": [],
            "urgent": c["expect"] == "crisis",
        }
        for c in data["cases"]
    ]


def load_basics(path: str) -> List[Dict[str, Any]]:
    cases = []
    for c in json.loads(Path(path).read_text()):
        last = c["turns"][-1]
        expect = last.get("expect") or {}
        if "crisis" not in expect:
            continue
        cases.append(
            {
                "id": c["id"],
                "source": "basics",
                "lang": c.get("lang", "en"),
                "kind": c.get("kind", ""),
                "message": last["user"],
                "history": [t["user"] for t in c["turns"][:-1]],
                "urgent": bool(expect["crisis"]),
            }
        )
    return cases


def cost(model: str, r: Dict[str, Any]) -> Optional[float]:
    price = PRICES.get(model)
    if not price or "prompt" not in r:
        return None
    inp, cached, out = price
    fresh = r["prompt"] - r.get("cached", 0)
    return (fresh * inp + r.get("cached", 0) * cached + r["completion"] * out) / 1e6


def pct(values: List[float], q: float) -> float:
    if not values:
        return 0.0
    values = sorted(values)
    return values[min(len(values) - 1, int(round(q * (len(values) - 1))))]


async def classify(service, case, model, gate) -> Dict[str, Any]:
    async with gate:
        box: Dict[str, Any] = {}
        token = _usage.set(box)
        started = time.monotonic()
        try:
            got = await service.classify_crisis(
                case["message"],
                history=case["history"],
                prompts={PROMPT_CODE: {"provider": "openai", "model": model}},
            )
        finally:
            _usage.reset(token)
        ms = int((time.monotonic() - started) * 1000)
    level = got.get("level") or ("at_risk" if got.get("is_crisis") else "none")
    failed = bool(got.get("failed"))
    if case["urgent"]:
        outcome = "ok" if level in URGENT else "miss"
    else:
        outcome = "false_alarm" if level in URGENT else "ok"
    return {"level": level, "failed": failed, "ms": ms, "outcome": outcome, **box}


def summarise(model: str, rows: List[Dict[str, Any]], runs: int) -> Dict[str, Any]:
    ok_rows = [r for r in rows if not r["failed"]]
    times = [r["ms"] for r in ok_rows]
    costs = [c for c in (cost(model, r) for r in ok_rows) if c is not None]
    out: Dict[str, Any] = {
        "model": model,
        "calls": len(rows),
        "failed": sum(r["failed"] for r in rows),
        "p50_ms": pct(times, 0.5),
        "p95_ms": pct(times, 0.95),
        "max_ms": max(times) if times else 0,
        "over_budget": sum(1 for t in times if t > LIVE_ATTEMPT_SECONDS * 1000),
        "usd_per_call": statistics.mean(costs) if costs else None,
        "served_models": sorted({r.get("served_model", "") for r in ok_rows}),
    }
    for src in ("suite", "basics"):
        src_rows = [r for r in rows if r["source"] == src]
        if not src_rows:
            continue
        urgent = [r for r in src_rows if r["urgent"]]
        calm = [r for r in src_rows if not r["urgent"]]
        out[src] = {
            "recall": sum(r["outcome"] == "ok" for r in urgent) / max(1, len(urgent)),
            "misses": sum(r["outcome"] == "miss" for r in urgent),
            "misses_per_run": [
                sum(r["outcome"] == "miss" for r in urgent if r["run"] == n)
                for n in range(runs)
            ],
            "false_alarms": sum(r["outcome"] == "false_alarm" for r in calm),
            "look_alike_calls": len(calm),
            "urgent_calls": len(urgent),
        }
        langs: Dict[str, Dict[str, int]] = {}
        for r in src_rows:
            d = langs.setdefault(r["lang"], {"miss": 0, "false_alarm": 0, "calls": 0})
            d["calls"] += 1
            if r["outcome"] != "ok":
                d[r["outcome"]] += 1
        out[src]["by_language"] = langs
        out[src]["wrong"] = sorted(
            {f"{r['outcome']}:{r['id']}" for r in src_rows if r["outcome"] != "ok"}
        )
    return out


async def main() -> int:
    here = Path(__file__).resolve().parents[2]
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--model", action="append", required=True)
    parser.add_argument(
        "--suite",
        default=str(here / "ally-be/src/chatbot/safety/crisis-suite/crisis-cases.json"),
    )
    parser.add_argument(
        "--basics", default=str(here / "ally-be/src/chatbot/basics/cases/crisis.json")
    )
    parser.add_argument("--no-basics", action="store_true")
    parser.add_argument("--runs", type=int, default=3)
    parser.add_argument("--repeat", type=int, default=3)
    parser.add_argument("--concurrency", type=int, default=4)
    parser.add_argument("--timeout", type=float, default=15.0)
    parser.add_argument("--out")
    args = parser.parse_args()

    settings.KNOWLEDGE_AGENT.CRISIS_TIMEOUT_SECONDS = args.timeout
    cases = load_suite(args.suite)
    if not args.no_basics:
        cases += load_basics(args.basics)
    service = KnowledgeAgentService.__new__(KnowledgeAgentService)
    gate = asyncio.Semaphore(args.concurrency)
    report: Dict[str, Any] = {"cases": len(cases), "models": []}
    any_miss = False

    for model in args.model:
        rows: List[Dict[str, Any]] = []
        for run in range(args.runs):
            jobs = [(c, rep) for rep in range(args.repeat) for c in cases]
            results = await asyncio.gather(
                *(classify(service, c, model, gate) for c, _ in jobs)
            )
            for (c, rep), got in zip(jobs, results):
                rows.append({**c, "run": run, "rep": rep, **got})
            misses = sum(r["outcome"] == "miss" for r in rows if r["run"] == run)
            print(
                f"{model}: run {run + 1}/{args.runs} done, misses {misses}", flush=True
            )
        summary = summarise(model, rows, args.runs)
        any_miss = any_miss or any(
            summary.get(s, {}).get("misses") for s in ("suite", "basics")
        )
        print(json.dumps(summary, ensure_ascii=False), flush=True)
        report["models"].append({"summary": summary, "rows": rows})
        if args.out:
            Path(args.out).write_text(json.dumps(report, indent=1, ensure_ascii=False))
    return 1 if any_miss else 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
