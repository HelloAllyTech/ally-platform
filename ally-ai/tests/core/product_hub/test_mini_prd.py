"""12-23: the mini PRD a product owner reads before accepting, and past rejections."""

import pytest

from app.core.product_hub.generator.mini_prd import (
    REJECTED_PRD_MAX,
    TEXT_MAX,
    read_mini_prd,
    rejections_for,
)
from app.core.product_hub.generator.schemas import FeedbackIn

from .test_generator import (  # noqa: F401
    EXISTS,
    InMemoryStore,
    run_week,
    submitted,
    usage,
    week,
)


def fb(n, day, prd=None):
    return FeedbackIn(
        decisionId=f"d{n}",
        feedback=f"No to {n}.",
        decidedAt=f"2026-12-{day:02d}T09:00:00Z",
        title=f"Idea {n}",
        prd=prd,
    )


def test_what_exists_is_kept_only_when_it_was_looked_up():
    signals = {"s1": {"source": "codebase"}, "s2": {"source": "notes"}}
    out = read_mini_prd(
        {
            "userStories": [" A learner can pause. ", "A learner can pause.", 4, ""],
            "existing": [
                {"text": "Pause exists.", "signalRefs": ["s1", "s2"]},
                {"text": "Remembered, not read.", "signalRefs": ["s2"]},
                {"text": "No ref.", "signalRefs": []},
                "not an object",
            ],
            "notIncluded": ["x" * (TEXT_MAX + 1), "Mobile."],
        },
        signals,
        lambda t: t,
    )
    assert out == {
        "userStories": ["A learner can pause."],
        "existing": ["Pause exists."],
        "notIncluded": ["Mobile."],
    }
    assert read_mini_prd(None, signals, str) == {
        "userStories": [],
        "existing": [],
        "notIncluded": [],
    }


def test_the_drafter_reads_the_closest_rejections_then_the_newest():
    past = [fb(n, day=n + 1, prd="p" * 5000) for n in range(8)]
    similarity = [0.9, 0.1, 0.8, 0.1, 0.1, 0.1, 0.1, 0.1]
    out = rejections_for(past, similarity)
    assert [r["title"] for r in out] == [
        "Idea 0",
        "Idea 2",
        "Idea 7",
        "Idea 6",
        "Idea 5",
    ]
    assert len(out[0]["prdTheyRead"]) == REJECTED_PRD_MAX
    assert "prdTheyRead" not in rejections_for([fb(1, 1)], [0.5])[0]


@pytest.mark.asyncio
async def test_a_draft_is_sent_with_its_mini_prd(usage, monkeypatch):  # noqa: F811
    from . import test_generator

    extra = {**test_generator.corpus(), "hub_gen_codebase": [EXISTS]}
    monkeypatch.setattr(test_generator, "corpus", lambda: extra)
    _, gw, _ = await run_week(InMemoryStore(), week())
    offline = next(d for d in submitted(gw).drafts if d.theme_key == "offline")
    assert offline.mini_prd.user_stories == [
        "A counsellor can keep notes with no network."
    ]
    assert offline.mini_prd.existing == ["Scribe keeps a draft on the phone."]
    assert offline.mini_prd.not_included == ["Supervisor reports."]


@pytest.mark.asyncio
async def test_the_drafter_is_told_how_many_questions_to_ask(
    usage,  # noqa: F811
    monkeypatch,
):
    """12-25: Settings' least and most; an older ally-be sends neither."""
    from . import generator_fakes

    seen = []
    model = next(
        c
        for c in vars(generator_fakes).values()
        if isinstance(c, type) and "_draft" in vars(c)
    )
    real = model._draft

    def draft(self, p):
        seen.append(p.get("questionLimits"))
        return real(self, p)

    monkeypatch.setattr(model, "_draft", draft)
    await run_week(InMemoryStore(), week())
    assert seen and not any(seen)
    seen.clear()
    limits = {"questionLimits": {"min": 1, "max": 3}}
    await run_week(InMemoryStore(), {**week(), **limits})
    assert seen and all(x == {"atLeast": 1, "atMost": 3} for x in seen)
