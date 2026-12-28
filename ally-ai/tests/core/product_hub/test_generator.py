"""The weekly generator (chunk 13g) on a planted week, through the fake gateway, with
rule-following fake models: the wiring, the contract and every rule code enforces.
Model quality is the live eval's job (`scripts/product_hub_generator_eval.py`)."""

from __future__ import annotations

import copy
import json
import sys
from pathlib import Path
from typing import Any, Dict, List

import pytest
from langgraph.store.memory import InMemoryStore

from app.core.debrief_graph.circuit import reset_model_circuits
from app.core.llm import decision as dm
from app.core.product_hub.generator import memory as mem
from app.core.product_hub.generator import runtime as runtime_module
from app.core.product_hub.generator.fake_gateway import FakeGeneratorGateway, tool_defs
from app.core.product_hub.generator.researcher import read_tools
from app.core.product_hub.generator.runner import run_generator
from app.core.product_hub.generator.runtime import build_run, role_spec
from app.core.product_hub.generator.schemas import GeneratorRunRequest, SubmitDrafts
from app.core.product_hub.generator.signals import exploration_slots
from tests.core.product_hub.generator_fakes import (
    RuleModel,
    fake_embedder,
    fake_same_change,
    models_factory,
)

WEEK = json.loads(
    (
        Path(__file__).parents[2] / "fixtures" / "product_hub_generator_week.json"
    ).read_text()
)


def week(**over: Any) -> Dict[str, Any]:
    body = copy.deepcopy(WEEK["request"])
    for n in body["notes"]:
        n.pop("topics", None)
    body["tools"] = tool_defs()
    body.update(over)
    return body


def corpus() -> Dict[str, List[Dict[str, Any]]]:
    return {
        k: [{"ref": i["ref"], "text": i["text"]} for i in v]
        for k, v in WEEK["tools"].items()
    }


@pytest.fixture(autouse=True)
def _circuits(monkeypatch):
    monkeypatch.setattr(
        "app.core.product_hub.generator.reviewer.same_change", fake_same_change
    )
    reset_model_circuits()
    yield
    reset_model_circuits()


@pytest.fixture
def usage(monkeypatch):
    rows: List[Dict[str, Any]] = []

    def capture(provider, model, task, tokens, **kw):
        rows.append({"provider": provider, "model": model, "task": task, **kw})

    monkeypatch.setattr(runtime_module, "emit_llm_usage", capture)
    monkeypatch.setattr("app.core.strategy_agent.guard.emit_llm_usage", capture)
    return rows


async def run_week(store, body: Dict[str, Any], model: RuleModel | None = None):
    req = GeneratorRunRequest.model_validate(body)
    gw = FakeGeneratorGateway(req, corpus())
    model = model or RuleModel()
    result = await run_generator(
        req,
        store=store,
        gateway=gw,
        models_factory=models_factory(model),
        embedder=fake_embedder,
    )
    return result, gw, model


def submitted(gw: FakeGeneratorGateway) -> SubmitDrafts:
    calls = [c for c in gw.calls if c["tool"] == "submit_drafts"]
    assert len(calls) == 1, f"exactly one submit_drafts, got {len(calls)}"
    return SubmitDrafts.model_validate(calls[0]["body"])


def theme_of(payload: SubmitDrafts, note_id: str) -> List[str]:
    return [
        d.theme_key
        for d in payload.drafts
        if any(s.note_id == note_id for s in d.signals)
    ]


@pytest.mark.asyncio
async def test_planted_week_themes_many_to_many_and_one_persons_notes(usage):
    store = InMemoryStore()
    result, gw, _ = await run_week(store, week())
    assert result["status"] == "finished", result
    p = submitted(gw)
    keys = {d.theme_key for d in p.drafts}
    # Themes found: several people, one pain -> one draft each. Calendar is one person
    # three times, which is enough by itself since 12-28.
    assert keys == {"offline", "supervise", "calendar"}, (keys, p.report)
    # Many-to-many: the note on both themes is cited by both drafts.
    assert set(theme_of(p, "n-both")) == {"offline", "supervise"}
    # Dark mode (one note) is not short of evidence either: it lost on strategy, and
    # the run says so.
    assert not {"darkmode", "calendar"} & {b["themeKey"] for b in p.report.below_bar}
    # The product owner reads that one person is behind it.
    doubts = {d.theme_key: [x.check for x in d.doubts] for d in p.drafts}
    assert "sources" in doubts["calendar"] and "sources" not in doubts["offline"]
    # The ally-be gate accepted everything it was sent.
    assert gw.failures == [] and len(gw.written) == 3


@pytest.mark.asyncio
async def test_each_topic_says_which_notes_it_held_and_what_came_of_it(usage):
    # 12-24: a note's page reads this. People's notes only, never the writer's words.
    _, gw, _ = await run_week(InMemoryStore(), week())
    p = submitted(gw)
    topics = {t.theme_key: t for t in p.note_topics}
    assert topics["offline"].outcome == "proposed"
    assert "n-both" in topics["offline"].note_ids
    assert "n-both" in topics["supervise"].note_ids
    dark = topics["darkmode"]
    # 12-28: a person's note is never told to wait for others.
    assert dark.outcome != "evidence" and len(dark.note_ids) == 1
    assert dark.need_notes + dark.need_signals == 0
    people = {n["id"] for n in week()["notes"] if n.get("person", True)}
    assert {i for t in p.note_topics for i in t.note_ids} <= people


@pytest.mark.asyncio
async def test_drafts_the_agent_left_unreviewed_are_reviewed_in_code(usage):
    # 12-18, prod: the agent named only some drafts to the reviewer; the rest were
    # dropped "not reviewed". Code now reviews whatever has no verdict.
    store = InMemoryStore()
    model = RuleModel(review_first_only=True)
    result, gw, _ = await run_week(store, week(), model)
    assert result["status"] == "finished", result
    p = submitted(gw)
    assert {d.theme_key for d in p.drafts} == {"offline", "supervise", "calendar"}
    assert not [d for d in p.report.dropped if d.reason.startswith("not reviewed")]
    assert all(d.reviewer for d in p.drafts)


