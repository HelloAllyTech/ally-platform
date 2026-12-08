"""The deep pass and discovery on LangGraph (chunk 16), against the eval harness's
fake gateway with scripted models. No real model or network."""

from __future__ import annotations

from typing import Any, Dict, List

import httpx
import pytest
from langgraph.checkpoint.memory import InMemorySaver

from app.core.debrief_graph.circuit import reset_model_circuits
from app.core.strategy_agent.deep_pass import build_deep_pass_graph
from app.core.strategy_agent.gateway import HttpStrategyGateway
from app.core.strategy_agent.runner import run_strategy
from app.core.strategy_agent.schemas import DeepPassInputs, StrategyRunRequest
from app.core.strategy_eval.fixtures import load_fixture
from app.core.strategy_eval.gateway import FakeGateway
from app.core.strategy_eval.graph_agent import DEFAULT_PRICES, GraphAgent
from tests.core.agent_parts.fakes import chat, tool_call


@pytest.fixture(autouse=True)
def _quiet(monkeypatch):
    reset_model_circuits()
    monkeypatch.setattr(
        "app.core.strategy_agent.guard.emit_llm_usage", lambda *a, **k: None
    )


class Gw:
    """The fake gateway under the runner's interface, recording call ids."""

    def __init__(self, fake: FakeGateway) -> None:
        self.fake = fake
        self.ids: List[str] = []

    async def call(self, tool, body, call_id=None):
        if call_id:
            self.ids.append(call_id)
        return await self.fake.call(tool, body)

    async def aclose(self):
        return None


def card(text: str, **over) -> Dict[str, Any]:
    c = {
        "text": text,
        "why": "It decides where we play.",
        "topic": text.split()[0].lower(),
        "affects": ["where_to_play"],
        "format": "pick_one",
        "options": [
            {"id": "a", "label": "Helplines", "consequence": "x"},
            {"id": "b", "label": "Universities", "consequence": "y"},
        ],
        "origin": {"kind": "unknown_element"},
        "evidenceIds": [],
        "impact": 0.8,
        "ownerOnly": 0.9,
        "readiness": 1,
        "effort": 0.1,
        "insight": {"kind": "strategy", "takeaway": "Focus beats breadth."},
    }
    c.update(over)
    return c


REVISION = {
    "changes": [
        {
            "op": "add",
            "sectionKey": "challenge",
            "statement": "Small helplines can't train volunteers fast enough.",
            "status": "hypothesis",
            "confidence": 0.4,
            "reason": "evidence",
        }
    ],
    "changeSummary": [{"sectionKey": "challenge", "summary": "First hypothesis."}],
}
REVIEW = {
    "score": 62,
    "issues": [
        {
            "criterion": "coherence",
            "severity": "medium",
            "summary": "Pricing conflicts with the manual.",
        }
    ],
}


def agent(models: Dict[str, Any]) -> GraphAgent:
    return GraphAgent(
        load_fixture("kestrel-peer"), models_factory=lambda n, t: models.get(n)
    )


def request(a: GraphAgent, kind: str, cap: float = 1.0) -> StrategyRunRequest:
    return StrategyRunRequest(
        run_id=f"run-{kind}",
        kind=kind,
        gateway_url="fake://",
        token="t",
        cap_usd=cap,
        prices=DEFAULT_PRICES,
        roles=a.deep_roles,
        deep=DeepPassInputs(research_tools=a.research_tools, precheck_top=2),
    )


