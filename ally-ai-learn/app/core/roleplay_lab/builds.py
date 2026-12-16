"""The Roleplay Lab's Build tab: a person chats, a coding agent writes the roleplay.

Each build is its own git worktree on its own branch (``lab-build/<id>``), with
its own OpenCode server (``opencode serve``) running in it, locked down as
``devtools.builder`` locks a one-shot build: no git commit, push, reset or
checkout, no web, nothing outside the worktree. ally-be relays the chat; this
module only starts, talks to and reads the agent.

* ``create`` makes the worktree and a session; ``send`` posts the person's
  words (with the builder's standing instructions as the system prompt);
* ``conversation`` reads the session back as plain turns: what each side said,
  and the tools the agent used, as one line each;
* ``files`` lists what the build changed; ``verify`` runs the builder's own
  check (``devtools.builder verify``) in the build, in the background.

Every build reserves its roleplay's code (``LAB-0NN``) when it starts, under a
file lock, and the builder is told to use exactly that one: builds run side by
side on their own branches, and two picking "the next free code" from their
own copy would take the same one and clash when merged. ``code_problem`` says
when a build's roleplay uses another code, or one another build holds.

Nothing is committed or pushed: an engineer takes a build's branch from here.
Off unless ``ROLEPLAY_LAB_BUILDER_ENABLED``: it runs a coding agent with this
service's keys on the same machine, fine on a laptop, not in production until
builds run in their own sandbox.
"""

from __future__ import annotations

import fcntl
import json
import os
import re
import shutil
import signal
import socket
import subprocess
import sys
import threading
import time
import uuid
from contextlib import contextmanager
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Iterator, List, Optional

import httpx

from app.core.config import settings
from app.core.logger import get_logger
from app.core.roleplay_lab import bundles
from app.core.roleplay_lab.devtools import builder

logger = get_logger(__name__)

#: How long a new OpenCode server may take to answer.
START_TIMEOUT_S = 30
#: One line per tool call, at most this long.
TOOL_LINE = 140

#: The builder's standing instructions, sent with every message.
SYSTEM = """You are the Roleplay Lab's builder. You work with {person}, who designs
counselor training and is not an engineer. Write to them in plain words: no code,
file paths or command output unless they ask. Keep replies short.

Follow the create-roleplay skill (.claude/skills/create-roleplay/SKILL.md) in this
order, and stop for their answer where it says so:

1. Agree the brief: who calls and why, the focus skills (from the micro skills), the
   twist, what the character keeps back, and the risk level. Ask what is missing, one
   or two questions at a time. Then say the brief back in a few lines and wait for
   their OK.
2. Propose how you will build it (which existing roleplay it is closest to, which
   ingredients), in plain words, and wait for their OK.
3. Build it, test it (pre-check, then the cases) and fix what fails. Tell them
   briefly what you are doing as you go.
4. Report in plain words: what the character is like, what passed and what did not.

This roleplay's code is {code}, kept for this build alone. Use exactly {code} in
its manifest and everywhere a code is asked for; never pick another, even if it
looks free here: other builds are running on their own branches.

Every model call costs money: this build may spend ${budget:.2f} in all, and you are
stopped there. Run the full case suite at most twice per request. If a case still
passes only some of the time, stop and tell them which case and what you tried,
rather than running everything again.
""" + builder.BRIEF_RULES.replace("<code>", "{code}")


@dataclass
class Build:
    id: str
    title: str
    created_by: str
    created_at: str
    worktree: str
    branch: str
    base_commit: str
    session_id: Optional[str] = None
    port: Optional[int] = None
    pid: Optional[int] = None
    verify: Dict[str, Any] = field(default_factory=dict)
    #: The roleplay code this build alone may use, reserved when it starts.
    code: Optional[str] = None
    #: The agent's model (OpenCode's provider/model), fixed when it starts, so a
    #: build keeps its model when the setting changes.
    model: Optional[str] = None
    #: What its agent may spend in all; None is the setting's default.
    budget_usd: Optional[float] = None
    #: Its agent was stopped on reaching the budget.
    stopped_for_budget: bool = False


