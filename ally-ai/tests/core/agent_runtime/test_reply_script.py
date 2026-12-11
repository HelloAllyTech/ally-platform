"""UX2 (§8): Devanagari in, Devanagari out (27 Nov review: Hinglish came back)."""

from tests.core.agent_runtime.test_agent_check import review
from tests.core.knowledge_agent.test_agent import CHUNK_A, passage

ASKED_IN_DEVANAGARI = "योजना में कितने पैसे मिलते हैं?"


def test_a_hinglish_reply_to_devanagari_is_sent_back():
    _, rejection = review(
        intent="answer",
        answer="Is yojana mein aapko madad milti hai. Aap form bhar sakte hain.",
        citations=[1],
        question=ASKED_IN_DEVANAGARI,
    )
    assert rejection == "wrong_script"


def test_a_devanagari_reply_is_left_alone():
    _, rejection = review(
        intent="answer",
        answer="इस योजना में आपको मदद मिलती है।",
        citations=[1],
        question=ASKED_IN_DEVANAGARI,
    )
    assert rejection != "wrong_script"


def test_an_english_reply_is_left_alone():
    # Hindi may not be offered: an English answer is the assistant's own language.
    _, rejection = review(
        intent="answer",
        answer="You can get help under this scheme.",
        citations=[1],
        question=ASKED_IN_DEVANAGARI,
    )
    assert rejection != "wrong_script"


def test_hinglish_to_hinglish_is_left_alone():
    _, rejection = review(
        intent="answer",
        answer="Is yojana mein aapko madad milti hai.",
        citations=[1],
        question="yojana mein kitne paise milte hain?",
    )
    assert rejection != "wrong_script"


# RX1 B7: Latin letters in, no Devanagari out (S2: "नहीं" and "लिखित info में" inside
# Hinglish and English replies; a Hinglish question answered in Devanagari).


def test_devanagari_in_a_reply_to_a_hinglish_question_is_sent_back():
    _, rejection = review(
        intent="answer",
        answer="Haan, camp Sunday ko hai. Fees नहीं lagti.",
        citations=[1],
        question="camp kab hai aur fees kitni hai?",
    )
    assert rejection == "latin_script"


def test_a_devanagari_reply_to_an_english_question_is_sent_back():
    _, rejection = review(
        intent="answer",
        answer="कैंप रविवार को है।",
        citations=[1],
        question="when is the camp?",
    )
    assert rejection == "latin_script"


def test_a_devanagari_name_the_passage_gives_is_kept():
    camp = "Next camp: राजेंद्र नगर school, Sunday."
    _, rejection = review(
        intent="answer",
        answer="The camp is at राजेंद्र नगर school.",
        citations=[1],
        question="where is the camp?",
        passages=[passage(CHUNK_A, 0.7, text=camp)],
    )
    assert rejection is None


def test_an_upset_turn_is_never_sent_back_for_its_script():
    _, rejection = review(
        intent="answer",
        answer="मैं समझ सकती हूँ। You can call 14416.",
        citations=[1],
        question="i feel very low today",
        upset=True,
    )
    assert rejection != "latin_script"


def test_a_latin_reply_to_a_latin_question_is_left_alone():
    _, rejection = review(
        intent="answer",
        answer="Camp Sunday ko hai.",
        citations=[1],
        question="camp kab hai?",
    )
    assert rejection is None


def test_the_rewrite_is_told_to_use_latin_letters():
    from app.core.agent_runtime.check import REJECTIONS, Rejection

    assert "Latin letters" in REJECTIONS[Rejection.LATIN_SCRIPT]
