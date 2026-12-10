"""The shared researcher, critic, question engine and ranker (port chunk 16).
Fake models and a fake tool caller: no real model, no network."""

from __future__ import annotations

import inspect
from typing import Any, Dict, List

import pytest

from app.core.agent_parts import critic as critic_mod
from app.core.agent_parts import question_engine as qe_mod
from app.core.agent_parts import researcher as researcher_mod
from app.core.agent_parts.critic import critique, independent_role
from app.core.agent_parts.question_engine import (
    QuestionEngineContext,
    build_question_engine,
    settle,
)
from app.core.agent_parts.ranker import RankContext, rank_candidates, similarity
from app.core.agent_parts.researcher import (
    ResearchBrief,
    SubmitSpec,
    ToolSpec,
    research,
)
from app.core.debrief_graph.circuit import reset_model_circuits
from app.core.strategy_agent.guard import RunGuard
from app.core.strategy_agent.schemas import ModelPrice, RoleSpec

from .fakes import chat, tool_call

PRICES = {
    "gpt-4.1-mini": ModelPrice(input_per_m=0.4, output_per_m=1.6),
    "gemini-2.5-flash": ModelPrice(input_per_m=0.3, output_per_m=2.5),
    "claude-sonnet-4-5": ModelPrice(input_per_m=3, output_per_m=15),
}
SUBMIT = SubmitSpec(
    name="submit_evidence",
    description="Submit what you found.",
    input_schema={
        "type": "object",
        "properties": {
            "evidence": {"type": "array", "items": {"type": "object"}},
            "answers": {"type": "array", "items": {"type": "object"}},
        },
        "required": ["evidence"],
    },
)
READ = ToolSpec(
    name="manual_search",
    description="Search the manual.",
    input_schema={
        "type": "object",
        "properties": {"query": {"type": "string"}},
        "required": ["query"],
    },
)


@pytest.fixture(autouse=True)
def _no_usage_rows(monkeypatch):
    reset_model_circuits()
    monkeypatch.setattr(
        "app.core.strategy_agent.guard.emit_llm_usage", lambda *a, **k: None
    )


def role(model="gpt-4.1-mini", backup=None, schema=None) -> RoleSpec:
    return RoleSpec(
        task_id="t",
        prompt_code="p",
        system="sys",
        schema_name="submit_x",
        answer_schema=schema or {"type": "object", "properties": {}},
        model=model,
        backup_model=backup,
        max_tokens=1000,
    )


def guard(models: Dict[str, Any], cap=1.0) -> RunGuard:
    return RunGuard("run-1", cap, PRICES, models_factory=lambda n, t: models.get(n))


# ---------------------------------------------------------------- ranker (ported)


def draft(**over) -> Dict[str, Any]:
    d = {
        "text": "Which buyer should Ally win first in the next twelve months?",
        "topic": "target buyer",
        "format": "pick_one",
        "origin": {"kind": "unknown_element"},
        "impact": 0.9,
        "ownerOnly": 1,
        "readiness": 1,
        "effort": 0.2,
    }
    d.update(over)
    return d


def test_ranker_orders_and_drops_near_duplicates():
    ranked = rank_candidates(
        [
            draft(
                text="Low impact question about colours of the dashboard",
                topic="ui",
                impact=0.2,
            ),
            draft(),
            draft(
                text="Which buyer should Ally win first in the next twelve months, really?"  # noqa: E501
            ),
        ]
    )
    assert ranked[0]["draft"]["text"] == draft()["text"]
    assert len(ranked) == 2


def test_ranker_drops_existing_and_applies_lessons_and_skips():
    assert (
        rank_candidates([draft()], RankContext(existing_texts=[draft()["text"]])) == []
    )
    a = draft(
        text="Should Ally charge per seat or per organisation for training?",
        topic="pricing",
    )
    b = draft(
        text="Which partner type gets the next big feature investment first?",
        topic="roadmap",
    )
    ranked = rank_candidates([a, b], RankContext(lesson_weights={"topic:pricing": 0.5}))
    assert ranked[0]["draft"]["topic"] == "roadmap"
    ranked = rank_candidates([a, b], RankContext(skipped_topics={"roadmap": 3}))
    assert ranked[0]["draft"]["topic"] == "pricing"
    assert similarity("alpha beta gamma delta", "alpha beta gamma delta") == 1
    assert similarity("alpha beta", "gamma delta") == 0


def test_ranker_ignores_insight():
    a = draft(
        text="Should Ally charge per seat or per organisation for training?", topic="p"
    )
    b = {**a, "insight": {"kind": "market", "takeaway": "Most buyers pay per seat."}}
    assert rank_candidates([a])[0]["breakdown"] == rank_candidates([b])[0]["breakdown"]


