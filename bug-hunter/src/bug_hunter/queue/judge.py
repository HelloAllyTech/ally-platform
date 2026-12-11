"""The AI verdict reviewer (user, 2026-12-07: filling every verdict by hand is a chore).

A separate model (role ``verdict_judge``, prompt ``verdict_judge``) reads each report
waiting in Needs you, reads the code at the run's commit with read-only tools, and
judges it: diagnosis, fix, confidence, reason.

What happens to a judgement is decided here, in code, never by the model:

- **applied** as an AI verdict (``verdicts.source = 'ai'``) only when the diagnosis is
  ``correct``, confidence is ``high``, the report has no patch, and nothing about it is
  safety-related, auth, tenant or data exposure. A wrong ``correct`` costs little: the
  diagnosis is recorded as confirmed and reused later. The bug itself stays in Needs
  you, marked "diagnosis confirmed, fix still needed" (user, 2026-12-11): a confirmed
  bug with no merged fix is not done. Closing it here once sent real bugs (3, 7, 9, 62,
  72) to Done with the code unfixed, and bug 62's tested fix was never applied.
- everything else is kept as a **draft**: the dashboard pre-fills the verdict form with
  it, and it teaches Bug Hunter only when a person saves. A wrong ``not_a_bug`` would
  make Bug Hunter close the same signal by itself from then on, so it always waits.

Every external call (model, database, git) is behind an argument tests can fake.
"""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass, field
from typing import Any, Callable, Literal

from pydantic import BaseModel, ConfigDict, Field

from bug_hunter.graph.risk import SAFETY_KEYWORDS, keyword_hits, topic_hits

log = logging.getLogger(__name__)

# reports a person is asked to judge: the bug waits in Needs you
JUDGE_REPORT_STATUSES = ("escalated", "suggested_fix", "awaiting_human")
MAX_TURNS = 12
EXPECTED_USD = 0.25  # one judgement, upper end (Gemini 2.5 Pro, ~12 read turns)
DEFAULT_LIMIT = 3  # judgements per poll (every 15 min), so a backlog drains slowly
SECTION_MAX_CHARS = 6000
CONFIDENCE_ORDER = ("low", "medium", "high")


class SubmitJudgement(BaseModel):
    """Finish: your verdict on Bug Hunter's report."""

    model_config = ConfigDict(extra="forbid")

    diagnosis: Literal["correct", "wrong", "not_a_bug"]
    fix: Literal["worked", "needed_edits", "wrong", "none"]
    confidence: Literal["high", "medium", "low"]
    reason: str = Field(description="One or two sentences, with the path:line")
    checked: list[str] = Field(
        default_factory=list, description="The path:line ranges you read"
    )


@dataclass
class Judgement:
    diagnosis: str
    fix: str
    confidence: str
    reason: str
    checked: list[str] = field(default_factory=list)
    cost_usd: float = 0.0
    model: str = ""


@dataclass
class Decision:
    judgement: Judgement
    apply: bool
    held_because: str | None  # why it stays a draft (None when applied)


def sensitive_reasons(report: dict[str, Any]) -> list[str]:
    """Why a person must decide this report, whatever the model says."""
    finding = report.get("finding") or {}
    reasons: list[str] = []
    if finding.get("category") == "security":
        reasons.append("security finding")
    if (report.get("risk_level") or "") == "human_only":
        reasons.append("risk: human only")
    stop = " ".join(
        str(x or "") for x in (report.get("stop_reason"), report.get("body_md"))
    ).lower()
    if "safety-related" in stop or "safety related" in stop:
        reasons.append("safety-related")
    reasons += topic_hits(
        report.get("title") or "",
        str(finding.get("hypothesis", "")),
        report.get("root_cause") or "",
    )
    words = " ".join(
        (report.get("title") or "", str(finding.get("hypothesis", "")))
    ).lower()
    reasons += [f"safety keyword: {k}" for k in SAFETY_KEYWORDS if k in words]
    reasons += [
        f"safety keyword in patch: {h}"
        for h in keyword_hits((report.get("patch_diff") or "").splitlines())
    ]
    return list(dict.fromkeys(reasons))


def normalise(j: Judgement, has_patch: bool, sensitive: bool) -> Judgement:
    """Bring a judgement in line with the verdict rules the dashboard enforces."""
    fix = j.fix
    if not has_patch:
        fix = "none"
    elif fix == "none":
        fix = "needed_edits"  # a patch exists, so "none" is not an answer about it
    if j.diagnosis == "not_a_bug" and fix not in ("none", "wrong"):
        fix = "wrong" if has_patch else "none"
    confidence = j.confidence
    if sensitive and confidence == "high":
        confidence = "medium"
    return Judgement(
        diagnosis=j.diagnosis,
        fix=fix,
        confidence=confidence,
        reason=j.reason.strip()[:1000],
        checked=[str(c)[:200] for c in j.checked][:30],
        cost_usd=j.cost_usd,
        model=j.model,
    )


