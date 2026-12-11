"""RX1 B7: the agent's default prompt on reply language and script.

S2 and 10 Dec #18: Devanagari words inside Hinglish replies, and the masculine first
person ("sakta hoon", "सकता हूँ") its own examples taught.
"""

from pathlib import Path

SYSTEM = (
    Path(__file__).resolve().parents[3] / "app" / "prompts" / "agent" / "system.txt"
).read_text(encoding="utf-8")


def test_its_examples_use_no_gendered_first_person():
    for gendered in ("sakta hoon", "sakti hoon", "सकता हूँ", "सकती हूँ"):
        assert gendered not in SYSTEM


def test_it_says_one_script_per_reply_and_the_latest_message_decides():
    assert "no Devanagari word in a reply written in Latin letters" in SYSTEM
    assert "their latest message" in SYSTEM


def test_it_never_links_facts_the_passages_dont_link():
    # RX1 B5 (te1 N9): "the next camp is… For Ayushman card, bring…" read as
    # the camp doing it.
    assert "Don't link two facts the passages don't link" in SYSTEM
    assert "helps most with what they asked, if a passage gives one" in SYSTEM


def test_its_search_queries_name_what_they_are_about():
    # RX1 B6: "Do I have to pay any fee?" 0.24 as written, 0.59 naming the organisation.
    from app.core.agent_runtime.tools.search_knowledge import SearchKnowledgeInput

    assert "names what it is about" in SYSTEM
    description = SearchKnowledgeInput.model_fields["query"].description
    assert "names what it is about" in description
