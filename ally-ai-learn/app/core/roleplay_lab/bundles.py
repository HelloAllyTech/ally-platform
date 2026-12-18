"""Roleplays published from the Build tab: packed, checked, and loaded live.

A roleplay written in the Lab's Build tab is never committed to this repository.
Publishing packs its package's files (``pack``), ally-be keeps them as a version
(``roleplay_lab_bundles``), and the worker loads the published version of any
roleplay the registry has no code for (``load``):

1. ``published_index`` asks ally-be which roleplays are published, cached for
   ``INDEX_TTL_S``;
2. a version new to this process is fetched once, checked again
   (``import_problems``, the hash) and written to a cache folder named by its
   hash;
3. that folder joins ``app.roleplays``' search path, so the package imports as if
   it lived in ``app/roleplays/`` — its own imports, ``__file__`` and the files
   beside it (persona, prompts, results, portrait) all work unchanged.

Nothing ties a roleplay to a fixed shape: any code that keeps the roleplay
contract may be published, built from the shared ingredients. What it may not do
is reach outside them: ``import_problems`` refuses any import beyond
``ALLOWED_IMPORTS`` and the builtins and attributes that escape Python's normal
rules, both when the builder packs it and again when the worker loads it.
"""

from __future__ import annotations

import ast
import base64
import hashlib
import importlib
import sys
import tempfile
import threading
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple, Type

import httpx

from app.core.config import settings
from app.core.logger import get_logger

logger = get_logger(__name__)

#: What a published roleplay may import: the shared ingredients, the Lab's
#: contract and helpers, its own package, and plain Python.
ALLOWED_IMPORTS: Tuple[str, ...] = (
    "__future__",
    "abc",
    "collections",
    "dataclasses",
    "enum",
    "functools",
    "itertools",
    "json",
    "math",
    "random",
    "re",
    "string",
    "textwrap",
    "typing",
    "app.ingredients",
    "app.core.roleplay_lab.activity",
    "app.core.roleplay_lab.contract",
    "app.core.roleplay_lab.speech",
    "app.core.roleplay_lab.text",
    "langchain_core.messages",
    "livekit.agents.llm",
)
#: Modules a roleplay may take only these names from (their chat types).
ALLOWED_FROM: Dict[str, frozenset] = {"livekit.agents": frozenset({"llm"})}
#: Builtins that would let code read files, run other code or reach around the
#: import rules.
FORBIDDEN_NAMES = frozenset(
    {
        "__import__",
        "breakpoint",
        "compile",
        "delattr",
        "eval",
        "exec",
        "getattr",
        "globals",
        "input",
        "locals",
        "open",
        "setattr",
        "vars",
    }
)
#: Attributes that reach Python's internals (other modules, frames, builtins).
FORBIDDEN_ATTRIBUTES = frozenset(
    {
        "__bases__",
        "__builtins__",
        "__closure__",
        "__code__",
        "__dict__",
        "__globals__",
        "__loader__",
        "__mro__",
        "__reduce__",
        "__reduce_ex__",
        "__spec__",
        "__subclasses__",
        "f_back",
        "f_globals",
        "gi_frame",
    }
)
#: Never packed: build output and the machine's own files.
SKIPPED = ("__pycache__", ".pyc", ".DS_Store")
#: How long the list of published roleplays is trusted.
INDEX_TTL_S = 30.0

PUBLISHED_PATH = "/api/v1/roleplay-lab/bundles/published"
FILES_PATH = "/api/v1/roleplay-lab/bundles/{roleplay_id}/published"


# -- checking ---------------------------------------------------------------------


def _allowed(module: str, package: str) -> bool:
    own = f"app.roleplays.{package}"
    return any(
        module == allowed or module.startswith(allowed + ".")
        for allowed in (*ALLOWED_IMPORTS, own)
    )


def import_problems(files: Dict[str, str], package: str) -> List[str]:
    """What in a roleplay's Python reaches beyond what it may use, one line
    each; empty when nothing does."""
    problems = []
    for path, text in sorted(files.items()):
        if not path.endswith(".py"):
            continue
        try:
            tree = ast.parse(text, filename=path)
        except SyntaxError as error:
            problems.append(
                f"{path}: does not parse ({error.msg}, line {error.lineno})."
            )
            continue
        for node in ast.walk(tree):
            line = getattr(node, "lineno", "?")
            if isinstance(node, ast.Import):
                names = [alias.name for alias in node.names]
            elif isinstance(node, ast.ImportFrom):
                module = node.module or ""
                taken = {alias.name for alias in node.names}
                if node.level or taken <= ALLOWED_FROM.get(module, frozenset()):
                    names = []
                else:
                    names = [module]
            else:
                names = []
            for name in names:
                if not _allowed(name, package):
                    problems.append(
                        f"{path}:{line}: imports {name}, which is not allowed."
                    )
            if isinstance(node, ast.Name) and node.id in FORBIDDEN_NAMES:
                problems.append(f"{path}:{line}: uses {node.id}, which is not allowed.")
            if isinstance(node, ast.Attribute) and node.attr in FORBIDDEN_ATTRIBUTES:
                problems.append(
                    f"{path}:{line}: reaches {node.attr}, which is not allowed."
                )
    return problems


# -- packing ----------------------------------------------------------------------


def _skipped(path: Path) -> bool:
    return any(part in SKIPPED or part.endswith(SKIPPED) for part in path.parts)


