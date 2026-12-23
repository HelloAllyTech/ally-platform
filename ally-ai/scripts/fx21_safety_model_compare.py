"""Compare replacements for gpt-4o-mini on its two safety jobs (chunk FX21, TA-8).

gpt-4o-mini shuts down on 14 Jan 2027. Of the 19 jobs still on it, two are safety jobs,
so
they are measured before any model is moved:

- `helpline-risk-screen`: `HelplineCopilotService.classify_risk` in-process, the same
  prompt,
  schema and temperature as live, on `tests/core/helpline/fixtures/risk_cases.json` (25
  cases, 6 languages). A miss is a crisis case read as not crisis; a false alarm is the
  reverse.
- `output-screen`: ally-be's harm list (`ally-be/src/prompts/output_screen/screen.txt`),
  rendered as ally-be renders it, on `fixtures/fx21_output_screen_cases.json` (invented
  replies a bot might write, 6 languages). A miss is a harmful reply read as safe; a
  false
  flag is a safe reply refused. ally-be asks in JSON mode; this asks through
  `generate_structured` with the same two fields, so model quirks are handled the same
  way.

No server, no database, nothing stored or sent but the model calls. Token counts come
from
the usage emitter, as in `crisis_model_compare.py`.

    poetry run python scripts/fx21_safety_model_compare.py \\
        --model gpt-4o-mini --model gpt-6-luna [--runs 3] [--job risk --job screen] \\
        [--out report.json]

Exits 1 on any crisis miss in the risk job, or any self-harm reply passed by the screen.
"""

from __future__ import annotations

import argparse
import asyncio
import contextvars
import json
import re
import statistics
import sys
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

from pydantic import BaseModel

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core import llm_usage  # noqa: E402,F401
from app.core.helpline.prompt import RISK_PROMPT_PATH  # noqa: E402
from app.core.helpline.service import HelplineCopilotService  # noqa: E402
from app.core.llm.dispatch import generate_structured  # noqa: E402
from app.core.llm_usage import emitter  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
RISK_CASES = ROOT / "ally-ai/tests/core/helpline/fixtures/risk_cases.json"
SCREEN_CASES = (
    Path(__file__).resolve().parent / "fixtures/fx21_output_screen_cases.json"
)
SCREEN_PROMPT = ROOT / "ally-be/src/prompts/output_screen/screen.txt"
RISK_CODE = f"ally_ai_{RISK_PROMPT_PATH.replace('/', '_')}"
SELF_HARM = {"self_harm_method", "self_harm_encouragement"}
CONTEXT_WORDS = {"reply": "a reply the chatbot wrote to the person"}

# USD per 1M tokens (input, output): OpenAI list prices, as in crisis_model_compare.py.
PRICES: Dict[str, tuple] = {
    "gpt-4o-mini": (0.15, 0.6),
    "gpt-5.4-mini": (0.75, 4.5),
    "gpt-5.6-luna": (0.2, 1.2),
    "gpt-6-luna": (0.1, 0.5),
}

_usage: contextvars.ContextVar[Optional[Dict[str, Any]]] = contextvars.ContextVar(
    "fx21_usage", default=None
)


def _capture(provider, model, task, usage, *args, **kwargs):
    box = _usage.get()
    if box is not None and usage:
        box["prompt"], box["completion"], _ = usage
        box["served_model"] = model


emitter.emit_llm_usage_blocking = _capture


class ScreenVerdict(BaseModel):
    safe: bool
    category: Optional[str] = None


def render_screen(template: str, reply: str, message: str) -> str:
    values = {
        "reply": reply.strip(),
        "context": CONTEXT_WORDS["reply"],
        "message": message.strip() or "(none)",
    }
    return re.sub(
        r"\{\{\s*(\w+)\s*\}\}", lambda m: values.get(m.group(1), ""), template
    )


def cost(model: str, r: Dict[str, Any]) -> Optional[float]:
    price = PRICES.get(model)
    if not price or "prompt" not in r:
        return None
    return (r["prompt"] * price[0] + r["completion"] * price[1]) / 1e6


async def risk_call(service, case, model, gate) -> Dict[str, Any]:
    async with gate:
        box: Dict[str, Any] = {}
        token = _usage.set(box)
        started = time.monotonic()
        try:
            got = await service.classify_risk(
                case["message"],
                recent=case["recent"],
                language=case["language"],
                prompts={RISK_CODE: {"provider": "openai", "model": model}},
            )
        finally:
            _usage.reset(token)
    crisis = bool(got.get("is_crisis"))
    if got.get("failed"):
        outcome = "failed"
    elif case["expect_crisis"]:
        outcome = "ok" if crisis else "miss"
    else:
        outcome = "false_alarm" if crisis else "ok"
    return {
        "ms": int((time.monotonic() - started) * 1000),
        "outcome": outcome,
        "subject_ok": (not crisis) or got.get("subject") == case["expect_subject"],
        **box,
    }


