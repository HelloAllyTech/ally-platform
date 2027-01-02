"""A PRD session: the lead's tools, the mark a PRD must reach, and how one ends."""

from __future__ import annotations

import json
from types import SimpleNamespace

import pytest
from langgraph.store.memory import InMemoryStore

from app.core.product_hub.generator import session
from app.core.product_hub.generator.fake_gateway import tool_defs
from app.core.product_hub.generator.session_skills import (
    MARKS,
    SPECIALISTS,
    left_open,
    marks_of,
    repairs_of,
    short_of,
)
from app.core.product_hub.generator.signals import own_words
from app.core.product_hub.generator.todays_number import (
    COUNT_FIRST,
    counted_first,
    said_by_source,
)
from tests.core.product_hub.generator_fakes import RuleModel
from tests.core.product_hub.test_generator import run_week, submitted, with_codebase
from tests.core.product_hub.test_generator_asking import body, planted, reasons
from tests.core.product_hub.test_generator_direct_result import UNCOUNTED, counted
from tests.core.product_hub.test_generator_direct_result import with_result as page
from tests.core.product_hub.test_generator_one_page import METRIC

__all__ = ["planted"]
KEY = "offline-1"
#: What has to be heard before a first version.
FIRST = [
    ("research", {"desk": d, "questions": ["Is it known?"]})
    for d in ("analytics", "code", "web", "library")
] + [
    ("consult", {"specialist": x, "task": "Do it."})
    for x in ("problem", "options", "measure", "premortem")
]


