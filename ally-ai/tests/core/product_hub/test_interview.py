"""The Idea agent's Opportunity case interview (Product Hub chunk 06): the graph on the
shared parts, against the fake Hub gateway. Scripted models; no network."""

from __future__ import annotations

from typing import Any, Dict, List

import pytest
from langgraph.checkpoint.memory import MemorySaver

from app.core.debrief_graph.circuit import reset_model_circuits
from app.core.product_hub.fake_gateway import FakeHubGateway
from app.core.product_hub.interview import (
    DRAFTER_THINKING_LEVEL,
    build_interview_graph,
    drafter_message,
    drafter_role,
)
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
        models_factory=lambda n, t, **_: {
            "gpt-4.1-mini": gpt,
            "gemini-2.5-flash": gem,
        }.get(n),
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
                    # Not an open check: dropped before the bench, never sent.
                    cand(["nope"], "Unrelated?"),
                    # Two questions on one card: ally-be refuses it.
                    cand(["success_signal"], "Which number? And by when?"),
                    cand(["success_signal"], "What number would move?", impact=0.5),
                ]
            }
        ],
    )
    gem = chat("gemini-2.5-flash", structured=[{"verdicts": []}])
    out = await run(gw, gpt, gem, pass_="fast")
    assert [q["text"] for q in gw.questions][-1] == "What number would move?"
    assert (
        any(
            r["reason"] == "two_questions"
            for r in out["steps"][-2]["log"][0].get("refusals", [])
        )
        or gw.refusals
    )
    assert not any(c["body"].get("text") == "Unrelated?" for c in gw.calls)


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
        models_factory=lambda n, t, **_: {
            "gpt-4.1-mini": gpt,
            "gemini-2.5-flash": gem,
        }.get(n),
    )
    assert out["status"] == "budget_spent"
    assert not gw.questions and not gem.seen


# ── 2026-12-08: the bench came back empty after an answer ─────────────────────

#: What gpt-4o-mini drafted for a stalled prod case (reproduced locally): no
#: criterionKeys at all and invented topics, so every candidate was dropped and the
#: run ended "nothing" while three checks were open.
KEYLESS = [
    {
        "topic": "opportunity_understanding",
        "text": "Can you share a time a PM had to read the whole thread to decide?",
        "why": "Context.",
        "researchQuery": "",
        "format": "open",
        "impact": 1,
        "ownerOnly": 1,
        "readiness": 1,
        "effort": 2,
    },
    {
        "topic": "benefit_to_users",
        "text": "Who are the main users affected today?",
        "why": "Context.",
        "format": "open",
        "impact": 1,
        "ownerOnly": 1,
        "readiness": 1,
        "effort": 2,
    },
]


def answered_once() -> FakeHubGateway:
    """who_it_affects asked and answered (met); success_signal still open."""
    gw = FakeHubGateway(FIXTURE, pass_="fast")
    gw.evidence["who_it_affects"] = [{"grade": "met", "kind": "answer", "quote": "x"}]
    gw.questions.append(
        {
            "id": "q1",
            "criterionKeys": ["who_it_affects"],
            "text": "Which counsellors lose the most time?",
            "status": "answered",
            "answer": "Counsellors in Pune.",
        }
    )
    return gw


@pytest.mark.asyncio
async def test_after_an_answer_a_keyless_draft_is_redrafted_and_asked():
    gw = answered_once()
    gpt = chat(
        "gpt-4.1-mini",
        structured=[
            {"candidates": KEYLESS},
            {"candidates": [cand(["success_signal"], "What number would move?")]},
        ],
    )
    gem = chat("gemini-2.5-flash", structured=[{"verdicts": []}])
    out = await run(gw, gpt, gem, pass_="fast")
    assert [q["text"] for q in gw.questions][-1] == "What number would move?"
    assert gw.questions[-1]["status"] == "asked"
    assert out["outcome"]["asked"]
    q = next(s for s in out["steps"] if s["name"] == "questions")
    # The step says which filter emptied the bench, so prod data can tell.
    assert q["log"][0]["raw"] == 2 and q["log"][0]["candidates"] == 0
    assert q["log"][1]["redraft"] is True and q["log"][1]["candidates"] == 1
    # The second call was told what a usable candidate needs.
    assert "success_signal" in str(gpt.seen[-1][-1].content)
    assert "no usable candidate" in str(gpt.seen[-1][-1].content)