@pytest.mark.asyncio
async def test_no_duplicate_drop_on_cosine_when_the_decision_check_is_out(
    usage, monkeypatch
):
    async def none(*a, **k):
        return None

    monkeypatch.setattr("app.core.product_hub.generator.reviewer.same_change", none)
    _, gw, _ = await run_week(InMemoryStore(), week())
    p = submitted(gw)
    dropped = {d.theme_key: d.reason for d in p.report.dropped}
    # The reviewer model still judges duplicates; code never drops on cosine.
    assert "duplicate of OPP-0007" not in dropped.get("pdf", "")


@pytest.mark.asyncio
async def test_no_duplicates_open_never_rejected_only_with_new_source(usage):
    store = InMemoryStore()
    _, gw, _ = await run_week(store, week())
    p = submitted(gw)
    dropped = {d.theme_key: d.reason for d in p.report.dropped}
    assert "duplicate of OPP-0007" in dropped["pdf"]
    assert "rejected OPP-0011" in dropped["leaderboard"]
    # With a PM Agent copy (a new source) the rejected theme may come back.
    body = week(runId="run-week-1b")
    body["notes"].append(
        {
            "id": "n-lb-pm",
            "source": "pm_agent",
            "authorUserId": None,
            "authorName": None,
            "body": "PM Agent: learners shown a leaderboard ranking practise 30% more.",
            "createdAt": "2026-12-12T01:00:00Z",
        }
    )
    _, gw2, _ = await run_week(InMemoryStore(), body)
    dropped = {d.theme_key: d.reason for d in submitted(gw2).report.dropped}
    # Not for the rejection: it lost its place to the exploration share at most.
    assert "rejected OPP-0011" not in dropped.get("leaderboard", "")


@pytest.mark.asyncio
async def test_every_claim_sourced_and_questions_usable(usage):
    _, gw, _ = await run_week(InMemoryStore(), week())
    p = submitted(gw)
    note_ids = {n["id"] for n in WEEK["request"]["notes"]}
    authors = {n["authorUserId"] for n in WEEK["request"]["notes"] if n["authorUserId"]}
    people = {x["userId"] for x in WEEK["request"]["people"]}
    for d in p.drafts:
        refs = {s.ref for s in d.signals}
        assert d.claims and all(
            c.signal_refs and set(c.signal_refs) <= refs for c in d.claims
        )
        for s in d.signals:
            assert (s.note_id in note_ids) or (s.source_ref in gw.returned)
        assert all(d.prd.get(k) for k in WEEK["request"]["prdSections"])
        for q in d.questions:
            assert 2 <= len(q.proposed_answers) <= 4 and q.recipients
            for r in q.recipients:
                if r.why == "author":
                    assert r.user_id in authors
                if r.why == "expertise":
                    assert r.user_id in people
        assert (
            d.reviewer.supported
            and d.reviewer.not_duplicate
            and d.reviewer.fits_strategy
        )
    # Research added tool signals (Bug Hunter, UX signals) the tools returned.
    offline = next(d for d in p.drafts if d.theme_key == "offline")
    assert "bug_finding:BH-2207" in {s.source_ref for s in offline.signals}
    # Findings carry the source G3's answer names; a person's note is "notes".
    by_ref = {s.source_ref: s for s in offline.signals}
    assert by_ref["bug_finding:BH-2207"].source == "bug_hunter"
    assert by_ref["bug_finding:BH-2207"].seen_at == "2026-12-14T09:00:00Z"
    assert by_ref["note:n-off-1"].source == "notes"


@pytest.mark.asyncio
async def test_stays_quiet_with_no_new_signals(usage):
    store = InMemoryStore()
    await run_week(store, week())
    calls_before = len(usage)
    result, gw, model = await run_week(store, week(runId="run-week-2"))
    assert result["status"] == "quiet"
    p = submitted(gw)
    assert p.drafts == [] and "nothing to propose" in p.report.inputs["note"]
    assert model.log == [] and len(usage) == calls_before  # not one model call


@pytest.mark.asyncio
async def test_research_alone_never_reopens_a_rejected_theme(usage, monkeypatch):
    """A source research happens to find this week is not new evidence: only a note
    that arrived after the decision, from a source the draft did not use, is."""
    store = InMemoryStore()
    _, gw, _ = await run_week(store, week())
    offline_id = next(w["id"] for w in gw.written if w["themeKey"] == "offline")
    feedback = [
        {
            "decisionId": "d-1",
            "origin": "agent",
            "ideaId": None,
            "generatedDraftId": offline_id,
            "feedback": "Not now.",
            "decidedAt": "2026-12-15T10:00:00Z",
        }
    ]
    # This week the PM Agent tool, unused before, has an offline finding.
    extra = corpus()
    extra["hub_gen_pm_findings"] = [
        {
            "ref": "pm_finding:finding-9",
            "text": "PM Agent: offline network drops end 18% of practice sessions.",
            "topics": ["offline"],
        }
    ]
    monkeypatch.setattr(sys.modules[__name__], "corpus", lambda: extra)
    _, gw2, _ = await run_week(store, week(runId="run-week-2", feedback=feedback))
    p = submitted(gw2)
    assert "offline" not in {d.theme_key for d in p.drafts}
    reason = {d.theme_key: d.reason for d in p.report.dropped}["offline"]
    assert "rejected this theme before" in reason


