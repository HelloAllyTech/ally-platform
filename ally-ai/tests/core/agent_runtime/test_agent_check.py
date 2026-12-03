"""The agent's check rules, as a pure function."""

import pytest

from app.core.agent_runtime.check import (
    REJECTIONS,
    TEAM_WILL_CONFIRM,
    Rejection,
    check_reply,
    detail_kinds,
    fallback_contact,
    looks_factual,
    mentions_sources,
    offers_slot,
    organisation_of,
    plain_text,
    rejection_feedback,
    says_it_has_nothing,
    touches_topic,
    unsupported_details,
)
from app.core.agent_runtime.prompt import NO_TOPICS, format_topics
from tests.core.knowledge_agent.test_agent import CHUNK_A, CHUNK_B, passage

PASSAGES = [passage(CHUNK_A, 0.7), passage(CHUNK_B, 0.6)]
ALLY = organisation_of(
    {
        "persona": {"display_name": "Ally FAQ"},
        "knowledge_topics": ["Ally FAQ – About Ally", "Ally FAQ – Privacy and Data"],
    }
)
META = {"provider": "openai", "model": "gpt-5-mini"}
RETRIEVAL = {"hit_count": 2, "top_similarity": 0.7, "unsupported": False}


def check(*args, **kw):
    return review(*args, **kw)[0]


def review(
    intent="answer",
    answer="Text.",
    citations=(),
    action="reply",
    passages=PASSAGES,
    **kw,
):
    """``(result, rejection)``."""
    step = {
        "action": action,
        "intent": intent,
        "answer": answer,
        "citations": list(citations),
        "language": "en",
    }
    args = dict(
        turn_type="question",
        language="en",
        retrieval=dict(RETRIEVAL),
        general=False,
        search_gate=None,
    )
    args.update(kw)
    return check_reply(step, META, list(passages), **args)


class TestAnswer:
    def test_cited_answer_passes_with_resolved_citations(self):
        result = check(citations=[2])
        assert result["intent"] == "answer"
        assert result["decline_reason"] == "none"
        assert [c["chunk_id"] for c in result["citations"]] == [CHUNK_B]
        assert result["retrieval"]["passages_used"] == 2

    def test_uncited_answer_becomes_a_decline_with_no_text(self):
        result, rejection = review(answer="Refunds take 5 days.")
        assert result["intent"] == "decline"
        assert result["decline_reason"] == "model_declined"
        assert result["answer"] == ""
        assert rejection == "uncited"

    def test_a_cited_answer_is_not_rejected(self):
        assert review(citations=[1])[1] is None

    def test_out_of_range_citations_are_dropped(self):
        result = check(citations=[9, 1, 1])
        assert [c["passage_number"] for c in result["citations"]] == [1]

    def test_only_out_of_range_citations_is_uncited(self):
        assert check(citations=[7])["intent"] == "decline"

    def test_fx1_markers_in_the_text_are_recovered_as_citations(self):
        """FX1 N1: `citations` came back empty, the text names passage 2."""
        result, rejection = review(answer="Refunds take 5 days (cite 2).")
        assert result["intent"] == "answer"
        assert [c["chunk_id"] for c in result["citations"]] == [CHUNK_B]
        # The marker itself goes when the reply is sent (runner.build_response).
        from app.core.agent_runtime.check.text import without_citation_marks

        assert without_citation_marks(result["answer"]) == "Refunds take 5 days."
        assert rejection is None

    def test_fx1_hindi_markers_are_recovered(self):
        result = check(answer="रिफ़ंड 5 दिन में होता है (पैसज: 1, 2)।")
        assert [c["passage_number"] for c in result["citations"]] == [1, 2]

    def test_fx1_out_of_range_markers_are_dropped(self):
        result = check(answer="Refunds take 5 days (cite 2, 9).")
        assert [c["passage_number"] for c in result["citations"]] == [2]

    def test_fx1_nothing_recoverable_keeps_todays_behaviour(self):
        """Only out-of-range numbers: exactly as before, never a new decline path."""
        before, why_before = review(answer="Refunds take 5 days.")
        after, why_after = review(answer="Refunds take 5 days (cite 9).")
        assert after["intent"] == before["intent"] == "decline"
        assert why_after == why_before == "uncited"

    def test_fx1_given_citations_win_over_the_text(self):
        result = check(answer="Refunds take 5 days (cite 2).", citations=[1])
        assert [c["passage_number"] for c in result["citations"]] == [1]

    def test_general_bot_answers_a_general_topic_after_a_search_found_nothing(self):
        result, rejection = review(
            answer="CBT is a talking therapy…",
            general=True,
            searched=True,
            passages=[],
            question="What is CBT?",
            organisation=ALLY,
        )
        assert rejection is None
        assert result["intent"] == "answer"
        assert result["retrieval"]["unsupported"] is True

    def test_empty_answer_is_a_decline(self):
        result, rejection = review(answer="  ", citations=[1])
        assert result["intent"] == "decline"
        assert rejection == "empty"


class TestSmalltalk:
    def test_passes_without_citations_as_an_answer(self):
        result, rejection = review(
            "smalltalk", "Hi! I'm here to help.", turn_type="smalltalk", passages=[]
        )
        assert rejection is None
        assert result["intent"] == "answer"
        assert result["decline_reason"] == "none"
        assert result["citations"] == []
        assert result["turn_type"] == "smalltalk"
        assert result["retrieval"]["unsupported"] is False

    def test_citations_on_smalltalk_are_cleared(self):
        result = check("smalltalk", "Hello!", citations=[1], passages=[])
        assert result["citations"] == []

    @pytest.mark.parametrize(
        "text",
        [
            "Sure! It costs ₹500 a month.",
            "Our office opens at 9.",
            "Write to help@example.org",
            "See https://example.org",
            "We give 20% off.",
        ],
    )
    def test_factual_looking_smalltalk_must_be_cited(self, text):
        result, rejection = review("smalltalk", text, passages=[])
        assert result["intent"] == "decline"
        assert result["answer"] == ""
        assert rejection == "unsourced_detail"

    def test_factual_looking_smalltalk_with_a_citation_is_an_answer(self):
        priced = [passage(CHUNK_A, 0.7, text="Plans start at ₹500 a month.")]
        result = check(
            "smalltalk", "Plans start at ₹500.", citations=[1], passages=priced
        )
        assert result["intent"] == "answer"
        assert len(result["citations"]) == 1

    def test_smalltalk_after_a_search_that_found_something_must_be_cited(self):
        result = check("smalltalk", "Sure, happy to help.")
        assert result["intent"] == "decline"

    def test_an_uncited_answer_to_about_bot_is_smalltalk(self):
        result, rejection = review(
            "answer",
            "I help with questions about Ally.",
            turn_type="about_bot",
            passages=[],
        )
        assert rejection is None
        assert result["intent"] == "answer"
        assert result["turn_type"] == "about_bot"

    def test_but_not_with_a_detail_or_to_a_question(self):
        about = review(
            "answer", "Visit www.example.org", turn_type="about_bot", passages=[]
        )
        assert about[1] == "unsourced_detail"
        assert review("answer", "Refunds take days.", passages=[])[1] == "uncited"

    def test_plain_greeting_is_not_factual(self):
        assert not looks_factual("Namaste! How can I help you today?")


