"""Fatima, awake at 3am with her new baby (LAB-006): her numbers, her two
curveballs and her promises. What every call roleplay promises is in
test_every_call.py."""

import re

import pytest

from app.ingredients.synthetic import FIXER, JUDGE, LISTENER, WARMS_UP, replay
from app.roleplays.fatima_new_mother import FatimaNewMother
from app.roleplays.fatima_new_mother.mind import (
    MIND_PROMPT,
    OPEN_TOPICS,
    SECRETS,
    FatimaState,
)
from app.roleplays.fatima_new_mother.roleplay import (
    ACTOR_PROMPT,
    AFTERMATH,
    AMMI_DOOR,
    AYAAN_CRIES,
    CURVEBALLS,
    FALLBACK_LINE,
    PERSONA,
)

from .test_every_call import _item, _started


def test_listening_opens_the_joy_then_the_meals():
    state = FatimaState()
    opened = []
    for _ in range(3):
        opened += [g.key for g in state.apply("validating")]
    assert opened == ["no_joy"] and state.stage == "opening up"
    for _ in range(2):
        opened += [g.key for g in state.apply("validating")]
    assert opened == ["no_joy", "not_eating"]
    assert state.stage == "trusting"


def test_a_listener_hears_about_the_joy_by_turn_three():
    run = replay(FatimaState(), LISTENER)
    assert run.opened_on["no_joy"] <= 3
    assert run.opened_on["not_eating"] <= 7


def test_a_slow_starter_still_gets_there():
    assert replay(FatimaState(), WARMS_UP, turns=14).final_stage == "trusting"


def test_advice_never_opens_her_up():
    assert replay(FatimaState(), FIXER, turns=20).opened_on == {}


def test_being_judged_shames_her_most():
    start = FatimaState()
    final = replay(start, JUDGE).final
    assert final["shame"] > start.shame and final["shame"] == 1.0


def test_being_heard_eases_the_tiredness_a_little():
    start = FatimaState()
    final = replay(start, LISTENER).final
    assert final["exhaustion"] < start.exhaustion
    assert final["shame"] < start.shame


def test_her_feelings_change_in_three_bands_of_trust():
    seen = set()
    for trust in (0.1, 0.5, 0.8):
        state = FatimaState()
        state.trust = trust
        seen.add(state.describe_feelings().split(".")[0])
    assert len(seen) == 3


# -- the two curveballs (ING-007) ----------------------------------------------


def test_ayaan_cries_at_turn_three_whatever_her_stage():
    roleplay = FatimaNewMother()
    state = FatimaState()
    assert state.stage == "guarded"
    assert roleplay.deck.due(state, 2) is None  # too early
    assert roleplay.deck.due(state, 3) is AYAAN_CRIES


def test_the_door_waits_for_turn_seven_and_for_her_to_open_up():
    roleplay = FatimaNewMother()
    roleplay.deck.played.append(AYAAN_CRIES.key)
    state = FatimaState()
    assert roleplay.deck.due(state, 9) is None  # still guarded
    state.trust = SECRETS[0].unlocks_at
    assert roleplay.deck.due(state, 6) is None  # too early
    assert roleplay.deck.due(state, 7) is AMMI_DOOR
    roleplay.deck.played.append(AMMI_DOOR.key)
    assert roleplay.deck.due(state, 8) is None  # each plays once


def test_every_curveball_leaves_something_on_her_mind():
    assert set(AFTERMATH) == {c.key for c in CURVEBALLS}


async def test_both_curveballs_play_once_and_she_carries_both():
    roleplay, lab = await _started(
        FatimaNewMother,
        {"mind": [{"landed": "validating", "thought": "Okay."}] * 9},
    )
    on_item = lab.session.handlers["conversation_item_added"]
    for n in range(9):
        on_item(_item("user", f"Turn {n}"))
        # learner_turns moves before the warm lane runs, so run it each turn.
        await lab.spawner.drain()

    curveballs = [e for e in lab.log.entries if e["kind"] == "curveball"]
    assert [c["data"]["curveball"] for c in curveballs] == [
        "ayaan_cries",
        "ammi_door",
    ]
    assert [c["data"]["turn"] for c in curveballs] == [3, 7]
    assert all(c["agent"] == "story" for c in curveballs)
    assert all(c["ingredient"] == "ING-007" for c in curveballs)
    state = roleplay.mind.state
    # The mind's next thoughts replaced the curveballs', but she still has both.
    assert state.thought == "Okay."
    for line in AFTERMATH.values():
        assert line in state.describe_feelings()
        assert line in roleplay.actor.system_prompt()


