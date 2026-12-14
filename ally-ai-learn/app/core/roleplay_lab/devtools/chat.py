"""Chat with a roleplay's character by text, and watch its warm lane.

``python -m app.core.roleplay_lab.devtools.chat LAB-001``: you type as the
counselor; after each reply it prints every activity entry of that turn
(feelings moving, secrets opening, the observer's labels, and anything any
other agent logs) by agent and kind, so an agent added later shows up with no
change here. Built on :class:`TextLab`, so the roleplay runs exactly as in a
practice run, on its own models. The live coach (ING-029), which a practice
run keeps quiet, may speak here as on a real call (``--no-coach`` or
``/coach off`` keeps it quiet).

Commands: ``/state`` (the character's inner state and the latest report's
levels), ``/save <path>`` (the conversation and every activity entry as JSON),
``/coach on|off``, ``/help``, ``/quit``. ``--script FILE`` plays the lines of
a file, one per line, and then stops (``--save`` writes the JSON at the end).
"""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Dict, Iterable, List, Optional, Sequence, Type

from app.core.roleplay_lab.contract import Roleplay
from app.core.roleplay_lab.devtools import common
from app.core.roleplay_lab.devtools.common import ModelMeter
from app.core.roleplay_lab.practice import TextLab
from app.core.roleplay_lab.runlog import build_run_log, build_signals

HELP = "Type as the counselor. /state · /save <path> · /coach on|off · /help · /quit"
#: Data keys left out of an entry's line: they repeat what the line says.
QUIET_KEYS = {"thought"}


def entry_line(entry: Dict[str, Any]) -> str:
    """One activity entry, generically: ``[agent.kind] text  {data}``."""
    data = {k: v for k, v in (entry.get("data") or {}).items() if k not in QUIET_KEYS}
    shown = ""
    if data:
        shown = "  " + json.dumps(data, ensure_ascii=False, separators=(",", ":"))
        if len(shown) > 240:
            shown = shown[:237] + "…"
    tag = f" {entry['ingredient']}" if entry.get("ingredient") else ""
    return f"  [{entry['agent']}.{entry['kind']}{tag}] {entry.get('text', '')}{shown}"


