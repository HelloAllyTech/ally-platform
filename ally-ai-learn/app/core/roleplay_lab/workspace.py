"""A build's own copy of this service, and what changed in it since. No git.

The Build tab's agent writes a roleplay in a private copy of this service, so
builds running side by side never touch each other or the service itself. In
production the service runs from its image, which has no ``.git`` folder; on a
laptop it runs from a checkout. Either way the copy is made the same way, from
the service's own folder, and nothing here asks git anything.

* ``make`` copies the service into ``<root>/ally-ai-learn`` (always that name,
  whatever the service's own folder is called), leaving out caches, test
  reports, virtualenvs and secrets;
* ``record`` fingerprints every file of the fresh copy, and keeps the text of
  the few files a build may change only a little (the registry), in a file
  kept outside the copy, where the agent cannot rewrite it;
* ``changes`` and ``diff`` say what the build changed since, against that record.
"""

from __future__ import annotations

import difflib
import hashlib
import json
import os
import re
import shutil
from pathlib import Path
from typing import Dict, Iterator, List, Mapping, Optional

#: The copy's folder name, whatever this service's own folder is called (the
#: image's is not ``ally-ai-learn``): paths in checks and tests are named from it.
APP_FOLDER = "ally-ai-learn"

#: Folders never copied nor compared: caches, builds, virtualenvs, reports.
LEFT_OUT_DIRS = frozenset(
    {
        ".git",
        ".venv",
        "venv",
        "node_modules",
        "__pycache__",
        ".pytest_cache",
        ".mypy_cache",
        ".ruff_cache",
        ".hypothesis",
        ".tox",
        ".nox",
        ".cache",
        "htmlcov",
        "build",
        "dist",
    }
)
#: Files never copied nor compared; ``.env`` is copied on its own, never compared.
LEFT_OUT_FILES = frozenset(
    {
        ".git",
        ".env",
        ".coverage",
        "coverage.xml",
        ".DS_Store",
        # A test run's live progress (case_rounds), never part of the roleplay.
        ".lab_case_progress.json",
        ".lab_case_progress.json.tmp",
        # The contrast cases as locked at a build's first full run.
        ".lab_contrast_lock.json",
    }
)
LEFT_OUT_SUFFIXES = (".pyc", ".pyo", ".log", ".egg-info")

#: Files whose starting text is kept, so a check can say what changed in them.
KEEP_TEXT = (f"{APP_FOLDER}/app/core/roleplay_lab/registry.py",)


def left_out(name: str, is_dir: bool) -> bool:
    if is_dir:
        return name in LEFT_OUT_DIRS or name.endswith(".egg-info")
    return name in LEFT_OUT_FILES or name.endswith(LEFT_OUT_SUFFIXES)


def _ignore(folder: str, names: List[str]) -> List[str]:
    return [n for n in names if left_out(n, os.path.isdir(os.path.join(folder, n)))]


#: The only secrets a build may hold: the model keys its test calls use.
MODEL_KEYS = frozenset(
    {
        "OPENAI_API_KEY",
        "GOOGLE_API_KEY",
        "GOOGLE_GENERATIVE_AI_API_KEY",
        "ANTHROPIC_API_KEY",
    }
)
#: Names that hold, or point at, a secret: database, cloud, LiveKit, Slack and
#: every other key or password. A build's agent runs commands and sends what it
#: reads to its model, so none of these reach it.
SECRET_NAME = re.compile(
    r"KEY|SECRET|PASSWORD|PASSWD|TOKEN|CREDENTIAL|PRIVATE|DSN|AUTH|COOKIE"
    r"|^AWS_|^DB_|DATABASE|POSTGRES|REDIS|SENTRY",
    re.IGNORECASE,
)
#: What a secret's value becomes: settings that must be set still load, and
#: nothing works with it.
REMOVED = "removed-for-lab-builds"
#: What a secret address becomes, so code that builds a client from it at
#: import (boto3 with ``AWS_ENDPOINT_URL``) still starts. It goes nowhere.
REMOVED_URL = "http://removed-for-lab-builds.invalid"
#: A URL with a login in it (``postgres://user:password@host``).
URL_WITH_LOGIN = re.compile(r"://[^/\s:@]+:[^/\s@]+@")


