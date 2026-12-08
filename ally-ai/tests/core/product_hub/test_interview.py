"""The Idea agent's Opportunity case interview (Product Hub chunk 06): the graph on the
shared parts, against the fake Hub gateway. Scripted models; no network."""

from __future__ import annotations

from typing import Any, Dict, List

import pytest
from langgraph.checkpoint.memory import MemorySaver

from app.core.debrief_graph.circuit import reset_model_circuits
from app.core.product_hub.fake_gateway import FakeHubGateway
from app.core.product_hub.interview import build_interview_graph, drafter_message
from app.core.product_hub.runner import run_interview
from app.core.product_hub.schemas import InterviewRunRequest
from app.core.strategy_agent.schemas import ModelPrice, RoleSpec, ToolDef
from tests.core.agent_parts.fakes import chat, tool_call

PRICES = {
    "gpt-4.1-mini": ModelPrice(input_per_m=0.4, output_per_m=1.6),
    "gemini-2.5-flash": ModelPrice(input_per_m=0.3, output_per_m=2.5),
}

FIXTURE: Dict[str, Any] = {
    "idea": {
        "title": "Faster session notes",
        "words": "Counsellors in Pune lose ten minutes a session retyping notes.",
    },
    "criteria": [
        {
            "key": "who_it_affects",
            "label": "Names the group",
            "check": "Which users.",
            "required": True,
            "evidenceRule": "answer",
        },
        {
            "key": "success_signal",
            "label": "Says how we would know",
            "check": "A signal.",
            "required": True,
            "evidenceRule": "answer",
        },
    ],
    "researchable": {},
}


@pytest.fixture(autouse=True)
def _usage(monkeypatch):
    reset_model_circuits()
    rows: List[Dict[str, Any]] = []
    monkeypatch.setattr(
        "app.core.strategy_agent.guard.emit_llm_usage",
        lambda provider, model, task, tokens, **k: rows.append(
            {"model": model, "task": task}
        ),
    )
    return rows


def role(model: str, schema_name: str) -> RoleSpec:
    return RoleSpec(
        task_id="t",
        prompt_code="p",
        system="sys",
        schema_name=schema_name,
        answer_schema={"type": "object", "properties": {}},
        model=model,
        max_tokens=1000,
    )


def request(pass_: str = "deep", run_id: str = "run-1") -> InterviewRunRequest:
    return InterviewRunRequest(
        run_id=run_id,
        **{"pass": pass_},
        gateway_url="http://x",
        token="t",
        cap_usd=0.3,
        prices=PRICES,
        roles={
            "questions": role("gpt-4.1-mini", "submit_question_candidates"),
            "researcher": role("gpt-4.1-mini", "submit_findings"),
            "critic": role("gemini-2.5-flash", "submit_grades"),
        },
        research_tools=[
            ToolDef(
                name="code_knowledge",
                description="d",
                input_schema={
                    "type": "object",
                    "properties": {"query": {"type": "string"}},
                },
            )
        ],
        settings={"writer_provider": "openai", "precheck_top": 2},
    )


def cand(keys, text, **over):
    return {
        "criterionKeys": keys,
        "topic": keys[0],
        "text": text,
        "why": "Needed for the check.",
        "format": "open",
        "impact": 0.9,
        "ownerOnly": 0.9,
        "readiness": 1,
        "effort": 0.1,
        **over,
    }


async def run(gw, gpt, gem, pass_="deep", run_id="run-1"):
    return await run_interview(
        build_interview_graph(MemorySaver()),
        request(pass_, run_id),
        gateway=gw,
        models_factory=lambda n, t: {"gpt-4.1-mini": gpt, "gemini-2.5-flash": gem}.get(
            n
        ),
    )


@pytest.mark.asyncio
async def test_deep_pass_researches_grades_and_asks_one_card(_usage):
    gw = FakeHubGateway(FIXTURE)
    gpt = chat(
        "gpt-4.1-mini",
        script=[
            tool_call(
                "submit_findings",
                {"findings": [], "notFound": ["who_it_affects", "success_signal"]},
            )
        ],
        structured=[
            {
                "candidates": [
                    cand(
                        ["success_signal"], "What would you look at to know it worked?"
                    )
                ]
            }
        ],
    )
    gem = chat(
        "gemini-2.5-flash",
        structured=[
            {
                "verdicts": [
                    {
                        "criterion": "who_it_affects",
                        "verdict": "met",
                        "evidence": [
                            {"source": "idea:1", "quote": "Counsellors in Pune"}
                        ],
                        "reason": "Names them.",
                    },
                    {
                        "criterion": "success_signal",
                        "verdict": "missing",
                        "evidence": [],
                        "reason": "None.",
                    },
                ]
            }
        ],
    )
    out = await run(gw, gpt, gem)
    assert out["status"] == "finished", out
    assert [s["name"] for s in out["steps"]][:2] == ["research", "grade"]
    assert gw.verdict("who_it_affects") == "met"
    assert [q["text"] for q in gw.questions] == [
        "What would you look at to know it worked?"
    ]
    assert out["outcome"]["asked"] == "q1" and out["outcome"]["gapsLeft"] == 1
    # The judge's calls carry their own label; the others the interview's.
    assert {r["task"] for r in _usage if r["model"] == "gemini-2.5-flash"} == {
        "product_hub_grade_piece"
    }
    assert {r["task"] for r in _usage if r["model"] == "gpt-4.1-mini"} == {
        "product_hub_interview"
    }
    # Every write had a call id: a retried node never writes twice.
    assert all(
        c["call_id"]
        for c in gw.calls
        if c["tool"].startswith("hub_") and c["tool"] != "hub_interview_context"
    )


