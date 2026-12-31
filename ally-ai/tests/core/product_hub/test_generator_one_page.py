"""12-29: the one-page PRD, its code checks, the critic, and writing one again."""

from __future__ import annotations

from datetime import date

import pytest
from langgraph.store.memory import InMemoryStore

from app.core.product_hub.generator import memory as mem
from app.core.product_hub.generator.one_page import one_page_fault, read_one_page, whole
from app.core.product_hub.generator.schemas import GeneratorRunRequest
from tests.core.product_hub.generator_fakes import RuleModel, one_page
from tests.core.product_hub.test_generator_asking import go, idea, planted, reasons

__all__ = ["planted"]

METRIC = {
    "id": "m1",
    "name": "Weekly practice",
    "unit": "%",
    "value": 30,
    "direction": "up",
}
UNMEASURED = {**METRIC, "value": None}


async def run(model=None, *ideas, metrics=(METRIC,), **over):
    return await go(model, *ideas, metrics=list(metrics), **over)


@pytest.mark.asyncio
async def test_without_metrics_nothing_changes():
    p, model = await go(None, idea())
    assert p.drafts[0].one_page is None
    assert "submit_critique" not in model.log
    assert "onePage" not in model.asked["submit_draft"][0]


@pytest.mark.asyncio
async def test_the_bet_starts_from_the_metrics_own_value():
    # The model may not write today's value: what it says is ignored.
    p, model = await run(RuleModel(page={"from": 99}), idea())
    page = p.drafts[0].one_page
    assert (page.bet.from_, page.bet.to, page.bet.metric_id) == (30, 45, "m1")
    # A ref the draft does not have is not a source.
    assert page.bet.because_refs == []
    assert page.critic.believable == "believable holds."
    assert model.log.count("submit_critique") == 1
    wire = p.wire()["drafts"][0]["onePage"]["bet"]
    assert wire["from"] == 30 and "from_" not in wire


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "wrong,said",
    [
        ({"metricId": "made-up"}, "names no metric"),
        ({"to": "20"}, "should go up from 30"),
        ({"to": "a lot"}, "where the metric should get to"),
        ({"by": "2020-01-01"}, "date in the next year"),
        ({"because": ""}, "why the metric should move"),
    ],
)
async def test_a_bad_bet_is_written_again_once_before_any_review(wrong, said):
    p, model = await run(RuleModel(page=wrong), idea())
    assert len(p.drafts) == 1 and model.log.count("submit_rewrite") == 1
    assert model.log.count("submit_review") == 1
    assert said in model.asked["submit_rewrite"][0]
    p, _ = await run(RuleModel(page=wrong, better_page=wrong), idea())
    assert p.drafts == [] and p.held == [] and said in reasons(p)[0]


@pytest.mark.asyncio
@pytest.mark.parametrize("metrics,ok", [((UNMEASURED,), False), ((METRIC,), True)])
async def test_a_metric_with_no_value_needs_a_way_to_get_one(metrics, ok):
    p, _ = await run(None, idea(), metrics=metrics)
    assert bool(p.drafts) == ok
    plan = {"collect": "Count it for two weeks first.", "to": ""}
    p, _ = await run(RuleModel(page=plan), idea(), metrics=(UNMEASURED,))
    bet = p.drafts[0].one_page.bet
    assert (bet.from_, bet.to) == (None, None) and bet.collect


@pytest.mark.asyncio
@pytest.mark.parametrize("word", ["no", "fix"])
async def test_a_bet_the_critic_doubts_gets_one_rewrite_then_shows_with_the_doubt(word):
    p, model = await run(
        RuleModel(critic_no={"believable": 1}, critic_word=word), idea()
    )
    assert "believable is weak." in model.asked["submit_rewrite"][0]
    assert p.drafts[0].one_page.critic.doubted is False
    p, model = await run(
        RuleModel(critic_no={"believable": 9}, critic_word=word), idea()
    )
    critic = p.drafts[0].one_page.critic
    assert critic.doubted and critic.open == ["believable is weak."]
    assert model.log.count("submit_rewrite") == 1


@pytest.mark.asyncio
async def test_what_ally_already_has_is_dropped():
    p, _ = await run(RuleModel(critic_no={"not_built": 9}), idea())
    assert p.drafts == []
    assert reasons(p)[0].startswith("Ally already has this: not_built is weak.")


@pytest.mark.asyncio
async def test_what_the_critic_wants_better_gets_one_try_then_shows():
    model = RuleModel(critic_no={"checkable": 1}, critic_word="fix")
    p, model = await run(model, idea())
    assert p.drafts[0].one_page.critic.open == []
    # The second reading judges its own points, not new ones.
    again = model.asked["submit_critique"][1]
    assert "youAskedFor" in again and "checkable is weak." in again
    assert "youAskedFor" not in model.asked["submit_critique"][0]
    p, model = await run(
        RuleModel(critic_no={"checkable": 9}, critic_word="fix"), idea()
    )
    assert p.drafts[0].one_page.critic.open == ["checkable is weak."]
    assert model.log.count("submit_critique") == 2