@pytest.mark.asyncio
async def test_rejection_survives_a_renamed_theme(usage):
    """The namer may name a theme differently next week: the notes still match."""
    store = InMemoryStore()
    _, gw, _ = await run_week(store, week())
    offline_id = next(w["id"] for w in gw.written if w["themeKey"] == "offline")
    # Memory knows the theme under another name, as if week 1's namer chose it.
    old = (await mem.themes(store))["offline"]
    await store.adelete(mem.THEMES_NAMESPACE, "offline")
    # Worded so that no text match can find it: only the shared notes link them.
    old.update(title="Field visits", problem="Quarterly field visit notes")
    await mem.put_theme(store, "lost-work-without-signal", old)
    feedback = [
        {
            "decisionId": "d-1",
            "origin": "agent",
            "ideaId": None,
            "generatedDraftId": offline_id,
            "feedback": "Not this year.",
            "decidedAt": "2026-12-15T10:00:00Z",
        }
    ]
    _, gw2, _ = await run_week(store, week(runId="run-week-2", feedback=feedback))
    p = submitted(gw2)
    offline_notes = {"n-off-1", "n-off-2", "n-off-3"}
    for d in p.drafts:
        assert not offline_notes & {s.note_id for s in d.signals}, d.theme_key
    reasons = " ".join(d.reason for d in p.report.dropped)
    assert "rejected this theme before" in reasons


@pytest.mark.asyncio
async def test_rejection_learned(usage):
    store = InMemoryStore()
    _, gw, _ = await run_week(store, week())
    offline_id = next(w["id"] for w in gw.written if w["themeKey"] == "offline")
    remembered = await mem.themes(store)
    assert remembered["offline"]["generatedDraftId"] == offline_id
    feedback = [
        {
            "decisionId": "d-1",
            "origin": "agent",
            "ideaId": None,
            "generatedDraftId": offline_id,
            "feedback": "We are not building offline storage this year.",
            "decidedAt": "2026-12-15T10:00:00Z",
        }
    ]
    body = week(runId="run-week-2", feedback=feedback)
    body["notes"].append(
        {
            "id": "n-off-4",
            "source": "notes",
            "authorUserId": "u-m",
            "authorName": "Counsellor M",
            "body": "Lost my practice again when the network dropped.",
            "createdAt": "2026-12-15T05:00:00Z",
        }
    )
    result, gw2, _ = await run_week(store, body)
    p = submitted(gw2)
    assert "offline" not in {d.theme_key for d in p.drafts}
    reason = {d.theme_key: d.reason for d in p.report.dropped}["offline"]
    assert "rejected this theme before" in reason
    learned = await mem.learned_decisions(store)
    assert learned["d-1"]["theme"] == "offline"
    assert (await mem.themes(store))["offline"]["status"] == "rejected"
    # Week 1's draft used person, Bug Hunter, issue report and web evidence; a PM
    # Agent copy is a source it did not use, so the theme may come back.
    body3 = week(runId="run-week-3")
    body3["notes"].append(
        {
            "id": "n-off-pm",
            "source": "pm_agent",
            "authorUserId": None,
            "authorName": None,
            "body": "PM Agent: 18% of practice sessions end on a network drop.",
            "createdAt": "2026-12-16T05:00:00Z",
        }
    )
    _, gw3, _ = await run_week(store, body3)
    p3 = submitted(gw3)
    assert "offline" in {d.theme_key for d in p3.drafts}
    # A theme already proposed (supervise, with the owner) is not drafted again.
    assert (
        "already proposed"
        in {d.theme_key: d.reason for d in p3.report.dropped}["supervise"]
    )


@pytest.mark.asyncio
async def test_budget_holds_with_a_tiny_cap(usage):
    result, gw, _ = await run_week(InMemoryStore(), week(budgetUsd=0.004))
    p = submitted(gw)
    assert result["status"] == "budget_spent", result
    assert p.spend_usd <= 0.004 and result["estimated_cost_usd"] <= 0.004
    assert p.drafts == [] and p.report.inputs.get("stoppedForBudget")


@pytest.mark.asyncio
async def test_cost_recorded_and_usage_rows_per_call(usage):
    result, gw, _ = await run_week(InMemoryStore(), week())
    p = submitted(gw)
    assert 0 < p.spend_usd <= 7.5 and p.spend_usd == result["estimated_cost_usd"]
    assert usage and all(r["task"] == "product_hub_generator" for r in usage)
    task_ids = {r["metadata"]["aiTaskId"] for r in usage}
    assert {
        "product-hub-generator-agent",
        "product-hub-generator-namer",
        "product-hub-generator-researcher",
        "product-hub-generator-drafter",
        "product-hub-generator-reviewer",
        "product-hub-generator-embed",
    } <= task_ids
    assert all(r["provider"] == "gemini" for r in usage)


@pytest.mark.asyncio
async def test_submits_once_even_when_the_agent_fails(usage):
    result, gw, _ = await run_week(InMemoryStore(), week(), RuleModel(fail_main=True))
    assert result["status"] == "failed" and result["submitted"]
    assert submitted(gw).drafts == []


@pytest.mark.asyncio
async def test_missing_gateway_url_fails_without_calls():
    req = GeneratorRunRequest.model_validate(week(gatewayUrl=None))
    result = await run_generator(req, store=InMemoryStore())
    assert result["status"] == "failed" and "gatewayUrl" in result["error"]


def test_submit_drafts_never_offered_to_a_model():
    body = week()
    body["tools"].append({"name": "submit_drafts", "description": "write"})
    req = GeneratorRunRequest.model_validate(body)
    run = build_run(req, FakeGeneratorGateway(req))
    assert "submit_drafts" not in {t.name for t in read_tools(run)}


def test_runs_the_models_ally_be_picks():
    """12-17: Settings › Models picks the model; any provider, no longer Gemini only."""
    req = GeneratorRunRequest.model_validate(
        week(roles={"drafter": {"model": "gpt-4.1", "backupModel": "gemini-2.5-flash"}})
    )
    spec = role_spec(req, "drafter")
    assert spec.model == "gpt-4.1" and spec.backup_model == "gemini-2.5-flash"


def test_no_backup_when_ally_be_sends_none():
    req = GeneratorRunRequest.model_validate(
        week(roles={"namer": {"model": "gemini-2.5-flash", "backupModel": None}})
    )
    assert role_spec(req, "namer").backup_model is None


def test_defaults_when_ally_be_sends_no_roles():
    spec = role_spec(GeneratorRunRequest.model_validate(week()), "agent")
    assert spec.model == "gemini-3-flash-preview"
    assert spec.backup_model == "gemini-2.5-flash"


