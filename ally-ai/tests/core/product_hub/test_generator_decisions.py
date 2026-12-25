"""12-17: decision-model checks on the Hub agent's themes (lumping, bugs)."""

from types import SimpleNamespace

import pytest
from langgraph.store.memory import InMemoryStore

from app.core.llm import decision as dm
from app.core.product_hub.generator import decisions, memory
from app.core.product_hub.generator.grouping import singles_of
from app.core.product_hub.generator.schemas import GeneratorRunRequest
from app.core.product_hub.generator.signals import input_signals


class Guard:
    def __init__(self, remaining=1.0):
        self.remaining_usd = remaining
        self.spent = 0.0

    def charge(self, usd):
        self.spent += usd
        return True


#: What a bug and an idea are, as Settings has them.
WORDS = {
    "bug": {"is": "Broken now.", "isNot": "Something that doesn't exist yet."},
    "idea": {"is": "Worth changing.", "isNot": "A decision to build it."},
}


def run(remaining=1.0, words=None):
    return SimpleNamespace(
        guard=Guard(remaining),
        request=GeneratorRunRequest(
            run_id="r1",
            run_token="t",
            gateway_url="http://hub.test",
            budget_usd=1,
            definition_words=words or {},
        ),
        steps=[],
        single_kinds={},
        single_kinds_read={},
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
        if state.startswith("Notes:"):
            notes = [x[2:] for x in state.split("\n")[1:]]
            bug = sum(BUG.get(n, 0) for n in notes) / len(notes)
            kind = dm.Answer(
                "choice",
                max(bug, 1 - bug),
                choice="bug" if bug >= 0.5 else "idea",
                probabilities={"bug": bug, "idea": 1 - bug},
            )
            return dm.Decision("typesafe/jev-test", {"kind": kind}, 0.00001, 300, 20)
        text = state.removeprefix("Note: ")
        if text == "fails":
            raise dm.DecisionError("OpenRouter answered 503")
        answers = {}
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
    # Three notes, then the two groups they made.
    assert r.guard.spent == pytest.approx(0.00005)


@pytest.mark.asyncio
async def test_a_theme_of_bugs_is_held_for_bug_hunter(fake):
    out, held, report = await decisions.check_themes(
        run(), [theme("email", ["email blank 1", "email blank 2"])], TEXT
    )
    assert held == {"email": True}
    assert out[0]["readsAsBug"] is True
    assert report.bug_themes == ["email"]


@pytest.mark.asyncio
async def test_a_single_that_is_not_a_persons_or_agents_note_is_not_asked(fake):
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
    assert "kind" not in asked[0]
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


def kind_asked(calls):
    return [q["kind"] for s, q in calls if s.startswith("Notes:")]


@pytest.mark.asyncio
async def test_what_a_bug_is_comes_from_settings(fake):
    await decisions.check_themes(
        run(words=WORDS), [theme("email", ["email blank 1", "email blank 2"])], TEXT
    )
    [q] = kind_asked(fake)
    assert q.criteria["bug"] == (
        "Broken now. It is not: Something that doesn't exist yet."
    )
    assert q.criteria["idea"].startswith("Worth changing.")
    assert "defect" not in str(q.criteria)


@pytest.mark.asyncio
async def test_a_run_without_definitions_keeps_the_old_wording(fake):
    await decisions.check_themes(
        run(), [theme("email", ["email blank 1", "email blank 2"])], TEXT
    )
    assert kind_asked(fake)[0].criteria == decisions.KINDS


@pytest.mark.asyncio
async def test_one_note_that_reads_as_a_bug_no_longer_holds_an_idea(fake, monkeypatch):
    # The live case: "isn't available in the app yet" next to "doesn't open".
    monkeypatch.setitem(BUG, "not there yet", 0.03)
    monkeypatch.setitem(BUG, "does not open", 0.99)
    monkeypatch.setitem(SAME, frozenset({"not there yet", "does not open"}), 0.9)
    out, held, report = await decisions.check_themes(
        run(words=WORDS),
        [theme("mobile", ["not there yet", "does not open"])],
        {r: r for r in BUG},
    )
    assert held == {} and out[0]["readsAsBug"] is False
    assert report.kinds == [{"notes": ["not there yet", "does not open"], "bug": 0.51}]


@pytest.mark.asyncio
async def test_a_persons_answer_beats_the_model(fake):
    email = theme("email", ["email blank 1", "email blank 2"])
    _, held, _ = await decisions.check_themes(
        run(), [email], TEXT, {"email blank 1": "not_bug"}
    )
    assert held == {}
    _, held, _ = await decisions.check_themes(
        run(),
        [theme("offline", ["offline 1", "offline 2"]), theme("solo", ["fails"])],
        TEXT,
        {"offline 1": "bug", "fails": "bug"},
    )
    assert held == {"offline": True, "solo": True}
    assert kind_asked(fake) == []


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


def opp(code, title, stage="active", rejected_feedback=None):
    return SimpleNamespace(
        code=code,
        title=title,
        problem=title,
        stage=stage,
        rejected_feedback=rejected_feedback,
        released_at=None,
    )


@pytest.mark.asyncio
async def test_every_opportunity_is_asked_32_to_a_request(same_fake):
    r = step_run()
    cands = [(f"unrelated {i}", "") for i in range(40)]
    cands[37] = ("the same thing", "")
    ps = await decisions.same_change(r, "k", "Bulk invite", cands)
    assert [len(q) for q in same_fake.calls] == [32, 8]
    assert ps[37] == 0.92 and len(ps) == 40
    # One usage row and one step for the whole check.
    assert len(same_fake.usage) == 1
    assert r.steps[0]["checked"] == 40 and r.steps[0]["same"] == 1
    assert r.guard.spent == pytest.approx(0.00004)


@pytest.mark.asyncio
async def test_a_partly_failed_check_is_skipped_not_half_used(monkeypatch, same_fake):
    calls = {"n": 0}

    async def decide(state, questions, **kw):
        calls["n"] += 1
        if calls["n"] == 2:
            raise dm.DecisionError("OpenRouter answered 503")
        return dm.Decision(
            "typesafe/jev-test",
            {q: dm.Answer("noul", 0.1) for q in questions},
            0.00002,
            900,
            30,
        )

    monkeypatch.setattr(dm, "decide", decide)
    r = step_run()
    ps = await decisions.same_change(r, "k", "x", [("a", "")] * 40)
    assert ps is None
    assert r.steps[0]["status"] == "error" and "503" in r.steps[0]["error"]
    # What the answered request cost is still charged.
    assert r.guard.spent == pytest.approx(0.00002)


@pytest.mark.asyncio
async def test_the_reviewer_lists_likely_duplicates_most_likely_first(same_fake):
    from app.core.product_hub.generator import reviewer

    opps = [opp("OPP-1", "release notes"), opp("OPP-2", "the same thing")]
    r = step_run(opportunities=opps)
    out = await reviewer.duplicates_of(
        r, "bulk", {"title": "Bulk invite", "summary": "s"}
    )
    # Only the likely one is listed (0.1 is under SAME_CHANGE_SHOWN).
    assert [(o["code"], o["sameChange"]) for o in out] == [("OPP-2", 0.92)]


@pytest.mark.asyncio
async def test_no_answer_means_no_listed_duplicates(same_fake):
    from app.core.product_hub.generator import reviewer

    r = step_run(opportunities=[opp("OPP-1", "the same thing")])
    out = await reviewer.duplicates_of(r, "k", {"title": "fails", "summary": ""})
    assert out == []


# --- 12-25: a note someone said is not a bug is looked at again, once ---


def test_a_note_said_not_to_be_a_bug_counts_as_new_once():
    notes = [
        SimpleNamespace(id="a", bug_answer=None),
        SimpleNamespace(id="b", bug_answer="not_bug"),
        SimpleNamespace(id="c", bug_answer="bug"),
    ]
    assert memory.note_keys(notes) == ["a", "b", "c", "b:not_bug"]


# --- 12-25: a bug one person noticed ---


@pytest.mark.asyncio
async def test_a_note_alone_is_read_once_and_remembered(fake):
    r = run(words=WORDS)
    themes = [theme("mail", ["email blank 1"]), theme("off", ["offline 1"])]
    singles = {"email blank 1": "n1", "offline 1": "n2"}
    out, held, _ = await decisions.check_themes(r, themes, TEXT, None, singles)
    assert held == {"mail": True}
    assert [t["readsAsBug"] for t in out] == [True, False]
    assert r.single_kinds_read == {"n1": 0.99, "n2": 0.05}
    assert len(fake) == 2

    later = run(words=WORDS)
    later.single_kinds = r.single_kinds_read
    _, held, _ = await decisions.check_themes(later, themes, TEXT, None, singles)
    assert held == {"mail": True}
    assert len(fake) == 2  # nothing asked, nothing paid
    assert later.single_kinds_read == {} and later.guard.spent == 0


@pytest.mark.asyncio
async def test_a_persons_answer_about_one_note_beats_what_was_read(fake):
    r = run(words=WORDS)
    r.single_kinds = {"n1": 0.99}
    _, held, _ = await decisions.check_themes(
        r,
        [theme("mail", ["email blank 1"])],
        TEXT,
        {"email blank 1": "not_bug"},
        {"email blank 1": "n1"},
    )
    assert held == {} and fake == []


@pytest.mark.asyncio
async def test_a_group_is_read_as_a_group_whatever_its_notes_read_alone(fake):
    r = run(words=WORDS)
    r.single_kinds = {"n1": 0.0, "n2": 0.0}
    _, held, _ = await decisions.check_themes(
        r,
        [theme("mail", ["email blank 1", "email blank 2"])],
        TEXT,
        None,
        {"email blank 1": "n1", "email blank 2": "n2"},
    )
    assert held == {"mail": True}
    assert r.single_kinds_read == {}


@pytest.mark.asyncio
async def test_a_failed_reading_is_not_remembered(monkeypatch, fake):
    async def down(*a, **k):
        raise dm.DecisionError("503")

    monkeypatch.setattr(dm, "decide", down)
    r = run(words=WORDS)
    _, held, report = await decisions.check_themes(
        r,
        [theme("mail", ["email blank 1"])],
        TEXT,
        None,
        {"email blank 1": "n1"},
    )
    assert held == {} and r.single_kinds_read == {} and report.error == "503"


@pytest.mark.asyncio
async def test_what_was_read_is_forgotten_when_settings_words_change():
    store = InMemoryStore()
    before = decisions.words_key(run(words=WORDS).request)
    changed = {**WORDS, "note": {"is": "Something noticed.", "isNot": ""}}
    after = decisions.words_key(run(words=changed).request)
    assert before != after
    await memory.put_single_kinds(store, before, {"n1": 0.9})
    await memory.put_single_kinds(store, before, {"n2": 0.1})
    assert await memory.single_kinds(store, before) == {"n1": 0.9, "n2": 0.1}
    assert await memory.single_kinds(store, after) == {}
    await memory.put_single_kinds(store, after, {"n1": 0.2})
    assert await memory.single_kinds(store, after) == {"n1": 0.2}


def test_only_notes_nobody_has_taken_further_are_read_alone():
    note = dict(body="b", createdAt="2026-12-25T00:00:00Z")
    req = GeneratorRunRequest(
        run_id="r1",
        run_token="t",
        budget_usd=1,
        notes=[
            dict(id="mine", source="person", **note),
            dict(id="agent", source="pm_agent", **note),
            dict(id="plan", source="person", plan=True, **note),
            dict(id="used", source="person", takenUp=True, **note),
            dict(id="idea", source="roadmap_ideas", **note),
        ],
    )
    signals = input_signals(req)
    assert set(singles_of(req, signals).values()) == {"mine", "agent"}
