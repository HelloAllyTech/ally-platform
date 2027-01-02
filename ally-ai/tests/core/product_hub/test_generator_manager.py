"""The product manager's run: strategy, goal reviews, choice, and what is handed on."""

from __future__ import annotations

import copy
import json
from typing import Any, Dict, List

import pytest
from langchain_core.messages import ToolMessage
from langgraph.store.memory import InMemoryStore
from pydantic import Field

from app.core.product_hub.generator.manager import clean_strategy, spoken
from app.core.product_hub.generator.manager_skills import GOALS_MAX
from tests.core.product_hub.generator_fakes import RuleModel, _ai, _payload
from tests.core.product_hub.test_generator import (
    run_week,
    submitted,
    week,
    with_codebase,
)

UUIDS = [f"{i}1111111-1111-4111-8111-111111111111" for i in range(1, 7)]
STATEMENTS = [
    {"id": f"statement-{i}", "section": "Bets", "status": "decided", "says": f"Bet {i}"}
    for i in range(1, 4)
]


def metric(n: int, **over: Any) -> Dict[str, Any]:
    base = {"id": UUIDS[n], "name": f"Goal {n}", "unit": "%", "direction": "up"}
    return {**base, "value": 10, **over}


class ManagerModel(RuleModel):
    """Writes a strategy, reviews each goal with what its desks return, and chooses."""

    good: str = "yes"
    goals: List[str] = Field(default_factory=lambda: UUIDS[:2])
    chosen: List[int] = Field(default_factory=lambda: [2, 2, 99, 1])
    hurry: bool = False
    down: bool = False

    def _answer(self, messages):
        b = set(self.bound)
        if b & {"submit_strategy", "submit_reading", "submit_review", "submit_choice"}:
            for tool in b:
                said = str(messages[-1].content)
                self.asked.setdefault(tool, []).append(said)
        if "submit_strategy" in b:
            if self.down:
                raise RuntimeError("the model is down")
            args: Dict[str, Any] = {
                "challenge": "People start and stop.",
                "approach": "Bring them back.",
                "goals": [
                    {"measureId": g, "why": "It counts.", "leadsTo": "More."}
                    for g in self.goals
                ],
                "limits": ["No leaderboards."],
                "notNow": [],
                "conflicts": [
                    {
                        "statementIds": ["s1", "s3", "s99"],
                        "pullsApart": "Two first customers.",
                        "readingForNow": "The first.",
                        "question": "Which one?",
                        "answers": ["One", "Two"],
                    },
                    {"statementIds": ["s2"], "question": "Alone?"},
                ],
                "changed": "",
            }
            return _ai(calls=[{"name": "submit_strategy", "args": args}])
        if "submit_reading" in b:
            args = {"rulesOut": "Ads.", "weakest": "Goals.", "good": self.good}
            args["fix"] = "Say who comes first."
            return _ai(calls=[{"name": "submit_reading", "args": args}])
        if "submit_review" in b:
            return self._review(messages)
        if "submit_choice" in b:
            p = _payload(messages)
            args = {
                "judged": [],
                "plan": "Together they bring people back.",
                "chosen": [
                    {"opportunity": n, "brief": f"Start at {n}.", "why": "Largest."}
                    for n in self.chosen
                ],
                "tasks": [{"what": "Count it.", "why": "W.", "unblocks": "Goal 1"}],
                "learned": [{"what": "They stop early.", "suggest": "Look there."}],
            }
            assert p["opportunities"]
            return _ai(calls=[{"name": "submit_choice", "args": args}])
        return super()._answer(messages)

    def _review(self, messages):
        said = [
            json.loads(str(m.content)) for m in messages if isinstance(m, ToolMessage)
        ]
        refs = [r for s in said for a in s.get("answers") or [] for r in a["refs"]]
        if not said and not self.hurry:
            ask = {"questions": ["How many get past each step?"]}
            return _ai(
                calls=[
                    {"name": "research", "args": {"desk": d, **ask}}
                    for d in ("analytics", "code", "web")
                ]
            )
        if len(said) == 3:
            ask = {"desk": "analytics", "questions": ["Who stops at the weakest one?"]}
            return _ai(calls=[{"name": "research", "args": ask}])
        opportunity = {
            "title": "Know what to do next",
            "who": "Forty people a month",
            "need": "They finish and see nothing to do.",
            "cause": "The page ends.",
            "way": "Plan the next one with them.",
            "effect": "40 x 1/4 = 10",
            "effort": "small",
            "riskiest": "They want to.",
            "against": "They may be busy.",
            "answers": [1, 999],
            "refs": [*refs, "invented"],
        }
        args = {
            "today": "10%",
            "steps": [],
            "weakest": "Coming back.",
            "causes": [],
            "opportunities": [opportunity, {**opportunity, "refs": ["invented"]}],
            "repairs": [],
            "unknown": [],
        }
        return _ai(calls=[{"name": "submit_review", "args": args}])

    def bind_tools(self, tools, **kwargs):
        clone = super().bind_tools(tools, **kwargs)
        clone.goals, clone.chosen = self.goals, self.chosen
        return clone


