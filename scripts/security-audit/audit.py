#!/usr/bin/env python3
"""The parts of the weekly security check that are code, not a model.

    audit.py scan <service> <deps.json>       dependency scan of one service folder
    audit.py payload <service> <deps.json> <findings.json> <run url>   the POST body
    audit.py check-findings <findings.json>   exit 1 unless the AI review left a valid list

This repository is public, and so are its Actions logs: nothing here prints a package,
an advisory or a finding, only counts. The details go to ally-be alone.
"""

from __future__ import annotations

import json
import re
import subprocess
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

SERIOUS = ("critical", "high")
FILED = ("critical", "high", "medium")
RANK = {"critical": 0, "high": 1, "medium": 2, "low": 3, "unrated": 4}
#: What ally-be's DTO accepts; one long finding must not get the whole post refused.
LIMITS = {"title": 200, "file": 300, "what": 1500, "impact": 1500, "fix": 1500}
MAX_FINDINGS = 100
MAX_PACKAGES = 500
OSV = "https://api.osv.dev/v1/vulns/"

SECRET_SHAPES = re.compile(
    r"(?:sk|pk|rk)-[A-Za-z0-9_-]{16,}"
    r"|AKIA[0-9A-Z]{16}"
    r"|AIza[0-9A-Za-z_-]{30,}"
    r"|gh[pousr]_[A-Za-z0-9]{30,}"
    r"|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}"
)


class ScanFailed(Exception):
    """The scanner did not answer: never the same as "nothing found"."""


def redact(text: str) -> str:
    return SECRET_SHAPES.sub("[REDACTED]", text)


# ── npm ─────────────────────────────────────────────────────────────────────


def npm_advisory(vulns: Dict[str, Any], name: str, severity: str) -> Optional[str]:
    """The advisory behind a package's rating. A package is often weak only through one it
    depends on: then `via` names that package, and the advisory is found there."""
    queue, seen = [name], {name}
    fallback = None
    while queue:
        for via in (vulns.get(queue.pop(0)) or {}).get("via") or []:
            if isinstance(via, str):
                if via not in seen:
                    seen.add(via)
                    queue.append(via)
                continue
            found = re.search(r"GHSA(-[0-9a-z]{4}){3}", str(via.get("url") or ""))
            if found and via.get("severity") == severity:
                return found[0]
            fallback = fallback or (found and found[0])
    return fallback


def npm_packages(
    audit: Dict[str, Any], installed: Optional[Dict[str, Any]] = None
) -> List[Dict[str, str]]:
    """`npm audit --json` → its critical and high packages. `installed`: the lockfile's
    `packages`, which holds the versions the audit leaves out."""
    if not isinstance(audit.get("metadata", {}).get("vulnerabilities"), dict):
        # A registry error is JSON too ({"error": …}) and used to read as zero found.
        raise ScanFailed("npm audit returned no result")
    vulns = audit.get("vulnerabilities") or {}
    out = []
    for name, v in vulns.items():
        if v.get("severity") not in SERIOUS:
            continue
        fix = v.get("fixAvailable")
        if isinstance(fix, dict):
            fix = "breaking" if fix.get("isSemVerMajor") else "available"
        else:
            fix = "available" if fix else "none"
        row = {"name": name, "severity": v["severity"], "fix": fix}
        versions = {
            (installed or {}).get(node, {}).get("version") for node in v.get("nodes") or []
        } - {None}
        if versions:
            row["version"] = ", ".join(sorted(versions))[:100]
        if advisory := npm_advisory(vulns, name, v["severity"]):
            row["advisory"] = advisory
        out.append(row)
    return out


# ── Python ──────────────────────────────────────────────────────────────────


def osv_severity(advisory_id: str) -> Optional[str]:
    """GitHub's rating of one advisory: pip-audit reports none."""
    for _ in range(3):
        try:
            with urllib.request.urlopen(OSV + advisory_id, timeout=20) as r:
                raw = (json.load(r).get("database_specific") or {}).get("severity")
        except Exception:  # noqa: BLE001 - retried, then counted as unrated
            continue
        sev = str(raw or "").lower()
        return {"moderate": "medium"}.get(sev, sev) if sev else None
    return None


def pip_packages(
    audit: Dict[str, Any], rate: Callable[[str], Optional[str]] = osv_severity
) -> List[Dict[str, str]]:
    """`pip-audit -f json` → critical, high and unrated packages, each at its worst."""
    if not isinstance(audit.get("dependencies"), list):
        raise ScanFailed("pip-audit returned no result")
    vulnerable = [d for d in audit["dependencies"] if d.get("vulns")]

    def ghsa(v: Dict[str, Any]) -> Optional[str]:
        ids = [v.get("id", ""), *(v.get("aliases") or [])]
        return next((i for i in ids if i.startswith("GHSA-")), None)

    wanted = sorted({g for d in vulnerable for v in d["vulns"] if (g := ghsa(v))})
    with ThreadPoolExecutor(max_workers=8) as pool:
        ratings = dict(zip(wanted, pool.map(rate, wanted)))
    if wanted and not any(ratings.values()):
        raise ScanFailed("no advisory could be rated")

    out = []
    for d in vulnerable:
        rated = [(ratings.get(ghsa(v) or "") or "unrated", v) for v in d["vulns"]]
        rated = [(s if s in RANK else "unrated", v) for s, v in rated]
        worst = min((s for s, _ in rated), key=RANK.__getitem__)
        # An unrated advisory is never hidden behind a rated, lesser one.
        if worst not in SERIOUS and any(s == "unrated" for s, _ in rated):
            worst = "unrated"
        if worst not in (*SERIOUS, "unrated"):
            continue
        relevant = [v for s, v in rated if s == worst]
        fix = all(v.get("fix_versions") for v in relevant)
        row = {
            "name": d["name"],
            "severity": worst,
            "fix": "available" if fix else "none",
        }
        if d.get("version"):
            row["version"] = str(d["version"])[:100]
        if advisory := (ghsa(relevant[0]) or relevant[0].get("id")):
            row["advisory"] = str(advisory)[:40]
        out.append(row)
    return out


