"""SV3-20/22 (E-25, E-6): the Copilot can make a list whose entries are a person's,
and "seats" finds the rule tool."""

from app.core.copilot_graph.tool_catalogue import CATALOGUE
from app.core.copilot_graph.understand import LIST_ARG_KEYS, ToolArgs


def _spec(name):
    return CATALOGUE[name]


def test_create_list_takes_person():
    assert "person" in LIST_ARG_KEYS
    assert ToolArgs(person=True).person is True
    assert '"person": true' in _spec("create_list").line


def test_seats_finds_the_rule_tool():
    assert "seats" in _spec("set_list_rule").words
    assert "N seats" in _spec("set_list_rule").line