class Chat:
    """A text call with one roleplay: say a line, get the reply and the
    activity of that turn."""

    def __init__(
        self,
        roleplay_cls: Type[Roleplay],
        *,
        make_model: Callable[..., Any],
        coach: bool = True,
    ) -> None:
        self.roleplay_cls = roleplay_cls
        self.meter = make_model
        self.lab = TextLab(
            roleplay_cls.manifest,
            room_name=common.room("chat", roleplay_cls),
            make_model=make_model,
        )
        # A practice run keeps the live coach (ING-029) quiet; a chat is for
        # watching every agent, so the coach may speak as on a real call.
        self.lab.coach_enabled = coach
        self.roleplay: Any = roleplay_cls()
        self.seen = 0

    @property
    def character(self) -> str:
        return (
            getattr(self.roleplay, "CHARACTER", "") or self.roleplay_cls.manifest.title
        )

    def new_entries(self) -> List[Dict[str, Any]]:
        fresh = [e for e in self.lab.log.entries if e["seq"] > self.seen]
        if self.lab.log.entries:
            self.seen = self.lab.log.entries[-1]["seq"]
        return fresh

    async def start(self) -> List[str]:
        await self.roleplay.run(self.lab)
        await self.lab.drain()
        if self.lab.call is None:
            raise RuntimeError(
                f"{self.roleplay_cls.manifest.code} never started its call"
            )
        opening = next(
            (t for who, t in self.lab.call.turns(self.character) if who != "counselor"),
            "",
        )
        out = [f"{self.character}: {opening}"] if opening else []
        return out + [entry_line(e) for e in self.new_entries()]

    async def say(self, line: str) -> List[str]:
        assert self.lab.call is not None
        self.lab.call.add("user", line)  # the warm lane starts here...
        reply = await self.lab.reply()  # ...while the character answers
        self.lab.call.add("assistant", reply)
        await self.lab.drain()
        return [f"{self.character}: {reply}"] + [
            entry_line(e) for e in self.new_entries()
        ]

    def state(self) -> List[str]:
        mind = getattr(self.roleplay, "mind", None)
        out = []
        if mind is not None:
            snapshot = mind.state.snapshot()
            out.append("  state  " + json.dumps(snapshot, ensure_ascii=False))
            out.append(f'  thought "{mind.state.thought}"')
            shut = [g.key for g in mind.state.GATES if g.key not in mind.state.unlocked]
            out.append(f"  shut   {', '.join(shut) or 'none'}")
        report = self.lab.log.latest_report or {}
        for focus in report.get("focus") or []:
            out.append(
                f"  {focus.get('skill')} level {focus.get('level')} "
                f"({focus.get('levelName')})"
            )
        signals = self.lab.log.signals.get("behaviours") or {}
        if signals.get("counts"):
            out.append("  labels " + json.dumps(signals["counts"]))
        return out or ["  (this roleplay keeps no inner state)"]

    def log(self) -> Dict[str, Any]:
        lab: TextLab = self.lab
        manifest = self.roleplay_cls.manifest
        log = build_run_log(
            room_name=lab.room_name,
            manifest=manifest,
            language=lab.language,
            started_at=lab.started_at,
            ended_at=datetime.now(timezone.utc),
            end_reason="chat",
            transcript=lab.transcript,
            activity=lab.log.entries,
            report=lab.log.latest_report,
            signals=build_signals(
                manifest=manifest,
                transcript=lab.transcript,
                log=lab.log,
                latencies_s=[],
            ),
        )
        log["player"] = {"kind": "chat"}
        if isinstance(self.meter, ModelMeter):
            log["models"] = self.meter.to_json()
        return log

    def save(self, path: str) -> str:
        target = Path(path)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(
            json.dumps(self.log(), ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        return f"  saved {target}"


async def run_chat(
    chat: Chat,
    lines: Iterable[Optional[str]],
    write: Callable[[str], None],
    header: Optional[Callable[[], List[str]]] = None,
) -> None:
    """Play ``lines`` (None ends it) into ``chat``, writing what happens.
    ``header`` is written once the call has started, before its opening."""
    opening = await chat.start()
    for text in (header() if header else []) + opening:
        write(text)
    for raw in lines:
        if raw is None:
            break
        line = raw.strip()
        if not line:
            continue
        if line in ("/quit", "/exit"):
            break
        if line == "/help":
            write(HELP)
        elif line in ("/coach on", "/coach off"):
            chat.lab.coach_enabled = line.endswith("on")
            write(f"  coach {'on' if chat.lab.coach_enabled else 'off'}")
        elif line == "/state":
            for text in chat.state():
                write(text)
        elif line.startswith("/save"):
            path = line[len("/save") :].strip()
            write(chat.save(path) if path else "  /save needs a path")
        elif line.startswith("/"):
            write(f"  unknown command. {HELP}")
        else:
            for text in await chat.say(line):
                write(text)


def _typed() -> Iterable[Optional[str]]:
    while True:
        try:
            yield input("You: ")
        except EOFError:
            yield None


async def _cli(args: argparse.Namespace) -> int:
    roleplay_cls = common.roleplay_or_exit(args.roleplay)
    meter = ModelMeter()
    chat = Chat(roleplay_cls, make_model=meter, coach=not args.no_coach)
    manifest = roleplay_cls.manifest
    print(f"Chat {manifest.code} {manifest.version} · {manifest.title}")
    if args.script:
        script = Path(args.script).read_text(encoding="utf-8").splitlines()

        def lines() -> Iterable[Optional[str]]:
            for line in script:
                print(f"You: {line}")
                yield line

        source: Iterable[Optional[str]] = lines()
    else:
        source = _typed()
    # The models are built as the call starts: print them before its opening.
    await run_chat(
        chat,
        source,
        lambda text: print(text, flush=True),
        header=lambda: [meter.models_text(), HELP, ""],
    )
    if args.save:
        print(chat.save(args.save))
    print(meter.cost_text())
    return 0


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m app.core.roleplay_lab.devtools.chat",
        description=(
            "Chat with a Lab roleplay's character by text and watch every "
            "activity entry each turn. Real models, the roleplay's own."
        ),
    )
    parser.add_argument("roleplay", help="its code (LAB-001) or id")
    parser.add_argument("--script", help="play these lines (one per line), then stop")
    parser.add_argument(
        "--save", help="write the transcript and activity here at the end"
    )
    parser.add_argument(
        "--no-coach", action="store_true", help="keep the live coach quiet"
    )
    parser.add_argument(
        "--verbose-logs", action="store_true", help="the worker's INFO logs, on stderr"
    )
    args = parser.parse_args(argv)
    problem = common.key_problem()
    if problem:
        print(problem, file=sys.stderr)
        return 2
    common.quiet_logs(args.verbose_logs)
    return asyncio.run(_cli(args))


if __name__ == "__main__":  # pragma: no cover - a command for Claude Code
    sys.exit(main())