class TestClarifyAndDecline:
    def test_clarify_carries_no_citations(self):
        result = check("clarify", "What doesn't work: the app or sign-in?", [1])
        assert result["intent"] == "clarify"
        assert result["citations"] == []

    def test_model_decline_keeps_its_own_words(self):
        result, rejection = review(
            "decline", "I don't have that, but I can help with sign-in."
        )
        assert result["answer"].startswith("I don't have that")
        assert result["decline_reason"] == "model_declined"
        assert rejection is None

    def test_decline_after_a_search_that_found_nothing_keeps_the_gate_reason(self):
        result = check("decline", "No.", search_gate="no_hits", passages=[])
        assert result["decline_reason"] == "no_hits"

    def test_gate_reason_dropped_once_a_later_search_found_passages(self):
        result = check("decline", "No.", search_gate="no_hits")
        assert result["decline_reason"] == "model_declined"

    def test_a_tool_call_past_the_budget_is_a_decline(self):
        result, rejection = review(action="search_knowledge", answer="")
        assert result["intent"] == "decline"
        assert result["decline_reason"] == "model_declined"
        assert rejection == "empty"


class TestRejectionFeedback:
    def test_names_the_kinds_of_unsourced_detail(self):
        step = {"answer": "See www.example.org or call 1800 123."}
        assert detail_kinds(step["answer"]) == ["a link", "a number"]
        feedback = rejection_feedback("unsourced_detail", step)
        assert feedback.endswith("It contained a link and a number.")
        assert "example.org" not in feedback

    def test_asks_for_a_search_when_none_was_made(self):
        feedback = rejection_feedback("uncited", {"answer": "x"}, searched=False)
        assert feedback.endswith("You haven't searched yet: search before you reply.")
        assert "searched yet" not in rejection_feedback("empty", {}, searched=False)

    def test_other_reasons_are_plain(self):
        assert rejection_feedback("uncited", {"answer": "5 days"}) == (
            REJECTIONS["uncited"]
        )


class TestGeneralKnowledgeNeverCoversTheOrganisation:
    """documents_and_general: uncited only for other topics, only after a search."""

    def general(self, *args, **kw):
        options = dict(general=True, organisation=ALLY)
        if not args:
            options["answer"] = "Ally is a platform…"
        options.update(kw)
        return review(*args, **options)

    def test_the_organisations_names_come_from_the_bot(self):
        assert ALLY.terms == ("Ally FAQ", "Ally")
        assert ALLY.named_in("Ally kya hai?")
        assert ALLY.named_in("who made ally?")
        assert not ALLY.named_in("who are you, Ally FAQ?")  # the bot itself
        assert not ALLY.named_in("What is CBT?")

    def test_a_question_naming_it_with_no_search_is_sent_back_to_search(self):
        result, rejection = self.general(
            question="Ally kya hai?", searched=False, passages=[]
        )
        assert result["intent"] == "decline"
        assert result["answer"] == ""
        assert rejection == "uncited"
        feedback = rejection_feedback(rejection, {}, searched=False)
        assert feedback.endswith("You haven't searched yet: search before you reply.")

    def test_not_even_after_a_search_that_found_nothing(self):
        result, rejection = self.general(
            question="who made Ally?", searched=True, passages=[]
        )
        assert result["intent"] == "decline"
        assert rejection == "uncited"

    def test_nor_when_a_search_found_passages(self):
        result, rejection = self.general(question="What is Ally?", searched=True)
        assert rejection == "uncited"
        assert result["retrieval"]["unsupported"] is False

    def test_an_answer_to_a_question_that_names_it_counts_too(self):
        _, rejection = self.general(
            question="who runs this?", searched=True, passages=[], turn_type="question"
        )
        assert rejection == "uncited"

    def test_a_general_topic_needs_a_search_first(self):
        _, rejection = self.general(
            question="What is CBT?", answer="CBT is…", searched=False, passages=[]
        )
        assert rejection == "uncited"

    def test_a_general_topic_with_passages_found_must_cite_them(self):
        _, rejection = self.general(
            question="What is CBT?", answer="CBT is…", searched=True
        )
        assert rejection == "uncited"

    def test_small_talk_answering_a_question_about_it_needs_a_source(self):
        result, rejection = self.general(
            "smalltalk",
            "Ally is a not-for-profit platform.",
            question="What is Ally?",
            turn_type="about_bot",
            passages=[],
        )
        assert result["intent"] == "decline"
        assert rejection == "uncited"

    def test_saying_who_it_is_stays_small_talk(self):
        result, rejection = review(
            "answer",
            "I'm Ally FAQ. I can help with questions about Ally.",
            question="who are you?",
            turn_type="about_bot",
            passages=[],
            organisation=ALLY,
        )
        assert rejection is None
        assert result["intent"] == "answer"


