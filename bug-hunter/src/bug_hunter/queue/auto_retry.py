"""A confirmed diagnosis with no fix goes back to the queue for one fix attempt
(user, 2026-12-21).

Of the first 45 escalations, about 18 had the right diagnosis and no fix: they waited
in Needs you until someone closed them, and the bug stayed in the product. Once the AI
reviewer confirms such a diagnosis (``correct`` / fix ``none``) and feedback has written
it to memory, the bug is queued again: triage then reuses the confirmed diagnosis
(memory row 3) and goes straight to reproduce and fix.

Only once per bug (``payload.auto_retried`` holds the report it retried), and never
for a risky, human-only area. The run is an ordinary worker run: the daily run limit
and the $15/day spend cap apply. Runs after ``feedback`` (same timer), so the verdict
is in memory before the worker can take the bug.
"""

from __future__ import annotations

from typing import Any

RETRY_REASON = "diagnosis confirmed: Bug Hunter is writing the fix (automatic retry)"
HUMAN_ONLY = "risky area, human-only"


def retryable(row: dict[str, Any]) -> bool:
    payload = row.get("payload") or {}
    if isinstance(payload, dict) and payload.get("auto_retried"):
        return False
    return HUMAN_ONLY not in (row.get("body_md") or "")


def requeue_confirmed(conn) -> list[int]:
    """Queue every bug whose confirmed diagnosis has no fix yet; returns the bug ids.
    ``conn`` returns dict rows."""
    rows = conn.execute(
        "SELECT b.id, b.payload, r.id AS report_id, r.body_md"
        "  FROM bughunter.bugs b"
        "  JOIN bughunter.reports r ON r.id = b.report_id"
        "  JOIN bughunter.verdicts v ON v.report_id = r.id AND v.superseded_by IS NULL"
        " WHERE b.status = 'needs_you'"
        "   AND r.status = 'escalated'"
        "   AND v.diagnosis = 'correct' AND v.fix = 'none'"
        "   AND v.applied_at IS NOT NULL AND v.retracted_at IS NULL"
        " ORDER BY b.id"
    ).fetchall()
    queued: list[int] = []
    for row in rows:
        if not retryable(row):
            continue
        conn.execute(
            "UPDATE bughunter.bugs SET status = 'queued', reason = %s,"
            " payload = payload || jsonb_build_object('auto_retried', %s::bigint),"
            " updated_at = now()"
            " WHERE id = %s AND status = 'needs_you'",
            (RETRY_REASON, row["report_id"], row["id"]),
        )
        queued.append(row["id"])
    return queued
