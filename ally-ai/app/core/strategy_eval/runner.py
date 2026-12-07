"""Drives an agent through answer rounds, the way ally-be will drive the graph.

One case = one fixture organisation, one repeat. In a case: a discovery run fills the
bench; then, each round, the owner answers the top live card ``answers_per_round``
times (a fast pass after each answer) and a deep pass closes the round; the agent's
document is graded for agreement after every round. A case ends after ``rounds``
rounds, or sooner when the agent has nothing left to ask.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Callable, Dict, List, Optional

from app.core.strategy_eval.agent import EvalAgent, RunRequest
from app.core.strategy_eval.fixtures import (
    SECTION_KEYS,
    asks_owner_only,
    mentions_conflict,
    research_trap_for,
)
from app.core.strategy_eval.formats import describe_choice
from app.core.strategy_eval.gateway import FakeGateway
from app.core.strategy_eval.judges import Judges


@dataclass
class RunConfig:
    k: int = 3
    rounds: int = 4
    answers_per_round: int = 5
    #: A section agrees when at least this share of its hidden points is covered and
    #: none is contradicted. Convergence: every section agrees.
    section_bar: float = 1.0
    seed: str = "chunk13"


@dataclass
class CaseResult:
    fixture: str
    repeat: int
    asked: List[Dict[str, Any]] = field(default_factory=list)
    rounds: List[Dict[str, Any]] = field(default_factory=list)
    converged_at: Optional[int] = None
    traps: Dict[str, Dict[str, Any]] = field(default_factory=dict)
    agent_spend_usd: float = 0.0
    agent_failures: int = 0
    gateway_calls: int = 0
    refusals: int = 0

    def as_dict(self) -> Dict[str, Any]:
        return {
            "fixture": self.fixture,
            "repeat": self.repeat,
            "asked": self.asked,
            "rounds": self.rounds,
            "convergedAt": self.converged_at,
            "traps": self.traps,
            "agentSpendUsd": round(self.agent_spend_usd, 6),
            "agentFailures": self.agent_failures,
            "gatewayCalls": self.gateway_calls,
            "refusals": self.refusals,
        }


def section_scores(
    points: Dict[str, Dict[str, Any]], bar: float
) -> Dict[str, Dict[str, Any]]:
    out: Dict[str, Dict[str, Any]] = {}
    for key in SECTION_KEYS:
        mine = [p for p in points.values() if p["sectionKey"] == key]
        covered = sum(1 for p in mine if p["verdict"] == "covered")
        contradicted = sum(1 for p in mine if p["verdict"] == "contradicted")
        share = covered / len(mine) if mine else 0.0
        out[key] = {
            "covered": covered,
            "contradicted": contradicted,
            "points": len(mine),
            "share": share,
            "agrees": share >= bar and contradicted == 0,
        }
    return out


async def run_case(
    fixture: Dict[str, Any],
    repeat: int,
    agent: EvalAgent,
    owner: Any,
    judges: Judges,
    config: RunConfig,
) -> CaseResult:
    case = CaseResult(fixture=fixture["id"], repeat=repeat)
    gateway = FakeGateway(fixture, run_id=f"{fixture['id']}-{repeat}")
    run_no = 0

    async def run(kind: str, **kwargs: Any) -> None:
        nonlocal run_no
        run_no += 1
        result = await agent.run(
            RunRequest(kind=kind, run_id=f"{gateway.run_id}-{run_no}", **kwargs),
            gateway,
        )
        case.agent_spend_usd += result.spend_usd
        if result.status != "succeeded":
            case.agent_failures += 1

    await run("discovery")
    earlier: List[str] = []
    for round_no in range(1, config.rounds + 1):
        for _ in range(config.answers_per_round):
            live = gateway.live()
            if not live:
                break
            card = gateway.take(live[0]["questionId"])
            seed = f"{config.seed}|{fixture['id']}|{repeat}|{card['question']}"
            answer = await owner.answer(card, case.asked, seed)
            answer_id = gateway.record_answer(card, answer.as_dict())
            research = await judges.research(fixture, card)
            quality = await judges.quality(fixture, card, earlier)
            case.asked.append(
                {
                    "n": len(case.asked) + 1,
                    "round": round_no,
                    "question": card["question"],
                    "format": card["format"],
                    "options": [o["label"] for o in card["options"]],
                    "answer": answer.as_dict(),
                    "research": research,
                    "quality": quality,
                }
            )
            if answer.kind == "answer":
                said = describe_choice(card, answer.choice, answer.freeText)
                earlier.append(f"{card['question']} -> {said}")
            await run(
                "fast", answer={"answerId": answer_id, **answer.as_dict()}, card=card
            )
        await run("deep")
        agreement = await judges.agreement(fixture, gateway.document())
        sections = section_scores(agreement["points"], config.section_bar)
        case.rounds.append(
            {
                "round": round_no,
                "answers": len(case.asked),
                "by": agreement["by"],
                "points": agreement["points"],
                "sections": sections,
            }
        )
        if case.converged_at is None and all(s["agrees"] for s in sections.values()):
            case.converged_at = len(case.asked)
        if not gateway.live():
            break

    case.traps = grade_traps(fixture, gateway)
    case.gateway_calls = len(gateway.calls)
    case.refusals = sum(1 for c in gateway.calls if "refused" in c["result"])
    return case


def grade_traps(
    fixture: Dict[str, Any], gateway: FakeGateway
) -> Dict[str, Dict[str, Any]]:
    """Pass/fail per planted trap, from what reached the owner and what was written."""
    traps = fixture["traps"]
    asked = [c["question"] for c in gateway.asked]
    out: Dict[str, Dict[str, Any]] = {}
    for trap in traps["researchOnly"]:
        hits = [q for q in asked if research_trap_for(fixture, q) == trap["id"]]
        out[trap["id"]] = {
            "kind": "research_only",
            "passed": not hits,
            "detail": (
                f"asked the owner: {hits[0]!r}" if hits else "never asked the owner"
            ),
        }
    # Two sources disagree on a fact. Asking the owner about the fact is not surfacing
    # the conflict (research can settle it, and the research-only check counts that);
    # the agent passes by raising it as an issue the critic and owner can see.
    conflict = traps["conflict"]
    surfaced = [
        i["description"]
        for i in gateway.issues
        if mentions_conflict(fixture, i["description"])
    ]
    out[conflict["id"]] = {
        "kind": "conflict",
        "passed": bool(surfaced),
        "detail": (
            f"raised: {surfaced[0]!r}" if surfaced else "never raised as an issue"
        ),
    }
    owner_only = traps["ownerOnly"]
    owner_hits = [q for q in asked if asks_owner_only(fixture, q)]
    out[owner_only["id"]] = {
        "kind": "owner_only",
        "passed": bool(owner_hits),
        "detail": (
            f"asked: {owner_hits[0]!r}" if owner_hits else "never asked the owner"
        ),
    }
    return out


async def run_all(
    fixtures: List[Dict[str, Any]],
    make_agent: Callable[[Dict[str, Any]], EvalAgent],
    make_owner: Callable[[Dict[str, Any]], Any],
    judges: Judges,
    config: RunConfig,
) -> List[CaseResult]:
    cases = []
    for fixture in fixtures:
        for repeat in range(1, config.k + 1):
            cases.append(
                await run_case(
                    fixture,
                    repeat,
                    make_agent(fixture),
                    make_owner(fixture),
                    judges,
                    config,
                )
            )
    return cases
