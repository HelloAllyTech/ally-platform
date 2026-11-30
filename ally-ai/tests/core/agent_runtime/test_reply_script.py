"""UX2 (§8): Devanagari in, Devanagari out (27 Nov review: Hinglish came back)."""

from tests.core.agent_runtime.test_agent_check import review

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
