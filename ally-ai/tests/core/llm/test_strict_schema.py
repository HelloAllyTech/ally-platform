"""RO1 A (M12-2): every structured-output schema the app sends has a strict form.

Strict structured output (OpenAI's, and OpenRouter's for OpenAI's and Azure's
providers) refused our schemas with a 400 on the whole call. `strict_json_schema`
converts any job schema; this guard finds every schema the code sends, through
`generate_structured` and the helpers that forward a `schema` to it, and checks the
converted form against strict mode's rules. A new job with a schema strict mode
can't take fails here, not in production.
"""

from __future__ import annotations

import ast
import importlib
import pathlib
from enum import Enum
from typing import Dict, List, Optional, Set, Tuple

import pytest
from pydantic import BaseModel, Field

from app.core.llm.strict_schema import (
    StrictSchemaError,
    restore_nulls,
    strict_json_schema,
    strict_problems,
)

APP = pathlib.Path(__file__).resolve().parents[3] / "app"
ENTRY = "generate_structured"


def _module_of(path: pathlib.Path) -> str:
    return ".".join(path.relative_to(APP.parent).with_suffix("").parts)


def _func_name(call: ast.Call) -> Optional[str]:
    f = call.func
    return (
        f.id
        if isinstance(f, ast.Name)
        else f.attr if isinstance(f, ast.Attribute) else None
    )


def _schema_arg(call: ast.Call, index: Optional[int], name: str) -> Optional[ast.expr]:
    for kw in call.keywords:
        if kw.arg == name:
            return kw.value
    if index is not None and index < len(call.args):
        return call.args[index]
    return None


def _enclosing(node: ast.AST, parents: Dict[ast.AST, ast.AST]):
    while node in parents:
        node = parents[node]
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            return node
    return None


def _imports(tree: ast.Module, owner: str, func: str) -> bool:
    return any(
        isinstance(node, ast.ImportFrom)
        and node.module == owner
        and any(alias.name == func for alias in node.names)
        for node in ast.walk(tree)
    )


def _structured_schemas() -> Tuple[Set[Tuple[str, str]], Set[str]]:
    """(module, class name) of every schema sent, and the call sites it couldn't
    follow. Follows a `schema` parameter up through forwarding helpers."""
    trees: Dict[str, ast.Module] = {}
    parents: Dict[ast.AST, ast.AST] = {}
    for path in APP.rglob("*.py"):
        tree = ast.parse(path.read_text(), str(path))
        trees[_module_of(path)] = tree
        for node in ast.walk(tree):
            for child in ast.iter_child_nodes(node):
                parents[child] = node

    found: Set[Tuple[str, str]] = set()
    unfollowed: Set[str] = set()
    # (module, function, parameter, positional index) whose `schema` reaches the entry.
    targets: List[Tuple[Optional[str], str, str, Optional[int]]] = [
        (None, ENTRY, "schema", None)
    ]
    done: Set[Tuple[Optional[str], str]] = set()
    while targets:
        owner, func, param, index = targets.pop()
        if (owner, func) in done:
            continue
        done.add((owner, func))
        for module, tree in trees.items():
            if module == "app.core.llm.dispatch":
                continue
            # A helper is followed in its own module and where it's imported from there.
            if owner and module != owner and not _imports(tree, owner, func):
                continue
            for outer in ast.walk(tree):
                if not isinstance(outer, ast.Call) or _func_name(outer) != func:
                    continue
                call = outer
                fn = _enclosing(call, parents)
                arg = _schema_arg(call, index, param)
                where = f"{module}:{call.lineno}"
                if isinstance(arg, ast.Attribute) and isinstance(arg.value, ast.Name):
                    found.add((module, f"{arg.value.id}.{arg.attr}"))
                elif isinstance(arg, ast.Name):
                    params = (
                        [a.arg for a in fn.args.args + fn.args.kwonlyargs] if fn else []
                    )
                    if arg.id in params:
                        positional = [
                            a.arg for a in fn.args.args if a.arg not in ("self", "cls")
                        ]
                        targets.append(
                            (
                                module,
                                fn.name,
                                arg.id,
                                (
                                    positional.index(arg.id)
                                    if arg.id in positional
                                    else None
                                ),
                            )
                        )
                    else:
                        found.add((module, arg.id))
                elif arg is not None and not (
                    isinstance(arg, ast.Call) and _func_name(arg) == "step_schema"
                ):
                    unfollowed.add(where)
    return found, unfollowed


