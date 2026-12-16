"""The PM Agent port's graph on a fake gateway and scripted models (no network, no
spend)."""

from __future__ import annotations

import math
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List

import pytest
from langchain_core.messages import AIMessage

from app.core.product_pm_agent import llm as llm_mod
from app.core.product_pm_agent.ledger import RunLedger
from app.core.product_pm_agent.llm import gemini_schema, restore_args, tool_dicts
from app.core.product_pm_agent.ranker import rank_candidates
from app.core.product_pm_agent.runner import run_shadow
from app.core.product_pm_agent.schemas import ShadowRunRequest, ToolDef

PRICE = {"input_per_m": 0.5, "output_per_m": 3.0}


def rec(
    title: str, evidence: List[str], category: str = "product", size: str = "S"
) -> Dict[str, Any]:
    return {
        "kind": "recommendation",
        "category": category,
        "recommendation": {
            "title": title,
            "whyHeadline": f"{title} because numbers",
            "change": ["one change"],
            "size": size,
            "risk": "low",
            "impactMetric": {"name": "activation", "direction": "up"},
            "evidenceIds": evidence,
            "opportunity": {
                "description": f"{title} long enough description",
                "productGoal": "Grow",
                "effort": "s",
            },
        },
    }


class FakeGateway:
    """ally-be's side: lane tools hand out evidence; the check and gate are simple
    stand-ins (the real ones are ally-be's own code, tested there)."""

    def __init__(self, gate_drop: str = "dup") -> None:
        self.calls: List[Dict[str, Any]] = []
        self.evidence: Dict[str, Dict[str, Any]] = {}
        self.submitted: List[Dict[str, Any]] = []
        self.gate_drop = gate_drop

    async def call(
        self, tool: str, body: Dict[str, Any], call_id: str | None = None
    ) -> Dict[str, Any]:
        self.calls.append({"tool": tool, "body": body, "call_id": call_id})
        if tool in ("analytics_section", "search_roadmap", "docs_search"):
            eid = f"ev{len(self.evidence) + 1}"
            ref = {
                "id": eid,
                "source": "analytics" if tool == "analytics_section" else "roadmap",
                "kind": "chart",
                "label": tool,
                "fetchedAt": datetime.now(timezone.utc).isoformat(),
                "excerpt": "learners 120, completion 40%",
            }
            self.evidence[eid] = ref
            return {
                "ok": True,
                "modelResult": f'<tool_data evidence_id="{eid}">data</tool_data>',
                "evidence": [ref],
            }
        if tool == "pm_check_candidates":
            results = []
            for raw in body["candidates"]:
                kind = raw.get("kind")
                b = raw.get(kind) or {}
                errors = []
                if kind == "recommendation":
                    if not b.get("title"):
                        errors.append("title: required")
                    for i, e in enumerate(b.get("evidenceIds") or []):
                        if e not in self.evidence:
                            errors.append(
                                f'evidenceIds[{i}]: "{e}" was not returned'
                                " by a tool in this run"
                            )
                if errors:
                    results.append({"errors": errors})
                else:
                    payload = {**b, "schemaVersion": 1}
                    results.append(
                        {
                            "errors": [],
                            "candidate": {
                                "lane": body["lane"],
                                "kind": kind,
                                "category": (body.get("forced") or {}).get("category")
                                or raw.get("category"),
                                "payload": payload,
                                "questionKey": (
                                    b.get("questionKey") if kind == "question" else None
                                ),
                                "revisedFromCardId": None,
                            },
                        }
                    )
            return {"results": results}
        if tool == "pm_gate_candidates":
            cands = body["candidates"]
            passed = [
                i
                for i, c in enumerate(cands)
                if self.gate_drop not in str(c["payload"].get("title", ""))
            ]
            failed = [
                {
                    "index": i,
                    "title": c["payload"].get("title"),
                    "reasons": ["duplicate"],
                }
                for i, c in enumerate(cands)
                if i not in passed
            ]
            return {"passed": passed, "failed": failed}
        if tool == "submit_shadow_result":
            self.submitted.append(body)
            return {"ok": True}
        return {"refused": "unknown_tool"}

    async def aclose(self) -> None:
        pass


