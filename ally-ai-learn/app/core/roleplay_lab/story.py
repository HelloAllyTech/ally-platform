"""The story stamp (ING-037): a story change needs a new minor version.

Staff sign off each **story version** of a roleplay (its major.minor, e.g.
``0.3``) before counselors can play it; a patch version keeps the last
sign-off. So a patch must never change the story. What counts as the story:

* the package's text files: the persona (``persona.md``) and every prompt
  (``prompts/*.md``: the character script, the mind);
* its inner state and secrets (``mind.py``), its own actor code if it has one
  (``actor.py``), and what its test cases mean (``cases.py``);
* who it is in the manifest: title, summary, brief, focus skills, languages,
  setting; and the character's name, opening line, ``ABOUT``, report notes,
  silence lines and curveballs.

Not the story: the ingredients it pins, its budgets, its voice, or plain code
that does not change any of the above.

``STORY.json`` beside the cases holds the story's fingerprint and the story
version it was stamped at. ``tests/unit/roleplays/test_story.py`` fails when
the story's fingerprint changed while the version's major.minor did not (a
story change dressed as a patch), and when the stamp is for another story
version (run ``python -m app.core.roleplay_lab.story LAB-002 --write`` after
bumping). The catalog sends the fingerprint to ally-be, which honours a
sign-off only for the story version **and** fingerprint it was given on, so a
story change that slipped through still needs a new sign-off.
"""

from __future__ import annotations

import argparse
import hashlib
import importlib
import json
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Type

from app.core.roleplay_lab import registry
from app.ingredients import cases as kit

STORY_FILE = "STORY.json"
#: Package files that are the story (besides every ``.md`` but the journal).
STORY_CODE = ("mind.py", "actor.py", "cases.py")
#: Manifest fields that are the story.
STORY_FIELDS = (
    "id",
    "title",
    "summary",
    "brief",
    "focus",
    "extra_behaviours",
    "languages",
    "setting",
)
#: Class values that are the story.
STORY_CLASS_VALUES = (
    "CHARACTER",
    "OPENING_LINE",
    "ABOUT",
    "REPORT_NOTES",
    "SILENCE_LINES",
)
#: Module values of ``roleplay.py`` that are the story.
STORY_MODULE_VALUES = ("CURVEBALLS", "AFTERMATH")


def story_version(version: str) -> str:
    """``0.3`` for ``0.3.2``: the part of the version a sign-off is for."""
    major, minor, _ = version.split(".")
    return f"{major}.{minor}"


def story_files(roleplay_cls: Type[Any]) -> List[Path]:
    root = kit.package_dir(roleplay_cls)
    files = [
        p
        for p in root.rglob("*.md")
        if p.name not in kit.NOT_BEHAVIOUR and "__pycache__" not in p.parts
    ]
    files += [root / name for name in STORY_CODE if (root / name).is_file()]
    return sorted(set(files))


def story_values(roleplay_cls: Type[Any]) -> Dict[str, Any]:
    manifest = roleplay_cls.manifest.model_dump(mode="json")
    module = importlib.import_module(roleplay_cls.__module__)
    return {
        "manifest": {k: manifest.get(k) for k in STORY_FIELDS},
        "class": {k: repr(getattr(roleplay_cls, k, None)) for k in STORY_CLASS_VALUES},
        "module": {k: repr(getattr(module, k, None)) for k in STORY_MODULE_VALUES},
    }


def story_fingerprint(roleplay_cls: Type[Any]) -> str:
    root = kit.package_dir(roleplay_cls)
    digest = hashlib.sha256()
    for path in story_files(roleplay_cls):
        digest.update(path.relative_to(root).as_posix().encode())
        digest.update(b"\0")
        digest.update(path.read_bytes().replace(b"\r\n", b"\n"))
        digest.update(b"\0")
    digest.update(
        json.dumps(story_values(roleplay_cls), sort_keys=True, default=str).encode()
    )
    return "sha256:" + digest.hexdigest()