def test_contract_round_trip_and_exploration_share():
    req = GeneratorRunRequest.model_validate(week())
    assert req.evidence_bar.min_person_notes == 1 and req.prd_sections[0] == "problem"
    assert exploration_slots(5, 0.2) == 1 and exploration_slots(0, 0.2) == 0


@pytest.mark.asyncio
async def test_endpoint_answers_202_and_runs_in_the_background(monkeypatch):
    from fastapi import HTTPException

    from app.api.v1.endpoints import product_hub as ep

    started = []
    monkeypatch.setattr(
        ep, "start_generator_run", lambda req, store: started.append(req)
    )
    monkeypatch.setattr(ep, "get_pm_agent_store", lambda: None)
    req = GeneratorRunRequest.model_validate(week())
    assert await ep.generation_run(req) == {"accepted": True}
    assert started == [req]
    no_url = GeneratorRunRequest.model_validate({**week(), "gatewayUrl": None})
    with pytest.raises(HTTPException) as e:
        await ep.generation_run(no_url)
    assert e.value.status_code == 422


def test_answer_shapes_and_renewal_tool():
    from app.core.product_hub.generator.runner import _draft_ids
    from app.core.product_hub.generator.signals import NEVER_MODEL_TOOLS, RENEW_TOOL
    from app.core.strategy_agent.gateway import HttpStrategyGateway

    g3 = {"ok": True, "accepted": [{"themeKey": "a", "draftId": "d1"}], "dropped": []}
    assert _draft_ids(g3) == {"a": "d1"}
    assert RENEW_TOOL == "hub_gen_renew_token" and RENEW_TOOL in NEVER_MODEL_TOOLS
    gw = HttpStrategyGateway("http://x", "t", renew_tool=RENEW_TOOL)
    assert gw._renew_tool == RENEW_TOOL


@pytest.mark.asyncio
async def test_lost_submit_answer_counts_as_submitted_without_guessing(usage):
    """The submit lands but its answer is lost; the retry finds the run closed.
    ally-be's gateway checks the run is open before replaying a call id (G3)."""
    from app.core.strategy_agent.gateway import GatewayError

    class LostAnswer(FakeGeneratorGateway):
        attempts = 0

        async def call(self, tool, body, call_id=None):
            if tool != "submit_drafts":
                return await super().call(tool, body, call_id)
            self.attempts += 1
            if self.attempts == 1:
                await super().call(tool, body, call_id)  # it landed
                raise GatewayError(tool, None, "ReadTimeout")
            self.calls.append({"tool": tool, "body": body, "call_id": call_id})
            return {"refused": "run_not_running"}

    store = InMemoryStore()
    req = GeneratorRunRequest.model_validate(week())
    gw = LostAnswer(req, corpus())
    result = await run_generator(
        req,
        store=store,
        gateway=gw,
        models_factory=models_factory(RuleModel()),
        embedder=fake_embedder,
    )
    assert result["status"] == "finished" and result["submitted"]
    ids = {c["call_id"] for c in gw.calls if c["tool"] == "submit_drafts"}
    assert ids == {"submit_drafts:" + req.run_id}  # one logical call, retried
    # Nothing written from a guess: no drafted themes, no notes marked seen.
    remembered = await mem.themes(store)
    assert not any(t.get("status") == "drafted" for t in remembered.values())
    assert await mem.seen_notes(store) == []


def test_start_body_takes_ally_be_shapes():
    """ally-be sends user ids as numbers and an Opportunity without a code as null.
    The first prod run (12-16) was refused with 422 on exactly these."""
    from app.core.product_hub.generator.schemas import GeneratorRunRequest

    req = GeneratorRunRequest.model_validate(
        {
            "runId": "r1",
            "runToken": "t",
            "gatewayUrl": "http://gw",
            "budgetUsd": 7.5,
            "notes": [
                {
                    "id": "n1",
                    "source": "person",
                    "authorUserId": 124,
                    "authorName": "A",
                    "body": "b",
                    "createdAt": "2026-12-16T00:00:00Z",
                }
            ],
            "opportunities": [
                {
                    "id": "o1",
                    "code": None,
                    "title": "t",
                    "problem": "p",
                    "stage": "accepted",
                    "leaderUserId": 124,
                    "workerUserIds": [1, 124],
                    "rejectedFeedback": None,
                }
            ],
            "people": [{"userId": 124, "name": "n", "expertise": []}],
            "tools": [
                {
                    "name": "hub_gen_ux_signals",
                    "description": "Search UX signals (usage patterns, drop-offs).",
                    "input_schema": {
                        "type": "object",
                        "properties": {"query": {"type": "string"}},
                        "required": [],
                    },
                }
            ],
        }
    )
    assert req.people[0].user_id == "124"
    # 12-16: prod runs got no tools, so the researcher skipped every theme.
    assert [t.name for t in req.tools] == ["hub_gen_ux_signals"]
    assert req.tools[0].input_schema["properties"]["query"]["type"] == "string"
    assert req.notes[0].author_user_id == "124"
    assert req.opportunities[0].code is None
    assert req.opportunities[0].worker_user_ids == ["1", "124"]


@pytest.mark.asyncio
async def test_research_lifts_a_theme_below_the_bar(usage, monkeypatch):
    """One person's note plus a UX signal research finds meets 2 signals / 1 note:
    the tools' evidence counts toward the bar (prod 12-16: it never could)."""
    extra = corpus()
    extra["hub_gen_ux_signals"] = extra["hub_gen_ux_signals"] + [
        {
            "ref": "ux_signal:night-brightness",
            "text": "Dark mode: 41% of evening sessions turn screen brightness down.",
        }
    ]
    monkeypatch.setattr(sys.modules[__name__], "corpus", lambda: extra)
    _, gw, _ = await run_week(InMemoryStore(), week())
    p = submitted(gw)
    dark = {t["themeKey"]: t for t in p.report.themes}["darkmode"]
    assert dark["research"] >= 1 and dark["meetsBar"] is True
    assert "darkmode" not in {b["themeKey"] for b in p.report.below_bar}
    drafted = {d.theme_key: d for d in p.drafts}
    dropped = {d.theme_key: d.reason for d in p.report.dropped}
    assert "darkmode" in drafted or "evidence bar" not in dropped.get("darkmode", "")
    if "darkmode" in drafted:
        refs = {s.source_ref for s in drafted["darkmode"].signals}
        assert "ux_signal:night-brightness" in refs


