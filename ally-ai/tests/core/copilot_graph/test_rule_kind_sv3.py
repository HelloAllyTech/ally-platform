"""SV3-43: a safety rule said with "never" is carded as a never rule."""

import pytest

from app.core.copilot_graph.understand import rule_kind_as_said


@pytest.mark.parametrize(
    "message",
    [
        "Add a safety rule: never when someone asks for a diagnosis; "
        "say we can book a session",
        "diagnosis ke baare mein kabhi nahi batana, bolo session book kar sakte hain",
        "निदान के बारे में कभी नहीं बताना",
    ],
)
def test_never_stays_never(message):
    assert rule_kind_as_said("always", message) == "never"


def test_always_and_other_kinds_unchanged():
    assert rule_kind_as_said("always", "always say our hours") == "always"
    assert (
        rule_kind_as_said("always", "never guess, always say you will check")
        == "always"
    )
    assert rule_kind_as_said("handover", "never mind, hand it over") == "handover"
    assert rule_kind_as_said("never", "always") == "never"