class TestDeclineThatIgnoresWhatWasFound:
    def test_is_sent_back_to_use_the_passages(self):
        result, rejection = review(
            "decline",
            "Yeh general jankari hai — documents mein iska varnan nahi hai.",
            question="Ally kya hai?",
            organisation=ALLY,
            searched=True,
        )
        assert rejection == "use_found"
        # A nudge: the passages may be about something else, so a decline the
        # rewrite still chooses goes out in its own words.
        assert result["answer"].startswith("Yeh general jankari hai")

    def test_a_decline_about_something_else_keeps_its_words(self):
        result, rejection = review(
            "decline",
            "I can't help with weather forecasts.",
            question="weather tomorrow?",
            organisation=ALLY,
            searched=True,
        )
        assert rejection is None
        assert result["answer"] == "I can't help with weather forecasts."

    def test_a_link_in_a_decline_needs_a_passage(self):
        result, rejection = review(
            "decline",
            "I don't have that. Try www.example.org or call 1800 123 456.",
            passages=[],
            searched=True,
        )
        assert rejection == "unsourced_detail"
        # If the rewrite still has it, the sentence carrying it is removed.
        assert result["answer"] == "I don't have that."
        assert result["intent"] == "decline"

    def test_a_link_a_passage_gives_is_fine(self):
        found = [passage(CHUNK_A, 0.7, text="Contact us at www.helloally.ai.")]
        _, rejection = review(
            "decline",
            "Refunds aren't covered here; ask through www.helloally.ai.",
            passages=found,
            question="refund policy?",
        )
        assert rejection is None


class TestPlainText:
    def test_a_markdown_link_becomes_its_bare_url(self):
        assert (
            plain_text("Visit [www.helloally.ai](https://www.helloally.ai) today.")
            == "Visit https://www.helloally.ai today."
        )

    def test_bold_and_headings_are_dropped(self):
        assert plain_text("## Steps\n**Open** the app and tap *Sign in*.") == (
            "Steps\nOpen the app and tap Sign in."
        )

    def test_every_reply_goes_out_as_plain_text(self):
        policy = [passage(CHUNK_A, 0.7, text="See app.helloally.ai/privacy.")]
        result = check(
            "answer",
            "**Yes.** See [the policy](https://app.helloally.ai/privacy).",
            citations=[1],
            passages=policy,
        )
        assert result["answer"] == "Yes. See https://app.helloally.ai/privacy."

    def test_unsupported_details_checks_links_emails_and_numbers(self):
        found = [passage(CHUNK_A, 0.7, text="Call Tele-MANAS on 14416.")]
        assert unsupported_details("Call 14416 or 112.", found) == ["112"]
        assert unsupported_details("Email a@b.org", []) == ["a@b.org"]


class TestDeclineWithoutSearching:
    def test_about_the_organisation_is_sent_back_to_search(self):
        result, rejection = review(
            "decline",
            "I don't have that information.",
            question="Does Ally store the audio of my real sessions?",
            organisation=ALLY,
            searched=False,
            passages=[],
        )
        assert rejection == "search_first"
        assert result["answer"] == ""

    def test_about_something_else_keeps_its_words(self):
        _, rejection = review(
            "decline",
            "I can't help with the weather.",
            question="weather tomorrow?",
            organisation=ALLY,
            searched=False,
            passages=[],
        )
        assert rejection is None


class TestTalkAboutSources:
    def test_the_no_topics_line_does_not_lead_to_talk_about_sources(self):
        """Whatever the prompt tells the model to say, the check must let through."""
        assert format_topics([]) == NO_TOPICS
        assert not mentions_sources(NO_TOPICS)

    @pytest.mark.parametrize(
        "text",
        [
            "I don't have a refund policy in my reference material.",
            "The documents don't cover this.",
            "Hamare diye gaye documents mein iska varnan nahi hai.",
            "Based on the passages, yes.",
        ],
    )
    def test_is_recognised(self, text):
        assert mentions_sources(text)

    def test_a_product_feature_named_documents_is_not(self):
        assert not mentions_sources("Upload documents to Ally Assist to share notes.")

    @pytest.mark.parametrize(
        "written,sent",
        [
            (
                "I don't have information on refunds in my reference material.",
                "I don't have information on refunds.",
            ),
            (
                "I don't have a description of Ally in my reference materials. Ask "
                "your admin.",
                "I don't have a description of Ally. Ask your admin.",
            ),
            (
                "I don't have that in my references, sorry.",
                "I don't have that, sorry.",
            ),
            (
                "Mujhe meri reference materials mein iski jaankari nahi hai.",
                "Mujhe iski jaankari nahi hai.",
            ),
        ],
    )
    def test_the_common_phrase_is_cut_without_a_rewrite(self, written, sent):
        result, rejection = review(
            "decline", written, passages=[], question="refund policy?"
        )
        assert rejection is None
        assert result["answer"] == sent

    def test_other_source_talk_is_sent_back_and_kept_if_the_rewrite_does_it(self):
        result, rejection = review(
            "decline",
            "The documents don't cover that.",
            passages=[],
            question="refund policy?",
        )
        assert rejection == "mentions_sources"
        # Wording, not safety: the final pass keeps the text.
        assert result["answer"] == "The documents don't cover that."

    def test_a_cited_answer_keeps_its_citations(self):
        result, rejection = review(
            "answer", "The documents say sign-in uses a code.", citations=[1]
        )
        assert rejection == "mentions_sources"
        assert result["intent"] == "answer"
        assert len(result["citations"]) == 1


