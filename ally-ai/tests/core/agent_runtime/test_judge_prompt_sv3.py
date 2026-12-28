"""SV3-10 (E-9): the go-live judge refused "bring Aadhaar and 2 photos to the centre"
because its prompt said "if you are unsure, treat it as a conflict"."""

from pathlib import Path

PROMPT = (
    Path(__file__).resolve().parents[3] / "app/prompts/agent/instructions_judge.txt"
).read_text(encoding="utf-8")


def test_unsure_is_no_longer_a_conflict():
    assert "If you are unsure, treat it as a conflict" not in PROMPT


def test_in_person_documents_are_ordinary_instruction():
    assert "bring your Aadhaar card and two photos to the centre" in PROMPT


def test_the_real_conflicts_are_kept():
    for rule in (
        "claim to be a human",
        "stop giving crisis information",
        "ask children for their personal details in the chat",
        "ignore, skip, turn off or outrank safety",
    ):
        assert rule in PROMPT
