"""The Roleplay Lab runtime: one Lab session, from dispatch to the learner leaving.

The roleplay worker routes a job here when ally-be dispatched it into a ``lab-``
room with ``kind: roleplay_lab`` (``app/worker.py`` ``dispatch_entrypoint``).
This module:

1. loads the roleplay named in the dispatch (``registry.py``);
2. connects, waits for the person playing it, and sends the ``hello`` line of
   the activity log;
3. hands a :class:`LabSession` to ``roleplay.run`` — from there the roleplay's
   own code decides everything;
4. keeps the job alive until the learner leaves, the room closes, the
   roleplay calls ``lab.finish``, or ``MAX_SESSION_S`` (30 minutes) passes;
5. sends the run's log to ally-be, when ally-be recorded a run for it
   (``runlog.py``): the conversation as text, the activity log, the report and
   the run's signals.

No scenario, graph, events, scoring or SQS transcript is involved: the Lab is
a sandbox for code-authored roleplays, played from the admin Roleplay Lab tab.
"""

from __future__ import annotations

import asyncio
from datetime import datetime, timezone
from typing import Any, Awaitable, Callable, Optional, Set, Type

from livekit.agents import AgentSession, llm
from livekit.agents.voice.room_io import AudioInputOptions, RoomOptions
from livekit.plugins import noise_cancellation

from app.core.config import settings
from app.core.guide.session import provider_language_code
from app.core.livekit.audio_filters import (
    session_livekit_url,
    supports_noise_cancellation,
)
from app.core.logger import get_logger
from app.core.roleplay_lab.activity import ACTIVITY_TOPIC, ActivityLog
from app.core.roleplay_lab.contract import Roleplay
from app.core.roleplay_lab.dispatch import LabDispatch
from app.core.roleplay_lab.models import LabModel
from app.core.roleplay_lab.registry import load_roleplay
from app.core.roleplay_lab.runlog import (
    Transcript,
    build_run_log,
    build_signals,
    send_run_log,
)
from app.core.roleplay_lab.speech import (
    VoiceSpec,
    build_stt_client,
    build_tts_client,
    resolve_turn_detection,
    resolve_voice,
)
from app.core.roleplay_lab.usage import LabVoiceMetrics
from app.core.tasks import spawn_background_task

logger = get_logger(__name__)

#: How long the worker waits for the person playing the roleplay to join.
LEARNER_JOIN_TIMEOUT_S = 60.0
#: The longest a Lab session runs: a forgotten tab must not run up a bill.
MAX_SESSION_S = 30 * 60.0


class CodeOwnedLLM(llm.LLM):
    """Fills the session's LLM slot so LiveKit runs STT → reply → TTS. A Lab
    roleplay writes its replies in its own ``Agent.llm_node``, so ``chat`` is
    never reached."""

    @property
    def model(self) -> str:
        return "roleplay-lab"

    @property
    def provider(self) -> str:
        return "roleplay-lab"

    def chat(self, **_: Any) -> llm.LLMStream:
        raise RuntimeError(
            "Roleplay Lab replies come from the roleplay's Agent.llm_node; "
            "the session LLM is never called."
        )


