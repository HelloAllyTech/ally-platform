"""12-17: decision-model checks on the Hub agent's themes (lumping, bugs)."""

from types import SimpleNamespace

import pytest

from app.core.llm import decision as dm
from app.core.product_hub.generator import decisions


class Guard:
    def __init__(self, remaining=1.0):
        self.remaining_usd = remaining
        self.spent = 0.0

    def charge(self, usd):
        self.spent += usd
        return True


def run(remaining=1.0):
    return SimpleNamespace(
        guard=Guard(remaining), request=SimpleNamespace(run_id="r1"), steps=[]
    )


#: note -> P(bug)
BUG = {
    "offline 1": 0.05,
    "offline 2": 0.02,
    "consent screen": 0.0,
    "email blank 1": 0.99,
    "email blank 2": 0.97,
}
#: Pairs that are one problem (anything else answers 0.03).
SAME = {
    frozenset({"offline 1", "offline 2"}): 0.95,
    frozenset({"email blank 1", "email blank 2"}): 0.9,
}


@pytest.fixture
def fake(monkeypatch):
    calls = []

    async def decide(state, questions, **kw):
        calls.append((state, questions))
        text = state.removeprefix("Note: ")
        if text == "fails":
            raise dm.DecisionError("OpenRouter answered 503")
        bug = BUG[text]
        answers = {
            "kind": dm.Answer(
                "choice",
                max(bug, 1 - bug),
                choice="bug" if bug >= 0.5 else "build",
                probabilities={"bug": bug, "build": 1 - bug},
            )
        }
        for q, spec in questions.items():
            if q.startswith("p"):
                other = spec.instructions.split('Other note: "')[1].rstrip('"')
                answers[q] = dm.Answer("noul", SAME.get(frozenset({text, other}), 0.03))
        return dm.Decision("typesafe/jev-test", answers, 0.00001, 300, 20)

    monkeypatch.setattr(dm, "decide", decide)
    monkeypatch.setattr(decisions, "emit_llm_usage", lambda *a, **k: None)
    return calls


def theme(key, members):
    return {
        "key": key,
        "title": key,
        "problem": key,
        "members": members,
        "rememberedKey": None,
    }


TEXT = {r: r for r in BUG} | {"fails": "fails"}


@pytest.mark.asyncio
async def test_a_note_about_another_problem_comes_out_as_its_own_theme(fake):
    r = run()
    out, held, report = await decisions.check_themes(
        r, [theme("offline", ["offline 1", "offline 2", "consent screen"])], TEXT
    )
    assert out[0]["members"] == ["offline 1", "offline 2"]
    assert out[0]["readsAsBug"] is False
    split = out[1]
    assert split["members"] == ["consent screen"]
    assert split["splitFrom"] == "offline"
    assert report.removed == [
        {"theme": "offline", "ref": "consent screen", "bestMatch": 0.03}
    ]
    assert held == {}
    assert report.checked == 3
    assert r.guard.spent == pytest.approx(0.00003)


@pytest.mark.asyncio
async def test_a_theme_of_bugs_is_held_for_bug_hunter(fake):
    out, held, report = await decisions.check_themes(
        run(), [theme("email", ["email blank 1", "email blank 2"])], TEXT
    )
    assert held == {"email": True}
    assert out[0]["readsAsBug"] is True
    assert report.bug_themes == ["email"]


@pytest.mark.asyncio
async def test_single_notes_are_not_asked(fake):
    out, held, report = await decisions.check_themes(
        run(), [theme("solo", ["offline 1"])], TEXT
    )
    assert fake == []
    assert out == [theme("solo", ["offline 1"])]


@pytest.mark.asyncio
async def test_a_failed_call_keeps_the_namers_grouping(fake):
    out, _, report = await decisions.check_themes(
        run(), [theme("offline", ["offline 1", "offline 2", "fails"])], TEXT
    )
    # "fails" was never asked, but its partners were asked about it (0.03): it goes.
    assert out[0]["members"] == ["offline 1", "offline 2"]
    assert report.skipped == 1
    assert "503" in report.error


@pytest.mark.asyncio
async def test_a_spent_budget_skips_the_checks(fake):
    out, _, report = await decisions.check_themes(
        run(remaining=0.0), [theme("offline", ["offline 1", "consent screen"])], TEXT
    )
    assert fake == []
    assert out[0]["members"] == ["offline 1", "consent screen"]
    assert report.skipped == 2 and report.error == "budget"


@pytest.mark.asyncio
async def test_a_theme_of_unrelated_notes_keeps_only_its_first(fake):
    out, _, report = await decisions.check_themes(
        run(), [theme("onboarding", ["consent screen", "offline 1"])], TEXT
    )
    assert out[0]["members"] == ["consent screen"]
    assert out[1]["members"] == ["offline 1"]
    assert [r["ref"] for r in report.removed] == ["offline 1"]