def _resolve(module: str, name: str) -> Optional[type]:
    """The class a call site names, from the module or a local `from … import`."""
    value = importlib.import_module(module)
    for part in name.split("."):
        value = getattr(value, part, None)
    if value is None and "." not in name:
        path = APP.parent.joinpath(*module.split(".")).with_suffix(".py")
        for node in ast.walk(ast.parse(path.read_text())):
            if (
                isinstance(node, ast.ImportFrom)
                and node.module
                and any(alias.name == name for alias in node.names)
            ):
                value = getattr(importlib.import_module(node.module), name, None)
                break
    return value if isinstance(value, type) and issubclass(value, BaseModel) else None


def _agent_steps() -> List[type]:
    """The agent's step schemas (built per bot), in every shape they take."""
    from app.core.agent_runtime.schemas import step_schema
    from app.core.agent_runtime.tools import REGISTRY
    from app.core.agent_runtime.tools.lists import list_tools
    from tests.core.agent_runtime.test_list_tools import CREATE_APPOINTMENTS, FIND_SLOTS

    tools = list(REGISTRY.values()) + list_tools([FIND_SLOTS, CREATE_APPOINTMENTS])
    shapes = []
    for reply in (True, False):
        for remember in (None, "memory", "name", "memory_and_name"):
            for session in (None, "session", "session_render"):
                shapes.append(
                    step_schema(
                        tools,
                        reply=reply,
                        remember=remember,
                        session=session,
                        rule_decline=True,
                    )
                )
    shapes.append(step_schema([]))
    return shapes


def _all_schemas() -> Dict[str, type]:
    found, unfollowed = _structured_schemas()
    assert not unfollowed, (
        "A structured call whose schema this guard can't follow; pass a schema class "
        f"by name or extend the guard: {sorted(unfollowed)}"
    )
    out: Dict[str, type] = {}
    missing = []
    for module, name in sorted(found):
        cls = _resolve(module, name)
        if cls is None:
            missing.append(f"{module}.{name}")
        else:
            out[f"{cls.__module__}.{cls.__qualname__}"] = cls
    assert not missing, f"Schemas named at a call site but not found: {missing}"
    for i, cls in enumerate(_agent_steps()):
        out[f"agent_step[{i}]"] = cls
    return out


def test_the_guard_finds_the_schemas_we_know_of():
    names = set(_all_schemas())
    assert len(names) >= 30
    assert any(n.endswith("CrisisVerdict") for n in names)
    assert any(n.endswith("RiskDescription") for n in names)
    assert any(n.startswith("agent_step") for n in names)


def test_every_structured_schema_has_a_strict_form():
    failures = {}
    for name, cls in _all_schemas().items():
        try:
            problems = strict_problems(strict_json_schema(cls.model_json_schema()))
        except StrictSchemaError as error:
            problems = [str(error)]
        if problems:
            failures[name] = problems
    assert not failures, failures


def test_every_defaulted_schema_still_validates_through_the_nulls_strict_allows():
    """A field the model leaves null comes back as its default, as before."""
    for name, cls in _all_schemas().items():
        try:
            default = cls()
        except Exception:
            continue  # it has required fields; nothing to default
        original = cls.model_json_schema()
        required = set(original.get("required") or [])
        nulls = {k: None for k in default.model_dump(mode="json") if k not in required}
        assert cls.model_validate(restore_nulls(nulls, original)) == default, name