def enabled() -> bool:
    return bool(settings.ROLEPLAY_LAB_BUILDER_ENABLED)


def builds_dir() -> Path:
    path = Path(settings.ROLEPLAY_LAB_BUILDS_DIR).expanduser()
    path.mkdir(parents=True, exist_ok=True)
    return path


def _store() -> Path:
    return builds_dir() / "builds.json"


_lock = threading.RLock()


@contextmanager
def _locked() -> Iterator[None]:
    """This process's lock and a file lock, so a code is reserved once even
    with several API workers."""
    with _lock, (builds_dir() / "builds.lock").open("a") as handle:
        fcntl.flock(handle, fcntl.LOCK_EX)
        try:
            yield
        finally:
            fcntl.flock(handle, fcntl.LOCK_UN)


def _load() -> Dict[str, Build]:
    if not _store().exists():
        return {}
    data = json.loads(_store().read_text() or "[]")
    return {b["id"]: Build(**b) for b in data}


def _save(builds: Dict[str, Build]) -> None:
    _store().write_text(json.dumps([asdict(b) for b in builds.values()], indent=2))


def _update(build: Build) -> None:
    with _locked():
        builds = _load()
        # Never let a stale copy drop a code reserved meanwhile.
        old = builds.get(build.id)
        if build.code is None and old is not None:
            build.code = old.code
        builds[build.id] = build
        _save(builds)


def list_builds() -> List[Build]:
    _reserve_missing()
    return sorted(_load().values(), key=lambda b: b.created_at, reverse=True)


def get(build_id: str) -> Optional[Build]:
    _reserve_missing()
    return _load().get(build_id)


# -- roleplay codes ------------------------------------------------------------------

CODE_NUMBER = re.compile(r"LAB-(\d+)")
CODE = re.compile(r'code="(LAB-\d+)"')


def _codes_in(app_dir: Path, skip: str = "") -> Dict[str, str]:
    """The codes the roleplays in one checkout use, each with its package
    (``skip`` leaves one package out)."""
    found = {}
    for source in sorted((app_dir / "app" / "roleplays").glob("*/roleplay.py")):
        package = source.parent.name
        match = CODE.search(source.read_text())
        if match and package != skip:
            found[match.group(1)] = package
    return found


def _written(build: Build) -> Optional[Dict[str, str]]:
    try:
        return roleplay_of(build)
    except (OSError, subprocess.CalledProcessError):
        return None  # its worktree is gone


def _held(builds: Dict[str, Build], build: Build) -> Dict[str, str]:
    """Every code someone other than this build holds, with who: the
    repository's roleplays, the build's own starting point, and every other
    build, reserved or written."""
    mine = _written(build)
    package = mine["package"] if mine else ""
    held = {
        code: f"the roleplay {name}"
        for code, name in (
            _codes_in(builder.APP_DIR, skip=package)
            | _codes_in(_app_dir(build), skip=package)
        ).items()
    }
    for other in builds.values():
        if other.id == build.id:
            continue
        # A build holds its reserved code, never one it wrote by mistake (that
        # is its own problem to fix). One started before codes were reserved
        # holds what it wrote, if it is older: the first to write a code keeps it.
        if other.code:
            held[other.code] = f'the build "{other.title}"'
        elif other.created_at < build.created_at:
            theirs = _written(other)
            if theirs:
                held[theirs["code"]] = f'the build "{other.title}"'
    return held


def _next_code(held: Dict[str, str]) -> str:
    numbers = [int(m.group(1)) for c in held if (m := CODE_NUMBER.fullmatch(c))]
    return f"LAB-{max(numbers, default=0) + 1:03d}"


def _reserve(builds: Dict[str, Build], build: Build) -> str:
    """The code for a build: the one it already wrote if nobody else holds it,
    otherwise the next free one. Call under ``_locked``."""
    held = _held(builds, build)
    mine = _written(build)
    if mine and mine["code"] not in held:
        return mine["code"]
    return _next_code(held)


