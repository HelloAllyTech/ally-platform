"""The activity log: what happens inside a roleplay, in one standard shape.

Every roleplay design is different, so the Lab tab cannot know what a "mind"
or an "observer" is. It only reads this log, sent on the data topic
``roleplay-lab``:

* ``{"type": "hello", "roleplay": <manifest>, "language", "brief", "voice",
  "coach"}`` — once, when the learner is in the room (``session.py`` says
  what the last three hold);
* ``{"type": "activity", "seq", "t", "agent", "kind", "text", "data"}`` — one
  per thing an agent did (``t`` is seconds since the session started), with
  ``ingredient`` (``ING-005``) when a shared ingredient did it;
* ``{"type": "report", "data"}`` — the latest skills report, replaced whole
  each time it changes, so a late or reconnecting tab still gets all of it.

In a **counselor** room (a roleplay released to counselors, dispatched with
``audience: counselor``) only :func:`counselor_view` of each message is
published: captions, coach notes, pause/resume and the report's levels,
evidence and safety line. The character's inner state — every other agent's
activity, the report's progress keys, the cast and budgets — never reaches the
counselor's device. The log itself (and the run log ally-be stores for staff)
keeps everything.

Publishing never blocks the caller and never raises: LiveKit event handlers
are synchronous, and a lost log line must never cost the learner a reply.

The tab also talks back on the same topic, with ``{"type": "control", ...}``
packets (pause, resume, hide or show the coach); ``session.py`` reads them.

The log also keeps what the run log's **signals** are made of
(``runlog.build_signals``): a count of every entry by agent and kind and, for
ingredients, by ingredient and kind (counted as they happen, so a trimmed log
loses none), and the standard signals ingredients report with :meth:`signal`.
"""

from __future__ import annotations

import json
import time
from collections import Counter
from typing import Any, Awaitable, Callable, Dict, List, Optional, Tuple

from app.core.logger import get_logger

logger = get_logger(__name__)

ACTIVITY_TOPIC = "roleplay-lab"
#: A data packet must stay well under LiveKit's reliable-message limit.
MAX_TEXT_CHARS = 500
MAX_PACKET_BYTES = 12_000
#: Entries kept in memory: the run log sent to ally-be at the end (runlog.py)
#: carries them all. Far above a 30-minute session's worth.
MAX_ENTRIES = 2_000

#: Distinct agent.kind pairs counted; a runaway roleplay cannot grow it further.
MAX_COUNTED_KINDS = 60
#: The signals a run reports, each from the ingredient that knows it:
#: ``progress`` (ING-005: how far the character got, how turns landed),
#: ``behaviours`` (ING-002: what the counselor did), ``focus`` (ING-003: the
#: level, 1 to 4, of each micro skill the roleplay focuses on), ``coach``
#: (ING-029: notes given, and turns skipped, kept quiet or missed) and, when a
#: practice player plays, ``practice`` (ING-027: what the AI counselor meant
#: each turn to do, and how often the mind agreed).
SIGNAL_NAMES = frozenset({"progress", "behaviours", "focus", "coach", "practice"})

#: The activity a counselor sees, as (agent, kind) with the data keys kept: the
#: live coach's notes and the call's pause and resume. Everything else (the
#: mind, observer, director, actor fallbacks and repeat limits, curveballs,
#: latency, voice fallbacks) is the inside view and stays staff-only.
COUNSELOR_ACTIVITY: Dict[Tuple[str, str], Tuple[str, ...]] = {
    ("coach", "note"): ("turn",),
    ("session", "paused"): ("t",),
    ("session", "resumed"): ("t",),
}
#: The report keys a counselor sees.
COUNSELOR_REPORT_KEYS = ("learnerTurns", "focus", "safety", "safetyAsked")
#: The manifest keys a counselor's ``hello`` keeps (no cast, budgets or pins).
COUNSELOR_MANIFEST_KEYS = (
    "id",
    "code",
    "version",
    "title",
    "summary",
    "setting",
    "languages",
    "focus",
    "brief",
)
#: The ``hello`` keys a counselor's view keeps, besides the trimmed manifest.
COUNSELOR_HELLO_KEYS = ("type", "language", "brief", "voice", "coach")