async def manage(model=None, **over):
    body = week(
        mode="candidates",
        metrics=[metric(0), metric(1)],
        manage={"statements": copy.deepcopy(STATEMENTS), "room": 2},
        budgetUsd=10,
        **over,
    )
    result, gw, model = await run_week(InMemoryStore(), body, model or ManagerModel())
    return submitted(gw), result, model, body


@pytest.mark.asyncio
async def test_a_run_goes_from_the_strategy_to_opportunities_with_their_facts(
    monkeypatch,
):
    with_codebase(monkeypatch)
    p, result, model, body = await manage()
    assert result["status"] == "finished", result
    assert p.drafts == [] and len(p.candidates) == 2, p.report.plan
    first, second = p.candidates
    # In the plan's order; a number chosen twice or that isn't there is left out.
    assert first.opportunity.measure_id == UUIDS[1]
    assert second.opportunity.measure_id == UUIDS[0]
    assert first.score > second.score
    assert first.opportunity.brief == "Start at 2."
    refs = {s.ref for s in first.signals}
    assert refs and "invented" not in refs and "made-up" not in refs
    # The person who asked for it is behind it.
    assert body["notes"][0]["id"] in {s.note_id for s in first.signals}
    plan = p.report.plan
    assert [g["measureId"] for g in plan["strategy"]["goals"]] == UUIDS[:2]
    # Conflicts name the owner's own statements; one alone is no conflict.
    [conflict] = plan["strategy"]["conflicts"]
    assert conflict["statementIds"] == ["statement-1", "statement-3"]
    assert plan["tasks"] and plan["learned"] and len(plan["reviews"]) == 2
    # What the code says is there already is read before one is chosen.
    assert "alreadyThere" in model.asked["submit_choice"][0]
    # Only what rests on a desk's fact is an opportunity.
    assert all(len(r["opportunities"]) == 1 for r in plan["reviews"])


@pytest.mark.asyncio
async def test_a_strategy_its_critic_refuses_is_mended_once(monkeypatch):
    with_codebase(monkeypatch)
    _, _, model, _ = await manage(ManagerModel(good="no"))
    assert len(model.asked["submit_strategy"]) == 2
    assert "Say who comes first." in model.asked["submit_strategy"][1]
    assert len(model.asked["submit_reading"]) == 1


@pytest.mark.asyncio
async def test_a_review_asks_before_it_concludes(monkeypatch):
    with_codebase(monkeypatch)
    _, _, model, _ = await manage(ManagerModel(hurry=True))
    assert any("Too early." in x for x in model.asked["submit_review"])


@pytest.mark.asyncio
async def test_the_last_strategy_and_what_was_learned_are_read():
    model = ManagerModel()
    body = week(
        mode="candidates",
        metrics=[metric(0)],
        manage={
            "statements": STATEMENTS,
            "last": {"challenge": "The one from before."},
            "learned": [{"what": "They stop early."}],
            "tried": [
                {"title": "Tell them", "became": "dropped", "goal": UUIDS[0]},
                {"title": "Elsewhere", "became": "dropped", "goal": UUIDS[1]},
            ],
        },
    )
    await run_week(InMemoryStore(), body, model)
    [asked, *_] = model.asked["submit_strategy"]
    assert "The one from before." in asked and "They stop early." in asked
    # A review reads what was tried for its own goal; the choice reads all of it.
    review, choice = model.asked["submit_review"][0], model.asked["submit_choice"][0]
    assert "Tell them" in review and "Elsewhere" not in review
    assert "Tell them" in choice and "Elsewhere" in choice


@pytest.mark.asyncio
async def test_without_a_strategy_nothing_is_proposed():
    p, _, _, _ = await manage(ManagerModel(goals=["not-a-metric"]))
    assert p.candidates == [] and p.drafts == [] and p.report.plan is None


def test_goals_are_counted_metrics_and_at_most_one_is_not_yet():
    given = [metric(i, value=None if i in (1, 2) else 10) for i in range(6)]
    value = {"goals": [{"measureId": m["id"]} for m in [given[0], *given]]}
    kept = clean_strategy(value, {m["id"]: m for m in given}, [])
    ids = [g["measure"]["id"] for g in kept["goals"]]
    assert ids == [UUIDS[0], UUIDS[1], UUIDS[3], UUIDS[4]] and len(ids) == GOALS_MAX


def test_the_owner_reads_words_and_not_numbers():
    said = spoken(
        {"why": "Statement s24 wins over s99.", "statementIds": ["s24"]},
        {"s24": "Sales comes first"},
        r"\b(s\d+)\b",
    )
    assert said == {
        "why": "Statement “Sales comes first” wins over s99.",
        "statementIds": ["s24"],
    }
    titles = {"1": "Start at once", "12": "Come back"}
    pattern = r"(?i)\bopportunity #?(\d+)\b"
    assert spoken(["Opportunity 12 first"], titles, pattern) == ["“Come back” first"]