@pytest.mark.asyncio
async def test_a_note_in_two_themes_is_asked_once_against_both(fake):
    await decisions.check_themes(
        run(),
        [
            theme("offline", ["offline 1", "offline 2"]),
            theme("sync", ["offline 1", "email blank 1"]),
        ],
        TEXT,
    )
    asked = [q for s, q in fake if s == "Note: offline 1"]
    assert len(asked) == 1
    assert {k for k in asked[0] if k.startswith("p")} == {"p0", "p1"}


@pytest.mark.asyncio
async def test_a_bug_pair_inside_a_bigger_theme_comes_out_together_and_is_held(fake):
    out, held, report = await decisions.check_themes(
        run(),
        [theme("team", ["offline 1", "offline 2", "email blank 1", "email blank 2"])],
        TEXT,
    )
    assert out[0]["members"] == ["offline 1", "offline 2"]
    assert out[0]["readsAsBug"] is False
    assert out[1]["members"] == ["email blank 1", "email blank 2"]
    assert out[1]["splitFrom"] == "team"
    assert held == {out[1]["key"]: True}


# --- 12-17: the duplicate check (P(same change), not cosine) ---


class StepRun(SimpleNamespace):
    def step(self, name, status, started, **extra):
        self.steps.append({"name": name, "status": status, **extra})


def step_run(remaining=1.0, decision_checks=True, opportunities=()):
    return StepRun(
        guard=Guard(remaining),
        request=SimpleNamespace(
            run_id="r1",
            decision_checks=decision_checks,
            opportunities=list(opportunities),
        ),
        steps=[],
    )


@pytest.fixture
def same_fake(monkeypatch):
    calls = []

    async def decide(state, questions, **kw):
        calls.append(questions)
        if "fails" in state:
            raise dm.DecisionError("OpenRouter answered 401")
        answers = {
            q: dm.Answer("noul", 0.92 if "same thing" in spec.instructions else 0.1)
            for q, spec in questions.items()
        }
        return dm.Decision("typesafe/jev-test", answers, 0.00002, 900, 30)

    monkeypatch.setattr(dm, "decide", decide)
    usage = []
    monkeypatch.setattr(
        decisions, "emit_llm_usage", lambda *a, **k: usage.append(k["metadata"])
    )
    return SimpleNamespace(calls=calls, usage=usage)


@pytest.mark.asyncio
async def test_same_change_asks_every_candidate_in_one_request(same_fake):
    r = step_run()
    ps = await decisions.same_change(
        r, "bulk", "Bulk invite", [("same thing", "x"), ("release notes", "y")]
    )
    assert ps == [0.92, 0.1]
    assert len(same_fake.calls) == 1 and len(same_fake.calls[0]) == 2
    assert r.guard.spent == pytest.approx(0.00002)
    assert same_fake.usage[0]["role"] == "duplicates"
    assert r.steps == [
        {
            "name": "duplicates:bulk",
            "status": "ok",
            "model": "typesafe/jev-test",
            "cost_usd": 0.00002,
            "checked": 2,
            "same": 1,
        }
    ]


@pytest.mark.asyncio
async def test_same_change_fails_open_and_says_so(same_fake):
    r = step_run()
    assert await decisions.same_change(r, "k", "fails", [("a", "b")]) is None
    assert r.steps[0]["status"] == "error" and "401" in r.steps[0]["error"]
    assert r.guard.spent == 0


@pytest.mark.asyncio
async def test_same_change_spends_nothing_once_the_cap_is_reached(same_fake):
    r = step_run(remaining=0.0)
    assert await decisions.same_change(r, "k", "x", [("a", "b")]) is None
    assert same_fake.calls == [] and r.steps[0]["status"] == "budget"


def opp(code, title):
    return SimpleNamespace(
        code=code,
        title=title,
        problem=title,
        stage="active",
        rejected_feedback=None,
        leader_user_id=None,
        worker_user_ids=[],
    )


async def _embed_far(texts):
    # Theme first; candidates in order of falling cosine; all far apart.
    return [[1.0, 0.0]] + [[1.0, 0.2 * (i + 1)] for i in range(len(texts) - 1)]


@pytest.mark.asyncio
async def test_a_far_candidate_the_model_calls_the_same_change_is_shown(same_fake):
    from app.core.product_hub.generator import drafter

    opps = [opp(f"OPP-{i}", f"unrelated {i}") for i in range(8)]
    opps[6] = opp("OPP-6", "the same thing")
    r = step_run(opportunities=opps)
    r.embed = _embed_far
    out = await drafter.similar_opportunities(
        r, {"title": "Bulk invite", "problem": "p"}, "bulk"
    )
    codes = {o["code"]: o["sameChange"] for o in out}
    # Cosine alone never shows OPP-6; the decision model does.
    assert codes["OPP-6"] == 0.92
    assert all(p == 0.1 for c, p in codes.items() if c != "OPP-6")


@pytest.mark.asyncio
async def test_without_decision_checks_nothing_carries_same_change(same_fake):
    from app.core.product_hub.generator import drafter

    r = step_run(decision_checks=False, opportunities=[opp("OPP-1", "the same thing")])
    r.embed = _embed_far
    out = await drafter.similar_opportunities(r, {"title": "t", "problem": "p"}, "k")
    assert same_fake.calls == []
    assert all(o["sameChange"] is None for o in out)
