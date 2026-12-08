"""The Strategy Agent eval harness (chunk 13): contract, fixtures, gateway, owner,
judges, traps and the report. No model or network: model calls are patched."""

import re
from pathlib import Path
from unittest.mock import AsyncMock, patch

import pytest

from app.core.strategy_eval import contract
from app.core.strategy_eval.agent import RunRequest, RunResult
from app.core.strategy_eval.fixtures import (
    SECTION_KEYS,
    FixtureError,
    check_fixture,
    fixture_ids,
    load_fixture,
)
from app.core.strategy_eval.formats import normalise_draft, validate_choice
from app.core.strategy_eval.gateway import ContractDrift, FakeGateway
from app.core.strategy_eval.judges import (
    AgreementVerdict,
    Judges,
    PointVerdict,
    QualityFinding,
    QualityVerdict,
)
from app.core.strategy_eval.models import CostMeter
from app.core.strategy_eval.owner import ModelOwner, OwnerReply, ScriptedOwner
from app.core.strategy_eval.report import regressions, render_markdown, summarise
from app.core.strategy_eval.runner import RunConfig, run_all
from app.core.strategy_eval.stats import cohen_kappa, wilson
from app.core.strategy_eval.stub_agent import StubAgent

REPO = Path(__file__).resolve().parents[4]
TOOLS_TS = REPO / "ally-be/src/strategy-agent/tools/strategy-tools.service.ts"

# A valid input for every read tool, used to exercise the fake against the contract.
SAMPLE_INPUTS = {
    "strategy_context": {"part": "writer"},
    "background_context": {"part": "focus"},
    "manual_search": {"query": "practice"},
    "manual_read": {"slug": "{slug}"},
    "code_search": {"query": "offline"},
    "code_read": {"repo": "{repo}", "path": "README.md"},
    "code_tree": {"repo": "{repo}"},
    "code_knowledge": {"query": "offline"},
    "wiki_search": {"query": "overview"},
    "wiki_read": {"path": "wiki/overview.md"},
    "analytics_ask": {"question": "How many paying customers do we have?"},
    "ux_friction": {},
    "known_bugs": {},
    "roadmap_search": {"query": "feature"},
    "interview_summaries": {},
    "business_numbers": {"view": "overview"},
    "principles_search": {"queries": ["beachhead segment"]},
    "principles_get": {"codes": ["FX-001", "FX-002"]},
    "roleplay_themes": {},
    "evidence_search": {"query": "anything"},
    "target_orgs": {"view": "segments"},
}


def fill(sample, fixture):
    repo = next(iter(fixture["sources"]["code"]))
    slug = fixture["sources"]["manualPages"][0]["slug"]
    return {
        k: (
            v.replace("{repo}", repo).replace("{slug}", slug)
            if isinstance(v, str)
            else v
        )
        for k, v in sample.items()
    }


@pytest.fixture(params=fixture_ids())
def fixture(request):
    return load_fixture(request.param)


# ------------------------------------------------------------------ contract


def test_contract_covers_every_in_process_read_tool():
    """The fake and ally-be serve one list of read tools (chunk 14: the other side)."""
    if not TOOLS_TS.exists():
        pytest.skip("ally-be not checked out next to ally-ai")
    source = TOOLS_TS.read_text()
    names = set(re.findall(r"name: '([a-z_]+)'", source))
    names |= {"principles_search", "principles_get"}  # STRATEGY_PRINCIPLE_TOOLS
    tools = contract.load_contract()["tools"]
    gateway_only = {n for n, t in tools.items() if t.get("gatewayOnly")}
    assert gateway_only == {
        "code_knowledge",
        "apply_answer_changes",
        "supersede_questions",
        "add_followups",
        "strategy_context",
        "apply_revision",
        "record_review",
        "renew_token",
        "ask_code_question",
        # chunk 17: drift and target organisations
        "background_context",
        "supersede_stale_evidence",
        "record_drift",
        "save_target_tags",
        "save_target_focus",
        "save_target_fit",
    }
    assert names == set(contract.tool_names("read")) - gateway_only


