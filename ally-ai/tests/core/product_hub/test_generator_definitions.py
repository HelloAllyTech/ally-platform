"""12-23: Settings' definitions reach every role, and what doesn't fit them isn't
proposed but stays watched. One the product owner asked for is drafted, with a remark.
"""

from __future__ import annotations

import pytest
from langgraph.store.memory import InMemoryStore

from app.core.product_hub.generator.runtime import ROLE_DEFAULTS, role_spec
from app.core.product_hub.generator.schemas import GeneratorRunRequest
from tests.core.product_hub.generator_fakes import TITLES, TOO_SMALL, RuleModel
from tests.core.product_hub.test_generator import (  # noqa: F401
    _circuits,
    run_week,
    submitted,
    usage,
    week,
)
from tests.core.product_hub.test_generator_candidates import (  # noqa: F401
    candidates_week,
    decide,
)

DEFS = "Ally's definitions: an opportunity is a real problem."
OFFLINE = TITLES["offline"][0]


def test_every_role_reads_the_definitions_first_and_only_when_sent():
    with_defs = GeneratorRunRequest.model_validate(week(definitions=DEFS))
    without = GeneratorRunRequest.model_validate(week())
    for name, base in ROLE_DEFAULTS.items():
        assert role_spec(with_defs, name).system == f"{DEFS}\n\n---\n\n{base['system']}"
        assert role_spec(without, name).system == base["system"]


@pytest.mark.asyncio
async def test_a_draft_that_does_not_fit_is_not_proposed_but_watched(usage):  # noqa
    _, gw, _ = await run_week(
        InMemoryStore(), week(definitions=DEFS), RuleModel(unfit=[OFFLINE])
    )
    p = submitted(gw)
    assert {d.theme_key for d in p.drafts} == {"supervise", "calendar"}
    reason = next(d.reason for d in p.report.dropped if d.theme_key == "offline")
    assert reason.endswith(TOO_SMALL)
    assert next(w for w in p.watching if w.theme_key == "offline").missing == TOO_SMALL


@pytest.mark.asyncio
async def test_without_definitions_nothing_is_judged_for_fit(usage):  # noqa
    _, gw, _ = await run_week(InMemoryStore(), week(), RuleModel(unfit=[OFFLINE]))
    assert "offline" in {d.theme_key for d in submitted(gw).drafts}


@pytest.mark.asyncio
async def test_a_card_that_does_not_fit_is_not_shown_but_watched(  # noqa
    usage, decide  # noqa: F811
):
    body = candidates_week(definitions=DEFS)
    _, gw, _ = await run_week(InMemoryStore(), body, RuleModel(unfit=[OFFLINE]))
    p = submitted(gw)
    assert p.candidates and "offline" not in {c.theme_key for c in p.candidates}
    assert "offline" in {d.theme_key for d in p.report.dropped}
    assert next(w for w in p.watching if w.theme_key == "offline").missing


@pytest.mark.asyncio
async def test_a_liked_card_is_drafted_with_the_remark(usage, decide):  # noqa
    store = InMemoryStore()
    _, gw, _ = await run_week(store, candidates_week())
    card = next(c for c in submitted(gw).candidates if c.theme_key == "offline")
    body = week(
        mode="draft_candidates",
        notes=[],
        definitions=DEFS,
        candidates=[
            {
                "draftId": "cand-1",
                "themeKey": "offline",
                "title": card.title,
                "problem": card.problem,
                "bucket": "lane",
                "laneId": "bet-field",
                "signals": [s.model_dump(by_alias=True) for s in card.signals],
            }
        ],
    )
    _, gw2, _ = await run_week(store, body, RuleModel(unfit=[OFFLINE]))
    p = submitted(gw2)
    assert [d.theme_key for d in p.drafts] == ["offline"]
    assert p.drafts[0].reviewer.remark == TOO_SMALL
    # 12-24: the agent's own pick that is not good never reaches the owner.
    own = {**body, "ownerChosen": False}
    _, gw3, _ = await run_week(InMemoryStore(), own, RuleModel(unfit=[OFFLINE]))
    p3 = submitted(gw3)
    assert not p3.drafts
    assert "offline" in {d.theme_key for d in p3.report.dropped}
