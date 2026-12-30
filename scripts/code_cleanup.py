#!/usr/bin/env python3
"""code-cleanup — the parts of the code cleanup routine that must not be left to judgement.

The routine (`.claude/skills/code-cleanup/SKILL.md`) looks for code nobody needs, asks the owner,
and removes what they agree to. This script gives it two things:

    python3 scripts/code_cleanup.py uncalled          # ally-be routes no client in this repo names
    python3 scripts/code_cleanup.py uncalled --json
    python3 scripts/code_cleanup.py protected PATH…   # exit 1 if any path is in a protected area
    python3 scripts/code_cleanup.py protected --base origin/master   # …any path this branch changes

`uncalled` is a lead, never a verdict. It reads the web, mobile and AI apps' source for each
route's last fixed words, so a route it lists has no caller *here*. Old mobile releases, partners,
webhooks, scripts and people using the API directly do not show in the source; production usage
(`GET /v1/code-cleanup/evidence/endpoints`) is what speaks for those. It errs towards "called":
common last words match some other route's caller, so many unused routes are missed on purpose.

`protected` reads `scripts/code-cleanup.config.json`. No dependencies beyond Python and git.
"""

from __future__ import annotations

import argparse
import fnmatch
import json
import re
import subprocess
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONFIG_PATH = ROOT / "scripts" / "code-cleanup.config.json"

# Where a caller of ally-be can live. ally-be itself is left out: it does not call itself over
# HTTP, and its own route declarations would make every route look called.
CLIENTS = ("ally-web/apps", "ally-web/libs", "ally-mobile/lib", "ally-ai/app", "ally-ai/scripts",
           "ally-ai-learn/app", "ally-ai-learn/scripts", "bug-hunter", "scripts",
           "ally-be/scripts", ".github/workflows", ".claude")
CLIENT_SUFFIXES = {".ts", ".tsx", ".js", ".mjs", ".dart", ".py", ".yml", ".yaml", ".sh", ".md", ".html"}
TEST_FILE = re.compile(r"(^|/)(tests?|__tests__|e2e)/|\.(spec|test)\.[a-z]+$|_test\.[a-z]+$")

CONTROLLER = re.compile(r"@Controller\(\s*(?:\{[^}]*?path:\s*)?(\[[^\]]*\]|['\"`][^'\"`]*['\"`])?", re.S)
ROUTE = re.compile(r"@(Get|Post|Put|Patch|Delete|All|Sse)\(\s*(\[[^\]]*\]|['\"`][^'\"`]*['\"`])?\s*[,)]", re.S)
QUOTED = re.compile(r"['\"`]([^'\"`]*)['\"`]")
COMMENT = re.compile(r"/\*.*?\*/|^\s*//[^\n]*", re.S | re.M)


def tracked(*roots: str) -> list[str]:
    out = subprocess.run(["git", "ls-files", "-z", "--", *roots], cwd=ROOT, capture_output=True, text=True, check=True)
    return [p for p in out.stdout.split("\0") if p]


def strings(raw: str | None) -> list[str]:
    return QUOTED.findall(raw or "") or [""]


def parse_routes(source: str) -> list[tuple[str, str]]:
    """(METHOD, /path) for every route a controller file declares. One file may hold several."""
    source = COMMENT.sub("", source)
    heads = list(CONTROLLER.finditer(source))
    routes = []
    for i, head in enumerate(heads):
        body = source[head.end() : heads[i + 1].start() if i + 1 < len(heads) else len(source)]
        for m in ROUTE.finditer(body):
            for base in strings(head[1]):
                for sub in strings(m[2]):
                    path = "/" + "/".join(s for s in f"{base}/{sub}".split("/") if s)
                    routes.append(("GET" if m[1] == "Sse" else m[1].upper(), path))
    return routes


def tail(path: str) -> str:
    """The route's last fixed word: the only one sure to appear as written in a caller, because
    `/export` is often joined onto a `/v1/reports` constant."""
    # `review\\:batch` is a literal colon; a caller's `/review:batch` is read as `review`.
    parts = [s.split("\\", 1)[0] for s in path.strip("/").split("/")]
    fixed = [s for s in parts if s and not s.startswith((":", "*", "{"))]
    return fixed[-1] if fixed else ""


def client_words(files: dict[str, str]) -> set[str]:
    """Every path-like word in the clients: text next to a slash or holding a whole string."""
    words: set[str] = set()
    for text in files.values():
        words.update(re.findall(r"/([A-Za-z0-9_.-]+)", text))
        words.update(re.findall(r"['\"`]([A-Za-z0-9_.-]+)['\"`/]", text))
    return words


def uncalled(controllers: dict[str, str], clients: dict[str, str]) -> dict[str, list[str]]:
    words = client_words(clients)
    found: dict[str, list[str]] = defaultdict(list)
    for file, source in controllers.items():
        for method, path in parse_routes(source):
            if tail(path) not in words:
                found[file].append(f"{method} {path}")
    return dict(found)


def read_repo() -> tuple[dict[str, str], dict[str, str]]:
    def read(p: str) -> str:
        return (ROOT / p).read_text(encoding="utf-8", errors="ignore")

    controllers = {p: read(p) for p in tracked("ally-be/src") if p.endswith(".controller.ts")}
    clients = {
        p: read(p)
        for p in tracked(*CLIENTS)
        if Path(p).suffix in CLIENT_SUFFIXES and not TEST_FILE.search(p) and (ROOT / p).is_file()
    }
    return controllers, clients


def protected(paths: list[str], rules: list[dict]) -> list[tuple[str, str]]:
    """(path, why) for each path inside a protected area."""
    hits = []
    for path in paths:
        for rule in rules:
            if any(fnmatch.fnmatch(path, pattern) for pattern in rule["paths"]):
                hits.append((path, rule["why"]))
                break
    return hits


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="command", required=True)
    un = sub.add_parser("uncalled")
    un.add_argument("--json", action="store_true")
    pr = sub.add_parser("protected")
    pr.add_argument("paths", nargs="*")
    pr.add_argument("--base", help="check every file this branch changes against this ref")
    args = ap.parse_args()

    if args.command == "uncalled":
        found = uncalled(*read_repo())
        ordered = sorted(found.items(), key=lambda kv: (-len(kv[1]), kv[0]))
        if args.json:
            print(json.dumps(dict(ordered), indent=1))
            return 0
        print(f"{sum(map(len, found.values()))} routes in {len(found)} controllers have no caller in this repo.")
        for file, routes in ordered:
            print(f"\n{file}")
            for route in routes:
                print(f"  {route}")
        return 0

    paths = list(args.paths)
    if args.base:
        out = subprocess.run(["git", "diff", "--name-only", "--no-renames", f"{args.base}...HEAD"],
                             cwd=ROOT, capture_output=True, text=True, check=True)
        paths += out.stdout.splitlines()
    if not paths:
        ap.error("give paths, or --base with a branch that changes something")
    hits = protected(paths, json.loads(CONFIG_PATH.read_text())["protected"])
    for path, why in hits:
        print(f"protected: {path} — {why}")
    return 1 if hits else 0


if __name__ == "__main__":
    sys.exit(main())
