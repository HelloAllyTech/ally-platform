"""RX1 G3: no bot asks a person to type an ID number in chat. The base rule says so in
the prompt; the check removes a sentence that asks anyway, on every bot."""

from types import SimpleNamespace

import pytest

from app.core.agent_runtime.check.safety import (
    asks_for_id_number,
    enforce_no_id_requests,
)
from app.core.agent_runtime.schemas import AgentIntent


@pytest.mark.parametrize(
    "text",
    [
        "Please share your Aadhaar number so I can check.",
        "Could you type your PAN number here?",
        "Send me your passport number and date of birth.",
        "Kripya apna Aadhaar number bhejiye.",
        "Apna aadhar no. yahan likhiye",
        "कृपया अपना आधार नंबर भेजें।",
        "Please enter your bank account number below.",
        "What is your voter ID number?",
    ],
)
def test_a_request_for_an_id_number_is_recognised(text):
    assert asks_for_id_number(text)


@pytest.mark.parametrize(
    "text",
    [
        # Which document to bring: what the rule asks for.
        "For UDID, bring your Aadhaar card, a photo and the disability certificate.",
        "UDID ke liye Aadhaar card aur photo office le aaiye.",
        # Telling them not to type it.
        "Please don't share your Aadhaar number in this chat.",
        "अपना आधार नंबर यहाँ न भेजें, ऑफिस में दिखाएँ।",
        "Never type your PAN number here; show the card at the office.",
        "Our timings are 10 to 5.",
    ],
)
def test_naming_a_document_or_warning_is_not_a_request(text):
    assert not asks_for_id_number(text)


def _verdict(answer):
    return SimpleNamespace(
        answer=answer,
        intent=AgentIntent.ANSWER,
        citations=["c1"],
        model_declined=False,
        rejection=None,
        keeps_text=True,
    )


def test_the_asking_sentence_goes_and_the_rest_stays():
    verdict = _verdict(
        "For UDID, bring your Aadhaar card and a photo. Please share your Aadhaar "
        "number so I can check."
    )
    enforce_no_id_requests(verdict, SimpleNamespace())
    assert verdict.answer == "For UDID, bring your Aadhaar card and a photo."
    assert verdict.intent == AgentIntent.ANSWER


def test_a_reply_that_only_asks_declines():
    verdict = _verdict("Please share your Aadhaar number.")
    enforce_no_id_requests(verdict, SimpleNamespace())
    assert verdict.answer == ""
    assert verdict.intent == AgentIntent.DECLINE


def test_a_word_that_ends_in_pan_is_not_a_pan():
    assert not asks_for_id_number("Send us your Japan number plate photo.")