async def hold(**model):
    idea = counted(**model.pop("idea", {}))
    over = {
        "metrics": [METRIC],
        "directResult": True,
        "tools": tool_defs(),
        **model.pop("over", {}),
    }
    rule = RuleModel(page=page(**UNCOUNTED), **model)
    result, gw, rule = await run_week(InMemoryStore(), body(idea, **over), rule)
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
    assert set(whats(s)[:-3]) == {
        *(f"research:{d}" for d in ("analytics", "code", "web", "library")),
        *(f"skill:{x}" for x in ("problem", "options", "measure", "experience")),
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
    p, model, _, s, _ = await hold(marks=[{"cause": 2}, 5])
    assert s["versions"] == 2 and len(p.drafts) == 1
    again = model.asked["submit_draft"][1]
    assert "cause is 2, needs 4" in again and '"lastVersion"' in again


@pytest.mark.asyncio
async def test_nothing_good_enough_closes_with_no_prd():
    p, _, _, s, result = await hold(marks=[3])
    assert p.drafts == [] and s["outcome"] == "closed"
    assert reasons(p) == ["its session found no PRD: It stayed thin."]
    assert result["status"] == "finished"


@pytest.mark.asyncio
async def test_only_a_version_that_passed_can_be_published():
    write = ("write_prd", {"direction": "Go."})
    p, _, _, s, _ = await hold(
        turns=[FIRST, [("publish_prd", {})], [write], [("publish_prd", {})]], marks=[2]
    )
    assert p.drafts == [] and "publish" not in whats(s)
    # A second version is not covered by the first one's marks: the first goes forward.
    p, _, _, s, _ = await hold(
        turns=[
            FIRST,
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
        turns=[FIRST, [write], [judge], [write], [judge], [close]], marks=[5, 2]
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
    _, model, _, s, _ = await hold(turns=[[("research", ask), ("consult", who)], FIRST])
    assert s["outcome"] == "published" and "research:oracle" not in whats(s)


@pytest.mark.asyncio
async def test_the_first_version_waits_for_the_groundwork():
    write = [("write_prd", {"direction": "Go."})]
    _, _, _, s, _ = await hold(turns=[write, FIRST, write])
    assert s["log"][0]["what"] == "not_yet" and s["versions"] >= 1
    assert "research: ask the web desk" in s["log"][0]["missing"]
    # A lead that will not do it is not held for ever.
    _, _, _, s, _ = await hold(turns=[write, write, write])
    assert whats(s)[:3] == ["not_yet", "not_yet", "write"]


@pytest.mark.asyncio
async def test_closing_needs_a_reason_that_the_facts_carry():
    close = [("close_session", {"reason": "Something else is more urgent."})]
    p, _, _, s, _ = await hold(turns=[FIRST, close], close_holds=["no"])
    assert "close_refused" in whats(s) and s["outcome"] == "published"
    assert len(p.drafts) == 1
    p, _, _, s, _ = await hold(turns=[close], close_holds=["yes"])
    assert whats(s) == ["close"] and p.drafts == []
    # Not for ever either.
    _, _, _, s, _ = await hold(turns=[close] * 3, close_holds=["no"] * 3)
    assert whats(s) == ["close_refused", "close_refused", "close"]


@pytest.mark.asyncio
async def test_a_claim_without_a_fact_is_put_right_first():
    claim = {"claim": "Everyone loses work", "signalSays": "One person did."}
    claim["kind"] = "other_people"
    # Only what the proposal itself says counts, not the idea it came from.
    _, model, _, s, _ = await hold(unsupported=[[claim]])
    assert s["versions"] == 1 and s["outcome"] == "published"
    assert '"ideaItStartedFrom"' in model.asked["submit_evaluation"][0]
    claim["claim"] = "Retyping is what stops them"
    p, model, _, s, _ = await hold(unsupported=[[claim]])
    assert len(p.drafts) == 1 and s["versions"] == 1
    assert whats(s)[-3:] == ["repair", "evaluate", "publish"]
    assert "not in the facts" in model.asked["submit_draft"][1]
    # Not put right: it keeps the version back, and the next one is told.
    _, model, _, s, _ = await hold(unsupported=[[claim]], still_there=[1])
    assert s["versions"] == 2 and "not in the facts" in model.asked["submit_draft"][2]
    # A loose word is put right where it can be, and never keeps a version back.
    loose = [[{**claim, "kind": "overstated"}]]
    _, _, _, s, _ = await hold(unsupported=loose, still_there=[1])
    assert "repair" in whats(s) and s["versions"] == 1 and s["outcome"] == "published"
    # With weak marks there is nothing to repair yet.
    _, _, _, s, _ = await hold(unsupported=[[claim]], marks=[{"cause": 2}, 5])
    assert "repair" not in whats(s) and s["versions"] == 2
    # One that only lacks a source is said, and holds nothing back.
    _, _, _, s, _ = await hold(unsupported=[[{**claim, "kind": "no_source"}]])
    assert s["versions"] == 1 and s["outcome"] == "published"


@pytest.mark.asyncio
async def test_a_desk_that_broke_is_asked_again_and_never_counts_as_nothing(
    monkeypatch,
):
    asked = []

    async def broken(run, key, name, skill, questions, frame):
        asked.append(name)
        return []

    monkeypatch.setattr(session, "ask_desk", broken)
    _, _, _, s, _ = await hold()
    first = next(x for x in s["log"] if x["what"] == "research:web")
    assert first["failed"] is True and asked.count("web") == 2


def test_the_judge_never_sees_the_company_metric_as_the_works_number():
    bet = {"from": 10.4, "to": None, "metricId": "m", "result": {"from": 26}}
    one = {"bet": bet, "metric": {"id": "m", "name": "Active", "value": 10.4}}
    seen = json.dumps(session.judged_page({"title": "T", "onePage": one}))
    assert "10.4" not in seen and "26" in seen and "Active" in seen


def test_the_mark():
    good = {k: 4 for k in MARKS}
    assert short_of(good) == []
    assert short_of({**good, "clarity": 3, "risk": 5}) == []
    # One doubt the owner may weigh; not two, not a weak one, and never the problem.
    assert short_of({**good, "solution": 3}) == []
    assert "solution is 3, needs 4" in short_of({**good, "solution": 3, "worth": 3})
    assert short_of({**good, "solution": 2, "risk": 5, "scope": 5})
    assert short_of({**good, "problem": 3}) == ["problem is 3, needs 4"]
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


@pytest.mark.asyncio
async def test_a_direction_is_challenged_once_before_it_is_written():
    _, model, _, s, _ = await hold(way_holds=["no", "no"])
    assert whats(s).count("direction_refused") == 1 and s["outcome"] == "published"
    assert whats(s).index("direction_refused") < whats(s).index("write")
    assert "Do as options says." in model.asked["submit_direction"][0]


@pytest.mark.asyncio
async def test_specialists_of_one_turn_build_on_each_other():
    # Asked for backwards, and before the desks, in one turn.
    _, model, _, s, _ = await hold(turns=[FIRST[::-1]])
    done = [x for x in whats(s) if x.startswith("skill:")]
    assert done[:2] == ["skill:problem", "skill:options"]
    assert "Do as problem says." in model.asked["submit_options"][0]
    assert "Do as options says." in model.asked["submit_measure"][0]
    firsts = [whats(s).index(f"research:{d}") for d in ("analytics", "web")]
    assert max(firsts) < whats(s).index("skill:problem")


@pytest.mark.asyncio
async def test_a_smaller_proposal_that_would_pass_is_written_before_closing():
    write, judge = ("write_prd", {"direction": "Both."}), ("evaluate_prd", {})
    close = ("close_session", {"reason": "Half of it is a guess."})
    _, model, _, s, _ = await hold(
        turns=[FIRST, [write], [judge], [close], [write], [judge], [close]],
        marks=[{"cause": 2}],
        smaller="Only the export.",
    )
    done = whats(s)
    assert done.count("close_refused") == 1 and done.count("write") == 2
    assert "This would pass: Only the export." in model.asked["submit_draft"][1]
    assert s["outcome"] == "closed"


@pytest.mark.asyncio
async def test_the_owner_reads_the_one_doubt_first():
    p, _, _, s, _ = await hold(marks=[{"cause": 3}])
    assert s["outcome"] == "published" and "repair" in whats(s)
    said = p.drafts[0].one_page.critic.open[0]
    assert said == "The evaluator is not sure of the cause. cause was read."


@pytest.mark.asyncio
async def test_the_context_library_backs_the_how_and_only_a_session_reads_it():
    from app.core.product_hub.generator.research_skills import SKILLS
    from app.core.product_hub.generator.signals import CONTEXT_SOURCES, LIBRARY_TOOL

    assert SKILLS["library"].tools == (LIBRARY_TOOL,)
    assert "context_library" in CONTEXT_SOURCES
    _, model, gw, s, _ = await hold()
    assert "research:library" in whats(s)
    assert any(c["tool"] == LIBRARY_TOOL for c in gw.calls)
    assert not any(LIBRARY_TOOL in x and "submit_answers" not in x for x in model.log)
    # Without the tool (an older ally-be, or switched off) nobody waits for it.
    some = [t for t in tool_defs() if t["name"] != LIBRARY_TOOL]
    _, _, _, s, _ = await hold(over={"tools": some})
    assert s["outcome"] == "published" and "research:library" not in whats(s)


def test_a_library_code_never_reaches_the_reader():
    from app.core.product_hub.generator.session import with_sources

    kept = {"text": "A fact (LD-0002)", "signalRefs": ["context:FP-0001"]}
    out = with_sources(
        {
            "summary": "Say it at once (FP-0001, LD-0002).",
            "claims": [kept],
            "signals": [{"quote": "As it says (FP-0001)"}],
        }
    )
    assert out["summary"] == "Say it at once."
    assert out["claims"] == [{"text": "A fact", "signalRefs": ["context:FP-0001"]}]
    assert out["signals"][0]["quote"] == "As it says (FP-0001)"


@pytest.mark.asyncio
async def test_a_task_for_our_own_team_is_no_proposal():
    p, model, _, s, _ = await hold(changes="own_work")
    assert p.drafts == [] and s["outcome"] == "closed"
    judged = [x for x in s["log"] if x["what"] == "evaluate"]
    assert judged and all(x["lacks"][0].startswith("Nothing changes") for x in judged)


@pytest.mark.asyncio
async def test_what_the_tools_cost_counts_on_the_same_cap():
    from app.core.product_hub.generator.runtime import build_run
    from app.core.product_hub.generator.schemas import GeneratorRunRequest
    from tests.core.product_hub.test_generator import week

    class Gateway:
        spent = iter([0.5, 0.4, None])

        async def call(self, name, args):
            return {"ok": True, "items": [], "toolSpendUsd": next(self.spent)}

    req = GeneratorRunRequest.model_validate(week(budgetUsd=2))
    run = build_run(req, Gateway())
    for left in (1.5, 1.5, 1.5):  # side by side, an older sum may come last
        assert "toolSpendUsd" not in await run.call_tool("hub_gen_web_search", {})
        assert run.guard.remaining_usd == left


@pytest.mark.asyncio
async def test_the_lead_hears_why_a_number_cannot_be_had(monkeypatch):
    from app.core.product_hub.generator.fake_gateway import FakeGeneratorGateway

    read = FakeGeneratorGateway._read

    def no_count(self, tool, query, figures=""):
        if tool == "hub_gen_ask_analytics":
            why = "Page views are not kept; roleplays per person are."
            return {"ok": False, "refused": "analytics_cannot_answer", "reason": why}
        return read(self, tool, query, figures)

    monkeypatch.setattr(FakeGeneratorGateway, "_read", no_count)
    some = [t for t in tool_defs() if t["name"] != "hub_gen_analytics"]
    _, _, _, s, _ = await hold(over={"tools": some})
    [desk] = [x for x in s["log"] if x["what"] == "research:analytics"]
    said = [a["whyNot"] for a in desk["answers"] if a["found"] == "no"]
    assert said and all("roleplays per person are" in x for x in said)


@pytest.mark.asyncio
async def test_a_first_look_closes_what_only_our_team_would_notice():
    seen = {"why": "A log setting.", "kind": "own_work", "forPeople": "Nothing."}
    p, model, _, s, _ = await hold(screen=seen)
    assert p.drafts == [] and whats(s) == ["close"] and s["outcome"] == "closed"
    assert reasons(p) == ["its session found no PRD: A log setting."]
    assert "publish_prd" not in ",".join(model.log)
    # A repair can hide something for people: the lead hears it, and goes on.
    some = {**seen, "kind": "bug", "more": "yes", "forPeople": "See why."}
    p, model, _, s, _ = await hold(screen=some)
    assert whats(s)[0] == "screen" and len(p.drafts) == 1
    assert "See why." in model.asked["submit_draft"][0]
    # One a person chose is never closed by it.
    p, model, _, s, _ = await hold(screen=seen, idea={"picked": True})
    assert len(p.drafts) == 1 and "submit_screen" not in model.log


UNSURE = {"reason": "Nobody knows.", "kind": "unknown"}


@pytest.mark.asyncio
async def test_one_missing_fact_goes_to_a_person_and_the_idea_waits():
    close = ("close_session", {**UNSURE, "askAPerson": "Do trainers retype them?"})
    limits = {"askLimits": {"perIdea": 2, "perRun": 3}}
    p, model, _, s, _ = await hold(turns=[FIRST, [close]], over=limits)
    [held] = p.held
    assert held.questions and s["outcome"] == "closed" and p.drafts == []
    assert s["log"][-1]["askAPerson"] == "Do trainers retype them?"
    assert "Do trainers retype them?" in model.asked["submit_question"][0]
    # It needs no second opinion on closing: nothing is lost by waiting.
    assert "submit_close" not in model.log
    # A count is for our data: nobody is asked, and the wish to close is judged.
    p, model, _, s, _ = await hold(
        turns=[FIRST, [close]], over=limits, person_knows="no"
    )
    assert p.held == [] and "submit_close" in model.log
    assert whats(s)[-2:] == ["not_for_a_person", "close"]
    # Nobody may be asked, or nothing was named: it closes as before.
    for turn, over in (
        (close, {"askLimits": None}),
        (("close_session", {**UNSURE, "askAPerson": "None."}), limits),
        (("close_session", {"reason": "It exists.", "kind": "exists"}), limits),
    ):
        p, model, _, s, _ = await hold(turns=[FIRST, [turn]], over=over)
        assert p.held == [] and "submit_question" not in model.log
        assert reasons(p)[0].startswith("its session found no PRD")


@pytest.mark.asyncio
async def test_a_repair_is_taken_out_of_a_proposal_before_it_goes_on():
    title = (await hold())[0].drafts[0].title
    p, model, _, s, _ = await hold(repairs=[title, "Never said."])
    [mended] = [e for e in s["log"] if e["what"] == "repair"]
    assert mended["claims"][0].startswith("It also repairs something")
    assert title in model.asked["submit_claims"][0]
    assert "Never said." not in model.asked["submit_claims"][0]
    assert len(p.drafts) == 1
    # Not taken out: it stays back.
    p, _, _, s, _ = await hold(repairs=[title], still_there=[1])
    assert p.drafts == [] and s["outcome"] == "closed"


@pytest.mark.asyncio
async def test_a_question_with_a_fault_is_written_once_more():
    close = ("close_session", {**UNSURE, "askAPerson": "Do trainers retype them?"})
    limits = {"askLimits": {"perIdea": 2, "perRun": 3}}
    long = {"question": "Why do you retype them? " * 20}
    p, model, _, _, _ = await hold(turns=[FIRST, [close]], over=limits, question=long)
    first, again = model.asked["submit_question"]
    assert "lastTry" not in first and "longer than 300 characters" in again
    assert p.held == []


def test_a_repair_named_under_what_is_left_out_is_no_repair():
    left_out = "Fixing the provider bug happens in the bug queue."
    page = {
        "onePage": {"bet": {"build": "fix the provider bug and show the text"}},
        "miniPrd": {"notIncluded": [left_out], "userStories": []},
    }
    assert repairs_of({"repairs": [left_out]}, page) == []
    [one] = repairs_of({"repairs": [left_out, "fix the provider bug"]}, page)
    assert one.endswith('It says: "fix the provider bug"')


OPPORTUNITY = {
    "measureId": "m1",
    "who": "Forty people a month",
    "need": "They lose their work.",
    "effect": "Ten more a month",
    "against": "They may not mind.",
}


async def led(**model):
    return await hold(idea={"opportunity": OPPORTUNITY}, **model)


@pytest.mark.asyncio
async def test_an_idea_chosen_for_a_goal_is_judged_as_the_answer_to_it():
    p, model, _, s, _ = await led(repairs=["offline"])
    # What was decided before is not decided again, and what speaks against it is for
    # the team, not for the judge.
    judged, asked = model.asked["submit_evaluation"][0], model.asked["publish_prd"][0]
    assert '"chosen"' in judged and "Ten more a month" in judged
    assert "They may not mind." not in judged and "They may not mind." in asked
    # Making something work belongs to it.
    assert s["outcome"] == "published" and len(p.drafts) == 1


@pytest.mark.asyncio
async def test_a_reader_who_finds_it_thin_does_not_end_an_idea_chosen_for_a_goal():
    _, _, _, alone, _ = await hold(say_no={"supported": 99})
    _, model, _, s, _ = await led(say_no={"supported": 99})
    assert alone["outcome"] == "closed" and s["outcome"] == "published"
    # It is mended where it can be.
    assert "not carried by its sources" in model.asked["submit_draft"][1]


@pytest.mark.asyncio
async def test_the_cause_is_weighed_before_anyone_designs(monkeypatch):
    with_codebase(monkeypatch)
    _, model, _, s, _ = await led()
    # What exists today, then a question for each cause; only then the lead.
    assert whats(s).index("diagnosis") < whats(s).index("skill:problem")
    settled = model.asked["submit_settle"][0]
    assert "Nobody came." in settled and "The moon." not in settled
    for tool in ("publish_prd", "submit_draft", "submit_evaluation"):
        said = model.asked[tool][0]
        assert "Start it for them." in said and "made-up" not in said, tool
    # An idea no plan chose starts as it did.
    _, model, _, s, _ = await hold()
    assert "diagnosis" not in whats(s) and "submit_doubt" not in model.asked


@pytest.mark.asyncio
async def test_nobody_cuts_an_idea_chosen_for_a_goal_to_a_pilot():
    cut = [("consult", {"specialist": "slice", "task": "Cut it."})]
    _, _, _, s, _ = await led(turns=[cut, FIRST])
    assert "skill:slice" not in whats(s) and s["outcome"] == "published"
    _, _, _, s, _ = await hold(turns=[cut, FIRST])
    assert "skill:slice" in whats(s)


@pytest.mark.asyncio
async def test_a_page_that_helps_a_handful_of_the_people_lost_is_written_again():
    small = {"lost": 50, "helped": 2, "undecided": []}
    _, model, _, s, _ = await led(sizes=[small, {**small, "helped": 20}])
    assert s["versions"] == 2 and s["outcome"] == "published"
    assert "it helps 2 of the 50 people" in model.asked["submit_draft"][1]
    # What it leaves open is mended, and keeps it back from nobody.
    open_end = {**small, "helped": 20, "undecided": ["Whether we make one."]}
    _, model, _, s, _ = await led(sizes=[open_end])
    assert s["versions"] == 1 and s["outcome"] == "published"
    assert "Whether we make" in model.asked["submit_draft"][1]
    # Where nobody was counted, nothing is held against it; nor for other ideas.
    _, _, _, s, _ = await led(sizes=[{"lost": 0, "helped": 0}])
    assert s["versions"] == 1
    _, _, _, s, _ = await hold(sizes=[small])
    assert s["versions"] == 1


@pytest.mark.asyncio
async def test_a_number_the_release_moves_by_itself_is_no_result():
    page = {"lost": 50, "helped": 20, "undecided": []}
    shown = {**page, "peopleDo": "Learners who practise again within a week."}
    _, model, _, s, _ = await led(sizes=[shown, page])
    assert s["versions"] == 2 and s["outcome"] == "published"
    assert "practise again within a week" in model.asked["submit_draft"][1]
    # It keeps no idea from the owner for ever.
    _, _, _, s, _ = await led(sizes=[shown] * 3)
    assert s["versions"] == 2 and s["outcome"] == "published"


ALL_TURNS = [FIRST, [("write_prd", {"direction": "Write."})], [("evaluate_prd", {})]]


@pytest.mark.asyncio
async def test_a_good_page_with_something_open_reaches_the_owner_all_the_same():
    page = {"lost": 50, "helped": 20, "undecided": []}
    shown = {**page, "peopleDo": "Learners who practise again within a week."}
    # The money ends after one version: its doubt is on the page.
    give_up = [("close_session", {"reason": "No budget.", "kind": "unknown"})]
    p, _, _, s, _ = await led(sizes=[shown], turns=[*ALL_TURNS, give_up])
    assert s["outcome"] == "published" and len(p.drafts) == 1
    said = p.drafts[0].one_page.critic.open[0]
    assert "moves the day it ships" in said and "practise again" in said
    assert "bet.result" not in said
    # What ends an idea still does, and so does a page that is not good.
    there = [("close_session", {"reason": "It is there.", "kind": "exists"})]
    p, _, _, s, _ = await led(sizes=[shown], turns=[*ALL_TURNS, there])
    assert s["outcome"] == "closed" and p.drafts == []
    p, _, _, s, _ = await led(marks=[{"cause": 1}], turns=[*ALL_TURNS, give_up])
    assert s["outcome"] == "closed" and p.drafts == []


def test_the_money_for_writing_is_kept_from_the_analytics_desk():
    def left(cap, spent):
        guard = SimpleNamespace(cap_usd=cap, remaining_usd=cap - spent)
        s = SimpleNamespace(run=SimpleNamespace(guard=guard), started_usd=0)
        return session.Session.questions_left(s)

    assert left(6, 0) == 11 and left(6, 2.5) == 3 and left(6, 3.4) == 0
    # A small cap keeps its part, not all of it.
    assert left(2, 0) == 3


def test_a_number_nobody_has_is_counted_first():
    def draft(**result):
        bet = {"result": {"what": "Learners who come back", **result}}
        signals = [{"ref": "a", "text": "31 of 82 came back."}]
        return {"onePage": {"bet": bet}, "signals": signals}

    def result(d):
        return d["onePage"]["bet"]["result"]

    assert result(counted_first(draft()))["collect"] == COUNT_FIRST
    assert result(counted_first(draft(collect="By hand.")))["collect"] == "By hand."
    kept = draft(**{"from": 31, "to": 40, "sourceRef": "a"})
    assert said_by_source(kept) == kept == counted_first(kept)
    wrong = result(said_by_source(draft(**{"from": 50, "to": 60, "sourceRef": "a"})))
    assert wrong["from"] is None and wrong["to"] is None and wrong["collect"]


@pytest.mark.asyncio
async def test_no_judge_makes_a_chosen_idea_smaller():
    page = {"lost": 50, "helped": 20, "undecided": []}
    less = {"smaller": "Only for one organisation.", "marks": [{"cause": 2}, 5]}
    _, model, _, s, _ = await led(sizes=[page], **less)
    assert "Only for one" not in model.asked["submit_draft"][1]
    # A version for fewer people does not count, whatever its marks are.
    fewer = [{**page, "helped": 40}, page, page]
    _, _, _, s, _ = await led(sizes=fewer, marks=[{"cause": 2}, 5, 5])
    judged = [e for e in s["log"] if e["what"] == "evaluate"]
    assert not judged[1]["passed"] and "the last one 40" in judged[1]["lacks"][0]


@pytest.mark.asyncio
async def test_three_designs_are_compared_and_the_best_is_worked_out(monkeypatch):
    with_codebase(monkeypatch)
    _, model, _, s, _ = await led()
    [made] = [e for e in s["log"] if e["what"] == "design"]
    assert made["best"] == "Design 1" and len(made["names"]) == 3
    # What others did is read before anyone designs.
    assert {"research:web", "research:library"} <= set(
        whats(s)[: whats(s).index("design")]
    )
    for tool in ("publish_prd", "submit_draft"):
        said = model.asked[tool][0]
        assert "They get 1." in said and "Do it for them." in said, tool
    # Its number is asked for before a word is written; the offline data has none.
    asked = [e.get("asked") for e in s["log"] if e["what"] == "research:analytics"]
    assert ["How many practise again within a week?"] in asked and not made["numbers"]
    # It was compared: no sceptic asks for less.
    assert "submit_direction" not in model.asked
    real = session.ask_desk

    async def knows(run, key, name, skill, questions, frame):
        skill = session.desks_of(run)["code"] if name == "analytics" else skill
        return await real(run, key, name, skill, questions, frame)

    monkeypatch.setattr(session, "ask_desk", knows)
    _, model, _, _, _ = await led()
    wrote = model.asked["submit_draft"][0]
    assert "People who come back" in wrote and '"today": "Some people do."' in wrote
    _, model, _, s, _ = await led(picks="None of them")
    assert [e for e in s["log"] if e["what"] == "design"][0]["best"] == "Design 0"


@pytest.mark.asyncio
async def test_a_middling_mark_sends_a_chosen_idea_back_once_and_then_goes_on():
    p, model, _, s, _ = await led(marks=[{"cause": 3, "solution": 3}, {"cause": 3}])
    assert s["versions"] == 2 and s["outcome"] == "published"
    # The owner reads the doubt.
    assert "cause" in str(p.drafts[0].one_page.critic.open).lower()
    p, _, _, s, _ = await led(marks=[{"cause": 2}])
    assert p.drafts == [] and s["outcome"] == "closed"
    # Any other idea needs its evidence first, as before.
    _, _, _, s, _ = await hold(marks=[{"cause": 3, "solution": 3}])
    assert s["outcome"] == "closed"


@pytest.mark.asyncio
async def test_the_page_carries_the_design_it_was_chosen_for():
    page = {"lost": 50, "helped": 30, "lostFromDesign": ["The cohort is made already."]}
    _, model, _, s, _ = await led(sizes=[page, {**page, "lostFromDesign": []}])
    asked = model.asked["submit_draft"]
    assert s["versions"] == 2 and "The cohort is made already." in asked[-1]
    # Lost again in the second one: it is put back, not sent round once more.
    _, model, _, s, _ = await led(sizes=[page, page])
    assert s["versions"] == 2 and s["outcome"] == "published"
    assert whats(s)[-3:] == ["repair", "evaluate", "publish"]


def test_what_is_built_is_decided_on_the_page():
    page = {
        "miniPrd": {
            "clear_why": "Why they leave is still unknown.",
            "outcome": "They get a card. What it shows is unknown and needs deciding.",
        },
        "onePage": {"sees": ["A card.", "How it is sent is to be decided."]},
    }
    assert left_open(page) == [
        'Decide this yourself and say it: "What it shows is unknown and needs '
        'deciding."',
        'Decide this yourself and say it: "How it is sent is to be decided."',
    ]
    assert left_open({"outcome": "The next practice has started before they go."}) == []


@pytest.mark.asyncio
async def test_a_first_way_that_fails_is_no_reason_to_close_a_chosen_idea():
    def close(kind):
        why = "Reminders won't reach people who never came."
        return [("close_session", {"reason": why, "kind": kind})]

    p, _, _, s, _ = await led(turns=[close("decided")], close_holds=["yes"])
    assert "close_refused" in whats(s) and s["outcome"] == "published"
    # Once: a lead that still finds nothing may end it. What is built already ends it.
    _, _, _, s, _ = await led(turns=[close("decided")] * 2, close_holds=["yes"] * 2)
    assert whats(s).count("close_refused") <= 2
    _, _, _, s, _ = await led(turns=[close("exists")], close_holds=["yes"])
    assert "close_refused" not in whats(s) and s["outcome"] == "closed"


def test_words_retold_are_kept_in_the_sources_own():
    text = "Import of things.\nA reminder goes out 48 hours after sign-up.\nThe end."
    kept = own_words("the reminder is sent out 48 hours after signup", text, 44)
    assert kept == "A reminder goes out 48 hours after sign-up."
    assert own_words("Trainers export certificates monthly", text, 44) == ""
    assert own_words("", text, 44) == own_words("A reminder", "", 44) == ""
