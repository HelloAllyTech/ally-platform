"""MESH3: the leading part, "hard", and the recipe's step caps, decided in code
from the run's state (decisions 2 and 3)."""

from app.core.agent_runtime import budget
from app.core.agent_runtime.recipe import is_hard, leading_part, step_cap


def state(**kw):
    base = {"bot": {}, "tool_calls": []}
    base.update(kw)
    return base


def gateway(tool):
    return {"kind": "gateway", "tool": tool, "ok": True}


def search(added=1):
    return {"kind": "search", "added": added}


class TestLeadingPart:
    def test_nothing_done_is_the_bot(self):
        assert leading_part(state()).ref == "bot"

    def test_a_session_leads(self):
        s = state(bot={"session": {"step": "mood"}}, tool_calls=[gateway("find_x")])
        assert leading_part(s).ref == "procedures:session"

    def test_the_latest_table_leads(self):
        s = state(tool_calls=[gateway("find_slots"), gateway("create_appointments")])
        lead = leading_part(s)
        assert lead.ref == "tables:appointments" and not lead.asked

    def test_asked_when_the_first_tool_was_on_that_table(self):
        s = state(tool_calls=[gateway("find_slots"), gateway("find_slots")])
        assert leading_part(s).asked

    def test_hand_over_is_not_a_table(self):
        assert leading_part(state(tool_calls=[gateway("hand_over")])).ref == "bot"

    def test_a_search_makes_knowledge_lead(self):
        assert leading_part(state(tool_calls=[search()])).ref == "knowledge"


class TestHard:
    def test_easy(self):
        assert not is_hard(state(tool_calls=[search(added=2)]))

    def test_a_refused_draft(self):
        assert is_hard(state(feedback="uncited"))

    def test_two_questions(self):
        assert is_hard(state(bot={"recipe_limits": {"questions": 2}}))
        assert not is_hard(state(bot={"recipe_limits": {"questions": 1}}))

    def test_a_search_that_found_nothing(self):
        assert is_hard(state(tool_calls=[search(added=0)]))


class TestStepCap:
    def test_no_limits_is_todays_cap(self):
        assert step_cap(state(), budget.MAX_TOOL_STEPS) == budget.MAX_TOOL_STEPS

    def test_the_reply_limit_lowers_it(self):
        assert step_cap(state(bot={"recipe_limits": {"steps": 2}}), 4) == 2

    def test_a_limit_never_raises_it(self):
        assert step_cap(state(bot={"recipe_limits": {"steps": 6}}), 4) == 4

    def test_the_leading_parts_limit(self):
        s = state(
            bot={"recipe_limits": {"parts": {"tables:slots": 1}}},
            tool_calls=[gateway("find_slots")],
        )
        assert step_cap(s, 4) == 1
        assert not budget.steps_left(s)

    def test_a_kind_wide_limit(self):
        s = state(
            bot={"recipe_limits": {"parts": {"tables": 2}}},
            tool_calls=[gateway("find_slots")],
        )
        assert step_cap(s, 4) == 2