@pytest.mark.asyncio
async def test_drafter_shape_names_only_the_open_checks():
    gw = answered_once()
    gpt = chat(
        "gpt-4.1-mini",
        structured=[{"candidates": [cand(["success_signal"], "What would move?")]}],
    )
    gem = chat("gemini-2.5-flash", structured=[{"verdicts": []}])
    req = request("fast")
    req.roles["questions"] = req.roles["questions"].model_copy(
        update={
            "answer_schema": {
                "type": "object",
                "properties": {
                    "candidates": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {
                                "criterionKeys": {
                                    "type": "array",
                                    "items": {"type": "string"},
                                },
                                "topic": {"type": "string"},
                                "text": {"type": "string"},
                            },
                        },
                    }
                },
            }
        }
    )
    await run_req(gw, gpt, gem, req)
    props = gpt.schemas[0]["properties"]["candidates"]["items"]["properties"]
    assert props["criterionKeys"]["items"]["enum"] == ["success_signal"]
    assert props["criterionKeys"]["minItems"] == 1
    assert props["topic"]["enum"] == ["success_signal"]
    assert len(gw.questions) == 2
    assert "from: success_signal" in drafter_message(
        await gw.call("hub_interview_context", {})
    )


def test_clean_keeps_open_keys_and_a_bare_topic():
    from app.core.product_hub.interview import clean_for

    clean = clean_for(["success_signal", "scope_boundary"])
    assert clean({"text": "Q?", "topic": "success_signal"})["criterionKeys"] == [
        "success_signal"
    ]
    out = clean({"text": "Q?", "criterionKeys": ["outcome", "scope_boundary"]})
    assert out["criterionKeys"] == ["scope_boundary"]
    assert out["topic"] == "scope_boundary"
    assert clean({"text": "Q?", "criterionKeys": ["outcome"]}) is None
    assert clean({"text": "Q?", "topic": "benefit_to_users"}) is None


# ── Chunk 09: Strategy fit and PRD on the same graph ──────────────────────────

DECIDED = "11111111-1111-4111-8111-111111111111"
HYPO = "22222222-2222-4222-8222-222222222222"

STRATEGY_FIXTURE: Dict[str, Any] = {
    "agent": "strategy",
    "idea": FIXTURE["idea"],
    "builtOn": [
        {
            "piece": "Opportunity case",
            "settled": [
                {"label": "Names the group", "evidence": "Counsellors in Pune"}
            ],
        }
    ],
    "strategy": [
        {
            "id": DECIDED,
            "section": "Won't do",
            "status": "decided",
            "statement": "We will not build note-taking tools this year.",
        },
        {
            "id": HYPO,
            "section": "Bets",
            "status": "hypothesis",
            "statement": "Counsellors value speed over depth.",
        },
    ],
    "criteria": [
        {
            "key": "names_bet",
            "label": "Names a bet",
            "check": "Points to a bet.",
            "required": True,
            "evidenceRule": "answer_and_source",
        },
        {
            "key": "wont_do_check",
            "label": "Checked against won't do",
            "check": "No conflict.",
            "required": True,
            "evidenceRule": "source",
        },
    ],
    "researchable": {},
}


def strategy_request(pass_="deep", run_id="run-1", agent="strategy", task=None):
    req = request(pass_, run_id)
    req.settings = {
        **req.settings,
        "agent": agent,
        "usage_task": task
        or f"product_hub_{'strategy_fit' if agent == 'strategy' else agent}",
    }
    if agent == "strategy":
        req.research_tools = [
            ToolDef(
                name="hub_strategy_statements",
                description="d",
                input_schema={"type": "object", "properties": {}},
            ),
            *req.research_tools,
        ]
    return req


async def run_req(gw, gpt, gem, req):
    return await run_interview(
        build_interview_graph(MemorySaver()),
        req,
        gateway=gw,
        models_factory=lambda n, t, **_: {
            "gpt-4.1-mini": gpt,
            "gemini-2.5-flash": gem,
        }.get(n),
    )