@pytest.mark.asyncio
async def test_a_rewrite_that_breaks_the_bet_leaves_the_first_version():
    broken = RuleModel(
        critic_no={"believable": 1}, critic_word="fix", better_page={"to": "1"}
    )
    p, _ = await run(broken, idea())
    page = p.drafts[0].one_page
    assert page.bet.to == 45 and page.critic.open == ["believable is weak."]


class Down(RuleModel):
    """A model whose `down` call fails after answering it `after` times."""

    down: str = ""
    after: int = 0

    def _generate(self, messages, stop=None, run_manager=None, **kw):
        if self.down in self.bound and self.log.count(self.down) >= self.after:
            raise RuntimeError("down")
        return super()._generate(messages, stop, run_manager, **kw)


@pytest.mark.asyncio
@pytest.mark.parametrize("down,after", [("submit_rewrite", 0), ("submit_critique", 1)])
async def test_a_failed_call_after_the_doubt_shows_the_first_version(down, after):
    fakes = Down(critic_no={"believable": 1}, critic_word="fix", down=down, after=after)
    p, _ = await run(fakes, idea())
    assert p.drafts[0].one_page.critic.open == ["believable is weak."]


@pytest.mark.asyncio
async def test_a_page_no_critic_has_read_is_tried_again_another_day():
    p, _ = await run(Down(down="submit_critique"), idea())
    assert p.drafts == [] and reasons(p)[0].startswith("not reviewed")


@pytest.mark.asyncio
async def test_the_writer_and_the_critic_know_what_day_it_is():
    _, model = await run(RuleModel(critic_no={"believable": 1}), idea())
    today = date.today().isoformat()
    for step in ("submit_draft", "submit_rewrite", "submit_critique"):
        assert f'"today": "{today[:4]}-' in model.asked[step][0]


@pytest.mark.asyncio
async def test_what_we_wont_do_is_dropped_in_its_own_words():
    spec = {"nonGoals": [{"id": "g9", "statement": "No live crisis calls."}]}
    p, model = await run(RuleModel(breaks="g9"), idea(), goalSpec=spec)
    assert p.drafts == [] and "submit_rewrite" not in model.log
    assert "No live crisis calls." in reasons(p)[0]
    # An id that was never sent breaks nothing.
    p, _ = await run(RuleModel(breaks="g1"), idea(), goalSpec=spec)
    assert len(p.drafts) == 1


@pytest.mark.asyncio
async def test_one_sent_back_is_written_again_with_the_comment():
    store = InMemoryStore()
    await mem.put_theme(store, "offline-1", {"status": "drafted", "runId": "r0"})
    earlier = {"summary": "The old one.", "prd": {"pain": "Old words."}, "claims": []}
    back = idea(again=True, ownerComment="Make it smaller.", draft=earlier)
    p, model = await run(None, back, store=store)
    assert len(p.drafts) == 1, reasons(p)
    asked = model.asked["submit_draft"][0]
    assert "Make it smaller." in asked and "Old words." in asked
    # The same theme, not sent back, is still one it already proposed.
    p, _ = await run(None, idea(), store=store)
    assert p.drafts == []


PAST = {
    "title": "Weekly nudge",
    "metricId": "m1",
    "metric": "Weekly practice",
    "promised": "From 20% to 40% by 2026-10-01.",
    "happened": "From 20% to 21%.",
    "result": "no",
    "report": "People muted it.",
}


@pytest.mark.asyncio
async def test_the_writer_and_the_critic_read_what_became_of_earlier_bets():
    _, model = await run(None, idea(), pastBets=[PAST])
    for step in ("submit_draft", "submit_critique"):
        assert "People muted it." in model.asked[step][0]
    assert "pastBets is what earlier PRDs promised" in model.asked["submit_draft"][0]
    # With none, the writer is not told about a record that isn't there.
    _, model = await run(None, idea())
    assert "pastBets" not in model.asked["submit_draft"][0]


@pytest.mark.asyncio
async def test_what_the_product_owner_answered_is_read_by_writer_and_critic():
    said = {"asked": "Who comes first?", "answer": "Night staff.", "on": "2026-12-30"}
    _, model = await run(None, idea(), ownerSaid=[said])
    for step in ("submit_draft", "submit_critique"):
        assert "Night staff." in model.asked[step][0]
    assert "never today's number" in model.asked["submit_draft"][0]
    assert "ask for no other source" in model.asked["submit_critique"][0]
    _, model = await run(None, idea())
    for step in ("submit_draft", "submit_critique"):
        assert "ownerSaid" not in model.asked[step][0]


def test_a_metric_that_should_fall_must_fall():
    req = GeneratorRunRequest.model_validate(
        {
            "runId": "r",
            "runToken": "t",
            "budgetUsd": 1,
            "metrics": [{**METRIC, "direction": "down"}],
        }
    )
    day = date.today()

    def fault(to: str):
        raw = one_page([METRIC], {"to": to})
        return one_page_fault(req, read_one_page(raw, req, [], str), day)

    assert fault("10") is None
    assert "should go down from 30" in fault("40")
    assert one_page_fault(req, None, day)


def test_a_long_text_ends_with_a_sentence():
    said = "One thing is true. " * 30
    assert whole(said).endswith("true.") and 380 < len(whole(said)) <= 400
    assert whole("word " * 200).endswith("word…") and len(whole("word " * 200)) <= 400
    assert whole("Short, and left alone") == "Short, and left alone"
