"""Closing bugs from facts: PR merged/closed on GitHub, CI green on master again."""

from __future__ import annotations

from contextlib import contextmanager
from datetime import datetime, timezone

from bug_hunter.queue.resolve import Resolution, apply, decide, workflow_of

T0 = datetime(2026, 11, 29, 12, 0, tzinfo=timezone.utc)


class GH:
    def __init__(self, pulls=None, runs=None):
        self.pulls, self.runs = pulls or {}, runs or {}

    def pull_request(self, number):
        return self.pulls.get(number, {"state": "open", "merged": False})

    def latest_run(self, workflow, branch):
        assert branch == "master"
        return self.runs.get(workflow)


def bug(**over):
    base = {
        "id": 7,
        "status": "pr_open",
        "source": "commit_sweep",
        "signal_key": "sweep:x",
        "pr_number": 421,
        "report_id": 26,
        "created_at": T0,
    }
    return {**base, **over}


def test_a_merged_pr_closes_the_bug_with_the_merge_verdict() -> None:
    r = decide(bug(), GH(pulls={421: {"state": "closed", "merged": True}}))
    assert r.status == "merged" and r.verdict[:2] == ("correct", "worked")


def test_a_merged_pr_keeps_githubs_merge_time() -> None:
    at = "2026-12-29T08:34:03Z"
    r = decide(
        bug(), GH(pulls={421: {"state": "closed", "merged": True, "merged_at": at}})
    )
    assert r.merged_at == at
    conn = Conn()
    apply(conn, bug(), r)
    update = next(s for s in conn.sql if s.startswith("UPDATE bughunter.bugs"))
    assert "merged_at = coalesce(%s::timestamptz, now())" in update
    assert conn.params[0][2] == at


def test_a_pr_closed_unmerged_closes_without_a_verdict() -> None:
    r = decide(bug(), GH(pulls={421: {"state": "closed", "merged": False}}))
    assert r.status == "done" and r.verdict is None
    assert "closed without merging" in r.reason


def test_an_open_pr_says_nothing_yet() -> None:
    assert decide(bug(), GH()) is None


def ci_bug(**over):
    ci = {
        "status": "needs_you",
        "source": "ci_failure",
        "signal_key": "ci:test-ally-web.yml:tabc123",
        "pr_number": None,
    }
    return bug(**{**ci, **over})


def test_a_ci_failure_closes_once_master_passes_after_it() -> None:
    runs = {
        "test-ally-web.yml": {
            "conclusion": "success",
            "head_sha": "18aabcd3a0000",
            "created_at": "2026-11-29T18:00:00Z",
        }
    }
    r = decide(ci_bug(), GH(runs=runs))
    assert r.status == "done" and r.verdict is None
    assert "passes on master again (at 18aabcd3a0)" in r.reason


def test_a_ci_failure_stays_while_master_is_red_or_the_green_run_is_older() -> None:
    red = {"conclusion": "failure", "created_at": "2026-11-29T18:00:00Z"}
    old = {"conclusion": "success", "created_at": "2026-11-29T08:00:00Z"}
    assert decide(ci_bug(), GH(runs={"test-ally-web.yml": red})) is None
    assert decide(ci_bug(), GH(runs={"test-ally-web.yml": old})) is None
    assert decide(ci_bug(), GH()) is None
    # closed bugs are never touched
    green = {"conclusion": "success", "created_at": "2026-11-30T00:00:00Z"}
    assert decide(ci_bug(status="done"), GH(runs={"test-ally-web.yml": green})) is None


def test_workflow_of_reads_the_ci_key() -> None:
    assert workflow_of("ci:test-ally-be.yml:t0123456789ab") == "test-ally-be.yml"
    assert workflow_of("reported:abc") is None


class Conn:
    def __init__(self, active_verdict=False):
        self.sql: list[str] = []
        self.params: list[tuple] = []
        self.active = active_verdict

    @contextmanager
    def transaction(self):
        yield

    def execute(self, sql, params=()):
        self.sql.append(" ".join(sql.split()))
        self.params.append(tuple(params))
        conn = self

        class Cur:
            def fetchone(self):
                if "FROM bughunter.verdicts" in sql:
                    return {"x": 1} if conn.active else None
                if "FROM bughunter.reports" in sql:
                    return {"run_id": "run-1", "app": "ally-web"}
                return None

        return Cur()


def test_apply_records_the_verdict_only_when_no_person_has() -> None:
    r = Resolution(7, "merged", "PR #421 merged", ("correct", "worked", "merged"))
    fresh, judged = Conn(), Conn(active_verdict=True)
    apply(fresh, bug(), r)
    apply(judged, bug(), r)
    assert any("INSERT INTO bughunter.verdicts" in s for s in fresh.sql)
    assert not any("INSERT INTO bughunter.verdicts" in s for s in judged.sql)
    # the bug moves only from the status it was read in
    assert all("WHERE id = %s AND status = %s" in s for s in fresh.sql if "UPDATE" in s)
