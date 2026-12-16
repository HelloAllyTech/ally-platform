"""Part of ING-026 (call loop): what the character does when the line goes quiet.

A counselor who says nothing is a real thing on a helpline (a dropped line, a
muted microphone, someone who walked away), and a character who waits forever
in silence is not. So every call keeps a **silence watch**:

1. after :data:`CHECK_IN_AFTER_S` (about 8 seconds) of quiet, the character
   checks in once, in character ("Hello? Are you there?");
2. about 20 seconds later (:data:`SECOND_CHECK_IN_AFTER_S` in all), it checks
   in again;
3. after about a minute of quiet in all (:data:`END_AFTER_S`), it says a short
   closing line and **ends the call** (``lab.finish``,
   :data:`SILENCE_END_REASON`). The run still gets its log and report: the
   session saves it on the way out, as for any other ending.

Quiet means: the counselor is not speaking, and the character is not thinking
or speaking a reply. The watch starts when both go quiet, and starts again
from zero whenever the counselor speaks or the character starts a reply; its
own check-ins do not restart it. While the call is paused, it does not run.

Nothing here is on the reply path: the watch only reacts to state changes
LiveKit already reports, and its lines are fixed text (a roleplay may give its
own, :attr:`CallRoleplay.SILENCE_LINES`), so no model is called.
"""

from __future__ import annotations

import asyncio
from dataclasses import dataclass
from typing import Any, Awaitable, Callable, Optional

from app.core.logger import get_logger

logger = get_logger(__name__)

CODE = "ING-026"

#: Seconds of quiet before each step, counted from when the line went quiet.
CHECK_IN_AFTER_S = 8.0
SECOND_CHECK_IN_AFTER_S = 28.0
END_AFTER_S = 60.0
#: How the run's log names a call that ended this way.
SILENCE_END_REASON = "roleplay_lab_silence"


@dataclass(frozen=True)
class SilenceLines:
    """What the character says into a quiet line: two check-ins and a goodbye.
    The defaults are short, gender-neutral and in no one's voice in
    particular; a roleplay may give lines in its character's own words."""

    first: str = "Hello? Are you there?"
    second: str = "Hello...? Can you hear me?"
    goodbye: str = "I think I've lost you... I'll try again later. Bye."


@dataclass(frozen=True)
class SilenceTimes:
    check_in: float = CHECK_IN_AFTER_S
    second_check_in: float = SECOND_CHECK_IN_AFTER_S
    end: float = END_AFTER_S

    def __post_init__(self) -> None:
        if not 0 < self.check_in < self.second_check_in < self.end:
            raise ValueError("silence steps must come in order")


class SilenceWatch:
    """Watches one call for quiet and acts on it. Wire :meth:`on_user_state`
    and :meth:`on_agent_state` to the voice session's ``user_state_changed`` and
    ``agent_state_changed`` events; :meth:`stop` when the call ends.

    ``say(text)`` speaks a line and returns an awaitable that ends when it has
    been spoken; ``finish()`` ends the call; ``spawn(coro, name)`` runs the
    watch in the background; ``paused()`` says whether the call is paused."""

    def __init__(
        self,
        *,
        say: Callable[[str], Awaitable[Any]],
        finish: Callable[[], None],
        spawn: Callable[[Awaitable[Any], str], Any],
        paused: Callable[[], bool] = lambda: False,
        log: Any = None,
        lines: SilenceLines = SilenceLines(),
        times: SilenceTimes = SilenceTimes(),
        sleep: Callable[[float], Awaitable[Any]] = asyncio.sleep,
    ) -> None:
        self._say = say
        self._finish = finish
        self._spawn = spawn
        self._paused = paused
        self.log = log
        self.lines = lines
        self.times = times
        self._sleep = sleep
        self._user_speaking = False
        self._agent_busy = True  # the opening line is about to be said
        self._own_line = False
        self._generation = 0
        #: The generation whose watch is running, if one is.
        self._watching: Optional[int] = None
        self.stopped = False
        #: Steps taken in the current quiet stretch: 0 to 3.
        self.step = 0

    # -- what LiveKit tells us --------------------------------------------------

    def on_user_state(self, event: Any) -> None:
        state = getattr(event, "new_state", None)
        if state == "speaking":
            self._user_speaking = True
            self._reset()
        elif state in ("listening", "away"):
            self._user_speaking = False
            self._maybe_arm()

    def on_agent_state(self, event: Any) -> None:
        state = getattr(event, "new_state", None)
        if self._own_line:
            return  # our own check-in neither restarts nor arms the watch
        if state in ("thinking", "speaking"):
            self._agent_busy = True
            self._reset()
        elif state in ("listening", "idle"):
            self._agent_busy = False
            self._maybe_arm()

    def pause(self) -> None:
        """The call was paused: stop counting."""
        self._reset()

    def resume(self) -> None:
        """The call was resumed: count from zero."""
        self._reset()
        self._maybe_arm()

    def stop(self) -> None:
        self.stopped = True
        self._generation += 1

    # -- the watch --------------------------------------------------------------

    def _reset(self) -> None:
        self._generation += 1
        self.step = 0

    def _maybe_arm(self) -> None:
        if self.stopped or self._user_speaking or self._agent_busy or self._paused():
            return
        if self._watching is not None and self._watching == self._generation:
            return  # already counting this quiet stretch
        self._generation += 1
        self.step = 0
        self._watching = self._generation
        self._spawn(self._watch(self._generation), "silence-watch")

    def _current(self, generation: int) -> bool:
        return not self.stopped and generation == self._generation

    async def _watch(self, generation: int) -> None:
        try:
            await self._steps(generation)
        finally:
            if self._watching == generation:
                self._watching = None

    async def _steps(self, generation: int) -> None:
        times = self.times
        waited = 0.0
        steps = (
            (times.check_in, self.lines.first, "check_in"),
            (times.second_check_in, self.lines.second, "check_in"),
            (times.end, self.lines.goodbye, "ended"),
        )
        for number, (at, line, kind) in enumerate(steps, start=1):
            await self._sleep(at - waited)
            waited = at
            if not self._current(generation) or self._paused():
                return
            self.step = number
            self._note(kind, number, at)
            await self._speak(line)
            if kind == "ended":
                if self._current(generation):
                    self.stopped = True
                    self._finish()
                return
            if not self._current(generation):
                return

    async def _speak(self, line: str) -> None:
        self._own_line = True
        try:
            await self._say(line)
        except Exception:  # noqa: BLE001 - a lost check-in must not stop the watch
            logger.warning("[ROLEPLAY_LAB] silence line failed", exc_info=True)
        finally:
            self._own_line = False

    def _note(self, kind: str, number: int, seconds: float) -> None:
        if self.log is None:
            return
        text = (
            f"The line was quiet for {seconds:.0f}s: ended the call."
            if kind == "ended"
            else f"The line was quiet for {seconds:.0f}s: checked in ({number})."
        )
        self.log.emit(
            "session",
            "silence",
            text,
            {"step": number, "seconds": seconds, "ended": kind == "ended"},
            ingredient=CODE,
        )


def say_and_wait(session: Any) -> Callable[[str], Awaitable[Any]]:
    """``say`` for a LiveKit voice session: speak the line into the
    conversation and wait until it has been played out."""

    async def say(text: str) -> None:
        handle: Optional[Any] = session.say(text, add_to_chat_ctx=True)
        if handle is None:
            return
        waiter = getattr(handle, "wait_for_playout", None)
        if waiter is not None:
            await waiter()
        elif hasattr(handle, "__await__"):
            await handle

    return say