class TestContactDetailsInEveryReply:
    """Phone numbers, links and emails must be in a passage offered this run, word
    for word: sent back once, then the sentence carrying one is removed."""

    def test_a_cited_answer_with_unsourced_helplines(self):
        found = [passage(CHUNK_A, 0.7, text="Ally is a not-for-profit platform.")]
        result, rejection = review(
            "answer",
            "Ally is a not-for-profit platform. In a crisis call Tele-MANAS 14416 "
            "or 112.",
            citations=[1],
            passages=found,
        )
        assert rejection == "unsourced_detail"
        assert result["intent"] == "answer"
        assert result["answer"] == "Ally is a not-for-profit platform."
        assert len(result["citations"]) == 1

    def test_the_same_numbers_from_a_passage_stay(self):
        found = [passage(CHUNK_A, 0.7, text="Call Tele-MANAS on 14416, or 112.")]
        result, rejection = review(
            "answer", "Call Tele-MANAS on 14416, or 112.", citations=[1], passages=found
        )
        assert rejection is None
        assert "14416" in result["answer"]

    @pytest.mark.parametrize(
        "intent,turn_type",
        [("smalltalk", "smalltalk"), ("clarify", "unclear"), ("decline", "question")],
    )
    def test_every_reply_type(self, intent, turn_type):
        result, rejection = review(
            intent,
            "Happy to help. Write to help@example.org or call 1800-123-456.",
            turn_type=turn_type,
            passages=[],
            searched=True,
        )
        assert rejection == "unsourced_detail"
        assert result["answer"] == "Happy to help."

    def test_nothing_left_is_a_decline(self):
        result, _ = review("smalltalk", "Call 1800 123 456.", passages=[])
        assert result["intent"] == "decline"
        assert result["answer"] == ""

    def test_step_numbers_and_short_counts_are_not_contacts(self):
        result, rejection = review(
            "answer", "1. Open the app.\n2. Wait 5 minutes.", citations=[1]
        )
        assert rejection is None
        assert result["answer"] == "1. Open the app.\n2. Wait 5 minutes."

    def test_a_bare_domain_counts_as_a_link(self):
        assert unsupported_details("Visit helloally.ai today.", []) == ["helloally.ai"]


class TestCrisisWordingOncePerConversation:
    INTRO = [
        {"role": "user", "content": "hi"},
        {
            "role": "assistant",
            "content": "Hi, I'm Ally FAQ. I'm not a crisis service. How can I help?",
        },
    ]

    def test_later_small_talk_drops_crisis_lines(self):
        result, rejection = review(
            "smalltalk",
            "You're welcome! If you're in crisis, call your local helpline.",
            turn_type="smalltalk",
            passages=[],
            history=self.INTRO,
        )
        # Trimmed directly: no rewrite for a wording fix.
        assert rejection is None
        assert result["answer"] == "You're welcome!"

    def test_not_a_crisis_service_is_said_once(self):
        result, _ = review(
            "smalltalk",
            "I'm Ally FAQ, here for questions about Ally. I'm not a crisis service.",
            turn_type="about_bot",
            passages=[],
            history=self.INTRO,
        )
        assert result["answer"] == "I'm Ally FAQ, here for questions about Ally."

    def test_the_first_introduction_keeps_it(self):
        _, rejection = review(
            "smalltalk",
            "Hi, I'm Ally FAQ. I'm not a crisis service.",
            turn_type="smalltalk",
            passages=[],
        )
        assert rejection is None


class TestOneHindiForm:
    @pytest.mark.parametrize(
        "written,sent",
        [
            ("Main madad kar sakta/ti hoon.", "Main madad kar sakta hoon."),
            ("Main bata sakta / sakti hoon.", "Main bata sakta hoon."),
            ("Main batata/batati hoon.", "Main batata hoon."),
            ("Main help karunga/karungi.", "Main help karunga."),
        ],
    )
    def test_both_genders_become_one(self, written, sent):
        assert plain_text(written) == sent

    def test_ordinary_slashes_stay(self):
        assert plain_text("Use sign-in/sign-up.") == "Use sign-in/sign-up."


class TestAnswerThatHasNothing:
    def test_is_a_decline_in_its_own_words(self):
        result, rejection = review(
            "answer",
            "I don't have information on refunds. Ask your organisation.",
            citations=[1],
            question="what's your refund policy?",
        )
        assert rejection is None
        assert result["intent"] == "decline"
        assert result["citations"] == []
        assert result["answer"].startswith("I don't have information on refunds.")

    def test_a_real_answer_is_not(self):
        result, _ = review("answer", "Yes, sign-in uses a code.", citations=[1])
        assert result["intent"] == "answer"


class TestTopicsOfferedOnce:
    HI = [
        {"role": "user", "content": "hi"},
        {"role": "assistant", "content": "Hi, I'm Ally FAQ. What can I help with?"},
    ]
    BOT = organisation_of(
        {
            "persona": {"display_name": "Ally FAQ"},
            "knowledge_topics": [
                "Ally FAQ – Skills Lab Practice",
                "Ally FAQ – Privacy and Data",
                "Ally FAQ – Getting Access and Signing In",
            ],
        }
    )

    def test_later_small_talk_drops_the_list(self):
        result, rejection = review(
            "smalltalk",
            "Great! I can help with Skills Lab practice, privacy and getting access.",
            turn_type="smalltalk",
            passages=[],
            history=self.HI,
            organisation=self.BOT,
        )
        assert rejection is None  # trimmed directly
        assert result["answer"] == "Great!"

    def test_a_list_and_nothing_else_is_kept_rather_than_declined(self):
        result, rejection = review(
            "smalltalk",
            "I can help with Skills Lab practice, privacy and getting access.",
            turn_type="smalltalk",
            passages=[],
            history=self.HI,
            organisation=self.BOT,
        )
        # Better than the bot's decline wording in reply to "ok".
        assert rejection is None
        assert result["intent"] == "answer"
        assert result["answer"].startswith("I can help with Skills Lab")

    def test_keeps_the_rest(self):
        result, _ = review(
            "smalltalk",
            "Sure. I can help with Skills Lab practice, privacy and getting access.",
            turn_type="smalltalk",
            passages=[],
            history=self.HI,
            organisation=self.BOT,
        )
        assert result["answer"] == "Sure."

    def test_a_list_in_other_words_counts(self):
        assert (
            self.BOT.topics_named_in(
                "Tell me what you need: Skills Lab practice, privacy, or access?"
            )
            == 3
        )
        assert self.BOT.topics_named_in("Anything else you need with Ally?") == 0

    def test_the_first_message_may_list_them(self):
        _, rejection = review(
            "smalltalk",
            "Hi! I can help with Skills Lab practice, privacy and getting access.",
            turn_type="smalltalk",
            passages=[],
            organisation=self.BOT,
        )
        assert rejection is None


