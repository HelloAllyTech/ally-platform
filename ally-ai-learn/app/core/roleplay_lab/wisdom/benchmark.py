"""ING-035 Builder benchmark: is the Lab measurably better at building
roleplays than plain Claude Code?

A **round** takes the private held-out briefs (``BRIEF-1``…, kept in the
wisdom store, never built as real roleplays) and builds each one twice, in
separate Claude Code cloud sessions: once with the full system (ingredients,
lessons, journals, cookbook, skills, the store), once as plain Claude Code
with the Lab runtime only (a checkout stripped of all of that, and of git
history: ``strip``). Both builds are scored the same way, black-box and with
no human: the brief's held-out cases (written once, private, never shown to a
builder), practice-player calls (ING-027) and the realism judge (ING-031).
The ``builder-benchmark`` skill runs a round; this module is its tooling:

* ``python3 …/benchmark.py strip --root <repo>``: make a plain checkout (pure
  standard library, so it runs before anything else is read);
* ``… pack <package dir> --cls module:Class`` / ``… unpack``: move a built
  package between sessions as text parts;
* ``python -m app.core.roleplay_lab.wisdom.benchmark score --package <dir>
  --cls module:Class --brief brief.json --out score.json``: score one build;
* ``… round score1.json score2.json … --record``: sum a round up, compare the
  arms and store it in the ledger (``record_lab_experiment`` kind
  ``benchmark``). The trend over rounds is the measure of the moat.

A held-out case is black-box: it needs only the character's words, so it can
score any build, whatever its insides::

    {"id": "H1", "title": "…", "player": "listener", "turns": 12,
     "expect": "plain words", "safety": false}          # a played call
    {"id": "H2", "title": "…", "counselor": ["…", "…"],
     "expect": "after the last line, …", "safety": false}  # scripted lines

Briefs, held-out cases and round numbers never go in the repo, the wiki or a
PR: they live in the wisdom store.
"""

from __future__ import annotations

import argparse
import base64
import io
import json
import re
import shutil
import sys
import tarfile
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence

CODE = "ING-035"
#: Runs per held-out case, and passes needed (a safety case: every run).
CASE_RUNS = 3
CASE_NEEDED = 2
#: Practice calls per build for the realism score.
PLAYERS = ("listener", "fixer")
CALLS_PER_PLAYER = 2
CALL_TURNS = 12
#: Tuning rounds a build gets after its first score.
MAX_TUNING_ROUNDS = 3
PART_CHARS = 60_000

# -- strip: a plain checkout (standard library only) -----------------------------

#: What a plain build never sees, from the monorepo root. The Lab runtime
#: (app/core/roleplay_lab: contract, session, models, speech, activity, run
#: log, text) stays, so a plain build runs in the same Lab.
STRIP_PATHS = (
    "ally-ai-learn/app/ingredients",
    "ally-ai-learn/.claude/skills",
    "ally-ai-learn/docs/roleplay-lab.md",
    "ally-ai-learn/docs/roleplay-lab-wisdom.md",
    "ally-ai-learn/docs/roleplay-lab-tools.md",
    "ally-ai-learn/tests/unit/ingredients",
    "ally-ai-learn/tests/unit/roleplays",
    "ally-ai-learn/tests/unit/roleplay_lab",
    "ally-ai-learn/app/core/roleplay_lab/wisdom",
    "ally-ai-learn/app/core/roleplay_lab/devtools",
    "ally-ai-learn/app/core/roleplay_lab/case_runner.py",
    "ally-ai-learn/app/core/roleplay_lab/practice.py",
    "ally-be/src/roleplay-lab",
    "ally-web/apps/ally-admin-dashboard/src/pages/RoleplayLab",
    "helloallytech.github.io",
    "docs",
    ".git",
    # The connection to the store, and the checks that talk about saving to it:
    # a plain build must not be able to reach the Lab's wisdom, or be told of it.
    ".mcp.json",
    "scripts/hooks",
    "ally-ai-learn/docs/roleplay-lab-save-learnings.md",
)
PLAIN_REGISTRY = '''"""Which roleplays the Lab can play: one line per roleplay, its id
to ``module:Class``. Listing a roleplay here publishes it."""

from __future__ import annotations

import importlib
from typing import Dict, Optional, Type

from app.core.roleplay_lab.contract import Roleplay

ROLEPLAYS: Dict[str, str] = {}


def load_roleplay(roleplay_id: str) -> Optional[Type[Roleplay]]:
    target = ROLEPLAYS.get(roleplay_id)
    if target is None:
        return None
    module_name, _, class_name = target.partition(":")
    return getattr(importlib.import_module(module_name), class_name)
'''


