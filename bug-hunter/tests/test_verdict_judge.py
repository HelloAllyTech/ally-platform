"""The AI verdict reviewer (user, 2026-12-07): what is applied, what waits."""

from __future__ import annotations

from contextlib import contextmanager

from bug_hunter.queue.judge import (
    Judgement,
    decide,
    normalise,
    prompt_values,
    run_pass,
    sensitive_reasons,
)
from bug_hunter.queue.judge_model import make_judge
from bug_hunter.queue.resolve import decide as resolve_decide
from tests.fakes import ScriptedChatModel, ai
from tests.test_graph_chunk06 import repo  # noqa: F401


def report(**over):
    base = {
        "id": 43,
        "run_id": "run-43",
        "app": "ally-be",
        "status": "escalated",
        "title": "Weekly card shows NaN for an empty week",
        "body_md": "",
        "finding": {
            "title": "divide by zero",
            "category": "logic",
            "hypothesis": "formatDuration divides by count",
            "evidence": ["ally-be/src/x.ts:2 — divides"],
        },
        "root_cause": "no zero check",
        "repro": None,
        "patch_diff": None,
        "review": None,
        "confidence": "medium",
        "risk_level": None,
        "stop_reason": None,
    }
    return {**base, **over}


def j(diagnosis="correct", fix="none", confidence="high", reason="x.ts:2 divides"):
    return Judgement(diagnosis, fix, confidence, reason, ["ally-be/src/x.ts:1-5"])


# --- what is applied ------------------------------------------------------------------


def test_only_a_confident_correct_without_patch_is_applied() -> None:
    assert decide(j(), report()).apply


def test_not_a_bug_and_wrong_always_wait_for_a_person() -> None:
    for diagnosis in ("not_a_bug", "wrong"):
        d = decide(j(diagnosis=diagnosis), report())
        assert not d.apply and diagnosis in d.held_because


def test_medium_or_low_confidence_waits() -> None:
    d = decide(j(confidence="medium"), report())
    assert not d.apply and "confidence medium" in d.held_because


def test_a_report_with_a_patch_waits_for_a_person_to_judge_the_fix() -> None:
    d = decide(j(fix="worked"), report(patch_diff="+fix\n"))
    assert not d.apply and "patch" in d.held_because


def test_safety_auth_tenant_and_security_reports_wait_and_are_capped_at_medium() -> (
    None
):
    cases = [
        report(body_md="Safety-related (crisis detection, guardrails or escalation)"),
        report(title="Learners of one tenant see another's results"),
        report(finding={"category": "security", "hypothesis": "x"}),
        report(risk_level="human_only"),
        report(title="guardrail misses a self-harm phrase"),
    ]
    for r in cases:
        assert sensitive_reasons(r), r
        d = decide(j(), r)
        assert not d.apply and d.held_because.startswith("a person decides")
        assert d.judgement.confidence == "medium"


def test_fix_follows_the_dashboards_rules() -> None:
    # no patch: the fix can only be "none"
    assert normalise(j(fix="worked"), False, False).fix == "none"
    # a patch: "none" is not an answer about it
    assert normalise(j(fix="none"), True, False).fix == "needed_edits"
    # not a bug: none, or wrong when a patch was made
    assert normalise(j("not_a_bug", "worked"), True, False).fix == "wrong"
    assert normalise(j("not_a_bug", "needed_edits"), False, False).fix == "none"


# --- the prompt -----------------------------------------------------------------------


def test_the_approved_prompt_is_registered_on_gemini(config) -> None:
    from bug_hunter.graph.prompts import load_prompt

    assert config.models.prompts["verdict_judge"] == "v1"
    spec = config.model_for("verdict_judge")
    assert (spec.provider, spec.model) == ("google_genai", "gemini-2.5-pro")
    prompt = load_prompt(config, "verdict_judge")
    values = prompt_values(report(), {"source": "reported", "title": "t"})
    text = prompt.render(context="ctx", **values)
    assert "formatDuration divides by count" in text and "$" not in text
    assert "a person always" in text and "decides these" in text


def test_long_sections_are_cut() -> None:
    values = prompt_values(report(patch_diff="+" * 20000), {})
    assert len(values["patch"]) < 7000 and values["patch"].endswith("(cut)")


# --- one pass against a fake database -------------------------------------------------


class Conn:
    def __init__(self, rows, person_first=False):
        self.rows, self.person_first = rows, person_first
        self.sql: list[tuple[str, tuple]] = []

    @contextmanager
    def transaction(self):
        yield

    def execute(self, sql, params=()):
        flat = " ".join(sql.split())
        self.sql.append((flat, params))
        conn = self

        class Cur:
            def fetchall(self):
                return conn.rows if "FROM bughunter.reports r" in flat else []

            def fetchone(self):
                if flat.startswith("SELECT 1 FROM bughunter.verdicts"):
                    return {"x": 1} if conn.person_first else None
                if "RETURNING id" in flat:
                    return {"id": 99}
                return None

        return Cur()

    def statements(self, prefix):
        return [(s, p) for s, p in self.sql if s.startswith(prefix)]


