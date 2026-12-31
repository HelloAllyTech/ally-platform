"""A bet on the number its own work moves: where today's number comes from, and the
critic's three further checks (the note kept, only a bug, one PRD per root cause)."""

from __future__ import annotations

import pytest

from app.core.product_hub.generator.drafter import read_claims
from app.core.product_hub.generator.one_page import counts_same, says_number
from app.core.product_hub.generator.reviewer import one_per_cause, released_near
from app.core.product_hub.generator.schemas import MetricIn
from tests.core.product_hub.generator_fakes import RuleModel
from tests.core.product_hub.test_generator_asking import (
    go,
    idea,
    planted,
    reasons,
    signal,
)
from tests.core.product_hub.test_generator_one_page import METRIC

__all__ = ["planted"]

MADE_OF = "Average of 2 groups: North 18 (12 people), South 42 (30 people)."
HOW = "Share of people who practise in a week with at least one roleplay. No tests."
#: Only what the product counts itself says where a number stands today.
COUNT = "org_usage:retyped"
RESULT = {
    "what": "scores typed in twice each week",
    "unit": "scores",
    "better": "down",
    "from": "40",
    "sourceRef": COUNT,
    "to": "10",
    "collect": "",
}


UNCOUNTED = {"from": "", "to": "", "sourceRef": "", "collect": "Count for two weeks."}


def counted(n: int = 1, **over):
    """An idea whose first note gives a number."""
    first = {**signal(10 * n, "7"), "quote": "We typed 40 scores twice last week."}
    figure = {
        **first,
        "ref": COUNT,
        "source": "org_usage",
        "sourceRef": COUNT,
        "noteId": None,
        "authorUserId": None,
        "quote": "40 scores a week were typed in twice.",
    }
    return idea(n, signals=[first, signal(10 * n + 1, "8"), figure], **over)


def with_result(**over):
    return {"result": {**RESULT, **over}}


async def run(model=None, *ideas, **over):
    """Too little money for a session: written the short way (test_generator_session
    has the sessions)."""
    return await go(
        model or RuleModel(page=with_result()),
        *(ideas or [counted()]),
        metrics=[{**METRIC, "madeOf": MADE_OF, "how": HOW}],
        directResult=True,
        **{"budgetUsd": 0.5, **over},
    )


@pytest.mark.asyncio
async def test_the_bet_promises_its_own_number_and_none_for_the_company_metric():
    p, model = await run()
    bet = p.drafts[0].one_page.bet
    assert (bet.from_, bet.to) == (30, None)
    assert (bet.result.from_, bet.result.to, bet.result.better) == (40, 10, "down")
    wire = p.wire()["drafts"][0]["onePage"]["bet"]["result"]
    assert wire["from"] == 40 and wire["sourceRef"] == COUNT
    # The writer and the critic both read what the metric is made of.
    for step in ("submit_draft", "submit_critique"):
        assert MADE_OF in model.asked[step][0]


@pytest.mark.asyncio
async def test_an_older_ally_be_gets_the_page_as_before():
    p, model = await go(RuleModel(page=with_result()), counted(), metrics=[METRIC])
    assert p.report.sessions == {}
    bet = p.drafts[0].one_page.bet
    assert bet.to == 45 and bet.result is None
    assert "same_cause" not in model.asked["submit_critique"][0]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "wrong,said",
    [
        ({"from": "41"}, "does not say that number"),
        ({"sourceRef": "made-up"}, "does not say that number"),
        # The company metric's own number, under another name.
        ({"from": "42", "sourceRef": "m1"}, "does not say that number"),
        ({"to": "60"}, "should go down from 40"),
        ({"to": ""}, "where the number should get to"),
        ({"what": "Weekly practice"}, "Name the number this work moves"),
        # What the metric counts, in the same words but for one or two.
        (
            {"what": "people who practise in a week with one roleplay"},
            "Name the number this work moves",
        ),
        ({"what": ""}, "does not say what number"),
        ({"from": "", "to": ""}, "will count it first"),
        ({"unit": "%", "to": "-5"}, "between 0 and 100"),
    ],
)
async def test_a_number_no_source_gives_is_refused(wrong, said):
    bad = with_result(**wrong)
    p, model = await run(RuleModel(page=bad, better_page=with_result()))
    assert len(p.drafts) == 1 and said in model.asked["submit_rewrite"][0]
    p, _ = await run(RuleModel(page=bad, better_page=bad))
    assert p.drafts == [] and said in reasons(p)[0]


@pytest.mark.asyncio
async def test_a_number_from_a_note_is_not_todays_number():
    p, _ = await run(RuleModel(page=with_result(sourceRef="note:s10")))
    result = p.drafts[0].one_page.bet.result
    assert (result.from_, result.to, result.source_ref) == (None, None, "")
    assert result.collect


@pytest.mark.asyncio
async def test_a_number_nobody_has_is_counted_first_and_has_no_target_yet():
    p, _ = await run(RuleModel(page=with_result(**{**UNCOUNTED, "to": "9"})))
    result = p.drafts[0].one_page.bet.result
    assert (result.from_, result.to) == (None, None) and result.collect


@pytest.mark.asyncio
async def test_what_a_note_asked_for_and_lost_gets_the_rewrite_then_shows():
    p, model = await run(
        RuleModel(
            page=with_result(), better_page=with_result(), critic_no={"keeps_note": 1}
        )
    )
    assert "The pilot was lost." in model.asked["submit_rewrite"][0]
    assert p.drafts[0].one_page.critic.open == []
    p, _ = await run(
        RuleModel(
            page=with_result(), better_page=with_result(), critic_no={"keeps_note": 9}
        )
    )
    critic = p.drafts[0].one_page.critic
    # Something to weigh, not a doubt about the bet.
    assert critic.open == ["The pilot was lost."] and not critic.doubted


