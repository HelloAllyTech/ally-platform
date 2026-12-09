#!/usr/bin/env python3
"""dead-code — find code nothing uses, and stop new dead code from piling up.

Why this exists: dead code is cheap to write and expensive to carry. Every unused function
is one more thing a new engineer (or an agent) reads, assumes matters, and works around.
Static tools can find candidates, but run raw they are noisy: on ally-ai, vulture at its
default setting flags ~530 items, mostly FastAPI routes and Pydantic fields that ARE in use.
So this script does three jobs:

  1. SCAN     run one scanner per repo, tuned to that repo's frameworks, and normalise
              the output into findings. Only code that can be deleted is reported
              (functions, classes, methods, imports, files, exports) -- never variables.
  2. RATCHET  compare against `scripts/dead-code-baseline.json`. Findings in the baseline
              are known debt; a finding NOT in it is new dead code and fails `--check`.
              The baseline only ever shrinks: clean something up, re-baseline, commit.
  3. REPORT   print a markdown report (what's new, what's old, per-repo counts).
  4. PUBLISH  group the findings by module and send them to ally-be, which stores them as
              PM Agent evidence. The PM Agent's code_health lane turns a module into a card;
              an admin accepting the card files the roadmap ticket. Nothing is filed here.

    python3 scripts/dead_code.py                     # report, never fails
    python3 scripts/dead_code.py --check             # exit 1 on new findings (PR gate)
    python3 scripts/dead_code.py --check --base origin/master
                                                     # ...only those this branch ADDS: dead code
                                                     # already on the base is reported, not blocking
    python3 scripts/dead_code.py --update-baseline   # accept the current state
    python3 scripts/dead_code.py --repo ally-ai      # one repo only
    python3 scripts/dead_code.py --publish           # weekly: send modules to the PM Agent
                                                     # (needs ALLY_BE_API_URL + ALLY_BE_API_KEY)

A finding is a candidate, not a verdict: dynamic dispatch (getattr, decorators, DI by
string, reflection) hides real use from static tools. Prefer making the use visible (an
explicit table instead of a getattr lookup; an entry point listed in `usage_paths`, which
is how knip's `entry` works for the TypeScript repos). When a finding is still wrong,
don't delete it -- add it to `ignore` in `scripts/dead-code.config.json` with a `why`.
Finding ids carry no line numbers, so moving code around does not churn the baseline.

Scanners: `vulture` (Python) and `knip` (TypeScript) run today. Flutter and Go are not
wired up yet; see the wiki page for what each needs.
"""

from __future__ import annotations

import argparse
import fnmatch
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.request
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONFIG_PATH = ROOT / "scripts" / "dead-code.config.json"
BASELINE_PATH = ROOT / "scripts" / "dead-code-baseline.json"

# vulture lines look like:  app/x.py:12: unused function 'foo' (60% confidence)
VULTURE_RE = re.compile(
    r"^(?P<path>.+?):(?P<line>\d+): unused (?P<kind>\w+) '(?P<name>[^']+)' "
    r"\((?P<conf>\d+)% confidence\)$"
)
# Variables and attributes are noise (Pydantic fields, ORM columns, kwargs), and `unused
# variable` is rarely worth a PR. Everything else is something you can delete.
PY_KINDS = {"function", "class", "method", "import"}


def load_json(path: Path, default):
    return json.loads(path.read_text()) if path.exists() else default


def finding(
    repo: str, kind: str, path: str, name: str, line: int | None = None, scanner: str = ""
) -> dict:
    # No line number in the id: it changes every time someone edits above the symbol.
    # `scanner` is evidence only (it says how the finding was reached); not part of the id.
    return {
        "id": f"{repo}|{kind}|{path}|{name}",
        "repo": repo,
        "kind": kind,
        "path": path,
        "name": name,
        "line": line,
        "scanner": scanner,
    }


def under(path: str, roots: list[str]) -> bool:
    """Is `path` (as vulture prints it, relative to the repo) inside one of `roots`?"""
    return any(path == r or path.startswith(r.rstrip("/") + "/") for r in roots)


