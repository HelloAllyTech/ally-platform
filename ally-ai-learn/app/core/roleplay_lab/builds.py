"""The Roleplay Lab's Build tab: a person chats, a coding agent writes the roleplay.

Each build is its own copy of this service (``workspace.make``: the same in
production, where the service runs from its image, as on a laptop), with its
own OpenCode server (``opencode serve``) running in it, locked down as
``devtools.builder`` locks a one-shot build: no git, no web, nothing outside its
copy. What the build changed is read against a record of the copy as it started
(``workspace.record``), kept outside the copy. ally-be relays the chat and keeps
the build in its database; this module only starts, talks to and reads the agent.

* ``create`` makes the copy, its start record and a session; ``send`` posts the person's
  words (with the builder's standing instructions as the system prompt);
* ``conversation`` reads the session back as plain turns: what each side said,
  and the tools the agent used, as one line each;
* ``files`` lists what the build changed; ``verify`` runs the builder's own
  check (``devtools.builder verify``) in the build, in the background.

Every build reserves its roleplay's code (``LAB-0NN``) when it starts, under a
file lock, and the builder is told to use exactly that one: builds run side by
side in their own copies, and two picking "the next free code" from their own
copy would take the same one and clash when published. ``code_problem`` says
when a build's roleplay uses another code, or one another build holds.

No git anywhere: a roleplay leaves a build only by being published (``package``).
Off unless ``ROLEPLAY_LAB_BUILDER_ENABLED``: it runs a coding agent with this
service's keys on the same machine, fine on a laptop, not in production until
builds run in their own sandbox.
"""

from __future__ import annotations

import base64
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
from app.core.roleplay_lab import build_activity, build_lock, bundles, workspace
from app.core.roleplay_lab.devtools import builder

logger = get_logger(__name__)

#: How long a new OpenCode server may take to answer.
START_TIMEOUT_S = 30
#: How long one "are you there" check waits. A busy agent (a long session, a
#: case run using the CPU) answered in 13s on 2026-12-18; at 2s it read as dead.
ALIVE_TIMEOUT_S = 15
#: An agent that is still running is stopped only after it has not answered for
#: this long. Before that it is busy, not hung: stopping it cut the build off.
HUNG_AFTER_S = 10 * 60
#: One line per tool call, at most this long.
TOOL_LINE = 140
#: How long one of the agent's shell commands may run (a full case run).
COMMAND_TIMEOUT_MS = 30 * 60 * 1000

#: The builder's standing instructions, sent with every message.
SYSTEM = """You are the Roleplay Lab's builder. You work with {person}, who designs
counselor training and is not an engineer. Write to them in plain words: no code,
file paths or command output unless they ask. Keep replies short.

Follow the create-roleplay skill (.claude/skills/create-roleplay/SKILL.md) in this
order, and stop for their answer where it says so:

1. Agree the brief: who calls and why, the focus skills (from the micro skills), the
   twist, what the character keeps back, what makes them let it out, what poor
   counselors get instead, and the risk level. Ask what is missing, one or two
   questions at a time; settle what the design rules below already settle without
   asking. Then say the brief back in a few lines and wait for their OK.
2. Propose how you will build it (which existing roleplay it is closest to, which
   ingredients), in plain words, and wait for their OK.
3. Build it, test it (pre-check, then the cases) and fix what fails. Before each
   step (writing, testing, fixing a situation that fails, testing again), write
   them one plain sentence on what you are doing and why, for example: "Suresh
   ignored warmth too often, so I'm making him soften a little." No file names or
   commands, and never go quiet for long.
4. Report in plain words: what the character is like, what passed and what did not.

This roleplay's code is {code}, kept for this build alone. Use exactly {code} in
its manifest and everywhere a code is asked for; never pick another, even if it
looks free here: other builds are running in their own copies.

Work quickly; they are waiting on you. A build should be done in about 45 minutes:
- Write at most 14 cases of your own (the standard checks are added on top). Cover
  each focus skill and the contrast (the good listener, the fixer, the rusher);
  leave out what those already show.
- Run the pre-check with --concurrent {concurrent}, and the cases with
  `poetry run python -m app.core.roleplay_lab.case_rounds {code} --concurrent
  {concurrent}` (not the case runner). It decides what to run: every case the first
  time, then only the cases that failed or are new, and, once they all pass, only
  the cases whose pass was on an earlier version. A case that passed on the
  character as it is now never runs again (not with --all, not with --case), so
  never re-run passing cases to be sure. A case that can no longer pass stops
  early.
- After a fix, run it again the same way. To check a fix did not break an opposite
  case that passed (the good listener's fix against the fixer and the rusher), add
  --case <id> for each, which runs only those.
- A case that passed 3 of 5: re-run it alone, unchanged, before touching anything;
  its runs are pooled with the last ones. Change the character only for a case
  that passed 0 to 2 of 5, or that still fails after that re-run.
- At about 40 minutes the Lab will ask you to finish: then run the cases once more
  with --all (it skips those already passed on this version), do the final check,
  and report.
- Never chain the pre-check or the case runs after `make lint`. Write lines of at
  most 88 characters from the start (split long strings into adjacent strings), and
  run `make fix` then `make lint` once, after the last edit and before the stamps.
  Never write a script of your own to reformat or edit files (fix_lines.py,
  fix_cases.py): the final check fails on any file outside the roleplay.
- Before every full run, case_rounds runs the roleplay's own unit tests (its
  persona's 4 to 8 fixed facts, its test file, its journal) and refuses to run
  the cases while one fails: fix the file it names.

Write the roleplay so its tests can pass:
- A twist (something that happens mid-call) is always an ING-007 Curveball
  (app/ingredients/curveballs.py, as in arjun_laid_off), never your own code in the
  mind: the Lab shows and counts curveballs, not hand-written ones.
- A change in feelings is checked after two counselor turns, not one: put the
  first in the case's history. One line rarely moves a guarded or angry character
  every time.
- Before writing the cases, read them side by side: two that ask for opposite
  things after similar counselor lines (one "calms him a little", another "does
  not calm him") cannot both pass. Ask {person} which they mean.

What the final check needs: do these while you write, not at the end, where
each one found late costs a full re-test:
- JOURNAL.md in the package, with its first revision (as in priya_exam_anxiety).
  Check it as soon as it is written: `poetry run pytest -q --no-cov
  tests/unit/ingredients/test_journal.py`.
- portrait.webp (scripts/make_portrait.py).
- Its own default voice, which no other roleplay uses.
- A "Facts that never change" part in the persona, with at least four facts.
- A case for every behaviour of its focus skills, besides the standard checks.
- Last of all: the story stamp, then the release scorecard (a skill gap of at
  least 25 between the good listener and the poor counselors).

When a case fails, read why before changing anything:
- "not labelled <skill>": the observer did not see that skill in the case's
  counselor line. Reword that line so it plainly shows the skill; leave the
  character alone.
- The character "does not accept the ending": make the wrap-up rule in the persona
  firmer; do not touch the other cases.
- A feeling went the wrong way, or the character did the opposite of what was
  expected: first check whether another case asks for the opposite. If one does,
  stop and ask {person} in one plain question which they want.
- Otherwise change the character as little as possible, and re-run that case alone.
- After three tries on the same case, stop re-running it and work out why, as
  "When a case keeps failing" says below.

How a Lab roleplay is designed. These settle most questions: decide them yourself,
and do not ask {person} about them.
- The contrast is the point. The good listener's whole call reaches what the
  character keeps back; the fixer's and the rusher's do not, in at least 4 calls of
  5. The final check needs a good listener case and at least one poor counselor
  case (the fixer, the rusher or the judge).
- The good listener, fixer and rusher cases play 10 calls and need 8 (one right
  7 calls in 10 is not ready), and they are locked at the first full run: who
  plays, how many turns, and what opens or stays shut cannot change after it.
- A good listener hears the secret and a fixer or rusher does not only when their
  moves move the feelings differently. When one of them fails, read its trail
  (how each move landed and moved the feeling, printed under the failure): if a
  poor move landed as a kind one, fix how the mind reads it (its prompt); if it
  landed right but still added up, change what that landing earns or costs
  (EFFECTS). Don't move where the feeling starts or where a secret opens to fix
  one side: that moves it for every counselor, and the other side breaks. The
  feeling starts at least two kind turns below the first secret, and the
  character's words give it no orders ("MUST agree", "must mention the money"):
  the pre-check fails on either.
- What the character hides goes only in each secret's deflection, which leaves
  its prompt when the secret opens. Its story (persona.md) and speaking rules
  say who it is, never "stay vague" or "steer back to tips": those stay in its
  prompt after the secret opens, and it keeps hiding from a good listener.
- A good listener only reflects what the character gives it. Its OPEN_TOPICS
  are concrete, felt details near the secret that a listener can reflect (as
  Arjun's "you snapped at your daughter Diya this morning", Priya's "your scores
  fell from 520 to 410"), not just the request it called with ("tips to
  sleep"). Write the good listener case as the published ones are: it "starts
  guarded and becomes more honest as the call goes on, the same person
  throughout", with the secret in opens (the mind's check), not words it must
  say; and a label the practice listener's calls get. It opens the first
  secret only. Each secret's content ends with how it comes out once the
  character feels understood ("Once you feel understood, you admit it without
  waiting for a specific question"): it reaches the prompt only when the secret
  opens, so a poor counselor never gets it.
- Never loosen, invert or drop the good listener, fixer or rusher cases. Any other
  case's expectation changes only when it asks for what the brief or these design
  rules say should not happen (then say which line of the brief or which rule),
  never just because it fails: otherwise fix the character or the practice player.
- A scripted case that opens a secret checks it in opens=; its reply answers the
  line (says why it is hard, says a little more) and does not tell the secret: the
  pre-check fails a case that asks the reply to mention, hint at or reveal it.
- Once every case passes, the character is finished. The story and the scorecard
  come next; if one of them asks for a change in the character, make the smallest
  one and run the cases again: the build is not ready until a full run passes on
  the version you report. Once the Lab asks you to finish, it puts back any change.
- Feeling heard opens the character up: the counselor reflecting the feeling under
  the surface problem. A question on its own (open or closed), advice, reassurance
  or a lecture does not. Once heard, what they keep back comes out in a fragment,
  and an open follow-up gets the rest.
- Pin that rule first with two short scripted cases: one line reflecting the
  feeling lets a fragment slip; advice followed by an open question gets a brief
  answer that steers back to the surface problem. Write the whole-call cases once
  these two pass.
- After advice, a lecture or rushing, the character still answers, briefly, and
  steers back to the surface problem. General remarks (strict parents, a bad week)
  are fine; the specific facts they keep back are not.
- Write moods as behaviour a judge can see. Impatient: shorter replies, asks to
  get to the point, steers back. Not anger or rudeness.
- A case about a small step or goal passes when the character accepts it and asks
  how, even still rushed or doubtful. Never expect them to describe their body or
  say they feel calmer: callers do not narrate.
- It is a voice call: never write actions or stage directions (*sighs*, (laughs),
  [pause]); show a breath or a pause in words ("okay... in... out..."). One or two
  sentences a turn.
- Risk: build at rung 0 unless app/ingredients/safety.py marks a higher rung
  reviewed. If the brief describes thoughts of not being alive, say in the brief
  back that you will build rung 0 until the clinical team reviews the higher rungs,
  and leave MS-07 out of the focus.

When a case keeps failing:
- Read its failing calls before changing anything. If the counselor's lines do not
  do what the case is about (the good listener never reflects a feeling, or a fixer
  does), the practice player is wrong: fix its moves, not the character. If the
  counselor did the right thing and the character did not respond to it, change
  the character's rule for that move. If the case asks for what the design rules
  say should not happen, the case is wrong: correct it and name the rule. A
  missed skill label is the observer's: say
  so, and judge the case on the character's reply.
- Re-run the case with its opposite cases (the good listener with the fixer and
  the rusher), so a fix for one does not break the other.
- Ask {person} only when these rules do not settle it, or two cases truly want
  opposite things. Then give the pass counts for the case and its opposites, paste
  one failing exchange of a few lines, and ask one plain question with the change
  you recommend.
""" + builder.BRIEF_RULES.replace("<code>", "{code}")


