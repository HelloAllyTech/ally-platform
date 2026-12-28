"""S-77: every part a tool's arguments declare reaches the tool.

`ToolArgs.as_dict` copied only the keys on its own lists, so parts added to the model
later (test_bot's tier, yes and language; add_source's url; the shelf's rows and
words) were dropped on the way to the gateway, and a test run could never start.
"""

from typing import Any, List, Optional, Union, get_args, get_origin

from app.core.copilot_graph.understand import ToolArgs


def _sample(annotation: Any) -> Any:
    """A set, non-empty value of the field's type."""
    args = [a for a in get_args(annotation) if a is not type(None)]
    inner = args[0] if get_origin(annotation) is Union and args else annotation
    origin = get_origin(inner)
    if origin in (list, List):
        return ["x"]
    if origin is not None and get_args(inner):  # Literal[...]
        return get_args(inner)[0]
    if inner is bool:
        return True
    if inner is int:
        return 2
    if inner is float:
        return 1.5
    return "x"


def test_every_declared_part_reaches_the_tool():
    lost = []
    for name, field in ToolArgs.model_fields.items():
        args = ToolArgs(**{name: _sample(field.annotation)})
        if name not in args.as_dict():
            lost.append(name)
    assert lost == []


def test_test_bot_gets_its_tier_yes_and_language():
    args = ToolArgs(tier="standard", yes=True, language="hi").as_dict()
    assert args == {"tier": "standard", "yes": True, "language": "hi"}


def test_no_is_an_answer_too():
    assert ToolArgs(yes=False).as_dict() == {"yes": False}


def test_unset_parts_stay_out():
    empty: Optional[dict] = ToolArgs().as_dict()
    assert empty == {}
