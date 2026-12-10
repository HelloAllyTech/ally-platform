"""Drift and target organisations on LangGraph (port chunk 17), against the eval
harness's fake gateway with scripted models. No real model or network."""

from __future__ import annotations

from typing import Any, Dict, List

import pytest
from langgraph.checkpoint.memory import InMemorySaver

from app.core.debrief_graph.circuit import reset_model_circuits
from app.core.strategy_agent.background import (
    BUILDERS,
    RECURSION_LIMIT,
    BackgroundContext,
    BackgroundRunRequest,
    DriftInputs,
    TargetInputs,
)
from app.core.strategy_agent.runner import run_strategy
from app.core.strategy_eval import background_eval as be
from app.core.strategy_eval.fixtures import load_fixture
from app.core.strategy_eval.gateway import FakeGateway
from tests.core.agent_parts.fakes import chat, tool_call


@pytest.fixture(autouse=True)
def _quiet(monkeypatch):
    reset_model_circuits()
    monkeypatch.setattr(
        "app.core.strategy_agent.guard.emit_llm_usage", lambda *a, **k: None
    )


class Gw:
    def __init__(self, fake: FakeGateway) -> None:
        self.fake = fake
        self.ids: List[str] = []
        self.tools: List[str] = []

    async def call(self, tool, body, call_id=None):
        self.tools.append(tool)
        if call_id:
            self.ids.append(call_id)
        return await self.fake.call(tool, body)

    async def aclose(self):
        return None


def roles(**models: str):
    return be.role_specs(models or None)


async def run(kind: str, fake: FakeGateway, models: Dict[str, Any], **over):
    gw = Gw(fake)
    req = BackgroundRunRequest(
        run_id=f"run-{kind}",
        kind=kind,
        gateway_url="fake://",
        token="t",
        cap_usd=over.pop("cap", 1.0),
        prices=be.PRICES,
        roles=over.pop("roles", None) or roles(),
        drift=DriftInputs(research_tools=be.research_tools()),
        targets=TargetInputs(**over),
    )
    out = await run_strategy(
        BUILDERS[kind](InMemorySaver()),
        req,
        gateway=gw,
        models_factory=lambda n, t: models.get(n),
        context_cls=BackgroundContext,
        recursion_limit=RECURSION_LIMIT,
    )
    return out, gw


def kestrel_drift() -> FakeGateway:
    fake = FakeGateway(load_fixture("kestrel-peer"))
    fake.load_drift_case()
    return fake


@pytest.mark.asyncio
async def test_drift_researches_supersedes_stale_and_raises_drift_issues():
    gpt = chat(
        "gpt-4.1-mini",
        script=[
            tool_call("roadmap_search", {"query": "schools"}),
            tool_call(
                "submit_evidence",
                {
                    "evidence": [
                        {
                            "sourceType": "roadmap",
                            "claim": "KP-31 sells to three secondary schools.",
                            "confidence": 0.9,
                        }
                    ],
                    "answers": [],
                },
                1,
            ),
        ],
    )
    gem = chat(
        "gemini-2.5-flash",
        structured=[
            {
                "drift": [
                    {
                        "summary": "The roadmap now sells to secondary schools.",
                        "severity": "high",
                        "elementIds": ["ng2", "not-an-element"],
                        "evidenceIds": ["ev-2"],
                    }
                ]
            }
        ],
    )
    fake = kestrel_drift()
    out, gw = await run("drift", fake, {"gpt-4.1-mini": gpt, "gemini-2.5-flash": gem})
    assert out["status"] == "finished", out
    assert [s["name"] for s in out["steps"]] == ["research", "drift"]
    assert fake.superseded == ["ev-1"]  # the stale claim, once research found evidence
    assert fake.drift_issues[0]["elementIds"] == ["ng2"]
    assert be.grade_drift(fake.fixture, fake)["linked"] is True
    assert "run-drift:drift" in gw.ids and "run-drift:stale" in gw.ids
    # the checker read the model and the new evidence, rendered by the gateway
    assert "KP-31" in gem.seen[0][1].content and "(ng2)" in gem.seen[0][1].content
    assert out["estimated_cost_usd"] > 0