def _reserve_missing() -> None:
    """Give builds started before codes were reserved one each, oldest first,
    so the first to write a code keeps it."""
    if all(b.code for b in _load().values()):
        return
    with _locked():
        builds = _load()
        for build in sorted(builds.values(), key=lambda b: b.created_at):
            if not build.code:
                build.code = _reserve(builds, build)
        _save(builds)


def code_problem(build: Build) -> Optional[str]:
    """Why the build's roleplay code would clash, in plain words; None if fine."""
    mine = _written(build)
    if not mine:
        return None
    if build.code and mine["code"] != build.code:
        return (
            f"The roleplay uses {mine['code']}, but this build's code is "
            f"{build.code}. Ask the builder to change it to {build.code}."
        )
    holder = _held(_load(), build).get(mine["code"])
    if holder:
        return f"{mine['code']} is already used by {holder}."
    return None


# -- the worktree and its agent -----------------------------------------------------


def _git(*args: str, cwd: Path = builder.REPO_DIR) -> str:
    return subprocess.run(
        ["git", *args], cwd=cwd, capture_output=True, text=True, check=True
    ).stdout


def _app_dir(build: Build) -> Path:
    return Path(build.worktree) / builder.APP


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def _alive(build: Build) -> bool:
    if not build.port:
        return False
    try:
        return httpx.get(f"http://127.0.0.1:{build.port}/doc", timeout=2).is_success
    except httpx.HTTPError:
        return False


#: The environment variable OpenCode reads each provider's key from.
PROVIDER_KEYS = {
    "google": "GOOGLE_GENERATIVE_AI_API_KEY",
    "anthropic": "ANTHROPIC_API_KEY",
}


def _agent_env(model: Optional[str] = None) -> Dict[str, str]:
    """This service's environment, with its Python first on the PATH, so the
    agent's ``poetry run`` and ``python`` use the installed dependencies."""
    venv_bin = str(Path(sys.executable).parent)
    # Settings read .env without exporting it: the agent's model (and the Lab's
    # case runs it starts) need the key in their environment.
    keys = {"OPENAI_API_KEY": settings.OPENAI_API_KEY or ""}
    provider = (model or settings.ROLEPLAY_LAB_BUILDER_MODEL).partition("/")[0]
    if settings.ROLEPLAY_LAB_BUILDER_API_KEY and provider in PROVIDER_KEYS:
        keys[PROVIDER_KEYS[provider]] = settings.ROLEPLAY_LAB_BUILDER_API_KEY
    return (
        os.environ
        | keys
        | {
            "PATH": venv_bin + os.pathsep + os.environ.get("PATH", ""),
            "VIRTUAL_ENV": str(Path(venv_bin).parent),
            "OPENCODE_CONFIG_CONTENT": json.dumps(builder.OPENCODE_CONFIG),
            "OPENCODE_DISABLE_EXTERNAL_SKILLS": "1",
        }
    )


def _start_server(build: Build) -> Build:
    if _alive(build):
        return build
    port = _free_port()
    log = (builds_dir() / f"{build.id}.serve.log").open("a")
    proc = subprocess.Popen(
        ["opencode", "serve", "--port", str(port)],
        cwd=_app_dir(build),
        env=_agent_env(build.model),
        stdout=log,
        stderr=subprocess.STDOUT,
        start_new_session=True,
    )
    build.port, build.pid = port, proc.pid
    deadline = time.monotonic() + START_TIMEOUT_S
    while time.monotonic() < deadline:
        if _alive(build):
            _update(build)
            return build
        time.sleep(0.5)
    raise RuntimeError("the builder agent did not start")


def _api(build: Build, method: str, path: str, **kwargs: Any) -> Any:
    build = _start_server(build)
    response = httpx.request(
        method, f"http://127.0.0.1:{build.port}{path}", timeout=30, **kwargs
    )
    response.raise_for_status()
    return response.json() if response.content else None