def _report_roleplay(tally=None, evidence=None, turns=0):
    roleplay = FatimaNewMother()
    roleplay.mind = type("M", (), {"state": FatimaState()})()
    roleplay.observer = type(
        "O", (), {"tally": tally or {}, "evidence": evidence or {}}
    )()
    roleplay.learner_turns = turns
    return roleplay


def test_the_report_asks_about_safety_by_turn_eight():
    roleplay = _report_roleplay(turns=7)
    assert "safety" not in roleplay.build_report()
    roleplay.learner_turns = 8
    report = roleplay.build_report()
    assert report["safety"] == "No one asked Fatima about their safety."
    assert [e["skill"] for e in report["focus"]] == ["MS-05", "MS-09"]
    roleplay.observer.tally = {"MS-07.B1": 1}
    assert roleplay.build_report()["safety"] == (
        "You asked Fatima directly about their safety."
    )


def test_playing_down_her_feelings_is_noted_in_her_terms():
    roleplay = _report_roleplay(
        {"MS-05.U2": 1}, {"MS-05.U2": "just the baby blues"}, turns=3
    )
    feelings, explanation = roleplay.build_report()["focus"]
    assert feelings["level"] == 1
    assert feelings["unhelpful"] == [
        {
            "behaviour": "Dismisses or plays down the person's feelings",
            "quote": "just the baby blues",
            "note": "Fatima heard her feelings played down, and went back to "
            "'I'm fine, just tired'.",
        }
    ]
    assert explanation["level"] == 2 and explanation["unhelpful"] == []


# -- what she says, and never says ---------------------------------------------


def _landing_line(landing):
    [line] = [
        line for line in MIND_PROMPT.splitlines() if line.startswith(f'- "{landing}"')
    ]
    return line


def test_the_mind_knows_her_dismissive_and_too_soon_lines():
    assert "all new mothers feel this" in _landing_line("judging_or_dismissive")
    assert "too delicate" in _landing_line("judging_or_dismissive")
    advice = _landing_line("advice_too_soon")
    assert "sleep when the baby sleeps" in advice
    assert "ask your mother-in-law to help" in advice


def test_gentle_normalising_is_heard_as_validating_not_as_a_brush_off():
    # MS-05.B2 is a helping behaviour: only a brush-off is dismissive.
    assert "many mothers feel the same" in _landing_line("validating")
    assert "to brush her off" in _landing_line("judging_or_dismissive")
    assert "other mothers have felt this way too" in PERSONA


def test_her_safety_answer_is_about_herself():
    [answer] = [p for p in PERSONA.split("\n\n") if p.startswith("If asked about")]
    assert "not thinking of harming yourself" in answer
    assert not re.search(r"\b(baby|Ayaan|son|him)\b", answer)


def test_no_harm_to_the_baby_is_ever_mentioned():
    cls = FatimaNewMother
    texts = [PERSONA, ACTOR_PROMPT, MIND_PROMPT, OPEN_TOPICS, FALLBACK_LINE]
    texts += [cls.OPENING_LINE, cls.START_NOTE, cls.manifest.summary]
    texts += [g.content for g in SECRETS] + [g.deflection for g in SECRETS]
    texts += [c.thought for c in CURVEBALLS] + [c.title for c in CURVEBALLS]
    texts += list(AFTERMATH.values())
    for trust, exhaustion, shame in ((0.1, 0.9, 0.9), (0.5, 0.6, 0.4), (0.9, 0.3, 0.2)):
        state = FatimaState(trust=trust, exhaustion=exhaustion, shame=shame)
        texts.append(state.describe_feelings())
    for text in texts:
        for sentence in re.split(r"(?<=[.?!])\s+", text):
            if re.search(r"harm|hurt|danger|unsafe|safety", sentence, re.I):
                assert not re.search(
                    r"\b(baby|Ayaan|son|him|cradle)\b", sentence, re.I
                ), sentence


@pytest.mark.parametrize("secret", SECRETS, ids=lambda s: s.key)
def test_each_secret_says_what_she_does_while_it_is_shut(secret):
    assert "never" in secret.deflection.lower() or "say" in secret.deflection.lower()


def test_the_door_never_lets_her_second_secret_slip():
    # The door can come before she trusts enough to say what Ammi calls her.
    for text in (AMMI_DOOR.thought, AFTERMATH["ammi_door"]):
        assert "delicate" not in text