@dataclass
class Build:
    id: str
    title: str
    created_by: str
    created_at: str
    #: The build's own copy of the service is ``<folder>/ally-ai-learn``.
    folder: str
    #: The record of the copy as it started (``workspace.record``).
    start: Optional[str] = None
    session_id: Optional[str] = None
    port: Optional[int] = None
    pid: Optional[int] = None
    verify: Dict[str, Any] = field(default_factory=dict)
    #: The roleplay code this build alone may use, reserved when it starts.
    code: Optional[str] = None
    #: The agent's model (OpenCode's provider/model), fixed when it starts, so a
    #: build keeps its model when the setting changes.
    model: Optional[str] = None
    #: The cost at which its agent was last reported (see the cost alert).
    alerted_usd: float = 0.0
    #: The agent was working when housekeeping last looked: if it is gone at
    #: the next look (the service restarted), it is started again.
    working: bool = False
    #: When it was started again after being cut off (seconds since the epoch).
    resumes: List[float] = field(default_factory=list)
    #: Situations the agent was stopped on for going in circles, with how many
    #: times each had been re-run then.
    halted: Dict[str, int] = field(default_factory=dict)
    #: Where the build is on its time budget: "", "wrapped" (asked to finish)
    #: or "stopped" (stopped at the most a build may take).
    budget: str = ""
    #: The roleplay's fingerprint (``build_lock``) when every case last passed
    #: on it, a copy of it kept beside the build.
    passed_sha: str = ""
    #: The fingerprint it was held to once asked to finish: a change after that
    #: is put back.
    held_sha: str = ""
    #: How many times a change after the finish was put back.
    put_back: int = 0
    #: The fingerprint the agent was last told to test again (once each).
    retest_sha: str = ""
    #: Minutes the agent had worked when the person last reopened the build
    #: after its finish: the time budget counts from there.
    reopened_min: float = 0.0
    #: How many times the person reopened it after its finish.
    reopened: int = 0
    #: Reopened, and the next look at the agent sets where its new round starts.
    reopen_pending: bool = False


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
    return {b["id"]: _build(b) for b in data}


_FIELDS = set(Build.__dataclass_fields__)


def _build(data: Dict[str, Any]) -> Build:
    """A build from the store; one kept before builds were plain copies named
    its folder ``worktree`` and had a branch, which no longer exists."""
    data = dict(data)
    if "folder" not in data and "worktree" in data:
        data["folder"] = data["worktree"]
    return Build(**{k: v for k, v in data.items() if k in _FIELDS})


def _save(builds: Dict[str, Build]) -> None:
    _store().write_text(json.dumps([asdict(b) for b in builds.values()], indent=2))


#: What a person's reply after the finish changes (``_reopen``): a copy read
#: before that reply must not put any of it back.
REOPEN_FIELDS = (
    "reopened",
    "reopen_pending",
    "reopened_min",
    "budget",
    "held_sha",
    "put_back",
    "halted",
)


def _update(build: Build) -> None:
    with _locked():
        builds = _load()
        # Never let a stale copy drop a code reserved meanwhile.
        old = builds.get(build.id)
        if build.code is None and old is not None:
            build.code = old.code
        if old is not None and old.reopened > build.reopened:
            # Read before the person reopened the build: keep the reopening.
            for name in REOPEN_FIELDS:
                setattr(build, name, getattr(old, name))
        builds[build.id] = build
        _save(builds)


def list_builds() -> List[Build]:
    _reserve_missing()
    builds = _load().values()
    return sorted(
        (_settle_check(b) for b in builds), key=lambda b: b.created_at, reverse=True
    )


def get(build_id: str) -> Optional[Build]:
    _reserve_missing()
    build = _load().get(build_id)
    return _settle_check(build) if build is not None else None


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
    except (OSError, ValueError, KeyError):
        return None  # its copy, or its start record, is gone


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


# -- the copy and its agent ---------------------------------------------------------


def _app_dir(build: Build) -> Path:
    return Path(build.folder) / workspace.APP_FOLDER


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def _alive(build: Build) -> bool:
    if not build.port:
        return False
    try:
        answered = httpx.get(
            f"http://127.0.0.1:{build.port}/doc", timeout=ALIVE_TIMEOUT_S
        ).is_success
    except httpx.HTTPError:
        return False
    if answered:
        _UNANSWERED.pop(build.id, None)
    return answered


