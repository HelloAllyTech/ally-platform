"""Pieces 8 and 9 (12-18): the goal spec, the buckets and one-card candidates, on the
planted week through the fake gateway. The decision model is faked: it answers from
the theme's words, so the tests check what code does with its answers."""

from __future__ import annotations

from typing import Any, Dict, List

import pytest
from langgraph.store.memory import InMemoryStore

from app.core.debrief_graph.circuit import reset_model_circuits
from app.core.llm import decision as dm
from app.core.product_hub.generator import candidates as cand
from app.core.product_hub.generator import memory as mem
from app.core.product_hub.generator import researcher, runner
from app.core.product_hub.generator import runtime as runtime_module
from app.core.product_hub.generator.signals import WAITS
from tests.core.product_hub.generator_fakes import RuleModel, fake_same_change
from tests.core.product_hub.test_generator import run_week, submitted, week


@pytest.fixture(autouse=True)
def _circuits(monkeypatch):
    monkeypatch.setattr(
        "app.core.product_hub.generator.reviewer.same_change", fake_same_change
    )
    reset_model_circuits()
    yield
    reset_model_circuits()


@pytest.fixture
def usage(monkeypatch):
    rows: List[Dict[str, Any]] = []

    def capture(provider, model, task, tokens, **kw):
        rows.append({"provider": provider, "model": model, "task": task, **kw})

    monkeypatch.setattr(runtime_module, "emit_llm_usage", capture)
    monkeypatch.setattr("app.core.strategy_agent.guard.emit_llm_usage", capture)
    return rows


LANES = [
    {"id": "bet-field", "statement": "Counsellors in the field, even offline"},
    {"id": "measure-supervise", "statement": "Supervisors use Ally weekly"},
]
NON_GOALS = [{"id": "ng-games", "statement": "We won't gamify learning"}]


@pytest.fixture
def decide(monkeypatch):
    asked: List[str] = []

    async def fake(state, questions, **kw):
        asked.append(state)
        low = state.lower()
        answers: Dict[str, dm.Answer] = {}
        if "lane" in questions:
            pick = (
                "l0"
                if "offline" in low or "network" in low
                else "l1" if "team" in low else "none"
            )
            answers["lane"] = dm.Answer(
                "choice", 0.9, choice=pick, probabilities={pick: 0.9}
            )
        # The grouping checks ask through the same model: every note is "build"
        # and every pair one problem, so the namer's themes stand.
        if "kind" in questions:
            answers["kind"] = dm.Answer(
                "choice", 1.0, choice="build", probabilities={"build": 1.0}
            )
        for q in questions:
            if q.startswith("p"):
                answers[q] = dm.Answer("noul", 0.95)
            if q.startswith("ng"):
                answers[q] = dm.Answer("noul", 0.95 if "leaderboard" in low else 0.02)
        return dm.Decision("typesafe/jev-test", answers, 0.00001, 300, 20)

    monkeypatch.setattr(dm, "decide", fake)
    monkeypatch.setattr(cand, "emit_llm_usage", lambda *a, **k: None)
    return asked


def candidates_week(**over: Any) -> Dict[str, Any]:
    return week(
        mode="candidates",
        goalSpec={"lanes": LANES, "nonGoals": NON_GOALS},
        maxCandidates=15,
        **over,
    )


def test_quotas_add_up_and_follow_the_split():
    assert cand.quotas(20, {"lane": 0.6, "emerging": 0.3, "wildcard": 0.1}) == {
        "lane": 12,
        "emerging": 6,
        "wildcard": 2,
    }
    for n in range(0, 25):
        assert (
            sum(
                cand.quotas(n, {"lane": 0.6, "emerging": 0.3, "wildcard": 0.1}).values()
            )
            == n
        )


def test_an_empty_bucket_is_never_padded_its_places_go_to_the_next_best():
    pools = {
        "lane": [(5.0, "a"), (4.0, "b"), (3.0, "c")],
        "emerging": [],
        "wildcard": [(1.0, "w")],
    }
    chosen = cand.select(pools, 10, {"lane": 0.6, "emerging": 0.3, "wildcard": 0.1})
    # Ten places, four themes: all four, nothing invented.
    assert sorted(k for _, k in chosen) == ["a", "b", "c", "w"]
    chosen = cand.select(pools, 3, {"lane": 0.34, "emerging": 0.33, "wildcard": 0.33})
    # Quotas 1/1/1: lane's best, the wildcard, and emerging's empty place goes to the
    # next best of any bucket (b), never to padding.
    assert [k for _, k in chosen] == ["a", "w", "b"]


