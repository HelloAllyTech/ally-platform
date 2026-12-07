"""The gateway tool contract, shared with ally-be's agent gateway (chunk 14).

``evals/strategy-agent/contract/gateway-tools.json`` holds one schema per tool. The
fake gateway checks every input against it and every result it returns; ally-be's
tests read the same file. The schemas use a small JSON Schema subset, checked here
without a new dependency: type (one or a list), properties, required, items, enum,
minimum, maximum, additionalProperties.
"""

from __future__ import annotations

import json
import os
from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, List

_TYPES = {
    "object": dict,
    "array": list,
    "string": str,
    "boolean": bool,
    "null": type(None),
}


def eval_root() -> Path:
    """``evals/strategy-agent`` at the monorepo root (override: STRATEGY_EVAL_DIR)."""
    override = os.environ.get("STRATEGY_EVAL_DIR")
    if override:
        return Path(override)
    return Path(__file__).resolve().parents[4] / "evals" / "strategy-agent"


@lru_cache(maxsize=1)
def load_contract() -> Dict[str, Any]:
    with open(eval_root() / "contract" / "gateway-tools.json", encoding="utf-8") as f:
        return json.load(f)


def tool_names(kind: str | None = None) -> List[str]:
    tools = load_contract()["tools"]
    return [n for n, t in tools.items() if kind is None or t["kind"] == kind]


def _is_type(value: Any, name: str) -> bool:
    if name == "integer":
        return isinstance(value, int) and not isinstance(value, bool)
    if name == "number":
        return isinstance(value, (int, float)) and not isinstance(value, bool)
    expected = _TYPES.get(name)
    if expected is bool:
        return isinstance(value, bool)
    return expected is not None and isinstance(value, expected)


def validate(schema: Dict[str, Any], value: Any, path: str = "$") -> List[str]:
    """Every way ``value`` breaks ``schema``; empty when it fits."""
    errors: List[str] = []
    kinds = schema.get("type")
    if kinds is not None:
        names = kinds if isinstance(kinds, list) else [kinds]
        if not any(_is_type(value, n) for n in names):
            return [f"{path}: expected {'|'.join(names)}, got {type(value).__name__}"]
    if "enum" in schema and value not in schema["enum"]:
        errors.append(f"{path}: {value!r} is not one of {schema['enum']}")
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        if "minimum" in schema and value < schema["minimum"]:
            errors.append(f"{path}: below {schema['minimum']}")
        if "maximum" in schema and value > schema["maximum"]:
            errors.append(f"{path}: above {schema['maximum']}")
    if isinstance(value, dict):
        props = schema.get("properties", {})
        for key in schema.get("required", []):
            if key not in value:
                errors.append(f"{path}.{key}: required")
        for key, item in value.items():
            if key in props:
                errors.extend(validate(props[key], item, f"{path}.{key}"))
            elif schema.get("additionalProperties") is False:
                errors.append(f"{path}.{key}: not allowed")
    if isinstance(value, list) and "items" in schema:
        for i, item in enumerate(value):
            errors.extend(validate(schema["items"], item, f"{path}[{i}]"))
    return errors


def validate_input(tool: str, value: Any) -> List[str]:
    spec = load_contract()["tools"].get(tool)
    if spec is None:
        return [f"unknown tool {tool!r}"]
    return validate(spec["input"], value)


def validate_result(tool: str, value: Any) -> List[str]:
    """A result must be a refusal, a failure, or the tool's own output."""
    contract = load_contract()
    if isinstance(value, dict) and "refused" in value:
        return validate(contract["results"]["refusal"]["schema"], value)
    if isinstance(value, dict) and value.get("ok") is False:
        return validate(contract["results"]["failure"]["schema"], value)
    spec = contract["tools"].get(tool)
    if spec is None:
        return [f"unknown tool {tool!r}"]
    return validate(spec["output"], value)