class Scripted:
    """A chat model whose answers are scripted per lane (read from the system
    prompt)."""

    def __init__(self, scripts: Dict[str, List[Any]], seen: List[Dict[str, Any]]):
        self.scripts = scripts
        self.seen = seen
        self.tools: List[Dict[str, Any]] = []
        self.model = ""

    def bind_tools(self, tools, tool_choice=None):
        clone = Scripted(self.scripts, self.seen)
        clone.tools = tools
        clone.model = self.model
        clone.tool_choice = tool_choice
        return clone

    async def ainvoke(self, messages):
        system = messages[0].content
        key = next((k for k in self.scripts if k in system), None)
        assert key, system[:80]
        self.seen.append(
            {
                "key": key,
                "tools": [t["function"]["name"] for t in self.tools],
                "model": self.model,
                "n": len(messages),
            }
        )
        step = self.scripts[key].pop(0)
        if isinstance(step, Exception):
            raise step
        calls = step if isinstance(step, list) else [step]
        return AIMessage(
            content="",
            tool_calls=[
                {"name": n, "args": a, "id": f"{key}-{len(self.seen)}-{i}"}
                for i, (n, a) in enumerate(calls)
            ],
            usage_metadata={
                "input_tokens": 1000,
                "output_tokens": 200,
                "total_tokens": 1200,
            },
            response_metadata={"finish_reason": "STOP"},
        )


def factory(scripts, seen):
    def make(model, max_tokens, **_):
        m = Scripted(scripts, seen)
        m.model = model
        return m

    return make


def lane_spec(
    lane: str, tools: List[str], max_candidates: int = 2, forced=None
) -> Dict[str, Any]:
    return {
        "lane": lane,
        "task_id": "pm-agent-shadow-lane",
        "prompt_code": f"pm_agent_lane_{lane}",
        "system": f"LANE:{lane} prompt",
        "user_message": f"Lane: {lane}.",
        "tools": [
            {
                "name": t,
                "description": t,
                "input_schema": {
                    "type": "object",
                    "properties": {"q": {"type": "string"}},
                },
            }
            for t in tools
        ],
        "submit_tool": {
            "name": "submit_candidates",
            "description": "submit",
            "input_schema": {
                "type": "object",
                "properties": {
                    "candidates": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {"kind": {"type": "string"}},
                        },
                    }
                },
            },
        },
        "max_candidates": max_candidates,
        "forced": forced,
    }


def request(lanes, cap=5.0, slots=5) -> ShadowRunRequest:
    return ShadowRunRequest(
        run_id="shadow-1",
        ts_run_id="ts-1",
        gateway_url="http://gw",
        token="t",
        cap_usd=cap,
        prices={"gemini-3-flash-preview": PRICE, "gemini-2.5-flash": PRICE},
        models={
            "lane": {
                "model": "gemini-3-flash-preview",
                "backup_model": "gemini-2.5-flash",
            },
            "critic": {"model": "gemini-2.5-flash", "backup_model": "gemini-2.5-flash"},
        },
        lanes=lanes,
        critic={
            "task_id": "pm-agent-shadow-critic",
            "prompt_code": "pm_agent_critic",
            "system": "CRITIC prompt",
            "readiness_ids": ["goal_first", "who"],
            "rubric": ["grounded", "scoped"],
        },
        rank={
            "slots": slots,
            "max_questions": slots,
            "category_weights": {"product": 1.0, "infra": 1.0},
        },
    )


@pytest.fixture(autouse=True)
def usage(monkeypatch):
    rows: List[Any] = []
    monkeypatch.setattr(llm_mod, "emit_llm_usage", lambda *a, **k: rows.append((a, k)))
    return rows


READY = {"goal_first": True, "who": True}


@pytest.mark.asyncio
async def test_full_run_files_nothing_and_reports_ranked_findings(usage):
    gw = FakeGateway()
    seen: List[Dict[str, Any]] = []
    scripts = {
        "LANE:analytics": [
            ("analytics_section", {"q": "activation"}),
            (
                "submit_candidates",
                {
                    "candidates": [
                        rec("Fix onboarding drop", ["ev1"]),
                        rec("dup of roadmap", ["ev1"]),
                    ]
                },
            ),
        ],
        "LANE:infra_cost": [
            ("docs_search", {"q": "cost"}),
            (
                "submit_candidates",
                {"candidates": [rec("Cut judge spend", ["ev2"], category="infra")]},
            ),
        ],
        "CRITIC": [
            (
                "submit_verdicts",
                {
                    "verdicts": [
                        {
                            "index": 0,
                            "pass": True,
                            "reasons": [],
                            "roadmapReadiness": READY,
                        },
                        {
                            "index": 1,
                            "pass": False,
                            "failed": ["scoped"],
                            "reasons": ["needs a decision"],
                            "roadmapReadiness": READY,
                            "missingKnowledge": {
                                "title": "Which model may the judge use?",
                                "askedBecause": "b",
                                "usedFor": "u",
                                "options": [
                                    {"label": "a", "consequence": "c"},
                                    {"label": "b", "consequence": "d"},
                                ],
                            },
                        },
                    ]
                },
            )
        ],
    }
    req = request(
        [
            lane_spec("analytics", ["analytics_section"]),
            lane_spec("infra_cost", ["docs_search"]),
        ]
    )
    final = await run_shadow(req, gateway=gw, models_factory=factory(scripts, seen))

    assert final["status"] == "finished"
    tools = [c["tool"] for c in gw.calls]
    # Reads, checks and one report. Nothing else exists on the gateway for this agent.
    assert set(tools) <= {
        "analytics_section",
        "docs_search",
        "pm_check_candidates",
        "pm_gate_candidates",
        "submit_shadow_result",
    }
    assert tools.count("submit_shadow_result") == 1
    sub = gw.submitted[0]
    titles = [f["payload"]["title"] for f in sub["findings"]]
    # A question that unblocks a recommendation outranks a one-source card (ranker
    # parity).
    assert titles[0] == "Which model may the judge use?"
    assert "Fix onboarding drop" in titles
    assert "dup of roadmap" not in titles
    assert "Cut judge spend" not in titles  # critic failed it
    assert any(
        f["kind"] == "question" for f in sub["findings"]
    )  # the critic's question
    assert sub["log"]["funnel"] == {
        "laneCandidates": 3,
        "afterGate": 2,
        "reviewed": 2,
        "approved": 2,
        "ranked": 2,
    }
    assert sub["spentUsd"] > 0
    # Google models only, critic on a different model from the lanes, one usage row per
    # call.
    assert {s["model"] for s in seen if s["key"].startswith("LANE")} == {
        "gemini-3-flash-preview"
    }
    assert {s["model"] for s in seen if s["key"] == "CRITIC"} == {"gemini-2.5-flash"}
    assert len(usage) == len(seen)
    assert all(a[2] == "product_hub_pm_agent_shadow" for a, _ in usage)
    assert {k["metadata"]["aiTaskId"] for _, k in usage} == {
        "pm-agent-shadow-lane",
        "pm-agent-shadow-critic",
    }