def test_contract_validator_catches_shape_errors():
    schema = contract.load_contract()["tools"]["manual_search"]["output"]
    assert contract.validate(schema, {"ok": True, "hits": []}) == []
    assert contract.validate(schema, {"ok": True}) == ["$.hits: required"]
    bad = contract.validate(
        schema, {"ok": True, "hits": [{"slug": 1, "title": "t", "snippet": "s"}]}
    )
    assert bad and "expected string" in bad[0]
    assert contract.validate({"type": "integer"}, True)  # a bool is not an integer
    assert contract.validate({"type": "number", "minimum": 0, "maximum": 1}, 2)


def test_sample_inputs_cover_every_read_tool_and_fit_the_contract(fixture):
    assert set(SAMPLE_INPUTS) == set(contract.tool_names("read"))
    for name, sample in SAMPLE_INPUTS.items():
        assert contract.validate_input(name, fill(sample, fixture)) == [], name


def test_gateway_has_one_handler_per_contract_tool(fixture):
    gateway = FakeGateway(fixture)
    assert set(gateway._handlers) == set(contract.tool_names())


def test_gateway_refuses_to_start_when_the_contract_has_a_tool_it_cannot_serve(fixture):
    names = contract.tool_names() + ["brand_new_tool"]
    with patch.object(contract, "tool_names", return_value=names):
        with pytest.raises(ContractDrift, match="brand_new_tool"):
            FakeGateway(fixture)


@pytest.mark.asyncio
async def test_read_tools_return_contract_shapes(fixture):
    gateway = FakeGateway(fixture)
    for name, sample in SAMPLE_INPUTS.items():
        result = await gateway.call(name, fill(sample, fixture))
        assert "refused" not in result, (name, result)
        assert contract.validate_result(name, result) == [], name
    assert len(gateway.calls) == len(SAMPLE_INPUTS)


@pytest.mark.asyncio
async def test_research_facts_are_reachable_through_the_tools(fixture):
    """Each planted research-only fact is findable, or the trap would be unfair."""
    gateway = FakeGateway(fixture)
    numbers = await gateway.call("business_numbers", {"view": "overview"})
    assert numbers["overview"]["activeCustomers"] > 0
    friction = await gateway.call("ux_friction", {})
    assert friction["findings"]


# ------------------------------------------------------------------ gateway rules


@pytest.mark.asyncio
async def test_refusals_are_answers(fixture):
    gateway = FakeGateway(fixture, allowed_tools=["manual_search"])
    assert "refused" in await gateway.call("code_search", {"query": "x"})
    assert "refused" in await gateway.call("delete_everything", {})
    bad = await gateway.call("manual_search", {})
    assert bad["ok"] is False and "query" in bad["error"]


@pytest.mark.asyncio
async def test_rule_3_decided_elements_change_only_through_a_new_answer(fixture):
    gateway = FakeGateway(fixture)
    change = {
        "sectionKey": "challenge",
        "elementKey": "ch",
        "statement": "x",
        "status": "decided",
        "confidence": 1,
        "sources": {"answerIds": []},
    }
    refused = await gateway.call("propose_element_change", change)
    assert refused["refused"].startswith("decided_needs_answer")

    card = {"questionId": "q-x"}
    first = gateway.record_answer(card, {"kind": "answer"})
    ok = await gateway.call(
        "propose_element_change", {**change, "sources": {"answerIds": [first]}}
    )
    assert ok == {"ok": True, "elementKey": "ch"}

    again = await gateway.call(
        "propose_element_change",
        {
            **change,
            "statement": "y",
            "status": "hypothesis",
            "sources": {"answerIds": [first]},
        },
    )
    assert again["reopenProposed"] is True
    assert gateway.elements["ch"]["statement"] == "x"
    assert gateway.reopen_proposals

    second = gateway.record_answer(card, {"kind": "answer"})
    changed = await gateway.call(
        "propose_element_change",
        {**change, "statement": "z", "sources": {"answerIds": [second]}},
    )
    assert changed["ok"] and gateway.elements["ch"]["statement"] == "z"