def test_evidence_line_counts_people_once_and_names_sources():
    signals = {
        "note:1": {
            "ref": "note:1",
            "source": "notes",
            "noteId": "1",
            "authorUserId": "7",
        },
        "note:2": {
            "ref": "note:2",
            "source": "notes",
            "noteId": "2",
            "authorUserId": "7",
        },
        "note:3": {
            "ref": "note:3",
            "source": "notes",
            "noteId": "3",
            "authorUserId": "8",
        },
        "sig:a": {"ref": "sig:a", "source": "issue_reports"},
        "sig:b": {"ref": "sig:b", "source": "issue_reports"},
        "sig:c": {"ref": "sig:c", "source": "org_usage"},
    }
    assert (
        cand.evidence_line(signals)
        == "3 notes from 2 people, 2 issue reports, 1 usage figure"
    )


def _sig(ref, source, text=""):
    return {"ref": ref, "source": source, "text": text}


def test_strategy_questions_and_shipped_work_are_not_opportunities():
    q = [_sig(f"q{i}", "strategy_questions") for i in range(4)]
    report = _sig("r", "issue_reports")
    assert "Strategy" in cand.not_a_problem(q)
    assert "Strategy" in cand.not_a_problem(q + [report])
    assert "shipped" in cand.not_a_problem([_sig("s", "shipped")])
    # They may still back a theme that rests on something else.
    assert cand.not_a_problem([q[0], report, _sig("n", "notes")]) is None
    assert cand.not_a_problem([_sig("s", "shipped"), report]) is None
    assert cand.not_a_problem([]) is None


def test_a_title_code_took_from_a_signal_is_raw():
    signals = {"a": _sig("a", "issue_reports", "[bug] " + "x" * 100)}
    assert cand.raw_title({"title": ("[bug] " + "x" * 100)[:80]}, signals)
    assert not cand.raw_title({"title": "Learners lose their place"}, signals)


def test_rank_counts_source_weights():
    s = {
        "sig:a": {"ref": "sig:a", "source": "web", "seenAt": "2020-01-01T00:00:00Z"},
        "sig:b": {
            "ref": "sig:b",
            "source": "bug_hunter",
            "seenAt": "2020-01-01T00:00:00Z",
        },
    }
    assert cand.rank_score(s, {}) == 2.0
    assert cand.rank_score(s, {"web": 0.25}) == 1.25


@pytest.mark.asyncio
async def test_weekly_run_proposes_candidates_by_bucket_and_drops_non_goals(
    usage, decide
):
    store = InMemoryStore()
    result, gw, _ = await run_week(store, candidates_week())
    assert result["status"] == "finished", result
    p = submitted(gw)
    assert p.drafts == []
    by_key = {c.theme_key: c for c in p.candidates}
    assert by_key, "the planted week has themes worth a look"
    # Non-goal: logged, never proposed.
    assert "leaderboard" not in by_key
    assert any(
        d.theme_key == "leaderboard" and "non-goal" in d.reason
        for d in p.report.dropped
    )
    # Lane themes name their lane; others say plainly they are outside strategy.
    assert by_key["offline"].bucket == "lane"
    assert by_key["offline"].lane_id == "bet-field"
    assert cand.OUTSIDE_STRATEGY not in by_key["offline"].labels
    for c in p.candidates:
        assert c.why and c.size and c.evidence
        assert c.signals, "every candidate lists its signals"
        if c.bucket != "lane":
            assert cand.OUTSIDE_STRATEGY in c.labels
    assert len(p.candidates) <= 15
    # Bucket, lane and score are in the report for learning.
    themes = {t["themeKey"]: t for t in p.report.themes}
    assert themes["offline"]["bucket"] == "lane"
    # Memory: proposed themes are candidates now.
    remembered = await mem.themes(store)
    assert remembered["offline"]["status"] == "candidate"


@pytest.mark.asyncio
async def test_owner_moves_win_and_out_drops_a_theme(usage, decide):
    result, gw, _ = await run_week(
        InMemoryStore(),
        candidates_week(themeBuckets={"offline": "out", "supervise": "emerging"}),
    )
    p = submitted(gw)
    keys = {c.theme_key: c for c in p.candidates}
    assert "offline" not in keys
    assert any(d.theme_key == "offline" for d in p.report.dropped)
    if "supervise" in keys:
        assert keys["supervise"].bucket == "emerging"


@pytest.mark.asyncio
async def test_without_the_decision_model_themes_are_proposed_unclassified(
    usage, monkeypatch
):
    async def down(state, questions, **kw):
        raise dm.DecisionError("no key")

    monkeypatch.setattr(dm, "decide", down)
    result, gw, _ = await run_week(InMemoryStore(), candidates_week())
    p = submitted(gw)
    assert p.candidates
    assert all(c.bucket != "lane" for c in p.candidates)
    assert p.report.inputs.get("unclassified")