@pytest.mark.asyncio
async def test_researcher_runs_the_shared_answer_graph(usage, monkeypatch):
    """13g G5: the Deep Agent's researcher is the Hub's answer graph (the one Home
    questions run), once per theme, with the run's read tools and `submit_findings`.
    Its tool calls reach the gateway, and what it keeps reaches the bar."""
    from app.core.product_hub import hub_agent
    from app.core.product_hub.generator import researcher

    shared = hub_agent.answer_graph()
    seen: List[Dict[str, Any]] = []

    class Spy:
        async def ainvoke(self, state, config=None, *, context):
            seen.append({"state": state, "job": context})
            return await shared.ainvoke(state, config, context=context)

    assert researcher.answer_graph is hub_agent.answer_graph
    monkeypatch.setattr(researcher, "answer_graph", lambda: Spy())
    extra = corpus()
    extra["hub_gen_ux_signals"] = extra["hub_gen_ux_signals"] + [
        {
            "ref": "ux_signal:night-brightness",
            "text": "Dark mode: 41% of evening sessions turn screen brightness down.",
        }
    ]
    monkeypatch.setattr(sys.modules[__name__], "corpus", lambda: extra)
    result, gw, _ = await run_week(InMemoryStore(), week())
    assert result["status"] == "finished", result
    assert seen, "the researcher never ran the shared answer graph"
    for call in seen:
        job = call["job"]
        assert job.submit.name == "submit_findings"
        assert job.role_name == "researcher"
        assert "submit_drafts" not in {t.name for t in job.tools}
        assert any("this problem" in q for q in call["state"]["questions"])
    # The shared graph read through this run's gateway...
    assert any(c["tool"] == "hub_gen_ux_signals" for c in gw.calls)
    # ...and its findings lifted the theme it researched.
    dark = {t["themeKey"]: t for t in submitted(gw).report.themes}["darkmode"]
    assert dark["research"] >= 1 and dark["meetsBar"] is True
    steps = [s for s in result["steps"] if s["name"].startswith("research:")]
    assert steps and all(s["status"] == "ok" for s in steps)
    assert any(s["cost_usd"] > 0 for s in steps)


@pytest.mark.asyncio
async def test_a_theme_whose_research_fails_never_fails_the_run(usage, monkeypatch):
    """The answer graph's node timeout (Home's) or an error fails that theme only."""
    from app.core.product_hub.generator import researcher

    class Broken:
        async def ainvoke(self, state, config=None, *, context):
            raise TimeoutError

    monkeypatch.setattr(researcher, "answer_graph", lambda: Broken())
    result, gw, _ = await run_week(InMemoryStore(), week())
    assert result["status"] == "finished", result
    steps = [s for s in result["steps"] if s["name"].startswith("research:")]
    assert steps and all(s["status"] == "failed" for s in steps)
    submitted(gw)


@pytest.mark.asyncio
async def test_research_never_lifts_with_contradicting_evidence(usage, monkeypatch):
    from tests.core.product_hub import generator_fakes as fakes

    extra = corpus()
    extra["hub_gen_ux_signals"] = extra["hub_gen_ux_signals"] + [
        {
            "ref": "ux_signal:night-brightness",
            "text": "Dark mode: almost nobody turns brightness down at night.",
        }
    ]
    monkeypatch.setattr(sys.modules[__name__], "corpus", lambda: extra)
    original = fakes.RuleModel._research

    def contradicting(self, messages):
        out = original(self, messages)
        for c in out.tool_calls:
            for f in (c.get("args") or {}).get("findings") or []:
                f["bears"] = "contradicts"
        return out

    monkeypatch.setattr(fakes.RuleModel, "_research", contradicting)
    _, gw, _ = await run_week(InMemoryStore(), week())
    p = submitted(gw)
    dark = {t["themeKey"]: t for t in p.report.themes}["darkmode"]
    # A person wrote it, so it goes on; what speaks against it counts for nothing.
    assert dark["meetsBar"] is True and dark["signals"] == 1


@pytest.mark.asyncio
async def test_roadmap_ideas_count_as_peoples_notes_and_link_back(usage):
    body = week()
    body["sources"] = list(body["sources"]) + ["roadmap_ideas"]
    body["notes"] = body["notes"] + [
        {
            "id": "idea-dark-1",
            "source": "roadmap_ideas",
            "authorUserId": 41,
            "authorName": "Owner A",
            "body": "Dark mode for night shifts",
            "createdAt": "2026-12-08T00:00:00Z",
        },
        {
            "id": "idea-dark-2",
            "source": "roadmap_ideas",
            "authorUserId": 42,
            "authorName": "Owner B",
            "body": "A dark mode option in settings",
            "createdAt": "2026-12-08T00:00:00Z",
        },
    ]
    _, gw, _ = await run_week(InMemoryStore(), body)
    p = submitted(gw)
    dark = {t["themeKey"]: t for t in p.report.themes}["darkmode"]
    assert dark["personNotes"] == 3 and dark["meetsBar"] is True
    for d in p.drafts:
        for s in d.signals:
            if s.note_id and s.note_id.startswith("idea-"):
                assert s.source == "roadmap_ideas"
                assert s.source_ref == f"idea:{s.note_id}"


@pytest.mark.asyncio
async def test_run_now_takes_a_fresh_look_with_nothing_new(usage):
    store = InMemoryStore()
    await run_week(store, week())
    result, gw, model = await run_week(store, week(runId="run-week-2", freshLook=True))
    assert result["status"] != "quiet"
    assert model.log, "a fresh look calls the models again"


