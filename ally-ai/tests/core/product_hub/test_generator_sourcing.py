"""12-25: one repair try for a claim with no source, before the draft's checks."""

from __future__ import annotations

from types import SimpleNamespace
from typing import Any, Dict, List

import pytest

from app.core.llm import decision as dm
from app.core.product_hub.generator import sourcing
from app.core.product_hub.generator.runner import candidate_themes
from app.core.product_hub.generator.schemas import GeneratorRunRequest
from app.core.product_hub.generator.signals import SHOWN_CHARS, meets_bar, shown

NOTE = "Trainers retype scores every week"
GOAL = "Tools partners can depend on"


class Guard:
    remaining_usd = 1.0

    def __init__(self, value: Any = None, status: str = "ok") -> None:
        self.value, self.status, self.calls = value, status, []

    def charge(self, usd: float) -> None:
        pass

    async def structured(self, name, role, text, **kw):
        self.calls.append(text)
        return SimpleNamespace(status=self.status, value=self.value)


class Role:
    def model_copy(self, update):
        return self


def make_run(guard: Guard) -> SimpleNamespace:
    steps: List[Dict[str, Any]] = []
    return SimpleNamespace(
        guard=guard,
        roles={"drafter": Role()},
        steps=steps,
        stopped_for_budget=False,
        request=GeneratorRunRequest(
            run_id="r",
            run_token="t",
            budget_usd=1,
            strategy={"goals": [{"id": "g1", "statement": GOAL}]},
        ),
        step=lambda name, status, started, **kw: steps.append(
            {"name": name, "status": status, **kw}
        ),
    )


def make_draft(*claims) -> Dict[str, Any]:
    return {
        "title": "Export scores",
        "summary": "Trainers retype scores.",
        "prd": {"pain_or_gain": "They retype scores.", "outcome": "It saves an hour."},
        "miniPrd": {"userStories": ["A trainer can export scores."], "existing": []},
        "signals": [
            {"ref": "n1", "source": "notes", "text": NOTE},
            {"ref": "c1", "source": "codebase", "text": "Scores page exists"},
            {
                "ref": "n2",
                "source": "notes",
                "text": "Export works",
                "bears": "contradicts",
            },
        ],
        "claims": [
            {"section": s, "text": t, "signalRefs": list(r)} for s, t, r in claims
        ],
    }


@pytest.fixture
def judged(monkeypatch):
    """`says` holds (sentence, source) pairs that are supported; `still` the removed
    sentences the text still says."""
    box = SimpleNamespace(says=set(), still=set(), asked=[], fail=False)

    async def decide(state, questions, **kw):
        if box.fail:
            raise dm.DecisionError("down")
        box.asked += [q.instructions for q in questions.values()]
        sentence = state.removeprefix("Sentence: ")
        answers = {}
        for k, q in questions.items():
            yes = any(
                sentence == s and f'"{src}"' in q.instructions for s, src in box.says
            ) or any(f'"{s}"' in q.instructions for s in box.still)
            answers[k] = dm.Answer("noul", 0.9 if yes else 0.1)
        return dm.Decision("jev", answers, 0.0001, 10, 1)

    monkeypatch.setattr(dm, "decide", decide)
    monkeypatch.setattr(sourcing, "emit_llm_usage", lambda *a, **k: None)
    return box


OK = ("pain_or_gain", "They retype scores", ["n1"])
WITHOUT = {
    "title": "Export scores",
    "summary": "Trainers retype scores.",
    "answers": {"pain_or_gain": "They retype scores.", "outcome": "Not known yet."},
    "userStories": ["A trainer can export scores.", "A made-up extra story."],
}


@pytest.mark.asyncio
async def test_a_sentence_a_signal_says_is_cited_with_no_rewrite(judged):
    judged.says = {("Scores are retyped weekly", NOTE)}
    run = make_run(Guard())
    out = await sourcing.source_or_remove(
        run, "k", make_draft(OK, ("outcome", "Scores are retyped weekly", []))
    )
    assert [c["signalRefs"] for c in out["claims"]] == [["n1"], ["n1"]]
    assert run.guard.calls == []
    # What Ally already has, and evidence against, are never offered as the source.
    assert not any("Scores page" in q or "Export works" in q for q in judged.asked)


