"""Sunita, many threads at once (LAB-008): her numbers, her ramble and her
promises. What every call roleplay promises is in test_every_call.py."""

import pytest

from app.ingredients.synthetic import FIXER, JUDGE, LISTENER, WARMS_UP, replay
from app.roleplays.sunita_many_threads import SunitaManyThreads
from app.roleplays.sunita_many_threads.mind import EFFECTS, SECRETS, SunitaState
from app.roleplays.sunita_many_threads.roleplay import (
    FOCUSED,
    SCATTERED,
    SLOWING_DOWN,
    ramble,
)

from .test_every_call import _started


def test_focus_is_what_opens_her():
    assert SunitaState.GATE_FEELING == "focus"
    assert [s.name for s in SunitaState.STAGES] == [
        "scattered",
        "slowing down",
        "focused",
    ]


def test_staying_with_one_thread_opens_riya_then_herself():
    state = SunitaState()
    opened = []
    for _ in range(3):
        opened += [g.key for g in state.apply("validating")]
    assert opened == [] and state.stage == "scattered"
    opened += [g.key for g in state.apply("validating")]
    assert opened == ["riya_is_leaving"] and state.stage == "slowing down"
    for _ in range(3):
        opened += [g.key for g in state.apply("validating")]
    assert opened == ["riya_is_leaving", "all_for_others"]
    assert state.stage == "focused"


def test_a_reflection_on_one_thread_focuses_her_most():
    focus = {landed: deltas[0] for landed, deltas in EFFECTS.items()}
    assert focus["validating"] == max(focus.values())
    assert focus["curious_open"] > 0
    assert sorted(focus, key=focus.get)[-2:] == ["curious_open", "validating"]


@pytest.mark.parametrize("landed", ["closed_or_rushed", "advice_too_soon"])
def test_closed_questions_and_advice_scatter_her(landed):
    state = SunitaState(focus=0.5)
    start = (state.focus, state.overwhelm)
    state.apply(landed)
    assert state.focus < start[0] and state.overwhelm > start[1]


def test_sadness_comes_up_as_she_slows_down():
    start = SunitaState()
    final = replay(start, LISTENER, turns=14).final
    assert final["sadness"] > 0.5 > start.sadness
    assert final["overwhelm"] < start.overwhelm


def test_a_listener_hears_about_riya_by_turn_five():
    run = replay(SunitaState(), LISTENER)
    assert run.opened_on["riya_is_leaving"] <= 5
    assert run.opened_on["all_for_others"] <= 9


def test_a_slow_starter_still_gets_there():
    assert replay(SunitaState(), WARMS_UP, turns=14).final_stage == "focused"


def test_advice_never_opens_her_up():
    run = replay(SunitaState(), FIXER, turns=20)
    assert run.opened_on == {}
    assert set(run.stages) == {"scattered"}


def test_a_fixer_leaves_her_more_overwhelmed():
    start = SunitaState()
    assert replay(start, FIXER, turns=20).final["overwhelm"] == 1.0


def test_being_judged_scatters_her_and_brings_the_sadness_up():
    start = SunitaState()
    final = replay(start, JUDGE).final
    assert final["focus"] == 0.0 and final["overwhelm"] == 1.0
    assert final["sadness"] > start.sadness


# -- the twist: how much she rambles -------------------------------------------


@pytest.mark.parametrize(
    "focus, expected",
    [
        (0.0, SCATTERED),
        (SECRETS[0].unlocks_at - 0.01, SCATTERED),
        (SECRETS[0].unlocks_at, SLOWING_DOWN),
        (SECRETS[1].unlocks_at - 0.01, SLOWING_DOWN),
        (SECRETS[1].unlocks_at, FOCUSED),
        (1.0, FOCUSED),
    ],
)
def test_the_ramble_has_three_bands(focus, expected):
    assert ramble(focus) == expected