@pytest.mark.asyncio
async def test_strategy_fit_files_a_decided_conflict_and_holds_its_check(_usage):
    gw = FakeHubGateway(STRATEGY_FIXTURE)
    gpt = chat(
        "gpt-4.1-mini",
        script=[
            tool_call("hub_strategy_statements", {}),
            tool_call(
                "submit_findings",
                {
                    "findings": [],
                    "conflicts": [
                        {
                            "elementId": DECIDED,
                            "criterionKey": "wont_do_check",
                            "reason": "The idea is a note-taking tool.",
                        },
                        {
                            "elementId": HYPO,
                            "criterionKey": "names_bet",
                            "reason": "It may not be about speed.",
                        },
                    ],
                },
            ),
        ],
        structured=[
            {
                "candidates": [
                    cand(["wont_do_check"], "Does this go against what we won't do?"),
                    cand(["names_bet"], "Which bet does this serve?"),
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
                        "criterion": "wont_do_check",
                        "verdict": "met",
                        "evidence": [
                            {
                                "source": f"strategy:{HYPO}",
                                "quote": "Counsellors value speed",
                            }
                        ],
                        "reason": "No clash.",
                    }
                ]
            }
        ],
    )
    out = await run_req(gw, gpt, gem, strategy_request())
    assert out["status"] == "finished", out
    # Code decides: the decided statement is filed, the hypothesis refused.
    assert [(c["elementId"], c["status"]) for c in gw.conflicts] == [(DECIDED, "open")]
    assert {
        "tool": "hub_flag_strategy_conflict",
        "refused": "not_decided",
    } in gw.refusals
    flags = [c for c in gw.calls if c["tool"] == "hub_flag_strategy_conflict"]
    assert [c["call_id"] for c in flags] == [
        "run-1:research:conflict:0",
        "run-1:research:conflict:1",
    ]
    # Held: never met meanwhile, never asked of the idea's owner.
    assert gw.verdict("wont_do_check") != "met"
    assert [q["criterionKeys"] for q in gw.questions] == [["names_bet"]]
    research = next(s for s in out["steps"] if s["name"] == "research")
    assert research["log"][0]["conflicts"] == 1
    # Its calls are labelled Strategy fit; the judge keeps its own label.
    assert {r["task"] for r in _usage if r["model"] == "gpt-4.1-mini"} == {
        "product_hub_strategy_fit"
    }
    assert {r["task"] for r in _usage if r["model"] == "gemini-2.5-flash"} == {
        "product_hub_grade_piece"
    }

    # The strategy owner answers: the answer is a source, and the check is released.
    gw.strategy_owner_answers("Make an exception for this idea")
    ctx = await gw.call("hub_interview_context", {})
    assert "wont_do_check" not in ctx["askedEnough"]
    assert any(s["id"] == "strategy_answer:c1" for s in ctx["sources"])
    msg = drafter_message(ctx)
    assert "<built_on>" in msg and "Counsellors in Pune" in msg
    assert "<with_the_strategy_owner>" in msg and "Make an exception" in msg


@pytest.mark.asyncio
async def test_other_agents_never_flag_conflicts():
    gw = FakeHubGateway({**STRATEGY_FIXTURE, "agent": "prd"})
    gpt = chat(
        "gpt-4.1-mini",
        script=[
            tool_call(
                "submit_findings",
                {
                    "findings": [],
                    "conflicts": [
                        {
                            "elementId": DECIDED,
                            "criterionKey": "names_bet",
                            "reason": "r",
                        }
                    ],
                },
            )
        ],
        structured=[{"candidates": [cand(["names_bet"], "Which bet?")]}],
    )
    gem = chat("gemini-2.5-flash", structured=[{"verdicts": []}])
    out = await run_req(gw, gpt, gem, strategy_request(agent="prd"))
    assert out["status"] == "finished", out
    assert not [c for c in gw.calls if c["tool"] == "hub_flag_strategy_conflict"]
    assert not gw.conflicts
    assert (await gw.call("hub_strategy_statements", {}))[
        "refused"
    ] == "not_strategy_fit"


def test_a_run_books_only_a_known_hub_label():
    from app.core.product_hub.runner import usage_task_of

    assert usage_task_of(strategy_request(agent="prd")) == "product_hub_prd"
    assert usage_task_of(strategy_request()) == "product_hub_strategy_fit"
    assert usage_task_of(strategy_request(task="debrief_agent")) == (
        "product_hub_interview"
    )
    assert usage_task_of(request()) == "product_hub_interview"


def test_two_sources_needs_a_checkable_source():
    fx = {
        **FIXTURE,
        "criteria": [
            {
                "key": "independent_evidence",
                "label": "Backed by evidence, or a plan to gather it",
                "check": "A source.",
                "required": True,
                "evidenceRule": "two_sources",
            }
        ],
    }
    gw = FakeHubGateway(fx)
    gw.evidence["independent_evidence"] = [
        {"source": "answer:q1", "grade": "met", "kind": "answer", "quote": "z"}
    ]
    assert gw.verdict("independent_evidence") == "partly_met"
    gw.evidence["independent_evidence"].append(
        {"source": "research:a", "grade": "met", "kind": "source", "quote": "x"}
    )
    assert gw.verdict("independent_evidence") == "met"