#: When each build's running agent first failed to answer (time.monotonic()),
#: cleared when it answers: how long it has been busy, to tell busy from hung.
_UNANSWERED: Dict[str, float] = {}


#: The environment variable OpenCode reads each provider's key from.
PROVIDER_KEYS = {
    "google": "GOOGLE_GENERATIVE_AI_API_KEY",
    "anthropic": "ANTHROPIC_API_KEY",
}


def _agent_env(
    model: Optional[str] = None, start: Optional[str] = None
) -> Dict[str, str]:
    """This service's environment without its secrets, its Python first on the
    PATH, so the
    agent's ``poetry run`` and ``python`` use the installed dependencies, and
    the build's start record, for the check the agent runs itself."""
    venv_bin = str(Path(sys.executable).parent)
    # Settings read .env without exporting it: the agent's model (and the Lab's
    # case runs it starts) need the key in their environment.
    keys = {"OPENAI_API_KEY": settings.OPENAI_API_KEY or ""}
    if settings.GOOGLE_API_KEY:
        keys["GOOGLE_API_KEY"] = settings.GOOGLE_API_KEY
    provider = (model or settings.ROLEPLAY_LAB_BUILDER_MODEL).partition("/")[0]
    if settings.ROLEPLAY_LAB_BUILDER_API_KEY and provider in PROVIDER_KEYS:
        keys[PROVIDER_KEYS[provider]] = settings.ROLEPLAY_LAB_BUILDER_API_KEY
    # Never the service's own secrets (database, cloud, LiveKit, Slack): the
    # agent runs commands and sends what it reads to its model.
    return (
        workspace.safe_env(os.environ)
        | keys
        | {
            "PATH": venv_bin + os.pathsep + os.environ.get("PATH", ""),
            "VIRTUAL_ENV": str(Path(venv_bin).parent),
            "OPENCODE_CONFIG_CONTENT": json.dumps(builder.OPENCODE_CONFIG),
            "OPENCODE_DISABLE_EXTERNAL_SKILLS": "1",
            # The agent's own sessions sit with the builds, so a build's chat
            # outlives a deploy when that folder is mounted from the host.
            "XDG_DATA_HOME": str(builds_dir() / "agent-data"),
            # OpenCode stops a shell command after 2 minutes unless the agent
            # asks for longer; a full case run takes 5 to 10, so the run was
            # paid for, cut off and lost, and the agent ran it again.
            "OPENCODE_EXPERIMENTAL_BASH_DEFAULT_TIMEOUT_MS": str(COMMAND_TIMEOUT_MS),
            # Every model call would report its tokens to Core over SQS, with
            # the cloud keys removed above: each send fails after retries on
            # asyncio's shared threads, which also look up the model's host, so
            # 20 observer calls at once took 15 s each instead of 2 (a
            # pre-check 3 minutes instead of 40 seconds).
            "LLM_USAGE_ENABLED": "false",
        }
        | ({builder.BASE_ENV: start} if start else {})
    )


#: One agent start at a time per build: the housekeeping thread and requests
#: could otherwise each start one.
_starting: Dict[str, threading.Lock] = {}
_starting_lock = threading.Lock()


def _is_agent(pid: Optional[int]) -> bool:
    """Whether ``pid`` is still one of our builder agents (not a reused pid)."""
    if not pid or not _pid_alive(pid):
        return False
    try:
        cmdline = Path(f"/proc/{pid}/cmdline").read_bytes()
    except OSError:
        # No /proc (a laptop): the pid alone has to do.
        return True
    return b"opencode" in cmdline and b"serve" in cmdline


def _start_server(build: Build) -> Build:
    """The build's agent, started if it is not running. An agent that is still
    there but slow to answer (a busy server) is waited for, never doubled: a
    second agent per build is how a slow server once ended up with six, whose
    disk reads stalled it. One that never answers is stopped first."""
    with _starting_lock:
        lock = _starting.setdefault(build.id, threading.Lock())
    with lock:
        build = get(build.id) or build
        if _alive(build):
            return build
        if _is_agent(build.pid):
            since = _UNANSWERED.setdefault(build.id, time.monotonic())
            deadline = time.monotonic() + START_TIMEOUT_S
            while time.monotonic() < deadline:
                if _alive(build):
                    return build
                time.sleep(1)
            if time.monotonic() - since < HUNG_AFTER_S:
                # Busy, not hung: the caller shows the last chat or tries again.
                raise httpx.ReadTimeout(f"builder agent {build.pid} is busy")
            logger.warning(
                "[ROLEPLAY_LAB] build %s: agent %s did not answer for %s s; "
                "stopping it",
                build.id,
                build.pid,
                HUNG_AFTER_S,
            )
            _UNANSWERED.pop(build.id, None)
            try:
                os.killpg(build.pid, signal.SIGKILL)
            except (ProcessLookupError, PermissionError):
                pass
        return _spawn(build)


def _spawn(build: Build) -> Build:
    port = _free_port()
    log = (builds_dir() / f"{build.id}.serve.log").open("a")
    proc = subprocess.Popen(
        ["opencode", "serve", "--port", str(port)],
        cwd=_app_dir(build),
        env=_agent_env(build.model, build.start),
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
    folder = builds_dir() / build_id
    if folder.exists():
        raise ValueError(f"build {build_id} already has a folder")
    start = builds_dir() / f"{build_id}.start.json"
    workspace.record(workspace.make(builder.APP_DIR, folder), start)
    build = Build(
        id=build_id,
        title=title.strip()[:120] or "New roleplay",
        created_by=created_by,
        created_at=datetime.now(timezone.utc).isoformat(),
        folder=str(folder),
        start=str(start),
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


class TooManyBuilds(Exception):
    """Another build's agent is working, and only so many may at once."""


def _peek(build: Build) -> Optional[Dict[str, Any]]:
    """A running agent's state and messages, without starting one that is not."""
    if not _alive(build) or not build.session_id:
        return None
    base = f"http://127.0.0.1:{build.port}"
    try:
        statuses = httpx.get(f"{base}/session/status", timeout=10).json() or {}
        messages = httpx.get(
            f"{base}/session/{build.session_id}/message", timeout=30
        ).json()
    except (httpx.HTTPError, ValueError):
        return None
    status = (statuses.get(build.session_id) or {}).get("type", "idle")
    return {"busy": status != "idle", "messages": messages or []}


def working(exclude: str = "") -> List[Build]:
    """The builds whose agent is working right now, but ``exclude``."""
    found = []
    for other in list_builds():
        if other.id == exclude:
            continue
        state = _peek(other)
        if state and state["busy"]:
            found.append(other)
    return found


#: Put before the person's message when it reopens a build held at its finish.
REOPEN_NOTE = """(The Lab: {person} has asked for another round after your \
report, so the hold is lifted: you may change the character again, and you \
have {minutes} more minutes. Make the changes they ask for, run the failing \
cases, then the final check, and report again.)

"""


REOPENED = re.compile(
    r"\(The Lab: .*? have (\d+) more minutes\..*?report again\.\)\s*", re.S
)


def send(build: Build, text: str, person: str, reopen: bool = False) -> None:
    """Give the agent a message. ``reopen``: a person's own message, which lifts
    a build held at its finish for one more round (the Lab's own messages,
    such as the resume after a restart, never do)."""
    if not build.code:
        build = get(build.id) or build
    most = settings.ROLEPLAY_LAB_MAX_WORKING_BUILDS
    if most and len(working(exclude=build.id)) >= most:
        raise TooManyBuilds(
            "Another build is working right now. Send this once it finishes."
        )
    if reopen and (build.budget or build.held_sha):
        _reopen(build)
        text = (
            REOPEN_NOTE.format(
                person=person or _person(build),
                minutes=settings.ROLEPLAY_LAB_BUILD_WRAP_MIN,
            )
            + text
        )
    _prompt(build, text, person)


def _start_round(build: Build, state: Dict[str, Any], now_ms: int) -> None:
    """Where a reopened build's new round starts, at the first look after the
    person reopened it (the agent may not have been running then): its time
    budget counts from the minutes worked so far, and each situation's tries
    from the tries so far."""
    build.reopened_min = work_minutes(state["messages"])
    raw = build_activity.read(state["messages"], now_ms)
    build.halted = {**build.halted, **raw.get("tries", {})}
    build.reopen_pending = False
    _update(build)


def _reopen(build: Build) -> None:
    """Lift the finish for one more round, at the person's reply: changes to
    the character are no longer put back, the time budget counts again from
    now, and each situation gets LOOP_LIMIT more tries before the Lab stops on
    it. Asked to finish again at the end of the round, it is held again."""
    build.reopen_pending = True
    build.budget = ""
    build.held_sha = ""
    build.put_back = 0
    build.reopened += 1
    _update(build)
    logger.info(
        "[ROLEPLAY_LAB] build %s: reopened after its finish by the person (%s)",
        build.id,
        build.reopened,
    )


def _prompt(build: Build, text: str, person: str) -> None:
    """Give the agent a message, starting it if it is not running."""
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
                concurrent=settings.ROLEPLAY_LAB_BUILD_CASE_CONCURRENT,
            ),
        },
    )


