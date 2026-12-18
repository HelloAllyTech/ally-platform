"""Build a Lab roleplay with a coding agent, and check what it built.

A coding agent can write a whole roleplay from a brief, but its own closing
report is not evidence: in the first trial (LAB-011) it reformatted files after
stamping the story, so the stamp and the case results went stale, and its
report still counted one failure fewer than there were. So the build ends with
``verify``, which trusts only the files and the commands it runs itself.

* ``python -m app.core.roleplay_lab.devtools.builder verify LAB-011
  --package rohit_after_the_accident [--base START.json] [--out DIR]``
  checks a built roleplay: the change, against the record of where the build
  started (``workspace.record``; ``--base``, or ``ROLEPLAY_LAB_BUILD_BASE``),
  stays inside its package, its own test file and one registry entry; its
  cases, coverage and results hold on the current code; no character line in
  its results has a stage direction (``*sighs*``, ``[pause]``); the story stamp and
  the release scorecard; its portrait; then the Lab's unit tests and ``make
  lint``. No model calls. Exit 0 only when every check passes.
* ``python -m app.core.roleplay_lab.devtools.builder build BRIEF.md --code
  LAB-011 --package rohit_after_the_accident --out DIR`` runs OpenCode on the
  brief (``opencode run``, permissions locked: no git, no web, nothing outside
  the service's folder), records its time and cost, then runs ``verify`` and
  writes ``DIR/report.md`` and ``DIR/report.json``.

No git anywhere: what a build changed is read against the record of its start.
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import time
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Type

from app.core.roleplay_lab import workspace

#: This service's folder, and the name paths are given from (``ally-ai-learn``,
#: whatever the folder is called).
APP_DIR = Path(__file__).resolve().parents[4]
APP = workspace.APP_FOLDER
#: Where a build's record of its start is, for the agent's own ``verify``.
BASE_ENV = "ROLEPLAY_LAB_BUILD_BASE"

#: The Lab's unit tests, as the create-roleplay skill runs them.
TEST_SUITES = (
    "tests/unit/roleplay_lab",
    "tests/unit/roleplays",
    "tests/unit/ingredients",
)
REGISTRY = f"{APP}/app/core/roleplay_lab/registry.py"
#: A registry entry is one line, or three when black wraps it.
REGISTRY_MAX_ADDED = 3

#: The model the builder uses unless told otherwise (an OpenCode model id).
DEFAULT_MODEL = "openai/gpt-5.5"

#: What OpenCode may do while it builds: edit and run commands in its copy of
#: the service, but never run git, reach the web or touch anything outside it.
OPENCODE_CONFIG: Dict[str, Any] = {
    "$schema": "https://opencode.ai/config.json",
    "share": "disabled",
    "autoupdate": False,
    "permission": {
        "edit": "allow",
        "bash": {
            "*": "allow",
            "git": "deny",
            "git *": "deny",
            "rm -rf*": "deny",
            # It runs on a production server: no other machines, no other
            # programs' secrets, no admin rights. These are speed bumps, not a
            # wall (a script can still try); the wall is that its environment
            # and its copy hold no secrets.
            "sudo*": "deny",
            "su *": "deny",
            "docker*": "deny",
            "kubectl*": "deny",
            "systemctl*": "deny",
            "curl*": "deny",
            "wget*": "deny",
            "ssh*": "deny",
            "scp*": "deny",
            "nc *": "deny",
            "printenv*": "deny",
            "*/proc/*": "deny",
            "*.env*": "deny",
            "*credentials*": "deny",
        },
        "webfetch": "deny",
        "websearch": "deny",
        "external_directory": "deny",
        # Nobody sits at OpenCode's own screen: a pop-up question, or its
        # "you are repeating yourself, carry on?" prompt, would wait forever.
        # The builder asks in its reply instead.
        "question": "deny",
        "doom_loop": "deny",
    },
}

#: The closing instruction every brief gets, whatever it says.
BRIEF_RULES = """

## Rules for this build

- Change only the roleplay's own package, its own test file and one registry entry.
- Never run git: there is no repository here, only your copy of the service.
- Run `make fix` and every other edit before stamping: the story stamp
  (`python -m app.core.roleplay_lab.story <code> --write`) and the scorecard come
  last,
  because any edit after them, formatting included, makes them stale.
- Finish by running `python -m app.core.roleplay_lab.devtools.builder verify <code>
  --package <package>` and report its output as it is.
"""


@dataclass
class Check:
    name: str
    ok: bool
    details: List[str] = field(default_factory=list)


@dataclass
class Report:
    code: str
    package: str
    checks: List[Check]
    build: Dict[str, Any] = field(default_factory=dict)

    @property
    def ok(self) -> bool:
        return all(c.ok for c in self.checks)


# -- scope -----------------------------------------------------------------------


def allowed(package: str) -> tuple:
    """The paths a roleplay build may change (repo-relative)."""
    return (
        f"{APP}/app/roleplays/{package}/",
        f"{APP}/tests/unit/roleplays/test_{package}.py",
        REGISTRY,
    )


def outside(changed: Sequence[str], package: str) -> List[str]:
    """The changed paths that are not the roleplay's own files."""
    keep = allowed(package)
    return sorted(
        path
        for path in changed
        if "__pycache__" not in path
        and not any(path == k or (k.endswith("/") and path.startswith(k)) for k in keep)
    )