def decide(j: Judgement, report: dict[str, Any]) -> Decision:
    """Apply it, or keep it as a draft, and say why."""
    has_patch = bool((report.get("patch_diff") or "").strip())
    sensitive = sensitive_reasons(report)
    j = normalise(j, has_patch, bool(sensitive))
    if sensitive:
        return Decision(j, False, "a person decides: " + ", ".join(sensitive)[:300])
    if has_patch:
        return Decision(j, False, "it has a patch: a person judges the fix")
    if j.diagnosis != "correct":
        return Decision(j, False, f"diagnosis {j.diagnosis}: a person confirms")
    if j.confidence != "high":
        return Decision(j, False, f"confidence {j.confidence}")
    return Decision(j, True, None)


# --- the prompt -----------------------------------------------------------------------


def _section(value: Any, empty: str = "(none)") -> str:
    if value is None or value == "" or value == {} or value == []:
        return empty
    text = value if isinstance(value, str) else json.dumps(value, indent=2)
    if len(text) > SECTION_MAX_CHARS:
        text = text[:SECTION_MAX_CHARS] + "\n… (cut)"
    return text


def prompt_values(report: dict[str, Any], bug: dict[str, Any]) -> dict[str, str]:
    """The prompt's inputs, from the report and its bug row (all already scrubbed by
    Bug Hunter when it wrote them)."""
    finding = report.get("finding") or {}
    signal = "\n".join(
        x
        for x in (
            f"source: {bug.get('source') or report.get('source')}",
            f"title: {bug.get('title') or report.get('title')}",
            (bug.get("description") or "").strip()[:SECTION_MAX_CHARS],
        )
        if x
    )
    outcome = "\n".join(
        x
        for x in (
            f"report status: {report.get('status')}",
            f"bug status: {bug.get('status')}",
            (
                f"why it stopped: {report.get('stop_reason')}"
                if report.get("stop_reason")
                else ""
            ),
            (
                f"confidence Bug Hunter gave: {report.get('confidence')}"
                if report.get("confidence")
                else ""
            ),
            f"pull request: #{bug.get('pr_number')}" if bug.get("pr_number") else "",
        )
        if x
    )
    return {
        "app": report.get("app") or "",
        "signal": _section(signal),
        "finding": _section(finding),
        "root_cause": _section(report.get("root_cause"), "(not stated)"),
        "repro": _section(report.get("repro")),
        "patch": _section(report.get("patch_diff")),
        "review": _section(report.get("review")),
        "outcome": _section(outcome),
    }


# --- the database ---------------------------------------------------------------------


def candidates(conn, limit: int) -> list[dict[str, Any]]:
    """Reports waiting on a person, with no active verdict and never judged before
    (oldest first). ``conn`` returns dict rows."""
    return conn.execute(
        "SELECT r.id AS report_id, r.run_id, r.app, r.status, r.title, r.body_md,"
        "       r.finding, r.root_cause, r.repro, r.patch_diff, r.review,"
        "       r.confidence, r.source,"
        "       b.id AS bug_id, b.source AS bug_source, b.title AS bug_title,"
        "       b.description, b.status AS bug_status, b.reason, b.pr_number"
        "  FROM bughunter.reports r"
        "  JOIN bughunter.bugs b ON b.report_id = r.id"
        " WHERE b.status = 'needs_you'"
        "   AND r.status = ANY(%s)"
        "   AND NOT EXISTS (SELECT 1 FROM bughunter.verdicts v"
        "                    WHERE v.report_id = r.id AND v.superseded_by IS NULL)"
        "   AND NOT EXISTS (SELECT 1 FROM bughunter.verdict_drafts d"
        "                    WHERE d.report_id = r.id)"
        " ORDER BY r.created_at, r.id"
        " LIMIT %s",
        (list(JUDGE_REPORT_STATUSES), limit),
    ).fetchall()


def split_row(row: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any]]:
    report = {
        "id": row["report_id"],
        "run_id": row.get("run_id"),
        "app": row["app"],
        "status": row.get("status"),
        "title": row.get("title"),
        "body_md": row.get("body_md"),
        "finding": row.get("finding"),
        "root_cause": row.get("root_cause"),
        "repro": row.get("repro"),
        "patch_diff": row.get("patch_diff"),
        "review": row.get("review"),
        "confidence": row.get("confidence"),
        "source": row.get("source"),
        "stop_reason": _stop_reason(row.get("body_md") or ""),
    }
    bug = {
        "id": row["bug_id"],
        "source": row.get("bug_source"),
        "title": row.get("bug_title"),
        "description": row.get("description"),
        "status": row.get("bug_status"),
        "reason": row.get("reason"),
        "pr_number": row.get("pr_number"),
    }
    return report, bug