def test_the_judge_reads_each_evidence_rule_in_words_and_each_source_kind():
    """Prod 12-09: the rubric said only "(evidence: answer_and_source)", and the judge
    met names_bet on the owner's answer without quoting the bet it named."""
    from app.core.product_hub.interview import grader_inputs

    c = {
        "criteria": [
            {
                "key": "names_bet",
                "label": "Names a strategy bet",
                "check": "Points to a bet.",
                "evidenceRule": "answer_and_source",
            },
            {
                "key": "wont_do_check",
                "label": "Checked against what Ally won't do",
                "check": "Does not conflict.",
                "evidenceRule": "source",
            },
        ],
        "sources": [
            {"id": "answer:q1", "kind": "answer", "label": "Owner", "text": "a"},
            {"id": "strategy:s1", "kind": "source", "label": "Bets", "text": "b"},
        ],
    }
    out = grader_inputs(c, ["names_bet", "wont_do_check"])
    bet, wont = out["rubric"].split("\n")
    assert "(evidence:" not in out["rubric"]
    assert 'kind="answer"' in bet and 'kind="source"' in bet
    assert "names a strategy statement" in bet
    assert "answer alone never meets" in wont
    assert "why none applies" in wont
    assert '<source id="answer:q1" kind="answer" label="Owner">' in out["material"]
    assert '<source id="strategy:s1" kind="source" label="Bets">' in out["material"]


def test_the_fake_gateway_gives_each_source_its_kind():
    gw = FakeHubGateway({**FIXTURE, "criteria": []})
    ctx = gw.t_hub_interview_context({})
    assert all(s.get("kind") in ("answer", "source") for s in ctx["sources"])


TWO_SOURCES_FX: Dict[str, Any] = {
    **FIXTURE,
    "criteria": [
        {
            "key": "independent_evidence",
            "label": "Backed by evidence, or a plan to gather it",
            "check": "A source, or a plan.",
            "required": True,
            "evidenceRule": "two_sources",
        }
    ],
}


def _met(source: str, kind: str, ref: Any = None) -> Dict[str, Any]:
    return {
        "source": source,
        "grade": "met",
        "kind": kind,
        "quote": "q",
        "sourceRef": ref,
    }


def test_two_sources_mirrors_ally_be():
    """Owner, 12-10: any checkable source or an evidence plan; no 2-source count.
    A person's answer alone, web alone, or the two together never meet it."""
    gw = FakeHubGateway(TWO_SOURCES_FX)
    key = "independent_evidence"
    # One source.
    gw.evidence[key] = [_met("research:r1", "source", "analytics:x")]
    assert gw.verdict(key) == "met"
    # An answer plus one source.
    gw.evidence[key] = [_met("answer:q1", "answer"), _met("linked:i2", "source")]
    assert gw.verdict(key) == "met"
    # An answer alone.
    gw.evidence[key] = [_met("answer:q1", "answer"), _met("idea:1", "answer")]
    assert gw.verdict(key) == "partly_met"
    # Web alone.
    gw.evidence[key] = [_met("research:r1", "source", "web:https://x")]
    assert gw.verdict(key) == "partly_met"
    # An answer plus web.
    gw.evidence[key] = [
        _met("answer:q1", "answer"),
        _met("research:r1", "source", "web:https://x"),
    ]
    assert gw.verdict(key) == "partly_met"
    # Chunk 10r: Context Library items alone, or with an answer, never meet it.
    gw.evidence[key] = [_met("research:r1", "source", "context:FP-0142")]
    assert gw.verdict(key) == "partly_met"
    gw.evidence[key] = [
        _met("answer:q1", "answer"),
        _met("research:r1", "source", "context:FP-0142"),
    ]
    assert gw.verdict(key) == "partly_met"