@pytest.mark.asyncio
async def test_draft_candidates_drafts_only_what_it_is_sent(usage, decide, monkeypatch):
    from tests.core.product_hub import test_generator as g

    # A liked card's own run does no research, so the lookup has to happen in it.
    g.with_codebase(monkeypatch)
    store = InMemoryStore()
    _, gw, _ = await run_week(store, candidates_week())
    offline = next(c for c in submitted(gw).candidates if c.theme_key == "offline")
    body = week(
        mode="draft_candidates",
        notes=[],
        candidates=[
            {
                "draftId": "cand-1",
                "themeKey": "offline",
                "title": offline.title,
                "problem": offline.problem,
                "bucket": "lane",
                "laneId": "bet-field",
                "signals": [s.model_dump(by_alias=True) for s in offline.signals],
            }
        ],
    )
    result, gw2, _ = await run_week(store, body)
    assert result["status"] == "finished", result
    p = submitted(gw2)
    assert p.candidates == []
    assert [d.theme_key for d in p.drafts] == ["offline"]
    d = p.drafts[0]
    assert d.candidate_draft_id == "cand-1"
    assert d.bucket == "lane" and d.lane_id == "bet-field"
    cited = {r for c in d.claims for r in c.signal_refs}
    assert not [s for s in offline.signals if s.source == "codebase"]
    assert cited == {s.ref for s in offline.signals} | {g.EXISTS["ref"]}


@pytest.mark.asyncio
async def test_first_card_run_is_not_quiet_when_only_signals_are_new(usage, decide):
    """12-21 prod: the first weekly card run came after draft runs had seen every
    note, and was skipped as quiet with 148 signals it had never looked at. A card
    run is quiet only when no note, decision or signal is new."""
    import copy

    from tests.core.product_hub.test_generator import PACKED

    store = InMemoryStore()
    await run_week(store, week())  # a draft run: every note seen, signals not tracked
    calls = len(usage)
    first, _, _ = await run_week(
        store, candidates_week(runId="run-cards-1", signals=copy.deepcopy(PACKED))
    )
    assert first["status"] != "quiet", first
    assert len(usage) > calls, "the card run looked at the signals"
    assert set(await mem.seen_signals(store)) >= {s["sourceRef"] for s in PACKED}
    calls = len(usage)
    again, gw, _ = await run_week(
        store, candidates_week(runId="run-cards-2", signals=copy.deepcopy(PACKED))
    )
    assert again["status"] == "quiet"
    assert "nothing to propose" in submitted(gw).report.inputs["note"]
    assert len(usage) == calls
    newer = copy.deepcopy(PACKED) + [
        {**copy.deepcopy(PACKED[0]), "sourceRef": "shipped:new-thing"}
    ]
    third, _, _ = await run_week(
        store, candidates_week(runId="run-cards-3", signals=newer)
    )
    assert third["status"] != "quiet"


# --- 12-28: what one person raised ---------------------------------------------------


@pytest.mark.asyncio
async def test_one_persons_note_is_looked_into_once_and_proposed_once(usage, decide):
    store = InMemoryStore()
    # The agent's pick of what to research leaves them out, as on prod.
    result, gw, _ = await run_week(store, candidates_week(), RuleModel())
    p = submitted(gw)
    dark = next(c for c in p.candidates if c.theme_key == "darkmode")
    # Judged like any other idea, not as a weak extra.
    assert dark.bucket == "emerging"
    assert [s for s in result["steps"] if s["name"] == "research:darkmode"]
    assert "n-dark" in await mem.researched_notes(store)

    # The next run neither pays for it again nor writes its card a second time.
    result, gw, _ = await run_week(
        store, candidates_week(runId="run-2", freshLook=True), RuleModel()
    )
    p = submitted(gw)
    assert "darkmode" not in {c.theme_key for c in p.candidates}
    left = {d.theme_key: d.reason for d in p.report.dropped}
    assert left["darkmode"] == f"{WAITS}: it was proposed already"
    # Its note is told nothing new, least of all that it was turned down.
    assert "n-dark" not in {i for t in p.note_topics for i in t.note_ids}


@pytest.mark.asyncio
async def test_a_note_the_run_had_no_time_for_waits(usage, decide, monkeypatch):
    monkeypatch.setattr(runner, "RESEARCH_REST", 0)
    monkeypatch.setattr(researcher, "MAX_THEMES", 1)
    _, gw, _ = await run_week(InMemoryStore(), candidates_week(), RuleModel())
    p = submitted(gw)
    left = {d.theme_key: d.reason for d in p.report.dropped}
    assert left["darkmode"] == f"{WAITS}: not looked into yet"
    assert "darkmode" not in {c.theme_key for c in p.candidates}