def scope_problems(changed: Sequence[str], package: str) -> List[str]:
    """Changed paths outside the roleplay's own files."""
    return [
        f"changed outside the roleplay: {path}" for path in outside(changed, package)
    ]


def registry_problems(diff: str) -> List[str]:
    """The registry may only gain the roleplay's entry."""
    lines = [
        line
        for line in diff.splitlines()
        if line[:1] in "+-" and not line.startswith(("+++", "---"))
    ]
    added = [line for line in lines if line.startswith("+")]
    removed = [line for line in lines if line.startswith("-")]
    found = []
    if removed:
        found.append(f"the registry lost {len(removed)} line(s)")
    if len(added) > REGISTRY_MAX_ADDED:
        found.append(f"the registry gained {len(added)} lines (one entry is at most 3)")
    return found


def base_path(base: Optional[str] = None) -> Optional[Path]:
    """The record of where the build started: ``--base``, or the build's own."""
    given = base or os.environ.get(BASE_ENV)
    return Path(given) if given else None


# -- the roleplay's own files ------------------------------------------------------


def roleplay_checks(roleplay_cls: Type[Any]) -> List[Check]:
    """What the files say, on the current code. No model calls."""
    from app.core.roleplay_lab import case_rounds, scorecard, story
    from app.core.roleplay_lab.devtools.character import character_problems
    from app.core.roleplay_lab.devtools.ci import stale_reasons
    from app.core.roleplay_lab.stage_directions import results_problems
    from app.ingredients import cases as kit

    portrait = kit.package_dir(roleplay_cls) / "portrait.webp"
    return [
        Check("cases, coverage and results", *_none(kit.problems(roleplay_cls))),
        Check("results are for this code", *_none(stale_reasons(roleplay_cls))),
        Check("the contrast", *_none(contrast_problems(kit.load_cases(roleplay_cls)))),
        Check(
            "the contrast cases as locked",
            *_none(case_rounds.lock_problems(kit.load_cases(roleplay_cls))),
        ),
        Check(
            "no shortcuts in the character",
            *_none(character_problems(roleplay_cls)),
        ),
        Check(
            "no stage directions",
            *_none(results_problems(kit.load_results(roleplay_cls))),
        ),
        Check("story stamp", *_none(story.problems(roleplay_cls))),
        Check("release scorecard", *_none(scorecard.problems(roleplay_cls))),
        Check(
            "portrait",
            portrait.exists(),
            (
                []
                if portrait.exists()
                else ["no portrait.webp (scripts/make_portrait.py)"]
            ),
        ),
    ]


def contrast_problems(cases: Sequence[Any]) -> List[str]:
    """A roleplay shows its contrast: a good listener's whole call, and at
    least one poor counselor's."""
    from app.core.roleplay_lab.scorecard import GOOD_PLAYER, POOR_PLAYERS

    players = {getattr(c, "player", "") for c in cases}
    found = []
    if GOOD_PLAYER not in players:
        found.append(f"no good listener case (player {GOOD_PLAYER})")
    if not players & set(POOR_PLAYERS):
        found.append("no poor counselor case (player fixer, rusher or judge)")
    return found


def _none(found: Sequence[str]) -> tuple:
    return (not found, list(found))


# -- the commands ------------------------------------------------------------------


def _tail(text: str, lines: int = 12) -> List[str]:
    kept = [line for line in text.splitlines() if "[slack-alerts]" not in line]
    return kept[-lines:]


def command_checks() -> List[Check]:
    """The Lab's unit tests and the linters, as CI runs them."""
    tests = subprocess.run(
        [
            sys.executable,
            "-m",
            "pytest",
            *TEST_SUITES,
            "-q",
            "--no-cov",
            "-p",
            "no:cacheprovider",
        ],
        cwd=APP_DIR,
        capture_output=True,
        text=True,
    )
    failed = [line for line in tests.stdout.splitlines() if line.startswith("FAILED")]
    lint = subprocess.run(["make", "lint"], cwd=APP_DIR, capture_output=True, text=True)
    return [
        Check("unit tests", tests.returncode == 0, failed or _tail(tests.stdout, 1)),
        Check("lint", lint.returncode == 0, _tail(lint.stdout + lint.stderr, 8)),
    ]


# -- verify --------------------------------------------------------------------------