@pytest.mark.asyncio
async def test_one_repair_round_then_valid_ones_are_kept():
    gw = FakeGateway()
    seen: List[Dict[str, Any]] = []
    scripts = {
        "LANE:analytics": [
            ("analytics_section", {}),
            (
                "submit_candidates",
                {"candidates": [rec("Good one", ["ev1"]), rec("Bad cite", ["nope"])]},
            ),
            ("submit_candidates", {"candidates": [rec("Bad cite fixed", ["ev1"])]}),
        ],
        "CRITIC": [
            (
                "submit_verdicts",
                {
                    "verdicts": [
                        {
                            "index": 0,
                            "pass": True,
                            "reasons": [],
                            "roadmapReadiness": READY,
                        },
                        {
                            "index": 1,
                            "pass": True,
                            "reasons": [],
                            "roadmapReadiness": READY,
                        },
                    ]
                },
            )
        ],
    }
    final = await run_shadow(
        request([lane_spec("analytics", ["analytics_section"])]),
        gateway=gw,
        models_factory=factory(scripts, seen),
    )
    lane_log = gw.submitted[0]["log"]["lanes"][0]
    assert lane_log["repaired"] is True and lane_log["outcome"] == "ok"
    assert lane_log["candidates"] == 2
    # The repair pass offers only the submit tool.
    assert seen[2]["tools"] == ["submit_candidates"]
    assert final["status"] == "finished"


@pytest.mark.asyncio
async def test_tool_outside_the_lane_is_refused_without_running():
    gw = FakeGateway()
    seen: List[Dict[str, Any]] = []
    scripts = {
        "LANE:analytics": [
            ("docs_search", {"q": "x"}),
            ("submit_candidates", {"candidates": []}),
        ],
    }
    await run_shadow(
        request([lane_spec("analytics", ["analytics_section"])]),
        gateway=gw,
        models_factory=factory(scripts, seen),
    )
    assert "docs_search" not in [c["tool"] for c in gw.calls]
    assert gw.submitted[0]["findings"] == []


@pytest.mark.asyncio
async def test_budget_cap_stops_before_any_call():
    gw = FakeGateway()
    seen: List[Dict[str, Any]] = []
    final = await run_shadow(
        request([lane_spec("analytics", ["analytics_section"])], cap=0.0001),
        gateway=gw,
        models_factory=factory({"LANE:analytics": []}, seen),
    )
    assert seen == []
    assert final["status"] == "budget_spent"
    assert gw.submitted[0]["spentUsd"] == 0


@pytest.mark.asyncio
async def test_critic_down_means_nothing_passes():
    gw = FakeGateway()
    seen: List[Dict[str, Any]] = []
    scripts = {
        "LANE:analytics": [
            ("analytics_section", {}),
            ("submit_candidates", {"candidates": [rec("A", ["ev1"])]}),
        ],
        "CRITIC": [RuntimeError("down"), RuntimeError("down again")],
    }
    await run_shadow(
        request([lane_spec("analytics", ["analytics_section"])]),
        gateway=gw,
        models_factory=factory(scripts, seen),
    )
    sub = gw.submitted[0]
    assert sub["findings"] == []
    assert sub["log"]["critic"]["outcome"] == "failed"


