"""A confirmed diagnosis with no fix is queued for one fix run (user, 2026-12-21)."""

from __future__ import annotations

from bug_hunter.queue.auto_retry import RETRY_REASON, requeue_confirmed, retryable


class Conn:
    def __init__(self, rows):
        self.rows = rows
        self.sql: list[tuple[str, tuple]] = []

    def execute(self, sql, params=()):
        flat = " ".join(sql.split())
        self.sql.append((flat, params))
        rows = self.rows if flat.startswith("SELECT") else []

        class Cur:
            def fetchall(self):
                return rows

        return Cur()

    def updates(self):
        return [p for s, p in self.sql if s.startswith("UPDATE bughunter.bugs")]


def row(bug_id=62, report_id=92, payload=None, body="stop reason: wall-clock"):
    return {
        "id": bug_id,
        "report_id": report_id,
        "payload": payload or {},
        "body_md": body,
    }


def test_a_confirmed_diagnosis_without_a_fix_is_queued_once() -> None:
    conn = Conn([row()])
    assert requeue_confirmed(conn) == [62]
    [select] = [s for s, _ in conn.sql if s.startswith("SELECT")]
    for clause in (
        "b.status = 'needs_you'",
        "r.status = 'escalated'",
        "v.diagnosis = 'correct' AND v.fix = 'none'",
        "v.applied_at IS NOT NULL",  # memory has it: triage reuses the diagnosis
        "v.superseded_by IS NULL",
    ):
        assert clause in select
    [params] = conn.updates()
    assert params == (RETRY_REASON, 92, 62)
    [(update, _)] = [(s, p) for s, p in conn.sql if s.startswith("UPDATE")]
    assert "status = 'queued'" in update and "auto_retried" in update
    assert "WHERE id = %s AND status = 'needs_you'" in update


def test_a_bug_already_retried_or_human_only_is_left_for_a_person() -> None:
    retried = row(payload={"auto_retried": 80})
    risky = row(bug_id=45, body="stop reason: risky area, human-only: topic: tenant")
    conn = Conn([retried, risky])
    assert requeue_confirmed(conn) == []
    assert conn.updates() == []
    assert retryable(row()) and not retryable(retried) and not retryable(risky)
