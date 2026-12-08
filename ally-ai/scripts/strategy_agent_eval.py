"""Run the Strategy Agent eval harness and write a report.

Offline (no model, free, what CI runs):

    poetry run python scripts/strategy_agent_eval.py --agent stub

Live (simulated owner and judges on real models; needs OPENAI__API_KEY and
GEMINI__API_KEY in the environment):

    poetry run python scripts/strategy_agent_eval.py --agent stub \
        --owner model --judges model

Reports go to ``evals/strategy-agent/runs/<date>-<agent>-<mode>/`` (report.json and
report.md) and are committed. They hold fictional fixture data only. ``--out`` writes
somewhere else, e.g. a scratch folder for a smoke run.
"""

from __future__ import annotations

import argparse
import asyncio
import datetime as dt
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.strategy_eval.be_agent import BeAgent  # noqa: E402
from app.core.strategy_eval.contract import eval_root  # noqa: E402
from app.core.strategy_eval.fixtures import fixture_ids, load_fixture  # noqa: E402
from app.core.strategy_eval.graph_agent import GraphAgent  # noqa: E402
from app.core.strategy_eval.judges import Judges  # noqa: E402
from app.core.strategy_eval.models import CostMeter  # noqa: E402
from app.core.strategy_eval.owner import ModelOwner, ScriptedOwner  # noqa: E402
from app.core.strategy_eval.report import (  # noqa: E402
    find_previous,
    regressions,
    render_markdown,
    summarise,
)
from app.core.strategy_eval.runner import RunConfig, run_all  # noqa: E402
from app.core.strategy_eval.stub_agent import StubAgent  # noqa: E402

AGENTS = {"stub": StubAgent, "graph": GraphAgent, "be": BeAgent}


def parse_args(argv=None) -> argparse.Namespace:
    p = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    p.add_argument("--agent", choices=sorted(AGENTS), default="stub")
    p.add_argument(
        "--fixtures", default="all", help="Comma-separated fixture ids, or 'all'."
    )
    p.add_argument("--k", type=int, default=3, help="Repeats per fixture.")
    p.add_argument("--rounds", type=int, default=4)
    p.add_argument("--answers-per-round", type=int, default=5)
    p.add_argument("--section-bar", type=float, default=1.0)
    p.add_argument("--owner", choices=["scripted", "model"], default="scripted")
    p.add_argument("--judges", choices=["code", "model"], default="code")
    p.add_argument("--seed", default="chunk13")
    p.add_argument(
        "--out", type=Path, help="Report folder (default: a dated folder under runs/)."
    )
    p.add_argument(
        "--fail-on-regression",
        action="store_true",
        help="Exit 1 if any case got worse.",
    )
    return p.parse_args(argv)


async def main(argv=None) -> int:
    args = parse_args(argv)
    ids = fixture_ids() if args.fixtures == "all" else args.fixtures.split(",")
    fixtures = [load_fixture(i) for i in ids]
    meter = CostMeter()
    judges = Judges(meter, use_model=args.judges == "model")
    config = RunConfig(
        k=args.k,
        rounds=args.rounds,
        answers_per_round=args.answers_per_round,
        section_bar=args.section_bar,
        seed=args.seed,
    )
    agent_cls = AGENTS[args.agent]

    def make_owner(fixture):
        if args.owner == "model":
            return ModelOwner(fixture, meter)
        return ScriptedOwner(fixture)

    cases = await run_all(fixtures, agent_cls, make_owner, judges, config)
    mode = {"owner": args.owner, "judges": args.judges}
    mode_key = (
        "offline"
        if args.owner == "scripted" and args.judges == "code"
        else f"owner-{args.owner}+judges-{args.judges}"
    )
    report = summarise(
        cases,
        agent=agent_cls.name,
        agent_version=agent_cls.version,
        mode=mode,
        config=config,
        meter=meter,
        judges=judges,
    )
    now = dt.datetime.now(dt.timezone.utc)
    report["runAt"] = now.strftime("%Y-%m-%d %H:%M UTC")
    report["modeKey"] = mode_key

    runs_dir = eval_root() / "runs"
    out = args.out or runs_dir / f"{now:%Y-%m-%d}-{agent_cls.name}-{mode_key}"
    previous = find_previous(runs_dir, agent_cls.name, mode_key, exclude=out)
    report["comparedWith"] = previous.get("runAt") if previous else None
    report["regressions"] = regressions(report, previous)

    out.mkdir(parents=True, exist_ok=True)
    (out / "report.json").write_text(
        json.dumps(report, indent=1, default=str) + "\n", encoding="utf-8"
    )
    (out / "report.md").write_text(render_markdown(report), encoding="utf-8")
    print(render_markdown(report))
    print(f"\nWrote {out}")
    if args.fail_on_regression and report["regressions"]:
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
