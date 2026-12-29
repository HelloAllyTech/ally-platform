"""SV3-17 (E-22): ally-be names the language of each message, and the agent's
prompt says to reply in it: Marathi in Marathi (not Hindi), English in English."""

from app.core.agent_runtime.prompt import reply_language_line
from app.schemas.agent_runtime import AgentRunRequest


def test_marathi_is_named_as_marathi_not_hindi():
    line = reply_language_line("mr")
    assert "Marathi" in line and "not Hindi" in line


def test_hinglish_and_english():
    assert "Latin letters" in reply_language_line("hi-Latn")
    assert "in English" in reply_language_line("en")


def test_unknown_or_missing_changes_nothing():
    assert reply_language_line("") == ""
    assert reply_language_line("xx") == ""


def test_the_request_carries_it_to_the_bot():
    fields = AgentRunRequest.model_fields
    assert "reply_language" in fields