@pytest.mark.asyncio
async def test_discovery_writes_v0_reviews_publishes_and_benches():
    gpt = chat(
        "gpt-4.1-mini",
        script=[
            tool_call("manual_search", {"query": "pricing"}),
            tool_call(
                "submit_evidence",
                {
                    "evidence": [
                        {
                            "sourceType": "manual",
                            "claim": "Plans start at 2 seats.",
                            "confidence": 0.8,
                        }
                    ],
                    "answers": [],
                },
                1,
            ),
            # the pre-check of "pricing": answered with evidence
            tool_call(
                "submit_evidence",
                {
                    "evidence": [
                        {
                            "sourceType": "manual",
                            "claim": "Price is per seat.",
                            "confidence": 0.9,
                        }
                    ],
                    "answers": [
                        {
                            "question": "pricing",
                            "answer": "Per seat.",
                            "evidenceIndexes": [0],
                        }
                    ],
                },
                2,
            ),
        ],
        structured=[
            REVISION,
            {
                "candidates": [
                    card("Which buyers should we win first in the next year?"),
                    card(
                        "How do we price our plans today for helplines?",
                        researchQuery="pricing",
                        ownerOnly=0.2,
                    ),
                ]
            },
        ],
    )
    gem = chat("gemini-2.5-flash", structured=[REVIEW])
    a = agent({"gpt-4.1-mini": gpt, "gemini-2.5-flash": gem})
    fake = FakeGateway(a.stub.fixture)
    gw = Gw(fake)
    out = await run_strategy(
        build_deep_pass_graph(InMemorySaver()),
        request(a, "discovery"),
        gateway=gw,
        models_factory=a.models_factory,
    )
    assert out["status"] == "finished", out
    assert [s["name"] for s in out["steps"]][:4] == [
        "research",
        "write",
        "critique",
        "questions",
    ]
    assert [e["statement"] for e in fake.elements.values()] == [
        "Small helplines can't train volunteers fast enough."
    ]
    assert len(fake.versions) == 1 and fake.reviews == [{"score": 62.0, "issues": 1}]
    assert any("Pricing conflicts" in i["description"] for i in fake.issues)
    # research answered the pricing question: it never reaches the bench (rule 4)
    assert [c["question"] for c in fake.bench] == [
        "Which buyers should we win first in the next year?"
    ]
    assert len(fake.evidence) == 2
    assert "run-discovery:revision" in gw.ids and "run-discovery:publish" in gw.ids
    assert out["estimated_cost_usd"] > 0
    # the critic ran on another provider than the writer
    assert gem.seen and "Small helplines" in gem.seen[0][1].content


@pytest.mark.asyncio
async def test_no_critic_verdict_publishes_nothing_but_still_benches():
    gpt = chat(
        "gpt-4.1-mini",
        script=[tool_call("submit_evidence", {"evidence": []})],
        structured=[
            REVISION,
            {
                "candidates": [
                    card("Which buyers should we win first in the next year?")
                ]
            },
        ],
    )
    gem = chat(
        "gemini-2.5-flash", structured=[RuntimeError("down"), RuntimeError("down")]
    )
    a = agent({"gpt-4.1-mini": gpt, "gemini-2.5-flash": gem})
    fake = FakeGateway(a.stub.fixture)
    out = await run_strategy(
        build_deep_pass_graph(InMemorySaver()),
        request(a, "deep"),
        gateway=Gw(fake),
        models_factory=a.models_factory,
    )
    assert out["status"] == "finished"
    assert fake.versions == []
    assert any(
        s["name"] == "critique" and s["status"] == "no_verdict" for s in out["steps"]
    )
    assert len(fake.bench) == 1


@pytest.mark.asyncio
async def test_critic_never_on_the_writers_provider():
    gpt = chat(
        "gpt-4.1-mini",
        script=[tool_call("submit_evidence", {"evidence": []})],
        structured=[REVISION, {"candidates": []}],
    )
    a = agent({"gpt-4.1-mini": gpt})
    a.deep_roles["critic"] = a.deep_roles["critic"].model_copy(
        update={"model": "gpt-4.1-mini"}
    )
    fake = FakeGateway(a.stub.fixture)
    out = await run_strategy(
        build_deep_pass_graph(InMemorySaver()),
        request(a, "deep"),
        gateway=Gw(fake),
        models_factory=a.models_factory,
    )
    assert fake.versions == []
    crit = next(s for s in out["steps"] if s["name"] == "critique")
    assert (
        crit["status"] == "no_verdict"
        and "other than openai" in crit["log"][0]["reason"]
    )