#: Piece 7 (12-18): signals from sources other than notes, about one problem nobody
#: wrote a note about. Every source can start a theme.
PACKED = [
    {
        "source": "quality_judges",
        "sourceRef": "judge:language:hi:2026-W51",
        "area": "Roleplays",
        "observed": "Language judge: hindi learners got replies in English "
        "(wrong language)",
        "rate": 0.12,
        "count": 412,
        "seenAt": "2026-12-14T00:00:00Z",
    },
    {
        "source": "strategy_questions",
        "sourceRef": "strategy_question:q-77",
        "observed": "Open Strategy question: do Hindi learners stay when "
        "replies are in the wrong language?",
        "seenAt": "2026-12-10T00:00:00Z",
    },
    {
        "source": "hub_questions",
        "sourceRef": "hub_question:c-1",
        "observed": "Staff asked the Hub: why do roleplay replies in English reach "
        "hindi learners?",
        "authorUserId": "u-staff-1",
        "seenAt": "2026-12-15T00:00:00Z",
    },
]


def packed_week(**over: Any) -> Dict[str, Any]:
    body = week(**over)
    body["signals"] = copy.deepcopy(PACKED)
    body["sources"] = list(body.get("sources") or []) + [
        "quality_judges",
        "strategy_questions",
        "hub_questions",
    ]
    body["evidenceBar"] = {"minSignals": 2, "minPersonNotes": 0}
    return body


@pytest.mark.asyncio
async def test_every_source_can_start_a_theme(usage):
    # One person's note may take the one exploration place, so there is room for both.
    body = packed_week(maxDrafts=10, explorationShare=0.5)
    result, gw, _ = await run_week(InMemoryStore(), body)
    assert result["status"] == "finished", result
    p = submitted(gw)
    drafts = [d for d in p.drafts if d.theme_key == "language"]
    assert len(drafts) == 1, ({d.theme_key for d in p.drafts}, p.report)
    d = drafts[0]
    # No note behind it: only the packed signals, each under its own source.
    assert all(s.note_id is None for s in d.signals)
    assert {s.source for s in d.signals} >= {"quality_judges", "strategy_questions"}
    assert {s.source_ref for s in d.signals} <= {x["sourceRef"] for x in PACKED}
    # ally-be's gate (faked) took it: packed refs are inputs of the run.
    assert gw.failures == []
    assert p.report.inputs["signalsBySource"] == {
        "quality_judges": 1,
        "strategy_questions": 1,
        "hub_questions": 1,
    }


@pytest.mark.asyncio
async def test_a_note_still_required_when_the_owner_keeps_that_bar(usage):
    body = packed_week(evidenceBar={"minSignals": 2, "minPersonNotes": 1})
    body["evidenceBar"] = {"minSignals": 2, "minPersonNotes": 1}
    _, gw, _ = await run_week(InMemoryStore(), body)
    p = submitted(gw)
    assert "language" not in {d.theme_key for d in p.drafts}
    assert "language" in {b["themeKey"] for b in p.report.below_bar}


@pytest.mark.asyncio
async def test_switched_off_sources_send_nothing(usage):
    body = packed_week()
    body["sources"] = [s for s in body["sources"] if s != "quality_judges"]
    body["signals"] = [x for x in body["signals"] if x["source"] != "hub_questions"]
    _, gw, _ = await run_week(InMemoryStore(), body)
    p = submitted(gw)
    # Only the Strategy question is left: one signal, under the bar.
    assert "language" not in {d.theme_key for d in p.drafts}


def test_one_staff_member_asking_twice_counts_once():
    from app.core.product_hub.generator.signals import bar_counts

    sig = {"source": "hub_questions", "packed": True, "authorUserId": "u-1"}
    counts = bar_counts(
        [
            {**sig, "ref": "sig:hub_question:a", "sourceRef": "hub_question:a"},
            {**sig, "ref": "sig:hub_question:b", "sourceRef": "hub_question:b"},
        ]
    )
    assert counts["signals"] == 1


def test_analytics_figures_count_once_and_never_reopen_a_rejected_theme():
    from app.core.product_hub.generator.candidates import allowed_again
    from app.core.product_hub.generator.signals import bar_counts

    figures = {
        f"analytics:{n}": {"source": "analytics", "ref": f"analytics:{n}"}
        for n in ("usage", "ai-spend")
    }
    assert bar_counts(list(figures.values()))["signals"] == 1
    note = {"source": "notes", "ref": "note:1", "noteId": "1", "authorUserId": "u"}
    assert bar_counts([note, *figures.values()])["signals"] == 2

    rejected = {"status": "rejected", "sources": ["notes"]}
    assert allowed_again(rejected, {"note:1": note, **figures})
    bug = {"source": "bug_hunter", "ref": "bug_finding:1"}
    assert allowed_again(rejected, {**figures, "bug_finding:1": bug}) is None


def test_reviewer_sends_back_a_claim_citing_a_signal_the_draft_does_not_list():
    """12-18: ally-be's gate drops such a draft, so the reviewer catches it first."""
    from types import SimpleNamespace

    from app.core.product_hub.generator.reviewer import code_checks

    req = GeneratorRunRequest.model_validate(packed_week())
    run = SimpleNamespace(request=req, returned_refs=set())
    refs = [f"sig:{s.source_ref}" for s in req.signals if s.source != "hub_questions"][
        :2
    ]
    draft = {
        "summary": "Learners get English replies.",
        "prd": {"problem": "p"},
        "signals": [
            {"ref": r, "source": "x", "packed": True, "seenAt": "2026-12-15"}
            for r in refs
        ],
        "claims": [{"text": "c", "signalRefs": [refs[0], "sig:not-listed"]}],
    }
    assert "sig:not-listed" in code_checks(run, draft, {}, None).text
    draft["claims"][0]["signalRefs"] = refs
    left = code_checks(run, draft, {}, None)
    assert left is None or "does not list" not in left.text


