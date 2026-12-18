"""What a build's roleplay is, for telling when it changed, and keeping a copy.

A builder's agent that keeps editing after every case passes, or after it is
asked to finish, ends with a roleplay its tests never saw. The Lab notes the
roleplay's fingerprint when its cases all pass (``case_rounds`` writes it into
``TESTS.json`` as ``packageSha``), keeps a copy, and can put it back.

The fingerprint is of what the character does, not how its files are laid out:
Python is compared by its syntax tree, so ``make fix`` (line breaks, a long
string split into adjacent ones, comments) does not count as a change. The
journal, results, story and scorecard are not part of it.
"""

from __future__ import annotations

import ast
import hashlib
import shutil
from pathlib import Path
from typing import Dict

#: Files that record the roleplay, not what it does (``kit.NOT_BEHAVIOUR``).
NOT_BEHAVIOUR = {"TESTS.json", "JOURNAL.md", "SCORECARD.json", "STORY.json"}
#: The kinds of file the character is made of.
BEHAVIOUR_SUFFIXES = (".py", ".md", ".txt")


def behaviour_files(package: Path) -> Dict[str, Path]:
    """The roleplay's own files that decide what it does, by relative path."""
    if not package.is_dir():
        return {}
    return {
        p.relative_to(package).as_posix(): p
        for p in sorted(package.rglob("*"))
        if p.is_file()
        and p.suffix in BEHAVIOUR_SUFFIXES
        and p.name not in NOT_BEHAVIOUR
        and "__pycache__" not in p.parts
    }


def _content(path: Path) -> bytes:
    text = path.read_bytes().replace(b"\r\n", b"\n")
    if path.suffix != ".py":
        return text
    try:
        return ast.dump(ast.parse(text)).encode()
    except (SyntaxError, ValueError):
        return text


def behaviour_sha(package: Path) -> str:
    """The fingerprint of what the roleplay does; "" when it has no files."""
    files = behaviour_files(package)
    if not files:
        return ""
    digest = hashlib.sha256()
    for name, path in files.items():
        digest.update(name.encode() + b"\0" + _content(path) + b"\0")
    return digest.hexdigest()


def keep(package: Path, copy: Path) -> None:
    """Keep a copy of the roleplay's files (replacing an older one)."""
    shutil.rmtree(copy, ignore_errors=True)
    for name, path in behaviour_files(package).items():
        target = copy / name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(path, target)


def put_back(package: Path, copy: Path) -> bool:
    """Make the roleplay's files the kept copy again: changed files restored,
    files added since removed. False (and nothing touched) with no copy."""
    kept = behaviour_files(copy)
    if not kept:
        return False
    for name, path in behaviour_files(package).items():
        if name not in kept:
            path.unlink()
    for name, path in kept.items():
        target = package / name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(path, target)
    return True