# ── Commands ────────────────────────────────────────────────────────────────


def _json_from(cmd: List[str], cwd: Path) -> Dict[str, Any]:
    # Both scanners exit non-zero when they find something: the output decides.
    done = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, timeout=600)
    try:
        return json.loads(done.stdout)
    except ValueError as e:
        raise ScanFailed(f"{cmd[0]} exited {done.returncode} without JSON") from e


def scan(service: str) -> Dict[str, Any]:
    root = Path(service)
    if (root / "package-lock.json").exists():
        packages = npm_packages(
            _json_from(["npm", "audit", "--omit=dev", "--json"], root),
            json.loads((root / "package-lock.json").read_text()).get("packages"),
        )
    elif (root / "poetry.lock").exists():
        req = Path("/tmp/req.txt")
        req.unlink(missing_ok=True)
        done = subprocess.run(
            ["poetry", "export", "--without-hashes", "-f", "requirements.txt"]
            + ["-o", str(req)],
            cwd=root,
            capture_output=True,
        )
        if done.returncode or not req.exists() or not req.stat().st_size:
            raise ScanFailed("poetry export wrote nothing")
        packages = pip_packages(
            _json_from(
                ["pip-audit", "-r", str(req), "--no-deps", "--disable-pip"]
                + ["-f", "json"],
                root,
            )
        )
    else:
        return {"status": "no_scanner"}
    packages.sort(key=lambda p: (RANK[p["severity"]], p["name"]))
    return {"status": "scanned", "packages": packages}


def findings_list(raw: str) -> Optional[List[Dict[str, Any]]]:
    """The AI review's list, or None when it left no valid one."""
    try:
        data = json.loads(raw)
    except ValueError:
        return None
    if not isinstance(data, list) or not all(isinstance(f, dict) for f in data):
        return None
    return data


def clean_finding(f: Dict[str, Any], service: str) -> Optional[Dict[str, Any]]:
    severity = str(f.get("severity", "")).lower()
    if severity not in FILED:
        return None
    out: Dict[str, Any] = {"severity": severity, "service": service}
    for key, limit in LIMITS.items():
        value = redact(str(f.get(key) or "").strip())[:limit]
        if value:
            out[key] = value
    if len(out.get("title", "")) < 3 or "file" not in out or "what" not in out:
        return None
    line = f.get("line")
    if isinstance(line, int) and not isinstance(line, bool) and 1 <= line <= 1_000_000:
        out["line"] = line
    return out


def payload(
    service: str,
    deps: Optional[Dict[str, Any]],
    findings: Optional[List[Dict[str, Any]]],
    run_url: str,
) -> Dict[str, Any]:
    """What reached us, and only that: a half that failed is left out, not sent empty,
    so ally-be never mistakes "not checked" for "nothing wrong"."""
    body: Dict[str, Any] = {
        "service": service,
        "runUrl": run_url,
        "reviewed": findings is not None,
        "findings": [],
    }
    if findings is not None:
        rows = [c for f in findings if (c := clean_finding(f, service))]
        rows.sort(key=lambda r: RANK[r["severity"]])
        body["findings"] = rows[:MAX_FINDINGS]
    if deps and deps.get("status") == "scanned":
        body["packages"] = deps["packages"][:MAX_PACKAGES]
    return body


def _read(path: str) -> str:
    p = Path(path)
    return p.read_text() if p.exists() else ""


def main(argv: List[str]) -> int:
    command, args = argv[0], argv[1:]
    if command == "scan":
        service, out = args
        try:
            result = scan(service)
        except (ScanFailed, OSError, subprocess.TimeoutExpired) as e:
            print(f"::error::The dependency scan of {service} failed: {e}")
            return 1
        Path(out).write_text(json.dumps(result))
        if result["status"] == "no_scanner":
            print(f"::notice::{service} has no lockfile this check can scan.")
        else:
            counts = {
                s: sum(p["severity"] == s for p in result["packages"])
                for s in (*SERIOUS, "unrated")
            }
            print(f"{service}: packages with known weaknesses {counts}")
        return 0
    if command == "check-findings":
        return 0 if findings_list(_read(args[0])) is not None else 1
    if command == "payload":
        service, deps, findings, run_url = args
        raw = _read(deps)
        body = payload(
            service, json.loads(raw) if raw else None, findings_list(_read(findings)), run_url
        )
        print(json.dumps(body))
        return 0
    print(__doc__, file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
