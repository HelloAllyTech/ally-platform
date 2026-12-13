"""IDEA-0845: a course spot continuing an earlier session starts at a given score."""

import pytest

from app.core.graph.prompt import _resolve_simulation_state_by_score
from app.core.scenario.base import Scenario
from app.core.scoring.score_keeper import ScoreKeeper

STATES = [
    {"name": "Guarded", "scoreLower": 0, "scoreUpper": 100},
    {"name": "Opening up", "scoreLower": 100, "scoreUpper": 200},
    {"name": "Ready to end", "scoreLower": 200, "scoreUpper": 300},
]

PROMPT_DATA = {
    "name": "Ravi",
    "age": "40",
    "gender": "male",
    "currentLocation": "Pune",
    "context": "Session",
    "lifeHistory": "Background.",
    "openingStatements": ["Hi"],
}


@pytest.mark.unit
def test_defaults_to_zero():
    assert ScoreKeeper().get_total_score() == 0
    assert ScoreKeeper().initial_score == 0


@pytest.mark.unit
@pytest.mark.asyncio
async def test_initial_score_counts_in_total_but_not_in_buckets():
    keeper = ScoreKeeper(initial_score=100)
    await keeper.add_behavior_score(20)
    await keeper.add_event_score(-5)
    assert keeper.get_total_score() == 115
    assert keeper.behavior_score == 20
    assert keeper.event_score == -5


@pytest.mark.unit
def test_session_resumes_in_the_state_it_was_started_at():
    keeper = ScoreKeeper(initial_score=100)
    state = _resolve_simulation_state_by_score(STATES, keeper.get_total_score())
    assert state["name"] == "Opening up"


@pytest.mark.unit
@pytest.mark.parametrize(
    "raw, expected",
    [(None, 0), ("", 0), ("abc", 0), (100, 100), ("150", 150), (99.6, 100)],
)
def test_prompt_data_reads_initial_score(raw, expected):
    data = dict(PROMPT_DATA)
    if raw is not None:
        data["initialScore"] = raw
    result = Scenario._build_prompt_data({"promptData": data})
    assert result is not None
    assert result.initial_score == expected
