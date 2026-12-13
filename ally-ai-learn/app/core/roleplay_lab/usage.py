"""Speech usage and reply latency for a Lab session.

STT and TTS are recorded as the guide worker records its own (per audio
millisecond, per synthesised character, from LiveKit's metrics) under the
``roleplay_lab_stt`` / ``roleplay_lab_tts`` labels, with
``metadata.roleplayId``.

Latency — end of the learner's speech to the character's first audio — goes to
the activity log after every reply, set against the roleplay's own budget, so
whoever plays it in the Lab sees whether the design is fast enough.
"""

from __future__ import annotations

from typing import Any, Callable, Optional, Tuple

from app.core.llm_usage.tasks import LLMTask
from app.core.logger import get_logger
from app.core.roleplay_lab.activity import ActivityLog

logger = get_logger(__name__)


def _default_emit(room: str, **kwargs: Any) -> None:
    try:
        from app.core.llm_usage.emitter import emit_ai_usage

        emit_ai_usage(room, **kwargs)
    except Exception:  # noqa: BLE001 - usage is best-effort
        logger.debug("[ROLEPLAY_LAB] usage emit skipped", exc_info=True)


class LabVoiceMetrics:
    def __init__(
        self,
        room: str,
        *,
        roleplay_id: str,
        log: ActivityLog,
        budget_s: float,
        stt_meta: Tuple[str, str],
        tts_meta: Tuple[str, str],
        emit: Callable[..., None] = _default_emit,
    ) -> None:
        self._room = room
        self._roleplay_id = roleplay_id
        self._log = log
        self._budget_s = budget_s
        self._stt_provider, self._stt_model = stt_meta
        self._tts_provider, self._tts_model = tts_meta
        self._emit = emit
        self._user_stopped_at: Optional[float] = None
        self.latencies_s: list[float] = []

    def on_metrics_collected(self, event: Any) -> None:
        try:
            metric = getattr(event, "metrics", None)
            kind = type(metric).__name__
            meta = {"roleplayId": self._roleplay_id}
            if kind == "STTMetrics":
                audio_s = getattr(metric, "audio_duration", None)
                if audio_s and audio_s > 0:
                    self._emit(
                        self._room,
                        service="stt",
                        provider=self._stt_provider,
                        model=self._stt_model,
                        task=LLMTask.ROLEPLAY_LAB_STT.value,
                        audio_ms=int(audio_s * 1000),
                        metadata=meta,
                    )
            elif kind == "TTSMetrics":
                chars = getattr(metric, "characters_count", None)
                if chars:
                    self._emit(
                        self._room,
                        service="tts",
                        provider=self._tts_provider,
                        model=self._tts_model,
                        task=LLMTask.ROLEPLAY_LAB_TTS.value,
                        characters=int(chars),
                        metadata=meta,
                    )
        except Exception:  # noqa: BLE001 - metrics must never break a session
            logger.exception("[ROLEPLAY_LAB] metrics hook failed")

    def on_user_state_changed(self, event: Any) -> None:
        if getattr(event, "old_state", None) == "speaking":
            self._user_stopped_at = getattr(event, "created_at", None)

    def on_agent_state_changed(self, event: Any) -> None:
        if getattr(event, "new_state", None) != "speaking":
            return
        stopped = self._user_stopped_at
        if stopped is None:
            return
        self._user_stopped_at = None
        latency = max(0.0, float(getattr(event, "created_at", stopped)) - stopped)
        self.latencies_s.append(latency)
        within = latency <= self._budget_s
        self._log.emit(
            "stage",
            "latency",
            f"Replied in {latency:.1f}s "
            f"({'within' if within else 'over'} the {self._budget_s:.1f}s budget)",
            {"seconds": round(latency, 2), "budget": self._budget_s},
        )
        logger.info(
            "[ROLEPLAY_LAB_LATENCY] response_latency_ms=%.0f room=%s",
            latency * 1000,
            self._room,
        )
