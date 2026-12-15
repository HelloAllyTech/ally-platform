"""MESH1 test bench: a candidate model, on a route and privacy level, on our sets.

Runs a job's cases in-process through the same code as live (the router included),
once per candidate, and writes one table. Each candidate is ``route:privacy:model``:

    direct::gpt-5.4-mini                      today's path, OpenAI direct
    openrouter:strict:openai/gpt-5.4-mini     OpenRouter, zero retention (Azure)
    openrouter:standard:openai/gpt-5.4-mini   OpenRouter, no training
    openrouter:standard:openrouter/auto       OpenRouter's own pick (bench only)

    poetry run python scripts/model_bench.py --job crisis \\
        --candidate direct::gpt-6-luna \\
        --candidate openrouter:strict:openai/gpt-6-luna \\
        [--runs 3] [--repeat 3] [--concurrency 4] [--out ../evals/model-bench/results]

Jobs: ``crisis`` (the crisis suite, all languages, plus 15a's basics). The answer
sets run through ``evals/usecases/run.mjs`` against a stack whose ally-be has the
router switched on for the job; the notes say how.

What it measures per candidate: quality (the set's own score), p50 and p95 time,
cost per call (OpenRouter's own figure when routed, else list prices), failures,
which provider served the calls, and how often the crisis hedge answered instead,
overall and per language. Needs OPENAI__API_KEY, and an OpenRouter key (set in
Assistants admin, else OPENROUTER__API_KEY) for a routed candidate. Nothing is
stored except the result files; no text leaves them but case ids.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import statistics
import sys
import time
from collections import Counter
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from typing import Any, Dict, List
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from app.core.config import settings  # noqa: E402
from app.core.llm import openrouter_key  # noqa: E402
from app.core.llm import router as model_router  # noqa: E402
from app.core.llm_usage import emitter  # noqa: E402

JOBS = {"crisis": "whatsapp-crisis-classify"}


def pct(values: List[float], q: float) -> float:
    if not values:
        return 0.0
    values = sorted(values)
    return values[min(len(values) - 1, int(round(q * (len(values) - 1))))]


@dataclass(frozen=True)
class Candidate:
    route: str
    privacy: str
    model: str

    @classmethod
    def parse(cls, text: str) -> "Candidate":
        parts = text.split(":", 2)
        if len(parts) != 3:
            raise argparse.ArgumentTypeError(
                f"{text!r}: use route:privacy:model, "
                "e.g. openrouter:strict:openai/gpt-5.4-mini"
            )
        route, privacy, model = parts
        if route not in ("direct", "openrouter"):
            raise argparse.ArgumentTypeError(f"{text!r}: route is direct or openrouter")
        if route == "openrouter" and privacy not in ("strict", "standard", "open"):
            raise argparse.ArgumentTypeError(
                f"{text!r}: privacy is strict, standard or open"
            )
        return cls(route, privacy or "", model)

    @property
    def label(self) -> str:
        return f"{self.route}:{self.privacy}:{self.model}"

    @property
    def wire_model(self) -> str:
        """The model the job is asked for: our spelling, except the bench-only auto."""
        if self.model == model_router.OPENROUTER_AUTO:
            return self.model
        return model_router.bare_model_id(self.model)


def summarise_calls(rows: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Time, cost, failures and who served, from the call-log rows the run wrote."""
    first = [r for r in rows if not r.get("fallback_used")]
    ok = [r for r in rows if r.get("ok")]
    times = [r["latency_ms"] for r in ok if r.get("latency_ms") is not None]
    costs = [r["cost_usd"] for r in ok if isinstance(r.get("cost_usd"), (int, float))]
    return {
        "attempts": len(rows),
        "failed_attempts": sum(1 for r in rows if not r.get("ok")),
        "errors": dict(Counter(r.get("error_code") for r in rows if not r.get("ok"))),
        "fell_back": sum(1 for r in rows if r.get("fallback_used") and r.get("ok")),
        "hedge_answered": sum(
            1 for r in ok if r.get("route") == model_router.ROUTE_CRISIS_DIRECT_FALLBACK
        ),
        "providers": dict(
            Counter(r.get("provider_served") for r in first if r.get("ok"))
        ),
        "p50_ms": pct(times, 0.5),
        "p95_ms": pct(times, 0.95),
        "usd_per_call_reported": statistics.mean(costs) if costs else None,
    }