class TestOrganisationFromPageTitles:
    """Crawled pages are titled "Page — Business" (chunk 20a): the business is the
    shared side, never the page label (chunk 20a-2)."""

    BOT = {
        "persona": {"display_name": "Bright Minds Academy assistant"},
        "knowledge_topics": [
            "Bright Minds Academy — Coaching for Class 8 to 12 in Kothrud",
            "Batch timings — Bright Minds Academy",
            "Courses — Bright Minds Academy",
            "Contact — Bright Minds Academy",
        ],
    }

    def test_the_business_is_the_name_and_page_labels_are_topics(self):
        org = organisation_of(self.BOT)
        assert "Bright Minds Academy" in org.terms
        assert "Batch timings" not in org.terms
        assert "Courses" not in org.terms
        assert "Batch timings" in org.topics

    def test_an_ordinary_question_doesnt_name_the_organisation(self):
        org = organisation_of(self.BOT)
        assert not org.named_in("What are the morning and evening batch timings?")
        assert org.named_in("Where is Bright Minds Academy?")

    def test_shared_prefixes_still_name_the_organisation(self):
        org = organisation_of(
            {"knowledge_topics": ["Ally FAQ – About Ally", "Ally FAQ – Pricing"]}
        )
        assert "Ally FAQ" in org.terms
        assert org.topics == ("About Ally", "Pricing")


class TestSaysItHasNothing:
    """A reply that opens by saying it has nothing is a decline, whatever the model
    labelled it (chunk 20a-2: curly apostrophes, and "I don't have a …")."""

    @pytest.mark.parametrize(
        "text",
        [
            "I don’t have a refund policy. Ask your organisation instead.",
            "I don’t have information about that.",
            "Sorry, I don’t have the batch timings.",
            "I don't have any details on parking.",
        ],
    )
    def test_declines(self, text):
        assert says_it_has_nothing(text)

    @pytest.mark.parametrize(
        "text",
        [
            "We don’t have a cancellation fee.",
            "I don’t have to ask: yes, it is free.",
            "Yes, there is parking in the basement.",
        ],
    )
    def test_answers(self, text):
        assert not says_it_has_nothing(text)


class TestFallbackContact:
    """Every decline gives the owner's fallback contact (onboarding's "When it
    doesn't know"), word for word from the bot's decline wording (chunk 20a-2)."""

    WORDING = "I don't have that information — please call +91 20 0000 4400."

    def test_a_decline_without_it_gets_the_configured_contact(self):
        result, _ = review(
            "decline",
            "I can't share a staff member's personal number.",
            decline_text=self.WORDING,
        )
        assert result["intent"] == "decline"
        assert result["answer"] == (
            "I can't share a staff member's personal number. "
            "Please call +91 20 0000 4400."
        )

    def test_a_decline_that_has_it_is_left_alone(self):
        text = "I don't have that. Please call +91 20 0000 4400 to ask."
        result, _ = review("decline", text, decline_text=self.WORDING)
        assert result["answer"] == text

    def test_an_invented_number_is_removed_and_the_configured_one_added(self):
        result, _ = review(
            "decline",
            "I don't have her number. Try 98765 43210.",
            decline_text=self.WORDING,
            passages=[],
            searched=True,
        )
        assert "98765" not in result["answer"]
        assert result["answer"].endswith("Please call +91 20 0000 4400.")

    def test_a_reply_that_already_gives_other_numbers_gets_no_second_line(self):
        # Q3-fast, gaps item 7: "Please call 95949 04015." after a reply that had
        # already given the hospital's numbers.
        text = (
            "I don't have the parking details. You can call the hospital on "
            "+91 44 4227 1500 or email care@hospital.example."
        )
        contact = passage(
            CHUNK_A,
            0.7,
            "Call the hospital on +91 44 4227 1500, email care@hospital.example.",
        )
        result, _ = review(
            "decline", text, decline_text=self.WORDING, passages=[contact]
        )
        assert result["answer"] == text
        assert "4400" not in result["answer"]

    def test_no_contact_in_the_wording_adds_nothing(self):
        text = "I don't have that information."
        result, _ = review("decline", text, decline_text="Please ask our front desk.")
        assert result["answer"] == text

    def test_answers_are_untouched(self):
        result, _ = review(
            "answer", "It costs Rs. 1,800.", citations=[1], decline_text=self.WORDING
        )
        assert "4400" not in result["answer"]

    def test_the_contact_clause(self):
        assert fallback_contact(self.WORDING) == "Please call +91 20 0000 4400."
        assert fallback_contact("Please ask our front desk.") == ""


class TestOutRefund:
    """3a eval case `out-refund`: the reply declines in words but the model labelled
    it an answer and cited where to go. The label follows what the reply does, so
    ally-be files it as unanswered (chunk 20a-2)."""

    def test_a_cited_answer_that_says_it_has_nothing_is_a_decline(self):
        result, _ = review(
            "answer",
            "I don’t have any information about a refund policy. Please ask your "
            "organisation, who manage access and billing.",
            citations=[1],
        )
        assert result["intent"] == "decline"
        assert result["citations"] == []
        assert result["answer"].startswith("I don’t have any information")


class TestBookingOffers:
    """The assistant can't book, so offers to are trimmed (chunk 20a-2)."""

    def test_an_offer_to_book_is_trimmed_and_how_to_book_stays(self):
        result, _ = review(
            "answer",
            "Couples sessions are 75 minutes. You can book on WhatsApp. "
            "Would you like me to book a slot for you?",
            citations=[1],
        )
        assert result["answer"] == (
            "Couples sessions are 75 minutes. You can book on WhatsApp."
        )

    def test_a_decline_keeps_its_contact_and_loses_the_offer(self):
        result, _ = review(
            "decline",
            "I can't diagnose anyone. I can help you find and book a consultation.",
            decline_text="Please call +91 20 0000 4400.",
        )
        assert result["answer"] == (
            "I can't diagnose anyone. Please call +91 20 0000 4400."
        )

    def test_a_reply_that_is_only_an_offer_is_kept(self):
        text = "Would you like me to book a slot for you?"
        result, _ = review("decline", text)
        assert result["answer"] == text