@pytest.mark.asyncio
async def test_failed_primary_retries_once_on_the_backup():
    gw = FakeGateway()
    seen: List[Dict[str, Any]] = []
    scripts = {
        "LANE:analytics": [
            RuntimeError("503"),
            ("submit_candidates", {"candidates": []}),
        ],
    }
    await run_shadow(
        request([lane_spec("analytics", ["analytics_section"])]),
        gateway=gw,
        models_factory=factory(scripts, seen),
    )
    assert [s["model"] for s in seen] == ["gemini-3-flash-preview", "gemini-2.5-flash"]


def test_ledger_holds_back_the_critic_share_and_caps_a_lane():
    ledger = RunLedger(1.0)
    ledger.set_lane_count(3)
    assert ledger.lane_budget_usd == 0.8
    assert ledger.reserve("lane", "a", 0.5) is None  # over the lane cap (0.8 * 0.5)
    r = ledger.reserve("lane", "a", 0.3)
    assert r is not None
    ledger.settle(r, 0.1)
    assert ledger.spent == 0.1
    assert ledger.reserve("critic", "critic", 0.95) is None
    assert ledger.reserve("critic", "critic", 0.2) is not None
    assert ledger.reserve("lane", "x", math.inf) is None


def test_ranker_diversity_and_question_cap_match_ally_be():
    now = datetime.now(timezone.utc)
    ev = {
        "e1": {"source": "analytics", "fetchedAt": now.isoformat()},
        "e2": {"source": "code", "fetchedAt": (now - timedelta(days=9)).isoformat()},
    }

    def c(title, category, kind="recommendation", ids=("e1",), size="S"):
        return {
            "kind": kind,
            "category": category,
            "payload": {
                "title": title,
                "risk": "low",
                "size": size,
                "impactMetric": {"name": "x"},
                "evidenceIds": list(ids),
            },
        }

    ranked = rank_candidates(
        [
            c("p1", "product"),
            c("p2", "product"),
            c("p3", "product"),
            c("i1", "infra", ids=("e2",)),
            c("q1", "product", kind="question"),
        ],
        ev,
        {"product": 1.0, "infra": 1.0},
        slots=3,
        max_questions=0,
        now=now,
    )
    titles = [r["payload"]["title"] for r in ranked]
    # 60% of 3 slots = 2 per category at most; no questions allowed.
    assert titles.count("p1") + titles.count("p2") + titles.count("p3") == 2
    assert "i1" in titles and "q1" not in titles


def test_gemini_schema_keeps_meaning_and_drops_what_gemini_refuses():
    schema = {
        "type": "object",
        "additionalProperties": False,
        "properties": {
            "plan": {
                "type": "object",
                "additionalProperties": False,
                "properties": {"steps": {"type": "array", "items": {"type": "string"}}},
                "required": ["steps"],
            },
            "params": {"type": "object", "description": "free"},
            "size": {"type": "string", "enum": ["S", "M"]},
        },
        "required": ["plan"],
    }
    out = gemini_schema(schema)
    assert (
        "additionalProperties" not in out
        and "additionalProperties" not in out["properties"]["plan"]
    )
    assert out["properties"]["size"]["enum"] == ["S", "M"]
    assert out["properties"]["params"]["type"] == "string"
    assert tool_dicts(
        [
            ToolDef(
                name="product_goals", input_schema={"type": "object", "properties": {}}
            )
        ]
    )[0]["function"]["parameters"] == {"type": "object", "properties": {}}


def test_restore_args_parses_back_the_objects_gemini_wrote_as_strings():
    # Local run 12-16: metricRef.params came back as a string and ally-be's validator
    # discarded every analytics candidate ("metricRef.params: must be an object").
    schema = {
        "type": "object",
        "properties": {
            "candidates": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "metricRef": {
                            "type": "object",
                            "properties": {"params": {"type": "object"}},
                        },
                        "title": {"type": "string"},
                    },
                },
            }
        },
    }
    args = {
        "candidates": [
            {"metricRef": {"params": '{"days": 7}'}, "title": "{not json"},
            {"metricRef": {"params": "not json"}},
        ]
    }
    out = restore_args(schema, args)
    assert out["candidates"][0]["metricRef"]["params"] == {"days": 7}
    assert out["candidates"][0]["title"] == "{not json"  # strings stay strings
    assert out["candidates"][1]["metricRef"]["params"] == "not json"  # left as came


def test_gemini_schema_turns_a_non_string_enum_into_words():
    out = gemini_schema(
        {
            "type": "object",
            "properties": {
                "days": {"type": "integer", "enum": [7, 30], "description": "Window."}
            },
        }
    )
    days = out["properties"]["days"]
    assert "enum" not in days and days["type"] == "integer"
    assert days["description"] == "Window. One of: 7, 30."
