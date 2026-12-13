"""The activity log: what happens inside a roleplay, in one standard shape.

Every roleplay design is different, so the Lab tab cannot know what a "mind"
or an "observer" is. It only reads this log, sent on the data topic
``roleplay-lab``:

* ``{"type": "hello", "roleplay": <manifest>, "language"}`` — once, when the
  learner is in the room;
* ``{"type": "activity", "seq", "t", "agent", "kind", "text", "data"}`` — one
  per thing an agent did (``t`` is seconds since the session started);
* ``{"type": "report", "data"}`` — the latest skills report, replaced whole
  each time it changes, so a late or reconnecting tab still gets all of it.

Publishing never blocks the caller and never raises: LiveKit event handlers
are synchronous, and a lost log line must never cost the learner a reply.
"""

from __future__ import annotations

import json
import time
from typing import Any, Awaitable, Callable, Dict, List, Optional

from app.core.logger import get_logger

logger = get_logger(__name__)

ACTIVITY_TOPIC = "roleplay-lab"
#: A data packet must stay well under LiveKit's reliable-message limit.
MAX_TEXT_CHARS = 500
MAX_PACKET_BYTES = 12_000
#: Entries kept in memory: the run log sent to ally-be at the end (runlog.py)
#: carries them all. Far above a 30-minute session's worth.
MAX_ENTRIES = 2_000

Publish = Callable[[bytes], Awaitable[None]]
Spawn = Callable[[Awaitable[Any], str], None]


class ActivityLog:
    def __init__(
        self,
        publish: Optional[Publish],
        spawn: Spawn,
        *,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._publish = publish
        self._spawn = spawn
        self._clock = clock
        self._started = clock()
        self._seq = 0
        self.entries: List[Dict[str, Any]] = []
        self.latest_report: Optional[Dict[str, Any]] = None

    @property
    def started(self) -> float:
        """The clock reading ``t`` is measured from."""
        return self._started

    def elapsed(self) -> float:
        """Seconds since the session started, on the log's own clock."""
        return round(self._clock() - self._started, 2)

    def hello(self, manifest: Dict[str, Any], language: str) -> None:
        self._send({"type": "hello", "roleplay": manifest, "language": language})

    def emit(
        self,
        agent: str,
        kind: str,
        text: str,
        data: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """Record one thing ``agent`` did and send it to the Lab tab."""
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
        self.entries.append(entry)
        if len(self.entries) > MAX_ENTRIES:
            del self.entries[0]
        self._send(entry)
        return entry

    def report(self, data: Dict[str, Any]) -> None:
        """Replace the session's skills report."""
        self.latest_report = data
        self._send({"type": "report", "data": data})

    def _send(self, message: Dict[str, Any]) -> None:
        if self._publish is None:
            return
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
