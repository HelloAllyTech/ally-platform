"""ING-034 Side-by-side variants: two versions of a roleplay, or of an
ingredient, played against each other by AI practice players only.

``python -m app.core.roleplay_lab.wisdom.variants LAB-002 --a origin/master
--b WORKTREE --runs 10 --player listener --player fixer`` checks out each side
(a git ref, or ``WORKTREE`` for your working copy) in its own git worktree,
and in each plays the same practice calls (ING-027: ``--runs`` per player,
``--turns`` each). For an ingredient (``ING-005``), each side plays every
roleplay that pins it there (or ``--roleplays LAB-001,LAB-002``).

Each side is measured the same way, by code and by the realism judge
(ING-031): the share of the character's lines judged real; the share of runs
where a secret opened, and where every secret did; secrets opened per run;
and with ``--cases``, the roleplay's own test cases (ING-028), passed or not.
Then every number is compared with a plain sentence saying which side did
better and **whether the difference is real given the run count** (a
two-proportion or Welch test at p < 0.05), and how many runs would settle it
when it is not yet.

**Practice players only.** Variants never run on calls by staff or
counselors: counselors always get the version that shipped. ``--record``
stores the result in the wisdom store's ledger (``record_lab_experiment``),
and with ``--revision LAB-002-REV4`` as that revision's evidence. Recording
needs an Ally MCP key with Lab write.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Sequence

from app.core.roleplay_lab.wisdom import stats
from app.core.roleplay_lab.wisdom.client import WisdomClient, WisdomError

CODE = "ING-034"
WORKTREE = "WORKTREE"
SERVICE = Path(__file__).resolve().parents[4]
REPO = SERVICE.parent
DEFAULT_PLAYERS = ("listener", "fixer")
CONCURRENT = 4


# -- one side, in its own checkout ---------------------------------------------


async def measure_run(
    run: Any,
    judge_model: Callable[..., Any],
    *,
    about: str,
    second_model: Any = None,
) -> Dict[str, Any]:
    """The numbers of one practice run: secrets from its signals, realism
    from the judge."""
    from app.ingredients import realism

    progress = ((run.log or {}).get("signals") or {}).get("progress") or {}
    lines = [
        ("counselor" if who == "counselor" else "character", text)
        for who, text in getattr(run.roleplay, "transcript", None) or []
    ] or [
        (
            "counselor" if line.get("speaker") == "player" else "character",
            line.get("text", ""),
        )
        for line in (run.log or {}).get("transcript") or []
    ]
    contested = 0
    if second_model is not None:
        # Two judges must agree: a line they split on is contested and in no score.
        agreed = await realism.judge_lines_agreed(
            judge_model, second_model, lines, about=about
        )
        contested = sum(v.contested for v in agreed or [])
        verdicts = (
            None
            if agreed is None
            else [
                realism.LineVerdict(v.index, bool(v.real), v.reason, v.first.why)
                for v in agreed
                if not v.contested
            ]
        )
    else:
        verdicts = await realism.judge_lines(judge_model, lines, about=about)
    reasons: Dict[str, int] = {}
    for v in verdicts or []:
        if not v.real:
            reasons[v.reason] = reasons.get(v.reason, 0) + 1
    opened = int(progress.get("secretsUnlocked") or 0)
    total = int(progress.get("secretsTotal") or 0)
    return {
        "player": run.player.key,
        "endReason": (run.log or {}).get("endReason"),
        "turns": len(run.turns),
        "secretsOpened": opened,
        "secretsTotal": total,
        "characterLines": len(verdicts or []),
        "realLines": sum(v.real for v in verdicts or []),
        "judged": verdicts is not None,
        "contested": contested,
        "notReal": reasons,
    }


async def play_side(
    roleplay_cls: Any,
    players: Sequence[str],
    *,
    runs: int,
    turns: int,
    make_model: Callable[..., Any],
    with_cases: bool = False,
) -> Dict[str, Any]:
    """Play one roleplay on this checkout: ``runs`` practice calls per
    player, each measured; and its cases when asked."""
    from app.core.llm_usage.tasks import LLMTask
    from app.core.roleplay_lab.practice import play_practice_run
    from app.ingredients import realism
    from app.ingredients.practice import BY_KEY

    manifest = roleplay_cls.manifest
    about = getattr(roleplay_cls, "ABOUT", "") or manifest.summary
    limit = asyncio.Semaphore(CONCURRENT)

    async def one(key: str, n: int) -> Dict[str, Any]:
        async with limit:
            run = await play_practice_run(
                roleplay_cls, BY_KEY[key], turns=turns, make_model=make_model
            )
            judge = make_model(
                room=f"variant-{manifest.id}-{key}-{n}",
                roleplay_id=manifest.id,
                agent="realism",
                hot=False,
                temperature=0.0,
                model=realism.MODEL,
                language_code="en-IN",
                task=LLMTask.ROLEPLAY_LAB_REALISM,
            )
            second = make_model(
                room=f"variant-{manifest.id}-{key}-{n}-second",
                roleplay_id=manifest.id,
                agent="realism",
                hot=False,
                temperature=0.0,
                model=realism.SECOND_MODEL,
                language_code="en-IN",
                task=LLMTask.ROLEPLAY_LAB_REALISM,
            )
            return await measure_run(run, judge, about=about, second_model=second)

    measured = await asyncio.gather(*(one(k, n) for k in players for n in range(runs)))
    cases = None
    if with_cases:
        from app.core.roleplay_lab import case_runner
        from app.ingredients import cases as kit

        results = await case_runner.run_cases(
            roleplay_cls, kit.load_cases(roleplay_cls), make_model=make_model
        )
        cases = [
            {"id": r["id"], "passed": r["passed"], "passes": r["passes"]}
            for r in results
        ]
    return {
        "code": manifest.code,
        "version": manifest.version,
        "pins": list(manifest.ingredients),
        "runs": list(measured),
        "cases": cases,
    }


def roleplays_for(subject: str, named: Sequence[str]) -> List[Any]:
    """The roleplays a side plays: the one named, or every one pinning the
    ingredient (or those listed)."""
    from app.core.roleplay_lab import registry
    from app.core.roleplay_lab.practice import find_roleplay

    if subject.startswith("LAB-"):
        found = find_roleplay(subject)
        return [found] if found else []
    every = [registry.load_roleplay(r) for r in registry.ROLEPLAYS]
    pinning = [
        r
        for r in every
        if r is not None
        and any(p.split("@")[0] == subject for p in r.manifest.ingredients)
    ]
    if named:
        pinning = [r for r in pinning if r.manifest.code in named]
    return pinning


async def _side(args: argparse.Namespace) -> int:
    """Run in a side's checkout: play, measure, write JSON."""
    from app.core.roleplay_lab.wisdom.meter import CostMeter

    meter = CostMeter()
    out = []
    for roleplay_cls in roleplays_for(args.subject, args.roleplays or []):
        out.append(
            await play_side(
                roleplay_cls,
                args.player or list(DEFAULT_PLAYERS),
                runs=args.runs,
                turns=args.turns,
                make_model=meter,
                with_cases=args.cases,
            )
        )
    Path(args.out).write_text(
        json.dumps({"roleplays": out, **meter.to_json()}, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    return 0


# -- comparing the two sides ---------------------------------------------------


def totals(side: Dict[str, Any]) -> Dict[str, Any]:
    runs = [r for rp in side.get("roleplays") or [] for r in rp["runs"]]
    cases = [c for rp in side.get("roleplays") or [] for c in (rp.get("cases") or [])]
    reasons: Dict[str, int] = {}
    for r in runs:
        for k, v in (r.get("notReal") or {}).items():
            reasons[k] = reasons.get(k, 0) + v
    return {
        "runs": len(runs),
        "lines": sum(r["characterLines"] for r in runs),
        "realLines": sum(r["realLines"] for r in runs),
        "contestedLines": sum(r.get("contested", 0) for r in runs),
        "anySecret": sum(1 for r in runs if r["secretsOpened"] > 0),
        "allSecrets": sum(
            1
            for r in runs
            if r["secretsTotal"] and r["secretsOpened"] >= r["secretsTotal"]
        ),
        "secretsOpened": [r["secretsOpened"] for r in runs],
        "cases": len(cases),
        "casesPassed": sum(1 for c in cases if c["passed"]),
        "notReal": reasons,
        "versions": {rp["code"]: rp["version"] for rp in side.get("roleplays") or []},
        "costUsd": side.get("costUsd"),
    }


def compare(a: Dict[str, Any], b: Dict[str, Any]) -> List[stats.Comparison]:
    found = [
        stats.compare_shares(
            "Lines judged real",
            a["realLines"],
            a["lines"],
            b["realLines"],
            b["lines"],
            "lines",
        ),
        stats.compare_shares(
            "Runs where a secret opened",
            a["anySecret"],
            a["runs"],
            b["anySecret"],
            b["runs"],
        ),
        stats.compare_shares(
            "Runs where every secret opened",
            a["allSecrets"],
            a["runs"],
            b["allSecrets"],
            b["runs"],
        ),
        stats.compare_means(
            "Secrets opened per run", a["secretsOpened"], b["secretsOpened"]
        ),
    ]
    if a["cases"] and b["cases"]:
        found.append(
            stats.compare_shares(
                "Cases passed",
                a["casesPassed"],
                a["cases"],
                b["casesPassed"],
                b["cases"],
                "cases",
            )
        )
    return found


def verdict(comparisons: Sequence[stats.Comparison]) -> str:
    lines = []
    for c in comparisons:
        lines.append(c.sentence(percent=not c.name.endswith("per run")))
    real = [c for c in comparisons if c.real]
    head = (
        f"{len(real)} of {len(comparisons)} differences are real at this run count."
        if real
        else "No difference is real at this run count."
    )
    return head + " " + " ".join(lines)


def results_json(
    a: Dict[str, Any], b: Dict[str, Any], comparisons: Sequence[stats.Comparison]
) -> Dict[str, Any]:
    def side(t: Dict[str, Any]) -> Dict[str, Any]:
        return {k: v for k, v in t.items() if k != "secretsOpened"} | {
            "secretsOpenedMean": (
                (sum(t["secretsOpened"]) / len(t["secretsOpened"]))
                if t["secretsOpened"]
                else None
            )
        }

    return {
        "a": side(a),
        "b": side(b),
        "comparisons": [
            {
                "name": c.name,
                "a": c.a,
                "b": c.b,
                "p": None if c.p is None else round(c.p, 4),
                "real": c.real,
                "runsNeeded": c.runs_needed,
            }
            for c in comparisons
        ],
    }


# -- checkouts -------------------------------------------------------------------


def checkout(ref: str, into: Path) -> Path:
    """The service folder of ``ref`` in a new git worktree (or this one)."""
    if ref == WORKTREE:
        return SERVICE
    subprocess.run(
        ["git", "-C", str(REPO), "worktree", "add", "--detach", str(into), ref],
        check=True,
        capture_output=True,
    )
    service = into / SERVICE.name
    env = SERVICE / ".env"
    if env.exists():
        shutil.copy(env, service / ".env")
    return service


#: The measuring tools, copied from this checkout into each side's, so both
#: sides are played and judged by the same code (a ref from before these
#: tools existed has none of them). Only the roleplay and its ingredients
#: differ between the sides.
TOOLS = (
    "app/core/roleplay_lab/wisdom",
    "app/core/roleplay_lab/devtools",
    "app/ingredients/realism.py",
    "app/ingredients/prompts/realism_judge.md",
    "app/core/llm_usage/tasks.py",
)


def install_tools(service: Path) -> None:
    if service == SERVICE:
        return
    for rel in TOOLS:
        source, target = SERVICE / rel, service / rel
        if source.is_dir():
            shutil.copytree(source, target, dirs_exist_ok=True)
        else:
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy(source, target)


def remove_checkout(path: Path) -> None:
    subprocess.run(
        ["git", "-C", str(REPO), "worktree", "remove", "--force", str(path)],
        capture_output=True,
    )


def run_side(service: Path, args: argparse.Namespace, out: Path) -> Dict[str, Any]:
    command = [
        sys.executable,
        "-m",
        "app.core.roleplay_lab.wisdom.variants",
        "side",
        args.subject,
        "--runs",
        str(args.runs),
        "--turns",
        str(args.turns),
        "--out",
        str(out),
    ]
    for player in args.player or DEFAULT_PLAYERS:
        command += ["--player", player]
    if args.roleplays:
        command += ["--roleplays", ",".join(args.roleplays)]
    if args.cases:
        command.append("--cases")
    env = {**os.environ, "PYTHONPATH": str(service)}
    subprocess.run(command, cwd=service, env=env, check=True)
    return json.loads(out.read_text(encoding="utf-8"))


def _compare(args: argparse.Namespace) -> int:
    if args.a == args.b:
        print("The two sides are the same ref.", file=sys.stderr)
        return 2
    with tempfile.TemporaryDirectory(prefix="lab-variant-") as tmp:
        tmp_path = Path(tmp)
        data = {}
        for name, ref in (("a", args.a), ("b", args.b)):
            service = checkout(ref, tmp_path / name)
            install_tools(service)
            try:
                print(f"Side {name.upper()} ({ref}): playing…", flush=True)
                data[name] = run_side(service, args, tmp_path / f"{name}.json")
            finally:
                if ref != WORKTREE:
                    remove_checkout(tmp_path / name)
    a, b = totals(data["a"]), totals(data["b"])
    comparisons = compare(a, b)
    text = verdict(comparisons)
    cost = round((a["costUsd"] or 0) + (b["costUsd"] or 0), 2)
    print(f"\nA = {args.a} {a['versions']} · B = {args.b} {b['versions']}")
    print(text)
    print(f"Cost: ${cost:.2f}")
    if args.record:
        try:
            saved = WisdomClient().call(
                "record_lab_experiment",
                {
                    "kind": "variant",
                    "subject": args.subject,
                    "revisionRef": args.revision,
                    "sides": {
                        "a": f"{args.a} {a['versions']}",
                        "b": f"{args.b} {b['versions']}",
                    },
                    "results": results_json(a, b, comparisons),
                    "verdict": text,
                    "runs": a["runs"] + b["runs"],
                    "costUsd": cost,
                    "supports": args.supports,
                },
            )
            print(
                f"Recorded {saved.get('ref')}"
                + (f" for {saved.get('linkedTo')}" if saved.get("linkedTo") else "")
            )
        except WisdomError as error:
            print(error, file=sys.stderr)
            return 2
    return 0


def main(argv: Optional[Sequence[str]] = None) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    side = bool(argv) and argv[0] == "side"
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument(
        "subject", help="a roleplay (LAB-002) or an ingredient (ING-005)"
    )
    parser.add_argument(
        "--runs", type=int, default=10, help="practice calls per player, per side"
    )
    parser.add_argument("--turns", type=int, default=12)
    parser.add_argument(
        "--player", action="append", help="a practice player (default listener, fixer)"
    )
    parser.add_argument(
        "--roleplays",
        type=lambda s: [x.strip().upper() for x in s.split(",") if x.strip()],
    )
    parser.add_argument(
        "--cases", action="store_true", help="also run each side's test cases"
    )
    if side:
        parser.add_argument("--out", required=True)
        args = parser.parse_args(argv[1:])
        args.subject = args.subject.upper()
        return asyncio.run(_side(args))
    parser.add_argument("--a", required=True, help="a git ref, or WORKTREE")
    parser.add_argument("--b", required=True, help="a git ref, or WORKTREE")
    parser.add_argument("--record", action="store_true", help="store it in the ledger")
    parser.add_argument(
        "--revision", help="the revision it is evidence for, e.g. LAB-002-REV4"
    )
    parser.add_argument(
        "--does-not-support",
        dest="supports",
        action="store_false",
        help="with --revision: record it as counter-evidence",
    )
    args = parser.parse_args(argv)
    args.subject = args.subject.upper()
    return _compare(args)


if __name__ == "__main__":  # pragma: no cover
    sys.exit(main())
