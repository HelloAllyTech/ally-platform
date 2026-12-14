"""Practice runs: a Lab roleplay played by a practice player (ING-027), by text.

A practice run is a normal Lab run with an AI counselor instead of a person,
and text instead of a voice. :class:`TextLab` stands in for the voice
session's :class:`~app.core.roleplay_lab.session.LabSession`: the same model
clients, activity log and background lane, but ``start_voice`` returns a
:class:`TextCall`, where lines are added as text. The roleplay itself does not
know the difference: its mind, observer, actor and report all run for real.

Each turn goes as it would on a call: the counselor's line arrives, the warm
lane starts, and the actor replies at the same time from what it knows so far.
The next turn waits for the warm lane, as a person would wait for the reply.

Two ways in:

* ``POST /api/v1/roleplay-lab/practice-runs`` (``router.py``): ally-be asks for
  runs it has recorded; each plays in the background and its log goes to
  ally-be like a voice run's, marked with its player.
* ``python -m app.core.roleplay_lab.practice LAB-002 --player listener``:
  Claude Code plays a roleplay from its working copy and reads the
  conversation in the terminal, before shipping a change. Nothing is saved.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import secrets
import sys
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from types import SimpleNamespace
from typing import Any, Callable, Dict, List, Optional, Sequence, Set, Tuple, Type

from livekit.agents import llm
from livekit.agents.voice import ModelSettings

from app.core.guide.session import provider_language_code
from app.core.llm_usage.tasks import LLMTask
from app.core.logger import get_logger
from app.core.roleplay_lab import registry
from app.core.roleplay_lab.activity import ActivityLog
from app.core.roleplay_lab.contract import Roleplay
from app.core.roleplay_lab.models import LabModel
from app.core.roleplay_lab.runlog import (
    Transcript,
    build_run_log,
    build_signals,
    send_run_log,
)
from app.core.tasks import spawn_background_task
from app.ingredients.practice import (
    BY_KEY,
    PlayerAgent,
    PracticePlayer,
    practice_signal,
)

logger = get_logger(__name__)

DONE = "practice_done"
FAILED = "practice_failed"
DEFAULT_TURNS = 12
#: A practice run stops here even if turns remain (each turn is a few calls).
MAX_RUN_S = 600.0
#: The practice player writes like a person, not like a judge.
PLAYER_TEMPERATURE = 0.7
#: How many runs play at once, and how many may wait, in one worker process.
CONCURRENT_RUNS = 2
QUEUE_LIMIT = 30


def practice_room(roleplay_id: str) -> str:
    """A run's room name when nobody else gave it one (the CLI)."""
    return f"practice-{roleplay_id}-{secrets.token_hex(4)}"


class TextCall:
    """What a roleplay gets instead of a voice session: lines added as text,
    with the same ``conversation_item_added`` events."""

    def __init__(self) -> None:
        self.chat_ctx = llm.ChatContext.empty()
        self._handlers: Dict[str, List[Callable[[Any], None]]] = {}

    def on(self, event: str, callback: Callable[[Any], None]) -> None:
        self._handlers.setdefault(event, []).append(callback)

    def say(self, text: str, **_: Any) -> None:
        self.add("assistant", text)

    def add(self, role: str, text: str) -> None:
        item = self.chat_ctx.add_message(role=role, content=text)
        event = SimpleNamespace(item=item)
        for callback in list(self._handlers.get("conversation_item_added", [])):
            callback(event)

    def turns(self, character: str = "character") -> List[Tuple[str, str]]:
        """The call so far as (role, text): the counselor's lines are
        ``counselor``, the character's are ``character``."""
        found = []
        for item in self.chat_ctx.items:
            text = (getattr(item, "text_content", None) or "").strip()
            if getattr(item, "type", None) != "message" or not text:
                continue
            found.append(("counselor" if item.role == "user" else character, text))
        return found