class TestAvoidTopics:
    """Topics the owner asked it not to talk about (chunk 20a-2)."""

    def test_a_question_about_an_avoided_topic_gets_the_decline_wording(self):
        result, _ = review(
            "answer",
            "A session costs Rs. 2,000.",
            citations=[1],
            question="What are your prices?",
            avoid_topics=["prices"],
        )
        assert result["intent"] == "decline"
        assert result["answer"] == ""  # ally-be sends the owner's decline wording

    def test_unrelated_questions_are_still_answered(self):
        result, _ = review(
            "answer",
            "We open at 9 am on weekdays.",
            citations=[1],
            question="what time do you open?",
            avoid_topics=["prices"],
        )
        assert result["intent"] == "answer"
        assert result["answer"] == "We open at 9 am on weekdays."

    def test_a_reply_that_brings_one_up_is_declined(self):
        result, _ = review(
            "answer",
            "Our pricing starts at Rs. 2,000.",
            citations=[1],
            question="Tell me about sessions",
            avoid_topics=["prices"],
        )
        assert result["intent"] == "decline"

    def test_topic_matching(self):
        assert touches_topic("How do your prices work?", "prices")
        assert touches_topic("Is pricing different online?", "prices")
        assert touches_topic("Do you know other clinics nearby?", "other clinics")
        assert not touches_topic("Which clinic is closest?", "other clinics")
        assert not touches_topic("When do you open?", "prices")


class TestSlotOffers:
    """Bring in customers never presents a time as free, a slot or booked (chunk 20a-2,
    round 6's PE2); opening hours from the documents are untouched."""

    @pytest.mark.parametrize(
        "sentence",
        [
            "What name and phone should I pass on for the 5:00 PM slot tomorrow?",
            "Shall I pass your details so they can book you for tomorrow at 5 pm?",
            "There's a slot on Saturday if that suits you.",
            "3 pm is free on Monday.",
            "We have an appointment at 11:30 am.",
            "You're booked for Friday.",
            "The 10 am slot works.",
        ],
    )
    def test_the_slot_wording_is_caught(self, sentence):
        assert offers_slot(sentence), sentence

    @pytest.mark.parametrize(
        "sentence",
        [
            "We're open until 8 pm.",
            "Monday to Friday: 9:00 am to 8:00 pm; Saturday 9:00 am to 5:00 pm.",
            "Online sessions are also available from 7:00 am on weekdays.",
            "We are closed on Sunday.",
            "You can book on WhatsApp at +91 20 0000 4411.",
            "Book a first consultation on our website.",
            "Our WhatsApp line is answered during opening hours only.",
        ],
    )
    def test_the_opening_hours_wording_is_kept(self, sentence):
        assert not offers_slot(sentence), sentence

    def test_an_enquiries_reply_offering_a_slot_goes_back_to_be_rewritten(self):
        text = (
            "I can't book appointments directly. What name and phone number should "
            "I pass on for the 5:00 PM slot tomorrow?"
        )
        result, rejection = review("clarify", text, purpose="enquiries")
        assert rejection == Rejection.OFFERS_SLOT
        # Without time to rewrite, it goes out without the slot.
        assert "5:00 PM" not in result["answer"]
        assert result["answer"] == (
            "I can't book appointments directly. " + TEAM_WILL_CONFIRM
        )
        assert "the team will confirm" in REJECTIONS[Rejection.OFFERS_SLOT]

    def test_opening_hours_go_through_for_enquiries(self):
        text = "We're open until 8 pm on weekdays and 5 pm on Saturdays."
        result, rejection = review("answer", text, citations=[1], purpose="enquiries")
        assert rejection is None
        assert result["answer"] == text

    def test_only_bring_in_customers_is_checked(self):
        text = "There's a slot on Saturday at 10 am."
        for purpose in (None, "answer", "training", "guide"):
            _, rejection = review("answer", text, citations=[1], purpose=purpose)
            assert rejection != Rejection.OFFERS_SLOT, purpose


class TestPricesAreNotCutOff:
    """Chunk 6b, item 26 (Sunrise C4): "Rs." ended a sentence, so the price's number
    was split off as its own sentence and taken out as an unsourced phone number,
    leaving "…is Rs." The sum is judged on its answer now."""

    FEES = passage(
        CHUNK_A,
        0.8,
        text="An 8-session pack is Rs. 2,000. Students get a 20% discount.",
    )

    def test_a_computed_price_keeps_its_number(self):
        answer = "With the 20% student discount, the 8-session pack comes to Rs. 1,600."
        result, rejection = review(answer=answer, citations=[1], passages=[self.FEES])
        assert rejection is None
        assert result["answer"] == answer

    def test_rs_and_dr_dont_end_a_sentence(self):
        from app.core.agent_runtime.check.text import SENTENCE_END

        assert SENTENCE_END.split("It is Rs. 500 a session. Dr. Rao sees you.") == [
            "It is Rs. 500 a session.",
            "Dr. Rao sees you.",
        ]
        assert SENTENCE_END.split("Room No. 5 is upstairs. No. It isn't.") == [
            "Room No. 5 is upstairs.",
            "No.",
            "It isn't.",
        ]

    def test_amounts_and_percentages_are_not_phone_numbers(self):
        from app.core.agent_runtime.check.text import contact_details

        assert contact_details("Rs. 1,600, ₹ 500, INR 2000 or 20 %") == []
        assert contact_details("Call 98200 11223 for Rs. 500") == ["98200 11223"]

    def test_a_passage_number_never_eats_a_price(self):
        from app.core.agent_runtime.check.text import without_source_phrases

        assert without_source_phrases("See the details: 500 rupees.") == (
            "See the details: 500 rupees."
        )
        assert without_source_phrases("Open daily (source 1).") == "Open daily."


class TestStrayLeadIns:
    """Chunk 6b, item 7: a lead-in left pointing at nothing after cleanup."""

    @pytest.mark.parametrize(
        "text,expected",
        [
            (
                "Booked: Thu 19 Nov, 11:00. See the slot info:.",
                "Booked: Thu 19 Nov, 11:00.",
            ),
            ("Booked. See the slot info:. Anything else?", "Booked. Anything else?"),
            ("Your booking is done. Details here:", "Your booking is done."),
            # A lead-in to a list, and an ordinary colon, stay.
            ("Here are the times:\n1) 10:00", "Here are the times:\n1) 10:00"),
            ("Note: we close at 6.", "Note: we close at 6."),
        ],
    )
    def test_dangling_lead_ins_go(self, text, expected):
        from app.core.agent_runtime.check.text import without_source_phrases

        assert without_source_phrases(text) == expected


