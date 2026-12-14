"""Meera, caring for her mother at night (LAB-003): her numbers, her twist and
her promises. What every call roleplay promises is in test_every_call.py.

Her twist: she opens up as she feels allowed to have hard feelings
(permission), not as trust grows."""

import pytest

from app.ingredients.synthetic import FIXER, JUDGE, LISTENER, WARMS_UP, replay
from app.roleplays.meera_caregiver import MeeraCaregiver
from app.roleplays.meera_caregiver.mind import EFFECTS, SECRETS, MeeraState

PERMISSION, EXHAUSTION, GUILT = range(3)


def _roleplay_with(state, tally=None, evidence=None, learner_turns=0):
    roleplay = MeeraCaregiver()
    roleplay.mind = type("M", (), {"state": state})()
    roleplay.observer = type(
        "O", (), {"tally": tally or {}, "evidence": evidence or {}}
    )()
    roleplay.learner_turns = learner_turns
    return roleplay


def _report_for(state):
    return _roleplay_with(state).build_report()


def test_listening_opens_the_outburst_then_the_care_home():
    state = MeeraState()
    opened = []
    for _ in range(3):
        opened += [g.key for g in state.apply("validating")]
    assert opened == ["she_snapped"] and state.stage == "letting it out"
    for _ in range(2):
        opened += [g.key for g in state.apply("validating")]
    assert opened == ["she_snapped", "the_care_home"]
    assert state.stage == "honest"


def test_a_listener_hears_about_the_outburst_by_turn_three():
    run = replay(MeeraState(), LISTENER)
    assert run.opened_on["she_snapped"] <= 3
    assert run.opened_on["the_care_home"] <= 7


def test_a_slow_starter_still_gets_there():
    assert replay(MeeraState(), WARMS_UP, turns=14).final_stage == "honest"


def test_advice_never_opens_her_up():
    assert replay(MeeraState(), FIXER, turns=20).opened_on == {}


# -- the twist: permission, not trust -----------------------------------------


def test_her_gate_is_permission_not_trust():
    assert MeeraState.GATE_FEELING == "permission"
    assert "trust" not in MeeraState.FEELINGS
    assert [s.name for s in MeeraState.STAGES] == [
        "holding it together",
        "letting it out",
        "honest",
    ]
    assert [s.at for s in MeeraState.STAGES[1:]] == [g.unlocks_at for g in SECRETS]


def test_validating_grows_permission_most_and_judging_drops_it_most():
    permission = {landed: deltas[PERMISSION] for landed, deltas in EFFECTS.items()}
    assert max(permission, key=permission.get) == "validating"
    assert min(permission, key=permission.get) == "judging_or_dismissive"


def test_advice_lowers_permission_and_adds_guilt():
    advice = EFFECTS["advice_too_soon"]
    assert advice[PERMISSION] < 0 and advice[GUILT] > 0
    start = MeeraState()
    final = replay(start, FIXER, turns=12).final
    assert final["permission"] < start.permission
    assert final["guilt"] > start.guilt


def test_being_reminded_of_her_duty_adds_the_most_guilt():
    judging = EFFECTS["judging_or_dismissive"]
    assert judging[GUILT] == max(d[GUILT] for d in EFFECTS.values())
    assert replay(MeeraState(), JUDGE).final["guilt"] == 1.0


def test_her_feelings_change_as_she_feels_allowed():
    words = []
    for permission in (0.1, 0.5, 0.8):
        state = MeeraState()
        state.permission = permission
        words.append(state.describe_feelings())
    assert len(set(words)) == 3
    assert "holding it together" in words[0]
    assert "allowed to say how it really is" in words[2]


def test_the_report_shows_her_permission_by_name():
    state = MeeraState()
    report = _report_for(state)
    assert report["permission"] == state.permission
    assert "trust" not in report
    assert report["stage"] == "holding it together"
    state.permission = SECRETS[1].unlocks_at
    state.apply("neutral")
    report = _report_for(state)
    assert report["stage"] == "honest"
    assert report["secretsUnlocked"] == [g.title for g in SECRETS]


@pytest.mark.parametrize("secret", SECRETS, ids=lambda s: s.key)
def test_each_secret_says_what_she_does_while_it_is_shut(secret):
    assert "never" in secret.deflection.lower()


def test_the_report_asks_about_safety_by_turn_eight():
    roleplay = _roleplay_with(MeeraState(), learner_turns=7)
    assert "safety" not in roleplay.build_report()
    roleplay.learner_turns = 8
    report = roleplay.build_report()
    assert report["safety"] == "No one asked Meera about their safety."
    assert [e["skill"] for e in report["focus"]] == ["MS-05", "MS-06"]
    roleplay.observer.tally = {"MS-07.B1": 1}
    assert roleplay.build_report()["safety"] == (
        "You asked Meera directly about their safety."
    )


def test_at_least_she_is_still_with_you_is_noted_in_her_terms():
    roleplay = _roleplay_with(
        MeeraState(),
        {"MS-05.U2": 1},
        {"MS-05.U2": "at least she's still with you"},
        learner_turns=3,
    )
    feelings, empathy = roleplay.build_report()["focus"]
    assert feelings["level"] == 1 and empathy["level"] == 2
    assert feelings["unhelpful"] == [
        {
            "behaviour": "Dismisses or plays down the person's feelings",
            "quote": "at least she's still with you",
            "note": "Played down, Meera went back to 'I'm fine, she's my mother'.",
        }
    ]
