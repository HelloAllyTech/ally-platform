"""The Roleplay Lab runtime: one Lab session, from dispatch to the learner leaving.

The roleplay worker routes a job here when ally-be dispatched it into a ``lab-``
room with ``kind: roleplay_lab`` (``app/worker.py`` ``dispatch_entrypoint``).
This module:

1. loads the roleplay named in the dispatch (``registry.py``);
2. connects, waits for the person playing it, and sends the ``hello`` line of
   the activity log (the roleplay, its ``brief``, the ``voice`` it speaks in
   and the ``coach``'s limits);
3. hands a :class:`LabSession` to ``roleplay.run`` — from there the roleplay's
   own code decides everything;
4. keeps the job alive until the learner leaves, the room closes, the
   roleplay calls ``lab.finish``, or ``MAX_SESSION_S`` (30 minutes) of call
   time passes; while it runs, listens for the Lab tab's ``control`` packets:
   pause and resume the call, hide and show the coach;
5. sends the run's log to ally-be, when ally-be recorded a run for it
   (``runlog.py``): the conversation as text, the activity log, the report and
   the run's signals.

No scenario, graph, events, scoring or SQS transcript is involved: the Lab is
a sandbox for code-authored roleplays, played from the admin Roleplay Lab tab.
"""

from __future__ import annotations

import asyncio
import json
from datetime import datetime, timezone
from typing import Any, Awaitable, Callable, Dict, List, Optional, Set, Type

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
from app.core.roleplay_lab.audio_tags import (
    audio_tag_cap,
    audio_tag_guidance,
    enable_audio_tags,
)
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
    describe_voice,
    resolve_turn_detection,
    resolve_voice,
    with_voice,
)
from app.core.roleplay_lab.stage_directions import guard_speech
from app.core.roleplay_lab.usage import LabVoiceMetrics
from app.core.tasks import spawn_background_task
from app.ingredients.coach import MAX_NOTES as COACH_MAX_NOTES

logger = get_logger(__name__)

#: How long the worker waits for the person playing the roleplay to join.
LEARNER_JOIN_TIMEOUT_S = 60.0
#: The longest a Lab session runs: a forgotten tab must not run up a bill.
#: Time spent paused does not count.
MAX_SESSION_S = 30 * 60.0
#: A control packet is a few dozen bytes; anything bigger is not one.
MAX_CONTROL_BYTES = 1_000