def table(results: List[Dict[str, Any]]) -> str:
    head = (
        "| Candidate | Recall | Misses | False alarms | Failed | Hedge answered "
        "| p50 | p95 | $/call | Served by |\n"
        "|---|---|---|---|---|---|---|---|---|---|\n"
    )
    lines = []
    for r in results:
        q = r.get("quality", {}).get("suite", {})
        c = r["calls"]
        usd = c["usd_per_call_reported"] or r.get("quality", {}).get("usd_per_call")
        served = ", ".join(
            f"{k} {v}" for k, v in sorted(c["providers"].items(), key=str)
        )
        lines.append(
            f"| `{r['candidate']}` | {q.get('recall', 0):.1%} | {q.get('misses', 0)} "
            f"| {q.get('false_alarms', 0)} | {r.get('quality', {}).get('failed', 0)} "
            f"| {c['hedge_answered']} | {c['p50_ms'] / 1000:.2f} s "
            f"| {c['p95_ms'] / 1000:.2f} s "
            f"| {'—' if usd is None else f'${usd:.5f}'} | {served or '—'} |"
        )
    return head + "\n".join(lines) + "\n"


async def run_crisis(candidate: Candidate, args) -> Dict[str, Any]:
    # Imported here: it replaces the usage emitter when imported (it captures tokens).
    import crisis_model_compare as crisis

    from app.core.knowledge_agent.agent import KnowledgeAgentService

    here = Path(__file__).resolve().parents[2]
    cases = crisis.load_suite(
        args.suite
        or str(here / "ally-be/src/chatbot/safety/crisis-suite/crisis-cases.json")
    ) + crisis.load_basics(
        args.basics or str(here / "ally-be/src/chatbot/basics/cases/crisis.json")
    )
    # Only classify_crisis is called: no chunk store needed (as crisis_model_compare).
    service = KnowledgeAgentService.__new__(KnowledgeAgentService)
    gate = asyncio.Semaphore(args.concurrency)
    rows: List[Dict[str, Any]] = []
    for run in range(args.runs):
        batch = []
        for case in cases:
            for _ in range(args.repeat):
                batch.append(case)
        got = await asyncio.gather(
            *(crisis.classify(service, c, candidate.wire_model, gate) for c in batch)
        )
        rows.extend({**c, **g, "run": run} for c, g in zip(batch, got))
    return crisis.summarise(candidate.wire_model, rows, args.runs)


async def bench(candidate: Candidate, args) -> Dict[str, Any]:
    job = JOBS[args.job]
    calls: List[Dict[str, Any]] = []
    ticket = None
    if candidate.route == "openrouter":
        # The key set in Assistants admin (from ally-be over the service key),
        # else OPENROUTER__API_KEY. Never printed.
        if not await openrouter_key.refresh():
            raise SystemExit(
                "No OpenRouter key: set one in Assistants admin → Models & routing "
                "(with ALLY_CORE__ENDPOINT and ALLY_CORE__API_KEY pointing at that "
                "ally-be), or OPENROUTER__API_KEY."
            )
        ticket = model_router.RouteTicket(
            privacy=candidate.privacy, jobs=frozenset({job})
        )
    with (
        patch.object(emitter, "emit_model_call", side_effect=calls.append),
        patch.object(settings.MODEL_ROUTER, "ENABLED", candidate.route == "openrouter"),
        model_router.use_ticket(ticket),
        model_router.bench_model(
            candidate.model if candidate.model == model_router.OPENROUTER_AUTO else None
        ),
    ):
        started = time.monotonic()
        quality = await run_crisis(candidate, args)
        took = time.monotonic() - started
    return {
        "candidate": candidate.label,
        "job": job,
        "date": date.today().isoformat(),
        "router_version": model_router.router_version(),
        "seconds": round(took, 1),
        "quality": quality,
        "calls": summarise_calls(calls),
    }


async def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--job", choices=sorted(JOBS), default="crisis")
    parser.add_argument(
        "--candidate", type=Candidate.parse, action="append", required=True
    )
    parser.add_argument("--suite")
    parser.add_argument("--basics")
    parser.add_argument("--runs", type=int, default=3)
    parser.add_argument("--repeat", type=int, default=3)
    parser.add_argument("--concurrency", type=int, default=4)
    parser.add_argument(
        "--out",
        default=str(Path(__file__).resolve().parents[2] / "evals/model-bench/results"),
    )
    args = parser.parse_args()

    results = [await bench(c, args) for c in args.candidate]
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    stem = out / f"{date.today().isoformat()}-{args.job}"
    stem.with_suffix(".json").write_text(json.dumps(results, indent=2, default=str))
    stem.with_suffix(".md").write_text(table(results))
    print(table(results))
    print(f"Wrote {stem}.json and {stem}.md")
    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