class TextLab:
    """The Lab a roleplay runs in for a practice run: see the module docstring."""

    def __init__(
        self,
        manifest: Any,
        *,
        room_name: str,
        language: Optional[str] = None,
        make_model: Callable[..., Any] = LabModel,
    ) -> None:
        self.manifest = manifest
        self.language = manifest.speaks(language)
        self.language_code = provider_language_code(self.language)
        self.room_name = room_name
        self.started_at = datetime.now(timezone.utc)
        self.finish_reason = DONE
        self.finished = asyncio.Event()
        self.agent: Any = None
        self.call: Optional[TextCall] = None
        self._make_model = make_model
        self._tasks: Set[asyncio.Task] = set()
        self.log = ActivityLog(None, self.spawn)
        self.transcript = Transcript(self.log.elapsed)

    def model(
        self,
        agent: str,
        *,
        hot: bool = False,
        temperature: Optional[float] = None,
        model: Optional[str] = None,
        task: Optional[LLMTask] = None,
    ) -> Any:
        return self._make_model(
            room=self.room_name,
            roleplay_id=self.manifest.id,
            agent=agent,
            hot=hot,
            temperature=temperature,
            model=model,
            language_code=self.language_code,
            task=task,
        )

    def spawn(self, coro: Any, name: str) -> None:
        spawn_background_task(coro, name=name, background_tasks=self._tasks)

    async def drain(self) -> None:
        """Wait for everything spawned so far, and anything it spawned."""
        while self._tasks:
            await asyncio.gather(*list(self._tasks), return_exceptions=True)

    async def start_voice(self, agent: Any, voice: Any) -> TextCall:
        self.agent = agent
        self.call = TextCall()
        self.call.on("conversation_item_added", self.transcript.on_item_added)
        return self.call

    def finish(self, reason: str) -> None:
        if not self.finished.is_set():
            self.finish_reason = reason
            self.finished.set()

    async def reply(self) -> str:
        """The actor's reply to the call so far, written as it would be for
        the voice (its fallback line included)."""
        assert self.agent is not None and self.call is not None
        pieces = []
        async for piece in self.agent.llm_node(self.call.chat_ctx, [], ModelSettings()):
            if isinstance(piece, str):
                pieces.append(piece)
        return "".join(pieces).strip()


@dataclass
class PracticeTurn:
    turn: int
    intended: str
    #: How the character's mind judged it; None when it could not.
    landed: Optional[str]
    counselor: str
    character: str


@dataclass
class PracticeRun:
    roleplay: Any
    player: PracticePlayer
    log: Dict[str, Any]
    turns: List[PracticeTurn] = field(default_factory=list)


def _latest_landing(log: ActivityLog, after_seq: int) -> Optional[str]:
    for entry in reversed(log.entries):
        if entry["seq"] <= after_seq:
            break
        landed = (entry.get("data") or {}).get("landed")
        if entry["kind"] == "appraisal" and isinstance(landed, str):
            return landed
    return None


def _last_seq(log: ActivityLog) -> int:
    return log.entries[-1]["seq"] if log.entries else 0