# ---------------------------------------------------------------- critic


def test_critic_runs_on_another_provider():
    gem = chat("gemini-2.5-flash", structured=[{"score": 70, "issues": []}])
    gpt = chat("gpt-4.1-mini", structured=[{"score": 99, "issues": []}])
    g = guard({"gemini-2.5-flash": gem, "gpt-4.1-mini": gpt})
    r = role("gpt-4.1-mini", "gemini-2.5-flash")
    out = pytest.importorskip("asyncio").run(
        critique(
            guard=g,
            role_name="critic",
            role=r,
            material="doc",
            rubric="R",
            avoid_provider="openai",
        )
    )
    assert out.ok and out.model == "gemini-2.5-flash" and out.value["score"] == 70
    assert "<rubric>\nR\n</rubric>" in gem.seen[0][1].content
    assert not gpt.seen


@pytest.mark.asyncio
async def test_critic_no_verdict_without_independent_model_or_budget():
    r = role("gpt-4.1-mini")
    assert independent_role(r, "openai") is None
    g = guard({"gpt-4.1-mini": chat("gpt-4.1-mini")})
    out = await critique(
        guard=g, role_name="critic", role=r, material="m", avoid_provider="openai"
    )
    assert out.status == "no_verdict" and "other than openai" in out.reason
    g = guard({"gemini-2.5-flash": chat("gemini-2.5-flash", structured=[{}])}, cap=0.0)
    out = await critique(
        guard=g, role_name="critic", role=role("gemini-2.5-flash"), material="m"
    )
    assert out.status == "no_verdict" and out.budget
    g = guard(
        {
            "gemini-2.5-flash": chat(
                "gemini-2.5-flash", structured=[RuntimeError("down")]
            )
        }
    )
    out = await critique(
        guard=g, role_name="critic", role=role("gemini-2.5-flash"), material="m"
    )
    assert out.status == "no_verdict" and "down" in out.reason


# ---------------------------------------------------------------- researcher


@pytest.mark.asyncio
async def test_researcher_reads_then_submits():
    calls: List[Any] = []

    async def call_tool(name, args):
        calls.append((name, args))
        return {"ok": True, "hits": [{"slug": "a", "title": "A", "snippet": "x"}]}

    model = chat(
        "gpt-4.1-mini",
        script=[
            tool_call("manual_search", {"query": "pricing"}),
            tool_call(
                "submit_evidence", {"evidence": [{"claim": "c"}], "answers": []}, 1
            ),
        ],
    )
    out = await research(
        guard=guard({"gpt-4.1-mini": model}),
        role_name="researcher",
        role=role(),
        brief=ResearchBrief(["How is Ally priced?"], context="ctx"),
        tools=[READ],
        call_tool=call_tool,
        submit=SUBMIT,
    )
    assert out.status == "ok"
    assert out.submission == {"evidence": [{"claim": "c"}], "answers": []}
    assert calls == [("manual_search", {"query": "pricing"})]
    assert out.activity == ["manual_search(query=pricing): 1 hits"]
    assert len(out.calls) == 2 and out.cost_usd > 0
    assert "1. How is Ally priced?" in str(model.seen[0])


@pytest.mark.asyncio
async def test_researcher_cap_forces_the_submission():
    async def call_tool(name, args):
        return {"ok": True}

    model = chat(
        "gpt-4.1-mini",
        script=[
            tool_call("manual_search", {"query": "a"}),
            tool_call("submit_evidence", {"evidence": []}, 1),
        ],
    )
    out = await research(
        guard=guard({"gpt-4.1-mini": model}),
        role_name="researcher",
        role=role(),
        brief=ResearchBrief(["q"]),
        tools=[READ],
        call_tool=call_tool,
        submit=SUBMIT,
        max_steps=2,
    )
    assert out.status == "ok"
    assert model.tool_choices[-1] == "submit_evidence"


@pytest.mark.asyncio
async def test_researcher_budget_and_web_unavailable():
    model = chat(
        "gpt-4.1-mini", script=[tool_call("submit_evidence", {"evidence": []})]
    )
    out = await research(
        guard=guard({"gpt-4.1-mini": model}, cap=0.0),
        role_name="researcher",
        role=role(),
        brief=ResearchBrief(["q"]),
        tools=[READ],
        call_tool=None,
        submit=SUBMIT,
    )
    assert out.status == "budget" and not model.seen
    out = await research(
        guard=guard({"gpt-4.1-mini": model}),
        role_name="web",
        role=role(),
        brief=ResearchBrief(["q"]),
        tools=[],
        call_tool=None,
        submit=SUBMIT,
        web_searches=3,
    )
    assert out.status == "unavailable" and "Gemini" in out.error