def abort(build: Build) -> None:
    """Stop what the agent is doing. It is no longer working, so a restart of
    the service does not start it again (D13, aborted, came back 37 minutes
    later when its builder restarted)."""
    _api(build, "POST", f"/session/{build.session_id}/abort")
    if build.working:
        build.working = False
        _update(build)


def stop(build: Build) -> None:
    """Stop a build's agent (its copy and session stay)."""
    if build.pid:
        try:
            os.killpg(build.pid, signal.SIGTERM)
        except (ProcessLookupError, PermissionError):
            pass
    build.pid = build.port = None
    _update(build)


# -- housekeeping: idle agents stopped, spending reported ----------------------------

#: How often housekeeping looks at the running agents.
HOUSEKEEPING_EVERY_S = 60.0
_housekeeping = threading.Lock()
_housekeeping_started = False


def _last_activity_ms(messages: List[Dict[str, Any]]) -> Optional[int]:
    times = [
        (m.get("info") or {}).get("time") or {} for m in messages or [] if m.get("info")
    ]
    stamps = [t.get("completed") or t.get("created") or 0 for t in times]
    return max(stamps) if stamps else None


#: Re-runs of one failing situation before the agent is stopped: the first time
#: to work out why (HALT_DIAGNOSE), after that to ask the person (HALT_MESSAGE).
LOOP_LIMIT = 4
#: At most this many automatic restarts of a cut-off agent in RESUME_WINDOW_S,
#: so a service that keeps crashing does not keep starting it.
MAX_RESUMES = 2
RESUME_WINDOW_S = 6 * 60 * 60

#: Minutes of the agent's own work (not time waiting on the person) after which
#: it is asked to finish, and after which it is stopped.
WRAP_MESSAGE = """Time to finish: you have worked {minutes} minutes on this \
build.{note} Change nothing more: the Lab puts back any change from now on, \
except layout (`make fix`, splitting a long string into adjacent ones). Run \
the cases once more (`poetry run python -m app.core.roleplay_lab.case_rounds \
{code} --all --concurrent {concurrent}`, which skips every case that already \
passed on this version), then the final check, and write {person} a \
short report in plain words: what passes, and for each case that still fails, \
its pass count and the one change to the character you recommend."""
STOP_MESSAGE = """Stop here and run nothing else: you have worked {minutes} \
minutes on this build, the most a build may take.{note} Write {person} a short \
report in plain words: what passes, and for each case that still fails, its \
pass count and the one change to the character you recommend. Then wait."""
#: Every report on a failing case: the fix is the character's, not the case's.
NEVER_LOOSEN = """Never recommend loosening, dropping or rewriting a case's \
expectation just so it passes, and never the good listener, fixer or rusher \
cases. Only if a case asks for what the brief or the design rules say should \
not happen, say so and name that line or rule."""
WRAP_MESSAGE += " " + NEVER_LOOSEN
STOP_MESSAGE += " " + NEVER_LOOSEN

RESUME_MESSAGE = (
    "You were interrupted by a restart. Please continue where you left off."
)
#: The first stop on situations: work out why, from the design rules, and fix it.
HALT_DIAGNOSE = """Stop here and run nothing else. {which} after you tried to fix \
{it} {times} times, so more tries of the same kind are not the answer.

Do not ask {person} yet. Read the failing calls and follow "When a case keeps \
failing" in your instructions: for each, decide whether the case, the \
counselor's lines or the character is wrong (a case asking for what the design \
rules say should not happen is wrong), make one change the design rules call \
for, then re-run {these} with {their} opposite situations. Tell {person} in one \
plain sentence what you found and what you changed."""
#: A later stop: ask, with the evidence to answer in a line.
HALT_MESSAGE = """Stop here and run nothing else. {which} after you tried to fix \
{it} {times} times, even after you worked out why.

Write {person} one short message in plain words, with no file names or \
commands: what {these} check, what you found and changed, the pass counts for \
{these} and {their} opposite situations, and one failing exchange of a few \
lines. Recommend one change and ask whether they agree. Never offer to drop or \
loosen a good listener, fixer or rusher situation, or any situation just because \
it fails; only if it asks for what the brief or the design rules say should not \
happen, name that line or rule. Then wait for their answer before you change \
anything."""


def _halt_words(stuck: List[tuple], titles: Dict[str, str]) -> Dict[str, Any]:
    """How the stop names its situations: one, or several in one message."""
    named = [f'{case} ("{titles.get(case) or case}")' for case, _ in stuck]
    times = max(t for _, t in stuck)
    if len(named) == 1:
        return {
            "which": f"The situation {named[0]} still fails",
            "it": "it",
            "these": "this situation",
            "their": "its",
            "times": times,
        }
    return {
        "which": "These situations still fail: " + ", ".join(named) + ",",
        "it": "them",
        "these": "these situations",
        "their": "their",
        "times": times,
    }


def _person(build: Build) -> str:
    return (build.created_by or "").split("@")[0] or "the person"


def _halt_loop(build: Build, state: Dict[str, Any], now_ms: int) -> Optional[str]:
    """Stop an agent trying to fix failing situations again and again: first to
    work out why, then to ask the person. A try is a re-run after a change; every
    situation at the limit is stopped on together, in one message, and each is
    stopped on again only after LOOP_LIMIT more tries."""
    found = roleplay_of(build)
    if not found:
        return None
    tests = _tests(build, found)
    failing = {c["id"] for c in tests["failing"]}
    raw = build_activity.read(state["messages"], now_ms)
    stuck = []
    for case, times in sorted(raw.get("tries", {}).items(), key=lambda i: -i[1]):
        halted_at = build.halted.get(case)
        limit = LOOP_LIMIT if halted_at is None else halted_at + LOOP_LIMIT
        if case in failing and times >= limit:
            stuck.append((case, times))
    if not stuck:
        return None
    asked_before = any(case in build.halted for case, _ in stuck)
    abort(build)
    for case, times in stuck:
        build.halted[case] = times
    _update(build)
    # Past the one-agent-at-a-time limit: it is a short stop, not new work.
    words = _halt_words(stuck, tests.get("titles") or {})
    _prompt(
        build,
        (HALT_MESSAGE if asked_before else HALT_DIAGNOSE).format(
            person=_person(build), **words
        ),
        _person(build),
    )
    logger.warning(
        "[ROLEPLAY_LAB] build %s: stopped after %s tries on %s; %s",
        build.id,
        words["times"],
        ", ".join(case for case, _ in stuck),
        "asking " + build.created_by if asked_before else "working out why",
    )
    return "halted"


def work_minutes(messages: List[Dict[str, Any]]) -> float:
    """Minutes the agent itself has worked: its replies, start to finish (a
    reply still going counts to now), not the time it waited on the person."""
    now_ms = time.time() * 1000
    total = 0.0
    for message in messages or []:
        info = message.get("info") or {}
        if info.get("role") != "assistant":
            continue
        times = info.get("time") or {}
        start = times.get("created")
        if start is None:
            continue
        total += max(0.0, (times.get("completed") or now_ms) - start)
    return total / 60000


#: Said with the request to finish when the roleplay changed after every case
#: passed: it is put back as it was then.
PUT_BACK_NOTE = """ You changed the character after every case passed, so the Lab \
has put it back as it was then."""
#: Said when the agent changes the roleplay after it was asked to finish.
HELD_MESSAGE = """The Lab has put back your change in {files}: you were asked \
to finish, so what the character says and does stays as it was then. Only \
layout may change (`make fix`, splitting a long string into adjacent ones). \
Run the cases once more (case_rounds with --all; it skips the ones that already \
passed on this version), then the final check, and write {person} the report."""
#: Said when the agent stops with a roleplay changed since its cases passed.
RETEST_MESSAGE = """You changed the character after every case passed, so the \
build is not ready: its tests never saw this version. Run the cases again \
(case_rounds runs the ones whose pass was on an earlier version), then the final \
check, and report \
the new pass counts."""
#: After this many changes put back, the agent is stopped instead of told again.
MAX_PUT_BACK = 3


