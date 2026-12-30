"""12-28: the answers Decisions is sorted by. The decision model is faked here."""

import pytest

from app.core.llm import decision as dm
from app.core.product_hub import ranking
from app.core.product_hub.ranking import RankRequest, rank

LANES = [{"id": "s1", "statement": "Trainers trust the feedback"}]
PAST = [
    {"title": "Longer reports", "accepted": True},
    {"title": "Colour themes", "accepted": False, "reason": "Not a priority."},
]


@pytest.fixture
def asked(monkeypatch):
    seen = []

    async def decide(state, questions, **_):
        seen.append((state, questions))
        if "broken" in state:
            raise dm.DecisionError("down")
        yes = dm.Answer
        answers = {
            "impact": yes("score", 1.5),
            "lane": yes("choice", 0.8, choice="l0", probabilities={"l0": 0.8}),
            "owner": yes("noul", 0.2),
            "like": yes("choice", 0.9, choice="d1", probabilities={"d1": 0.9}),
        }
        return dm.Decision("m", {k: answers[k] for k in questions}, 0.0, 1, 1)

    monkeypatch.setattr(dm, "decide", decide)
    monkeypatch.setattr(ranking, "emit_llm_usage", lambda *a, **k: None)
    return seen


def req(*titles, **over):
    items = [{"id": t, "title": t} for t in titles]
    body = {"items": items, "lanes": LANES, "decisions": PAST, **over}
    return RankRequest.model_validate(body)


@pytest.mark.asyncio
async def test_every_answer_comes_back_and_the_reason_is_read(asked):
    [r] = (await rank(req("Dark mode"))).items
    assert (r.checked, r.lane_id, r.fit, r.impact) == (True, "s1", 0.8, 0.5)
    assert (r.owner, r.like) == (0.2, 1)
    assert "TURNED DOWN: Colour themes. Why: Not a priority." in asked[1][0]
    # What was decided before never colours the strategy answer.
    assert "DECIDED" not in asked[0][0]


@pytest.mark.asyncio
async def test_what_came_of_an_accepted_one_is_read(asked):
    past = [{**PAST[0], "result": "It did not pay off."}, PAST[1]]
    await rank(req("Dark mode", decisions=past))
    assert "ACCEPTED: Longer reports. After release: It did not pay off." in asked[1][0]


@pytest.mark.asyncio
async def test_one_that_cannot_be_judged_never_fails_the_rest(asked):
    out = (await rank(req("broken", "Dark mode"))).items
    assert [r.checked for r in out] == [False, True]


@pytest.mark.asyncio
async def test_with_nothing_decided_yet_nobody_is_guessed_at(asked):
    [r] = (await rank(req("Dark mode", decisions=[]))).items
    assert r.checked and r.owner is None and r.like is None
    assert set(asked[0][1]) == {"impact", "lane"}
