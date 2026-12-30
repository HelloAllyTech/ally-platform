"""12-29: a person's own PRD goes through the checks the agent's does."""

from __future__ import annotations

import pytest

from app.core.product_hub.generator.one_page import read_critique
from app.core.product_hub.page_check import PageCheckRequest, check_page
from tests.core.product_hub.generator_fakes import RuleModel, one_page
from tests.core.product_hub.test_generator_one_page import METRIC, PAST, UNMEASURED

WONT = [{"id": "w1", "statement": "We don't build payroll."}]


async def check(model=None, **over):
    model = model or RuleModel()
    body = {
        "runId": "r1",
        "title": "Export scores",
        "prd": "Trainers retype scores each week.",
        "metrics": [METRIC],
        "wontDo": WONT,
        "writer": {"model": "gemini-3-flash-preview"},
        "critic": {"model": "gemini-2.5-flash"},
        **over,
    }

    def factory(*_, **__):
        return model

    out = await check_page(PageCheckRequest.model_validate(body), factory)
    return out, model


@pytest.mark.asyncio
async def test_the_first_page_is_written_from_the_interview_and_passes():
    out, model = await check()
    assert out.passed and out.fault is None and out.status == "ok"
    assert (out.one_page["bet"]["from"], out.one_page["bet"]["to"]) == (30, 45)
    assert out.mini_prd.user_stories == ["A trainer can export."]
    assert [c.answer for c in out.checks] == ["yes"] * 4
    assert model.log == ["submit_one_page", "submit_critique"]
    assert out.cost_usd >= 0


@pytest.mark.asyncio
async def test_what_the_critic_wants_is_written_in_once():
    out, model = await check(RuleModel(critic_no={"believable": 1}))
    assert out.passed
    assert model.log == ["submit_one_page", "submit_critique"] * 2
    out, model = await check(
        RuleModel(critic_no={"believable": 2}, critic_word="fix"),
    )
    # A bet it still doubts after the rewrite stops it, as for the agent's own.
    assert not out.passed and out.checks[0].answer == "fix"
    assert model.log.count("submit_one_page") == 2


@pytest.mark.asyncio
async def test_a_bet_code_refuses_never_reaches_the_critic():
    wrong = {"to": "20"}
    out, model = await check(RuleModel(page=wrong, better_page=wrong))
    assert not out.passed and "should go up from 30" in out.fault
    # The page still comes back, for the person to put right.
    assert out.one_page["bet"]["to"] == 20 and "submit_critique" not in model.log


@pytest.mark.asyncio
async def test_a_persons_changes_are_checked_and_never_rewritten():
    mine = one_page([METRIC], {"to": 34, "from": 99})
    out, model = await check(onePage=mine, askedFor=["Aim lower."])
    assert out.passed and model.log == ["submit_critique"]
    assert (out.one_page["bet"]["from"], out.one_page["bet"]["to"]) == (30, 34)
    out, model = await check(
        RuleModel(critic_no={"believable": 1}, critic_word="fix"), onePage=mine
    )
    assert not out.passed and model.log == ["submit_critique"]
    out, model = await check(onePage=mine, metrics=[UNMEASURED])
    assert "no value today" in out.fault and model.log == []


@pytest.mark.asyncio
async def test_something_we_said_we_wont_do_names_the_statement():
    out, _ = await check(RuleModel(breaks="w1"))
    assert not out.passed and out.against == WONT[0]["statement"]


@pytest.mark.asyncio
async def test_nobody_judging_it_is_not_a_no():
    out, _ = await check(budgetUsd=0)
    assert out.status == "budget" and not out.passed and out.checks == []


@pytest.mark.asyncio
async def test_a_persons_page_is_judged_by_the_same_record():
    _, model = await check(pastBets=[PAST])
    for step in ("submit_one_page", "submit_critique"):
        assert "People muted it." in model.asked[step][0]


def test_a_check_left_out_is_not_a_yes():
    said = read_critique({"believable": {"answer": "yes"}}, {}, last=False)
    assert said.stops == ["objection_answered", "not_built", "checkable"]
