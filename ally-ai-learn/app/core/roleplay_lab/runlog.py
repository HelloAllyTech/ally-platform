"""The run log: what one Lab run leaves behind for the people improving it.

When ally-be starts a Lab session it records a run (``LAB-001-R12``) and puts
its id in the dispatch. At the end, the worker sends that run one log: the
conversation as text (both sides), every activity entry, the last report, how
and when it ended, and the roleplay's code and version. Staff add feedback to
the run in the Lab tab; Claude Code reads runs and feedback through the Lab's
MCP to improve the roleplay (``docs/roleplay-lab.md`` → Runs and feedback).

Sending it is best effort and happens after the player has gone: a lost log
costs a record, never a reply. No audio is kept.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any, Callable, Dict, List, Optional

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
            if len(self.lines) >= MAX_TRANSCRIPT_LINES:
                self.dropped += 1
                return
            self.lines.append(
                {
                    "seq": len(self.lines) + 1,
                    "t": self._elapsed(),
                    "speaker": PLAYER if role == "user" else CHARACTER,
                    "text": text[:MAX_LINE_CHARS],
                    "interrupted": bool(getattr(item, "interrupted", False)),
                }
            )
        except Exception:  # noqa: BLE001 - a lost line is never fatal
            logger.debug("[ROLEPLAY_LAB] transcript line dropped", exc_info=True)


def _iso(moment: datetime) -> str:
    return moment.astimezone(timezone.utc).isoformat()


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
) -> Dict[str, Any]:
    """The body ally-be stores for the run, cut to fit ``MAX_LOG_BYTES``."""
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