def counselor_view(message: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """What of one published message a counselor may receive, or None.

    An allowlist, so a new kind of message stays staff-only until it is added
    here on purpose."""
    kind = message.get("type")
    if kind == "activity":
        keep = COUNSELOR_ACTIVITY.get((message.get("agent"), message.get("kind")))
        if keep is None:
            return None
        data = message.get("data") or {}
        return {
            "type": "activity",
            "seq": message.get("seq"),
            "t": message.get("t"),
            "agent": message.get("agent"),
            "kind": message.get("kind"),
            "text": message.get("text", ""),
            "data": {k: data[k] for k in keep if k in data},
        }
    if kind == "report":
        data = message.get("data") or {}
        return {
            "type": "report",
            "data": {k: data[k] for k in COUNSELOR_REPORT_KEYS if k in data},
        }
    if kind == "hello":
        roleplay = message.get("roleplay") or {}
        view = {k: message[k] for k in COUNSELOR_HELLO_KEYS if k in message}
        view["roleplay"] = {
            k: roleplay[k] for k in COUNSELOR_MANIFEST_KEYS if k in roleplay
        }
        return view
    return None


Publish = Callable[[bytes], Awaitable[None]]
Spawn = Callable[[Awaitable[Any], str], None]


class ActivityLog:
    def __init__(
        self,
        publish: Optional[Publish],
        spawn: Spawn,
        *,
        clock: Callable[[], float] = time.monotonic,
        counselor: bool = False,
    ) -> None:
        self._publish = publish
        #: A counselor is in the room: publish only :func:`counselor_view`.
        self.counselor = counselor
        self._spawn = spawn
        self._clock = clock
        self._started = clock()
        self._seq = 0
        self.entries: List[Dict[str, Any]] = []
        self.latest_report: Optional[Dict[str, Any]] = None
        #: Every entry ever emitted, by ``agent.kind``.
        self.counts: Counter = Counter()
        #: Entries emitted by shared ingredients, by ingredient code then kind.
        self.ingredient_events: Dict[str, Counter] = {}
        #: The latest value of each standard signal (``SIGNAL_NAMES``).
        self.signals: Dict[str, Any] = {}

    @property
    def started(self) -> float:
        """The clock reading ``t`` is measured from."""
        return self._started

    def elapsed(self) -> float:
        """Seconds since the session started, on the log's own clock."""
        return round(self._clock() - self._started, 2)

    def hello(self, manifest: Dict[str, Any], language: str, **fields: Any) -> None:
        """The first message: the roleplay, its language, and the session's
        own ``fields`` (its brief, voice and coach)."""
        self._send(
            {"type": "hello", "roleplay": manifest, "language": language, **fields}
        )

    def emit(
        self,
        agent: str,
        kind: str,
        text: str,
        data: Optional[Dict[str, Any]] = None,
        *,
        ingredient: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Record one thing ``agent`` did and send it to the Lab tab.
        ``ingredient`` is the code of the shared ingredient that did it."""
        self._seq += 1
        entry: Dict[str, Any] = {
            "type": "activity",
            "seq": self._seq,
            "t": self.elapsed(),
            "agent": agent,
            "kind": kind,
            "text": (text or "")[:MAX_TEXT_CHARS],
            "data": data or {},
        }
        if ingredient:
            entry["ingredient"] = ingredient
            self.ingredient_events.setdefault(ingredient, Counter())[kind] += 1
        key = f"{agent}.{kind}"
        if key in self.counts or len(self.counts) < MAX_COUNTED_KINDS:
            self.counts[key] += 1
        self.entries.append(entry)
        if len(self.entries) > MAX_ENTRIES:
            del self.entries[0]
        self._send(entry)
        return entry

    def signal(self, name: str, value: Dict[str, Any]) -> None:
        """Record the latest value of one of the run's standard signals; it
        goes to ally-be with the run log. Never raises: an unknown name or a
        value that is not JSON is dropped with a warning."""
        if name not in SIGNAL_NAMES:
            logger.warning("[ROLEPLAY_LAB] unknown signal %r dropped", name)
            return
        try:
            json.dumps(value)
        except (TypeError, ValueError):
            logger.warning("[ROLEPLAY_LAB] signal %r is not JSON; dropped", name)
            return
        self.signals[name] = value

    def report(self, data: Dict[str, Any]) -> None:
        """Replace the session's skills report."""
        self.latest_report = data
        self._send({"type": "report", "data": data})

    def _send(self, message: Dict[str, Any]) -> None:
        if self._publish is None:
            return
        if self.counselor:
            view = counselor_view(message)
            if view is None:
                return
            message = view
        try:
            payload = json.dumps(message, ensure_ascii=False).encode("utf-8")
        except (TypeError, ValueError):
            logger.warning("[ROLEPLAY_LAB] activity entry is not JSON; dropped")
            return
        if len(payload) > MAX_PACKET_BYTES:
            logger.warning(
                "[ROLEPLAY_LAB] activity entry of %d bytes dropped", len(payload)
            )
            return
        self._spawn(self._safe_publish(payload), "roleplay-lab-activity")

    async def _safe_publish(self, payload: bytes) -> None:
        try:
            assert self._publish is not None
            await self._publish(payload)
        except Exception:  # noqa: BLE001 - a lost log line is never fatal
            logger.debug("[ROLEPLAY_LAB] activity publish failed", exc_info=True)
