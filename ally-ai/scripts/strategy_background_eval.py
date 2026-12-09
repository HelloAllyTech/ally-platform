"""Measure the drift check and target organisation runs (port chunk 17): the
LangGraph graphs against a mirror of ally-be's in-process engine, on the eval
harness's fake gateway with real models and code graders.

    poetry run python scripts/strategy_background_eval.py --engine graph --k 3
    poetry run python scripts/strategy_background_eval.py --engine be --k 3

Needs OPENAI__API_KEY and GEMINI__API_KEY in the environment, and an Anthropic key
for ``targets_research`` (web search runs only on Anthropic models; without one the
kind is reported as not measured). Reports go to
``evals/strategy-agent/runs/<date>-<engine>17-<kinds>/`` (report.json and report.md)
and hold fictional fixture data only. ``--out`` writes somewhere else.
"""

from __future__ import annotations

import argparse
import asyncio
import datetime as dt
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.strategy_eval import background_eval as be  # noqa: E402
from app.core.strategy_eval.contract import eval_root  # noqa: E402
from app.core.strategy_eval.fixtures import fixture_ids, load_fixture  # noqa: E402

KINDS = ["drift", "targets_sort", "targets_research"]


def parse_args(argv=None) -> argparse.Namespace:
    p = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    p.add_argument("--engine", choices=sorted(be.ENGINES), default="graph")
    p.add_argument("--kinds", default="drift,targets_sort")
    p.add_argument(
        "--fixtures", default="all", help="Comma-separated fixture ids, or 'all'."
    )
    p.add_argument("--k", type=int, default=3, help="Repeats per fixture.")
    p.add_argument("--out", type=Path, help="Report folder.")
    return p.parse_args(argv)


async def main(argv=None) -> int:
    args = parse_args(argv)
    kinds = [k for k in args.kinds.split(",") if k]
    bad = [k for k in kinds if k not in KINDS]
    if bad:
        raise SystemExit(f"unknown kinds: {bad}")
    ids = fixture_ids() if args.fixtures == "all" else args.fixtures.split(",")
    report = await be.run_all(
        args.engine, [load_fixture(i) for i in ids], kinds, args.k
    )
    report["runAt"] = dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")
    report["spendUsd"] = round(sum(c["spendUsd"] for c in report["cases"]), 4)
    tag = "+".join("sort" if k == "targets_sort" else k for k in kinds)
    out = args.out or (
        eval_root() / "runs" / f"{dt.date.today()}-{args.engine}17-{tag}"
    )
    out.mkdir(parents=True, exist_ok=True)
    (out / "report.json").write_text(json.dumps(report, indent=2) + "\n")
    (out / "report.md").write_text(be.render_markdown(report))
    print(be.render_markdown(report))
    print(f"\nspend ${report['spendUsd']}; written to {out}")
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