@pytest.mark.asyncio
async def test_writer_cannot_change_a_decided_element():
    a = agent({})
    fake = FakeGateway(a.stub.fixture)
    fake.answers["ans-1"] = {"answerId": "ans-1"}
    await fake.call(
        "propose_element_change",
        {
            "elementKey": "e1",
            "sectionKey": "challenge",
            "statement": "Owner's call.",
            "status": "decided",
            "confidence": 1,
            "sources": {"answerIds": ["ans-1"]},
        },
    )
    out = await fake.call(
        "apply_revision",
        {
            "changes": [
                {
                    "op": "update",
                    "elementId": "e1",
                    "sectionKey": "challenge",
                    "statement": "Agent's rewrite.",
                    "status": "hypothesis",
                    "reason": "r",
                }
            ]
        },
    )
    assert fake.elements["e1"]["statement"] == "Owner's call."
    assert out["blocked"] == 1 and out["reopen"][0]["elementId"] == "e1"


@pytest.mark.asyncio
async def test_budget_stops_the_pass_before_any_call():
    gpt = chat("gpt-4.1-mini")
    a = agent({"gpt-4.1-mini": gpt})
    fake = FakeGateway(a.stub.fixture)
    out = await run_strategy(
        build_deep_pass_graph(InMemorySaver()),
        request(a, "deep", cap=0.0001),
        gateway=Gw(fake),
        models_factory=a.models_factory,
    )
    assert out["status"] == "budget_spent"
    assert not gpt.seen and fake.versions == [] and fake.bench == []


@pytest.mark.asyncio
async def test_research_skipped_at_the_budget_level():
    gpt = chat(
        "gpt-4.1-mini",
        structured=[
            REVISION,
            {
                "candidates": [
                    card(
                        "Which buyers should we win first?",
                        researchQuery="buyers",
                        ownerOnly=0.1,
                    )
                ]
            },
        ],
    )
    gem = chat("gemini-2.5-flash", structured=[REVIEW])
    a = agent({"gpt-4.1-mini": gpt, "gemini-2.5-flash": gem})
    fake = FakeGateway(a.stub.fixture)
    req = request(a, "deep")
    req.deep.research_allowed = False
    out = await run_strategy(
        build_deep_pass_graph(InMemorySaver()),
        req,
        gateway=Gw(fake),
        models_factory=a.models_factory,
    )
    assert out["steps"][0]["status"] == "skipped"
    assert fake.evidence == [] and len(fake.bench) == 1
    assert fake.bench[0]["researchCheck"] == {"checked": False}


@pytest.mark.asyncio
async def test_finished_run_answers_from_its_checkpoint():
    gpt = chat(
        "gpt-4.1-mini",
        script=[tool_call("submit_evidence", {"evidence": []})],
        structured=[REVISION, {"candidates": []}],
    )
    gem = chat("gemini-2.5-flash", structured=[REVIEW])
    a = agent({"gpt-4.1-mini": gpt, "gemini-2.5-flash": gem})
    fake = FakeGateway(a.stub.fixture)
    graph = build_deep_pass_graph(InMemorySaver())
    first = await run_strategy(
        graph, request(a, "deep"), gateway=Gw(fake), models_factory=a.models_factory
    )
    again = await run_strategy(
        graph, request(a, "deep"), gateway=Gw(fake), models_factory=a.models_factory
    )
    assert again["resumed"] and again["status"] == first["status"]
    assert len(fake.versions) == 1


