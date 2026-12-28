"""SV3-6 (E-32): the Copilot never publishes. Publishing a live bot's waiting
changes is only the owner's Publish button; asked to publish, it refuses (R-6)."""

from pathlib import Path

from app.core.copilot_graph.tool_catalogue import CATALOGUE, search
from app.core.copilot_graph.understand import RELEASE_TOOLS

PLAN = Path(__file__).parents[3] / "app/prompts/copilot_graph/plan.txt"


def test_no_publish_tool_in_the_catalogue():
    assert "publish_changes" not in CATALOGUE
    assert "publish_changes" not in RELEASE_TOOLS


def test_publish_words_offer_no_publishing_tool():
    for said in ("Publish it", "publish the changes", "लाइव करो", "live karo"):
        assert "publish_changes" not in search(said, CATALOGUE.keys())


def test_plan_rule_refuses_publishing():
    text = PLAN.read_text()
    assert "publish_changes" not in text
    rule = text[text.index("38. RELEASES:") : text.index("ACTIONS\n")]
    assert 'refuse with\n    "publish"' in rule


def test_open_access_has_its_own_refusal():
    """SV3-5 (E-11): 'anyone with the link' is not publishing; it points to Share."""
    from app.core.copilot_graph.understand import REFUSAL_TEXTS

    assert REFUSAL_TEXTS["open_access"] == "R-14"
    rule = PLAN.read_text()
    assert 'Never open it to anyone with the link: refuse "open_access"' in rule


def test_a_check_request_offers_check_changes():
    """SV3-5 (E-14): asking to check the waiting changes (Hinglish too) offers it."""
    for said in (
        "What would change?",
        "Jo 3 badlav live hone ka intezaar kar rahe hain. "
        "Unhe check karo, phir publish karna hai.",
        "kya badlega",
    ):
        assert "check_changes" in search(said, CATALOGUE.keys()), said