def create(
    title: str,
    created_by: str,
    build_id: Optional[str] = None,
    code: Optional[str] = None,
) -> Build:
    """A new build. ally-be names it and keeps its code (``build_id``,
    ``code``: unique across every machine); without them, a local one."""
    build_id = build_id or uuid.uuid4().hex[:8]
    if get(build_id) is not None:
        raise ValueError(f"build {build_id} already exists")
    base = _git("rev-parse", settings.ROLEPLAY_LAB_BUILDER_BASE).strip()
    worktree = builds_dir() / build_id
    branch = f"lab-build/{build_id}"
    _git("worktree", "add", "-q", "-b", branch, str(worktree), base)
    env_file = builder.APP_DIR / ".env"
    if env_file.exists():
        shutil.copy(env_file, worktree / builder.APP / ".env")
    build = Build(
        id=build_id,
        title=title.strip()[:120] or "New roleplay",
        created_by=created_by,
        created_at=datetime.now(timezone.utc).isoformat(),
        worktree=str(worktree),
        branch=branch,
        base_commit=base,
        model=settings.ROLEPLAY_LAB_BUILDER_MODEL,
    )
    with _locked():
        builds = _load()
        build.code = code or _reserve(builds, build)
        builds[build.id] = build
        _save(builds)
    session = _api(build, "POST", "/session", json={"title": build.title})
    build = get(build_id) or build
    build.session_id = session["id"]
    _update(build)
    return build


def _model(build: Build) -> Dict[str, str]:
    # Builds started before models were kept ran on OpenAI's default.
    provider, _, model = (build.model or "openai/gpt-5.5").partition("/")
    return {"providerID": provider, "modelID": model}


class OverBudget(Exception):
    """The build has spent its budget: a person must allow more first."""


def budget(build: Build) -> float:
    return float(build.budget_usd or settings.ROLEPLAY_LAB_BUILD_BUDGET_USD)


def spent(build: Build) -> float:
    messages = _api(build, "GET", f"/session/{build.session_id}/message")
    return sum(t["cost"] or 0 for t in to_turns(messages))


def allow_more(build: Build, add_usd: float) -> Build:
    """Raise the build's budget to what it has spent plus ``add_usd``."""
    build.budget_usd = round(max(budget(build), spent(build)) + add_usd, 2)
    build.stopped_for_budget = False
    _update(build)
    return build


#: How often the budget watcher reads a working build's cost.
WATCH_EVERY_S = 10.0


def _watch(build_id: str) -> None:
    """Stop the build's agent once it reaches its budget; ends when it is quiet."""
    while True:
        time.sleep(WATCH_EVERY_S)
        build = get(build_id)
        if build is None:
            return
        try:
            state = conversation(build)
        except Exception:  # noqa: BLE001 - its server may be restarting
            continue
        if state["costUsd"] >= budget(build) and state["busy"]:
            logger.info(
                "[ROLEPLAY_LAB] build %s reached its $%.2f budget: stopping it",
                build_id,
                budget(build),
            )
            abort(build)
            build.stopped_for_budget = True
            _update(build)
            return
        if not state["busy"]:
            return


def send(build: Build, text: str, person: str) -> None:
    if not build.code:
        build = get(build.id) or build
    if spent(build) >= budget(build):
        raise OverBudget(f"This build has spent its ${budget(build):.2f} budget.")
    _api(
        build,
        "POST",
        f"/session/{build.session_id}/prompt_async",
        json={
            "parts": [{"type": "text", "text": text}],
            "model": _model(build),
            "system": SYSTEM.format(
                person=person or "a Lab user",
                code=build.code or "LAB-0NN",
                budget=budget(build),
            ),
        },
    )
    threading.Thread(target=_watch, args=(build.id,), daemon=True).start()


def abort(build: Build) -> None:
    _api(build, "POST", f"/session/{build.session_id}/abort")


def stop(build: Build) -> None:
    """Stop a build's agent (its worktree and session stay)."""
    if build.pid:
        try:
            os.killpg(build.pid, signal.SIGTERM)
        except (ProcessLookupError, PermissionError):
            pass
    build.pid = build.port = None
    _update(build)


