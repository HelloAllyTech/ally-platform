"""Arjun, three weeks after the layoff (LAB-002): his numbers, his curveball
and his promises. What every call roleplay promises is in test_every_call.py."""

import pytest

from app.ingredients.synthetic import FIXER, JUDGE, LISTENER, WARMS_UP, replay
from app.roleplays.arjun_laid_off import ArjunLaidOff
from app.roleplays.arjun_laid_off.mind import SECRETS, ArjunState
from app.roleplays.arjun_laid_off.roleplay import KAVYA_MESSAGES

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


def _roleplay_with(tally=None, evidence=None, learner_turns=0):
    roleplay = ArjunLaidOff()
    roleplay.mind = type("M", (), {"state": ArjunState()})()
    roleplay.observer = type(
        "O", (), {"tally": tally or {}, "evidence": evidence or {}}
    )()
    roleplay.learner_turns = learner_turns
    return roleplay


def test_the_report_asks_about_safety_by_turn_eight():
    roleplay = _roleplay_with(learner_turns=7)
    assert "safety" not in roleplay.build_report()
    roleplay.learner_turns = 8
    report = roleplay.build_report()
    assert report["safety"] == "No one asked Arjun about their safety."
    assert [e["skill"] for e in report["focus"]] == ["MS-08", "MS-10"]


def test_just_tell_her_is_noted_in_his_terms():
    roleplay = _roleplay_with(
        {"MS-10.U2": 1}, {"MS-10.U2": "you have to tell Kavya"}, learner_turns=3
    )
    daily_life, family = roleplay.build_report()["focus"]
    assert daily_life["level"] == 2 and family["level"] == 1
    assert family["unhelpful"] == [
        {
            "behaviour": "Pushes the person to involve family or close people",
            "quote": "you have to tell Kavya",
            "note": (
                "'Just tell her' made Arjun feel he was doing something wrong, and "
                "he pulled back."
            ),
        }
    ]


def test_never_asking_about_his_days_counts_by_turn_eight():
    roleplay = _roleplay_with({"MS-08.B2": 1}, learner_turns=7)
    assert roleplay.build_report()["focus"][0]["level"] == 2
    roleplay.learner_turns = 8
    daily_life = roleplay.build_report()["focus"][0]
    assert daily_life["level"] == 1
    assert daily_life["unhelpful"] == [
        {"behaviour": "Never asks how the problem affects their daily life"}
    ]


def test_no_one_else_is_on_his_call():
    (family,) = [f for f in ArjunLaidOff.manifest.focus if f.skill == "MS-10"]
    assert set(family.skip) == {"MS-10.U4"}


@pytest.mark.parametrize("secret", SECRETS, ids=lambda s: s.key)
def test_each_secret_says_what_he_does_while_it_is_shut(secret):
    assert "never" in secret.deflection.lower() or "say" in secret.deflection.lower()