CASE = [
    {"key": "user_group", "label": "Says who it is for", "check": "c1"},
    {"key": "pain", "label": "Says what hurts", "check": "c2"},
    {"key": "scope", "label": "Says where it stops", "check": "c3"},
]


@pytest.mark.asyncio
async def test_drafts_answer_the_opportunity_case_criteria_when_sent(usage):
    """Piece 12: with the Opportunity case's criteria, a draft answers each one (keyed
    by criterion), claims sit under the criterion they support, and a question names
    the criterion it would settle (an unknown key is dropped)."""
    _, gw, _ = await run_week(InMemoryStore(), week(caseCriteria=CASE))
    out = submitted(gw)
    assert out.drafts
    for d in out.drafts:
        assert set(d.prd) == {"user_group", "pain", "scope"}
        assert {c.section for c in d.claims} == {"pain"}
        keys = [q.criterion_key for q in d.questions]
        assert keys[0] == "user_group"
        assert all(k in (None, "user_group", "pain", "scope") for k in keys)


def _checks(d) -> Dict[str, bool]:
    return {c.key: c.met for c in d.reviewer.checklist}


@pytest.mark.asyncio
@pytest.mark.parametrize("review_first_only", [False, True])
async def test_an_answer_that_fails_its_check_is_rewritten_once(
    usage, review_first_only
):
    """The draft that goes out carries the better answer and its new claims, whether
    the agent or code asked for the review."""
    model = RuleModel(first_unmet=["scope"], review_first_only=review_first_only)
    _, gw, _ = await run_week(InMemoryStore(), week(caseCriteria=CASE), model)
    out = submitted(gw)
    assert len(out.drafts) == 3, out.report
    for d in out.drafts:
        assert d.prd["scope"].endswith("now with the detail.")
        assert d.prd["pain"] == "pain: from the notes."  # the others are untouched
        assert _checks(d) == {"user_group": True, "pain": True, "scope": True}
        new = [c for c in d.claims if c.section == "scope"]
        # A ref the draft doesn't have never gets through.
        assert len(new) == 1 and "nope" not in new[0].signal_refs
    assert model.log.count("submit_rewrite") == 4  # one more was drafted


@pytest.mark.asyncio
async def test_an_answer_that_still_fails_goes_out_marked_not_dropped(usage):
    model = RuleModel(never_met=["scope"])
    _, gw, _ = await run_week(InMemoryStore(), week(caseCriteria=CASE), model)
    out = submitted(gw)
    assert len(out.drafts) == 3, out.report
    for d in out.drafts:
        # The rewrite helped nothing, so the reviewed first answer stays.
        assert d.prd["scope"] == "scope: from the notes."
        scope = next(c for c in d.reviewer.checklist if c.key == "scope")
        assert not scope.met and scope.why == "scope is vague."
    assert model.log.count("submit_rewrite") == 4  # once a draft, never again


@pytest.mark.asyncio
async def test_optional_checks_are_reported_but_not_rewritten(usage):
    case = [{**c, "required": c["key"] != "scope"} for c in CASE]
    model = RuleModel(never_met=["scope"])
    _, gw, _ = await run_week(InMemoryStore(), week(caseCriteria=case), model)
    assert all(not _checks(d)["scope"] for d in submitted(gw).drafts)
    assert "submit_rewrite" not in model.log


def test_no_source_yet_is_never_a_claim_and_evidence_against_is_never_cited():
    from app.core.product_hub.generator.drafter import read_claims

    signals = {"a": {"bears": "confirms"}, "b": {"bears": "contradicts"}, "c": {}}
    raw = [
        {"section": "pain", "text": "They lose work.", "signalRefs": ["a", "b", "z"]},
        {"section": "scope", "text": "No source yet", "signalRefs": []},
        {"section": "scope", "text": " no source yet. "},
        {"section": "aim", "text": "Nobody said so.", "signalRefs": []},
        "junk",
    ]
    assert read_claims(raw, signals) == [
        {"section": "pain", "text": "They lose work.", "signalRefs": ["a"]},
        # A real claim with no ref stays, so the reviewer still drops the draft.
        {"section": "aim", "text": "Nobody said so.", "signalRefs": []},
    ]
    assert read_claims(None, signals) == []


def test_a_check_the_reviewer_left_out_is_never_assumed_met():
    from app.core.product_hub.generator.reviewer import checklist_of, review_schema

    yes = {"answer": "yes", "evidence": "x"}
    assert checklist_of({"checklist": {"a": yes, "b": "?"}}, ["a", "b", "c"]) == [
        {"key": "a", "met": True, "why": ""},
        {"key": "b", "met": False, "why": "It was not checked."},
        {"key": "c", "met": False, "why": "It was not checked."},
    ]
    # Without criteria the review is exactly as before.
    assert "checklist" not in review_schema([])["properties"]


@pytest.mark.asyncio
async def test_drafts_keep_the_prd_sections_without_criteria(usage):
    _, gw, _ = await run_week(InMemoryStore(), week())
    out = submitted(gw)
    assert out.drafts
    for d in out.drafts:
        assert "problem" in d.prd
        assert all(q.criterion_key is None for q in d.questions)


@pytest.mark.asyncio
async def test_drafts_pick_one_of_the_types_sent(usage):
    """Piece 12: an accepted draft gets the pieces its type needs."""
    types = [{"key": "feature", "name": "A"}, {"key": "improvement", "name": "B"}]
    _, gw, _ = await run_week(InMemoryStore(), week(caseCriteria=CASE, types=types))
    out = submitted(gw)
    assert out.drafts and all(d.type_key == "improvement" for d in out.drafts)
    _, gw, _ = await run_week(InMemoryStore(), week())
    assert all(d.type_key is None for d in submitted(gw).drafts)