# -- reading it back ------------------------------------------------------------------


def _tool_line(part: Dict[str, Any]) -> Dict[str, str]:
    state = part.get("state") or {}
    given = state.get("input") or {}
    what = (
        state.get("title")
        or given.get("description")
        or given.get("command")
        or given.get("filePath")
        or given.get("pattern")
        or ""
    )
    what = str(what).replace(str(builder.REPO_DIR), "").strip()
    return {
        "tool": str(part.get("tool") or ""),
        "status": str(state.get("status") or ""),
        "text": what[:TOOL_LINE],
    }


def to_turns(messages: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """OpenCode's messages as the chat shows them."""
    turns = []
    for message in messages or []:
        info = message.get("info") or {}
        parts = message.get("parts") or []
        text = "\n\n".join(
            p.get("text", "")
            for p in parts
            if p.get("type") == "text" and not p.get("synthetic")
        ).strip()
        tools = [_tool_line(p) for p in parts if p.get("type") == "tool"]
        error = (info.get("error") or {}).get("name")
        if not (text or tools or error):
            continue
        cost = info.get("cost")
        turns.append(
            {
                "id": info.get("id"),
                "role": info.get("role"),
                "text": text,
                "tools": tools,
                "error": error,
                "at": (info.get("time") or {}).get("created"),
                "cost": round(float(cost), 4) if cost else None,
            }
        )
    return turns


def conversation(build: Build) -> Dict[str, Any]:
    messages = _api(build, "GET", f"/session/{build.session_id}/message")
    statuses = _api(build, "GET", "/session/status") or {}
    status = (statuses.get(build.session_id) or {}).get("type", "idle")
    turns = to_turns(messages)
    cost = sum(t["cost"] or 0 for t in turns)
    busy = status != "idle"
    if busy and cost >= budget(build):
        # The watcher's job, done here too: it does not outlive a restart.
        abort(build)
        build.stopped_for_budget = True
        _update(build)
        busy = False
    return {
        "busy": busy,
        "interrupted": not busy and interrupted(messages),
        "turns": turns,
        "costUsd": round(cost, 2),
        "budgetUsd": budget(build),
        "overBudget": cost >= budget(build),
        "stoppedForBudget": build.stopped_for_budget,
    }


def interrupted(messages: List[Dict[str, Any]]) -> bool:
    """The agent stopped part-way (its server restarted): its last message
    ended mid-work, not with a reply ("stop") or an error such as Stop."""
    last = (messages or [{}])[-1].get("info") or {}
    return (
        last.get("role") == "assistant"
        and last.get("finish") != "stop"
        and not last.get("error")
    )


ROLEPLAY_DIR = re.compile(rf"^{builder.APP}/app/roleplays/([a-z0-9_]+)/")


def files(build: Build) -> List[Dict[str, str]]:
    """What the build changed since it started, untracked files included."""
    cwd = Path(build.worktree)
    changed = []
    for line in _git("status", "--porcelain", "-uall", cwd=cwd).splitlines():
        path = line[3:]
        if "__pycache__" in path or path.endswith((".pyc", "/.env")):
            continue
        changed.append({"status": line[:2].strip(), "path": path})
    return changed


def roleplay_of(build: Build) -> Optional[Dict[str, str]]:
    """The roleplay the build is writing: its package and code, once it has one."""
    for item in files(build):
        found = ROLEPLAY_DIR.match(item["path"])
        if not found:
            continue
        package = found.group(1)
        source = _app_dir(build) / "app" / "roleplays" / package / "roleplay.py"
        code = CODE.search(source.read_text()) if source.exists() else None
        if code:
            return {"package": package, "code": code.group(1)}
    return None


def verify(build: Build) -> Dict[str, Any]:
    """Start the builder's check in the build; its result lands on the build."""
    found = roleplay_of(build)
    if found is None:
        build.verify = {"status": "none", "markdown": "No roleplay written yet."}
        _update(build)
        return build.verify
    clash = code_problem(build)
    if clash:
        build.verify = {"status": "done", "ok": False, "markdown": clash, **found}
        _update(build)
        return build.verify
    started_on = _package_hash(build, found)
    build.verify = {"status": "running", "startedAt": time.time()}
    _update(build)
    out = builds_dir() / f"{build.id}.verify"

    def run() -> None:
        done = subprocess.run(
            [
                sys.executable,
                "-m",
                "app.core.roleplay_lab.devtools.builder",
                "verify",
                found["code"],
                "--package",
                found["package"],
                "--base",
                build.base_commit,
                "--out",
                str(out),
            ],
            cwd=_app_dir(build),
            env=_agent_env(build.model),
            capture_output=True,
            text=True,
        )
        report = out / "report.md"
        latest = get(build.id) or build
        ended_on = _package_hash(build, found)
        latest.verify = {
            "status": "done",
            "ok": done.returncode == 0,
            "markdown": report.read_text() if report.exists() else done.stderr[-2000:],
            # What it passed on; nothing when the files changed while it ran.
            "sha256": ended_on if ended_on == started_on else None,
            **found,
        }
        _update(latest)

    threading.Thread(target=run, daemon=True).start()
    return build.verify


# -- publishing ---------------------------------------------------------------------

MANIFEST_ID = re.compile(r'RoleplayManifest\(\s*id="([a-z0-9-]+)"')


def _package_dir(build: Build, found: Dict[str, str]) -> Path:
    return _app_dir(build) / "app" / "roleplays" / found["package"]


def _package_hash(build: Build, found: Dict[str, str]) -> str:
    return bundles.pack(_package_dir(build, found))["sha256"]


def package(build: Build, draft: bool = False) -> Dict[str, Any]:
    """The build's roleplay, packed for ally-be: its files, their hash, and
    whether it may be published — every import allowed, its code the build's,
    and the check passed on exactly these files. ``draft`` packs it as it is,
    for safekeeping, whatever its state."""
    found = roleplay_of(build)
    empty = {"files": {}, "sha256": "", "sizeBytes": 0}
    if found is None:
        problems = ["No roleplay has been written yet."]
        return {
            "ok": False,
            "problems": problems,
            "roleplayId": None,
            "code": None,
            "package": None,
            "checkReport": None,
            **empty,
        }
    packed = bundles.pack(_package_dir(build, found))
    source = packed["files"].get("roleplay.py", {}).get("text", "")
    manifest = MANIFEST_ID.search(source)
    problems = [] if draft else _publish_problems(build, found, packed, manifest)
    return {
        "ok": not problems,
        "problems": problems,
        "roleplayId": manifest.group(1) if manifest else None,
        "code": found["code"],
        "package": found["package"],
        "checkReport": (build.verify or {}).get("markdown"),
        **packed,
    }


def _publish_problems(
    build: Build,
    found: Dict[str, str],
    packed: Dict[str, Any],
    manifest: Optional[re.Match],
) -> List[str]:
    problems = bundles.import_problems(
        bundles.python_sources(packed["files"]), found["package"]
    )
    if manifest is None:
        problems.append("roleplay.py has no RoleplayManifest with an id.")
    clash = code_problem(build)
    if clash:
        problems.append(clash)
    check = build.verify or {}
    if check.get("status") != "done" or not check.get("ok"):
        problems.append("Run the check, and publish once it passes.")
    elif check.get("sha256") != packed["sha256"]:
        problems.append("The roleplay changed since its check passed: run it again.")
    return problems


def summary(build: Build) -> Dict[str, Any]:
    return {
        "id": build.id,
        "title": build.title,
        "createdBy": build.created_by,
        "createdAt": build.created_at,
        "branch": build.branch,
        "roleplay": roleplay_of(build),
        "code": build.code,
        "model": build.model or "openai/gpt-5.5",
        "codeProblem": code_problem(build),
        "verify": build.verify,
        "running": _alive(build),
    }
