"""SV3-11 (E-17): a fact's source never shows a tool's own name to the builder."""

from app.core.copilot_graph.tool_catalogue import CATALOGUE
from app.core.copilot_graph.understand import READ_LABELS


def test_every_look_tool_has_a_plain_source():
    looks = [name for name, spec in CATALOGUE.items() if spec.kind == "look"]
    missing = [name for name in looks if name not in READ_LABELS]
    assert missing == []


def test_no_source_label_is_a_tool_name():
    for tool, label in READ_LABELS.items():
        assert "_" not in label, (tool, label)