def scan_vulture(repo: str, cfg: dict) -> list[dict]:
    """Report unused code under `paths`, counting uses from `paths` and `usage_paths`.

    `usage_paths` are entry points that are not themselves audited, such as the repo's
    `scripts/` (eval harnesses, migrations run by hand). vulture matches names across
    every file it is given, so a function only an entry point calls is in use; findings
    inside the entry points are dropped. Tests are deliberately not a usage path: code
    that only a test calls is still dead.
    """
    if not shutil.which("vulture"):
        sys.exit("vulture is not installed (pip install 'vulture>=2.14')")
    paths = cfg.get("paths", ["app"])
    usage = [p for p in cfg.get("usage_paths", []) if (ROOT / repo / p).exists()]
    cmd = [
        "vulture",
        *paths,
        *usage,
        "--min-confidence",
        str(cfg.get("min_confidence", 60)),
        "--ignore-decorators",
        ",".join(cfg.get("ignore_decorators", [])),
    ]
    if cfg.get("ignore_names"):
        cmd += ["--ignore-names", ",".join(cfg["ignore_names"])]
    out = subprocess.run(cmd, cwd=ROOT / repo, capture_output=True, text=True)
    # vulture exits 3 when it finds something; anything else non-zero is a real failure.
    if out.returncode not in (0, 3):
        sys.exit(f"vulture failed in {repo}:\n{out.stderr}")
    found = []
    for raw in out.stdout.splitlines():
        m = VULTURE_RE.match(raw.strip())
        if m and m["kind"] in PY_KINDS and under(m["path"], paths):
            found.append(
                finding(
                    repo, m["kind"], f"{repo}/{m['path']}", m["name"], int(m["line"]), "vulture"
                )
            )
    return found


def scan_knip(repo: str, cfg: dict) -> list[dict]:
    # knip is a pinned devDependency of the repo (never `npx -y`), so the scan runs the
    # exact version the lockfile names. It needs `npm ci` to have run in the repo first.
    cwd = ROOT / repo
    if not (cwd / "node_modules" / ".bin" / "knip").exists():
        sys.exit(f"knip is not installed in {repo}: run `npm ci` there first")
    cmd = ["npx", "--no-install", "knip", "--no-progress", "--reporter", "json"]
    cmd += cfg.get("extra_args", [])
    out = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True)
    # knip exits 1 when it finds issues; real failures print nothing parseable.
    try:
        data = json.loads(out.stdout)
    except json.JSONDecodeError:
        sys.exit(f"knip failed in {repo}:\n{out.stderr or out.stdout}")
    return parse_knip(data, repo)


# What a human could delete. knip also reports enum members, duplicate exports, unlisted and
# unused dependencies, binaries and unresolved imports; those are noisy here (every repo has
# its own dependency hygiene story) and not a "delete this" PR, so they are not reported.
KNIP_BUCKETS = (("exports", "export"), ("types", "type"), ("classMembers", "method"))


def parse_knip(data: dict, repo: str) -> list[dict]:
    """Turn `knip --reporter json` output into findings.

    The real shape (knip 6) is {"issues": [{"file": ..., "files": [{"name": ...}],
    "exports": [{"name", "line", ...}], "types": [...], ...}]}: there is NO top-level
    "files" key. A file knip says is unused arrives as an issue whose own `files` list
    names itself.
    """
    found = []
    for issue in data.get("issues", []):
        path = f"{repo}/{issue['file']}"
        for item in issue.get("files", []):
            found.append(
                finding(repo, "file", f"{repo}/{item['name']}", "(whole file)", None, "knip")
            )
        for bucket, kind in KNIP_BUCKETS:
            for item in issue.get(bucket, []):
                found.append(finding(repo, kind, path, item["name"], item.get("line"), "knip"))
    return found


SCANNERS = {"vulture": scan_vulture, "knip": scan_knip}


def is_ignored(f: dict, rules: list[dict]) -> bool:
    for r in rules:
        if fnmatch.fnmatch(f["path"], r.get("path", "*")) and fnmatch.fnmatch(
            f["name"], r.get("name", "*")
        ):
            return True
    return False


def scan(config: dict, only: str | None) -> list[dict]:
    found: list[dict] = []
    for repo, cfg in config["repos"].items():
        if only and repo != only:
            continue
        # `enabled: false` = wired but not switched on (the scanner is untuned here).
        # Naming the repo with --repo still runs it, so it can be tuned.
        if cfg.get("enabled", True) is False and not only:
            continue
        found += SCANNERS[cfg["scanner"]](repo, cfg)
    rules = config.get("ignore", [])
    for r in rules:
        if not r.get("why"):
            sys.exit(f"ignore rule {r} has no `why` -- say why the code is really in use")
    return sorted((f for f in found if not is_ignored(f, rules)), key=lambda f: f["id"])


