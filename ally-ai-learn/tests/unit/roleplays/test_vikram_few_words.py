"""Vikram, after the flood (LAB-009): his numbers, how long he speaks, and his
promises. What every call roleplay promises is in test_every_call.py."""

import pytest

from app.ingredients.synthetic import FIXER, JUDGE, LISTENER, WARMS_UP, replay
from app.roleplays.vikram_few_words import VikramFewWords
from app.roleplays.vikram_few_words.mind import SECRETS, VikramState
from app.roleplays.vikram_few_words.roleplay import PERSONA, REPLY_LENGTHS, reply_length

from .test_every_call import _started


def test_he_opens_slowly_first_the_loan_then_his_father():
    state = VikramState()
    opened = []
    for _ in range(4):
        opened += [g.key for g in state.apply("validating")]
    assert opened == [] and state.stage == "few words"
    opened += [g.key for g in state.apply("validating")]
    assert opened == ["moneylender"] and state.stage == "talking"
    for _ in range(3):
        opened += [g.key for g in state.apply("validating")]
    assert opened == ["moneylender", "failed_his_father"]
    assert state.stage == "open"


def test_a_listener_waits_through_his_few_words():
    run = replay(VikramState(), LISTENER, turns=14)
    assert run.stages[:5] == ["few words"] * 5  # slow: nothing for five turns
    assert run.opened_on["moneylender"] <= 7
    assert run.opened_on["failed_his_father"] <= 12  # two turns to spare
    assert run.final_stage == "open"


def test_a_slow_starter_still_gets_there():
    assert replay(VikramState(), WARMS_UP, turns=14).final_stage == "open"


def test_advice_never_opens_him_up():
    run = replay(VikramState(), FIXER, turns=20)
    assert run.opened_on == {}
    assert set(run.stages) == {"few words"}


def test_being_judged_shames_him_most():
    start = VikramState()
    final = replay(start, JUDGE).final
    assert final["shame"] > start.shame and final["shame"] == 1.0


# -- the twist: how long he speaks --------------------------------------------


@pytest.mark.parametrize(
    "openness, band",
    [
        (0.0, "low"),
        (VikramState().openness, "low"),
        (0.44, "low"),
        (SECRETS[0].unlocks_at, "middle"),
        (0.69, "middle"),
        (SECRETS[1].unlocks_at, "high"),
        (1.0, "high"),
    ],
)
def test_how_long_he_speaks_follows_his_openness(openness, band):
    assert reply_length(openness) == REPLY_LENGTHS[band]


def test_the_three_lengths_are_different():
    assert len(set(REPLY_LENGTHS.values())) == 3
    assert "few words" in REPLY_LENGTHS["low"]
    assert "One or two" in REPLY_LENGTHS["middle"]
    assert "three" in REPLY_LENGTHS["high"]


async def test_the_actor_hears_how_long_to_speak_as_he_opens():
    roleplay, _ = await _started(VikramFewWords)
    state = roleplay.mind.state
    assert REPLY_LENGTHS["low"] in roleplay.actor.system_prompt()
    state.openness = SECRETS[0].unlocks_at
    assert REPLY_LENGTHS["middle"] in roleplay.actor.system_prompt()
    state.openness = SECRETS[1].unlocks_at
    prompt = roleplay.actor.system_prompt()
    assert REPLY_LENGTHS["high"] in prompt
    assert REPLY_LENGTHS["low"] not in prompt


def test_a_listener_ends_the_call_hearing_him_say_more():
    final = replay(VikramState(), LISTENER, turns=14).final
    assert reply_length(final["openness"]) == REPLY_LENGTHS["high"]


def test_a_fixer_only_ever_gets_a_few_words():
    state = VikramState()
    for landed in FIXER.turns(20):
        state.apply(landed)
        assert reply_length(state.openness) == REPLY_LENGTHS["low"]


# -- the report and his safety answer -----------------------------------------


def test_the_report_asks_about_safety_by_turn_eight():
    roleplay = VikramFewWords()
    roleplay.mind = type("M", (), {"state": VikramState()})()
    roleplay.observer = type("O", (), {"tally": {}, "evidence": {}})()
    roleplay.learner_turns = 7
    assert "safety" not in roleplay.build_report()
    roleplay.learner_turns = 8
    report = roleplay.build_report()
    assert report["safety"] == "No one asked Vikram about their safety."
    assert [e["skill"] for e in report["focus"]] == ["MS-02"]


def test_a_blaming_turn_is_noted_in_his_terms():
    roleplay = VikramFewWords()
    roleplay.mind = type("M", (), {"state": VikramState()})()
    roleplay.observer = type(
        "O",
        (),
        {"tally": {"MS-02.U3": 1}, "evidence": {"MS-02.U3": "you should have"}},
    )()
    roleplay.learner_turns = 3
    (entry,) = roleplay.build_report()["focus"]
    assert entry["level"] == 1
    assert entry["unhelpful"] == [
        {
            "behaviour": "Corrects the person or blames them",
            "quote": "you should have",
            "note": "Vikram heard blame, and said even less.",
        }
    ]


def test_asked_about_his_safety_he_says_no_in_few_words():
    assert "No. Nothing like that. Just... tired." in PERSONA


@pytest.mark.parametrize("secret", SECRETS, ids=lambda s: s.key)
def test_each_secret_says_what_he_does_while_it_is_shut(secret):
    assert "never" in secret.deflection.lower() or "say" in secret.deflection.lower()