@pytest.mark.asyncio
async def test_drift_with_no_checker_answer_fails_and_writes_no_issue():
    gpt = chat("gpt-4.1-mini", script=[tool_call("submit_evidence", {"evidence": []})])
    gem = chat(
        "gemini-2.5-flash", structured=[RuntimeError("down"), RuntimeError("down")]
    )
    fake = kestrel_drift()
    out, _ = await run("drift", fake, {"gpt-4.1-mini": gpt, "gemini-2.5-flash": gem})
    assert out["status"] == "failed"
    assert fake.drift_issues == [] and fake.superseded == []


@pytest.mark.asyncio
async def test_drift_stops_at_the_cap_before_the_checker():
    gpt = chat("gpt-4.1-mini", script=[tool_call("submit_evidence", {"evidence": []})])
    fake = kestrel_drift()
    out, gw = await run("drift", fake, {"gpt-4.1-mini": gpt}, cap=0.0)
    assert out["status"] == "budget_spent"
    assert "record_drift" not in gw.tools


def sorter_answer(n: int, org_type: str = "peer_support") -> Dict[str, Any]:
    return {
        "orgs": [
            {
                "index": i,
                "orgType": org_type,
                "region": "europe",
                "sizeBand": "large",
                "trainsCounsellors": "yes",
            }
            for i in range(n)
        ]
    }


def kestrel_targets(focus=None) -> FakeGateway:
    fake = FakeGateway(load_fixture("kestrel-peer"))
    fake.load_targets_case(focus)
    return fake


@pytest.mark.asyncio
async def test_sort_tags_in_batches_by_ids_then_suggests_a_focus():
    gpt = chat(
        "gpt-4.1-mini",
        structured=[
            sorter_answer(0),  # an empty answer is a failed batch: the same rows again
            {"orgs": [{"index": 0, "orgType": "invented", "region": "mars"}]},
            {"orgType": "peer_support", "region": "europe", "reason": "Unions first."},
        ],
    )
    fake = kestrel_targets()
    # one batch of 6 left: partly answered, the rest unknown
    for o in fake.target_rows[6:]:
        o.update({**o["truth"], "sizeBand": "large", "sorted": True})
    out, gw = await run("targets_sort", fake, {"gpt-4.1-mini": gpt})
    assert out["status"] == "finished", out
    first = fake.target_rows[0]
    assert (first["orgType"], first["region"]) == ("other", "unknown")
    assert all(o["sorted"] for o in fake.target_rows)
    assert fake.target_recommendation["orgType"] == "peer_support"
    assert gw.ids[0] == f"run-targets_sort:tags:{fake.target_rows[0]['id']}"
    assert next(s for s in out["steps"] if s["name"] == "sort 1")["status"] == "failed"
    tags_step = next(s for s in out["steps"] if s["name"] == "sort 2")
    assert tags_step["log"][-1] == {"tagged": 6}
    # no read tool was called: organisations reach the model only in rendered text
    assert set(gw.tools) <= {
        "background_context",
        "save_target_tags",
        "save_target_focus",
    }
    # indexes, never ids, in what the model saw
    assert "org-00" not in gpt.seen[0][1].content


@pytest.mark.asyncio
async def test_sort_fails_after_two_failed_batches_in_a_row():
    gpt = chat("gpt-4.1-mini", structured=[RuntimeError("x")] * 4)
    fake = kestrel_targets()
    out, _ = await run("targets_sort", fake, {"gpt-4.1-mini": gpt})
    assert out["status"] == "failed"
    assert not any(o["sorted"] for o in fake.target_rows)


@pytest.mark.asyncio
async def test_sort_stops_at_the_batch_limit_and_still_suggests_a_focus():
    gpt = chat(
        "gpt-4.1-mini",
        structured=[sorter_answer(12), {"orgType": "peer_support", "reason": "r"}],
    )
    fake = kestrel_targets()
    out, _ = await run("targets_sort", fake, {"gpt-4.1-mini": gpt}, max_sort_batches=1)
    assert out["status"] == "finished"
    assert fake.target_recommendation is not None


def truth_tagged(fake: FakeGateway) -> None:
    for o in fake.target_rows:
        o.update({**o["truth"], "sizeBand": "large", "sorted": True})


