"""IntegrityMonitorService: wires the detector to a live session and reports to Core.

The detector (detector.py) is pure; this is the glue. It listens to events the worker
already receives — agent/user speaking state and committed turns — and turns them into
reports for Core.

Flag for review, never block
----------------------------
Nothing here touches the learner's session: no data-channel message, no prompt change,
no early end. An admin sees the flag in the session log and decides. That is the v1
policy on purpose — the signals are behavioural and an honest, fluent speaker can trip
them, so a wrong flag has to cost an admin a minute rather than a learner their call.

Off the critical path, always
-----------------------------
Every entry point is synchronous, does a few list operations and returns, and swallows
its own errors: ``assess()`` over a dozen numbers is microseconds, and the only I/O (the
SQS send) is a tracked background task. "Latency is the product" in this worker, so a
broken monitor must be invisible to the learner.

What gets sent
--------------
* ``final=False`` the first time the session reaches ``flagged``, so a worker that dies
  mid-call still leaves evidence.
* ``final=True`` once at the end, for every voice session with learner speech — flagged
  or not — so the flag rate and score spread can be measured and the thresholds tuned.
Both carry the session's *worst* moment (peak score), not just the last reading: a
learner who relays for ten minutes and then improvises for one has still relayed.
"""

from __future__ import annotations

import asyncio
import time
from typing import Any, Callable, Optional, Set, Tuple

from app.core.config import settings
from app.core.events.schemas import CoreEventMessageType, IntegrityReportData
from app.core.integrity.detector import (
    LEVEL_CLEAR,
    LEVEL_FLAGGED,
    LEVEL_WATCH,
    IntegrityAssessment,
    IntegrityDetector,
    IntegrityThresholds,
)
from app.core.logger import get_logger
from app.core.tasks import spawn_background_task

logger = get_logger(__name__)

#: Room-name prefixes that are not learner practice calls: Studio previews, the
#: Roleplay Lab (staff), the Ally guide.
_EXCLUDED_ROOM_PREFIXES = ("preview-", "lab-", "guide-")


_LEVEL_RANK = {LEVEL_CLEAR: 0, LEVEL_WATCH: 1, LEVEL_FLAGGED: 2}


def is_integrity_monitor_enabled(room_name: str, *, is_text_chat: bool = False) -> bool:
    """Whether a session should be monitored at all.

    Text chat has no speech timing to read, and the excluded rooms are not learners.
    """
    if not getattr(settings, "INTEGRITY_MONITOR_ENABLED", True):
        return False
    if is_text_chat:
        return False
    return not (room_name or "").startswith(_EXCLUDED_ROOM_PREFIXES)


def thresholds_from_settings() -> IntegrityThresholds:
    return IntegrityThresholds(
        watch_score=float(getattr(settings, "INTEGRITY_WATCH_SCORE", 35.0)),
    )


def _severity(a: IntegrityAssessment) -> Tuple[int, float]:
    """Level first: a flag outranks a higher-scoring read that only reached watch."""
    return (_LEVEL_RANK[a.level], a.score)


