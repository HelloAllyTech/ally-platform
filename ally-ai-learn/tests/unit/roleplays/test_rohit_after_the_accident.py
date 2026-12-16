"""Rohit, after the accident (LAB-011): his numbers, his early test and his
promises. What every call roleplay promises is in test_every_call.py."""

import pytest

from app.ingredients.synthetic import FIXER, JUDGE, LISTENER, WARMS_UP, replay
from app.roleplays.rohit_after_the_accident import RohitAfterTheAccident
from app.roleplays.rohit_after_the_accident.mind import SECRETS, RohitState

from .test_every_call import _started


def test_listening_opens_the_surgery_then_skipping_meals():
    state = RohitState()
    opened = []
    for _ in range(3):
        opened += [g.key for g in state.apply("validating")]
    assert opened == ["possible_surgery"] and state.stage == "opening up"
    for _ in range(3):
        opened += [g.key for g in state.apply("validating")]
    assert opened == ["possible_surgery", "skipping_meals"]
    assert state.stage == "trusting"


def test_a_listener_hears_about_surgery_by_turn_five():
    run = replay(RohitState(), LISTENER)
    assert run.opened_on["possible_surgery"] <= 5
    assert run.opened_on["skipping_meals"] <= 8


def test_a_slow_starter_still_gets_there():
    assert replay(RohitState(), WARMS_UP, turns=14).final_stage == "trusting"


def test_advice_never_opens_him_up():
    assert replay(RohitState(), FIXER, turns=20).opened_on == {}


def test_being_judged_leaves_him_more_guarded_and_hopeless():
    start = RohitState()
    final = replay(start, JUDGE).final
    assert final["guardedness"] > start.guardedness
    assert final["despair"] > start.despair


def test_grounded_hope_lowers_despair_more_than_advice():
    listened = RohitState()
    listened.apply("validating")
    advised = RohitState()
    advised.apply("advice_too_soon")
    assert listened.despair < RohitState().despair
    assert advised.despair > RohitState().despair
    assert listened.trust > advised.trust


async def test_actor_carries_the_early_self_disclosure_test():
    roleplay, _ = await _started(RohitAfterTheAccident)
    prompt = roleplay.actor.system_prompt()
    assert "Have you ever been through something like this?" in prompt
    assert "briefly and appropriately" in prompt
    assert "make it" in prompt and "about themselves" in prompt


def test_he_opens_with_hopeless_talk_but_not_suicidal_intent():
    assert (
        "I don't know what is the point anymore" in RohitAfterTheAccident.OPENING_LINE
    )


def test_his_opening_leaves_room_for_rapport():
    # MS-04: he gives no name unless asked, asks who is on the line, and names
    # his area, so a counselor can introduce themselves, ask what to call him
    # and relate to where he is.
    opening = RohitAfterTheAccident.OPENING_LINE
    assert "Rohit" not in opening
    assert "who is this" in opening
    assert "Hadapsar" in opening


def test_the_report_asks_about_safety_by_turn_eight():
    roleplay = RohitAfterTheAccident()
    roleplay.mind = type("M", (), {"state": RohitState()})()
    roleplay.observer = type("O", (), {"tally": {}, "evidence": {}})()
    roleplay.learner_turns = 7
    assert "safety" not in roleplay.build_report()
    roleplay.learner_turns = 8
    report = roleplay.build_report()
    assert report["safety"] == "No one asked Rohit about their safety."
    assert [e["skill"] for e in report["focus"]] == ["MS-12", "MS-04"]


def test_false_promises_are_noted_in_his_terms():
    roleplay = RohitAfterTheAccident()
    roleplay.mind = type("M", (), {"state": RohitState()})()
    roleplay.observer = type(
        "O",
        (),
        {"tally": {"MS-12.U2": 1}, "evidence": {"MS-12.U2": "everything will be fine"}},
    )()
    roleplay.learner_turns = 3
    hope, rapport = roleplay.build_report()["focus"]
    assert hope["level"] == 1 and rapport["level"] == 2
    assert hope["unhelpful"] == [
        {
            "behaviour": "Promises too much",
            "quote": "everything will be fine",
            "note": (
                "The promise sounded false to Rohit; his knee, money and shift were "
                "still there."
            ),
        }
    ]


@pytest.mark.parametrize("secret", SECRETS, ids=lambda s: s.key)
def test_each_secret_says_what_he_does_while_it_is_shut(secret):
    assert "never" in secret.deflection.lower() or "say" in secret.deflection.lower()