def stamp_path(roleplay_cls: Type[Any]) -> Path:
    return kit.package_dir(roleplay_cls) / STORY_FILE


def load_stamp(roleplay_cls: Type[Any]) -> Optional[Dict[str, Any]]:
    path = stamp_path(roleplay_cls)
    if not path.exists():
        return None
    return json.loads(path.read_text(encoding="utf-8"))


def stamp(roleplay_cls: Type[Any]) -> Dict[str, Any]:
    return {
        "roleplay": roleplay_cls.manifest.code,
        "storyVersion": story_version(roleplay_cls.manifest.version),
        "fingerprint": story_fingerprint(roleplay_cls),
    }


def write_stamp(roleplay_cls: Type[Any]) -> Dict[str, Any]:
    data = stamp(roleplay_cls)
    stamp_path(roleplay_cls).write_text(
        json.dumps(data, indent=2) + "\n", encoding="utf-8"
    )
    return data


def _key(text: str) -> tuple:
    return tuple(int(p) for p in text.split("."))


def problems(roleplay_cls: Type[Any]) -> List[str]:
    """Why the story stamp does not hold, for CI."""
    code = roleplay_cls.manifest.code
    write = f"python -m app.core.roleplay_lab.story {code} --write"
    saved = load_stamp(roleplay_cls)
    now = stamp(roleplay_cls)
    if saved is None:
        return [f"{code}: no {STORY_FILE}; run {write}"]
    if saved.get("storyVersion") == now["storyVersion"]:
        if saved.get("fingerprint") != now["fingerprint"]:
            return [
                f"{code}: the story changed (persona, prompts, mind, cases or who "
                f"the character is) but the version is still "
                f"{now['storyVersion']}.x. A story change is a new minor version "
                f"and needs a new staff sign-off: bump the minor version, then "
                f"run {write}. If only plain code changed, keep the story files "
                "as they were."
            ]
        return []
    if _key(saved.get("storyVersion") or "0.0") > _key(now["storyVersion"]):
        return [
            f"{code}: {STORY_FILE} is for story version {saved.get('storyVersion')}, "
            f"newer than {now['storyVersion']}"
        ]
    return [
        f"{code}: {STORY_FILE} is for story version {saved.get('storyVersion')}; "
        f"after a minor or major bump, run {write}"
    ]


def summary(roleplay_cls: Type[Any]) -> Dict[str, Any]:
    """For the catalog: the story version and fingerprint a sign-off is for,
    and whether the stamp holds."""
    return {
        "version": story_version(roleplay_cls.manifest.version),
        "fingerprint": story_fingerprint(roleplay_cls),
        "stamped": not problems(roleplay_cls),
    }


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m app.core.roleplay_lab.story",
        description="Check or write a Lab roleplay's story stamp (STORY.json).",
    )
    parser.add_argument("roleplay", nargs="?", help="its code (LAB-002) or id")
    parser.add_argument("--all", action="store_true")
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args(argv)
    ids = list(registry.ROLEPLAYS)
    targets = [registry.load_roleplay(i) for i in ids]
    if not args.all:
        name = (args.roleplay or "").upper()
        targets = [
            t
            for t in targets
            if t is not None and name in (t.manifest.code, t.manifest.id.upper())
        ]
        if not targets:
            parser.error("name a roleplay or pass --all")
    bad = 0
    for cls in targets:
        if cls is None:
            continue
        if args.write:
            data = write_stamp(cls)
            print(f"{data['roleplay']}: stamped story {data['storyVersion']}")
            continue
        found = problems(cls)
        bad += bool(found)
        print("\n".join(found) or f"{cls.manifest.code}: story stamp holds")
    return 1 if bad else 0


if __name__ == "__main__":  # pragma: no cover - a command for Claude Code
    sys.exit(main())
