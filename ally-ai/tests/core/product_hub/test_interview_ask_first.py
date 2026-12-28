"""The first question before the research (12-23): the person's own words are graded
and the missing part asked at once; research and any web search carry on behind it."""

from __future__ import annotations

from typing import Any, Dict, List

import pytest
from langgraph.checkpoint.memory import MemorySaver

from app.core.agent_parts.researcher import ResearchOutcome
from app.core.debrief_graph.circuit import reset_model_circuits
from app.core.product_hub import interview as iv
from app.core.product_hub.fake_gateway import FakeHubGateway
from app.core.product_hub.runner import run_interview
from tests.core.agent_parts.fakes import chat
from tests.core.product_hub.test_interview import FIXTURE, cand, request, role

FACT = {
    "criterionKey": "success_signal",
    "fact": "prices of similar apps",
    "about": "prices",
}


def verdicts(**by_key: str) -> Dict[str, Any]:
    quote = {"source": "idea:1", "quote": "Counsellors in Pune"}
    return {
        "verdicts": [
            {
                "criterion": k,
                "verdict": v,
                "evidence": [quote] if v == "met" else [],
                "reason": "r",
            }
            for k, v in by_key.items()
        ]
    }


@pytest.fixture(autouse=True)
def looked(monkeypatch) -> List[str]:
    reset_model_circuits()
    monkeypatch.setattr(
        "app.core.strategy_agent.guard.emit_llm_usage", lambda *a, **k: None
    )
    calls: List[str] = []

    async def fake(**kw):
        calls.append(kw["role_name"])
        if kw["role_name"] == "web_researcher":
            return ResearchOutcome("ok")
        return ResearchOutcome(
            "ok", submission={"findings": [], "outsideFacts": [FACT]}
        )

    monkeypatch.setattr(iv, "research", fake)
    return calls


async def go(gw, gem, gpt, pass_="deep", **settings):
    req = request(pass_)
    req.settings.update({"ask_first": True, "research_every_pass": True, **settings})
    req.roles["web_researcher"] = role("gemini-2.5-flash", "submit_findings")
    req.settings.setdefault("web_searches", 2)
    return await run_interview(
        iv.build_interview_graph(MemorySaver()),
        req,
        gateway=gw,
        models_factory=lambda n, t, **_: {
            "gpt-4.1-mini": gpt,
            "gemini-2.5-flash": gem,
        }.get(n),
    )


def drafter(n: int = 1):
    card = cand(["success_signal"], "What would you look at to know it worked?")
    return chat("gpt-4.1-mini", structured=[{"candidates": [card]}] * n)


@pytest.mark.asyncio
async def test_the_missing_part_is_asked_before_anything_is_looked_up(looked):
    gw = FakeHubGateway(FIXTURE)
    gem = chat(
        "gemini-2.5-flash",
        structured=[verdicts(who_it_affects="met", success_signal="missing")],
    )
    out = await go(gw, gem, drafter())
    assert out["status"] == "finished", out
    names = [s["name"] for s in out["steps"]]
    assert names.index("first_ask") < names.index("research")
    assert names[-1] == "web_research"
    # Graded once: a finding never takes the question off the screen.
    assert "grade" not in names and len(gw.questions) == 1
    assert out["outcome"]["asked"] == "q1"
    tools = [c["tool"] for c in gw.calls]
    assert tools.index("hub_keep_looking") > tools.index("hub_ask_question")
    assert gw.calls[0]["body"] == {"wordsOnly": True}
    assert looked == ["researcher", "web_researcher"]


@pytest.mark.asyncio
async def test_words_that_say_it_all_go_straight_to_research(looked):
    gw = FakeHubGateway(FIXTURE)
    # What is left is the agent's to write, never asked.
    gw.asked_enough = lambda: ["success_signal"]
    gem = chat(
        "gemini-2.5-flash",
        structured=[verdicts(who_it_affects="met", success_signal="missing")] * 2,
    )
    out = await go(gw, gem, drafter())
    assert out["outcome"]["asked"] is None and gw.questions == []
    assert looked[0] == "researcher"
    assert "hub_keep_looking" not in [c["tool"] for c in gw.calls]


@pytest.mark.asyncio
async def test_a_first_question_nobody_could_write_is_tried_again_after_research(
    looked,
):
    gw = FakeHubGateway(FIXTURE)
    short = verdicts(who_it_affects="met", success_signal="missing")
    gem = chat("gemini-2.5-flash", structured=[short, short])
    card = cand(["success_signal"], "What would you look at to know it worked?")
    empty = {"candidates": []}
    gpt = chat("gpt-4.1-mini", structured=[empty, empty, {"candidates": [card]}])
    out = await go(gw, gem, gpt)
    assert out["status"] == "finished", out
    assert len(gw.questions) == 1


@pytest.mark.asyncio
async def test_an_answer_that_clears_everything_looks_nothing_up(looked):
    gw = FakeHubGateway(FIXTURE, pass_="fast")
    gw.asked_enough = lambda: ["success_signal"]
    gem = chat(
        "gemini-2.5-flash",
        structured=[verdicts(who_it_affects="met", success_signal="missing")],
    )
    await go(gw, gem, drafter(), "fast", web_searches=0)
    assert looked == []


@pytest.mark.asyncio
async def test_research_under_way_is_not_started_twice(looked):
    gw = FakeHubGateway(FIXTURE, pass_="fast")
    gem = chat(
        "gemini-2.5-flash",
        structured=[verdicts(who_it_affects="met", success_signal="missing")],
    )
    out = await go(gw, gem, drafter(), "fast", research_under_way=True, web_searches=0)
    assert looked == [] and out["outcome"]["asked"] == "q1"
