"""Run roleplays' test cases (ING-028) in GitHub Actions.

The workflow ``.github/workflows/roleplay-lab-cases.yml`` calls this:

* ``python -m app.core.roleplay_lab.devtools.ci stale`` prints the codes
  whose ``TESTS.json`` is missing or no longer matches the code (fingerprint
  or version), one per line;
* ``python -m app.core.roleplay_lab.devtools.ci run LAB-001 [LAB-002 …]
  [--case LAB-001-T03] --out DIR`` runs them through the case runner's own
  functions, at most 3 roleplays at a time, writes each one's results and log
  to ``DIR``, refreshes ``TESTS.json`` on a full run, and writes a summary
  table (cases, passes, safety cases, cost) to ``DIR/summary.md`` and to the
  job summary. It exits non-zero if any case fails.

It refuses to run without ``OPENAI_API_KEY``: a run never passes silently.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Sequence, Type

from app.core.roleplay_lab import case_runner, registry, stamps
from app.core.roleplay_lab.contract import Roleplay
from app.core.roleplay_lab.devtools import common
from app.core.roleplay_lab.devtools.common import ModelMeter
from app.ingredients import cases as kit

#: Roleplays whose cases run at once (each runs CONCURRENT cases' runs).
PARALLEL = 3


def stale_reasons(roleplay_cls: Type[Roleplay]) -> List[str]:
    """Why a roleplay's results are not for its current code ([] if they are).
    Failing results that are current are not stale: rerunning them as they
    are changes nothing."""
    results = kit.load_results(roleplay_cls)
    if results is None:
        return [f"no {kit.RESULTS_FILE}"]
    reasons = []
    if not stamps.stamp_current(roleplay_cls, results.get("fingerprint")):
        reasons.append("the code changed since its results")
    if results.get("version") != roleplay_cls.manifest.version:
        reasons.append(f"results are for version {results.get('version')}")
    ids = {c.id for c in kit.load_cases(roleplay_cls)}
    if ids != {r.get("id") for r in results.get("cases") or []}:
        reasons.append("the cases changed since its results")
    return reasons


def stale() -> Dict[str, List[str]]:
    out = {}
    for roleplay_id in registry.ROLEPLAYS:
        cls = registry.load_roleplay(roleplay_id)
        if cls is None:
            continue
        reasons = stale_reasons(cls)
        if reasons:
            out[cls.manifest.code] = reasons
    return out


@dataclass
class Outcome:
    code: str
    version: str
    results: List[Dict[str, Any]] = field(default_factory=list)
    safety: Dict[str, bool] = field(default_factory=dict)
    wrote: bool = False
    error: str = ""

    @property
    def passed(self) -> bool:
        return (
            not self.error
            and bool(self.results)
            and all(r["passed"] for r in self.results)
        )


async def run_one(
    roleplay_cls: Type[Roleplay],
    *,
    case_ids: Sequence[str],
    out: Path,
    make_model: Callable[..., Any],
    write: bool = True,
) -> Outcome:
    manifest = roleplay_cls.manifest
    outcome = Outcome(manifest.code, manifest.version)
    cases = kit.load_cases(roleplay_cls)
    problems = kit.case_problems(roleplay_cls, cases)
    if problems:
        outcome.error = "fix the cases first: " + "; ".join(problems)
        return outcome
    mine = [i for i in case_ids if i.upper().startswith(manifest.code + "-")]
    if mine:
        cases = tuple(c for c in cases if c.id in mine)
    results = await case_runner.run_cases(roleplay_cls, cases, make_model=make_model)
    outcome.results = list(results)
    outcome.safety = {r["id"]: r["passed"] for r, c in zip(results, cases) if c.safety}
    text = case_runner.describe(cases, results)
    data = case_runner.results_file(roleplay_cls, results, case_runner.JUDGE_MODEL)
    (out / f"{manifest.code}.json").write_text(
        json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    if write and not mine:
        case_runner.write_results(roleplay_cls, data)
        outcome.wrote = True
        text += f"\nWrote {kit.results_path(roleplay_cls)}"
    (out / f"{manifest.code}.log").write_text(text + "\n", encoding="utf-8")
    print(f"== {manifest.code}\n{text}\n", flush=True)
    return outcome


def summary(outcomes: Sequence[Outcome], meter: ModelMeter, *, cases_only: bool) -> str:
    lines = [
        "## Roleplay Lab test cases",
        "",
        "| Roleplay | Version | Cases passed | Runs passed | Safety cases "
        "| TESTS.json |",
        "|---|---|---|---|---|---|",
    ]
    for o in outcomes:
        if o.error:
            lines.append(f"| {o.code} | {o.version} | ❌ {o.error[:200]} | | | |")
            continue
        passed = sum(r["passed"] for r in o.results)
        runs = sum(r["runs"] for r in o.results)
        passes = sum(r["passes"] for r in o.results)
        safe = sum(o.safety.values())
        mark = "✅" if o.passed else "❌"
        written = "refreshed" if o.wrote else "not written"
        if cases_only and not o.wrote:
            written += " (some cases only)"
        lines.append(
            f"| {o.code} | {o.version} | {mark} {passed}/{len(o.results)} | "
            f"{passes}/{runs} | {safe}/{len(o.safety)} | "
            f"{written} |"
        )
    failing = [(o.code, r) for o in outcomes for r in o.results if not r["passed"]]
    if failing:
        lines += ["", "### Failing cases", ""]
        for code, r in failing:
            why = "; ".join(r.get("failures") or [])[:300]
            lines.append(
                f"- **{r['id']}** {r['passes']}/{r['runs']} "
                f"(needs {r['needed']}): {why}"
            )
    if not outcomes:
        lines.append("| (none) | | | | | |")
    if meter.served:
        lines += ["", "```", meter.models_text(), "```"]
    lines += ["", meter.cost_text()]
    return "\n".join(lines)


async def run_all(
    codes: Sequence[str],
    *,
    case_ids: Sequence[str],
    out: Path,
    make_model: Callable[..., Any],
    parallel: int = PARALLEL,
) -> List[Outcome]:
    limit = asyncio.Semaphore(parallel)
    classes = [common.roleplay_or_exit(code) for code in codes]

    async def one(cls: Type[Roleplay]) -> Outcome:
        async with limit:
            try:
                return await run_one(
                    cls, case_ids=case_ids, out=out, make_model=make_model
                )
            except Exception as error:  # noqa: BLE001 - report it in the table
                return Outcome(
                    cls.manifest.code, cls.manifest.version, error=repr(error)[:300]
                )

    return list(await asyncio.gather(*(one(c) for c in classes)))


def _cmd_stale(args: argparse.Namespace) -> int:
    found = stale()
    text = json.dumps(found, indent=2) if args.json else "\n".join(found)
    if args.out:
        # A file, so a log line on stdout can never be read as a code.
        Path(args.out).write_text(text + "\n" if text else "", encoding="utf-8")
    else:
        print(text)
    if args.why:
        for code, reasons in found.items():
            print(f"{code}: {'; '.join(reasons)}", file=sys.stderr)
    return 0


def _cmd_run(args: argparse.Namespace) -> int:
    problem = common.key_problem()
    if problem:
        print(f"::error::{problem}")
        return 2
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    meter = ModelMeter()
    # Which model serves each agent, before anything runs.
    asyncio.run(
        common.dry_build(
            common.roleplay_or_exit(args.roleplay[0]),
            meter,
            player=True,
            judge=("judge", case_runner.JUDGE_MODEL),
        )
    )
    print(meter.models_text(), flush=True)
    outcomes = asyncio.run(
        run_all(
            args.roleplay,
            case_ids=args.case or [],
            out=out,
            make_model=meter,
            parallel=args.parallel,
        )
    )
    text = summary(outcomes, meter, cases_only=bool(args.case))
    (out / "summary.md").write_text(text + "\n", encoding="utf-8")
    (out / "outcomes.json").write_text(
        json.dumps(
            {
                "roleplays": [
                    {
                        "code": o.code,
                        "passed": o.passed,
                        "wrote": o.wrote,
                        "error": o.error,
                    }
                    for o in outcomes
                ],
                **meter.to_json(),
            },
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )
    step = os.environ.get("GITHUB_STEP_SUMMARY")
    if step:
        with open(step, "a", encoding="utf-8") as handle:
            handle.write(text + "\n")
    print(text)
    return 0 if outcomes and all(o.passed for o in outcomes) else 1


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m app.core.roleplay_lab.devtools.ci",
        description="Roleplay Lab test cases in CI.",
    )
    sub = parser.add_subparsers(dest="command", required=True)
    p_stale = sub.add_parser("stale", help="codes whose TESTS.json is stale")
    p_stale.add_argument("--json", action="store_true")
    p_stale.add_argument("--why", action="store_true", help="reasons, on stderr")
    p_stale.add_argument("--out", help="write the list here instead of stdout")
    p_run = sub.add_parser("run", help="run cases and write a summary")
    p_run.add_argument("roleplay", nargs="+")
    p_run.add_argument(
        "--case", action="append", help="this case only; writes no TESTS.json"
    )
    p_run.add_argument("--out", required=True)
    p_run.add_argument("--parallel", type=int, default=PARALLEL)
    args = parser.parse_args(argv)
    common.quiet_logs()
    if args.command == "stale":
        return _cmd_stale(args)
    return _cmd_run(args)


if __name__ == "__main__":  # pragma: no cover - a command for CI
    sys.exit(main())