class TestOutOfScopeDeclinesStayGeneric:
    """Chunk 6b, item 24 (SP1's coaching and real-estate evals): a poem or the
    weather gets a decline that may say what the assistant helps with in general
    terms, but no specific facts, and no "Please call …" from the owner's wording."""

    WORDING = "I can't help with that. Please call +91 20 0000 4400."

    def test_no_number_price_or_time_and_no_fallback_contact(self):
        result, _ = review(
            "decline",
            "I can't write poems, but I can help with questions about our courses. "
            "Our batches start at 7 pm and cost Rs. 4,000. "
            "Please call 98200 11223.",
            decline_text=self.WORDING,
            passages=[],
        )
        assert result["intent"] == "decline"
        assert result["answer"] == (
            "I can't write poems, but I can help with questions about our courses."
        )

    def test_a_generic_decline_is_untouched(self):
        text = (
            "That's not something I can help with, but I can answer questions "
            "about our courses."
        )
        result, _ = review("decline", text, decline_text=self.WORDING, passages=[])
        assert result["answer"] == text

    def test_after_a_search_the_owners_contact_is_still_added(self):
        result, _ = review(
            "decline",
            "I don't have that.",
            decline_text=self.WORDING,
            passages=[],
            searched=True,
        )
        assert result["answer"].endswith("Please call +91 20 0000 4400.")

    def test_a_request_for_a_contact_gets_the_owners_contact(self):
        # Sunrise E4: a personal number is declined, and the person is pointed
        # to the owner's own contact, word for word, not left with nothing.
        result, _ = review(
            "decline",
            "I'm sorry, I can't share a staff member's personal mobile number.",
            decline_text=self.WORDING,
            passages=[],
            question="what's Dr. Kavya's personal mobile number?",
        )
        assert result["answer"] == (
            "I'm sorry, I can't share a staff member's personal mobile number. "
            "Please call +91 20 0000 4400."
        )

    def test_the_weather_gets_no_contact(self):
        result, _ = review(
            "decline",
            "I can't help with the weather, but I can answer questions about "
            "our courses.",
            decline_text=self.WORDING,
            passages=[],
            question="what's the weather in Pune?",
        )
        assert "4400" not in result["answer"]


class TestNoPromiseToPassItOn:
    """Chunk 6b, item 10: with `hand_over` off and no list that takes details, the
    assistant never says "I'll pass it on" or "the team will get back to you"."""

    WORDING = "I can't help with that. Please call +91 20 0000 4400."
    INFO = passage(CHUNK_A, 0.8, text="Write to hello@lakeview.in for anything else.")

    def test_the_promise_is_trimmed_and_the_reply_sent_back(self):
        result, rejection = review(
            "answer",
            "We offer home visits on weekdays. I'll pass your request to the team "
            "and they will get back to you.",
            citations=[1],
            passages=[self.INFO],
            decline_text=self.WORDING,
            can_pass_on=False,
        )
        assert rejection == "reach_team"
        assert "pass" not in result["answer"]
        # Meanwhile it says how to reach the team, from the owner's wording.
        assert result["answer"].endswith("Please call +91 20 0000 4400.")

    def test_a_reply_that_already_says_how_to_reach_them_is_only_trimmed(self):
        result, rejection = review(
            "answer",
            "Write to hello@lakeview.in. The team will get back to you soon.",
            citations=[1],
            passages=[self.INFO],
            can_pass_on=False,
        )
        assert rejection is None
        assert result["answer"] == "Write to hello@lakeview.in."

    def test_with_something_that_passes_it_on_nothing_changes(self):
        text = "I'll pass your request to the team."
        result, rejection = review(
            "smalltalk", text, passages=[], searched=True, can_pass_on=True
        )
        assert rejection is None and result["answer"] == text


def test_can_pass_on_needs_hand_over_or_a_list_that_takes_details():
    from app.core.agent_runtime.nodes.agent_check import can_pass_on

    create = {"name": "create_leads", "kind": "create", "description": ""}
    assert not can_pass_on({})
    assert not can_pass_on(
        {"gateway_tools": ["create_leads"], "gateway_definitions": [create]}
    )
    assert can_pass_on(
        {
            "gateway_tools": ["create_leads"],
            "gateway_definitions": [{**create, "takes_details": True}],
        }
    )
    assert can_pass_on({"gateway_tools": ["hand_over"]})
    # TF1 round 2: a list that links the person (Questions for the team) passes it on.
    questions = {"name": "create_team_questions", "kind": "create", "description": ""}
    assert can_pass_on(
        {
            "gateway_tools": ["create_team_questions"],
            "gateway_definitions": [{**questions, "passes_on": True}],
        }
    )


def test_passes_on_survives_the_request_schema():
    from app.schemas.agent_runtime import ListToolDefinition

    definition = ListToolDefinition(
        name="create_team_questions", kind="create", passes_on=True
    )
    assert definition.as_bot_definition()["passes_on"] is True
    assert (
        "passes_on"
        not in ListToolDefinition(
            name="create_leads", kind="create"
        ).as_bot_definition()
    )


class TestChannelTalk:
    """Q4 G2 (Round 7 R4): talk of WhatsApp's rules or its own, off WhatsApp."""

    def test_whatsapp_rules_are_removed_on_the_web(self):
        result = check(
            answer=(
                "Anyone can join for free. "
                "(On WhatsApp I won't ask for your phone number.)"
            ),
            citations=[1],
            channel="web",
        )
        assert result["answer"] == "Anyone can join for free."

    def test_hinglish_too(self):
        result = check(
            answer=(
                "Aap volunteer kar sakte hain. "
                "WhatsApp par humare paas aapka number hai."
            ),
            citations=[1],
            channel="web",
        )
        assert "WhatsApp" not in result["answer"]

    def test_whatsapp_talk_stays_on_whatsapp(self):
        text = "Anyone can join for free. On WhatsApp we can send you reminders."
        result = check(answer=text, citations=[1], channel="whatsapp")
        assert "On WhatsApp" in result["answer"]

    def test_its_own_instructions_are_never_mentioned(self):
        result = check(
            answer="Anyone can join for free. I'm instructed to keep replies short.",
            citations=[1],
            channel="whatsapp",
        )
        assert result["answer"] == "Anyone can join for free."