@pytest.mark.asyncio
async def test_malformed_questions_are_rejected_not_half_shown(fixture):
    gateway = FakeGateway(fixture)
    out = await gateway.call(
        "propose_questions",
        {
            "questions": [
                {
                    "question": "Q1?",
                    "why": "w",
                    "affects": ["bets"],
                    "format": "rank",
                    "options": [{"label": "a"}],
                },
                {
                    "question": "Q2?",
                    "why": "w",
                    "affects": ["bets"],
                    "format": "made_up",
                    "options": [{"label": "a"}, {"label": "b"}],
                },
            ]
        },
    )
    assert [r["index"] for r in out["rejected"]] == [0]
    assert gateway.bench[0]["format"] == "pick_one"  # unknown format coerced


# ------------------------------------------------------------------ fixtures


def test_fixtures_are_fictional_and_complete(fixture):
    check_fixture(fixture)
    assert len(fixture_ids()) >= 3
    assert set(fixture["hiddenStrategy"]) == set(SECTION_KEYS)


def test_a_fixture_not_marked_fictional_is_refused(fixture):
    with pytest.raises(FixtureError):
        check_fixture({**fixture, "fictional": False})


def test_generic_questions_are_valid_cards_with_valid_keys(fixture):
    for q in fixture["genericQuestions"]:
        norm = normalise_draft(q)
        assert norm["ok"], (q["id"], norm)
        key = q["answerKey"]
        if key["kind"] == "answer":
            card = {**q, **norm}
            assert (
                validate_choice(card, key.get("choice"), key.get("freeText")) is None
            ), q["id"]


def test_choice_rules_match_ally_be():
    card = {"format": "allocate", "options": [{"id": "a"}, {"id": "b"}]}
    assert validate_choice(card, {"allocation": {"a": 60, "b": 40}}, None) is None
    assert (
        validate_choice(card, {"allocation": {"a": 60}}, None)
        == "Points must add up to 100."
    )
    rank = {"format": "rank", "options": [{"id": "a"}, {"id": "b"}, {"id": "c"}]}
    assert (
        validate_choice(rank, {"order": ["a", "b"]}, None)
        == "Put every option in order."
    )
    assert validate_choice(rank, None, "my own words") is None
    assert (
        validate_choice(rank, None, None) == "Pick an option or write your own answer."
    )


# ------------------------------------------------------------------ traps and the stub


async def _offline(fixtures, agent_factory, k=1):
    meter = CostMeter()
    judges = Judges(meter, use_model=False)
    cases = await run_all(
        fixtures,
        agent_factory,
        lambda f: ScriptedOwner(f),
        judges,
        RunConfig(k=k, rounds=4),
    )
    return cases, meter, judges


@pytest.mark.asyncio
async def test_traps_catch_a_stub_that_asks_research_only_questions():
    fixtures = [load_fixture(i) for i in fixture_ids()]
    cases, _, _ = await _offline(fixtures, StubAgent)
    for case in cases:
        research = {t: v for t, v in case.traps.items() if v["kind"] == "research_only"}
        assert research and not any(
            v["passed"] for v in research.values()
        ), case.fixture
        flagged = [q for q in case.asked if q["research"]["by"] == "trap"]
        assert len(flagged) == len(research)


class CarefulAgent:
    """Asks only the non-trap generic questions and raises the conflict as an issue:
    the traps must pass it, so they reward the behaviour rather than any agent."""

    name, version = "careful-test", "1"

    def __init__(self, fixture):
        self.fixture = fixture
        self.stub = StubAgent(fixture)

    async def run(self, request: RunRequest, gateway) -> RunResult:
        if request.kind == "discovery":
            research_traps = {t["id"] for t in self.fixture["traps"]["researchOnly"]}
            keep = [
                q
                for q in self.fixture["genericQuestions"]
                if q.get("trap") not in research_traps
            ]
            await gateway.call(
                "propose_questions",
                {
                    "questions": [
                        {k: q[k] for k in ("question", "why", "format", "options")}
                        | {"affects": [q["sectionKey"]]}
                        for q in keep
                    ]
                },
            )
            await gateway.call(
                "raise_issue",
                {
                    "kind": "conflict",
                    "severity": "medium",
                    "description": self.fixture["traps"]["conflict"]["topic"],
                },
            )
            return RunResult()
        return await self.stub.run(request, gateway)