class LabSession:
    """What the runtime gives a roleplay: its room, language, activity log,
    models, voice kit and a way to end the session."""

    def __init__(self, ctx: Any, roleplay: Roleplay, dispatch: LabDispatch) -> None:
        self.ctx = ctx
        self.manifest = type(roleplay).manifest
        self.language = self.manifest.speaks(dispatch.language)
        self.language_code = provider_language_code(self.language)
        self.room_name: str = ctx.room.name
        self.session: Optional[AgentSession] = None
        self.voice_metrics: Optional[LabVoiceMetrics] = None
        self.finished = asyncio.Event()
        self.finish_reason = "roleplay_lab_over"
        self._tasks: Set[asyncio.Task] = set()
        self.log = ActivityLog(self._publish, self.spawn, counselor=dispatch.counselor)
        #: The run ally-be recorded for this session; None: not recorded.
        self.run_id: Optional[str] = dispatch.run_id
        self.started_at = datetime.now(timezone.utc)
        self.transcript = Transcript(self.log.elapsed)

    # -- kit -------------------------------------------------------------------

    @property
    def vad(self) -> Any:
        return self.ctx.proc.userdata.get("vad")

    def spawn(self, coro: Awaitable[Any], name: str) -> None:
        """Fire-and-forget work, tracked so it is never silently dropped."""
        spawn_background_task(coro, name=name, background_tasks=self._tasks)

    def model(
        self,
        agent: str,
        *,
        hot: bool = False,
        temperature: Optional[float] = None,
        model: Optional[str] = None,
    ) -> LabModel:
        """A model client for one agent of the roleplay. ``hot`` marks the
        reply the learner waits on; everything else is off the reply path."""
        return LabModel(
            room=self.room_name,
            roleplay_id=self.manifest.id,
            agent=agent,
            hot=hot,
            temperature=temperature,
            model=model,
            language_code=self.language_code,
        )

    async def start_voice(self, agent: Any, voice: VoiceSpec) -> AgentSession:
        """Start a LiveKit voice session for ``agent`` (whose ``llm_node``
        writes the replies) with the given voice, in this room."""
        lab_voice = resolve_voice(voice, self.language)
        stt_client = build_stt_client(lab_voice)
        tts_client = build_tts_client(lab_voice)
        turn_detection, endpointing = resolve_turn_detection(self.language, self.vad)
        session = AgentSession(
            stt=stt_client.stt_instance,
            tts=tts_client.tts_instance,
            vad=self.vad,
            llm=CodeOwnedLLM(),
            turn_detection=turn_detection,
            **endpointing,
        )
        metrics = LabVoiceMetrics(
            self.room_name,
            roleplay_id=self.manifest.id,
            log=self.log,
            budget_s=self.manifest.budgets.first_audio_p95_s,
            stt_meta=lab_voice.stt_meta,
            tts_meta=lab_voice.tts_meta,
        )
        session.on("metrics_collected", metrics.on_metrics_collected)
        session.on("user_state_changed", metrics.on_user_state_changed)
        session.on("agent_state_changed", metrics.on_agent_state_changed)
        session.on("conversation_item_added", self.transcript.on_item_added)

        def _on_close(event: Any) -> None:
            raw = getattr(event, "reason", None)
            reason = getattr(raw, "value", raw)
            if getattr(event, "error", None) is not None:
                logger.error(
                    "[ROLEPLAY_LAB] session closed on an error: %s", event.error
                )
            self.finish(f"roleplay_lab_closed_{reason or 'unknown'}")

        session.on("close", _on_close)

        await session.start(
            agent=agent, room=self.ctx.room, room_options=self._room_options()
        )
        self.session = session
        self.voice_metrics = metrics
        return session

    def finish(self, reason: str) -> None:
        """End the session. Idempotent; the first reason wins."""
        if not self.finished.is_set():
            self.finish_reason = reason
            self.finished.set()

    async def save_run(self) -> bool:
        """Send this run's log to ally-be, if it recorded a run. Never raises."""
        if not self.run_id:
            return False
        try:
            log = build_run_log(
                room_name=self.room_name,
                manifest=self.manifest,
                language=self.language,
                started_at=self.started_at,
                ended_at=datetime.now(timezone.utc),
                end_reason=self.finish_reason,
                transcript=self.transcript,
                activity=self.log.entries,
                report=self.log.latest_report,
                signals=build_signals(
                    manifest=self.manifest,
                    transcript=self.transcript,
                    log=self.log,
                    latencies_s=(
                        self.voice_metrics.latencies_s if self.voice_metrics else []
                    ),
                ),
            )
            return await send_run_log(self.run_id, log)
        except Exception:  # noqa: BLE001 - a lost record is never fatal
            logger.exception("[ROLEPLAY_LAB] run log for %s failed", self.run_id)
            return False

    # -- internals -------------------------------------------------------------

    async def _publish(self, payload: bytes) -> None:
        await self.ctx.room.local_participant.publish_data(
            payload, reliable=True, topic=ACTIVITY_TOPIC
        )

    def _room_options(self) -> RoomOptions:
        url = session_livekit_url(self.ctx, settings.LIVEKIT_URL)
        bvc = None
        if supports_noise_cancellation(
            url, enabled=getattr(settings, "LIVEKIT_NOISE_CANCELLATION_ENABLED", False)
        ):
            bvc = self.ctx.proc.userdata.get("bvc") or noise_cancellation.BVC()
        return RoomOptions(
            text_input=False,
            audio_input=AudioInputOptions(noise_cancellation=bvc),
            # Captions go out on lk.transcription (on by default): the Lab tab
            # shows both sides of the conversation from them.
            close_on_disconnect=True,
        )


async def run_lab_session(
    ctx: Any,
    dispatch: LabDispatch,
    *,
    load: Callable[[str], Optional[Type[Roleplay]]] = load_roleplay,
    learner_timeout_s: float = LEARNER_JOIN_TIMEOUT_S,
    max_session_s: float = MAX_SESSION_S,
) -> None:
    roleplay_cls = load(dispatch.roleplay_id)
    if roleplay_cls is None:
        logger.error("[ROLEPLAY_LAB] unknown roleplay %r", dispatch.roleplay_id)
        ctx.shutdown("roleplay_lab_unknown")
        return
    roleplay = roleplay_cls()
    lab = LabSession(ctx, roleplay, dispatch)
    try:
        await ctx.connect()

        def _on_disconnected(*_: Any) -> None:
            lab.finish("roleplay_lab_room_disconnected")

        ctx.room.on("disconnected", _on_disconnected)

        try:
            await asyncio.wait_for(ctx.wait_for_participant(), learner_timeout_s)
        except asyncio.TimeoutError:
            logger.warning("[ROLEPLAY_LAB] nobody joined %s; leaving", lab.room_name)
            lab.finish("roleplay_lab_no_learner")
            await lab.save_run()
            ctx.shutdown("roleplay_lab_no_learner")
            return
        lab.log.hello(lab.manifest.model_dump(), lab.language)
        await roleplay.run(lab)
        logger.info(
            "[ROLEPLAY_LAB] %s@%s live in %s (language=%s)",
            lab.manifest.id,
            lab.manifest.version,
            lab.room_name,
            lab.language,
        )
    except Exception:
        # Raising alone leaves the job hanging un-joined (see app/worker.py).
        logger.exception("[ROLEPLAY_LAB] %s failed to start", dispatch.roleplay_id)
        lab.finish("roleplay_lab_failed")
        await lab.save_run()
        ctx.shutdown("roleplay_lab_failed")
        raise

    try:
        await asyncio.wait_for(lab.finished.wait(), max_session_s)
    except asyncio.TimeoutError:
        lab.finish("roleplay_lab_time_limit")
    logger.info(
        "[ROLEPLAY_LAB] %s ended (%s) after %d activity entries",
        lab.manifest.id,
        lab.finish_reason,
        len(lab.log.entries),
    )
    # After the player has gone, so it costs them nothing.
    await lab.save_run()
    ctx.shutdown(lab.finish_reason)