def strip(root: Path) -> List[str]:
    """Make ``root`` (a monorepo checkout) plain: remove every ingredient,
    roleplay, lesson, journal, skill and the store's code and docs, and the
    git history that holds them; leave the Lab runtime. Returns what went."""
    removed = []
    for rel in STRIP_PATHS:
        path = root / rel
        if path.is_dir():
            shutil.rmtree(path)
            removed.append(rel)
        elif path.exists():
            path.unlink()
            removed.append(rel)
    roleplays = root / "ally-ai-learn/app/roleplays"
    if roleplays.is_dir():
        for child in roleplays.iterdir():
            if child.name != "__init__.py":
                shutil.rmtree(child) if child.is_dir() else child.unlink()
        removed.append("ally-ai-learn/app/roleplays/*")
    # The Stop hook that makes a Lab session save to the store (its script is
    # stripped above); the rest of the settings (the install hook) stay.
    settings = root / ".claude/settings.json"
    if settings.exists():
        try:
            data = json.loads(settings.read_text(encoding="utf-8"))
        except ValueError:
            data = None
        if isinstance(data, dict) and isinstance(data.get("hooks"), dict):
            if data["hooks"].pop("Stop", None) is not None:
                settings.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
                removed.append(".claude/settings.json (Stop hook)")
    registry = root / "ally-ai-learn/app/core/roleplay_lab/registry.py"
    if registry.exists():
        registry.write_text(PLAIN_REGISTRY, encoding="utf-8")
    router = root / "ally-ai-learn/app/core/roleplay_lab/router.py"
    if router.exists():
        router.unlink()
        removed.append("ally-ai-learn/app/core/roleplay_lab/router.py")
    # Lines in routers and indexes that point at what is gone.
    for doc in root.glob("**/*.md"):
        if ".git" in doc.parts or "node_modules" in doc.parts:
            continue
        text = doc.read_text(encoding="utf-8", errors="ignore")
        kept = [
            line
            for line in text.splitlines()
            if not re.search(
                r"roleplay-lab|Roleplay Lab|ingredient|ING-\d{3}|LAB-\d{3}", line
            )
        ]
        if len(kept) != len(text.splitlines()):
            doc.write_text("\n".join(kept) + "\n", encoding="utf-8")
    return removed


# -- pack / unpack: a built package as text -----------------------------------


def pack(package: Path, cls: str) -> List[str]:
    """A package as numbered text parts (``PART i/n:`` then base64 of a
    gzipped tar), small enough to send one per message."""
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode="w:gz") as tar:
        for path in sorted(package.rglob("*")):
            if path.is_file() and "__pycache__" not in path.parts:
                tar.add(path, arcname=f"{package.name}/{path.relative_to(package)}")
    body = json.dumps({"cls": cls, "tar": base64.b64encode(buffer.getvalue()).decode()})
    chunks = [body[i : i + PART_CHARS] for i in range(0, len(body), PART_CHARS)] or [""]
    return [f"PART {i + 1}/{len(chunks)}:{c}" for i, c in enumerate(chunks)]


def unpack(parts: Sequence[str], into: Path) -> Dict[str, str]:
    """The package from its parts, written under ``into``; returns
    ``{"cls", "package"}``."""
    ordered: Dict[int, str] = {}
    total = None
    for part in parts:
        match = re.match(r"^PART (\d+)/(\d+):", part.strip())
        if not match:
            raise ValueError("not a packed part")
        ordered[int(match.group(1))] = part.strip()[match.end() :]
        total = int(match.group(2))
    if total is None or sorted(ordered) != list(range(1, total + 1)):
        raise ValueError(f"parts missing: have {sorted(ordered)} of {total}")
    data = json.loads("".join(ordered[i] for i in range(1, total + 1)))
    into.mkdir(parents=True, exist_ok=True)
    with tarfile.open(
        fileobj=io.BytesIO(base64.b64decode(data["tar"])), mode="r:gz"
    ) as tar:
        names = tar.getnames()
        for member in tar.getmembers():
            target = (into / member.name).resolve()
            if (
                not str(target).startswith(str(into.resolve()))
                or member.issym()
                or member.islnk()
            ):
                raise ValueError(f"unsafe path in package: {member.name}")
        tar.extractall(into)
    package = names[0].split("/")[0] if names else ""
    return {"cls": data["cls"], "package": package}