@pytest.mark.asyncio
async def test_only_a_bug_goes_to_bug_hunter_unless_a_person_asked_for_it():
    p, model = await run(RuleModel(page=with_result(), bug=True))
    assert p.drafts == [] and "for Bug Hunter: It crashes." in reasons(p)[0]
    assert "submit_rewrite" not in model.log
    p, _ = await run(RuleModel(page=with_result(), bug=True), counted(picked=True))
    assert "Only a bug fix: It crashes." in [d.text for d in p.drafts[0].doubts]


@pytest.mark.asyncio
async def test_one_prd_for_each_root_cause():
    waiting = [{"title": "Sheet export", "summary": "Retyping."}]
    p, _ = await run(
        RuleModel(page=with_result(), same_cause="Sheet export"), waitingPrds=waiting
    )
    assert p.drafts == [] and "Sheet export" in reasons(p)[0]
    # In one run the first stays, and the later one goes.
    two = [counted(1, title="First"), counted(2, title="Second")]
    page = with_result(**UNCOUNTED)
    p, _ = await run(RuleModel(page=page, same_cause="First"), *two)
    assert [d.theme_key for d in p.drafts] == ["offline-1"]
    assert "First" in reasons(p)[0]


@pytest.mark.asyncio
async def test_a_neighbour_that_leaves_the_problem_is_no_repeat():
    waiting = [{"title": "Sheet export", "summary": "Retyping."}]
    model = RuleModel(page=with_result(), same_cause="Sheet export", still_needed="yes")
    p, _ = await run(model, waitingPrds=waiting)
    assert len(p.drafts) == 1


@pytest.mark.asyncio
async def test_polish_is_no_doubt_and_a_fix_is():
    async def critic(word):
        page = with_result()
        model = RuleModel(
            page=page, better_page=page, critic_no={"believable": 9}, critic_word=word
        )
        p, model = await run(model)
        return p.drafts[0].one_page.critic, model

    said, model = await critic("better")
    assert not said.doubted and said.open == []
    # It is still said, for whoever builds it; no rewrite is spent on it.
    assert said.believable == "believable is weak."
    assert "submit_rewrite" not in model.log
    said, _ = await critic("fix")
    assert said.doubted and said.open


@pytest.mark.asyncio
@pytest.mark.parametrize("counts", ["company_metric", "itself"])
async def test_a_number_that_shows_nothing_is_rewritten_then_doubted(counts):
    page = with_result()
    p, model = await run(RuleModel(page=page, better_page=page, counts=counts))
    assert "It counts opens." in model.asked["submit_rewrite"][0]
    critic = p.drafts[0].one_page.critic
    assert critic.doubted and critic.open == [
        "The bet needs another number of its own. It counts opens."
    ]


@pytest.mark.asyncio
async def test_a_decision_for_the_team_is_no_prd_unless_a_person_asked_for_it():
    p, _ = await run(RuleModel(page=with_result(), internal=True))
    assert p.drafts == [] and "decision for the team" in reasons(p)[0]
    p, _ = await run(RuleModel(page=with_result(), internal=True), counted(picked=True))
    assert "A decision for the team: It is a policy." in [
        d.text for d in p.drafts[0].doubts
    ]


def test_the_critic_reads_the_finished_work_near_a_draft():
    done = {"code": "OPP-1", "title": "A", "problem": "p", "stage": "released"}
    open_ = {"code": "OPP-2", "title": "B", "stage": "planned"}
    near = released_near({"duplicates": [done, open_], "similar": [done]})
    assert [o["code"] for o in near] == ["OPP-1"]


def test_a_metric_is_known_by_what_it_counts():
    metric = MetricIn(
        id="m1",
        name="New tools used",
        how="Share of new tools that get a message from a real person within 30 days "
        "of being started. Target: 40%.",
    )
    same = "new tools that get a message from a real person within 30 days"
    assert counts_same(same, metric) and counts_same("new tools used", metric)
    assert not counts_same("messages from a real person", metric)
    assert not counts_same("tools left half built after 30 days by a person", metric)
    assert not counts_same("", metric)


def test_nothing_is_dropped_for_one_that_did_not_pass():
    def same(key, passed=True):
        return {"passed": passed, "same_as": {"key": key, "reason": "Same."}}

    ok = {"passed": True}
    assert one_per_cause({"a": ok, "b": same("a")}) == {
        "b": {"passed": False, "reason": "Same."}
    }
    assert one_per_cause({"a": {"passed": False}, "b": same("a")}) == {}
    assert one_per_cause({"b": same("a")}) == {}
    assert set(one_per_cause({"a": ok, "b": same("a"), "c": same("b")})) == {"b", "c"}


def test_a_number_is_found_as_written_or_rounded():
    assert says_number("35.2% of 1,204 turns", 35.2)
    assert says_number("35.2% of 1,204 turns", 1204)
    assert says_number("35.2%", 35)
    assert not says_number("35.2%", 36)
    assert not says_number("", 0)


def test_what_a_metric_says_is_not_a_claim():
    metrics = [MetricIn(id="m1", name="Weekly practice", direction="up")]
    signals = {"s1": {"ref": "s1"}}

    def kept(text, *refs):
        raw = [{"section": "why", "text": text, "signalRefs": list(refs)}]
        return len(read_claims(raw, signals, metrics))

    assert kept("Weekly practice is low.") == 0
    assert kept("It is low.", "m1") == 0
    assert kept("Weekly practice is low.", "s1") == 1
    # Any other claim without a source still fails its review.
    assert kept("People stop early.") == 1
