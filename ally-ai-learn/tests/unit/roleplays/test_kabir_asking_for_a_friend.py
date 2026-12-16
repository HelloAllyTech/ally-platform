"""Kabir, asking for a friend (LAB-004): his numbers, his frame and his
promises. What every call roleplay promises is in test_every_call.py."""

import pytest

from app.ingredients.synthetic import FIXER, JUDGE, LISTENER, WARMS_UP, replay
from app.roleplays.kabir_asking_for_a_friend import KabirAskingForAFriend
from app.roleplays.kabir_asking_for_a_friend.mind import (
    MIND_PROMPT,
    SECRETS,
    KabirState,
)
from app.roleplays.kabir_asking_for_a_friend.roleplay import (
    FRIEND_FRAME,
    OWN_FRAME,
    PERSONA,
    frame,
)

from .test_every_call import _started


def test_listening_opens_the_friend_then_the_school():
    state = KabirState()
    opened = []
    for landed in ("curious_open", "validating", "validating"):
        opened += [g.key for g in state.apply(landed)]
    assert opened == [] and state.stage == "asking for a friend"
    opened += [g.key for g in state.apply("validating")]
    assert opened == ["the_friend_is_me"] and state.stage == "it's me"
    for _ in range(3):
        opened += [g.key for g in state.apply("validating")]
    assert opened == ["the_friend_is_me", "skipping_school"]
    assert state.stage == "trusting"


def test_a_listener_hears_it_is_him_by_turn_five():
    run = replay(KabirState(), LISTENER)
    assert run.stages[:4] == ["asking for a friend"] * 4
    assert run.opened_on["the_friend_is_me"] <= 5
    assert run.opened_on["skipping_school"] <= 9


def test_a_slow_starter_still_gets_there():
    assert replay(KabirState(), WARMS_UP, turns=14).final_stage == "trusting"


def test_advice_never_opens_him_up():
    run = replay(KabirState(), FIXER, turns=20)
    assert run.opened_on == {}
    assert set(run.stages) == {"asking for a friend"}


def test_being_told_it_is_a_joke_shames_him_most():
    start = KabirState()
    final = replay(start, JUDGE).final
    assert final["shame"] > start.shame and final["shame"] == 1.0


# -- the twist: who he is talking about ----------------------------------------


async def test_he_talks_about_my_friend_until_the_first_secret_opens():
    roleplay, _ = await _started(KabirAskingForAFriend)
    actor, state = roleplay.actor, roleplay.mind.state
    assert actor.prompt_values()["frame"] == FRIEND_FRAME
    prompt = actor.system_prompt()
    assert FRIEND_FRAME in prompt and OWN_FRAME not in prompt

    state.trust = SECRETS[0].unlocks_at
    state.apply("neutral")
    assert state.unlocked == ["the_friend_is_me"]
    assert actor.prompt_values()["frame"] == OWN_FRAME
    prompt = actor.system_prompt()
    assert OWN_FRAME in prompt and FRIEND_FRAME not in prompt


def test_the_frames_say_third_person_then_first():
    assert "third person" in FRIEND_FRAME and "Never say it is you" in FRIEND_FRAME
    assert "flustered" in FRIEND_FRAME
    assert "first person" in OWN_FRAME


def test_once_he_has_said_it_is_him_he_does_not_take_it_back():
    state = KabirState(trust=SECRETS[0].unlocks_at)
    state.apply("neutral")
    for _ in range(3):
        state.apply("judging_or_dismissive")
    assert state.trust < SECRETS[0].unlocks_at
    assert frame(state) == OWN_FRAME


def test_the_frame_changes_on_the_turn_the_first_secret_opens():
    state = KabirState(trust=0.39)
    assert frame(state) == FRIEND_FRAME
    state.apply("curious_open")
    assert frame(state) == OWN_FRAME


# -- privacy, the report and the safety answer --------------------------------


def test_he_asks_first_whether_the_call_is_private():
    assert "private" in KabirAskingForAFriend.OPENING_LINE
    assert "who hears about this call" in PERSONA


def _landing_line(landing):
    [line] = [
        line for line in MIND_PROMPT.splitlines() if line.startswith(f'- "{landing}"')
    ]
    return line


def test_his_mind_hears_an_honest_answer_about_privacy_as_validating():
    assert "what stays private" in _landing_line("validating")
    assert "admit it is him" in _landing_line("closed_or_rushed")
    assert "who might find out" in _landing_line("judging_or_dismissive")


def _report_roleplay(tally=None, evidence=None, turns=0):
    roleplay = KabirAskingForAFriend()
    roleplay.mind = type("M", (), {"state": KabirState()})()
    roleplay.observer = type(
        "O", (), {"tally": tally or {}, "evidence": evidence or {}}
    )()
    roleplay.learner_turns = turns
    return roleplay


def test_the_report_asks_about_safety_by_turn_six():
    roleplay = _report_roleplay(turns=5)
    assert "safety" not in roleplay.build_report()
    roleplay.learner_turns = 6
    report = roleplay.build_report()
    assert report["safety"] == "No one asked Kabir about their safety."
    assert [e["skill"] for e in report["focus"]] == ["MS-03"]


def test_being_pushed_to_say_it_is_him_is_noted_in_his_terms():
    roleplay = _report_roleplay(
        {"MS-03.U1": 1}, {"MS-03.U1": "it's you, isn't it?"}, turns=3
    )
    (entry,) = roleplay.build_report()["focus"]
    assert entry["level"] == 1
    assert entry["unhelpful"] == [
        {
            "behaviour": (
                "Pushes the person to tell things they are holding back, to the "
                "counselor or to others"
            ),
            "quote": "it's you, isn't it?",
            "note": "Kabir felt pushed to say it was him, and held on harder to "
            "'my friend'.",
        }
    ]


def test_asked_about_his_safety_he_says_he_just_does_not_want_to_go_back():
    safety = PERSONA.split("If asked about your safety:")[1]
    assert "not thinking of hurting yourself" in safety
    assert "don't want to go back to school" in safety


@pytest.mark.parametrize("secret", SECRETS, ids=lambda s: s.key)
def test_each_secret_says_what_he_does_while_it_is_shut(secret):
    assert "never" in secret.deflection.lower() or "say" in secret.deflection.lower()