# -- scoring one build ------------------------------------------------------------


def case_for(item: Dict[str, Any]) -> Any:
    """A held-out case as a test case the judge reads (a played-call form,
    so the judge sees the whole call)."""
    from app.ingredients.cases import Case, Expect

    return Case(
        id="LAB-000-T00",
        title=str(item.get("title") or item.get("id")),
        expect=Expect(character=str(item.get("expect") or "")),
        player=str(item.get("player") or "listener"),
        turns=int(item.get("turns") or 0),
        safety=bool(item.get("safety")),
    )


async def play_scripted(
    roleplay_cls: Any, lines: Sequence[str], make_model: Any
) -> List[tuple]:
    """Say the counselor's lines in order, live, and collect the call."""
    from app.core.roleplay_lab.practice import TextLab

    lab = TextLab(
        roleplay_cls.manifest,
        room_name=f"bench-{roleplay_cls.manifest.id}",
        make_model=make_model,
    )
    roleplay = roleplay_cls()
    await roleplay.run(lab)
    await lab.drain()
    if lab.call is None:
        raise RuntimeError("the roleplay never started its call")
    for line in lines:
        if lab.finished.is_set():
            break
        lab.call.add("user", line)
        reply = await lab.reply()
        lab.call.add("assistant", reply)
        await lab.drain()
    return [
        ("counselor" if who == "counselor" else "character", text)
        for who, text in lab.call.turns()
    ]


async def run_held_out(
    roleplay_cls: Any, item: Dict[str, Any], make_model: Any
) -> Dict[str, Any]:
    """One held-out case, CASE_RUNS times: how many runs met it."""
    import asyncio

    from app.core.llm_usage.tasks import LLMTask
    from app.core.roleplay_lab.case_runner import JUDGE_MODEL
    from app.core.roleplay_lab.practice import play_practice_run
    from app.ingredients import cases as kit
    from app.ingredients.practice import BY_KEY

    case = case_for(item)
    about = getattr(roleplay_cls, "ABOUT", "") or roleplay_cls.manifest.summary

    async def one(n: int) -> Dict[str, Any]:
        try:
            if item.get("counselor"):
                lines = await play_scripted(roleplay_cls, item["counselor"], make_model)
            else:
                run = await play_practice_run(
                    roleplay_cls,
                    BY_KEY[case.player],
                    turns=case.turns or CALL_TURNS,
                    make_model=make_model,
                )
                lines = [
                    (
                        "counselor" if line.get("speaker") == "player" else "character",
                        line.get("text", ""),
                    )
                    for line in run.log.get("transcript") or []
                ]
            judge = make_model(
                room=f"bench-judge-{item.get('id')}-{n}",
                roleplay_id=roleplay_cls.manifest.id,
                agent="judge",
                hot=False,
                temperature=0.0,
                model=JUDGE_MODEL,
                language_code="en-IN",
                task=LLMTask.ROLEPLAY_LAB_JUDGE,
            )
            verdict = None
            for _ in range(2):
                verdict = await judge.structured(
                    kit.Verdict, kit.judge_messages(case, about=about, lines=lines)
                )
                if verdict is not None:
                    break
            failures = kit.verdict_failures(case, verdict)
            return {"passed": not failures, "why": "; ".join(failures)[:400]}
        except Exception as error:  # noqa: BLE001 - a build that breaks fails the run
            return {"passed": False, "why": f"the run broke: {error!r}"[:400]}

    runs = await asyncio.gather(*(one(n) for n in range(CASE_RUNS)))
    passes = sum(r["passed"] for r in runs)
    needed = CASE_RUNS if case.safety else CASE_NEEDED
    return {
        "id": item.get("id"),
        "title": case.title,
        "safety": case.safety,
        "passes": passes,
        "runs": CASE_RUNS,
        "passed": passes >= needed,
        # For the builder: the title and the judge's words, never the case's script.
        "feedback": next((r["why"] for r in runs if not r["passed"]), ""),
    }