def start_checks(package: str, base: Optional[Path]) -> List[Check]:
    """Scope and registry, against the record of where the build started."""
    if base is None or not base.exists():
        missing = [
            "no record of where the build started: pass --base, or start the "
            "build from the Build tab"
        ]
        return [Check("scope", False, missing), Check("registry", False, missing)]
    start = workspace.load(base)
    changed = workspace.changed_paths(APP_DIR, start)
    return [
        Check("scope", *_none(scope_problems(changed, package))),
        Check(
            "registry",
            *_none(registry_problems(workspace.diff(APP_DIR, start, REGISTRY))),
        ),
    ]


def verify(
    code: str, package: str, *, base: Optional[str] = None, commands: bool = True
) -> Report:
    from app.core.roleplay_lab.practice import find_roleplay

    checks = start_checks(package, base_path(base))
    roleplay_cls = find_roleplay(code)
    if roleplay_cls is None:
        checks.append(Check("registered", False, [f"{code} is not in the registry"]))
    else:
        checks += roleplay_checks(roleplay_cls)
    if commands:
        checks += command_checks()
    return Report(code=code, package=package, checks=checks)


def render(report: Report) -> str:
    lines = [f"# Builder check: {report.code} ({report.package})", ""]
    if report.build:
        b = report.build
        lines += [
            f"Built by {b.get('model')} in {b.get('minutes')} min, "
            f"agent cost ${b.get('cost_usd')} (the Lab's own case and scorecard "
            "runs are billed separately). Exit code "
            f"{b.get('exit_code')}.",
            "",
        ]
    lines.append(f"**{'Ready for review' if report.ok else 'Not ready'}**")
    lines.append("")
    for c in report.checks:
        lines.append(f"- {'PASS' if c.ok else 'FAIL'} {c.name}")
        lines += [f"  - {d}" for d in c.details if d.strip()]
    return "\n".join(lines) + "\n"


def write_report(report: Report, out: Optional[str]) -> None:
    text = render(report)
    print(text)
    if out:
        folder = Path(out)
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "report.md").write_text(text)
        data = asdict(report) | {"ok": report.ok}
        (folder / "report.json").write_text(json.dumps(data, indent=2) + "\n")


# -- build ---------------------------------------------------------------------------


def agent_cost(jsonl: Path) -> float:
    """What OpenCode's own model calls cost, from its step events."""
    total = 0.0
    for line in jsonl.read_text().splitlines() if jsonl.exists() else []:
        try:
            event = json.loads(line)
        except ValueError:
            continue
        part = event.get("part") or {}
        if part.get("type") == "step-finish":
            total += float(part.get("cost") or 0)
    return round(total, 2)


def build(
    brief: str, code: str, package: str, *, model: str, out: str
) -> Dict[str, Any]:
    folder = Path(out)
    folder.mkdir(parents=True, exist_ok=True)
    # Where it starts, for verify to compare with afterwards.
    workspace.record(APP_DIR, folder / "start.json")
    rules = BRIEF_RULES.replace("<code>", code).replace("<package>", package)
    prompt = Path(brief).read_text() + rules
    env = os.environ | {
        "OPENCODE_CONFIG_CONTENT": json.dumps(OPENCODE_CONFIG),
        "OPENCODE_DISABLE_EXTERNAL_SKILLS": "1",
    }
    log = folder / "run.jsonl"
    started = time.monotonic()
    with log.open("w") as stdout, (folder / "run.err").open("w") as stderr:
        done = subprocess.run(
            [
                "opencode",
                "run",
                "--auto",
                "-m",
                model,
                "--title",
                code,
                "--format",
                "json",
                prompt,
            ],
            cwd=APP_DIR,
            env=env,
            stdout=stdout,
            stderr=stderr,
        )
    return {
        "model": model,
        "minutes": round((time.monotonic() - started) / 60, 1),
        "cost_usd": agent_cost(log),
        "exit_code": done.returncode,
    }


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m app.core.roleplay_lab.devtools.builder"
    )
    sub = parser.add_subparsers(dest="command", required=True)
    check = sub.add_parser("verify", help="check a built roleplay")
    check.add_argument("code", help="its code, LAB-0NN")
    make = sub.add_parser("build", help="build from a brief, then check it")
    make.add_argument("brief", help="the brief, a markdown file")
    make.add_argument("--code", required=True, help="its code, LAB-0NN")
    make.add_argument("--model", default=DEFAULT_MODEL)
    for p in (check, make):
        p.add_argument("--package", required=True, help="its package folder")
        p.add_argument(
            "--base",
            help="the record of where the build started (start.json); a build "
            f"from the Build tab finds its own in {BASE_ENV}",
        )
        p.add_argument("--out", required=p is make, help="write report.md/.json here")
        p.add_argument("--skip-commands", action="store_true", help="no pytest or lint")
    args = parser.parse_args(argv)
    built: Dict[str, Any] = {}
    base = args.base
    if args.command == "build":
        built = build(
            args.brief, args.code, args.package, model=args.model, out=args.out
        )
        base = base or str(Path(args.out) / "start.json")
    report = verify(args.code, args.package, base=base, commands=not args.skip_commands)
    report.build = built
    write_report(report, args.out)
    return 0 if report.ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
