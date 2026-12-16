"""Describe one roleplay as the Build tab shows it while the builder writes it.

``python -m app.core.roleplay_lab.devtools.describe LAB-015 --out FILE`` writes,
as JSON, what a person designing the roleplay wants to see take shape: who the
character is (the manifest's title, summary and brief, and the persona), the
focus skills, what they keep back (every ``Gate`` the package defines) and the
twists (every ``Curveball``), the agents, and the test situations with their
latest results. Read-only, no model calls.

It runs inside a build's own copy of the service, so it reads exactly what the
builder wrote. A roleplay is code and may be shaped in its own way: whatever
cannot be read is left out and named in ``problems``, never guessed.
"""

from __future__ import annotations

import argparse
import importlib
import json
import pkgutil
from pathlib import Path
from typing import Any, Dict, Iterator, List, Optional, Sequence, Type

PERSONA_FILE = "persona.md"


def _found(module: Any, kind: type) -> Iterator[Any]:
    """Every ``kind`` a module holds, alone or in a tuple or list."""
    for value in vars(module).values():
        items = value if isinstance(value, (tuple, list)) else (value,)
        for item in items:
            if isinstance(item, kind):
                yield item


def _modules(package: str, folder: Path, problems: List[str]) -> List[Any]:
    found = []
    for info in pkgutil.iter_modules([str(folder)]):
        try:
            found.append(importlib.import_module(f"{package}.{info.name}"))
        except Exception as error:  # noqa: BLE001 - name it and read the rest
            problems.append(f"{info.name}.py does not load yet: {error}")
    return found


def _unique(items: Sequence[Any]) -> List[Any]:
    seen, out = set(), []
    for item in items:
        key = getattr(item, "key", None) or id(item)
        if key not in seen:
            seen.add(key)
            out.append(item)
    return out


def describe(roleplay_cls: Type[Any]) -> Dict[str, Any]:
    from app.ingredients import cases
    from app.ingredients.curveballs import Curveball
    from app.ingredients.inner_state import Gate

    problems: List[str] = []
    manifest = roleplay_cls.manifest
    folder = cases.package_dir(roleplay_cls)
    package = roleplay_cls.__module__.rsplit(".", 1)[0]
    modules = _modules(package, folder, problems)

    out: Dict[str, Any] = {
        "code": manifest.code,
        "id": manifest.id,
        "version": manifest.version,
        "title": manifest.title,
        "summary": manifest.summary,
        "brief": getattr(manifest, "brief", None),
        "setting": getattr(manifest, "setting", None),
        "languages": list(getattr(manifest, "languages", []) or []),
        "cast": [dict(member) for member in manifest.model_dump().get("cast") or []],
    }
    persona = folder / PERSONA_FILE
    out["story"] = persona.read_text(encoding="utf-8") if persona.exists() else None
    try:
        out["focusSkills"] = [
            {"code": s["code"], "name": s["name"], "definition": s["definition"]}
            for s in cases.focus_summary(manifest)
        ]
    except Exception as error:  # noqa: BLE001
        out["focusSkills"] = []
        problems.append(f"focus skills: {error}")

    gates = _unique([g for m in modules for g in _found(m, Gate)])
    out["secrets"] = [
        {"title": g.title, "unlocksAt": g.unlocks_at, "content": g.content}
        for g in sorted(gates, key=lambda g: g.unlocks_at)
    ]
    balls = _unique([b for m in modules for b in _found(m, Curveball)])
    out["twists"] = [
        {
            "title": b.title,
            "thought": b.thought,
            "afterTurn": b.after_turn,
            "atStage": b.at_stage,
        }
        for b in balls
    ]
    try:
        tests = cases.summary(roleplay_cls)
        out["tests"] = [
            {
                "id": item["id"],
                "title": item["title"],
                "standard": bool(item.get("standard")),
                "safety": bool(item.get("safety")),
                "result": (
                    {k: item["result"][k] for k in ("runs", "passes", "passed")}
                    if item.get("result")
                    else None
                ),
            }
            for item in tests["items"]
        ]
        out["testsCurrent"] = bool(tests.get("current"))
    except Exception as error:  # noqa: BLE001
        out["tests"], out["testsCurrent"] = [], False
        problems.append(f"test situations: {error}")
    out["problems"] = problems
    return out


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m app.core.roleplay_lab.devtools.describe"
    )
    parser.add_argument("code", help="its code, LAB-0NN")
    parser.add_argument("--out", required=True, help="write the JSON here")
    args = parser.parse_args(argv)
    from app.core.roleplay_lab.practice import find_roleplay

    roleplay_cls = find_roleplay(args.code)
    if roleplay_cls is None:
        data: Dict[str, Any] = {"problems": [f"{args.code} is not registered yet"]}
    else:
        data = describe(roleplay_cls)
    Path(args.out).write_text(json.dumps(data))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