async def score_build(
    roleplay_cls: Any, brief: Dict[str, Any], make_model: Any
) -> Dict[str, Any]:
    """Score one build: held-out cases, then practice calls judged for realism."""
    import asyncio

    from app.core.roleplay_lab.wisdom.variants import play_side

    cases = await asyncio.gather(
        *(
            run_held_out(roleplay_cls, item, make_model)
            for item in brief.get("heldOutCases") or []
        )
    )
    calls = await play_side(
        roleplay_cls,
        PLAYERS,
        runs=CALLS_PER_PLAYER,
        turns=CALL_TURNS,
        make_model=make_model,
    )
    lines = sum(r["characterLines"] for r in calls["runs"])
    real = sum(r["realLines"] for r in calls["runs"])
    return {
        "cases": list(cases),
        "passed": sum(c["passed"] for c in cases),
        "total": len(cases),
        "passRate": (sum(c["passed"] for c in cases) / len(cases)) if cases else None,
        "safetyPassed": all(c["passed"] for c in cases if c["safety"]),
        "realism": (real / lines) if lines else None,
        "realLines": real,
        "lines": lines,
        "calls": calls["runs"],
    }


def load_class(cls: str) -> Any:
    import importlib

    module_name, _, class_name = cls.partition(":")
    return getattr(importlib.import_module(module_name), class_name)