def test_answers_name_a_goal_by_its_words_never_an_id():
    from app.core.product_hub.generator.drafter import readable_ids

    gid = "fd73de3b-e715-4bad-a0ad-8d0883ecdd78"
    goals = {gid: "Restore reliable analytics"}
    assert (
        readable_ids(f"Directly serves this goal (Goal {gid}).", goals)
        == "Directly serves this goal (\u201cRestore reliable analytics\u201d)."
    )
    # An id it doesn't know is removed, not shown.
    other = "0b0e3c1a-0000-4000-8000-000000000001"
    assert readable_ids(f"Tied to {other}, see above.", goals) == "Tied to, see above."


EXISTS = {
    "ref": "codebase:product/capability/ally-mobile/Offline drafts",
    "text": "Scribe keeps a draft on the phone when the network drops.",
}


def with_codebase(monkeypatch, items=(EXISTS,)):
    extra = {**corpus(), "hub_gen_codebase": list(items)}
    monkeypatch.setattr(sys.modules[__name__], "corpus", lambda: extra)


@pytest.mark.asyncio
async def test_a_draft_cites_what_ally_already_has_and_it_never_lifts_a_theme(
    usage, monkeypatch
):
    with_codebase(monkeypatch)
    _, before, _ = await run_week(InMemoryStore(), week(tools=[]))
    result, gw, _ = await run_week(InMemoryStore(), week())
    p = submitted(gw)
    offline = next(d for d in p.drafts if d.theme_key == "offline")
    facts = [s for s in offline.signals if s.source == "codebase"]
    # Only the tool's own ref and words: the invented quote and ref are gone.
    assert [(s.source_ref, s.quote) for s in facts] == [(EXISTS["ref"], EXISTS["text"])]
    assert any(EXISTS["ref"] in c.signal_refs for c in offline.claims)
    assert gw.failures == []
    # The theme researcher never sees the tool; each lookup is one step of the run.
    asked = [c["body"] for c in gw.calls if c["tool"] == "hub_gen_codebase"]
    assert asked and all(b.get("where") for b in asked)
    assert any(
        s["name"] == "lookup:offline" and s["kept"] == 1 for s in result["steps"]
    )
    # What exists adds nothing to a theme's count.
    count = {t["themeKey"]: t["signals"] for t in p.report.themes}
    assert count["darkmode"] == 1
    assert {d.theme_key for d in p.drafts} == {
        d.theme_key for d in submitted(before).drafts
    }


@pytest.mark.asyncio
async def test_a_lookup_that_fails_or_costs_too_much_never_stops_the_draft(
    usage, monkeypatch
):
    from app.core.product_hub.generator import lookup

    class Down:
        async def ainvoke(self, *a, **k):
            raise RuntimeError("down")

    monkeypatch.setattr(lookup, "answer_graph", lambda: Down())
    result, gw, _ = await run_week(InMemoryStore(), week())
    drafted = {"offline", "supervise", "calendar"}
    assert {d.theme_key for d in submitted(gw).drafts} == drafted
    step = next(s for s in result["steps"] if s["name"] == "lookup:offline")
    assert step["status"] == "failed" and step["error"] == "RuntimeError"
    monkeypatch.setattr(lookup, "MIN_USD", 1e9)
    result, gw, _ = await run_week(InMemoryStore(), week())
    drafted = {"offline", "supervise", "calendar"}
    assert {d.theme_key for d in submitted(gw).drafts} == drafted
    assert not [s for s in result["steps"] if s["name"].startswith("lookup:")]


def test_code_and_docs_count_for_nothing_and_never_reopen_a_rejected_theme():
    from app.core.product_hub.generator.candidates import allowed_again
    from app.core.product_hub.generator.signals import bar_counts

    fact = {"source": "codebase", "ref": "codebase:change/1"}
    note = {"source": "notes", "ref": "note:1", "noteId": "1", "authorUserId": "u"}
    assert bar_counts([fact, {**fact, "ref": "codebase:change/2"}])["signals"] == 0
    assert bar_counts([note, fact]) == bar_counts([note])
    rejected = {"status": "rejected", "sources": ["notes"]}
    assert allowed_again(rejected, {"note:1": note, "codebase:change/1": fact})


@pytest.mark.asyncio
async def test_a_bug_one_person_noticed_is_asked_about_and_read_once(
    usage, monkeypatch
):
    """12-25: a note standing alone is held as a bug and reported to ally-be with its
    note; later runs remember it until Settings' words change."""
    asked: List[str] = []

    async def decide(state, questions, **kw):
        if not state.startswith("Notes:"):
            raise dm.DecisionError("not under test")
        asked.append(state)
        bug = 0.97 if "stapler" in state else 0.02
        answer = dm.Answer(
            "choice",
            max(bug, 1 - bug),
            choice="bug" if bug > 0.5 else "idea",
            probabilities={"bug": bug, "idea": 1 - bug},
        )
        return dm.Decision("typesafe/jev-test", {"kind": answer}, 0.00001, 300, 20)

    monkeypatch.setattr(dm, "decide", decide)
    words = {
        "bug": {"is": "Broken now.", "isNot": ""},
        "idea": {"is": "Worth changing.", "isNot": ""},
    }
    alone = {
        "id": "n-alone",
        "source": "person",
        "authorUserId": "7",
        "authorName": "Asha",
        "body": "The purple stapler button does nothing",
        "createdAt": "2026-12-14T09:00:00Z",
    }
    notes = week()["notes"] + [alone]
    store = InMemoryStore()

    async def go(run_id: str, **over: Any) -> List[Any]:
        body = week(
            runId=run_id,
            notes=notes,
            **{"definitionWords": words, "freshLook": True, **over},
        )
        _, gw, _ = await run_week(store, body)
        return submitted(gw).note_topics

    topics = await go("r1")
    [mine] = [t for t in topics if "n-alone" in t.note_ids]
    assert (mine.outcome, mine.note_ids) == ("bug", ["n-alone"])
    reads = lambda: sum("stapler" in a for a in asked)  # noqa: E731
    assert reads() == 1

    topics = await go("r2")
    assert [t.outcome for t in topics if "n-alone" in t.note_ids] == ["bug"]
    assert reads() == 1

    await go("r3", definitionWords={**words, "note": {"is": "Seen.", "isNot": ""}})
    assert reads() == 2
