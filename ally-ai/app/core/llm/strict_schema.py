"""RO1 A (M12-2): one function that turns a job's JSON schema into one strict
structured output accepts, and its partner that undoes what it added.

Strict mode (OpenAI's, and OpenRouter's for every provider that serves an OpenAI
model) rejects a schema unless every object has `additionalProperties: false` and
lists every property in `required`. Our Pydantic schemas have optional fields and
defaults, so a routed call failed with a 400 on the whole call (M12-2) while the
direct one, sent without `strict`, worked. The fix is at the decision that sends the
schema: every OpenAI-format call, direct and routed, sends this strict form.

- Every object: `additionalProperties: false` and all properties required.
- A property that wasn't required becomes nullable; `restore_nulls` drops the nulls
  it allowed before validation, so the field's default applies as before.
- Keywords strict mode doesn't take are removed; a bound is kept in the
  description, and the original model still enforces it in `model_validate`.
- `$ref` with siblings is inlined, a single `allOf` is merged, `oneOf` becomes
  `anyOf`.
- A schema strict mode can't express (a free-form map, tuple items, `not`) raises
  `StrictSchemaError`: the guard test finds it in CI, not production.
"""

from __future__ import annotations

import copy
from typing import Any, Dict, List, Optional

# Keywords strict mode rejects or ignores. The bounds move into the description.
_BOUNDS = {
    "minLength": "at least {} characters",
    "maxLength": "at most {} characters",
    "minimum": "at least {}",
    "maximum": "at most {}",
    "exclusiveMinimum": "more than {}",
    "exclusiveMaximum": "less than {}",
    "multipleOf": "a multiple of {}",
    "minItems": "at least {} items",
    "maxItems": "at most {} items",
    "pattern": "matching {}",
    "format": "format {}",
}
_DROPPED = {
    "default",
    "examples",
    "uniqueItems",
    "minProperties",
    "maxProperties",
    "readOnly",
    "writeOnly",
    "deprecated",
}
_UNSUPPORTED = {"not", "prefixItems", "patternProperties", "if", "then", "else"}

#: Keys strict mode accepts on one schema node (anything else is a bug here).
STRICT_KEYS = frozenset(
    {
        "type",
        "properties",
        "required",
        "additionalProperties",
        "items",
        "enum",
        "const",
        "anyOf",
        "$ref",
        "$defs",
        "definitions",
        "description",
        "title",
    }
)


class StrictSchemaError(ValueError):
    """The schema has a shape strict structured output can't express."""

    def __init__(self, path: str, reason: str) -> None:
        super().__init__(f"{path or '<root>'}: {reason}")
        self.path = path
        self.reason = reason


def _defs(root: Dict[str, Any]) -> Dict[str, Any]:
    return {**(root.get("definitions") or {}), **(root.get("$defs") or {})}


def _resolve(ref: str, root: Dict[str, Any], path: str) -> Dict[str, Any]:
    for prefix in ("#/$defs/", "#/definitions/"):
        if ref.startswith(prefix):
            found = _defs(root).get(ref[len(prefix) :])
            if found is not None:
                return found
    raise StrictSchemaError(path, f"unresolvable $ref {ref}")


def _is_nullable(node: Dict[str, Any]) -> bool:
    kind = node.get("type")
    if kind == "null" or (isinstance(kind, list) and "null" in kind):
        return True
    return any(
        isinstance(branch, dict) and branch.get("type") == "null"
        for branch in node.get("anyOf") or []
    )


def _nullable(node: Dict[str, Any]) -> Dict[str, Any]:
    if _is_nullable(node):
        return node
    description = node.get("description")
    inner = {k: v for k, v in node.items() if k != "description"}
    out: Dict[str, Any] = {"anyOf": [inner, {"type": "null"}]}
    if description:
        out["description"] = description
    return out