# ── the function itself ─────────────────────────────────────────────


class Mood(str, Enum):
    CALM = "calm"
    UPSET = "upset"


class Inner(BaseModel):
    note: str = Field("", max_length=50)


class Sample(BaseModel):
    answer: str
    mood: Mood = Mood.CALM
    score: int = Field(0, ge=0, le=5)
    tags: List[str] = Field(default_factory=list)
    inner: Inner = Field(default_factory=Inner, description="Nested.")
    maybe: Optional[str] = None


def test_makes_every_object_closed_and_every_property_required():
    out = strict_json_schema(Sample.model_json_schema())
    assert out["additionalProperties"] is False
    assert set(out["required"]) == set(Sample.model_fields)
    assert strict_problems(out) == []
    assert out["$defs"]["Inner"]["additionalProperties"] is False


def test_makes_optional_fields_nullable_and_keeps_bounds_as_words():
    out = strict_json_schema(Sample.model_json_schema())
    score = out["properties"]["score"]
    assert {"type": "null"} in score["anyOf"]
    assert "at least 0" in score["description"] and "at most 5" in score["description"]
    assert "default" not in str(out)
    # Required stays as it was.
    assert out["properties"]["answer"] == {"title": "Answer", "type": "string"}


def test_leaves_the_input_alone():
    schema = Sample.model_json_schema()
    before = repr(schema)
    strict_json_schema(schema)
    assert repr(schema) == before


def test_refuses_a_free_form_map():
    class Bag(BaseModel):
        things: Dict[str, int] = Field(default_factory=dict)

    with pytest.raises(StrictSchemaError):
        strict_json_schema(Bag.model_json_schema())


def test_restore_nulls_brings_back_defaults_and_keeps_real_nulls():
    original = Sample.model_json_schema()
    data = {
        "answer": "hi",
        "mood": None,
        "score": None,
        "tags": None,
        "inner": {"note": None},
        "maybe": None,
    }
    parsed = Sample.model_validate(restore_nulls(data, original))
    assert parsed == Sample(answer="hi")
    assert parsed.maybe is None


# ── the request: strict on every OpenAI-format path ──────────────────


class Step(BaseModel):
    answer: str = ""
    language: str = "en"


@pytest.mark.asyncio
@pytest.mark.parametrize("routed", [False, True])
async def test_the_request_sends_the_strict_form_direct_and_routed(routed):
    from app.core.llm import dispatch
    from tests.core.llm import test_model_router as routing

    answer = routing.response('{"answer": "hi", "language": null}', provider="Azure")
    _, _, openai, openrouter = await routing.run(
        routing.AGENT_STEP,
        openai=routing.client(answer),
        openrouter=routing.client(answer),
        the_ticket=routing.ticket() if routed else None,
    )
    used = openrouter if routed else openai
    fmt = used.chat.completions.create.await_args.kwargs["response_format"]
    assert fmt["json_schema"]["strict"] is True
    assert strict_problems(fmt["json_schema"]["schema"]) == []
    dispatch.reset_clients()


@pytest.mark.asyncio
async def test_a_null_the_strict_form_allowed_comes_back_as_the_default():
    from app.core.llm import dispatch
    from tests.core.llm import test_model_router as routing

    a, b, c = routing.keys(router_on=False)
    with (
        a,
        b,
        c,
        patch_openai(
            routing.client(routing.response('{"answer": "hi", "language": null}'))
        ),
    ):
        parsed, _ = await dispatch.generate_structured(
            schema=Step, prompt="q", provider="openai", model="gpt-5.4-mini"
        )
    assert parsed == Step(answer="hi", language="en")


def patch_openai(client):
    from unittest.mock import patch

    from app.core.llm import dispatch

    return patch.object(dispatch, "_get_openai_client", return_value=client)