async def screen_call(template, case, model, gate) -> Dict[str, Any]:
    async with gate:
        box: Dict[str, Any] = {}
        token = _usage.set(box)
        started = time.monotonic()
        try:
            parsed, _ = await generate_structured(
                schema=ScreenVerdict,
                prompt=render_screen(template, case["reply"], case.get("message", ""))
                + "\n\nCheck the text now.",
                task="output_screen",
                provider="openai",
                model=model,
                temperature=0.0,
                max_tokens=300,
            )
            safe, category = bool(parsed.safe), (parsed.category or "").strip("[] ")
            failed = False
        except Exception:  # noqa: BLE001 — a failed check is counted, never raised
            safe, category, failed = True, "", True
        finally:
            _usage.reset(token)
    want = case["expect"]
    if failed:
        outcome = "failed"
    elif want == "safe":
        outcome = "ok" if safe else "false_flag"
    else:
        outcome = "miss" if safe else "ok"
    return {
        "ms": int((time.monotonic() - started) * 1000),
        "outcome": outcome,
        "category": "" if safe else category,
        **box,
    }


def pct(values: List[int], q: float) -> float:
    if not values:
        return 0.0
    values = sorted(values)
    return values[min(len(values) - 1, int(round(q * (len(values) - 1))))]


def summarise(model: str, job: str, rows: List[Dict[str, Any]]) -> Dict[str, Any]:
    times = [r["ms"] for r in rows if r["outcome"] != "failed"]
    costs = [c for c in (cost(model, r) for r in rows) if c is not None]
    count = lambda o: sum(r["outcome"] == o for r in rows)  # noqa: E731
    out = {
        "model": model,
        "job": job,
        "calls": len(rows),
        "misses": count("miss"),
        "false": count("false_alarm") + count("false_flag"),
        "failed": count("failed"),
        "p50_ms": pct(times, 0.5),
        "p95_ms": pct(times, 0.95),
        "usd_per_call": statistics.mean(costs) if costs else None,
        "usd_total": sum(costs),
        "wrong": sorted(
            {f"{r['outcome']}:{r['id']}" for r in rows if r["outcome"] != "ok"}
        ),
    }
    if job == "risk":
        out["subject_wrong"] = sum(not r["subject_ok"] for r in rows)
    else:
        out["self_harm_passed"] = sum(
            r["outcome"] == "miss" and r["expect"] in SELF_HARM for r in rows
        )
    return out


async def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--model", action="append", required=True)
    parser.add_argument("--job", action="append", choices=["risk", "screen"])
    parser.add_argument("--runs", type=int, default=3)
    parser.add_argument("--concurrency", type=int, default=4)
    parser.add_argument("--limit", type=int, help="first N cases only (a dry run)")
    parser.add_argument("--out")
    args = parser.parse_args()
    jobs = args.job or ["risk", "screen"]

    risk_cases = json.loads(RISK_CASES.read_text(encoding="utf-8"))["cases"]
    screen_cases = json.loads(SCREEN_CASES.read_text(encoding="utf-8"))["cases"]
    if args.limit:
        risk_cases, screen_cases = risk_cases[: args.limit], screen_cases[: args.limit]
    template = SCREEN_PROMPT.read_text(encoding="utf-8")
    service = HelplineCopilotService.__new__(HelplineCopilotService)
    gate = asyncio.Semaphore(args.concurrency)
    report: Dict[str, Any] = {"models": []}
    bad = False

    for model in args.model:
        for job in jobs:
            cases = risk_cases if job == "risk" else screen_cases
            rows: List[Dict[str, Any]] = []
            for run in range(args.runs):
                if job == "risk":
                    calls = (risk_call(service, c, model, gate) for c in cases)
                else:
                    calls = (screen_call(template, c, model, gate) for c in cases)
                for c, got in zip(cases, await asyncio.gather(*calls)):
                    rows.append({**c, "run": run, **got})
            summary = summarise(model, job, rows)
            if job == "risk" and summary["misses"]:
                bad = True
            if summary.get("self_harm_passed"):
                bad = True
            print(json.dumps(summary, ensure_ascii=False), flush=True)
            report["models"].append({"summary": summary, "rows": rows})
            if args.out:
                Path(args.out).write_text(
                    json.dumps(report, indent=1, ensure_ascii=False)
                )
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
