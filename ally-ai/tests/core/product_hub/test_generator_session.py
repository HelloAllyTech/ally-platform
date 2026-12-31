"""A PRD session: the lead's tools, the mark a PRD must reach, and how one ends."""

from __future__ import annotations

import json

import pytest
from langgraph.store.memory import InMemoryStore

from app.core.product_hub.generator.fake_gateway import tool_defs
from app.core.product_hub.generator.session_skills import (
    MARKS,
    SPECIALISTS,
    marks_of,
    short_of,
)
from tests.core.product_hub.generator_fakes import RuleModel
from tests.core.product_hub.test_generator import run_week, submitted, with_codebase
from tests.core.product_hub.test_generator_asking import body, planted, reasons
from tests.core.product_hub.test_generator_direct_result import UNCOUNTED, counted
from tests.core.product_hub.test_generator_direct_result import with_result as page
from tests.core.product_hub.test_generator_one_page import METRIC

__all__ = ["planted"]
KEY = "offline-1"


async def hold(**model):
    over = {
        "metrics": [METRIC],
        "directResult": True,
        "tools": tool_defs(),
        **model.pop("over", {}),
    }
    rule = RuleModel(page=page(**UNCOUNTED), **model)
    result, gw, rule = await run_week(InMemoryStore(), body(counted(), **over), rule)
    p = submitted(gw)
    return p, rule, gw, p.report.sessions.get(KEY), result


def whats(session):
    return [x["what"] for x in session["log"]]


@pytest.mark.asyncio
async def test_a_session_thinks_writes_and_publishes_what_passed(monkeypatch):
    with_codebase(monkeypatch)
    p, model, gw, s, _ = await hold()
    assert s["outcome"] == "published" and s["versions"] == 1
    assert whats(s)[-3:] == ["write", "evaluate", "publish"]
    assert set(whats(s)[:3]) == {
        "research:analytics",
        "research:code",
        "skill:problem",
    }
    [d] = p.drafts
    # What a desk made up is not a source; what its tool returned is.
    refs = {x.ref for x in d.signals}
    assert "made-up" not in refs
    assert any(x.source == "codebase" for x in d.signals), (refs, s["log"][:3])
    # The writer reads the team; the evaluator reads the facts, not the reasoning.
    wrote, judged = model.asked["submit_draft"][0], model.asked["submit_evaluation"][0]
    assert "Do as problem says." in wrote and "Keep the work safe" in wrote
    assert "Do as problem says." not in judged and "Some people do." in judged
    assert "submit_rewrite" not in model.log
    assert d.one_page.critic


@pytest.mark.asyncio
async def test_a_weak_version_is_written_again_with_what_it_lacks():
    p, model, _, s, _ = await hold(marks=[{"cause": 3}, 5])
    assert s["versions"] == 2 and len(p.drafts) == 1
    again = model.asked["submit_draft"][1]
    assert "cause is 3, needs 4" in again and '"lastVersion"' in again


@pytest.mark.asyncio
async def test_nothing_good_enough_closes_with_no_prd():
    p, _, _, s, result = await hold(marks=[3])
    assert p.drafts == [] and s["outcome"] == "closed"
    assert reasons(p) == ["session closed: It stayed thin."]
    assert result["status"] == "finished"


@pytest.mark.asyncio
async def test_only_a_version_that_passed_can_be_published():
    write = ("write_prd", {"direction": "Go."})
    p, _, _, s, _ = await hold(
        turns=[[("publish_prd", {})], [write], [("publish_prd", {})]], marks=[2]
    )
    assert p.drafts == [] and "publish" not in whats(s)
    # A second version is not covered by the first one's marks: the first goes forward.
    p, _, _, s, _ = await hold(
        turns=[
            [write],
            [("evaluate_prd", {})],
            [write],
            [("publish_prd", {})],
        ]
    )
    assert len(p.drafts) == 1 and s["log"][-1]["version"] == 1


@pytest.mark.asyncio
async def test_a_rewrite_that_fails_never_loses_the_version_that_passed():
    write, judge = ("write_prd", {"direction": "Go."}), ("evaluate_prd", {})
    close = ("close_session", {"reason": "Enough."})
    p, _, _, s, _ = await hold(
        turns=[[write], [judge], [write], [judge], [close]], marks=[5, 2]
    )
    assert s["versions"] == 2 and s["outcome"] == "published"
    assert len(p.drafts) == 1 and s["log"][-1]["version"] == 1


@pytest.mark.asyncio
async def test_the_reviewers_and_critics_no_counts_whatever_the_marks():
    p, model, _, s, _ = await hold(bug=True)
    assert p.drafts == [] and s["outcome"] == "closed"
    assert any("for Bug Hunter" in x for e in s["log"] for x in e.get("lacks") or []), s


@pytest.mark.asyncio
async def test_a_lead_that_breaks_leaves_the_idea_to_be_tried_again():
    p, _, _, s, _ = await hold(lead_breaks=True)
    assert p.drafts == [] and s["outcome"] == "broke"
    # ally-be puts back what starts with these words (`notJudged`).
    assert reasons(p)[0].startswith("not reviewed (session")


@pytest.mark.asyncio
async def test_without_money_for_a_session_the_prd_is_written_the_short_way():
    p, model, _, s, _ = await hold(over={"budgetUsd": 0.5})
    assert s is None and len(p.drafts) == 1
    assert "submit_evaluation" not in model.asked


@pytest.mark.asyncio
async def test_unknown_names_get_an_answer_and_cost_nothing():
    ask = {"desk": "oracle", "questions": ["Why?"]}
    who = {"specialist": "poet", "task": "Sing."}
    _, model, _, s, _ = await hold(turns=[[("research", ask), ("consult", who)]])
    assert s["outcome"] == "published" and "research:oracle" not in whats(s)


def test_the_mark():
    good = {k: 4 for k in MARKS}
    assert short_of(good) == []
    assert short_of({**good, "clarity": 3, "risk": 5}) == []
    assert short_of({**good, "solution": 3}) == ["solution is 3, needs 4"]
    fair = {**good, "clarity": 3, "risk": 3}
    assert short_of(fair) == []
    assert short_of({**fair, "scope": 3}) == ["the average is 3.67, needs 3.70"]
    # A mark it left out, or that is no mark, is the lowest.
    assert marks_of({"risk": {"score": 9}, "scope": {"score": True}})["scope"] == 1
    assert marks_of({"risk": {"score": 9}})["risk"] == 5


def test_every_specialist_concludes_last_and_cites():
    for who in SPECIALISTS.values():
        order = list(who.schema["properties"])
        assert order[-3:] == ["conclusion", "refs", "askNext"]
        assert json.dumps(who.schema)
