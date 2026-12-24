"""12-23: a plan saved from Claude Code arrives as its author's note, marked. It is
treated as a note in every way but one: it meets the evidence bar by itself (ally-be's
gate holds the same rule). On the planted week, through the fake gateway."""

from __future__ import annotations

from typing import Any, Dict, List

import pytest
from langgraph.store.memory import InMemoryStore

from app.core.debrief_graph.circuit import reset_model_circuits
from app.core.llm import decision as dm
from app.core.product_hub.generator import candidates as cand
from app.core.product_hub.generator import runtime as runtime_module
from app.core.product_hub.generator.schemas import EvidenceBar, NoteIn
from app.core.product_hub.generator.signals import (
    bar_counts,
    bar_needs,
    is_plan,
    meets_bar,
    note_signal,
    rests_on_a_plan,
)
from app.core.product_hub.generator.submit import SIGNAL_FIELDS
from tests.core.product_hub.generator_fakes import fake_same_change
from tests.core.product_hub.test_generator import run_week, submitted, week

BAR = EvidenceBar(min_signals=2, min_person_notes=1)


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


def _note(plan: bool = False, source: str = "person", note_id: str = "n1") -> NoteIn:
    return NoteIn.model_validate(
        {
            "id": note_id,
            "source": source,
            "authorUserId": "u-1",
            "authorName": "Asha",
            "body": "Trainers see who is stuck\n\nA mark on the cohort list.",
            "createdAt": "2026-12-23T09:00:00Z",
            **({"plan": True} if plan else {}),
        }
    )


def week_with_plan(note_id: str = "n-dark", **over: Any) -> Dict[str, Any]:
    body = week(**over)
    for n in body["notes"]:
        if n["id"] == note_id:
            n["plan"] = True
    return body


def test_a_saved_plan_meets_the_bar_alone_and_a_note_does_not():
    plan, note = note_signal(_note(plan=True)), note_signal(_note())
    assert is_plan(plan) and not is_plan(note)
    assert meets_bar([note], BAR) == "1 more signal from another person or source"
    assert meets_bar([plan], BAR) is None
    # It is still one note from one person: the counts say what is behind it.
    assert bar_counts([plan]) == {"signals": 1, "personNotes": 1, "sources": 1}
    assert rests_on_a_plan([plan], BAR)
    # With a second person behind it, the plan is no longer what carries it.
    other = {**note_signal(_note(note_id="n2")), "authorUserId": "u-2"}
    assert meets_bar([plan, other], BAR) is None
    assert not rests_on_a_plan([plan, other], BAR)
    assert not rests_on_a_plan([note, other], BAR)


def test_a_saved_plan_is_never_told_it_waits_for_more_evidence():
    # 12-24: a note's page says what the bar still asks for. A plan asks for nothing.
    plan, note = note_signal(_note(plan=True)), note_signal(_note())
    assert bar_needs([note], BAR) == {"notes": 0, "signals": 1}
    assert bar_needs([plan], BAR) == {"notes": 0, "signals": 0}


def test_only_a_persons_note_can_be_a_plan_and_the_mark_is_never_sent_back():
    # ally-be marks its own notes: a PM Agent note carrying the flag is not a plan.
    agent = note_signal(_note(plan=True, source="pm_agent"))
    assert "plan" not in agent and not is_plan(agent)
    assert meets_bar([agent], BAR) is not None
    # An older ally-be sends no flag: a note, as before.
    assert "plan" not in note_signal(_note())
    assert "plan" not in SIGNAL_FIELDS


def test_the_evidence_line_names_a_saved_plan():
    plan = note_signal(_note(plan=True))
    other = {**note_signal(_note(note_id="n2")), "authorUserId": "u-2"}
    assert cand.evidence_line({plan["ref"]: plan}) == "1 saved plan"
    assert (
        cand.evidence_line({plan["ref"]: plan, other["ref"]: other})
        == "1 saved plan, 1 note from 1 person"
    )


@pytest.mark.asyncio
async def test_one_saved_plan_is_drafted_and_one_note_is_not(usage):
    # Dark mode is one note from one person: under the bar on the planted week.
    _, gw, _ = await run_week(InMemoryStore(), week())
    p = submitted(gw)
    assert "darkmode" not in {d.theme_key for d in p.drafts}
    assert "darkmode" in {b["themeKey"] for b in p.report.below_bar}

    # The same words saved as a plan: drafted, citing only that note.
    _, gw, _ = await run_week(InMemoryStore(), week_with_plan())
    p = submitted(gw)
    drafts = {d.theme_key: d for d in p.drafts}
    assert "darkmode" in drafts, (set(drafts), p.report)
    assert [s.note_id for s in drafts["darkmode"].signals] == ["n-dark"]
    assert "darkmode" not in {b["themeKey"] for b in p.report.below_bar}
    # One person repeating themselves in notes is still one note: calendar stays out.
    assert "calendar" not in drafts
    assert gw.failures == []


@pytest.mark.asyncio
async def test_a_plan_only_candidate_says_it_rests_on_one_plan(usage, monkeypatch):
    async def fake(state, questions, **kw):
        answers: Dict[str, dm.Answer] = {}
        if "lane" in questions:
            answers["lane"] = dm.Answer(
                "choice", 0.9, choice="none", probabilities={"none": 0.9}
            )
        if "kind" in questions:
            answers["kind"] = dm.Answer(
                "choice", 1.0, choice="build", probabilities={"build": 1.0}
            )
        for q in questions:
            if q.startswith("p"):
                answers[q] = dm.Answer("noul", 0.95)
            if q.startswith("ng"):
                answers[q] = dm.Answer("noul", 0.02)
        return dm.Decision("typesafe/jev-test", answers, 0.00001, 300, 20)

    monkeypatch.setattr(dm, "decide", fake)
    monkeypatch.setattr(cand, "emit_llm_usage", lambda *a, **k: None)
    _, gw, _ = await run_week(
        InMemoryStore(),
        week_with_plan(mode="candidates", goalSpec={}, maxCandidates=15),
    )
    by_key = {c.theme_key: c for c in submitted(gw).candidates}
    assert "darkmode" in by_key, set(by_key)
    card = by_key["darkmode"]
    # Over the bar, so not a wildcard; and the card says how much is behind it.
    assert card.bucket == "emerging"
    assert cand.ONE_PLAN in card.labels
    assert card.evidence == "1 saved plan"
    # A theme several people raised never carries the label.
    assert cand.ONE_PLAN not in by_key["offline"].labels