async def play_practice_run(
    roleplay_cls: Type[Roleplay],
    player: PracticePlayer,
    *,
    turns: int = DEFAULT_TURNS,
    room_name: Optional[str] = None,
    language: Optional[str] = None,
    make_model: Callable[..., Any] = LabModel,
    max_run_s: float = MAX_RUN_S,
) -> PracticeRun:
    """Play one practice run and return it with its run log. Never raises: a
    run that breaks partway ends ``practice_failed`` with what was played."""
    manifest = roleplay_cls.manifest
    lab = TextLab(
        manifest,
        room_name=room_name or practice_room(manifest.id),
        language=language,
        make_model=make_model,
    )
    roleplay = roleplay_cls()
    run = PracticeRun(roleplay=roleplay, player=player, log={})
    character = getattr(roleplay, "CHARACTER", "") or manifest.title
    deadline = time.monotonic() + max_run_s
    try:
        await roleplay.run(lab)
        await lab.drain()
        if lab.call is None:
            raise RuntimeError(f"{manifest.id} never started its call")
        counselor = PlayerAgent(
            lab.model(
                "player",
                temperature=PLAYER_TEMPERATURE,
                task=LLMTask.ROLEPLAY_LAB_PRACTICE,
            ),
            player,
            character=character,
            log=lab.log,
        )
        for turn in range(1, turns + 1):
            if lab.finished.is_set():
                break
            if time.monotonic() > deadline:
                lab.finish(FAILED)
                break
            intended, line = await counselor.next_line(turn, lab.call.turns(character))
            before = _last_seq(lab.log)
            lab.call.add("user", line)  # the warm lane starts here...
            reply = await lab.reply()  # ...while the character answers
            lab.call.add("assistant", reply)
            await lab.drain()
            run.turns.append(
                PracticeTurn(
                    turn=turn,
                    intended=intended,
                    landed=_latest_landing(lab.log, before),
                    counselor=line,
                    character=reply,
                )
            )
    except Exception:  # noqa: BLE001 - keep what was played
        logger.exception("[ROLEPLAY_LAB] practice run of %s failed", manifest.id)
        lab.finish(FAILED)
    await lab.drain()
    lab.log.signal(
        "practice",
        practice_signal(
            player, [t.intended for t in run.turns], [t.landed for t in run.turns]
        ),
    )
    log = build_run_log(
        room_name=lab.room_name,
        manifest=manifest,
        language=lab.language,
        started_at=lab.started_at,
        ended_at=datetime.now(timezone.utc),
        end_reason=lab.finish_reason,
        transcript=lab.transcript,
        activity=lab.log.entries,
        report=lab.log.latest_report,
        # A text run has no reply latency: it must not move reply-time stats.
        signals=build_signals(
            manifest=manifest, transcript=lab.transcript, log=lab.log, latencies_s=[]
        ),
    )
    log["player"] = {"kind": "practice", "key": player.key, "name": player.name}
    run.log = log
    return run


# -- runs ally-be asked for ------------------------------------------------------


@dataclass(frozen=True)
class PracticeJob:
    run_id: str
    room_name: str
    roleplay_id: str
    player: str
    turns: int = DEFAULT_TURNS
    language: Optional[str] = None


async def play_and_send(job: PracticeJob) -> bool:
    """Play one run ally-be recorded, then send it its log."""
    roleplay_cls = registry.load_roleplay(job.roleplay_id)
    if roleplay_cls is None:
        logger.error("[ROLEPLAY_LAB] practice run of unknown %r", job.roleplay_id)
        return False
    run = await play_practice_run(
        roleplay_cls,
        BY_KEY[job.player],
        turns=job.turns,
        room_name=job.room_name,
        language=job.language,
    )
    return await send_run_log(job.run_id, run.log)


class PracticeQueue:
    """Runs ally-be asked for, played in the background a few at a time."""

    def __init__(
        self,
        *,
        play: Callable[[PracticeJob], Any] = play_and_send,
        concurrency: int = CONCURRENT_RUNS,
        limit: int = QUEUE_LIMIT,
    ) -> None:
        self._play = play
        self._concurrency = concurrency
        self._semaphore: Optional[asyncio.Semaphore] = None
        self._tasks: Set[asyncio.Task] = set()
        self.limit = limit
        #: Runs waiting or playing.
        self.pending = 0

    def has_room_for(self, n: int) -> bool:
        return self.pending + n <= self.limit

    def submit(self, jobs: Sequence[PracticeJob]) -> None:
        if self._semaphore is None:
            self._semaphore = asyncio.Semaphore(self._concurrency)
        for job in jobs:
            self.pending += 1
            spawn_background_task(
                self._run(job),
                name="roleplay-lab-practice",
                background_tasks=self._tasks,
            )

    async def _run(self, job: PracticeJob) -> None:
        assert self._semaphore is not None
        try:
            async with self._semaphore:
                await self._play(job)
        except Exception:  # noqa: BLE001 - one run must not stop the queue
            logger.exception("[ROLEPLAY_LAB] practice run %s failed", job.run_id)
        finally:
            self.pending -= 1

    async def drain(self) -> None:
        while self._tasks:
            await asyncio.gather(*list(self._tasks), return_exceptions=True)


