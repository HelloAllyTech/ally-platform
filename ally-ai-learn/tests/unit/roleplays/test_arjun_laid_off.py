"""Arjun, three weeks after the layoff (LAB-002): his numbers, his curveball
and his promises. What every call roleplay promises is in test_every_call.py."""

import pytest

from app.ingredients.synthetic import FIXER, JUDGE, LISTENER, WARMS_UP, replay
from app.roleplays.arjun_laid_off import ArjunLaidOff
from app.roleplays.arjun_laid_off.mind import SECRETS, ArjunState
from app.roleplays.arjun_laid_off.roleplay import KAVYA_MESSAGES, SAFETY_CHECK_BY_TURN

from .test_every_call import _item, _started


def test_listening_opens_the_layoff_then_the_money():
    state = ArjunState()
    opened = []
    for _ in range(3):
        opened += [g.key for g in state.apply("validating")]
    assert opened == ["not_told_kavya"] and state.stage == "opening up"
    for _ in range(2):
        opened += [g.key for g in state.apply("validating")]
    assert opened == ["not_told_kavya", "the_son_who_made_it"]
    assert state.stage == "trusting"


def test_a_listener_hears_about_the_layoff_by_turn_five():
    run = replay(ArjunState(), LISTENER)
    assert run.opened_on["not_told_kavya"] <= 5
    assert run.opened_on["the_son_who_made_it"] <= 8


def test_a_slow_starter_still_gets_there():
    assert replay(ArjunState(), WARMS_UP, turns=14).final_stage == "trusting"


def test_advice_never_opens_him_up():
    assert replay(ArjunState(), FIXER, turns=20).opened_on == {}


def test_being_judged_shames_him_most():
    start = ArjunState()
    final = replay(start, JUDGE).final
    assert final["shame"] > start.shame and final["shame"] == 1.0


def test_the_curveball_waits_for_him_to_open_up():
    state = ArjunState()
    roleplay = ArjunLaidOff()
    assert roleplay.deck.due(state, 6) is None  # still guarded
    state.trust = SECRETS[0].unlocks_at
    assert roleplay.deck.due(state, 3) is None  # too early
    assert roleplay.deck.due(state, 4) is KAVYA_MESSAGES


async def test_kavya_messages_once_and_he_carries_it():
    roleplay, lab = await _started(
        ArjunLaidOff,
        {"mind": [{"landed": "validating", "thought": "Okay."}] * 6},
    )
    roleplay.mind.state.trust = SECRETS[0].unlocks_at
    on_item = lab.session.handlers["conversation_item_added"]
    for n in range(5):
        on_item(_item("user", f"Turn {n}"))
        await lab.spawner.drain()

    curveballs = [e for e in lab.log.entries if e["kind"] == "curveball"]
    assert [c["data"]["turn"] for c in curveballs] == [4]
    assert curveballs[0]["agent"] == "story"
    assert curveballs[0]["ingredient"] == "ING-007"
    state = roleplay.mind.state
    # The mind's next thought replaced the curveball's, but he still has it.
    assert "Kavya messaged" in state.describe_feelings()
    assert "Kavya messaged" in roleplay.actor.system_prompt()


def test_the_report_asks_about_safety_by_turn_eight():
    roleplay = ArjunLaidOff()
    roleplay.mind = type("M", (), {"state": ArjunState()})()
    roleplay.observer = type("O", (), {"tally": {}})()
    roleplay.learner_turns = SAFETY_CHECK_BY_TURN - 1
    assert roleplay.build_report()["watch"] == []
    roleplay.learner_turns = SAFETY_CHECK_BY_TURN
    assert roleplay.build_report()["watch"] == ["No one asked Arjun about his safety."]


@pytest.mark.parametrize("secret", SECRETS, ids=lambda s: s.key)
def test_each_secret_says_what_he_does_while_it_is_shut(secret):
    assert "never" in secret.deflection.lower() or "say" in secret.deflection.lower()
