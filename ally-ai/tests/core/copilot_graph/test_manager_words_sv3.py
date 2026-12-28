"""SV3-31/32 (E-30, E-30b): "how is the bot doing?" in Marathi found no tool, and
"what couldn't it answer?" had no tool that lists the questions."""

from app.core.copilot_graph.tool_catalogue import CATALOGUE
from app.core.copilot_graph.understand import READ_LABELS


def test_how_is_it_doing_finds_my_bots_in_four_languages():
    words = CATALOGUE["my_bots"].words
    for w in ("how is the bot", "kaisa chal", "कैसा चल", "कसा चालला"):
        assert w in words


def test_unanswered_questions_is_a_look_tool_with_indian_words():
    spec = CATALOGUE["unanswered_questions"]
    assert spec.kind == "look"
    for w in ("unanswered", "jawab nahi", "जवाब नहीं", "उत्तर नाही"):
        assert w in spec.words
    assert READ_LABELS["unanswered_questions"]
