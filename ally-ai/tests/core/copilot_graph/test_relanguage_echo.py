"""A rewrite that carried the prompt's JSON instruction along loses it (AF1 Part D)."""

from app.core.copilot_graph.planner import _without_echo

QUESTION = "त्याने कोणत्या भाषेत उत्तर द्यावे?"
ECHO = 'JSON मध्ये उत्तर द्या: {"text": "..."}'


def test_echo_on_the_same_line_is_dropped():
    assert _without_echo(f"{QUESTION} {ECHO}") == QUESTION


def test_echo_on_its_own_line_is_dropped():
    assert _without_echo(f"{QUESTION}\n{ECHO}") == QUESTION


def test_plain_text_is_kept():
    assert _without_echo("Open 9 to 5. Bring {your card}.") == (
        "Open 9 to 5. Bring {your card}."
    )