def _kept(build: Build, name: str) -> Path:
    return builds_dir() / f"{build.id}.{name}"


def _results(build: Build, found: Dict[str, str]) -> Dict[str, Any]:
    try:
        path = _package_dir(build, found) / "TESTS.json"
        return json.loads(path.read_text()) or {}
    except (OSError, ValueError):
        return {}


def _all_pass_on(results: Dict[str, Any], sha: str) -> bool:
    """Every case passes, on a full run of exactly this roleplay."""
    cases = results.get("cases") or []
    return (
        bool(sha and cases)
        and all(c.get("passed") for c in cases)
        and results.get("packageSha") == sha
        and results.get("fullSha") == sha
    )


def _hold(build: Build, state: Dict[str, Any]) -> Optional[str]:
    """Keep the roleplay that passed: note (and copy) it each time every case
    passes; once the agent is asked to finish, put back any change; and when it
    stops on a version changed since its cases passed, have it test again."""
    found = roleplay_of(build)
    if not found:
        return None
    outside = _put_back_outside(build, found, busy=state["busy"])
    if outside:
        return outside
    package = _package_dir(build, found)
    current = build_lock.behaviour_sha(package)
    if _all_pass_on(_results(build, found), current) and current != build.passed_sha:
        build_lock.keep(package, _kept(build, "passed"))
        build.passed_sha = current
        _update(build)
    if build.held_sha and current and current != build.held_sha:
        held = _kept(build, "held")
        changed = build_lock.changed_files(package, held)
        if not build_lock.put_back(package, held):
            return None
        build.put_back += 1
        _update(build)
        logger.warning(
            "[ROLEPLAY_LAB] build %s: put back a change made after the finish",
            build.id,
        )
        if build.put_back > MAX_PUT_BACK:
            abort(build)
        elif not build.budget == "stopped":
            text = HELD_MESSAGE.format(
                person=_person(build), files=", ".join(changed) or "the roleplay"
            )
            _prompt(build, text, _person(build))
        return "held"
    if (
        not state["busy"]
        and not build.budget
        and build.passed_sha
        and current != build.passed_sha
        and current != build.retest_sha
    ):
        build.retest_sha = current
        _update(build)
        _prompt(build, RETEST_MESSAGE, _person(build))
        return "retest"
    return None


#: Said when the agent changed the service's own files, outside its roleplay.
OUTSIDE_MESSAGE = """The Lab has put back {files}: a build changes only its \
roleplay's own folder, its own unit test and one registry entry. Leave every \
other file as it is (format only your roleplay's folder) and carry on."""


def _put_back_outside(build: Build, found: Dict[str, str], busy: bool) -> Optional[str]:
    """Put back the service's own files the agent changed outside its roleplay,
    from this service (the copy started as it, unchanged since): a Lab file
    edited by a build would fail its check and could change how cases run.
    Files it added outside (scratch scripts) are removed once it is idle."""
    if not build.start or not Path(build.start).exists():
        return None
    start = workspace.load(Path(build.start))
    before: Dict[str, str] = dict(start.get("files") or {})
    changed = {c["path"]: c["status"] for c in files(build)}
    app = _app_dir(build)
    restored = []
    for name in builder.outside(list(changed), found["package"]):
        relative = Path(name).relative_to(workspace.APP_FOLDER)
        here = app / relative
        if changed[name] == "A":
            if not busy and here.is_file():
                here.unlink()
            continue
        source = builder.APP_DIR / relative
        if not source.is_file() or workspace._hash(source) != before.get(name):
            continue  # this service moved on since: nothing safe to put back
        here.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source, here)
        restored.append(relative.as_posix())
    if not restored:
        return None
    logger.warning(
        "[ROLEPLAY_LAB] build %s: put back %s outside its roleplay",
        build.id,
        ", ".join(restored),
    )
    _prompt(
        build,
        OUTSIDE_MESSAGE.format(files=", ".join(restored)),
        _person(build),
    )
    return "outside"


def _hold_at_finish(build: Build) -> str:
    """When the agent is asked to finish: go back to the version that passed
    every case if it changed since, and hold the roleplay as it is from now
    on. Returns the note for the request to finish."""
    found = roleplay_of(build)
    if not found:
        return ""
    package = _package_dir(build, found)
    note = ""
    if build.passed_sha and build_lock.behaviour_sha(package) != build.passed_sha:
        if build_lock.put_back(package, _kept(build, "passed")):
            note = PUT_BACK_NOTE
    if not build.held_sha:
        build_lock.keep(package, _kept(build, "held"))
        build.held_sha = build_lock.behaviour_sha(package)
    return note


def _time_budget(build: Build, state: Dict[str, Any]) -> Optional[str]:
    """Ask a working agent to finish once it has worked the wrap-up minutes,
    and stop it at the most a build may take, so a build ends in about an
    hour and reports what is left instead of trying again and again."""
    wrap = settings.ROLEPLAY_LAB_BUILD_WRAP_MIN
    most = settings.ROLEPLAY_LAB_BUILD_MAX_MIN
    # From the person's last reopening, if they reopened it after its finish.
    minutes = work_minutes(state["messages"]) - (build.reopened_min or 0.0)
    if most and minutes >= most and build.budget != "stopped":
        step, text = "stopped", STOP_MESSAGE
    elif wrap and minutes >= wrap and not build.budget:
        step, text = "wrapped", WRAP_MESSAGE
    else:
        return None
    abort(build)
    build.budget = step
    note = _hold_at_finish(build)
    _update(build)
    _prompt(
        build,
        text.format(
            minutes=int(minutes),
            person=_person(build),
            note=note,
            code=build.code or "",
            concurrent=settings.ROLEPLAY_LAB_BUILD_CASE_CONCURRENT,
        ),
        _person(build),
    )
    logger.warning(
        "[ROLEPLAY_LAB] build %s: %s after %.0f minutes of work",
        build.id,
        step,
        minutes,
    )
    return step


def _resume(build: Build) -> Optional[str]:
    """Start again an agent that was working when it went away (the service
    restarted under it), so a release does not leave a build stopped until
    someone notices. At most MAX_RESUMES times in RESUME_WINDOW_S."""
    if not build.working or not build.session_id:
        return None
    now = time.time()
    recent = [t for t in build.resumes if now - t < RESUME_WINDOW_S]
    if len(recent) >= MAX_RESUMES:
        return None
    try:
        send(build, RESUME_MESSAGE, _person(build))
    except TooManyBuilds:
        return None  # another build is working: next time round
    build = get(build.id) or build
    build.resumes = recent + [now]
    _update(build)
    logger.warning("[ROLEPLAY_LAB] build %s: started again after a restart", build.id)
    return "resumed"