def scan_base(config: dict, only: str | None, ref: str) -> list[dict]:
    """Scan `ref` (the PR's base) in a throwaway worktree, with the branch's own config.

    The gate must blame a PR only for dead code the PR adds. Without this, one commit that
    lands unused code on master turns every other PR red, whoever's it is. The worktree
    borrows the branch's `node_modules` (a symlink), so knip needs no second install; the
    scan uses the branch's config so an ignore added here covers both sides.
    """
    global ROOT
    tmp = Path(tempfile.mkdtemp(prefix="dead-code-base-"))
    wt = tmp / "base"
    try:
        subprocess.run(
            ["git", "worktree", "add", "--detach", "-q", str(wt), ref],
            cwd=ROOT, check=True, capture_output=True, text=True,
        )
        for nm in ROOT.glob("*/node_modules"):
            (wt / nm.parent.name / "node_modules").symlink_to(nm)
        for nm in [*ROOT.glob("*/apps/*/node_modules"), *ROOT.glob("*/libs/*/node_modules")]:
            dest = wt / nm.relative_to(ROOT)
            if dest.parent.exists() and not dest.exists():
                dest.symlink_to(nm)
        head, ROOT = ROOT, wt
        try:
            return scan(config, only)
        finally:
            ROOT = head
    finally:
        subprocess.run(["git", "worktree", "remove", "--force", str(wt)], cwd=ROOT, capture_output=True)
        shutil.rmtree(tmp, ignore_errors=True)


def split_inherited(new: list[dict], base_found: list[dict], baseline: set[str]):
    """Split new findings into (added by this branch, already new on the base)."""
    on_base = {f["id"] for f in base_found if f["id"] not in baseline}
    return [f for f in new if f["id"] not in on_base], [f for f in new if f["id"] in on_base]


def report(
    found: list[dict],
    baseline: set[str],
    only: str | None,
    base_found: list[dict] | None = None,
) -> tuple[str, list[dict]]:
    new = [f for f in found if f["id"] not in baseline]
    inherited: list[dict] = []
    if base_found is not None:
        new, inherited = split_inherited(new, base_found, baseline)
    current = {f["id"] for f in found}
    # With --repo only that repo was scanned, so only its baseline entries can be "fixed".
    scoped = {i for i in baseline if not only or i.startswith(only + "|")}
    fixed = scoped - current
    per_repo = Counter(f["repo"] for f in found)
    lines = ["# Dead code report", ""]
    lines += ["| repo | candidates | new since baseline |", "|---|---|---|"]
    new_by_repo = Counter(f["repo"] for f in new)
    for repo in sorted(per_repo):
        lines.append(f"| {repo} | {per_repo[repo]} | {new_by_repo.get(repo, 0)} |")
    lines += ["", f"Cleaned up since the baseline: **{len(fixed)}**", ""]
    if new:
        lines += [
            f"## New dead code ({len(new)})",
            "",
            "Delete it, or if it is really used (dynamic dispatch, reflection), add it to "
            "`ignore` in `scripts/dead-code.config.json` with a `why`.",
            "",
        ]
        for f in new:
            loc = f"{f['path']}:{f['line']}" if f["line"] else f["path"]
            lines.append(f"- `{loc}` — {f['kind']} `{f['name']}`")
    else:
        lines.append("No new dead code.")
    if inherited:
        lines += [
            "",
            f"## Already on the base branch, not caused by this change ({len(inherited)})",
            "",
            "These do not block this PR. Whoever added them should delete them or give them an `ignore` with a `why`.",
            "",
        ]
        for f in inherited:
            loc = f"{f['path']}:{f['line']}" if f["line"] else f["path"]
            lines.append(f"- `{loc}` — {f['kind']} `{f['name']}`")
    return "\n".join(lines) + "\n", new


# Mirrors DEAD_CODE_LIMITS in ally-be/src/pm-agent/constants/pm-agent.constants.ts.
GROUPS_MAX = 400
ITEMS_MAX = 40
ITEM_MAX = 200
GROUP_DEPTH = 4  # repo/app/core/<module>: deep enough to be one PR, shallow enough to be few


# How each scanner reached a finding. The PM Agent's agent re-checks findings before it
# proposes a cleanup, and the right check depends on this: a knip finding came from the
# import graph (so search for who IMPORTS the file or symbol, not for its name), a vulture
# finding came from matching names (so search for the name, and for dynamic use of it).
SCANNER_HOW = {"knip": "import graph", "vulture": "name match"}