def test_no_source_found_asks_for_the_evidence_plan_and_its_answer_settles_it():
    gw = FakeHubGateway(TWO_SOURCES_FX)
    key = "independent_evidence"
    assert gw.t_hub_interview_context({})["evidencePlan"] == [key]
    out = gw.t_hub_ask_question(
        {"criterionKeys": [key], "text": "Where else is this seen?", "why": "w"}
    )
    assert out["ok"]
    card = gw.questions[-1]
    assert card["format"] == "evidence_plan"
    assert card["text"].startswith("There's no evidence for this yet.")
    card["status"] = "answered"
    card["answer"] = (
        "Try it with five supervisors for a month; expect weekly opens; fewer"
        " than two would change our mind."
    )
    plan = next(s for s in gw.sources() if s["id"] == f"answer:{card['id']}")
    assert plan["label"].startswith("Evidence plan: ")
    assert plan["sourceRef"] == f"evidence_plan:{card['id']}"
    gw.evidence[key] = [_met(f"answer:{card['id']}", "answer")]
    assert gw.verdict(key) == "met"
    assert gw.two_sources_way(gw.evidence[key]) == "plan"
    # Asked once: never again for sources.
    gw.evidence[key] = []
    assert gw.t_hub_ask_question(
        {"criterionKeys": [key], "text": "Any data at all?", "why": "w"}
    ) == {"refused": "asked_before"}


def test_the_plan_card_is_asked_even_after_two_asks():
    """Prod 12-10: the check had been asked twice before 10n, so it sat in
    askedEnough and the plan card never fired (asked: null). Missing evidence
    never strands an idea: the plan card is still due."""
    gw = FakeHubGateway(TWO_SOURCES_FX)
    key = "independent_evidence"
    for i in range(2):
        gw.questions.append(
            {
                "id": f"old{i}",
                "criterionKeys": [key],
                "text": f"Where else have you seen this? ({i})",
                "status": "answered",
                "answer": "Everyone says so.",
                "format": "open",
            }
        )
    ctx = gw.t_hub_interview_context({})
    assert ctx["evidencePlan"] == [key]
    assert key not in ctx["askedEnough"]
    assert gw.t_hub_ask_question(
        {"criterionKeys": [key], "text": "Who else asked?", "why": "w"}
    )["ok"]
    assert gw.questions[-1]["format"] == "evidence_plan"
    gw.questions[-1]["status"] = "answered"
    ctx = gw.t_hub_interview_context({})
    assert ctx["evidencePlan"] == [] and key in ctx["askedEnough"]


def test_record_research_says_why_it_dropped_findings():
    gw = FakeHubGateway(TWO_SOURCES_FX)
    out = gw.t_hub_record_research(
        {
            "findings": [
                {"criterionKey": "nope", "text": "t", "sourceLabel": "s"},
                {
                    "criterionKey": "independent_evidence",
                    "text": "t",
                    "sourceLabel": "A page nobody looked up",
                },
            ]
        }
    )
    assert out["recorded"] == [] and out["dropped"] == 2
    assert [d["reason"] for d in out["droppedReasons"]] == [
        "unknown_check",
        "source_not_returned",
    ]


def test_the_judge_reads_two_sources_and_the_evidence_plan_in_words():
    from app.core.product_hub.interview import grader_inputs

    out = grader_inputs(
        {"criteria": TWO_SOURCES_FX["criteria"], "sources": []},
        ["independent_evidence"],
    )
    rubric = out["rubric"]
    assert "(evidence:" not in rubric
    assert 'kind="source"' in rubric
    assert "at least one checkable source" in rubric
    assert "web source alone" in rubric
    assert "Evidence plan" in rubric and "change their mind" in rubric


def test_drafter_thinks_low_on_gemini_3_and_keeps_a_named_level():
    """12-11 prod: at Gemini 3's default thinking the drafter spent its whole 8,000
    output tokens thinking and was cut off before writing a card."""
    role = RoleSpec(
        task_id="t",
        prompt_code="p",
        system="s",
        schema_name="propose",
        answer_schema={"type": "object", "properties": {}},
        model="gemini-3-flash-preview",
    )
    assert drafter_role(role, ["non_goals"]).thinking_level == DRAFTER_THINKING_LEVEL
    named = role.model_copy(update={"thinking_level": "medium"})
    assert drafter_role(named, ["non_goals"]).thinking_level == "medium"


def test_factory_sends_thinking_level_to_gemini_3_only(monkeypatch):
    from app.core.config import settings
    from app.core.strategy_agent.guard import default_models_factory

    monkeypatch.setattr(settings.GEMINI, "API_KEY", "test-key", raising=False)
    g3 = default_models_factory("gemini-3-flash-preview", 8000, "low")
    assert g3 is not None and g3.thinking_level == "low"
    g25 = default_models_factory("gemini-2.5-flash", 8000, "low")
    assert g25 is not None and g25.thinking_level is None
    plain = default_models_factory("gemini-3-flash-preview", 8000)
    assert plain is not None and plain.thinking_level is None