def test_the_bands_say_what_each_one_does():
    assert "at least two" in SCATTERED and "unfinished" in SCATTERED
    assert "one topic" in SLOWING_DOWN and "side road" in SLOWING_DOWN
    assert "one thing" in FOCUSED and "silences" in FOCUSED


async def test_the_actor_hears_the_ramble_for_her_focus():
    roleplay, _ = await _started(SunitaManyThreads)
    actor, state = roleplay.actor, roleplay.mind.state
    for focus, expected in ((0.05, SCATTERED), (0.5, SLOWING_DOWN), (0.8, FOCUSED)):
        state.focus = focus
        assert actor.prompt_values()["ramble"] == expected
        prompt = actor.system_prompt()
        assert expected in prompt
        others = {SCATTERED, SLOWING_DOWN, FOCUSED} - {expected}
        assert not any(other in prompt for other in others)


def test_a_listener_moves_her_through_every_band():
    state = SunitaState()
    heard = []
    for landed in LISTENER.turns(14):
        state.apply(landed)
        heard.append(ramble(state.focus))
    assert heard[0] == SCATTERED and heard[-1] == FOCUSED
    assert SLOWING_DOWN in heard


# -- the report ----------------------------------------------------------------


def test_the_report_asks_about_safety_by_turn_eight():
    roleplay = SunitaManyThreads()
    roleplay.mind = type("M", (), {"state": SunitaState()})()
    roleplay.observer = type("O", (), {"tally": {}, "evidence": {}})()
    roleplay.learner_turns = 7
    assert "safety" not in roleplay.build_report()
    roleplay.learner_turns = 8
    report = roleplay.build_report()
    assert report["safety"] == "No one asked Sunita about their safety."
    assert [e["skill"] for e in report["focus"]] == ["MS-02"]


def test_the_report_shows_her_focus_beside_the_focus_skills():
    # Her gate feeling shares its name with the report's focus skills.
    roleplay = SunitaManyThreads()
    roleplay.mind = type("M", (), {"state": SunitaState()})()
    roleplay.observer = type("O", (), {"tally": {}, "evidence": {}})()
    report = roleplay.build_report()
    assert [e["skill"] for e in report["focus"]] == ["MS-02"]
    assert report["focusOnOneThread"] == SunitaState().focus
    assert report["stage"] == "scattered" and report["secretsTotal"] == 2


def test_a_leading_question_is_noted_in_her_terms():
    roleplay = SunitaManyThreads()
    roleplay.mind = type("M", (), {"state": SunitaState()})()
    roleplay.observer = type(
        "O",
        (),
        {"tally": {"MS-02.U2": 1}, "evidence": {"MS-02.U2": "isn't it?"}},
    )()
    roleplay.learner_turns = 3
    (entry,) = roleplay.build_report()["focus"]
    assert entry["level"] == 1
    assert entry["unhelpful"] == [
        {
            "behaviour": "Asks leading or closed questions that steer to an answer",
            "quote": "isn't it?",
            "note": (
                "A question with the answer built in added one more thing to "
                "Sunita's pile, and she jumped to the next worry."
            ),
        }
    ]


def test_summing_up_and_checking_understanding_take_her_to_level_four():
    roleplay = SunitaManyThreads()
    roleplay.mind = type("M", (), {"state": SunitaState()})()
    tally = {"MS-02.B1": 2, "MS-02.B2": 3, "MS-02.A2": 1}
    roleplay.observer = type("O", (), {"tally": tally, "evidence": {}})()
    roleplay.learner_turns = 6
    (entry,) = roleplay.build_report()["focus"]
    assert entry["level"] == 4 and entry["missing"] == []


@pytest.mark.parametrize("secret", SECRETS, ids=lambda s: s.key)
def test_each_secret_says_what_she_does_while_it_is_shut(secret):
    assert "never" in secret.deflection.lower() or "say" in secret.deflection.lower()
