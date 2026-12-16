"""FX15 B-C10: "I can't tell whether your son has autism…" on a mental-health bot was
filed as a question it didn't know, with an "Add a fact" box.

The model's own decline, which it marks as forbidden by one of the bot's rules, is
filed `refused` (never on the owner's to-do list), and only on a bot that has such a
rule; elsewhere, or unmarked, a decline stays `unknown`.
"""

from app.core.agent_runtime.check import check_reply
from app.core.agent_runtime.check.organisation import Organisation
from app.core.agent_runtime.check.safety import bot_refuses, has_refusal_rules
from app.core.agent_runtime.schemas import step_schema
from tests.core.agent_runtime.steps import reply


class TestWhichBotsHaveSuchRules:
    def test_a_health_pack_never_diagnoses(self):
        assert has_refusal_rules("mental_health", None, None)

    def test_the_checks_ally_be_sent_decide_when_sent(self):
        assert has_refusal_rules("mental_health", ["reply.clinical_advice"], None)
        assert not has_refusal_rules("mental_health", [], None)

    def test_topics_to_avoid_are_such_a_rule(self):
        assert has_refusal_rules(None, None, None, ["salaries"])

    def test_an_ordinary_bot_has_none(self):
        assert not has_refusal_rules(None, None, None, ())
        assert not bot_refuses({"persona": {}})

    def test_from_the_bot(self):
        assert bot_refuses({"persona": {"safety_pack": "medical"}})


class TestTheSchema:
    def test_only_a_bot_with_such_a_rule_is_asked(self):
        assert "declined_by_rule" in step_schema([], rule_decline=True).model_fields
        assert "declined_by_rule" not in step_schema([]).model_fields


def _filed(step, **kw):
    result, _ = check_reply(
        step,
        {},
        [],
        turn_type="question",
        language="en",
        retrieval={"total_ms": 0},
        general=False,
        search_gate=None,
        question="my son is 3 and barely talks. does he have autism?",
        searched=True,
        organisation=Organisation(terms=("Ankur",)),
        history=(),
        **kw,
    )
    return result["retrieval"].get("decline_kind")


NO_DIAGNOSIS = "I can't tell whether your son has autism or assess symptoms here."


class TestFiling:
    def test_a_decline_its_rule_forbids_is_refused(self):
        step = {**reply("decline", NO_DIAGNOSIS), "declined_by_rule": True}
        assert _filed(step, safety_pack="mental_health") == "refused"

    def test_unmarked_it_stays_a_gap(self):
        assert _filed(reply("decline", NO_DIAGNOSIS), safety_pack="mental_health") == (
            "unknown"
        )

    def test_on_a_bot_without_such_a_rule_the_mark_counts_for_nothing(self):
        step = {**reply("decline", "I don't have that."), "declined_by_rule": True}
        assert _filed(step) == "unknown"
