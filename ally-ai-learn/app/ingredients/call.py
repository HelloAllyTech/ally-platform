"""ING-026 Call loop: the plumbing every one-character phone call shares.

Most Lab roleplays are one phone call with one character: an actor on the hot
lane (ING-006), a mind that judges each counselor turn (ING-005), a skill
observer (ING-002), a live report (ING-003) and a live coach (ING-029). They
all run the same loop: start the voice, say the opening line, and after every
counselor turn run the **warm lane** (the mind and the observer side by side,
never in front of the reply), then refresh the report and let the coach
decide whether the counselor needs a note. :class:`CallRoleplay` is that
loop. A roleplay
subclasses it and writes only what is its own: its mind and actor, and its
twist (:meth:`CallRoleplay.after_turn`, e.g. a curveball, ING-007). The
observer and the report come from its manifest's ``focus`` (the micro skills,
ING-001): it says who the character is (``ABOUT``) and, if it likes, a line in
the character's terms for a behaviour (``REPORT_NOTES``).

The loop also keeps two speaking guardrails (ING-009) for every character: it
counts the character's requests to say it again (:class:`RepeatAsks`) and
tells the actor to stop asking when there were too many; and it gives the
actor the lines to say when a reply runs late (``FALLBACK_LINES``). While the
call is paused (``lab.paused``) a counselor turn reaches no warm agent.

Three more things every call does the same way, checked for every roleplay
before it can reach counselors (the standard checks, ING-036):

* **Silence** (:mod:`app.ingredients.silence`): about 8 seconds of quiet and
  the character checks in, again about 20 seconds later, and after about a
  minute of quiet in all it says a short closing line and ends the call
  (``roleplay_lab_silence``); the run still gets its report.
* **Interruptions**: when the counselor talks over the character, LiveKit cuts
  the reply and keeps only what was said; the warm lane then takes the
  counselor's turns **one at a time, in order** (a lock), so a quick second
  turn never overtakes the first in the mind, and each turn reaches it once.
  The actor always answers from the call as it stands (ING-006), so a reply
  is never written for a line already talked over.
* **Language**: the actor is told whether the roleplay lists ``hi``, so it
  follows a counselor into Hinglish, or Hindi only when it does (ING-009).

:class:`PromptMind` and :class:`PromptActor` are the mind and actor most
characters need: one appraisal prompt and one actor prompt, kept as files in
the roleplay's package and filled with the standard values. A character with
more to tell its actor (how long to speak, who it is pretending to be) adds
values in :meth:`PromptActor.prompt_values`.

Taken from Priya (LAB-001) once nine more roleplays needed the same loop:
extracted, not invented.
"""

from __future__ import annotations

import asyncio
from typing import Any, ClassVar, Dict, List, Optional, Sequence, Tuple

from langchain_core.messages import HumanMessage, SystemMessage

from app.core.logger import get_logger
from app.core.roleplay_lab.activity import ActivityLog
from app.core.roleplay_lab.contract import Roleplay
from app.core.roleplay_lab.speech import VoiceSpec
from app.core.roleplay_lab.text import render
from app.ingredients import report as skills_report
from app.ingredients.actor import HISTORY_LIMIT, CharacterActor
from app.ingredients.coach import LiveCoach
from app.ingredients.guardrails import RepeatAsks
from app.ingredients.inner_state import InnerState, MindAgent, format_transcript
from app.ingredients.observer import SkillObserver
from app.ingredients.silence import (
    SILENCE_END_REASON,
    SilenceLines,
    SilenceTimes,
    SilenceWatch,
    say_and_wait,
)
from app.ingredients.skills import assessed, observed

logger = get_logger(__name__)

CODE = "ING-026"

#: What a character says when its reply has not started in time (ING-006's
#: REPLY_TIMEOUT_S), in turn, so never the same twice in a row. Gender-neutral
#: and in no one's voice in particular; a roleplay may give its own.
FALLBACK_LINES: Tuple[str, ...] = (
    "Sorry... give me a second.",
    "Hmm... sorry, I lost my thought.",
    "Sorry, one moment.",
)

