"""The run log: what one Lab run leaves behind for the people improving it.

When ally-be starts a Lab session it records a run (``LAB-001-R12``) and puts
its id in the dispatch. At the end, the worker sends that run one log: the
conversation as text (both sides), every activity entry, the last report, how
and when it ended, and the roleplay's code and version. Staff add feedback to
the run in the Lab tab; Claude Code reads runs and feedback through the Lab's
MCP to improve the roleplay (``docs/roleplay-lab.md`` → Runs and feedback).

The log also carries the run's **signals** (:func:`build_signals`): a few
numbers about every run, in one shape for every roleplay, so ally-be can sum
them across runs, versions, roleplays and ingredients without reading a
single transcript (``docs/roleplay-lab.md`` → Learning from runs).

Sending it is best effort and happens after the player has gone: a lost log
costs a record, never a reply. No audio is kept.
"""

from __future__ import annotations

import json
import math
from collections import Counter
from datetime import datetime, timezone
from typing import Any, Callable, Dict, List, Optional, Sequence

import httpx

from app.core.config import settings
from app.core.logger import get_logger

logger = get_logger(__name__)

RUN_LOG_PATH = "/api/v1/roleplay-lab/runs/{run_id}/log"
#: ally-be takes JSON bodies up to 1 MB; stay well under it.
MAX_LOG_BYTES = 800_000
#: Lines kept: far above a 30-minute conversation.
MAX_TRANSCRIPT_LINES = 1_000
MAX_LINE_CHARS = 2_000
UPLOAD_TIMEOUT_S = 10.0
#: The shape of ``signals``; bump it when a field changes meaning.
SIGNALS_VERSION = 1

PLAYER = "player"
CHARACTER = "character"


class Transcript:
    """Both sides of the conversation, from the voice session's
    ``conversation_item_added`` events: what the player said (as heard) and
    what the character said (as written; ``interrupted`` when cut off)."""

    def __init__(self, elapsed: Callable[[], float]) -> None:
        self._elapsed = elapsed
        self.lines: List[Dict[str, Any]] = []
        self.dropped = 0
        #: Lines per speaker, and interrupted lines, counted before any cap.
        self.counts: Counter = Counter()

    def on_item_added(self, event: Any) -> None:
        """A LiveKit event handler: synchronous, and it never raises."""
        try:
            item = getattr(event, "item", None)
            role = getattr(item, "role", None)
            if role not in ("user", "assistant"):
                return
            text = (getattr(item, "text_content", None) or "").strip()
            if not text:
                return
            speaker = PLAYER if role == "user" else CHARACTER
            interrupted = bool(getattr(item, "interrupted", False))
            self.counts[speaker] += 1
            if interrupted:
                self.counts["interrupted"] += 1
            if len(self.lines) >= MAX_TRANSCRIPT_LINES:
                self.dropped += 1
                return
            self.lines.append(
                {
                    "seq": len(self.lines) + 1,
                    "t": self._elapsed(),
                    "speaker": speaker,
                    "text": text[:MAX_LINE_CHARS],
                    "interrupted": interrupted,
                }
            )
        except Exception:  # noqa: BLE001 - a lost line is never fatal
            logger.debug("[ROLEPLAY_LAB] transcript line dropped", exc_info=True)


def _iso(moment: datetime) -> str:
    return moment.astimezone(timezone.utc).isoformat()


def percentile(values: Sequence[float], q: float) -> Optional[float]:
    """The nearest-rank percentile ``q`` (0-100) of ``values``; None if empty."""
    if not values:
        return None
    ordered = sorted(values)
    rank = max(1, math.ceil(q / 100 * len(ordered)))
    return round(ordered[rank - 1], 2)