@pytest.mark.asyncio
async def test_a_goal_leaves_the_claims_and_the_text_stays(judged):
    judged.says = {("Partners must depend on it", GOAL)}
    run = make_run(Guard())
    draft = make_draft(OK, ("outcome", "Partners must depend on it", []))
    out = await sourcing.source_or_remove(run, "k", draft)
    assert [c["text"] for c in out["claims"]] == [OK[1]]
    assert out["prd"] == draft["prd"]
    assert run.steps[-1]["strategy"] == 1


@pytest.mark.asyncio
async def test_anything_else_is_removed_with_its_text(judged):
    run = make_run(Guard(WITHOUT))
    out = await sourcing.source_or_remove(
        run, "k", make_draft(OK, ("outcome", "It saves an hour", []))
    )
    assert [c["text"] for c in out["claims"]] == [OK[1]]
    assert out["prd"]["outcome"] == "Not known yet."
    # The rewrite only takes away: never more user stories than before.
    assert out["miniPrd"]["userStories"] == ["A trainer can export scores."]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "why,guard,still,fail,claim",
    [
        ("still in the text", Guard(WITHOUT), {"It saves an hour"}, False, "outcome"),
        ("no rewrite", Guard(None, "error"), set(), False, "outcome"),
        (
            "an answer emptied",
            Guard({**WITHOUT, "answers": {"outcome": "x"}}),
            set(),
            False,
            "outcome",
        ),
        ("not checked", Guard(WITHOUT), set(), True, "outcome"),
    ],
)
async def test_a_repair_that_cannot_be_shown_to_work_fails(
    judged, why, guard, still, fail, claim
):
    judged.still, judged.fail = still, fail
    run = make_run(guard)
    draft = make_draft(OK, (claim, "It saves an hour", []))
    assert await sourcing.source_or_remove(run, "k", draft) is None, why
    assert run.steps[-1]["status"] == "failed"


@pytest.mark.asyncio
async def test_an_error_after_the_rewrite_never_pays_for_it_again(judged, monkeypatch):
    real = sourcing._ask

    async def ask(run, state, questions):
        if run.guard.calls:
            raise TimeoutError("provider")
        return await real(run, state, questions)

    monkeypatch.setattr(sourcing, "_ask", ask)
    run, did = make_run(Guard(WITHOUT)), sourcing.Repair()
    draft = make_draft(OK, ("outcome", "It saves an hour", []))
    assert await sourcing.source_or_remove(run, "k", draft, did=did) is None
    assert did.retried and did.slip is None and len(run.guard.calls) == 1


@pytest.mark.asyncio
async def test_what_hurts_still_needs_a_source(judged):
    run = make_run(Guard(WITHOUT))
    draft = make_draft(
        ("outcome", "Scores move", ["n1"]), ("pain_or_gain", "It costs an hour", [])
    )
    assert await sourcing.source_or_remove(run, "k", draft) is None
    assert run.guard.calls == []


def test_a_card_from_a_saved_plan_keeps_its_mark_and_the_whole_note():
    signal = {
        "ref": "note:p",
        "source": "notes",
        "sourceRef": "note:p",
        "noteId": "p",
        "seenAt": "2026-12-25T00:00:00Z",
        "quote": "short",
    }
    body = "A plan. " * 200
    note = {
        "id": "p",
        "source": "person",
        "authorUserId": "1",
        "body": body,
        "createdAt": "2026-12-25T00:00:00Z",
        "plan": True,
    }

    def theme(notes, **extra):
        req = GeneratorRunRequest.model_validate(
            {
                "runId": "r",
                "runToken": "t",
                "budgetUsd": 1,
                "notes": notes,
                "candidates": [
                    {
                        "draftId": "d",
                        "themeKey": "k",
                        "title": "T",
                        "signals": [{**signal, **extra}],
                    }
                ],
            }
        )
        s = candidate_themes(SimpleNamespace(request=req))["k"]["signals"]["note:p"]
        return s, meets_bar([s], req.evidence_bar)

    s, missing = theme([note])
    assert missing is None and shown(s) == body.strip()
    # Outside the run's notes, ally-be's own mark does it.
    s, missing = theme([], plan=True)
    assert missing is None and shown(s) == "short"
    # An ordinary note is enough too (12-28), but is not read at a plan's length.
    s, missing = theme([{**note, "plan": False}])
    assert missing is None and len(shown(s)) == SHOWN_CHARS
