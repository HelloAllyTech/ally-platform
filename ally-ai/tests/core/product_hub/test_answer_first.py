"""Chunk 10q, answer first: research before every round, the settle plan in the
drafter's message and the run record, a round of cards, and a Google-only critic."""

from __future__ import annotations

from types import SimpleNamespace
from typing import Any, Dict, List

import pytest

from app.core.agent_parts.critic import independent_model
from app.core.product_hub.interview import (
    ask_node,
    drafter_message,
    grader_inputs,
    plan_log,
    research_keys,
)
from app.core.strategy_agent.schemas import RoleSpec


def role(model: str, backup: Any = None) -> RoleSpec:
    return RoleSpec(
        task_id="t",
        prompt_code="p",
        system="s",
        schema_name="x",
        answer_schema={"type": "object", "properties": {}},
        model=model,
        backup_model=backup,
        max_tokens=100,
    )


CONTEXT: Dict[str, Any] = {
    "idea": {"title": "Skills Store navigation", "words": "Finding a prompt is slow."},
    "piece": {"name": "Opportunity case"},
    "criteria": [
        {"key": "who_it_affects", "label": "Who", "check": "Names them."},
        {"key": "success_signal", "label": "Signal", "check": "A signal."},
        {"key": "strategic_fit", "label": "Goal", "check": "A bet."},
    ],
    "gaps": ["who_it_affects", "success_signal", "strategic_fit"],
    "researched": ["success_signal"],
    "unresearched": ["strategic_fit"],
    "plan": [
        {
            "key": "who_it_affects",
            "decision": "ask",
            "reason": "nothing found to propose",
            "confidence": None,
        },
        {
            "key": "success_signal",
            "decision": "confirm",
            "reason": "research found a candidate",
            "confidence": 0.7,
            "statement": "Time to find a prompt drops under a minute.",
            "source": "Analytics",
        },
    ],
    "linkedAnswers": [],
    "alsoSettles": [{"criterionKey": "strategic_fit", "also": "also Strategy fit"}],
    "catalog": {
        "roles": ["Counselor", "Admin"],
        "orgTypes": ["Crisis line"],
        "bets": [{"text": "Make authoring fast", "decided": True}],
    },
    "batch": {"questions": 3, "confirms": 3},
    "research": [
        {
            "criterionKey": "success_signal",
            "outcome": "partly",
            "confidence": 0.7,
            "sourceLabel": "Analytics",
            "text": "Median 5 min.",
        }
    ],
}


def test_research_runs_on_every_pass_over_what_is_still_unresearched():
    assert research_keys(CONTEXT, deep=True) == ["who_it_affects", "strategic_fit"]
    assert research_keys(CONTEXT, deep=False) == ["strategic_fit"]
    assert research_keys({**CONTEXT, "unresearched": []}, deep=False) == []


def test_the_drafter_reads_the_plan_the_catalog_and_the_bets():
    msg = drafter_message(CONTEXT)
    assert "plan: confirm (one tap)" in msg
    assert "Time to find a prompt drops under a minute." in msg
    assert "plan: ask, with 2-5 options and one recommended" in msg
    assert "Ally's roles: Counselor, Admin" in msg
    assert "Bet (decided): Make authoring fast" in msg
    assert "strategic_fit: also Strategy fit" in msg
    assert "confidence 0.70" in msg
    assert "at most 3 questions plus 3 confirm cards" in msg


def test_the_run_record_keeps_every_decision_but_never_the_statement():
    log = plan_log(CONTEXT)
    assert [(x["key"], x["decision"]) for x in log] == [
        ("who_it_affects", "ask"),
        ("success_signal", "confirm"),
    ]
    assert all("statement" not in x for x in log)


def test_the_critic_is_independent_by_model_on_one_provider():
    critic = role("gemini-2.5-flash", "gemini-3-flash-preview")
    drafter = role("gemini-3-flash-preview")
    out = independent_model(critic, drafter)
    assert out.model == "gemini-2.5-flash" and out.backup_model is None
    assert independent_model(role("gemini-3-flash-preview"), drafter) is None


def test_the_idea_is_its_owners_answer_for_an_answer_check():
    # The 12-10 e2e asked the owner to repeat what their idea already said.
    c = {
        "criteria": [
            {
                "key": "pain_or_gain",
                "label": "Names a real pain",
                "check": "A hurt to remove.",
                "evidenceRule": "answer",
            }
        ],
        "sources": [{"id": "idea:1", "kind": "answer", "text": "It's too hard."}],
    }
    rubric = grader_inputs(c, ["pain_or_gain"])["rubric"]
    assert "(evidence: answer)" not in rubric
    assert "The idea, in its owner's words, is their answer" in rubric
    assert "do not ask the owner to repeat themselves" in rubric


def test_the_critic_survives_sharing_the_drafters_backup():
    # The Hub's roles: drafter 3-flash with a 2.5-flash backup, critic 2.5-flash twice.
    drafter = role("gemini-3-flash-preview", "gemini-2.5-flash")
    out = independent_model(role("gemini-2.5-flash", "gemini-2.5-flash"), drafter)
    assert out is not None and out.model == "gemini-2.5-flash"


class RoundGateway:
    """ally-be's round rules, trimmed: 3 questions and 3 confirms, a card a check."""

    def __init__(self) -> None:
        self.asked: List[Dict[str, Any]] = []

    async def call(self, tool: str, body: Dict[str, Any], call_id: str = "") -> Any:
        assert tool == "hub_ask_question"
        confirm = bool(body.get("confirms"))
        same = [q for q in self.asked if bool(q.get("confirms")) == confirm]
        if len(same) >= 3:
            return {"refused": "batch_full"}
        self.asked.append(body)
        return {
            "ok": True,
            "questionId": f"q{len(self.asked)}",
            "format": "confirm" if confirm else "pick_one",
        }


def _runtime(gw: RoundGateway, settings: Dict[str, Any]):
    ctx = SimpleNamespace(
        request=SimpleNamespace(run_id="run-1"),
        gateway=gw,
        setting=lambda k, d: settings.get(k, d),
    )
    return SimpleNamespace(context=ctx)


def _draft(key: str, confirms: bool = False) -> Dict[str, Any]:
    return {
        "criterionKeys": [key],
        "text": f"About {key}?",
        "why": "w",
        "format": "pick_one",
        "options": [{"label": "A", "recommended": True}, {"label": "B"}],
        "multi": False,
        **({"confirms": True, "researchNote": "It is so."} if confirms else {}),
    }


@pytest.mark.asyncio
async def test_a_round_asks_up_to_three_questions_and_the_confirms():
    gw = RoundGateway()
    bench = [
        _draft("a"),
        _draft("b"),
        _draft("a"),  # a second card on a served check is not tried
        _draft("c", confirms=True),
        _draft("d"),
        _draft("e"),  # a fourth question is past the round
    ]
    out = await ask_node(
        {"bench": bench},
        _runtime(gw, {"batch_questions": 3, "batch_confirms": 3}),
    )
    assert [q["criterionKeys"][0] for q in gw.asked] == ["a", "b", "c", "d"]
    assert out["asked"] == "q1" and out["asked_all"] == ["q1", "q2", "q3", "q4"]
    assert gw.asked[0]["options"][0]["recommended"] is True
    assert out["steps"][0]["log"][0]["question"] == 3


@pytest.mark.asyncio
async def test_without_round_settings_one_card_is_asked_as_before():
    gw = RoundGateway()
    out = await ask_node({"bench": [_draft("a"), _draft("b")]}, _runtime(gw, {}))
    assert len(gw.asked) == 1 and out["asked"] == "q1"