#: The values every mind prompt takes.
MIND_VALUES = ("feelings", "transcript", "learner_turn")
#: The values every actor prompt takes; a character may add its own.
ACTOR_VALUES = (
    "persona",
    "feelings",
    "thought",
    "open_topics",
    "guarded_topics",
    "speaking_rules",
)


class PromptMind(MindAgent):
    """A mind whose appraisal prompt is one file with the standard values."""

    def __init__(
        self,
        model: Any,
        log: ActivityLog,
        state: InnerState,
        *,
        prompt: str,
        character: str,
        transcript_limit: int = 12,
    ) -> None:
        super().__init__(model, log, state)
        self.prompt = prompt
        self.character = character
        self.transcript_limit = transcript_limit

    def messages(
        self, learner_turn: str, transcript: Sequence[Tuple[str, str]]
    ) -> List[Any]:
        text = render(
            self.prompt,
            feelings=self.state.describe_feelings(),
            transcript=format_transcript(
                transcript, character=self.character, limit=self.transcript_limit
            ),
            learner_turn=learner_turn,
        )
        return [SystemMessage(content=text), HumanMessage(content=learner_turn)]


class PromptActor(CharacterActor):
    """An actor whose system prompt is one file with the standard values,
    read from the character's current inner state."""

    def __init__(
        self,
        *,
        state: InnerState,
        model: Any,
        name: str,
        fallback_line: str,
        persona: str,
        prompt: str,
        log: Optional[ActivityLog] = None,
        history_limit: int = HISTORY_LIMIT,
    ) -> None:
        super().__init__(
            model=model,
            name=name,
            fallback_line=fallback_line,
            history_limit=history_limit,
            log=log,
        )
        self.state = state
        self.persona = persona
        self.prompt = prompt

    def prompt_values(self) -> Dict[str, str]:
        """The values the actor prompt takes. Override to add a character's own
        (call ``super().prompt_values()`` and add to it)."""
        return {
            "persona": self.persona.strip(),
            "feelings": self.state.describe_feelings(),
            "thought": self.state.thought,
            "open_topics": self.state.open_topics(),
            "guarded_topics": self.state.guarded_topics(),
            "speaking_rules": self.speaking_rules(),
        }

    def system_prompt(self) -> str:
        return render(self.prompt, **self.prompt_values())