def build_signals(
    *,
    manifest: Any,
    transcript: Transcript,
    log: Any,
    latencies_s: Sequence[float],
) -> Dict[str, Any]:
    """The run's signals: what ally-be sums across runs.

    * ``turns``: lines each side spoke, and how many were cut off;
    * ``replies``: reply latency (end of the learner's speech to first audio)
      against the roleplay's own budget;
    * ``progress`` and ``behaviours``: reported by the ingredients that know
      them (``ActivityLog.signal``), when the roleplay uses them;
    * ``ingredients``: what each shared ingredient did, by kind;
    * ``activity``: every activity entry, by ``agent.kind``;
    * ``pins``: the ingredients the roleplay is built from, as pinned.
    """
    budget = manifest.budgets.first_audio_p95_s
    signals: Dict[str, Any] = {
        "v": SIGNALS_VERSION,
        "turns": {
            "player": transcript.counts[PLAYER],
            "character": transcript.counts[CHARACTER],
            "interrupted": transcript.counts["interrupted"],
        },
        "replies": {
            "count": len(latencies_s),
            "p50S": percentile(latencies_s, 50),
            "p95S": percentile(latencies_s, 95),
            "maxS": round(max(latencies_s), 2) if latencies_s else None,
            "budgetS": budget,
            "overBudget": sum(1 for s in latencies_s if s > budget),
        },
        "ingredients": {
            code: dict(kinds) for code, kinds in sorted(log.ingredient_events.items())
        },
        "activity": dict(log.counts),
        "pins": list(getattr(manifest, "ingredients", []) or []),
    }
    for name, value in log.signals.items():
        signals[name] = value
    return signals


def build_run_log(
    *,
    room_name: str,
    manifest: Any,
    language: str,
    started_at: datetime,
    ended_at: datetime,
    end_reason: str,
    transcript: Transcript,
    activity: List[Dict[str, Any]],
    report: Optional[Dict[str, Any]],
    signals: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """The body ally-be stores for the run, cut to fit ``MAX_LOG_BYTES``.
    The signals are small and never cut."""
    log: Dict[str, Any] = {
        "roomName": room_name,
        "roleplayId": manifest.id,
        "roleplayCode": manifest.code,
        "roleplayVersion": manifest.version,
        "language": language,
        "startedAt": _iso(started_at),
        "endedAt": _iso(ended_at),
        "durationS": round(max(0.0, (ended_at - started_at).total_seconds()), 1),
        "endReason": end_reason,
        "transcript": list(transcript.lines),
        "activity": [
            {k: v for k, v in entry.items() if k != "type"} for entry in activity
        ],
        "report": report,
        "trimmed": {"transcriptLines": transcript.dropped},
    }
    if signals is not None:
        log["signals"] = signals
    return fit_to_budget(log)


def _size(log: Dict[str, Any]) -> int:
    return len(json.dumps(log, ensure_ascii=False).encode("utf-8"))


def fit_to_budget(log: Dict[str, Any], budget: int = MAX_LOG_BYTES) -> Dict[str, Any]:
    """Cut a log that is too big, least useful first: the structured ``data``
    of activity entries (their text stays), then the oldest activity entries,
    then the oldest transcript lines. What was cut is counted in ``trimmed``."""
    if _size(log) <= budget:
        return log
    trimmed = log.setdefault("trimmed", {})
    activity = log.get("activity") or []
    stripped = 0
    for entry in activity:
        if entry.get("data"):
            entry["data"] = {}
            stripped += 1
    trimmed["activityData"] = stripped
    dropped = 0
    while activity and _size(log) > budget:
        activity.pop(0)
        dropped += 1
    trimmed["activityEntries"] = dropped
    lines = log.get("transcript") or []
    cut = 0
    while lines and _size(log) > budget:
        lines.pop(0)
        cut += 1
    trimmed["transcriptLines"] = trimmed.get("transcriptLines", 0) + cut
    return log


async def send_run_log(
    run_id: str,
    log: Dict[str, Any],
    *,
    transport: Optional[httpx.AsyncBaseTransport] = None,
) -> bool:
    """POST the log to ally-be with the service key. True when it was stored;
    never raises."""
    url = settings.CORE_SERVICE_BASE_URL.rstrip("/") + RUN_LOG_PATH.format(
        run_id=run_id
    )
    try:
        async with httpx.AsyncClient(
            timeout=UPLOAD_TIMEOUT_S, transport=transport
        ) as http:
            response = await http.post(
                url,
                json=log,
                headers={"x-api-key": settings.CORE_SERVICE_API_KEY},
            )
    except Exception as exc:  # noqa: BLE001 - best effort
        logger.warning("[ROLEPLAY_LAB] run log for %s not sent: %s", run_id, exc)
        return False
    if response.status_code >= 400:
        logger.warning(
            "[ROLEPLAY_LAB] run log for %s refused: HTTP %s",
            run_id,
            response.status_code,
        )
        return False
    logger.info(
        "[ROLEPLAY_LAB] run log for %s stored (%d lines, %d activity entries)",
        run_id,
        len(log.get("transcript") or []),
        len(log.get("activity") or []),
    )
    return True