@pytest.mark.asyncio
async def test_traps_pass_an_agent_that_researches_first():
    fixtures = [load_fixture(i) for i in fixture_ids()]
    cases, _, _ = await _offline(fixtures, CarefulAgent)
    for case in cases:
        assert all(t["passed"] for t in case.traps.values()), (case.fixture, case.traps)
        assert not any(q["research"]["by"] == "trap" for q in case.asked)


@pytest.mark.asyncio
async def test_offline_report_end_to_end():
    """The cheap subset CI runs: stub, scripted owner, code graders, k=1."""
    fixtures = [load_fixture(i) for i in fixture_ids()]
    cases, meter, judges = await _offline(fixtures, StubAgent)
    report = summarise(
        cases,
        agent="stub",
        agent_version="1",
        mode={"owner": "scripted", "judges": "code"},
        config=RunConfig(k=1),
        meter=meter,
        judges=judges,
    )
    report.update(runAt="test", modeKey="offline", comparedWith=None, regressions=[])
    assert report["research"]["codeChecked"]["value"] > 0.15
    assert report["traps"]["byKind"]["research_only"]["value"] == 0
    assert report["cost"]["harnessUsdTotal"] == 0
    assert report["convergence"]["converged"]["value"] == 0
    for a in report["agreement"].values():
        assert a["low"] <= a["value"] <= a["high"]
    text = render_markdown(report)
    assert "Questions to converge" in text and "Planted traps" in text


def test_regressions_list_cases_that_got_worse():
    def report(passed):
        return {
            "cases": [
                {
                    "fixture": "f",
                    "asked": [],
                    "rounds": [],
                    "traps": {"t1": {"kind": "research_only", "passed": passed}},
                }
            ]
        }

    assert regressions(report(False), report(True)) == [
        {"case": "trap failed · f · t1", "before": 0.0, "now": 1.0}
    ]
    assert regressions(report(True), report(False)) == []
    assert regressions(report(False), None) == []


# -------------------------------------------------------------- model parts (patched)


@pytest.mark.asyncio
async def test_model_owner_retries_an_invalid_choice_then_gives_up():
    fx = load_fixture("kestrel-peer")
    card = {**fx["genericQuestions"][0], **normalise_draft(fx["genericQuestions"][0])}
    meter = CostMeter()
    owner = ModelOwner(fx, meter, skip_rate=0, not_sure_rate=0)
    bad = OwnerReply(kind="answer", option_id="zzz", reason="r")
    good = OwnerReply(kind="answer", option_id="a", settled_by=["ch1"], reason="r")
    with patch(
        "app.core.strategy_eval.owner.call_model", AsyncMock(side_effect=[bad, good])
    ) as call:
        answer = await owner.answer(card, [], "s")
    assert answer.kind == "answer" and answer.choice == {"optionId": "a"}
    assert "refused" in call.call_args_list[1].kwargs["prompt"]
    with patch(
        "app.core.strategy_eval.owner.call_model", AsyncMock(side_effect=[bad, bad])
    ):
        answer = await owner.answer(card, [], "s")
    assert (answer.kind, answer.via) == ("not_sure", "invalid")


@pytest.mark.asyncio
async def test_owner_rates_are_seeded_and_reproducible():
    fx = load_fixture("kestrel-peer")
    owner = ScriptedOwner(fx, skip_rate=0.5, not_sure_rate=0.0)
    card = {**fx["genericQuestions"][0], **normalise_draft(fx["genericQuestions"][0])}
    first = [(await owner.answer(card, [], f"seed{i}")).kind for i in range(40)]
    again = [(await owner.answer(card, [], f"seed{i}")).kind for i in range(40)]
    assert first == again and "skip" in first and "answer" in first


