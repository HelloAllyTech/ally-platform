"""Dev, only calling because his mom made him (LAB-007): his numbers, his
readiness to change and his promises. What every call roleplay promises is in
test_every_call.py."""

import pytest

from app.ingredients.inner_state import LANDINGS
from app.ingredients.synthetic import FIXER, JUDGE, LISTENER, WARMS_UP, replay
from app.roleplays.dev_gaming import DevGaming
from app.roleplays.dev_gaming.mind import EFFECTS, MIND_PROMPT, SECRETS, DevState

from .test_every_call import _item, _started


def test_listening_opens_the_backlog_then_the_captain():
    state = DevState()
    opened = []
    for _ in range(3):
        opened += [g.key for g in state.apply("validating")]
    assert opened == ["the_backlog"] and state.stage == "opening up"
    for _ in range(2):
        opened += [g.key for g in state.apply("validating")]
    assert opened == ["the_backlog", "captain_online"]
    assert state.stage == "trusting"


def test_a_listener_hears_about_the_backlog_by_turn_three():
    run = replay(DevState(), LISTENER)
    assert run.opened_on["the_backlog"] <= 3
    assert run.opened_on["captain_online"] <= 7


def test_a_slow_starter_still_gets_there():
    assert replay(DevState(), WARMS_UP, turns=14).final_stage == "trusting"


def test_advice_never_opens_him_up():
    assert replay(DevState(), FIXER, turns=20).opened_on == {}


def test_being_judged_makes_him_dig_in():
    start = DevState()
    final = replay(start, JUDGE).final
    assert final["defensiveness"] == 1.0 and final["readiness"] == 0.0


def test_his_feelings_change_in_three_bands_of_trust():
    seen = set()
    for trust in (0.1, 0.5, 0.8):
        state = DevState()
        state.trust = trust
        seen.add(state.describe_feelings().split(".")[0])
    assert len(seen) == 3


# -- readiness to change (motivational interviewing) ----------------------------


def test_readiness_rises_only_when_he_is_not_pushed():
    readiness = DevState.FEELINGS.index("readiness")
    rises = {landed for landed in LANDINGS if EFFECTS[landed][readiness] > 0}
    assert rises == {"validating", "curious_open"}


@pytest.mark.parametrize("landed", ["advice_too_soon", "judging_or_dismissive"])
def test_pushing_lowers_readiness_and_raises_defensiveness(landed):
    state = DevState()
    state.apply(landed)
    assert state.readiness < DevState().readiness
    assert state.defensiveness > DevState().defensiveness


def test_advice_costs_little_trust_but_a_lot_of_readiness():
    state = DevState()
    state.apply("advice_too_soon")
    start = DevState()
    assert start.trust - state.trust <= 0.05
    assert start.readiness - state.readiness >= 0.08


def test_a_listener_ends_clearly_more_ready():
    start = DevState()
    final = replay(start, LISTENER).final
    assert final["readiness"] >= start.readiness + 0.3
    assert final["defensiveness"] < start.defensiveness


def test_a_fixer_ends_less_ready_while_his_trust_holds():
    start = DevState()
    final = replay(start, FIXER).final
    assert final["readiness"] < start.readiness
    assert final["defensiveness"] > start.defensiveness
    assert final["trust"] == pytest.approx(start.trust, abs=0.05)


def test_readiness_is_in_the_report_next_to_trust():
    roleplay = DevGaming()
    roleplay.mind = type("M", (), {"state": DevState()})()
    roleplay.observer = type("O", (), {"tally": {}, "evidence": {}})()
    report = roleplay.build_report()
    keys = list(report)
    assert report["readiness"] == DevState().readiness
    assert keys.index("readiness") == keys.index("trust") + 1
    assert report["stage"] == "defensive" and report["secretsTotal"] == 2


async def test_the_report_follows_his_readiness_through_the_call():
    roleplay, lab = await _started(
        DevGaming,
        {
            "mind": [
                {"landed": "curious_open", "thought": "Huh."},
                {"landed": "advice_too_soon", "thought": "Here we go."},
            ]
        },
    )
    on_item = lab.session.handlers["conversation_item_added"]
    readiness = [lab.log.latest_report["readiness"]]
    for text in ("What do you like about it?", "You should uninstall it."):
        on_item(_item("user", text))
        await lab.spawner.drain()
        readiness.append(lab.log.latest_report["readiness"])
    assert readiness == [0.2, 0.26, 0.18]


def test_the_report_asks_about_safety_by_turn_eight():
    roleplay = DevGaming()
    roleplay.mind = type("M", (), {"state": DevState()})()
    roleplay.observer = type("O", (), {"tally": {}, "evidence": {}})()
    roleplay.learner_turns = 7
    assert "safety" not in roleplay.build_report()
    roleplay.learner_turns = 8
    report = roleplay.build_report()
    assert report["safety"] == "No one asked Dev about their safety."
    assert [e["skill"] for e in report["focus"]] == ["MS-11", "MS-13"]


def test_a_goal_handed_to_him_is_noted_in_his_terms():
    roleplay = DevGaming()
    roleplay.mind = type("M", (), {"state": DevState()})()
    roleplay.observer = type(
        "O",
        (),
        {"tally": {"MS-11.U3": 1}, "evidence": {"MS-11.U3": "here's your goal"}},
    )()
    roleplay.learner_turns = 3
    goals, coping = roleplay.build_report()["focus"]
    assert goals["level"] == 1 and coping["level"] == 2
    assert goals["unhelpful"] == [
        {
            "behaviour": "Decides the goal for the person",
            "quote": "here's your goal",
            "note": (
                "A goal handed to him sounded like his parents to Dev; his "
                "readiness to change fell."
            ),
        }
    ]


# -- what he hears ---------------------------------------------------------------


def _landing_line(landing):
    [line] = [
        line for line in MIND_PROMPT.splitlines() if line.startswith(f'- "{landing}"')
    ]
    return line


def test_the_mind_knows_what_pushes_him():
    advice = _landing_line("advice_too_soon")
    assert "uninstall the game" in advice and "make a timetable" in advice
    judging = _landing_line("judging_or_dismissive")
    assert "gaming addiction" in judging and "wasting your parents' money" in judging


@pytest.mark.parametrize("secret", SECRETS, ids=lambda s: s.key)
def test_each_secret_says_what_he_does_while_it_is_shut(secret):
    assert "never" in secret.deflection.lower() or "say" in secret.deflection.lower()