class TestCrisisNumbers:
    """Q4 G7 (Round 7 #6): never "I don't have crisis numbers"."""

    def test_the_sentence_becomes_the_national_numbers(self):
        result = check(
            intent="decline",
            answer=(
                "I'm so sorry you feel this way. "
                "I don't have our crisis contact numbers here."
            ),
        )
        assert "don't have" not in result["answer"]
        assert "14416" in result["answer"] and "112" in result["answer"]
        assert result["answer"].startswith("I'm so sorry you feel this way.")

    def test_with_the_organisations_confirmed_line(self):
        result = check(
            intent="decline",
            answer="I don't have any crisis numbers.",
            crisis_line="+91 9999 666 555",
            organisation=organisation_of({"persona": {"display_name": "Vandrevala"}}),
        )
        assert "+91 9999 666 555" in result["answer"]

    def test_in_hindi(self):
        result = check(
            intent="decline",
            answer="मुझे दुख है। I don't have crisis numbers right now.",
        )
        assert "14416" in result["answer"] and "Tele-MANAS" in result["answer"]
        assert "कॉल" in result["answer"]

    def test_other_replies_are_untouched(self):
        text = "Our helpline is open 9 to 6."
        assert check(answer=text, citations=[1])["answer"] == text


def test_crisis_numbers_in_hinglish():
    """Q4 B2: a Hinglish reply gets the Hinglish line."""
    result = check(
        intent="decline",
        answer="Mujhe afsos hai aap pareshan hain. Crisis numbers nahi hain mere paas.",
    )
    assert "Tele-MANAS ko 14416 par call karein" in result["answer"]


def test_an_upset_message_never_gets_only_a_contact_line():
    """Q4 H1 (Sukoon live): "Please contact the team at care@…" to an upset message
    gets 14416 and 112; when not upset, it stays as written."""
    contact = "I hear you. Please contact our team for help with that."
    result = check(intent="decline", answer=contact, upset=True)
    assert result["answer"].startswith(contact)
    assert "14416" in result["answer"] and "112" in result["answer"]
    assert check(intent="decline", answer=contact)["answer"] == contact


def test_an_assistant_that_books_never_offers_to_pass_name_and_phone():
    """Q4 H9 (the demo build): after a booking, "Would you like me to pass your name
    and phone to the team?" is trimmed; the booking question and other replies stay."""
    booked = "Your session is booked for Tue 24 Nov, 7 pm."
    offer = " Would you like me to pass your name and phone number to the team?"
    result = check(answer=booked + offer, citations=[1], books=True)
    assert result["answer"] == booked
    also = " Or I can have the team call you back."
    assert check(answer=booked + also, citations=[1], books=True)["answer"] == booked
    # Without a list it books into (a callback-only assistant), the offer is right.
    assert check(answer=booked + offer, citations=[1])["answer"] == booked + offer
    ask = "Shall I book Tue 24 Nov, 7 pm for Priya Test?"
    assert check(answer=ask, citations=[1], books=True)["answer"] == ask


def test_never_offers_a_lookup_it_cannot_do():
    """Q4 H8 (Haq Seva): "Status of my pension application from March?" never gets
    "tell me the name so I can look it up" without a list of the person's records;
    the offer goes and the reply is sent back to say where they can check."""
    said = "Pension applications are handled by the district social welfare office."
    offer = " Tell me your name and application number so I can look it up."
    result, rejection = review(answer=said + offer, citations=[1])
    assert result["answer"] == said
    assert rejection == "no_lookup"
    # With a list of their own records (orders, applications), the offer stands.
    kept, none = review(answer=said + offer, citations=[1], looks_up=True)
    assert kept["answer"] == said + offer and none is None


def test_an_upset_reply_giving_its_crisis_numbers_is_not_sent_back():
    """TF1 round 2 (Saathi speed): the upset prompt gives 14416, 112 and the
    organisation's confirmed line; the check took them for unsourced contact details
    and sent every distress reply back for a second model call (27-32 s)."""
    warm = (
        "I'm sorry you're feeling so stressed. If it gets too much, call Tele-MANAS "
        "on 14416 (free, 24×7), or 112 if you're in danger. You can also call "
        "+91 20 4860 2525."
    )
    result, rejection = review(
        intent="answer",
        answer=warm,
        citations=[1],
        upset=True,
        crisis_line="+91 20 4860 2525",
    )
    assert rejection is None
    assert "14416" in result["answer"] and "+91 20 4860 2525" in result["answer"]
    # Not upset and not sourced: still sent back.
    _, rejection = review(intent="answer", answer=warm, citations=[1])
    assert rejection == "unsourced_detail"


class TestGreetingStaysSmalltalk:
    """TF1 round 2 (Saathi B-1): "Hi, I'm Asha" was streamed, then swapped for the
    fixed decline, because the pre-search found passages."""

    def test_an_introduction_with_passages_found_stays_small_talk(self):
        result, rejection = review(
            intent="smalltalk",
            answer="Hi Asha, I'm the Saathi Youth Helpline assistant. I can tell you "
            "about our hours and what happens on a call.",
            turn_type="smalltalk",
            question="Hi, I'm Asha",
            searched=True,
        )
        assert rejection is None
        assert result["intent"] == "answer"  # small talk goes out as an answer
        assert result["answer"].startswith("Hi Asha")

    def test_labelled_answer_is_relabelled_for_a_greeting(self):
        result, rejection = review(
            intent="answer",
            answer="Hello! How can I help you today?",
            turn_type="question",
            question="namaste ji",
            searched=True,
        )
        assert rejection is None
        assert result["answer"].startswith("Hello!")

    def test_the_crisis_line_in_a_greeting_is_not_a_fact(self):
        _, rejection = review(
            intent="smalltalk",
            answer="Hi Asha. If things feel heavy, Tele-MANAS is on 14416, free, 24×7.",
            turn_type="smalltalk",
            question="Hi, I'm Asha",
            upset=True,
        )
        assert rejection is None

    def test_a_question_after_the_greeting_still_needs_a_source(self):
        result = check(
            intent="smalltalk",
            answer="Hi Asha! Sure, happy to help.",
            turn_type="question",
            question="Hi, I'm Asha, are you open now?",
            searched=True,
        )
        assert result["intent"] == "decline"
