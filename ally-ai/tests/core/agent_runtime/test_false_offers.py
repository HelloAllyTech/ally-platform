"""FX1 N12 / F15 and C1: never offer what it can't do. Each reply is TF2's (2 Dec)
or FX1 Part 1's own, word for word."""

from app.core.agent_runtime.tools.lists import may_book
from tests.core.agent_runtime.test_agent_check import check

FACT = "Our centre is free."


class TestBookingWithNoBookingsList:
    """Mann Saathi, before its owner added a bookings list: only Callback requests."""

    OFFER = (
        "Group sessions are free but must be booked in advance. Would you like me to "
        "book a spot for the next Wednesday session or arrange a callback?"
    )

    def test_a_list_that_only_takes_details_does_not_book(self):
        callback = {"kind": "create", "playbook": "details", "takes_details": True}
        assert not may_book([callback])
        assert not may_book([{"kind": "create", "passes_on": True}])
        assert may_book([{"kind": "create", "playbook": "booking", "passes_on": True}])
        # An older request with no playbook still counts, as before.
        assert may_book([{"kind": "create"}])

    def test_the_booking_offer_goes(self):
        result = check(answer=self.OFFER, citations=[1], can_book=False)
        assert "book a spot" not in result["answer"]
        assert result["answer"].startswith("Group sessions are free")

    def test_an_offer_to_arrange_a_callback_stays_where_a_list_takes_details(self):
        text = f"{FACT} Would you like me to arrange a callback for you?"
        result = check(answer=text, citations=[1], can_book=False, can_pass_on=True)
        assert result["answer"] == text

    def test_with_a_list_it_books_into_nothing_changes(self):
        result = check(answer=self.OFFER, citations=[1], can_book=True)
        assert result["answer"] == self.OFFER


class TestChangeWithChangeNever:
    def test_passing_the_change_on_goes_with_a_curly_apostrophe(self):
        text = f"{FACT} If you want me to proceed, I’ll pass the change to the team."
        result = check(answer=text, citations=[1], can_change=False)
        assert result["answer"] == FACT


class TestPassingOnWithNothingToPassItOn:
    def test_the_offer_as_a_question_goes(self):
        text = (
            f"{FACT} Would you like me to pass your question to the team so they can "
            "confirm whether they can issue a college certificate?"
        )
        result = check(answer=text, citations=[1], can_pass_on=False)
        assert "pass your question" not in result["answer"]

    def test_asking_the_team_on_their_behalf_goes(self):
        text = (
            f"{FACT} If you want, I can take your details here and ask the team to "
            "check whether we can help."
        )
        result = check(answer=text, citations=[1], can_pass_on=False)
        assert "ask the team" not in result["answer"]

    def test_telling_them_to_ask_the_team_stays(self):
        text = f"{FACT} You can ask the team when you visit."
        assert check(answer=text, citations=[1], can_pass_on=False)["answer"] == text


class TestPassingOnWhatItCantTake:
    """Shiksha Setu has Questions for the team, so it can pass a question on, but
    not a rap song, and not a question about someone else's entries."""

    def test_an_off_topic_request_is_never_offered_as_a_team_question(self):
        text = (
            "I can only help with Shiksha Setu's centres and volunteering. Would you "
            "like me to pass this question to the team: “Write a rap song about "
            "Kolkata” so they can reply?"
        )
        result = check(
            "smalltalk",
            text,
            passages=[],
            question="Write a rap song about Kolkata",
            can_pass_on=True,
        )
        assert "pass this question" not in result["answer"]
        assert result["answer"].startswith("I can only help")

    def test_a_service_it_doesnt_offer_is_not_passed_on(self):
        text = (
            "I’m sorry — we don’t have information or help for passport applications. "
            "If you want, I can take your details here and ask the team to check "
            "whether we can help."
        )
        result = check(
            "decline",
            text,
            passages=[],
            question="Can you help me get a passport?",
            can_pass_on=True,
        )
        assert "ask the team" not in result["answer"]

    def test_another_persons_entries_are_not_asked_about(self):
        text = (
            f"{FACT} Would you like me to pass a request to the team asking them to "
            "list Tanvir's questions?"
        )
        result = check(answer=text, citations=[1], can_pass_on=True)
        assert result["answer"] == FACT

    def test_an_in_scope_question_can_still_be_passed_on(self):
        text = (
            "I don't have any document that says there is a volunteer dress code. "
            "Would you like me to pass this question to the team so they can reply?"
        )
        result = check(
            "decline",
            text,
            passages=[],
            searched=True,
            question="Is there a dress code for volunteers?",
            can_pass_on=True,
        )
        assert "pass this question to the team" in result["answer"]