def _stop_reason(body_md: str) -> str | None:
    """The report body's "routed to a human: …" line, if it has one."""
    for line in body_md.splitlines():
        if "routed to a human" in line.lower():
            return line.strip()[:300]
    return None


CONFIRMED_REASON = "AI reviewer confirmed the diagnosis: fix still needed"


def save(conn, report: dict[str, Any], d: Decision) -> int | None:
    """Store the judgement; when it is applied, also write the AI verdict and mark the
    bug "diagnosis confirmed, fix still needed" (it stays in Needs you: only a merged
    fix or a person's verdict closes it). Returns the verdict id, if any."""
    j = d.judgement
    with conn.transaction():
        verdict_id = None
        if d.apply:
            active = conn.execute(
                "SELECT 1 FROM bughunter.verdicts"
                " WHERE report_id = %s AND superseded_by IS NULL",
                (report["id"],),
            ).fetchone()
            if active:  # a person got there first: keep ours as a draft
                d = Decision(j, False, "a person already gave a verdict")
            else:
                verdict_id = conn.execute(
                    "INSERT INTO bughunter.verdicts (run_id, app, diagnosis, fix,"
                    " reason, decided_by, source, report_id)"
                    " VALUES (%s, %s, %s, %s, %s, %s, 'ai', %s) RETURNING id",
                    (
                        report.get("run_id") or "",
                        report["app"],
                        j.diagnosis,
                        j.fix,
                        j.reason,
                        f"ai:{j.model}",
                        report["id"],
                    ),
                ).fetchone()["id"]
                conn.execute(
                    "UPDATE bughunter.bugs SET reason = %s, updated_at = now()"
                    " WHERE report_id = %s AND status = 'needs_you'",
                    (CONFIRMED_REASON, report["id"]),
                )
        conn.execute(
            "INSERT INTO bughunter.verdict_drafts (report_id, run_id, app, diagnosis,"
            " fix, confidence, reason, checked, held_because, model, cost_usd,"
            " status, verdict_id)"
            " VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)",
            (
                report["id"],
                report.get("run_id") or "",
                report["app"],
                j.diagnosis,
                j.fix,
                j.confidence,
                j.reason,
                json.dumps(j.checked),
                d.held_because,
                j.model,
                round(j.cost_usd, 4),
                "applied" if verdict_id else "pending",
                verdict_id,
            ),
        )
    return verdict_id


def save_failure(conn, report: dict[str, Any], why: str, model: str, cost: float):
    """No answer: remember it, so the same report is not paid for every 15 minutes."""
    conn.execute(
        "INSERT INTO bughunter.verdict_drafts (report_id, run_id, app, diagnosis, fix,"
        " confidence, reason, held_because, model, cost_usd, status)"
        " VALUES (%s, %s, %s, 'correct', 'none', 'low', %s, %s, %s, %s, 'failed')",
        (
            report["id"],
            report.get("run_id") or "",
            report["app"],
            "(no judgement)",
            why[:300],
            model,
            round(cost, 4),
        ),
    )


# --- one pass -------------------------------------------------------------------------

Judge = Callable[[dict[str, Any], dict[str, Any]], Judgement | None]


@dataclass
class Outcome:
    report_id: int
    status: str  # applied | pending | failed
    text: str


def run_pass(
    conn,
    judge: Judge,
    limit: int = DEFAULT_LIMIT,
    before_each: Callable[[], None] | None = None,
    model: str = "",
    dry_run: bool = False,
) -> list[Outcome]:
    """Judge up to ``limit`` reports. ``before_each`` checks the spend cap and raises
    to stop the pass; ``judge`` returns None (or raises) when the model gave no
    answer."""
    out: list[Outcome] = []
    for row in candidates(conn, limit):
        report, bug = split_row(row)
        if before_each is not None:
            before_each()
        try:
            j = judge(report, bug)
        except Exception as exc:  # noqa: BLE001 - one report must not stop the rest
            log.warning("report %s: judge failed: %s", report["id"], exc)
            j = None
            why = f"error: {exc}"
        else:
            why = "no verdict submitted"
        if j is None:
            if not dry_run:
                save_failure(conn, report, why, model, 0.0)
            out.append(Outcome(report["id"], "failed", why))
            continue
        d = decide(j, report)
        status = "applied" if d.apply else "pending"
        if not dry_run:
            if save(conn, report, d) is None and d.apply:
                status = "pending"
        text = (
            f"{d.judgement.diagnosis}/{d.judgement.fix} ({d.judgement.confidence})"
            + (f", held: {d.held_because}" if d.held_because else "")
        )
        out.append(Outcome(report["id"], status, text))
    return out