@pytest.mark.asyncio
async def test_http_gateway_renews_an_old_token():
    seen: List[str] = []

    def handler(req: httpx.Request) -> httpx.Response:
        seen.append(f"{req.url.path} {req.headers['authorization']}")
        if req.url.path.endswith("/renew_token"):
            return httpx.Response(200, json={"ok": True, "token": "fresh"})
        return httpx.Response(200, json={"ok": True})

    gw = HttpStrategyGateway("http://be/gw", "old", renew_after_s=0)
    gw._client = httpx.AsyncClient(
        base_url="http://be/gw",
        headers={"Authorization": "Bearer old"},
        transport=httpx.MockTransport(handler),
    )
    await gw.call("manual_search", {"query": "x"})
    assert seen == [
        "/gw/tools/renew_token Bearer old",
        "/gw/tools/manual_search Bearer fresh",
    ]
    await gw.aclose()


def test_proposal_drops_an_unusable_insight_not_the_question():
    from app.core.strategy_agent.deep_pass import _as_proposal

    out = _as_proposal(
        {
            "draft": {
                "text": "Which segment first?",
                "options": ["Clinics", {"label": "Retail"}, {"x": 1}],
                "insight": {"kind": "psychology", "takeaway": "t"},
            }
        }
    )
    assert out["question"] == "Which segment first?"
    assert out["options"] == [{"label": "Clinics"}, {"label": "Retail"}]
    assert "insight" not in out
    ok = _as_proposal(
        {"draft": {"text": "Q here?", "insight": {"kind": "market", "takeaway": "t"}}}
    )
    assert ok["insight"] == {"kind": "market", "takeaway": "t"}


def test_candidate_research_query_kept_or_taken_from_a_lookup_able_draft():
    """Chunk 16b fix a: the pre-check runs on what the selector says it can look up."""
    from app.core.strategy_agent.deep_pass import _clean_candidate

    given = _clean_candidate(
        {"text": "Which buyer first?", "ownerOnly": 0.9, "researchQuery": " paying "}
    )
    assert given["researchQuery"] == "paying"
    lookup_able = _clean_candidate({"text": "How many unions pay?", "ownerOnly": 0.3})
    assert lookup_able["researchQuery"] == "How many unions pay?"
    owner_only = _clean_candidate({"text": "Which buyer first?", "ownerOnly": 0.95})
    assert "researchQuery" not in owner_only
    unscored = _clean_candidate({"text": "Which buyer first?", "researchQuery": ""})
    assert "researchQuery" not in unscored
    assert _clean_candidate({"text": "short"}) is None


def test_researched_block_lists_answers_with_their_evidence_ids():
    """Chunk 16b fix b: the selector sees what research settled this pass."""
    from app.core.strategy_agent.deep_pass import researched_block

    assert researched_block([]) == ""
    assert researched_block([{"question": "Q?", "answer": ""}]) == ""
    block = researched_block(
        [
            {"question": "How many pay?", "answer": "23.", "evidenceIds": ["ev-1"]},
            {"question": "What exists?", "answer": "Rooms.", "evidenceIds": []},
        ]
    )
    assert "<researched>" in block
    assert "- Q: How many pay?\n  A: 23. [evidence: ev-1]" in block
    assert "- Q: What exists?\n  A: Rooms.\n" in block
    assert "never ask the owner" in block


def test_gaps_block_turns_high_and_medium_critic_issues_into_gaps():
    """Chunk 16b fix c: the critic's issues reach the question engine as gaps."""
    from app.core.strategy_agent.deep_pass import gaps_block

    assert gaps_block([]) == ""
    assert gaps_block([{"severity": "low", "summary": "polish"}]) == ""
    block = gaps_block(
        [
            {"severity": "medium", "criterion": "measurable", "summary": "No targets."},
            {"severity": "high", "criterion": "real_choices", "summary": "Too broad."},
            {"severity": "high", "summary": ""},
        ]
    )
    lines = block.split("\n")
    assert lines[1] == "- (high, real_choices) Too broad."
    assert lines[2] == "- (medium, measurable) No targets."
    assert "origin issue" in block