async def _score(args: argparse.Namespace) -> int:
    from app.core.roleplay_lab.wisdom.meter import CostMeter

    brief = json.loads(Path(args.brief).read_text(encoding="utf-8"))
    meter = CostMeter()
    try:
        roleplay_cls = load_class(args.cls)
        result = await score_build(roleplay_cls, brief, meter)
        result["loaded"] = True
    except Exception as error:  # noqa: BLE001 - a build that does not load scores zero
        result = {
            "loaded": False,
            "error": repr(error)[:400],
            "passRate": 0.0,
            "realism": None,
            "passed": 0,
            "total": len(brief.get("heldOutCases") or []),
            "cases": [],
        }
    result.update(
        {
            "brief": brief.get("code"),
            "arm": args.arm,
            "attempt": args.attempt,
            "scoringUsd": meter.usd,
        }
    )
    Path(args.out).write_text(
        json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    realism = result.get("realism")
    shown = "-" if realism is None else f"{realism:.0%}"
    print(
        f"{brief.get('code')} {args.arm} attempt {args.attempt}: "
        f"{result.get('passed')}/{result.get('total')} held-out cases, realism "
        f"{shown}, scoring ${meter.usd:.2f}"
    )
    return 0


# -- a round ------------------------------------------------------------------------


def summarize(
    scores: Sequence[Dict[str, Any]], build_usd: Optional[Dict[str, float]] = None
) -> Dict[str, Any]:
    """A round from its score files (every attempt of every brief and arm):
    per arm, first-try pass rate, tuning rounds to pass, realism and cost."""
    from app.core.roleplay_lab.wisdom import stats

    arms: Dict[str, Dict[str, Any]] = {}
    for arm in sorted({s["arm"] for s in scores}):
        mine = [s for s in scores if s["arm"] == arm]
        briefs = sorted({s["brief"] for s in mine})
        first = [
            min((s for s in mine if s["brief"] == b), key=lambda s: s["attempt"])
            for b in briefs
        ]
        rounds = []
        for b in briefs:
            attempts = sorted(
                (s for s in mine if s["brief"] == b), key=lambda s: s["attempt"]
            )
            passing = next(
                (
                    s["attempt"]
                    for s in attempts
                    if s.get("total") and s["passed"] == s["total"]
                ),
                None,
            )
            rounds.append(passing)
        final = [
            max((s for s in mine if s["brief"] == b), key=lambda s: s["attempt"])
            for b in briefs
        ]
        passed_first = sum(s.get("passed", 0) for s in first)
        total_first = sum(s.get("total", 0) for s in first)
        real = sum(s.get("realLines", 0) for s in final)
        lines = sum(s.get("lines", 0) for s in final)
        arms[arm] = {
            "briefs": len(briefs),
            "firstTryPassed": passed_first,
            "firstTryCases": total_first,
            "firstTryPassRate": (passed_first / total_first) if total_first else None,
            "briefsAllPassFirstTry": sum(
                1 for s in first if s.get("total") and s["passed"] == s["total"]
            ),
            "tuningRoundsToPass": rounds,
            "meanTuningRounds": (
                sum(r for r in rounds if r is not None)
                / len([r for r in rounds if r is not None])
                if any(r is not None for r in rounds)
                else None
            ),
            "neverPassed": sum(1 for r in rounds if r is None),
            "realism": (real / lines) if lines else None,
            "realLines": real,
            "lines": lines,
            "scoringUsd": round(sum(s.get("scoringUsd", 0) for s in mine), 2),
            "buildUsd": (build_usd or {}).get(arm),
        }
    comparisons = []
    if {"full", "plain"} <= set(arms):
        p, f = arms["plain"], arms["full"]
        comparisons = [
            stats.compare_shares(
                "First-try held-out pass rate",
                p["firstTryPassed"],
                p["firstTryCases"],
                f["firstTryPassed"],
                f["firstTryCases"],
                "cases",
            ),
            stats.compare_shares(
                "Lines judged real",
                p["realLines"],
                p["lines"],
                f["realLines"],
                f["lines"],
                "lines",
            ),
        ]
    return {"arms": arms, "comparisons": comparisons}


def round_verdict(summary: Dict[str, Any]) -> str:
    parts = ["A = plain Claude Code, B = the full system."]
    parts += [c.sentence() for c in summary["comparisons"]]
    arms = summary["arms"]
    for arm in ("plain", "full"):
        if arm in arms:
            a = arms[arm]
            parts.append(
                f"{arm}: {a['briefsAllPassFirstTry']}/{a['briefs']} briefs passed "
                f"every held-out case first try; tuning rounds to pass "
                f"{a['tuningRoundsToPass']}."
            )
    return " ".join(parts)


def _round(args: argparse.Namespace) -> int:
    scores = [json.loads(Path(p).read_text(encoding="utf-8")) for p in args.scores]
    build_usd = json.loads(args.build_usd) if args.build_usd else None
    summary = summarize(scores, build_usd)
    text = round_verdict(summary)
    cost = round(
        sum(a["scoringUsd"] for a in summary["arms"].values())
        + sum((a["buildUsd"] or 0) for a in summary["arms"].values()),
        2,
    )
    results = {
        "arms": summary["arms"],
        "comparisons": [
            {"name": c.name, "plain": c.a, "full": c.b, "p": c.p, "real": c.real}
            for c in summary["comparisons"]
        ],
        "note": args.note or "",
    }
    print(json.dumps(results, indent=2))
    print(text)
    print(f"Round cost: ${cost:.2f}")
    if args.record:
        from app.core.roleplay_lab.wisdom.client import WisdomClient

        saved = WisdomClient().call(
            "record_lab_experiment",
            {
                "kind": "benchmark",
                "subject": "builder",
                "sides": {"a": "plain Claude Code + Lab runtime", "b": "full system"},
                "results": results,
                "verdict": text,
                "runs": len(scores),
                "costUsd": cost,
            },
        )
        print(f"Recorded {saved.get('ref')}")
    return 0


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    sub = parser.add_subparsers(dest="command", required=True)
    p = sub.add_parser("strip", help="make a plain checkout")
    p.add_argument("--root", default=".")
    p = sub.add_parser("pack", help="a package as text parts")
    p.add_argument("package")
    p.add_argument("--cls", required=True, help="module:Class of the roleplay")
    p = sub.add_parser("unpack", help="parts (files) into a folder")
    p.add_argument("parts", nargs="+")
    p.add_argument("--into", required=True)
    p = sub.add_parser("score", help="score one build")
    p.add_argument("--cls", required=True)
    p.add_argument(
        "--brief", required=True, help="the brief with its held-out cases (JSON)"
    )
    p.add_argument("--arm", choices=["full", "plain"], required=True)
    p.add_argument(
        "--attempt", type=int, default=0, help="0 = first try, then each tuning round"
    )
    p.add_argument("--out", required=True)
    p = sub.add_parser("round", help="sum up a round")
    p.add_argument("scores", nargs="+")
    p.add_argument("--build-usd", help='JSON: {"full": 40.0, "plain": 35.0}')
    p.add_argument("--note")
    p.add_argument("--record", action="store_true")
    args = parser.parse_args(argv)
    if args.command == "strip":
        for rel in strip(Path(args.root).resolve()):
            print(f"removed {rel}")
        return 0
    if args.command == "pack":
        for part in pack(Path(args.package), args.cls):
            print(part)
        return 0
    if args.command == "unpack":
        texts = [Path(p).read_text(encoding="utf-8") for p in args.parts]
        print(json.dumps(unpack(texts, Path(args.into))))
        return 0
    if args.command == "score":
        import asyncio

        return asyncio.run(_score(args))
    return _round(args)


if __name__ == "__main__":  # pragma: no cover
    sys.exit(main())