def row(**over):
    r = report(**over)
    return {
        "report_id": r["id"],
        **{k: v for k, v in r.items() if k not in ("id", "risk_level", "stop_reason")},
        "bug_id": 7,
        "bug_source": "reported",
        "bug_title": r["title"],
        "description": "it shows NaN",
        "bug_status": "needs_you",
        "reason": None,
        "pr_number": None,
    }


def test_an_applied_judgement_writes_an_ai_verdict_but_leaves_the_bug_open() -> None:
    # a confirmed bug with no merged fix is not done (user, 2026-12-11)
    conn = Conn([row()])
    out = run_pass(conn, lambda r, b: j(), model="gemini-2.5-pro")
    assert [o.status for o in out] == ["applied"]
    ((ins, params),) = conn.statements("INSERT INTO bughunter.verdicts")
    assert "'ai'" in ins and params[5] == "ai:" and params[2:4] == ("correct", "none")
    assert not [
        s for s, _ in conn.statements("UPDATE bughunter.bugs") if "SET status" in s
    ]
    ((_, up),) = conn.statements("UPDATE bughunter.bugs SET reason")
    assert up[0] == "AI reviewer confirmed the diagnosis: fix still needed"
    ((draft, dp),) = conn.statements("INSERT INTO bughunter.verdict_drafts")
    assert dp[-2:] == ("applied", 99)


def test_a_held_judgement_is_only_a_draft() -> None:
    conn = Conn([row()])
    out = run_pass(conn, lambda r, b: j("not_a_bug"))
    assert [o.status for o in out] == ["pending"]
    assert not conn.statements("INSERT INTO bughunter.verdicts")
    assert not conn.statements("UPDATE bughunter.bugs")
    ((_, dp),) = conn.statements("INSERT INTO bughunter.verdict_drafts")
    assert dp[-2:] == ("pending", None) and "not_a_bug" in dp[8]


def test_a_person_who_got_there_first_wins() -> None:
    conn = Conn([row()], person_first=True)
    out = run_pass(conn, lambda r, b: j())
    assert [o.status for o in out] == ["pending"]
    assert not conn.statements("INSERT INTO bughunter.verdicts")


def test_no_answer_is_remembered_so_it_is_not_paid_for_again() -> None:
    def boom(r, b):
        raise RuntimeError("model down")

    conn = Conn([row(), row(report_id=44)])
    out = run_pass(conn, boom)
    assert [o.status for o in out] == ["failed", "failed"]
    assert len(conn.statements("INSERT INTO bughunter.verdict_drafts")) == 2


def test_the_spend_check_runs_before_each_paid_judgement() -> None:
    class Cap(Exception):
        pass

    calls = []

    def cap():
        calls.append(1)
        raise Cap()

    conn = Conn([row()])
    try:
        run_pass(conn, lambda r, b: j(), before_each=cap)
    except Cap:
        pass
    assert calls and not conn.statements("INSERT")


def test_dry_run_writes_nothing() -> None:
    conn = Conn([row()])
    run_pass(conn, lambda r, b: j(), dry_run=True)
    assert not conn.statements("INSERT") and not conn.statements("UPDATE")


# --- the model loop, scripted ---------------------------------------------------------


def test_the_reviewer_reads_code_then_submits(
    config, repo, tmp_path  # noqa: F811
) -> None:
    cfg = config.model_copy(update={"repo_root": repo})

    class WT:
        def checkout(self, sha, app_path):
            assert sha == "abc123" and app_path == "ally-be"
            return repo

    model = ScriptedChatModel(
        script=[
            ai(
                tool_calls=[{"name": "read_file", "args": {"path": "ally-be/src/x.ts"}}]
            ),
            ai(
                tool_calls=[
                    {
                        "name": "submit_verdict",
                        "args": {
                            "diagnosis": "correct",
                            "fix": "none",
                            "confidence": "high",
                            "reason": "x.ts:2 divides by count",
                            "checked": ["ally-be/src/x.ts:1-5"],
                        },
                    }
                ]
            ),
        ]
    )
    judge = make_judge(
        cfg, WT(), lambda run_id: "abc123", "head", tmp_path / "judge", model=model
    )
    out = judge(report(), {"source": "reported", "title": "t", "status": "needs_you"})
    assert out is not None and out.diagnosis == "correct" and out.model
    assert "formatDuration divides by count" in str(model.calls[0][0].content)


# --- PR outcomes (no model) -----------------------------------------------------------


class GH:
    def __init__(self, pr):
        self.pr = pr

    def pull_request(self, number):
        return self.pr


def pr_bug():
    return {"id": 7, "status": "pr_open", "pr_number": 421, "source": "reported"}


def test_a_pr_merged_as_written_is_correct_and_worked() -> None:
    r = resolve_decide(pr_bug(), GH({"merged": True, "authored_commits": 1}))
    assert r.verdict[:2] == ("correct", "worked")


def test_a_pr_merged_after_people_added_commits_needed_edits() -> None:
    r = resolve_decide(pr_bug(), GH({"merged": True, "authored_commits": 3}))
    assert r.verdict[:2] == ("correct", "needed_edits")
    assert "2 commit(s) were added" in r.reason