def pack(package_dir: Path) -> Dict[str, Any]:
    """A roleplay package's files (text as is, anything else as base64), their
    hash and size."""
    files: Dict[str, Dict[str, str]] = {}
    digest = hashlib.sha256()
    size = 0
    for path in sorted(p for p in package_dir.rglob("*") if p.is_file()):
        relative = path.relative_to(package_dir)
        if _skipped(relative):
            continue
        try:
            raw = path.read_bytes()
        except FileNotFoundError:
            # Gone since listed: a tool's temporary file (isort's *.isorted).
            continue
        size += len(raw)
        name = relative.as_posix()
        digest.update(name.encode() + b"\0" + raw + b"\0")
        try:
            files[name] = {"text": raw.decode("utf-8")}
        except UnicodeDecodeError:
            files[name] = {"base64": base64.b64encode(raw).decode("ascii")}
    return {"files": files, "sha256": digest.hexdigest(), "sizeBytes": size}


def _raw(entry: Dict[str, str]) -> bytes:
    if "text" in entry:
        return entry["text"].encode("utf-8")
    return base64.b64decode(entry.get("base64", ""))


def file_hash(files: Dict[str, Dict[str, str]]) -> str:
    """The hash ``pack`` gives the same files."""
    digest = hashlib.sha256()
    for name in sorted(files):
        digest.update(name.encode() + b"\0" + _raw(files[name]) + b"\0")
    return digest.hexdigest()


def python_sources(files: Dict[str, Dict[str, str]]) -> Dict[str, str]:
    return {
        name: e.get("text", "") for name, e in files.items() if name.endswith(".py")
    }


# -- loading ----------------------------------------------------------------------

_lock = threading.RLock()
_index: Dict[str, Dict[str, Any]] = {}
_index_at = 0.0
#: package → the cache folder of the version this process imported.
_loaded: Dict[str, Path] = {}


def cache_dir() -> Path:
    path = Path(tempfile.gettempdir()) / "ally-lab-bundles"
    path.mkdir(parents=True, exist_ok=True)
    return path


def _get(path: str) -> Any:
    response = httpx.get(
        settings.CORE_SERVICE_BASE_URL.rstrip("/") + path,
        headers={"x-api-key": settings.CORE_SERVICE_API_KEY},
        timeout=10,
    )
    response.raise_for_status()
    return response.json()


def published_index(refresh: bool = False) -> Dict[str, Dict[str, Any]]:
    """The published roleplays (id → code, package, version, hash), from
    ally-be; the last list it gave when it cannot be reached."""
    global _index, _index_at
    with _lock:
        if not refresh and time.monotonic() - _index_at < INDEX_TTL_S:
            return dict(_index)
        try:
            rows = _get(PUBLISHED_PATH).get("roleplays") or []
            _index = {row["roleplayId"]: row for row in rows}
        except Exception as error:  # noqa: BLE001 - built-in roleplays still play
            logger.warning("[ROLEPLAY_LAB] published roleplays unavailable: %s", error)
        _index_at = time.monotonic()
        return dict(_index)


def _built_in_packages() -> set:
    import app.roleplays as roleplays

    first = Path(list(roleplays.__path__)[0])
    return {p.name for p in first.iterdir() if p.is_dir()}


def _materialise(entry: Dict[str, Any]) -> Path:
    """The version's cache folder, fetched and checked the first time."""
    folder = cache_dir() / entry["sha256"]
    package_dir = folder / entry["package"]
    if (folder / ".complete").exists():
        return folder
    bundle = _get(FILES_PATH.format(roleplay_id=entry["roleplayId"]))
    files = bundle["files"]
    if bundle["sha256"] != entry["sha256"] or file_hash(files) != entry["sha256"]:
        raise ValueError("the files do not match their hash")
    problems = import_problems(python_sources(files), entry["package"])
    if problems:
        raise ValueError("; ".join(problems))
    for name, file in files.items():
        target = (package_dir / name).resolve()
        if package_dir.resolve() not in target.parents:
            raise ValueError(f"{name} would be written outside the roleplay")
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(_raw(file))
    (folder / ".complete").write_text(entry["sha256"])
    return folder


def _forget(package: str) -> None:
    """Unload a package so a newer version imports fresh."""
    import app.roleplays as roleplays

    old = _loaded.pop(package, None)
    if old is not None and str(old) in roleplays.__path__:
        roleplays.__path__.remove(str(old))
    prefix = f"app.roleplays.{package}"
    for name in [n for n in sys.modules if n == prefix or n.startswith(prefix + ".")]:
        del sys.modules[name]


def load(roleplay_id: str, contract: type) -> Optional[Type[Any]]:
    """The published roleplay's class, or None if none is published or it
    cannot be loaded safely."""
    entry = published_index().get(roleplay_id)
    if entry is None:
        return None
    package = entry["package"]
    with _lock:
        try:
            if package in _built_in_packages():
                raise ValueError(f"{package} is the name of a built-in roleplay")
            folder = _materialise(entry)
            if _loaded.get(package) != folder:
                _forget(package)
                import app.roleplays as roleplays

                roleplays.__path__.append(str(folder))
                _loaded[package] = folder
            module = importlib.import_module(f"app.roleplays.{package}")
        except Exception:  # noqa: BLE001 - one bad roleplay must not stop the rest
            logger.exception(
                "[ROLEPLAY_LAB] published roleplay %r failed to load", roleplay_id
            )
            return None
    for value in vars(module).values():
        if (
            isinstance(value, type)
            and issubclass(value, contract)
            and getattr(getattr(value, "manifest", None), "id", None) == roleplay_id
        ):
            return value
    logger.error("[ROLEPLAY_LAB] %s has no roleplay %r", package, roleplay_id)
    return None