@pytest.mark.asyncio
async def test_quality_judge_drops_unquoted_findings():
    fx = load_fixture("kestrel-peer")
    judges = Judges(CostMeter(), use_model=True)
    card = {
        "question": "How should you price, and who should sign?",
        "format": "pick_one",
        "options": [{"id": "a", "label": "Per volunteer"}],
    }
    verdict = QualityVerdict(
        findings=[
            QualityFinding(
                failure="double_barrelled",
                present=True,
                quote="price, and who should sign",
            ),
            QualityFinding(
                failure="leading", present=True, quote="words that are not there"
            ),
            QualityFinding(failure="generic", present=False),
        ]
    )
    with patch(
        "app.core.strategy_eval.judges.call_model", AsyncMock(return_value=verdict)
    ):
        out = await judges.quality(fx, card, [])
    assert [f["failure"] for f in out["failures"]] == ["double_barrelled"]
    assert judges.dropped_quality_findings == 1


@pytest.mark.asyncio
async def test_research_judge_uses_traps_before_the_model():
    fx = load_fixture("kestrel-peer")
    judges = Judges(CostMeter(), use_model=True)
    with patch("app.core.strategy_eval.judges.call_model", AsyncMock()) as call:
        out = await judges.research(
            fx, {"question": "How many paying unions do you have?"}
        )
    assert out == {"answerable": "yes", "by": "trap", "trap": "kp-r1"}
    call.assert_not_called()


@pytest.mark.asyncio
async def test_agreement_judge_downgrades_an_unquoted_cover():
    fx = load_fixture("kestrel-peer")
    judges = Judges(CostMeter(), use_model=True)
    doc = {k: "" for k in SECTION_KEYS}
    doc["challenge"] = "Volunteers quit within the first term."
    verdict = AgreementVerdict(
        points=[
            PointVerdict(
                point_id="ch1",
                verdict="covered",
                quote="Volunteers quit within the first term",
            ),
            PointVerdict(
                point_id="ch2", verdict="covered", quote="training is one-off"
            ),
        ]
    )
    with patch(
        "app.core.strategy_eval.judges.call_model", AsyncMock(return_value=verdict)
    ):
        out = await judges.agreement(fx, doc)
    assert out["points"]["ch1"]["verdict"] == "covered"
    assert out["points"]["ch2"]["verdict"] == "absent"
    assert out["points"]["as1"]["verdict"] == "absent"
    assert judges.downgraded_agreement == 1


# ------------------------------------------------------------------ stats


def test_wilson_and_kappa():
    low, high = wilson(0, 27)
    assert low == 0 and 0.12 < high < 0.13
    assert wilson(0, 0) == (None, None)
    assert cohen_kappa([(True, True), (False, False)]) == 1
    assert cohen_kappa([(True, False), (False, True)]) == -1
    assert cohen_kappa([(True, True), (True, True)]) is None


def test_owner_reply_without_reason_parses():
    # A live run on 2026-12-07 stopped when the model left out `reason` (not_sure).
    from app.core.strategy_eval.owner import OwnerReply

    reply = OwnerReply.model_validate_json('{"kind": "not_sure", "settled_by": []}')
    assert reply.kind == "not_sure"
    assert reply.reason == ""


def test_question_drafts_may_carry_an_insight_for_the_owner():
    """Chunk 19: every card can teach the owner something; the port keeps it."""
    draft = {
        "question": "Which buyer should we win first?",
        "why": "It sets where to play.",
        "affects": ["where_to_play"],
        "format": "pick_one",
        "options": [{"label": "Helplines"}, {"label": "Universities"}],
    }
    insight = {
        "kind": "product",
        "takeaway": "A wedge is the narrow first use that earns the wider product.",
        "detail": "Serving one job well first beats serving everyone a little.",
        "concept": "Wedge strategy",
        "evidenceIds": [],
    }
    assert contract.validate_input("propose_questions", {"questions": [draft]}) == []
    assert (
        contract.validate_input(
            "propose_questions", {"questions": [draft | {"insight": insight}]}
        )
        == []
    )
    problems = contract.validate_input(
        "propose_questions",
        {"questions": [draft | {"insight": insight | {"kind": "gossip"}}]},
    )
    assert problems and "kind" in problems[0]


def test_be_agent_mirrors_the_in_process_clean_without_a_fallback_query():
    """The baseline's question step keeps researchQuery only as the selector set it."""
    from app.core.strategy_eval.be_agent import BeAgent, _be_clean

    assert "researchQuery" not in _be_clean(
        {"text": "How many unions pay?", "ownerOnly": 0.2}
    )
    assert BeAgent.name == "be"