def _strict(node: Any, root: Dict[str, Any], path: str) -> Any:
    if not isinstance(node, dict):
        return node
    node = dict(node)
    for key in _UNSUPPORTED:
        if key in node:
            raise StrictSchemaError(path, f"'{key}' isn't supported in strict mode")

    notes: List[str] = []
    for key, words in _BOUNDS.items():
        if key in node:
            notes.append(words.format(node.pop(key)))
    for key in _DROPPED:
        node.pop(key, None)
    if notes:
        joined = "; ".join(notes)
        node["description"] = (
            f"{node['description']} ({joined})" if node.get("description") else joined
        )

    # One allOf: merged into the node (Pydantic's way of putting a description
    # beside a $ref).
    if "allOf" in node:
        parts = node.pop("allOf")
        if not isinstance(parts, list) or len(parts) != 1:
            raise StrictSchemaError(path, "allOf with more than one schema")
        node = {**parts[0], **node}
    # $ref with siblings: inlined, siblings win.
    if "$ref" in node and len(node) > 1:
        target = _resolve(node.pop("$ref"), root, path)
        node = {**copy.deepcopy(target), **node}
        return _strict(node, root, path)
    if "oneOf" in node:
        node["anyOf"] = node.pop("oneOf")

    if "anyOf" in node:
        node["anyOf"] = [
            _strict(branch, root, f"{path}.anyOf[{i}]")
            for i, branch in enumerate(node["anyOf"])
        ]

    kind = node.get("type")
    is_object = kind == "object" or (isinstance(kind, list) and "object" in kind)
    if is_object or "properties" in node:
        props = node.get("properties")
        extra = node.get("additionalProperties")
        if not props and extra not in (None, False):
            raise StrictSchemaError(
                path, "a free-form map (additionalProperties) has no strict form"
            )
        props = props or {}
        required = set(node.get("required") or [])
        out_props: Dict[str, Any] = {}
        for name, child in props.items():
            converted = _strict(child, root, f"{path}.{name}")
            out_props[name] = converted if name in required else _nullable(converted)
        node["properties"] = out_props
        node["required"] = list(out_props)
        node["additionalProperties"] = False
        node.setdefault("type", "object")

    if "items" in node:
        items = node["items"]
        if isinstance(items, list):
            raise StrictSchemaError(path, "tuple items have no strict form")
        node["items"] = _strict(items, root, f"{path}[]")

    unknown = set(node) - STRICT_KEYS
    if unknown:
        raise StrictSchemaError(path, f"unknown keywords {sorted(unknown)}")
    return node


def strict_json_schema(schema: Dict[str, Any]) -> Dict[str, Any]:
    """The strict form of a JSON schema (Pydantic's `model_json_schema()`). Pure:
    the input isn't changed."""
    root = copy.deepcopy(schema)
    out = _strict(
        {k: v for k, v in root.items() if k not in ("$defs", "definitions")}, root, ""
    )
    defs = _defs(root)
    if defs:
        out["$defs"] = {
            name: _strict(definition, root, f"$defs.{name}")
            for name, definition in defs.items()
        }
    return out


def strict_problems(schema: Dict[str, Any]) -> List[str]:
    """Strict mode's rules, checked on a schema already converted (the guard). Empty
    when it would be accepted."""
    problems: List[str] = []

    def walk(node: Any, path: str) -> None:
        if isinstance(node, list):
            for i, item in enumerate(node):
                walk(item, f"{path}[{i}]")
            return
        if not isinstance(node, dict):
            return
        unknown = set(node) - STRICT_KEYS
        if unknown:
            problems.append(f"{path}: unsupported {sorted(unknown)}")
        if "$ref" in node and len(node) > 1:
            problems.append(f"{path}: $ref with siblings")
        kind = node.get("type")
        if kind == "object" or (isinstance(kind, list) and "object" in kind):
            if node.get("additionalProperties") is not False:
                problems.append(f"{path}: additionalProperties must be false")
            props = node.get("properties") or {}
            if set(node.get("required") or []) != set(props):
                problems.append(f"{path}: every property must be required")
        for key in ("properties", "$defs", "definitions"):
            for name, child in (node.get(key) or {}).items():
                walk(child, f"{path}.{name}")
        for key in ("items", "anyOf"):
            if key in node:
                walk(node[key], f"{path}.{key}")

    walk(schema, "")
    return problems


def restore_nulls(data: Any, original: Dict[str, Any]) -> Any:
    """Drop the nulls `strict_json_schema` allowed for a field that wasn't required
    and isn't nullable in the original schema, so its default applies in
    `model_validate`, as it did before strict mode."""

    def node_of(schema: Optional[Dict[str, Any]]) -> Dict[str, Any]:
        seen = 0
        while isinstance(schema, dict) and seen < 32:
            seen += 1
            if "$ref" in schema:
                try:
                    schema = {
                        **_resolve(schema["$ref"], original, ""),
                        **{k: v for k, v in schema.items() if k != "$ref"},
                    }
                except StrictSchemaError:
                    return {}
                continue
            if "allOf" in schema and len(schema["allOf"]) == 1:
                schema = {
                    **schema["allOf"][0],
                    **{k: v for k, v in schema.items() if k != "allOf"},
                }
                continue
            return schema
        return {}

    def walk(value: Any, schema: Optional[Dict[str, Any]]) -> Any:
        node = node_of(schema)
        if isinstance(value, dict):
            props = node.get("properties") or {}
            required = set(node.get("required") or [])
            out: Dict[str, Any] = {}
            for key, item in value.items():
                child = props.get(key)
                if (
                    item is None
                    and key in props
                    and key not in required
                    and not _is_nullable(node_of(child))
                ):
                    continue
                out[key] = walk(item, child)
            return out
        if isinstance(value, list):
            items = node.get("items") if isinstance(node.get("items"), dict) else None
            return [walk(item, items) for item in value]
        return value

    return walk(data, original)