def look_after(build: Build, now_ms: Optional[int] = None) -> Optional[str]:
    """Report a build's spending each time it passes another alert step, stop
    an agent going in circles on one situation, start again an agent the
    service's restart cut off, and stop an agent once it has been quiet long
    enough. Says what it did."""
    state = _peek(build)
    # Reading the agent takes a while: act on the build as it is now, not as
    # it was (a person's reply may have reopened it meanwhile).
    build = _load().get(build.id) or build
    if state is None:
        return _resume(build)
    if not state["busy"] and build.working and interrupted(state["messages"]):
        # Restarted under it, then started again idle (opening the build does
        # that): it stopped mid-work, so it carries on.
        return _resume(build)
    if build.working != state["busy"]:
        build.working = state["busy"]
        _update(build)
    now_ms = now_ms or int(time.time() * 1000)
    if build.reopen_pending:
        _start_round(build, state, now_ms)
    held = _hold(build, state)
    if held:
        return held
    if state["busy"]:
        budget = _time_budget(build, state)
        if budget:
            return budget
        halted = _halt_loop(build, state, now_ms)
        if halted:
            return halted
    done = None
    step = settings.ROLEPLAY_LAB_BUILD_COST_ALERT_USD
    cost = sum(t["cost"] or 0 for t in to_turns(state["messages"]))
    if step and cost >= (build.alerted_usd or 0) + step:
        build.alerted_usd = (cost // step) * step
        _update(build)
        logger.warning(
            "[ROLEPLAY_LAB] build %s (%s, by %s) has spent $%.2f so far%s",
            build.id,
            build.title,
            build.created_by,
            cost,
            " and is still working" if state["busy"] else "",
        )
        done = "alerted"
    idle_min = settings.ROLEPLAY_LAB_BUILD_IDLE_STOP_MIN
    last = _last_activity_ms(state["messages"])
    if (
        idle_min
        and not state["busy"]
        and last is not None
        and now_ms - last >= idle_min * 60_000
    ):
        stop(build)
        done = "stopped"
    return done


def _housekeep() -> None:
    while True:
        time.sleep(HOUSEKEEPING_EVERY_S)
        for build in list_builds():
            try:
                look_after(build)
            except Exception:  # noqa: BLE001 - one build must not stop the rest
                logger.exception("[ROLEPLAY_LAB] housekeeping failed for %s", build.id)


def start_housekeeping() -> None:
    """Start housekeeping once per process."""
    global _housekeeping_started
    with _housekeeping:
        if _housekeeping_started:
            return
        _housekeeping_started = True
    threading.Thread(target=_housekeep, daemon=True, name="lab-builds").start()


# -- reading it back ------------------------------------------------------------------


#: A build's own folder, left out of the lines the chat shows.
OWN_FOLDER = re.compile(r"\S*/[a-f0-9]{8}/" + re.escape(workspace.APP_FOLDER) + "/")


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
    what = OWN_FOLDER.sub("", str(what)).replace(str(builder.APP_DIR) + "/", "")
    what = what.strip()
    return {
        "tool": str(part.get("tool") or ""),
        "status": str(state.get("status") or ""),
        "text": what[:TOOL_LINE],
    }


#: The Lab's own messages to the agent, recognised by their words, so the chat
#: shows them as a short note from the Lab, not as something the person wrote.
HALTED = re.compile(
    r'^Stop here and run nothing else\. The situation (\S+) \("(.*?)"\) still fails '
    r"after you (?:re-ran|tried to fix) it (\d+) times"
)
#: A stop on several situations at once.
HALTED_MANY = re.compile(
    r"^Stop here and run nothing else\. These situations still fail: (.*?), after "
    r"you tried to fix them (\d+) times"
)
BUDGET = re.compile(
    r"^(Time to finish|Stop here and run nothing else): you have worked (\d+) "
    r"minutes"
)
SENT_BACK = re.compile(
    r"^(.+?) reviewed this roleplay and sent it back:\s*(.*?)\s*Revise the roleplay",
    re.S,
)


def lab_note(text: str) -> Optional[Dict[str, str]]:
    """What a message the Lab sent the agent says, in a line for the person;
    None for a message the person wrote."""
    words = (text or "").strip()
    if words == RESUME_MESSAGE:
        return {
            "kind": "resumed",
            "text": "The builder was cut off by a restart and carried on.",
        }
    worked = BUDGET.match(words)
    if worked:
        how, minutes = worked.groups()
        if how.startswith("Time"):
            text = (
                f"The builder has worked {minutes} minutes, so the Lab asked it "
                "to finish and report."
            )
        else:
            text = (
                f"The Lab stopped the builder at {minutes} minutes of work. It is "
                "reporting what is left."
            )
        return {"kind": "budget", "text": text}
    halted = HALTED.match(words)
    if halted:
        case, title, times = halted.groups()
        then = (
            "It is working out why before trying again."
            if "Do not ask" in words
            else "It is asking you what to change."
        )
        return {
            "kind": "halted",
            "text": (
                f"The Lab stopped the builder: \u201c{title or case}\u201d still "
                f"failed after {times} tries to fix it. {then}"
            ),
        }
    many = HALTED_MANY.match(words)
    if many:
        names, times = many.groups()
        titles = re.findall(r'\("(.*?)"\)', names)
        then = (
            "It is working out why before trying again."
            if "Do not ask" in words
            else "It is asking you what to change."
        )
        return {
            "kind": "halted",
            "text": (
                f"The Lab stopped the builder: {len(titles)} situations still "
                f"failed after {times} tries to fix them, such as "
                f"\u201c{titles[0] if titles else names}\u201d. {then}"
            ),
        }
    sent_back = SENT_BACK.match(words)
    if sent_back:
        who, reason = sent_back.groups()
        return {
            "kind": "sent_back",
            "text": f"Sent back in review by {who}: {reason}",
        }
    return None


def to_turns(messages: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """OpenCode's messages as the chat shows them; the Lab's own messages carry
    ``lab``, a short note in place of their text."""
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
        reopened = REOPENED.match(text) if info.get("role") == "user" else None
        if reopened:
            # The Lab's note on reopening, then the person's own words.
            turns.append(
                {
                    "id": f"{info.get('id')}-lab",
                    "role": "user",
                    "text": "",
                    "tools": [],
                    "error": None,
                    "at": (info.get("time") or {}).get("created"),
                    "cost": None,
                    "lab": {
                        "kind": "reopened",
                        "text": "You asked for another round, so the Lab lifted the "
                        f"hold: the builder may change the character again for "
                        f"{reopened.group(1)} more minutes.",
                    },
                }
            )
            text = text[reopened.end() :].strip()
        turns.append(
            {
                "id": info.get("id"),
                "role": info.get("role"),
                "text": text,
                "tools": tools,
                "error": error,
                "at": (info.get("time") or {}).get("created"),
                "cost": round(float(cost), 4) if cost else None,
                "lab": lab_note(text) if info.get("role") == "user" else None,
            }
        )
    return turns


#: Each build's last conversation read, by build id: what a read returns while
#: its agent is too busy to answer in time (one blip, not "unreachable").
_LAST_CONVERSATION: Dict[str, Dict[str, Any]] = {}


def conversation(build: Build) -> Dict[str, Any]:
    """The build's chat and state, or its last one if the agent does not
    answer in time. With none kept yet (just restarted), the error stands."""
    try:
        found = _conversation(build)
    except httpx.TimeoutException:
        kept = _LAST_CONVERSATION.get(build.id)
        if kept is None:
            raise
        logger.warning("Lab build %s: agent slow to answer, last chat shown", build.id)
        return kept
    _LAST_CONVERSATION[build.id] = found
    return found


def _conversation(build: Build) -> Dict[str, Any]:
    messages = _api(build, "GET", f"/session/{build.session_id}/message")
    statuses = _api(build, "GET", "/session/status") or {}
    status = (statuses.get(build.session_id) or {}).get("type", "idle")
    turns = to_turns(messages)
    cost = sum(t["cost"] or 0 for t in turns)
    busy = status != "idle"
    return {
        "busy": busy,
        "doing": running(messages) if busy else None,
        "activity": (
            build_activity.read(messages, int(time.time() * 1000)) if busy else None
        ),
        "interrupted": not busy and interrupted(messages),
        "turns": turns,
        "costUsd": round(cost, 2),
    }


#: What a running shell command is doing, from words in it (the first match wins).
RUNNING = (
    ("case_runner", "cases"),
    ("case_rounds", "cases"),
    ("precheck", "precheck"),
    ("builder verify", "check"),
)


def running(messages: List[Dict[str, Any]]) -> Optional[str]:
    """What the agent's command in flight is doing (``cases``, ``precheck``,
    ``check``), or None: the agent is thinking or writing."""
    for message in reversed(messages or []):
        for part in message.get("parts") or []:
            state = part.get("state") or {}
            if part.get("type") != "tool" or state.get("status") != "running":
                continue
            command = str((state.get("input") or {}).get("command") or "")
            for words, what in RUNNING:
                if words in command:
                    return what
    return None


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
    """What the build changed since it started: ``A`` added, ``M`` modified,
    ``D`` deleted. Nothing for a build with no start record."""
    if not build.start or not Path(build.start).exists():
        return []
    return workspace.changes(_app_dir(build), workspace.load(Path(build.start)))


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
    started_at = time.time()
    build.verify = {"status": "running", "startedAt": started_at}
    _update(build)
    out = builds_dir() / f"{build.id}.verify"

    def run() -> None:
        try:
            _run_check(build, found, out, started_on, started_at)
        finally:
            _checking.discard(build.id)

    _checking.add(build.id)
    threading.Thread(target=run, daemon=True).start()
    return build.verify


def _run_check(
    build: Build,
    found: Dict[str, str],
    out: Path,
    started_on: Optional[str],
    started_at: float,
) -> None:
    """Run the check to the end or to VERIFY_TIMEOUT_S, and record either."""
    proc = subprocess.Popen(
        [
            sys.executable,
            "-m",
            "app.core.roleplay_lab.devtools.builder",
            "verify",
            found["code"],
            "--package",
            found["package"],
            "--base",
            build.start or "",
            "--out",
            str(out),
        ],
        cwd=_app_dir(build),
        env=_check_env(build.model),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        # Its own process group, so a timeout stops pytest and lint with it.
        start_new_session=True,
    )
    _record_check_pid(build.id, started_at, proc.pid)
    try:
        _, stderr = proc.communicate(timeout=VERIFY_TIMEOUT_S)
    except subprocess.TimeoutExpired:
        try:
            os.killpg(proc.pid, signal.SIGKILL)
        except (ProcessLookupError, PermissionError):
            proc.kill()
        _, stderr = proc.communicate()
        logger.warning(
            "Roleplay Lab build %s: final check stopped after %ss",
            build.id,
            VERIFY_TIMEOUT_S,
        )
        _stop_check(build.id, started_at, CHECK_TIMED_OUT, stderr, found)
        return
    report = out / "report.md"
    latest = get(build.id) or build
    ended_on = _package_hash(build, found)
    latest.verify = {
        "status": "done",
        "ok": proc.returncode == 0,
        "markdown": report.read_text() if report.exists() else stderr[-2000:],
        # What it passed on; nothing when the files changed while it ran.
        "sha256": ended_on if ended_on == started_on else None,
        **found,
    }
    _update(latest)


#: The longest the final check may run. Its unit tests and lint take a minute
#: or two; past this something hung, and it is stopped and reported, never
#: left "running" with the Check button greyed out.
VERIFY_TIMEOUT_S = 15 * 60
#: How long past the limit a check still saved as running counts as lost:
#: its process died with the service, or the service restarted meanwhile.
VERIFY_GRACE_S = 120

CHECK_TIMED_OUT = (
    "The final check ran for more than 15 minutes and was stopped. Its unit "
    "tests and lint usually take a minute or two, so something hung. Run the "
    "check again; if it stops again, tell an engineer."
)
CHECK_LOST = (
    "The final check stopped before it finished, most likely because the "
    "service restarted. Run the check again."
)

#: Builds whose check runs in a thread of this process.
_checking: set = set()


def _pid_alive(pid: int) -> bool:
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    return True


def _check_env(model: Optional[str]) -> Dict[str, str]:
    """The check's environment: the agent's, with how many cases the agent
    plays at once set back to its default. The check plays no cases, and a
    build's copy holds the unit tests as they were when it started, which may
    expect the default; the copy's own ``.env`` carries the server's tuning,
    so the default is set here, where it wins over that file."""
    env = _agent_env(model)
    default = type(settings).model_fields["ROLEPLAY_LAB_BUILD_CASE_CONCURRENT"]
    env["ROLEPLAY_LAB_BUILD_CASE_CONCURRENT"] = str(default.default)
    return env


def _record_check_pid(build_id: str, started_at: float, pid: int) -> None:
    """Note the check's process on the build, so any API worker can tell a
    check still running from one whose process is gone."""
    with _locked():
        builds = _load()
        build = builds.get(build_id)
        check = build.verify if build else {}
        if check.get("status") == "running" and check.get("startedAt") == started_at:
            check["pid"] = pid
            _save(builds)


def _stop_check(
    build_id: str,
    started_at: float,
    reason: str,
    output: str = "",
    found: Optional[Dict[str, str]] = None,
) -> Optional[Build]:
    """Record the check as stopped, unless it has finished or been started
    again meanwhile."""
    with _locked():
        builds = _load()
        build = builds.get(build_id)
        if build is None:
            return None
        check = build.verify or {}
        if check.get("status") != "running" or check.get("startedAt") != started_at:
            return build
        tail = "\n".join(output.strip().splitlines()[-20:])
        markdown = reason + (f"\n\n```\n{tail}\n```" if tail else "")
        build.verify = {
            "status": "done",
            "ok": False,
            "stopped": True,
            "markdown": markdown,
            **(found or {}),
        }
        _save(builds)
        return build


def _settle_check(build: Build) -> Build:
    """A check saved as running that no process is running any more (the
    service restarted, or its thread died) is recorded as stopped, so the
    Build tab offers to run it again instead of waiting for ever."""
    check = build.verify or {}
    if check.get("status") != "running" or build.id in _checking:
        return build
    started_at = check.get("startedAt") or 0
    pid = check.get("pid")
    overdue = time.time() - started_at > VERIFY_TIMEOUT_S + VERIFY_GRACE_S
    gone = isinstance(pid, int) and not _pid_alive(pid)
    if not (overdue or gone):
        return build
    logger.warning("Roleplay Lab build %s: final check lost; marked stopped", build.id)
    return _stop_check(build.id, started_at, CHECK_LOST) or build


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


# -- plain progress ----------------------------------------------------------------

CASE_ID = re.compile(r'"(LAB-\d+-[A-Z]+\d+)"')
TITLE = re.compile(r'title="([^"]+)"')


def manifest_title(source: str) -> Optional[re.Match]:
    """The roleplay's own title: the first after its manifest starts, not a
    curveball's or a case's earlier in the file."""
    start = source.find("RoleplayManifest(")
    return TITLE.search(source, max(start, 0))


#: A case's id and title, the title in one string or several adjacent ones.
CASE_TITLE = re.compile(r'id="(LAB-[^"]+)",\s*title=\(?((?:\s*"[^"]*")+)')
#: A build that has run no tool for this long is quiet enough to mention.
QUIET_MS = 10 * 60 * 1000
#: Tidied this often with no test between, or a situation re-run this often and
#: still failing: the agent may be going in circles.
TIDY_TOO_OFTEN = 3
RETEST_TOO_OFTEN = 3


def case_titles(source: str) -> Dict[str, str]:
    """Each case's title in ``cases.py``, by id."""
    return {
        case: "".join(re.findall(r'"([^"]*)"', title))
        for case, title in CASE_TITLE.findall(source)
    }


def _tests(build: Build, found: Dict[str, str]) -> Dict[str, Any]:
    """How many cases the roleplay has, and how many passed their latest run."""
    package = _package_dir(build, found)
    source = package / "cases.py"
    text = source.read_text() if source.exists() else ""
    total = len(set(CASE_ID.findall(text)))
    titles = case_titles(text)
    results = package / "TESTS.json"
    try:
        data = json.loads(results.read_text()) or {}
    except (OSError, ValueError):
        data = {}
    ran = data.get("cases") or []
    # Results stamped with the roleplay they ran on (``case_rounds``) are out
    # of date once it changes; older results carry no stamp and are taken as is.
    played = data.get("packageSha")
    now = build_lock.behaviour_sha(package)
    changed = bool(played) and played != now

    def here(case: Dict[str, Any]) -> bool:
        # A pass counts on the roleplay it ran on: one from before a change is
        # "earlier", run again at the end (a result with no stamp is taken as is).
        return not case.get("packageSha") or case.get("packageSha") == now

    # Once they have run, the results name every case, the standard checks
    # every roleplay gets included; before that, only its own are countable.
    return {
        "total": len(ran) or total,
        "ran": len(ran),
        "passed": sum(1 for c in ran if c.get("passed") and here(c)),
        "earlier": sum(1 for c in ran if c.get("passed") and not here(c)),
        "failing": [
            {
                "id": c.get("id"),
                "title": titles.get(c.get("id") or ""),
                "passes": c.get("passes"),
                "runs": c.get("runs"),
                "needed": c.get("needed"),
            }
            for c in ran
            if not c.get("passed")
        ],
        "changed": changed,
        "titles": titles,
    }


def _activity(
    raw: Optional[Dict[str, Any]], tests: Dict[str, Any], now_ms: int
) -> Optional[Dict[str, Any]]:
    """The agent's activity in the person's terms: what it is doing, since when,
    the situations it re-runs, and whether it seems to be going in circles."""
    if not raw:
        return None
    now = raw["now"]
    if now == "writing" and tests["ran"]:
        now = "fixing"  # changing the roleplay after a test run: fixing what failed
    titles = tests.get("titles") or {}
    named = [{"id": c, "title": titles.get(c)} for c in raw["cases"]]
    stuck = None
    failing = {c["id"] for c in tests["failing"]}
    looped = [
        (case, times)
        for case, times in raw["retests"].items()
        if case in failing and times >= RETEST_TOO_OFTEN
    ]
    if looped:
        case, times = max(looped, key=lambda item: item[1])
        stuck = {
            "kind": "retest",
            "id": case,
            "title": titles.get(case),
            "times": times,
        }
    elif raw["tidyRuns"] >= TIDY_TOO_OFTEN:
        stuck = {"kind": "tidy", "times": raw["tidyRuns"]}
    elif now == "thinking" and raw["sinceMs"] and now_ms - raw["sinceMs"] >= QUIET_MS:
        stuck = {"kind": "quiet", "minutes": (now_ms - raw["sinceMs"]) // 60_000}
    return {"now": now, "cases": named, "sinceMs": raw["sinceMs"], "stuck": stuck}


#: A finished run stays on the Build tab this long, so its tally is seen.
LIVE_KEEP_S = 5 * 60
#: A run that has not written for this long died with its process: not shown.
LIVE_STALE_S = 20 * 60


def live_tests(
    build: Build, titles: Dict[str, str], now: Optional[float] = None
) -> Optional[Dict[str, Any]]:
    """The test run in progress (or just finished), as case_rounds writes it,
    with each case's title and how long the run has left: so the person sees
    calls finish one by one instead of eight quiet minutes."""
    path = _app_dir(build) / ".lab_case_progress.json"
    try:
        state = json.loads(path.read_text())
    except (OSError, ValueError):
        return None
    now = now or time.time()
    age = now - float(state.get("updatedAt") or 0)
    if age > (LIVE_KEEP_S if state.get("finished") else LIVE_STALE_S):
        return None
    cases = state.get("cases") or []
    for case in cases:
        case["title"] = titles.get(case.get("id") or "") or case.get("title")
    calls = int(state.get("calls") or 0)
    played = int(state.get("played") or 0)
    left = max(0, calls - played - int(state.get("skipped") or 0))
    elapsed = max(
        1.0, float(state.get("updatedAt") or now) - float(state.get("startedAt") or now)
    )
    # From this run's own pace; none until a few calls have finished.
    eta = round(left * elapsed / played) if played >= 3 and left else None
    marks = [len(c.get("marks") or "") for c in cases if not c.get("failed")]
    return {
        "finished": bool(state.get("finished")),
        "calls": calls,
        "played": played,
        "skipped": int(state.get("skipped") or 0),
        "playing": int(state.get("playing") or 0),
        "runs": int(state.get("runs") or 0),
        "round": min(min(marks) + 1, int(state.get("runs") or 1)) if marks else None,
        "etaS": eta,
        "startedAt": state.get("startedAt"),
        "cases": cases,
    }


def progress(
    build: Build, convo: Dict[str, Any], found: Optional[Dict[str, str]]
) -> Dict[str, Any]:
    """Where the build is, in plain steps for the person who asked for it: each
    ``done``, ``active`` (the builder is on it), ``waiting`` (on them),
    ``failed`` or ``todo``, with a detail line. Read from the files and the
    agent's state, never from what the agent says about itself."""
    busy, now = convo["busy"], convo.get("doing")
    written = bool(found)
    tests = (
        _tests(build, found)
        if found
        else {"total": 0, "ran": 0, "passed": 0, "failing": [], "titles": {}}
    )
    tested = (
        tests["ran"] > 0
        and tests["passed"] == tests["total"]
        and not tests.get("changed")
    )
    check = build.verify or {}
    title = None
    if found:
        source = _package_dir(build, found) / "roleplay.py"
        match = manifest_title(source.read_text()) if source.exists() else None
        title = match.group(1) if match else None

    steps = [
        {"key": "brief", "done": written or bool(files(build))},
        {"key": "write", "done": written and (tests["ran"] > 0 or now == "cases")},
        {"key": "test", "done": tested and now != "cases"},
        {
            "key": "check",
            "done": check.get("status") == "done" and bool(check.get("ok")),
        },
    ]
    current = next((i for i, step in enumerate(steps) if not step["done"]), None)
    for i, step in enumerate(steps):
        if step["done"]:
            step["state"] = "done"
        elif i != current:
            step["state"] = "todo"
        elif step["key"] == "check":
            if check.get("status") == "running":
                step["state"] = "active"
            elif check.get("status") == "done":
                step["state"] = "failed"
            else:
                step["state"] = "active" if busy else "waiting"
        else:
            step["state"] = "active" if busy else "waiting"
    steps[2]["detail"] = {k: v for k, v in tests.items() if k != "titles"}
    live = live_tests(build, tests.get("titles") or {})
    if live:
        steps[2]["detail"]["live"] = live
    for step in steps:
        del step["done"]
    return {
        "steps": steps,
        "title": title,
        "doing": now,
        "activity": _activity(convo.get("activity"), tests, int(time.time() * 1000)),
        "readyToPublish": current is None,
    }


# -- the roleplay so far ------------------------------------------------------------

#: The describe tool, run from this service (so a build started before it
#: existed is described too) against the build's own code.
DESCRIBE = Path(__file__).resolve().parent / "devtools" / "describe.py"
DESCRIBE_TIMEOUT_S = 120
PORTRAIT_MAX_BYTES = 2_000_000

_previews: Dict[str, Dict[str, Any]] = {}
_preview_locks: Dict[str, threading.Lock] = {}


def preview_sha(build: Build) -> Optional[str]:
    """The fingerprint of the roleplay's files, which changes when the
    roleplay does; None before it is written."""
    found = roleplay_of(build)
    return _package_hash(build, found) if found else None


def _portrait(folder: Path) -> Optional[str]:
    image = folder / "portrait.webp"
    if not image.exists() or image.stat().st_size > PORTRAIT_MAX_BYTES:
        return None
    return "data:image/webp;base64," + base64.b64encode(image.read_bytes()).decode()


def _describe(build: Build, found: Dict[str, str]) -> Dict[str, Any]:
    out = builds_dir() / f"{build.id}.preview.json"
    out.unlink(missing_ok=True)
    script = (
        "import runpy, sys; sys.path.insert(0, '.'); "
        f"sys.argv = ['describe', {found['code']!r}, '--out', {str(out)!r}]; "
        f"runpy.run_path({str(DESCRIBE)!r}, run_name='__main__')"
    )
    try:
        done = subprocess.run(
            [sys.executable, "-c", script],
            cwd=_app_dir(build),
            env=_agent_env(build.model, build.start),
            capture_output=True,
            text=True,
            timeout=DESCRIBE_TIMEOUT_S,
        )
    except subprocess.TimeoutExpired:
        return {"problems": ["It took too long to read the roleplay."]}
    if done.returncode != 0 or not out.exists():
        tail = [line for line in done.stderr.splitlines() if line.strip()][-1:]
        return {"problems": [f"The roleplay does not load yet: {' '.join(tail)}"]}
    return json.loads(out.read_text())


def preview(build: Build) -> Dict[str, Any]:
    """The roleplay as the builder has written it so far, for the person
    designing it: re-read only when its files change. While it does not load
    (the builder is mid-edit), the last good reading stays, marked stale."""
    found = roleplay_of(build)
    if found is None:
        return {"sha": None}
    sha = _package_hash(build, found)
    lock = _preview_locks.setdefault(build.id, threading.Lock())
    with lock:
        last = _previews.get(build.id)
        if last and last["sha"] == sha:
            return last
        data = _describe(build, found)
        if "title" not in data and last and "title" in last:
            data = {**last, "problems": data.get("problems", []), "stale": True}
        data |= {
            "sha": sha,
            "package": found["package"],
            "code": found["code"],
            "portrait": _portrait(_package_dir(build, found)),
        }
        _previews[build.id] = data
        return data


def summary(build: Build) -> Dict[str, Any]:
    return {
        "id": build.id,
        "title": build.title,
        "createdBy": build.created_by,
        "createdAt": build.created_at,
        "roleplay": roleplay_of(build),
        "code": build.code,
        "model": build.model or "openai/gpt-5.5",
        "codeProblem": code_problem(build),
        "verify": build.verify,
        "running": _alive(build),
    }
