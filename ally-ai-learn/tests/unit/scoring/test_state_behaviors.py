"""IDEA-0930: behaviours that count per state."""

from types import SimpleNamespace

import pytest

from app.core.graph.state import BehaviorInstructionFeedbackData
from app.core.scenario.simulation_instructions import (
    SimulationBehaviorCategory,
    SimulationBehaviorInstruction,
)
from app.core.scoring.state_behaviors import (
    apply_state_counting,
    counted_behavior_ids,
    scored_only,
)

GOOD = SimulationBehaviorCategory.SHOULD_DO
BAD = SimulationBehaviorCategory.SHOULD_NOT_DO

STATES = [
    {
        "id": "s1",
        "name": "Guarded",
        "scoreLower": -100,
        "scoreUpper": 70,
        "countedBehaviorIds": ["b-reflect", "b-judge"],
    },
    {"id": "s2", "name": "Opening up", "scoreLower": 70, "scoreUpper": 200},
]


def _instruction(instruction_id, behavior_ids, category=GOOD, score=10):
    return SimulationBehaviorInstruction(
        behaviorInstructionId=instruction_id,
        category=category,
        behaviors=[f"label {b}" for b in behavior_ids],
        behaviorIds=behavior_ids,
        score=score,
    )


INSTRUCTIONS = [
    _instruction("i-reflect", ["b-reflect"]),
    _instruction("i-advice", ["b-advice", "b-other"]),
    _instruction("i-judge", ["b-judge"], BAD, -10),
    _instruction("i-rush", ["b-rush"], BAD, -10),
]


def _fb(instruction_id, score=10, category=GOOD):
    return BehaviorInstructionFeedbackData(
        behavior_instruction_id=instruction_id, score=score, category=category
    )


def test_listed_behaviours_score_and_others_are_kept_at_zero():
    feedback = [
        _fb("i-reflect"),
        _fb("i-advice"),
        _fb("i-judge", -10, BAD),
        _fb("i-rush", -10, BAD),
    ]
    result = apply_state_counting(feedback, INSTRUCTIONS, STATES, current_score=0)
    by_id = {f.behavior_instruction_id: f for f in result}
    assert (by_id["i-reflect"].score, by_id["i-reflect"].scored_in_state) == (10, True)
    assert (by_id["i-judge"].score, by_id["i-judge"].scored_in_state) == (-10, True)
    # Not on the list, including an unhelpful one: recorded, not scored.
    assert (by_id["i-advice"].score, by_id["i-advice"].scored_in_state) == (0, False)
    assert (by_id["i-rush"].score, by_id["i-rush"].scored_in_state) == (0, False)
    # The input is not mutated.
    assert feedback[1].score == 10 and feedback[1].scored_in_state


def test_any_listed_behaviour_in_an_instruction_counts():
    instructions = [_instruction("i-mixed", ["b-advice", "b-reflect"])]
    result = apply_state_counting([_fb("i-mixed")], instructions, STATES, 0)
    assert result[0].score == 10 and result[0].scored_in_state


def test_state_without_a_list_counts_everything():
    feedback = [_fb("i-advice"), _fb("i-rush", -10, BAD)]
    result = apply_state_counting(feedback, INSTRUCTIONS, STATES, current_score=100)
    assert [f.score for f in result] == [10, -10]
    assert all(f.scored_in_state for f in result)


def test_state_is_resolved_from_the_current_score():
    feedback = [_fb("i-advice")]
    assert apply_state_counting(feedback, INSTRUCTIONS, STATES, 69)[0].score == 0
    assert apply_state_counting(feedback, INSTRUCTIONS, STATES, 70)[0].score == 10


@pytest.mark.parametrize("states", [None, []])
def test_no_states_is_a_no_op(states):
    feedback = [_fb("i-advice")]
    assert apply_state_counting(feedback, INSTRUCTIONS, states, 0) is feedback


def test_older_payload_without_behaviour_ids_scores_nothing_in_a_listed_state():
    # An instruction whose ids never arrived cannot match a list: it is reported,
    # not silently scored. Only reachable with an ally-be older than the states
    # that carry lists, which cannot happen in one release.
    instructions = [
        SimulationBehaviorInstruction(
            behaviorInstructionId="i-old", category=GOOD, behaviors=["x"], score=10
        )
    ]
    result = apply_state_counting([_fb("i-old")], instructions, STATES, 0)
    assert result[0].score == 0 and not result[0].scored_in_state


@pytest.mark.parametrize(
    "state, expected",
    [
        (None, None),
        ({}, None),
        ({"countedBehaviorIds": []}, None),
        ({"countedBehaviorIds": ["", "  "]}, None),
        ({"countedBehaviorIds": "b-1"}, None),
        ({"countedBehaviorIds": ["b-1", 2, "b-2"]}, {"b-1", "b-2"}),
    ],
)
def test_counted_behavior_ids(state, expected):
    assert counted_behavior_ids(state) == expected


def test_a_broken_state_config_keeps_the_score():
    broken_instructions = [SimpleNamespace(behavior_instruction_id="i-advice")]
    feedback = [_fb("i-advice")]
    result = apply_state_counting(feedback, broken_instructions, STATES, 0)
    # No behaviour ids → not counted, but nothing raised.
    assert result[0].score == 0


def test_scored_only():
    feedback = [_fb("a"), _fb("b")]
    feedback[1].scored_in_state = False
    assert [f.behavior_instruction_id for f in scored_only(feedback)] == ["a"]
    assert scored_only(None) == []


def test_behavior_ids_parse_from_room_metadata():
    parsed = SimulationBehaviorInstruction.model_validate(
        {
            "behaviorInstructionId": "i",
            "category": "SHOULD_DO",
            "behaviors": ["Reflected feelings"],
            "behaviorIds": ["b-reflect"],
            "score": 10,
        }
    )
    assert parsed.behavior_ids == ["b-reflect"]