def safe(name: str, value: str) -> bool:
    """Whether a setting may reach a build: a model key, or no secret at all."""
    name = name.strip()
    if name in MODEL_KEYS:
        return True
    return not SECRET_NAME.search(name) and not URL_WITH_LOGIN.search(value)


def removed(value: str) -> str:
    """What a secret's ``value`` is replaced with: an address stays an address."""
    return REMOVED_URL if "://" in value else REMOVED


def safe_env(env: Mapping[str, str]) -> Dict[str, str]:
    """``env`` with every secret's value replaced, model keys kept."""
    return {
        name: value if safe(name, value) else removed(value)
        for name, value in env.items()
    }


def safe_dotenv(text: str) -> str:
    """A ``.env`` file's text with every secret's value replaced, model keys kept."""
    kept = []
    for line in text.splitlines():
        name, sep, value = line.partition("=")
        bare = name.strip().removeprefix("export ").strip()
        if line.lstrip().startswith("#") or not sep or safe(bare, value):
            kept.append(line)
        else:
            kept.append(f"{name}={removed(value.strip())}")
    return "\n".join(kept) + "\n"


def make(source: Path, root: Path) -> Path:
    """Copy the service at ``source`` into ``root``; returns the copy. Its
    ``.env`` goes with every secret's value replaced (see ``safe``)."""
    app = root / APP_FOLDER
    shutil.copytree(source, app, ignore=_ignore, symlinks=True)
    env_file = source / ".env"
    if env_file.exists():
        (app / ".env").write_text(safe_dotenv(env_file.read_text()))
    return app


def _files(app: Path) -> Iterator[Path]:
    for folder, dirs, names in os.walk(app):
        dirs[:] = sorted(d for d in dirs if not left_out(d, True))
        for name in sorted(names):
            path = Path(folder) / name
            if not left_out(name, False) and not path.is_symlink():
                yield path


def _name(app: Path, path: Path) -> str:
    return f"{APP_FOLDER}/{path.relative_to(app).as_posix()}"


def _hash(path: Path) -> Optional[str]:
    """The file's sha256, or None if it went away after it was listed.

    The agent's tools write and delete files while a build is read (isort's
    ``*.isorted`` lives for a moment), so a vanished file is not an error.
    """
    try:
        return hashlib.sha256(path.read_bytes()).hexdigest()
    except (FileNotFoundError, NotADirectoryError):
        return None


def fingerprints(app: Path) -> Dict[str, str]:
    """Every file's sha256, by its name from the copy's folder."""
    found = {}
    for path in _files(app):
        digest = _hash(path)
        if digest is not None:
            found[_name(app, path)] = digest
    return found


def record(app: Path, to: Path) -> Dict[str, object]:
    """Fingerprint the fresh copy and keep it in ``to`` (outside the copy)."""
    texts = {}
    for name in KEEP_TEXT:
        path = app / Path(name).relative_to(APP_FOLDER)
        if path.exists():
            texts[name] = path.read_text(encoding="utf-8")
    start = {"files": fingerprints(app), "texts": texts}
    to.write_text(json.dumps(start))
    return start


def load(path: Path) -> Dict[str, object]:
    return json.loads(Path(path).read_text())


def changes(app: Path, start: Dict[str, object]) -> List[Dict[str, str]]:
    """What changed since ``start``: ``A`` added, ``M`` modified, ``D`` deleted."""
    before: Dict[str, str] = dict(start["files"])  # type: ignore[arg-type]
    now = fingerprints(app)
    found = [
        {"status": "A" if name not in before else "M", "path": name}
        for name, digest in now.items()
        if before.get(name) != digest
    ]
    found += [{"status": "D", "path": name} for name in before if name not in now]
    return sorted(found, key=lambda c: c["path"])


def changed_paths(app: Path, start: Dict[str, object]) -> List[str]:
    return [c["path"] for c in changes(app, start)]


def diff(app: Path, start: Dict[str, object], name: str) -> str:
    """A unified diff of one kept file (``KEEP_TEXT``) since ``start``."""
    texts: Dict[str, str] = dict(start.get("texts") or {})  # type: ignore[arg-type]
    path = app / Path(name).relative_to(APP_FOLDER)
    now = path.read_text(encoding="utf-8") if path.exists() else ""
    return "".join(
        difflib.unified_diff(
            texts.get(name, "").splitlines(keepends=True),
            now.splitlines(keepends=True),
            fromfile=f"a/{name}",
            tofile=f"b/{name}",
        )
    )
