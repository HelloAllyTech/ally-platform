"""Close bugs whose outcome is already a fact: no model, no cost (user, 2026-11-30:
an admin cannot judge every bug by hand).

- a Bug Hunter PR **merged** on GitHub: the bug is merged, with the verdict "diagnosis
  correct, fix worked" (the same one the dashboard's Merge button records), or "fix
  needed edits" when people added commits to it first
- a Bug Hunter PR **closed without merging**: the bug is done, no verdict (why it was
  closed is a judgement, left to a person or a later judge)
- a **CI failure** whose workflow has since passed on master: the bug is done, no
  verdict (someone fixed it, or it was a flake)

Each rule only closes; nothing here opens, merges or comments on anything.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Any

from bug_hunter.signals.github import GitHubReader

OPEN = ("backlog", "needs_you", "failed")
MERGED_REASON = "PR #{n} merged on GitHub as Bug Hunter wrote it."
EDITED_REASON = (
    "PR #{n} merged on GitHub after {extra} commit(s) were added to Bug Hunter's fix."
)


@dataclass
class Resolution:
    bug_id: int
    status: str  # merged | done
    reason: str
    verdict: tuple[str, str, str] | None = None  # diagnosis, fix, reason
    merged_at: str | None = None  # GitHub's time, ISO; now() when GitHub gave none


def workflow_of(signal_key: str) -> str | None:
    """``ci:test-ally-web.yml:t<digest>`` -> ``test-ally-web.yml``."""
    parts = signal_key.split(":")
    return parts[1] if len(parts) >= 3 and parts[0] == "ci" else None


def decide(bug: dict[str, Any], gh: GitHubReader) -> Resolution | None:
    """What a bug's facts say, or None when they say nothing yet."""
    if bug["status"] == "pr_open" and bug.get("pr_number"):
        pr = gh.pull_request(int(bug["pr_number"]))
        n = bug["pr_number"]
        if pr.get("merged"):
            # Bug Hunter opens its PR with exactly one commit; any other non-merge
            # commit is a person's edit (merges of master into the branch don't count)
            extra = max(0, int(pr.get("authored_commits") or 1) - 1)
            if extra:
                reason = EDITED_REASON.format(n=n, extra=extra)
                verdict = ("correct", "needed_edits", reason)
            else:
                reason = MERGED_REASON.format(n=n)
                verdict = ("correct", "worked", reason)
            return Resolution(
                bug["id"], "merged", reason, verdict, merged_at=pr.get("merged_at")
            )
        if pr.get("state") == "closed":
            return Resolution(bug["id"], "done", f"PR #{n} closed without merging")
        return None
    workflow = workflow_of(bug.get("signal_key") or "")
    if bug["source"] == "ci_failure" and workflow and bug["status"] in OPEN:
        run = gh.latest_run(workflow, "master")
        created = bug["created_at"]
        if (
            run
            and run.get("conclusion") == "success"
            and _after(run.get("created_at"), created)
        ):
            sha = (run.get("head_sha") or "")[:10]
            return Resolution(
                bug["id"], "done", f"{workflow} passes on master again (at {sha})"
            )
    return None


def _after(iso: str | None, then: datetime) -> bool:
    if not iso:
        return False
    when = datetime.fromisoformat(iso.replace("Z", "+00:00"))
    return when > then


def candidates(conn) -> list[dict[str, Any]]:
    return conn.execute(
        "SELECT id, status, source, signal_key, pr_number, report_id, created_at"
        "  FROM bughunter.bugs"
        " WHERE status = 'pr_open'"
        "    OR (source = 'ci_failure' AND status = ANY(%s))"
        " ORDER BY id",
        (list(OPEN),),
    ).fetchall()


def apply(conn, bug: dict[str, Any], r: Resolution) -> None:
    """Close the bug; record the verdict like the dashboard does (one active verdict
    per report, never over a person's). ``conn`` returns dict rows."""
    with conn.transaction():
        merged = (
            ", merged_at = coalesce(%s::timestamptz, now())"
            if r.status == "merged"
            else ""
        )
        params = [r.status, r.reason[:500]]
        if r.status == "merged":
            params.append(r.merged_at)
        conn.execute(
            f"UPDATE bughunter.bugs SET status = %s, reason = %s{merged},"
            " finished_at = now(), updated_at = now()"
            " WHERE id = %s AND status = %s",
            (*params, r.bug_id, bug["status"]),
        )
        if not (r.verdict and bug.get("report_id")):
            return
        active = conn.execute(
            "SELECT 1 FROM bughunter.verdicts"
            " WHERE report_id = %s AND superseded_by IS NULL",
            (bug["report_id"],),
        ).fetchone()
        if active:
            return
        rep = conn.execute(
            "SELECT run_id, app FROM bughunter.reports WHERE id = %s",
            (bug["report_id"],),
        ).fetchone()
        if not rep:
            return
        diagnosis, fix, reason = r.verdict
        conn.execute(
            "INSERT INTO bughunter.verdicts (run_id, app, diagnosis, fix, reason,"
            " decided_by, source, report_id)"
            " VALUES (%s, %s, %s, %s, %s, 'bug-hunter resolve', 'github', %s)",
            (rep["run_id"] or "", rep["app"], diagnosis, fix, reason, bug["report_id"]),
        )


def resolve(conn, gh: GitHubReader, dry_run: bool = False) -> list[Resolution]:
    out = []
    for bug in candidates(conn):
        r = decide(bug, gh)
        if r is None:
            continue
        if not dry_run:
            apply(conn, bug, r)
        out.append(r)
    return out