# ------------------------------------------- web: Gemini grounded on Google Search

GROUNDING = {
    "grounding_chunks": [
        {"web": {"uri": "https://vendor.example/hindi", "title": "vendor.example"}},
    ],
    "grounding_supports": [
        {
            "segment": {"text": "Vendor sells Hindi voice agents."},
            "grounding_chunk_indices": [0],
        }
    ],
    "web_search_queries": ["hindi voice agent vendor"],
}


def fake_search(monkeypatch, meta=GROUNDING, error=None):
    calls: List[Dict[str, Any]] = []

    async def search(model, system, user, max_tokens):
        calls.append({"model": model, "user": user})
        if error:
            raise error
        return researcher_mod.GroundedAnswer(
            text="Vendor sells Hindi voice agents.",
            metadata=meta,
            input_tokens=1000,
            output_tokens=100,
        )

    monkeypatch.setattr(researcher_mod, "grounded_search", search)
    return calls


@pytest.mark.asyncio
async def test_web_research_reads_grounded_pages_and_charges_the_fee(monkeypatch):
    calls = fake_search(monkeypatch)
    gemini = chat(
        "gemini-2.5-flash",
        script=[
            tool_call(
                "submit_evidence",
                {"evidence": [{"source": "https://vendor.example/hindi"}]},
            )
        ],
    )
    g = guard({"gemini-2.5-flash": gemini}, cap=1.0)
    out = await research(
        guard=g,
        role_name="web",
        role=role("gemini-2.5-flash"),
        brief=ResearchBrief(["Who sells Hindi voice agents?", "At what price?"]),
        tools=[READ],
        call_tool=None,
        submit=SUBMIT,
        web_searches=3,
    )
    assert out.status == "ok"
    # One grounded answer per question, never more than the cap.
    assert [c["model"] for c in calls] == ["gemini-2.5-flash"] * 2
    assert out.web_results == [
        {
            "url": "https://vendor.example/hindi",
            "title": "vendor.example",
            "text": "Vendor sells Hindi voice agents.",
        }
    ]
    # The loop read the pages, and had no tools but the submit tool.
    seen = str(gemini.seen[0][-1].content)
    assert "<web_results>" in seen and "https://vendor.example/hindi" in seen
    # Two fees ($0.035 each on Gemini 2.x) plus every call's tokens.
    assert out.cost_usd >= 2 * researcher_mod.GROUNDED_REQUEST_USD
    assert g.spent_usd == pytest.approx(out.cost_usd, abs=1e-3)


@pytest.mark.asyncio
async def test_web_research_caps_the_searches(monkeypatch):
    calls = fake_search(monkeypatch)
    gemini = chat(
        "gemini-2.5-flash", script=[tool_call("submit_evidence", {"evidence": []})]
    )
    await research(
        guard=guard({"gemini-2.5-flash": gemini}),
        role_name="web",
        role=role("gemini-2.5-flash"),
        brief=ResearchBrief([f"q{i}" for i in range(6)]),
        tools=[],
        call_tool=None,
        submit=SUBMIT,
        web_searches=3,
    )
    assert len(calls) == 3
    # The questions past the cap are folded into the last search.
    assert "q5" in calls[-1]["user"]


@pytest.mark.asyncio
async def test_a_failed_search_charges_nothing(monkeypatch):
    fake_search(monkeypatch, error=RuntimeError("429 quota"))
    gemini = chat(
        "gemini-2.5-flash", script=[tool_call("submit_evidence", {"evidence": []})]
    )
    g = guard({"gemini-2.5-flash": gemini})
    out = await research(
        guard=g,
        role_name="web",
        role=role("gemini-2.5-flash"),
        brief=ResearchBrief(["q"]),
        tools=[],
        call_tool=None,
        submit=SUBMIT,
        web_searches=3,
    )
    assert out.status == "failed" and "429" in out.error
    assert out.cost_usd == 0 and g.spent_usd == 0
    assert out.submission is None and not gemini.seen


@pytest.mark.asyncio
async def test_a_search_with_no_pages_submits_nothing(monkeypatch):
    fake_search(monkeypatch, meta={})
    gemini = chat(
        "gemini-2.5-flash", script=[tool_call("submit_evidence", {"evidence": []})]
    )
    out = await research(
        guard=guard({"gemini-2.5-flash": gemini}),
        role_name="web",
        role=role("gemini-2.5-flash"),
        brief=ResearchBrief(["q"]),
        tools=[],
        call_tool=None,
        submit=SUBMIT,
        web_searches=1,
    )
    assert out.status == "no_submission" and out.submission is None
    assert out.cost_usd >= researcher_mod.GROUNDED_REQUEST_USD