class IntegrityMonitorService:
    """One per session. Feed it the worker's events; it reports to Core."""

    def __init__(
        self,
        *,
        room_id: str,
        scenario_id: Optional[int] = None,
        language_code: Optional[str] = None,
        thresholds: Optional[IntegrityThresholds] = None,
        is_paused: Optional[Callable[[], bool]] = None,
        is_excluded: Optional[Callable[[], bool]] = None,
        send: Optional[Callable[[str], Any]] = None,
        clock: Callable[[], float] = time.time,
    ) -> None:
        self._room_id = room_id
        self._scenario_id = scenario_id
        self._language_code = language_code
        self._is_paused = is_paused
        self._is_excluded = is_excluded
        self._send = send
        self._clock = clock
        self._detector = IntegrityDetector(thresholds or thresholds_from_settings())
        self._tasks: Set[asyncio.Task] = set()
        self._seq = 0
        self._peak: Optional[IntegrityAssessment] = None
        self._flag_sent = False
        self._closed = False

    # ------------------------------------------------------------------
    # Event feed — synchronous, cheap, never raises
    # ------------------------------------------------------------------

    def on_agent_state(self, new_state: Optional[str], ts: Optional[float] = None):
        try:
            now = ts if ts is not None else self._clock()
            if new_state == "speaking":
                self._detector.on_agent_speaking(now)
            else:
                self._detector.on_agent_idle(now)
        except Exception:  # noqa: BLE001 - never break a session
            logger.debug("[integrity] agent-state handler failed", exc_info=True)

    def on_user_state(self, new_state: Optional[str], ts: Optional[float] = None):
        try:
            if new_state != "speaking":
                return
            if self._paused() or self._excluded():
                # A paused call or a test bot has no human reply delay to read.
                self._detector.reset_timing()
                return
            self._detector.on_learner_speech_start(
                ts if ts is not None else self._clock()
            )
        except Exception:  # noqa: BLE001
            logger.debug("[integrity] user-state handler failed", exc_info=True)

    def on_item(self, role: Optional[str], text: Optional[str]) -> None:
        """A committed conversation item. Assistant items only record their length."""
        try:
            if role == "assistant":
                self._detector.on_agent_item(text or "")
                return
            if self._excluded():
                return
            self._detector.on_learner_item(text or "")
            self._after_learner_turn()
        except Exception:  # noqa: BLE001
            logger.debug("[integrity] item handler failed", exc_info=True)

    # ------------------------------------------------------------------
    # Assessment and reporting
    # ------------------------------------------------------------------

    def _after_learner_turn(self) -> None:
        current = self._detector.assess()
        if self._peak is None or _severity(current) >= _severity(self._peak):
            self._peak = current
        if current.level == LEVEL_FLAGGED and not self._flag_sent:
            self._flag_sent = True
            logger.info(
                "[integrity] room=%s scenario=%s FLAGGED score=%.1f signals=%s",
                self._room_id,
                self._scenario_id,
                current.score,
                [s.name for s in current.signals],
            )
            self._enqueue(self._peak, final=False)

    def _paused(self) -> bool:
        if self._is_paused is None:
            return False
        try:
            return bool(self._is_paused())
        except Exception:  # noqa: BLE001 - treat an unreadable clock as running
            return False

    def _excluded(self) -> bool:
        if self._is_excluded is None:
            return False
        try:
            return bool(self._is_excluded())
        except Exception:  # noqa: BLE001
            return False

    def _build(self, assessment: IntegrityAssessment, final: bool):
        self._seq += 1
        data = assessment.to_dict()
        return CoreEventMessageType.create_integrity_report(
            self._room_id,
            IntegrityReportData(
                level=data["level"],
                score=data["score"],
                signals=data["signals"],
                learner_turns=data["learner_turns"],
                long_replies=data["long_replies"],
                latency_samples=data["latency_samples"],
                latency_median_s=data["latency_median_s"],
                latency_cv=data["latency_cv"],
                final=final,
                seq=self._seq,
                language=self._language_code,
                env=settings.ENV.value,
            ),
        )

    def _send_fn(self) -> Callable[[str], Any]:
        if self._send is not None:
            return self._send
        from app.core.events.handlers import send_event_to_queue

        return send_event_to_queue

    def _enqueue(self, assessment: IntegrityAssessment, final: bool) -> None:
        try:
            message = self._build(assessment, final)
            spawn_background_task(
                self._send_fn()(message.model_dump_json()),
                name="integrity-report-send",
                background_tasks=self._tasks,
            )
        except Exception:  # noqa: BLE001 - a report must never break a session
            logger.exception("[integrity] failed to enqueue report for Core")

    # ------------------------------------------------------------------
    # Teardown
    # ------------------------------------------------------------------

    async def aclose(self) -> None:
        """Send the final report, then wait for sends in flight. Safe to call twice."""
        if self._closed:
            return
        self._closed = True
        try:
            final = self._peak or self._detector.assess()
            if final.learner_turns > 0:
                message = self._build(final, final=True)
                await self._send_fn()(message.model_dump_json())
        except Exception:  # noqa: BLE001
            logger.exception("[integrity] failed to send final report")
        tasks = list(self._tasks)
        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)
        self._tasks.clear()
        logger.info(
            "[integrity] room=%s scenario=%s closed — peak level=%s score=%.1f",
            self._room_id,
            self._scenario_id,
            (self._peak.level if self._peak else "clear"),
            (self._peak.score if self._peak else 0.0),
        )