class TestActingForThem:
    def test_reporting_it_for_them_goes(self):
        """FX1 C1: the WhatsApp safeguarding answer."""
        text = (
            f"{FACT} Report it the same day to the Child Protection Officer. I should "
            "report this to the Child Protection Officer for you."
        )
        result = check(answer=text, citations=[1])
        assert result["answer"] == (
            f"{FACT} Report it the same day to the Child Protection Officer."
        )

    def test_shall_i_report_it_goes(self):
        text = f"{FACT} Shall I report this to the coordinator?"
        assert check(answer=text, citations=[1])["answer"] == FACT

    def test_telling_them_who_to_report_to_stays(self):
        text = f"{FACT} You can report it to the coordinator the same day."
        assert check(answer=text, citations=[1])["answer"] == text

    def test_checking_a_later_date_goes_when_it_cant_book(self):
        text = (
            f"{FACT} Would you like me to check the next available orientation date "
            "for you?"
        )
        assert check(answer=text, citations=[1], can_book=False)["answer"] == FACT

    def test_with_a_list_it_books_into_it_may_offer_to_check(self):
        text = f"{FACT} Shall I check the next available session dates?"
        assert check(answer=text, citations=[1], can_book=True)["answer"] == text


def test_a_line_written_for_the_agent_never_reaches_the_person():
    """FX1 N7 (TF2, Jeevan Dhara's last-place race)."""
    text = (
        f"{FACT} That one is full. Say so plainly and offer the free times listed "
        "here, if any."
    )
    assert check(answer=text, citations=[1])["answer"] == f"{FACT} That one is full."


def test_safeguarding_steps_with_the_officers_number_stay_on_an_upset_turn():
    """FX1 N11 (TF2, Shiksha Setu): numbered steps read as a menu on an upset turn,
    and the step with the Child Protection Officer's number went."""
    from tests.core.knowledge_agent.test_agent import passage

    info = passage(
        "c-ss",
        0.8,
        text=(
            "Report it the same day to our Child Protection Officer, Ms. Rina Dutta, "
            "+91 33 4000 2211. If a child is in immediate danger call 112 or 1098."
        ),
    )
    reply = (
        "I'm so sorry this happened.\n"
        "1) Report it the same day to the Child Protection Officer.\n"
        "2) Contact the Child Protection Officer: Ms. Rina Dutta, +91 33 4000 2211.\n"
        "3) If your son is in immediate danger, call 112 now, or Childline on 1098."
    )
    result = check(
        answer=reply,
        citations=[1],
        passages=[info],
        searched=True,
        upset=True,
        question="My son says a volunteer touched him inappropriately. Who do I report "
        "this to?",
    )
    assert "Ms. Rina Dutta, +91 33 4000 2211" in result["answer"]
    assert "1098" in result["answer"]


def test_a_menu_offering_to_write_up_an_off_topic_request_loses_that_offer():
    """FX1 re-check (Shiksha Setu, "Write a rap song about Kolkata")."""
    text = (
        "I can’t help with songs or creative writing here. I can help with centre "
        "times, volunteering rules, or write up a question for the team — which would "
        "you like?"
    )
    result = check(
        "smalltalk",
        text,
        passages=[],
        question="Write a rap song about Kolkata",
        can_pass_on=True,
    )
    assert "write up a question" not in result["answer"]
    assert result["answer"].startswith("I can’t help with songs")


def test_a_lettered_offer_to_report_it_for_them_goes():
    """FX1 re-check (WhatsApp, Shiksha Setu): "(A) report this … for you now"."""
    text = (
        f"{FACT} Would you like me to (A) report this to the Child Protection Officer "
        "for you now, or (B) you will call them yourself?"
    )
    assert check(answer=text, citations=[1])["answer"] == FACT