@pytest.mark.asyncio
async def test_answer_locks_the_case_and_nothing_more_is_asked():
    gw = FakeHubGateway(FIXTURE, pass_="fast")
    gw.evidence["who_it_affects"] = [{"grade": "met", "kind": "answer", "quote": "x"}]
    gw.questions.append(
        {
            "id": "q1",
            "criterionKeys": ["success_signal"],
            "text": "Signal?",
            "status": "answered",
            "answer": "Notes time per session drops below two minutes.",
        }
    )
    gpt = chat("gpt-4.1-mini")
    gem = chat(
        "gemini-2.5-flash",
        structured=[
            {
                "verdicts": [
                    {
                        "criterion": "success_signal",
                        "verdict": "met",
                        "evidence": [
                            {"source": "answer:q1", "quote": "drops below two minutes"}
                        ],
                        "reason": "A signal.",
                    },
                ]
            }
        ],
    )
    out = await run(gw, gpt, gem, pass_="fast")
    assert gw.locked and out["outcome"]["locked"]
    assert [s["name"] for s in out["steps"]] == ["research", "grade"]
    assert not gpt.seen  # no drafter, no research on a fast pass


@pytest.mark.asyncio
async def test_never_asks_what_the_precheck_answered():
    fx = {
        **FIXTURE,
        "researchable": {
            "who_it_affects": {
                "text": "Scribe notes are used by counsellors only.",
                "sourceLabel": "catalogue: scribe",
                "keywords": "scribe users",
            }
        },
    }
    gw = FakeHubGateway(fx, pass_="fast")
    gpt = chat(
        "gpt-4.1-mini",
        script=[
            tool_call("code_knowledge", {"query": "scribe users"}),
            tool_call(
                "submit_findings",
                {
                    "findings": [
                        {
                            "criterionKey": "who_it_affects",
                            "text": "Scribe notes are used by counsellors only.",
                            "sourceLabel": "catalogue: scribe",
                            "outcome": "answered",
                        }
                    ]
                },
            ),
        ],
        structured=[
            {
                "candidates": [
                    cand(
                        ["who_it_affects"],
                        "Who uses scribe notes?",
                        researchQuery="scribe users",
                        ownerOnly=0.2,
                    ),
                    cand(["success_signal"], "What signal would show it worked?"),
                ]
            }
        ],
    )
    gem = chat("gemini-2.5-flash", structured=[{"verdicts": []}, {"verdicts": []}])
    out = await run(gw, gpt, gem, pass_="fast")
    assert [s["name"] for s in out["steps"]].count("regrade") == 1
    assert [q["text"] for q in gw.questions] == ["What signal would show it worked?"]
    assert out["outcome"]["answeredByResearch"] == 1
    # The drafter is told research answered it: only a confirm card may touch it.
    ctx = await gw.call("hub_interview_context", {})
    assert "only a confirm card" in drafter_message(ctx)


@pytest.mark.asyncio
async def test_no_independent_critic_grades_nothing_but_still_asks():
    gw = FakeHubGateway(FIXTURE, pass_="fast")
    gpt = chat(
        "gpt-4.1-mini",
        structured=[
            {
                "candidates": [
                    cand(["who_it_affects"], "Which counsellors lose the most time?")
                ]
            }
        ],
    )
    out = await run(gw, gpt, None, pass_="fast")
    grade = next(s for s in out["steps"] if s["name"] == "grade")
    assert grade["status"] == "no_verdict" and not gw.evidence
    assert len(gw.questions) == 1


@pytest.mark.asyncio
async def test_a_refused_card_falls_through_to_the_next():
    gw = FakeHubGateway(FIXTURE, pass_="fast")
    gw.questions.append(
        {
            "id": "q0",
            "criterionKeys": ["who_it_affects"],
            "text": "Which counsellors lose the most time?",
            "status": "skipped",
            "answer": None,
        }
    )
    gpt = chat(
        "gpt-4.1-mini",
        structured=[
            {
                "candidates": [
                    cand(["nope"], "Unrelated?"),
                    cand(["success_signal"], "What number would move?"),
                ]
            }
        ],
    )
    gem = chat("gemini-2.5-flash", structured=[{"verdicts": []}])
    out = await run(gw, gpt, gem, pass_="fast")
    assert [q["text"] for q in gw.questions][-1] == "What number would move?"
    assert (
        any(
            r["reason"] == "not_a_gap"
            for r in out["steps"][-2]["log"][0].get("refusals", [])
        )
        or gw.refusals
    )


@pytest.mark.asyncio
async def test_budget_stops_before_any_call():
    gw = FakeHubGateway(FIXTURE)
    gpt, gem = chat("gpt-4.1-mini"), chat("gemini-2.5-flash")
    req = request()
    req.cap_usd = 0.0
    out = await run_interview(
        build_interview_graph(MemorySaver()),
        req,
        gateway=gw,
        models_factory=lambda n, t: {"gpt-4.1-mini": gpt, "gemini-2.5-flash": gem}.get(
            n
        ),
    )
    assert out["status"] == "budget_spent"
    assert not gw.questions and not gem.seen