def describe_item(f: dict, module_key: str) -> str:
    """One evidence line: what is unused, where (relative to its module), and how we know."""
    rel = f["path"][len(module_key) + 1 :] if f["path"].startswith(module_key + "/") else f["path"]
    how = SCANNER_HOW.get(f.get("scanner", ""), "")
    tag = f" [{f['scanner']}: {how}]" if how else ""
    if f["kind"] == "file":
        # knip's "unused file": no other file in the project imports it.
        return f"file {rel}: no file imports it{tag}"[:ITEM_MAX]
    return f"{f['kind']} {f['name']} in {rel}{tag}"[:ITEM_MAX]


def group_by_module(
    found: list[dict], depth: int = GROUP_DEPTH, depths: dict[str, int] | None = None
) -> list[dict]:
    """One group per module directory: the unit that becomes one roadmap ticket.

    `depths` overrides the depth per repo (`group_depth` in the config): a NestJS module is
    ally-be/src/<module> (3 segments), a web feature folder is ally-web/apps/<app>/src/
    <area>/<feature> (6), while the Python repos are fine at the default.

    `count` is the module's TOTAL; `items` lists at most ITEMS_MAX of them, whole files first
    (one unused file is the biggest, safest deletion). The consumer must not quote `count` as
    the number of items it can see.
    """
    groups: dict[str, dict] = {}
    for f in found:
        d = (depths or {}).get(f["repo"], depth)
        key = "/".join(f["path"].split("/")[:-1][:d]) or f["repo"]
        g = groups.setdefault(
            key,
            {"key": key, "repo": f["repo"], "count": 0, "kinds": Counter(), "_found": []},
        )
        g["count"] += 1
        g["kinds"][f["kind"]] += 1
        g["_found"].append(f)
    out = []
    for g in groups.values():
        g["kinds"] = dict(g["kinds"])
        ordered = sorted(g.pop("_found"), key=lambda f: (f["kind"] != "file", f["path"], f["name"]))
        g["items"] = [describe_item(f, g["key"]) for f in ordered[:ITEMS_MAX]]
        out.append(g)
    # Biggest first, so if the cap bites it drops the smallest modules, not the worst.
    return sorted(out, key=lambda g: (-g["count"], g["key"]))[:GROUPS_MAX]


def publish(found: list[dict], config: dict | None = None) -> None:
    url = os.environ.get("ALLY_BE_API_URL", "").rstrip("/")
    key = os.environ.get("ALLY_BE_API_KEY", "")
    if not url or not key:
        sys.exit("--publish needs ALLY_BE_API_URL and ALLY_BE_API_KEY in the environment")
    depths = {r: c["group_depth"] for r, c in (config or {})["repos"].items() if "group_depth" in c}
    groups = group_by_module(found, depths=depths)
    req = urllib.request.Request(
        f"{url}/api/v1/pm-agent/signals/dead-code",
        data=json.dumps({"groups": groups}).encode(),
        headers={"Content-Type": "application/json", "x-api-key": key},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=60) as resp:  # noqa: S310 (our own API)
        print(f"published {len(groups)} modules to the PM Agent: {resp.read().decode()}")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--check", action="store_true", help="exit 1 if there are new findings")
    ap.add_argument("--update-baseline", action="store_true")
    ap.add_argument("--repo", help="scan one repo only")
    ap.add_argument(
        "--base", help="git ref of the PR's base: with --check, only findings this branch adds fail"
    )
    ap.add_argument("--publish", action="store_true", help="send modules to the PM Agent")
    args = ap.parse_args()

    config = load_json(CONFIG_PATH, None) or sys.exit(f"missing {CONFIG_PATH}")
    if args.repo and args.repo not in config["repos"]:
        sys.exit(f"unknown repo {args.repo}; known: {', '.join(config['repos'])}")
    found = scan(config, args.repo)

    if args.update_baseline:
        ids = {f["id"] for f in found}
        if args.repo:  # keep the other repos' entries untouched
            ids |= {i for i in load_json(BASELINE_PATH, []) if not i.startswith(args.repo + "|")}
        BASELINE_PATH.write_text(json.dumps(sorted(ids), indent=1) + "\n")
        print(f"baseline written: {len(ids)} known findings")
        return 0

    if args.publish:
        publish(found, config)
        return 0

    baseline = set(load_json(BASELINE_PATH, []))
    base_found = scan_base(config, args.repo, args.base) if args.base else None
    text, new = report(found, baseline, args.repo, base_found)
    print(text)
    # Only repos marked `gate: true` can fail a PR; the rest report only until their
    # scanner has been tuned enough to trust.
    gated = {r for r, c in config["repos"].items() if c.get("gate")}
    return 1 if args.check and any(f["repo"] in gated for f in new) else 0


if __name__ == "__main__":
    sys.exit(main())