@pytest.mark.asyncio
async def test_web_search_needs_the_cap_for_its_fee(monkeypatch):
    calls = fake_search(monkeypatch)
    gemini = chat("gemini-2.5-flash", script=[])
    out = await research(
        guard=guard({"gemini-2.5-flash": gemini}, cap=0.01),
        role_name="web",
        role=role("gemini-2.5-flash"),
        brief=ResearchBrief(["q"]),
        tools=[],
        call_tool=None,
        submit=SUBMIT,
        web_searches=3,
    )
    assert out.status == "budget" and calls == []


def test_gemini_grounding_fees():
    assert researcher_mod.grounding_fee_usd("gemini-2.5-flash", 4) == 0.035
    assert researcher_mod.grounding_fee_usd("gemini-3-flash-preview", 2) == 0.028


# ---------------------------------------------------------------- question engine


def candidate(text, **over):
    c = {
        "text": text,
        "why": "w",
        "topic": text.split()[0],
        "format": "pick_one",
        "origin": {"kind": "unknown_element"},
        "impact": 0.8,
        "ownerOnly": 0.9,
        "readiness": 1,
        "effort": 0.1,
    }
    c.update(over)
    return c


@pytest.mark.asyncio
async def test_question_engine_prechecks_ranks_and_drops_answered():
    cands = [
        candidate("Alpha question about which buyers matter most now"),
        candidate(
            "Bravo question about current pricing plans published",
            researchQuery="pricing",
            ownerOnly=0.2,
            impact=0.9,
        ),
        candidate(
            "Charlie question about weekly active usage numbers",
            researchQuery="usage",
            ownerOnly=0.3,
        ),
    ]
    model = chat(
        "gpt-4.1-mini",
        structured=[{"candidates": cands, "retire": [{"questionId": "q1"}]}],
    )
    looked: List[str] = []

    async def lookup(c):
        looked.append(c["researchQuery"])
        if c["researchQuery"] == "pricing":
            return {"outcome": "answered", "evidenceIds": ["e1"]}
        return {"outcome": "partly", "evidenceIds": ["e2"]}

    engine = build_question_engine()
    out = await engine.ainvoke(
        {"prompt": "gaps", "steps": [], "prechecks": []},
        context=QuestionEngineContext(
            guard=guard({"gpt-4.1-mini": model}),
            drafter_role=role(),
            lookup=lookup,
            limit=10,
        ),
    )
    assert sorted(looked) == ["pricing", "usage"]
    texts = [b["draft"]["text"] for b in out["bench"]]
    assert texts == [cands[0]["text"], cands[2]["text"]]
    assert out["answered"][0]["text"] == cands[1]["text"]
    charlie = out["bench"][1]["draft"]
    assert charlie["evidenceIds"] == ["e2"]
    assert charlie["researchCheck"] == {
        "checked": True,
        "outcome": "partly",
        "evidenceIds": ["e2"],
    }
    assert out["bench"][0]["draft"]["researchCheck"] == {"checked": False}
    assert out["retire"] == [{"questionId": "q1"}]


@pytest.mark.asyncio
async def test_question_engine_stops_on_budget():
    engine = build_question_engine()
    out = await engine.ainvoke(
        {"prompt": "gaps", "steps": [], "prechecks": []},
        context=QuestionEngineContext(
            guard=guard({"gpt-4.1-mini": chat("gpt-4.1-mini")}, cap=0),
            drafter_role=role(),
        ),
    )
    assert out["status"] == "budget_spent" and not out.get("bench")


def test_settle_marks_unchecked():
    out = settle(
        [candidate("x y z")],
        [{"index": 0, "outcome": "not_checked", "evidenceIds": []}],
    )
    assert out["kept"][0]["researchCheck"] == {"checked": False}


def test_shared_parts_take_no_strategy_specific_input():
    for fn in (research, critique, critic_mod.critique, researcher_mod.research):
        for name in inspect.signature(fn).parameters:
            assert "strategy" not in name
    for f in QuestionEngineContext.__dataclass_fields__:
        assert "strategy" not in f
    for mod in (critic_mod, qe_mod, researcher_mod):
        src = inspect.getsource(mod).lower()
        assert "strategy_" not in src.replace("app.core.strategy_agent", "")