def _quietly(future: Any) -> None:
    """Let ``future`` fail without an "exception never retrieved" warning."""
    if isinstance(future, asyncio.Future):
        future.add_done_callback(lambda f: f.cancelled() or f.exception())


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
        #: The voice staff chose for this roleplay; None: its own default.
        self.voice_choice = dispatch.voice
        #: Whose voice the character speaks in: "override" or "default".
        self.voice_source = "override" if dispatch.voice else "default"
        #: Paused from the Lab tab: no input, no warm lane, the clock stopped.
        self.paused = False
        #: The coach's notes are shown in the call; hidden, it makes none.
        self.coach_enabled = True
        #: Set whenever the call's clock must look again (paused, resumed,
        #: finished).
        self._clock_changed = asyncio.Event()
        #: Called with True on pause and False on resume (the call loop's
        #: silence watch stops counting while paused).
        self.pause_listeners: List[Callable[[bool], None]] = []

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

    def voice_for(self, voice: VoiceSpec) -> VoiceSpec:
        """The roleplay's voice, or the one staff chose for it in the Lab."""
        choice = self.voice_choice
        if choice is None:
            return voice
        return with_voice(voice, choice.provider, choice.config)

    def describe_voice(self, voice: Optional[VoiceSpec]) -> Optional[Dict[str, str]]:
        """``{"name", "provider", "source"}`` of the voice this session speaks
        in, for the hello; None when the roleplay names no voice."""
        choice = self.voice_choice
        if choice is not None:
            named = choice.name or choice.config.get("voice_name") or choice.provider
            return {
                "name": str(named),
                "provider": choice.provider.lower(),
                "source": "override",
            }
        if voice is None:
            return None
        return {**describe_voice(voice, self.language), "source": "default"}

    def _tts_client(self, voice: VoiceSpec, lab_voice: Any) -> Any:
        """The TTS client; the roleplay's own voice if the chosen one fails."""
        try:
            return build_tts_client(lab_voice)
        except Exception:  # noqa: BLE001 - a bad choice must not stop the call
            if self.voice_choice is None:
                raise
            logger.exception(
                "[ROLEPLAY_LAB] the chosen voice failed; using the default"
            )
            self.voice_source = "default"
            self.log.emit(
                "session",
                "voice",
                "The voice chosen for this roleplay did not start; the default "
                "voice is speaking.",
                {
                    "name": self.voice_choice.name,
                    "provider": self.voice_choice.provider,
                },
            )
            return build_tts_client(resolve_voice(voice, self.language))

    async def start_voice(self, agent: Any, voice: VoiceSpec) -> AgentSession:
        """Start a LiveKit voice session for ``agent`` (whose ``llm_node``
        writes the replies) with the given voice, or the one staff chose for
        the roleplay, in this room."""
        lab_voice = resolve_voice(self.voice_for(voice), self.language)
        stt_client = build_stt_client(lab_voice)
        tts_client = self._tts_client(voice, lab_voice)
        turn_detection, endpointing = resolve_turn_detection(self.language, self.vad)
        # A one-word "okay" said while the character speaks neither cuts the
        # reply nor becomes a turn of its own (the same setting and reason as
        # app/worker.py's sessions).
        min_interruption_words = max(0, int(settings.AGENT_MIN_INTERRUPTION_WORDS))
        session = AgentSession(
            stt=stt_client.stt_instance,
            tts=tts_client.tts_instance,
            vad=self.vad,
            llm=CodeOwnedLLM(),
            turn_detection=turn_detection,
            min_interruption_words=min_interruption_words,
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

        # Never speak a stage direction ("*sighs*", "[pause]"): TTS reads it
        # aloud. Plain regex on the stream, no model call.
        # A voice that reads ElevenLabs audio tags ([sighs], [whispers]) keeps
        # them, a few a reply, and the character is told how to use them.
        tag_cap = audio_tag_cap(tts_client)
        if tag_cap is not None and not enable_audio_tags(agent, audio_tag_guidance()):
            tag_cap = None
        guard_speech(agent, self.log, tag_cap)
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
            self._clock_changed.set()

    # -- the Lab tab's controls --------------------------------------------------

    def hello_fields(self, roleplay: Roleplay) -> Dict[str, Any]:
        """What the hello says beside the manifest: the brief, the voice and
        the coach's limits."""
        return {
            "brief": self.manifest.brief,
            "voice": self.describe_voice(getattr(roleplay, "VOICE", None)),
            "coach": {"enabled": self.coach_enabled, "maxNotes": COACH_MAX_NOTES},
        }

    def on_data_received(self, packet: Any) -> None:
        """A LiveKit room handler: a ``control`` packet from the Lab tab on the
        ``roleplay-lab`` topic. Anything else is ignored; it never raises."""
        try:
            if getattr(packet, "topic", None) != ACTIVITY_TOPIC:
                return
            data = bytes(getattr(packet, "data", b"") or b"")
            if len(data) > MAX_CONTROL_BYTES:
                return
            message = json.loads(data.decode("utf-8"))
            if not isinstance(message, dict) or message.get("type") != "control":
                return
            action = message.get("action")
            if action == "pause":
                self.pause()
            elif action == "resume":
                self.resume()
            elif action == "coach" and isinstance(message.get("enabled"), bool):
                self.coach_enabled = message["enabled"]
        except Exception:  # noqa: BLE001 - a bad packet is not the call's problem
            logger.debug("[ROLEPLAY_LAB] control packet ignored", exc_info=True)

    def pause(self) -> None:
        """Freeze the call: the character stops mid-sentence, no input is
        taken, nothing reaches the warm lane and the clock stops."""
        if self.paused or self.finished.is_set():
            return
        self.paused = True
        session = self.session
        if session is not None:
            for step in (
                lambda: _quietly(session.interrupt(force=True)),
                lambda: session.input.set_audio_enabled(False),
                session.clear_user_turn,
            ):
                try:
                    step()
                except Exception:  # noqa: BLE001 - pause as much as we can
                    logger.debug("[ROLEPLAY_LAB] pause step failed", exc_info=True)
        self._clock_changed.set()
        self._tell_pause_listeners(True)
        self.log.emit(
            "session", "paused", "The call was paused.", {"t": self.log.elapsed()}
        )

    def resume(self) -> None:
        """Carry on from a pause: input back on, the clock running again."""
        if not self.paused:
            return
        self.paused = False
        session = self.session
        if session is not None:
            try:
                session.input.set_audio_enabled(True)
            except Exception:  # noqa: BLE001
                logger.debug("[ROLEPLAY_LAB] resume failed", exc_info=True)
        self._clock_changed.set()
        self._tell_pause_listeners(False)
        self.log.emit(
            "session", "resumed", "The call was resumed.", {"t": self.log.elapsed()}
        )

    def _tell_pause_listeners(self, paused: bool) -> None:
        for listener in list(self.pause_listeners):
            try:
                listener(paused)
            except Exception:  # noqa: BLE001 - a listener never breaks the call
                logger.debug("[ROLEPLAY_LAB] pause listener failed", exc_info=True)

    async def run_clock(self, limit_s: float) -> None:
        """Wait until the session finishes, and finish it once ``limit_s``
        seconds of call time have passed. Time spent paused does not count."""
        loop = asyncio.get_running_loop()
        left = limit_s
        while not self.finished.is_set():
            self._clock_changed.clear()
            if self.paused:
                await self._clock_changed.wait()
                continue
            started = loop.time()
            try:
                await asyncio.wait_for(self._clock_changed.wait(), max(0.0, left))
            except asyncio.TimeoutError:
                self.finish("roleplay_lab_time_limit")
                return
            left -= loop.time() - started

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
        ctx.room.on("data_received", lab.on_data_received)

        try:
            await asyncio.wait_for(ctx.wait_for_participant(), learner_timeout_s)
        except asyncio.TimeoutError:
            logger.warning("[ROLEPLAY_LAB] nobody joined %s; leaving", lab.room_name)
            lab.finish("roleplay_lab_no_learner")
            await lab.save_run()
            ctx.shutdown("roleplay_lab_no_learner")
            return
        lab.log.hello(
            lab.manifest.model_dump(), lab.language, **lab.hello_fields(roleplay)
        )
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

    await lab.run_clock(max_session_s)
    logger.info(
        "[ROLEPLAY_LAB] %s ended (%s) after %d activity entries",
        lab.manifest.id,
        lab.finish_reason,
        len(lab.log.entries),
    )
    # After the player has gone, so it costs them nothing.
    await lab.save_run()
    ctx.shutdown(lab.finish_reason)