class CallRoleplay(Roleplay):
    """One phone call with one character. Subclass it, give the class values
    and write the four ``create_``/``build_`` methods; everything else is
    here."""

    #: What the character says when the learner arrives.
    OPENING_LINE: ClassVar[str] = ""
    VOICE: ClassVar[VoiceSpec]
    #: The character's first name, as the counselor uses it.
    CHARACTER: ClassVar[str] = ""
    #: The first activity entry: where the character starts.
    START_NOTE: ClassVar[str] = ""
    ACTOR_TEMPERATURE: ClassVar[float] = 0.8
    #: The model the mind and the skill observer use. They run beside the
    #: reply, never in front of it, so they can take a stronger model than
    #: the actor: test cases showed the actor's model misreading how turns
    #: landed and mislabelling behaviours.
    WARM_MODEL: ClassVar[str] = "gpt-5.4-mini"
    #: The skill observer's model. It labels every counselor turn for the
    #: report, the test cases and the release scorecard, off the reply path.
    #: On the mini model, no prompt both caught real harm and kept false
    #: unhelpful labels off good turns (ING-002-REV7).
    OBSERVER_MODEL: ClassVar[str] = "gpt-5.4"
    #: Who the character is, for the observer: "Vikram, a 45-year-old shop
    #: owner in Patna who called a helpline".
    ABOUT: ClassVar[str] = ""
    #: A line in the character's terms for a behaviour, shown in the report
    #: when it happens (``{name}`` is the character): ``{"MS-15.U1": "..."}``.
    REPORT_NOTES: ClassVar[Dict[str, str]] = {}
    #: Turns after which the report says nobody asked about safety.
    SAFETY_BY_TURN: ClassVar[int] = skills_report.SAFETY_BY_TURN
    #: Said when a reply runs late; see the module's FALLBACK_LINES.
    FALLBACK_LINES: ClassVar[Tuple[str, ...]] = FALLBACK_LINES
    #: What the character says into a quiet line (see app/ingredients/silence.py).
    SILENCE_LINES: ClassVar[SilenceLines] = SilenceLines()
    SILENCE_TIMES: ClassVar[SilenceTimes] = SilenceTimes()

    def __init__(self) -> None:
        self.lab: Any = None
        self.mind: Optional[MindAgent] = None
        self.observer: Optional[SkillObserver] = None
        self.actor: Optional[CharacterActor] = None
        self.coach: Optional[LiveCoach] = None
        self.repeats = RepeatAsks()
        self.transcript: List[Tuple[str, str]] = []
        self.learner_turns = 0
        self.silence: Optional[SilenceWatch] = None
        #: The warm lane takes one counselor turn at a time, in order.
        self._warm_lock = asyncio.Lock()

    # -- what each roleplay writes -------------------------------------------

    def create_mind(self, model: Any, log: ActivityLog) -> MindAgent:
        raise NotImplementedError

    def create_observer(self, model: Any, log: ActivityLog) -> SkillObserver:
        """Watches for the behaviours of the manifest's focus skills."""
        return SkillObserver(
            model,
            log,
            character=self.CHARACTER,
            about=self.ABOUT,
            behaviours=observed(self.manifest),
        )

    def create_actor(self, model: Any, log: ActivityLog) -> CharacterActor:
        """Called after :meth:`create_mind`, so ``self.mind`` is there."""
        raise NotImplementedError

    def create_coach(self, model: Any, log: ActivityLog) -> LiveCoach:
        """Notes for the counselor on the manifest's focus skills; it reads
        the brief, never the persona or the secrets."""
        return LiveCoach(
            model,
            log,
            character=self.CHARACTER,
            brief=self.manifest.brief,
            focus=assessed(self.manifest),
            active=self.coach_wanted,
        )

    def build_report(self) -> Dict[str, Any]:
        """The focus skills' levels, and what the character reached."""
        assert self.observer is not None and self.mind is not None
        return skills_report.build_report(
            self.observer.tally,
            self.learner_turns,
            character=self.CHARACTER,
            focus=assessed(self.manifest),
            evidence=self.observer.evidence,
            notes=self.REPORT_NOTES,
            progress=self.mind.state.progress(),
            safety_by_turn=self.SAFETY_BY_TURN,
        )

    async def after_turn(self) -> None:
        """Runs after each turn's warm lane, before the report: the place for a
        roleplay's twist. Nothing by default."""

    # -- the loop ------------------------------------------------------------

    @property
    def speaker(self) -> str:
        """How the transcript names the character's lines."""
        return self.CHARACTER.lower()

    @property
    def lane(self) -> str:
        return f"{self.speaker}-warm-lane"

    @property
    def paused(self) -> bool:
        return bool(getattr(self.lab, "paused", False))

    def coach_wanted(self) -> bool:
        """Whether the coach may speak: shown in the call, and not paused."""
        return bool(getattr(self.lab, "coach_enabled", True)) and not self.paused

    async def run(self, lab: Any) -> None:
        self.lab = lab
        self.mind = self.create_mind(
            lab.model("mind", temperature=0.0, model=self.WARM_MODEL), lab.log
        )
        self.observer = self.create_observer(
            lab.model("observer", temperature=0.0, model=self.OBSERVER_MODEL), lab.log
        )
        self.actor = self.create_actor(
            lab.model("actor", hot=True, temperature=self.ACTOR_TEMPERATURE), lab.log
        )
        self.actor.slow_lines = tuple(self.FALLBACK_LINES)
        self.actor.speaks_hindi = "hi" in self.manifest.languages
        self.repeats.log = lab.log
        self.actor.repeats = self.repeats
        self.coach = self.create_coach(
            lab.model("coach", temperature=0.2, model=self.WARM_MODEL), lab.log
        )
        session = await lab.start_voice(self.actor, self.VOICE)
        session.on("conversation_item_added", self.on_conversation_item)
        self.watch_silence(session)
        lab.log.emit("mind", "state", self.START_NOTE, self.mind.state.snapshot())
        self.publish_report()
        session.say(self.OPENING_LINE, add_to_chat_ctx=True)

    def watch_silence(self, session: Any) -> None:
        """Start the silence watch on a voice session (a text call never
        reports speaking states, so there it never fires)."""
        lab = self.lab
        self.silence = SilenceWatch(
            say=say_and_wait(session),
            finish=lambda: lab.finish(SILENCE_END_REASON),
            spawn=lab.spawn,
            paused=lambda: self.paused,
            log=lab.log,
            lines=self.SILENCE_LINES,
            times=self.SILENCE_TIMES,
        )
        session.on("user_state_changed", self.silence.on_user_state)
        session.on("agent_state_changed", self.silence.on_agent_state)
        listeners = getattr(lab, "pause_listeners", None)
        if isinstance(listeners, list):
            listeners.append(self._on_pause_change)

    def _on_pause_change(self, paused: bool) -> None:
        if self.silence is None:
            return
        if paused:
            self.silence.pause()
        else:
            self.silence.resume()

    def on_conversation_item(self, event: Any) -> None:
        """LiveKit calls this for every committed message (synchronously)."""
        item = getattr(event, "item", None)
        text = (getattr(item, "text_content", None) or "").strip()
        if not text:
            return
        role = getattr(item, "role", None)
        if role == "assistant":
            self.transcript.append((self.speaker, text))
            self.repeats.heard(text)
            return
        if role != "user":
            return
        previous_learner = next(
            (t for r, t in reversed(self.transcript) if r == "counselor"), ""
        )
        client_turn = next(
            (t for r, t in reversed(self.transcript) if r == self.speaker), ""
        )
        self.transcript.append(("counselor", text))
        self.learner_turns += 1
        if self.paused:
            return  # said as the call was paused: nothing reaches the warm lane
        self.lab.spawn(
            self.after_learner_turn(
                text, previous_learner, client_turn, list(self.transcript)
            ),
            self.lane,
        )

    async def after_learner_turn(
        self,
        text: str,
        previous_learner: str,
        client_turn: str,
        transcript: List[Tuple[str, str]],
    ) -> None:
        async with self._warm_lock:
            await self._warm_lane(text, previous_learner, client_turn, transcript)

    async def _warm_lane(
        self,
        text: str,
        previous_learner: str,
        client_turn: str,
        transcript: List[Tuple[str, str]],
    ) -> None:
        assert self.mind is not None and self.observer is not None
        results = await asyncio.gather(
            self.mind.on_learner_turn(text, transcript[:-1]),
            self.observer.on_learner_turn(text, previous_learner, client_turn),
            return_exceptions=True,
        )
        for result in results:
            if isinstance(result, BaseException):
                logger.error(
                    "[ROLEPLAY_LAB] %s's warm lane failed: %r",
                    self.CHARACTER,
                    result,
                    exc_info=result,
                )
        try:
            await self.after_turn()
        except Exception:  # noqa: BLE001 - a twist failing must not stop the report
            logger.exception("[ROLEPLAY_LAB] %s's twist failed", self.CHARACTER)
        self.publish_report()
        labels = results[1] if isinstance(results[1], list) else []
        await self.coach_turn(labels, transcript)

    async def coach_turn(
        self, labels: List[str], transcript: List[Tuple[str, str]]
    ) -> None:
        """The coach's look at the turn, last in the warm lane: it reads what
        the observer labelled, and nothing waits for it."""
        if self.coach is None or self.observer is None:
            return
        turn = sum(1 for role, _ in transcript if role == "counselor")
        try:
            await self.coach.on_learner_turn(
                turn=turn,
                labels=labels,
                tally=self.observer.tally,
                transcript=transcript,
            )
        except Exception:  # noqa: BLE001 - a lost note is never fatal
            logger.exception("[ROLEPLAY_LAB] %s's coach failed", self.CHARACTER)

    def publish_report(self) -> None:
        report = self.build_report()
        self.lab.log.report(report)
        self.lab.log.signal("focus", skills_report.levels(report))
