"""Ramesh, angry about the pension portal (LAB-005): his numbers, his twist and
his promises. What every call roleplay promises is in test_every_call.py.

His twist: he opens up as he calms, not as trust grows; rushing or fixing makes
him angrier; grief comes up as he softens; and he sounds clipped, then gruff,
then quiet."""

import pytest

from app.ingredients.synthetic import FIXER, JUDGE, LISTENER, RUSHER, WARMS_UP, replay
from app.roleplays.ramesh_angry_caller import RameshAngryCaller
from app.roleplays.ramesh_angry_caller.mind import EFFECTS, SECRETS, SPEECH, RameshState
from app.roleplays.ramesh_angry_caller.roleplay import PERSONA

from .test_every_call import _started

CALM, IRRITATION, GRIEF = range(3)


def _roleplay_for(state, tally=None, evidence=None, turns=0):
    roleplay = RameshAngryCaller()
    roleplay.mind = type("M", (), {"state": state})()
    roleplay.observer = type(
        "O", (), {"tally": tally or {}, "evidence": evidence or {}}
    )()
    roleplay.learner_turns = turns
    return roleplay


def _report_for(state):
    return _roleplay_for(state).build_report()


def test_listening_opens_lalitha_then_the_photo():
    state = RameshState()
    opened = []
    for _ in range(3):
        opened += [g.key for g in state.apply("validating")]
    assert opened == ["lalitha_did_the_papers"] and state.stage == "softening"
    for _ in range(3):
        opened += [g.key for g in state.apply("validating")]
    assert opened == ["lalitha_did_the_papers", "her_photo_in_the_evenings"]
    assert state.stage == "grieving"


def test_a_listener_hears_about_lalitha_by_turn_five():
    run = replay(RameshState(), LISTENER)
    assert run.opened_on["lalitha_did_the_papers"] <= 5
    assert run.opened_on["her_photo_in_the_evenings"] <= 10


def test_he_is_the_slow_one_but_keeps_the_fourteen_turn_promise():
    run = replay(RameshState(), LISTENER, turns=14)
    grieving_from = run.stages.index("grieving") + 1
    assert 8 <= grieving_from <= 10  # slow, with turns to spare


def test_a_slow_starter_still_gets_there():
    assert replay(RameshState(), WARMS_UP, turns=14).final_stage == "grieving"


def test_advice_never_opens_him_up():
    assert replay(RameshState(), FIXER, turns=20).opened_on == {}


# -- the twist: calm, not trust ------------------------------------------------


def test_his_gate_is_calm_not_trust():
    assert RameshState.GATE_FEELING == "calm"
    assert "trust" not in RameshState.FEELINGS
    assert [s.name for s in RameshState.STAGES] == [
        "irritated",
        "softening",
        "grieving",
    ]
    assert [s.at for s in RameshState.STAGES[1:]] == [g.unlocks_at for g in SECRETS]
    start = RameshState()
    assert start.calm < 0.2 and start.irritation > 0.7


def test_rushing_or_fixing_pushes_his_irritation_up_hard():
    for landed in ("closed_or_rushed", "advice_too_soon"):
        assert EFFECTS[landed][IRRITATION] >= 0.10, landed
        assert EFFECTS[landed][CALM] < 0, landed
    for learner in (RUSHER, FIXER):
        assert replay(RameshState(), learner, turns=6).final["irritation"] == 1.0


def test_validating_the_anger_brings_the_most_calm():
    calm = {landed: deltas[CALM] for landed, deltas in EFFECTS.items()}
    assert max(calm, key=calm.get) == "validating"
    assert EFFECTS["validating"][IRRITATION] < 0


def test_grief_surfaces_as_he_softens():
    # Grief moves with calm: it comes up as he calms and sinks back when he
    # is rushed, fixed or judged. It is surfacing, not getting worse.
    for landed, deltas in EFFECTS.items():
        assert deltas[GRIEF] * deltas[CALM] >= 0, landed
    start = RameshState()
    listened = replay(start, LISTENER, turns=14).final
    assert listened["grief"] > 0.8 > start.grief
    for learner in (JUDGE, RUSHER, FIXER):
        assert replay(start, learner, turns=14).final["grief"] < start.grief


def test_he_sounds_and_feels_different_in_each_band():
    sounds, feelings = [], []
    for calm in (0.1, 0.5, 0.8):
        state = RameshState()
        state.calm = calm
        sounds.append(state.how_he_sounds())
        feelings.append(state.describe_feelings())
    assert sounds == list(SPEECH)
    assert [s.split(".")[0] for s in sounds] == ["Clipped and sharp", "Gruff", "Quiet"]
    assert len(set(feelings)) == 3
    assert "You are angry" in feelings[0]
    assert "not angry any more" in feelings[2]


def test_he_is_angry_but_never_abusive():
    assert "no swearing" in SPEECH[0]
    assert "never swear" in PERSONA


async def test_the_actor_hears_how_he_sounds_now():
    roleplay, _ = await _started(RameshAngryCaller)
    assert SPEECH[0] in roleplay.actor.system_prompt()
    roleplay.mind.state.calm = SECRETS[1].unlocks_at
    prompt = roleplay.actor.system_prompt()
    assert SPEECH[2] in prompt and SPEECH[0] not in prompt


def test_the_report_shows_his_calm_by_name():
    state = RameshState()
    report = _report_for(state)
    assert report["calm"] == state.calm
    assert "trust" not in report
    assert report["stage"] == "irritated"
    state.calm = SECRETS[1].unlocks_at
    state.apply("neutral")
    report = _report_for(state)
    assert report["stage"] == "grieving"
    assert report["secretsUnlocked"] == [g.title for g in SECRETS]


@pytest.mark.parametrize("secret", SECRETS, ids=lambda s: s.key)
def test_each_secret_says_what_he_does_while_it_is_shut(secret):
    assert "never" in secret.deflection.lower()


def test_the_report_asks_about_safety_by_turn_eight():
    roleplay = _roleplay_for(RameshState(), turns=7)
    assert "safety" not in roleplay.build_report()
    roleplay.learner_turns = 8
    report = roleplay.build_report()
    assert report["safety"] == "No one asked Ramesh about their safety."
    assert [e["skill"] for e in report["focus"]] == ["MS-06", "MS-02"]
    roleplay.observer.tally = {"MS-07.B1": 1}
    assert roleplay.build_report()["safety"] == (
        "You asked Ramesh directly about their safety."
    )


def test_a_brushed_off_complaint_is_noted_in_his_terms():
    roleplay = _roleplay_for(
        RameshState(),
        {"MS-06.U2": 1, "MS-02.B1": 1},
        {"MS-06.U2": "it'll sort itself out"},
        turns=3,
    )
    empathy, talking = roleplay.build_report()["focus"]
    assert empathy["level"] == 1
    assert empathy["unhelpful"] == [
        {
            "behaviour": "Brushes off the person's concerns",
            "quote": "it'll sort itself out",
            "note": "'It will sort itself out' told Ramesh nobody was taking him "
            "seriously.",
        }
    ]
    assert talking["level"] == 2 and talking["unhelpful"] == []