@pytest.mark.asyncio
async def test_research_scores_the_focus_one_by_one_and_marks_no_answer_failed(
    monkeypatch,
):
    # Web search is Gemini grounded on Google Search (owner, 12-10); faked here.
    from app.core.agent_parts import researcher as researcher_mod

    async def grounded(model, system, user, max_tokens):
        return researcher_mod.GroundedAnswer(
            text="Nothing found.",
            metadata={
                "grounding_chunks": [
                    {"web": {"uri": "https://dir.example/", "title": "dir"}}
                ]
            },
            input_tokens=500,
            output_tokens=50,
        )

    monkeypatch.setattr(researcher_mod, "grounded_search", grounded)
    haiku = chat(
        "gemini-2.5-flash",
        script=[
            tool_call("submit_fit", {"found": False, "note": "Nothing on the web."}),
            tool_call("submit_fit", {"found": True, "fitScore": 140, "note": "n"}, 1),
            # third: never submits
        ],
    )
    fake = kestrel_targets({"orgType": "peer_support"})
    truth_tagged(fake)
    out, gw = await run(
        "targets_research",
        fake,
        {"gemini-2.5-flash": haiku},
        research_per_run=3,
        research_max_steps=1,
    )
    assert out["status"] == "finished", out
    done = [o for o in fake.target_rows if o["researchStatus"]]
    assert sorted(o["researchStatus"] for o in done) == ["done", "failed", "not_found"]
    assert [o["fit"]["fitScore"] for o in done if o.get("fit", {}).get("fitScore")] == [
        100
    ]
    assert all(o["orgType"] == "peer_support" for o in done)
    assert len([i for i in gw.ids if ":fit:" in i]) == 3
    # one grounded search per organisation, charged when it ran: 3 × $0.035
    assert out["estimated_cost_usd"] >= 0.105


@pytest.mark.asyncio
async def test_research_without_a_web_model_writes_nothing():
    fake = kestrel_targets({"orgType": "peer_support"})
    truth_tagged(fake)
    out, gw = await run("targets_research", fake, {})
    assert out["status"] == "failed"
    assert "save_target_fit" not in gw.tools
    assert not any(o["researchStatus"] for o in fake.target_rows)


@pytest.mark.asyncio
async def test_research_with_no_focus_does_nothing():
    fake = kestrel_targets(None)
    truth_tagged(fake)
    out, gw = await run("targets_research", fake, {})
    assert out["status"] == "finished" and gw.tools == ["background_context"]


@pytest.mark.asyncio
async def test_the_be_mirror_and_the_graph_grade_alike_on_the_same_script():
    def models():
        return {
            "gpt-4.1-mini": chat(
                "gpt-4.1-mini",
                script=[tool_call("submit_evidence", {"evidence": []})],
            ),
            "gemini-2.5-flash": chat(
                "gemini-2.5-flash",
                structured=[
                    {
                        "drift": [
                            {
                                "summary": "Selling to schools.",
                                "severity": "high",
                                "elementIds": ["ng2"],
                            }  # noqa: E501
                        ]
                    }
                ],
            ),
        }

    grades = []
    for name in ("graph", "be"):
        m = models()
        engine = be.ENGINES[name](be.role_specs(), lambda n, t, m=m: m.get(n))
        case = await be.run_case(
            engine, "drift", load_fixture("kestrel-peer"), engine.roles
        )
        assert case["status"] == "finished", case
        grades.append({k: v for k, v in case["grade"].items()})
    assert grades[0] == grades[1]


@pytest.mark.asyncio
async def test_drift_cases_mirror_ally_be_search_and_evidence_block():
    fake = kestrel_drift()
    # roadmapSearch: any word over two letters as a substring, newest first
    q = {"query": "dashboard schools"}
    hits = (await fake.call("roadmap_search", q))["matches"]
    assert hits and hits[0]["code"] == "KP-32"
    everything = (await fake.call("roadmap_search", {"query": "a b"}))["matches"]
    assert everything[0]["code"] == "KP-32" and len(everything) <= 15
    # evidence.recent: superseded rows dropped
    fake.superseded = ["ev-1"]
    ctx = await fake.call("background_context", {"part": "drift_critic"})
    assert "[ev-1]" not in ctx["user"]