QUEUE = PracticeQueue()


# -- Claude Code's command -----------------------------------------------------


def find_roleplay(name: str) -> Optional[Type[Roleplay]]:
    """A registered roleplay by code (``LAB-002``) or id (``arjun-laid-off``)."""
    if name in registry.ROLEPLAYS:
        return registry.load_roleplay(name)
    for roleplay_id in registry.ROLEPLAYS:
        cls = registry.load_roleplay(roleplay_id)
        if cls is not None and cls.manifest.code.upper() == name.upper():
            return cls
    return None


def describe(run: PracticeRun) -> str:
    """A practice run as Claude Code reads it in the terminal."""
    manifest = type(run.roleplay).manifest
    character = getattr(run.roleplay, "CHARACTER", "") or "Character"
    practice = (run.log.get("signals") or {}).get("practice") or {}
    lines = [
        f"{manifest.code} {manifest.version} · {run.player.name} · "
        f"{len(run.turns)} turns · {run.log.get('endReason')}",
        "",
    ]
    first = (run.log.get("transcript") or [{}])[0]
    opening = first.get("text", "") if first.get("speaker") == "character" else ""
    if opening:
        lines.append(f"{character}: {opening}")
    for t in run.turns:
        verdict = "?" if t.landed is None else ("=" if t.landed == t.intended else "≠")
        landed = t.landed or "not judged"
        lines.append(
            f"[{t.turn}] Counselor (meant {t.intended} {verdict} landed {landed}): "
            f"{t.counselor}"
        )
        lines.append(f"    {character}: {t.character}")
    report = run.log.get("report") or {}
    progress = (run.log.get("signals") or {}).get("progress") or {}
    lines += [
        "",
        f"Stage: {progress.get('stage', '?')} · "
        f"secrets opened: {progress.get('secretsUnlocked', 0)}"
        f"/{progress.get('secretsTotal', '?')} · "
        f"agreement with the mind: {practice.get('agreement')}",
    ]
    for key in ("strengths", "watch"):
        for item in report.get(key) or []:
            lines.append(f"{key[:-1] if key == 'strengths' else key}: {item}")
    return "\n".join(lines)


async def _cli(args: argparse.Namespace) -> int:
    roleplay_cls = find_roleplay(args.roleplay)
    if roleplay_cls is None:
        print(f"No roleplay {args.roleplay!r} in the registry.", file=sys.stderr)
        return 2
    out = []
    for key in args.player or ["listener"]:
        for _ in range(args.runs):
            run = await play_practice_run(roleplay_cls, BY_KEY[key], turns=args.turns)
            out.append(run)
            if not args.json:
                print(describe(run), end="\n\n", flush=True)
    if args.json:
        print(json.dumps([run.log for run in out], ensure_ascii=False, indent=2))
    return 0


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m app.core.roleplay_lab.practice",
        description=(
            "Play a Lab roleplay from this working copy with practice players "
            "(ING-027) and print each conversation. Real model calls; nothing "
            "is saved to ally-be."
        ),
    )
    parser.add_argument("roleplay", help="its code (LAB-002) or id (arjun-laid-off)")
    parser.add_argument(
        "--player",
        action="append",
        choices=sorted(BY_KEY),
        help="a practice player; repeat for several (default: listener)",
    )
    parser.add_argument("--turns", type=int, default=DEFAULT_TURNS)
    parser.add_argument("--runs", type=int, default=1, help="runs per player")
    parser.add_argument("--json", action="store_true", help="print the run logs")
    args = parser.parse_args(argv)
    if not 1 <= args.turns <= 30 or not 1 <= args.runs <= 5:
        parser.error("turns must be 1 to 30 and runs 1 to 5")
    return asyncio.run(_cli(args))


if __name__ == "__main__":  # pragma: no cover - a command for Claude Code
    sys.exit(main())
