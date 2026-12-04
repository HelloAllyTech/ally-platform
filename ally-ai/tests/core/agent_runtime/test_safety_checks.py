"""GR1: ally-be sends the reply checks a pack's rules name (`safety_checks`). When it
does, the check runs exactly those; when it doesn't (an older ally-be), the check
chooses by the pack id as it did before."""

import pytest

from app.core.agent_runtime.check.eligibility import guards_eligibility
from app.core.agent_runtime.check.organisation import Organisation
from app.core.agent_runtime.check.safety import HEALTH_PACKS, runs_check
from app.core.agent_runtime.check.verdict import CheckContext


def _ctx(pack, checks):
    return CheckContext(
        passages=[],
        turn_type="question",
        general=False,
        search_gate=None,
        question="",
        searched=False,
        organisation=Organisation(),
        history=(),
        safety_pack=pack,
        safety_checks=None if checks is None else frozenset(checks),
    )


PACKS = [
    "mental_health",
    "medical",
    "pharmacy",
    "minors",
    "legal_financial",
    "standard",
]
#: What ally-be sends for each pack (`replyChecksFor`), recorded from the rule data.
SENT = {
    "mental_health": ["reply.clinical_advice"],
    "medical": ["reply.clinical_advice"],
    "pharmacy": ["reply.clinical_advice"],
    "minors": [],
    "legal_financial": ["reply.eligibility"],
    "standard": [],
}


@pytest.mark.parametrize("pack", PACKS)
def test_the_checks_ally_be_sends_match_the_pack_rule_before(pack):
    sent = _ctx(pack, SENT[pack])
    old = _ctx(pack, None)
    assert runs_check(sent, "reply.clinical_advice", pack in HEALTH_PACKS) == (
        runs_check(old, "reply.clinical_advice", pack in HEALTH_PACKS)
    )
    assert guards_eligibility(None, pack, sent.safety_checks) == guards_eligibility(
        None, pack, None
    )


def test_without_checks_the_pack_id_decides():
    assert runs_check(_ctx("medical", None), "reply.clinical_advice", True)
    assert not runs_check(_ctx("standard", None), "reply.clinical_advice", False)
    assert guards_eligibility(None, "legal_financial", None)
    assert not guards_eligibility(None, "standard", None)


def test_sent_checks_decide_for_any_pack():
    # A new pack (MD1) gets a check by naming it in its rules, with no change here.
    assert runs_check(
        _ctx("new_pack", ["reply.clinical_advice"]), "reply.clinical_advice", False
    )
    assert guards_eligibility(None, "new_pack", frozenset({"reply.eligibility"}))
    assert not runs_check(_ctx("medical", []), "reply.clinical_advice", True)


def test_the_services_template_is_always_guarded():
    assert guards_eligibility("services", "standard", frozenset())
