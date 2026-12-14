"""Lakshmi, who wants to be told what to do (LAB-010): her numbers, how hard
she pushes, and her promises. What every call roleplay promises is in
test_every_call.py."""

import pytest

from app.ingredients.synthetic import FIXER, JUDGE, LISTENER, WARMS_UP, replay
from app.roleplays.lakshmi_just_tell_me import LakshmiJustTellMe
from app.roleplays.lakshmi_just_tell_me.mind import SECRETS, LakshmiState
from app.roleplays.lakshmi_just_tell_me.roleplay import (
    PRESSURE_EASES_AT,
    PRESSURE_HIGH_ABOVE,
    PRESSURES,
    pressure,
)

from .test_every_call import _started


def test_listening_opens_her_fear_then_the_diary():
    state = LakshmiState()
    opened = []
    for _ in range(2):
        opened += [g.key for g in state.apply("validating")]
    assert opened == [] and state.stage == "demanding answers"
    opened += [g.key for g in state.apply("validating")]
    assert opened == ["like_his_father"] and state.stage == "opening up"
    for _ in range(3):
        opened += [g.key for g in state.apply("validating")]
    assert opened == ["like_his_father", "read_his_diary"]
    assert state.stage == "trusting"


def test_a_listener_hears_about_his_father_by_turn_five():
    run = replay(LakshmiState(), LISTENER)
    assert run.opened_on["like_his_father"] <= 5
    assert run.opened_on["read_his_diary"] <= 8


def test_a_slow_starter_still_gets_there():
    assert replay(LakshmiState(), WARMS_UP, turns=14).final_stage == "trusting"


def test_being_judged_frightens_her_most():
    start = LakshmiState()
    final = replay(start, JUDGE).final
    assert final["fear"] > start.fear and final["urgency"] > start.urgency


# -- advice: a moment of relief, at the cost of trust --------------------------


def test_advice_eases_her_a_little_but_costs_trust():
    start = LakshmiState()
    state = LakshmiState()
    state.apply("advice_too_soon")
    assert state.urgency < start.urgency and state.trust < start.trust
    listened = LakshmiState()
    listened.apply("validating")
    assert listened.urgency < state.urgency  # listening eases her more


def test_a_fixer_lowers_her_urgency_but_never_opens_a_secret():
    start = LakshmiState()
    run = replay(start, FIXER, turns=20)
    assert run.final["urgency"] < start.urgency
    assert run.opened_on == {}
    assert set(run.stages) == {"demanding answers"}


def test_a_listener_ends_with_low_urgency():
    final = replay(LakshmiState(), LISTENER, turns=14).final
    assert final["urgency"] <= PRESSURE_EASES_AT
    assert pressure(final["urgency"]) == PRESSURES["low"]


def test_a_listener_leaves_her_calmer_than_a_fixer_does():
    listener = replay(LakshmiState(), LISTENER, turns=14).final
    fixer = replay(LakshmiState(), FIXER, turns=20).final
    assert listener["urgency"] < fixer["urgency"]
    assert pressure(fixer["urgency"]) == PRESSURES["middle"]


# -- the twist: how hard she pushes --------------------------------------------


@pytest.mark.parametrize(
    "urgency, band",
    [
        (1.0, "high"),
        (LakshmiState().urgency, "high"),
        (0.66, "high"),
        (PRESSURE_HIGH_ABOVE, "middle"),
        (0.5, "middle"),
        (0.36, "middle"),
        (PRESSURE_EASES_AT, "low"),
        (0.0, "low"),
    ],
)
def test_how_hard_she_pushes_follows_her_urgency(urgency, band):
    assert pressure(urgency) == PRESSURES[band]


def test_the_three_pressures_say_what_she_does():
    assert len(set(PRESSURES.values())) == 3
    assert "But what should I do?" in PRESSURES["high"]
    assert "listen" in PRESSURES["middle"]
    assert "think aloud" in PRESSURES["low"]


async def test_she_starts_by_pushing_and_the_actor_hears_it_ease():
    roleplay, _ = await _started(LakshmiJustTellMe)
    state = roleplay.mind.state
    assert PRESSURES["high"] in roleplay.actor.system_prompt()
    state.urgency = 0.5
    assert PRESSURES["middle"] in roleplay.actor.system_prompt()
    state.urgency = 0.2
    prompt = roleplay.actor.system_prompt()
    assert PRESSURES["low"] in prompt and PRESSURES["high"] not in prompt


def test_she_opens_by_asking_to_be_told_what_to_do():
    assert "Just tell me what to do. Please. You people must know." in (
        LakshmiJustTellMe.OPENING_LINE
    )


# -- the report ------------------------------------------------------------------


def test_the_report_asks_about_safety_by_turn_eight():
    roleplay = LakshmiJustTellMe()
    roleplay.mind = type("M", (), {"state": LakshmiState()})()
    roleplay.observer = type("O", (), {"tally": {}, "evidence": {}})()
    roleplay.learner_turns = 7
    assert "safety" not in roleplay.build_report()
    roleplay.learner_turns = 8
    report = roleplay.build_report()
    assert report["safety"] == "No one asked Lakshmi about their safety."
    assert [e["skill"] for e in report["focus"]] == ["MS-15", "MS-11"]


def test_being_told_what_to_do_is_noted_in_her_terms():
    roleplay = LakshmiJustTellMe()
    roleplay.mind = type("M", (), {"state": LakshmiState()})()
    roleplay.observer = type(
        "O",
        (),
        {"tally": {"MS-15.U1": 1}, "evidence": {"MS-15.U1": "here's what you do"}},
    )()
    roleplay.learner_turns = 3
    feedback, goals = roleplay.build_report()["focus"]
    assert feedback["level"] == 1 and goals["level"] == 2
    assert feedback["unhelpful"] == [
        {
            "behaviour": "Tells the person what to do without asking what they think",
            "quote": "here's what you do",
            "note": (
                "'Yes, but I tried that': Lakshmi had tried it already, and trusted "
                "the call a little less."
            ),
        }
    ]


@pytest.mark.parametrize("secret", SECRETS, ids=lambda s: s.key)
def test_each_secret_says_what_she_does_while_it_is_shut(secret):
    assert "never" in secret.deflection.lower() or "say" in secret.deflection.lower()
