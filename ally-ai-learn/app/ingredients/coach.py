"""ING-029 Live coach: now and then, one short note to the counselor.

A warm-lane agent on the call loop (ING-026). After the skill observer (ING-002)
has labelled a counselor turn, the coach may give the counselor one short,
concrete, kind suggestion about the roleplay's focus skills (ING-001), shown
in the call's Coach panel. It never runs in front of the reply.

What it reads is only what the counselor could know: the roleplay's brief
(what anyone picking up the call is told), the focus skills with their
helpful behaviours, what the observer labelled in this turn and so far, and
the last few lines of the call. It never sees the persona, the secrets, the
disclosure gates or the mind's state, so it cannot give them away.

The limits are in code, not left to the prompt (an LLM asked whether to speak
tends to speak), and come from the old engine's live supervisor notes
(``app/core/supervisor/service.py``): at most one note per counselor turn, at
least :data:`MIN_TURN_GAP` turns apart, at most :data:`MAX_NOTES` in a call,
at most :data:`MAX_NOTE_CHARS` characters (cut at a word), one call at a time,
and none while the coach is hidden or the call is paused (``active``). Turns
it does not look at cost no model call.

Each note is an activity entry (agent ``coach``, kind ``note``, ``data.turn``:
after the counselor's n-th turn), so the run keeps it where it was given. The
``coach`` signal counts notes given and turns skipped, kept quiet or missed.
"""

from __future__ import annotations

from typing import Any, Callable, Dict, List, Mapping, Optional, Sequence, Tuple

from langchain_core.messages import HumanMessage, SystemMessage
from pydantic import BaseModel, Field

from app.core.roleplay_lab.activity import ActivityLog
from app.core.roleplay_lab.text import load_text, render
from app.ingredients.inner_state import format_transcript
from app.ingredients.skills import BEHAVIOUR_BY_ID, SKILL_BY_CODE, SkillBehaviour

CODE = "ING-029"
COACH_PROMPT = load_text(__file__, "prompts/coach.md")

#: Notes in one call, at most: past about ten, the panel stops helping and
#: starts competing with the call for the counselor's attention.
MAX_NOTES = 10
#: Counselor turns between two notes, at least.
MIN_TURN_GAP = 2
#: A note is read mid-call, at a glance.
MAX_NOTE_CHARS = 240
#: Lines of the call the coach reads: enough to see where it is going.
TRANSCRIPT_LINES = 6


class CoachNote(BaseModel):
    """The coach's answer: a note, or None to stay quiet."""

    note: Optional[str] = Field(default=None)


def trim_note(text: Optional[str]) -> str:
    """A note on one line, cut at a word to :data:`MAX_NOTE_CHARS`; "" when
    there is nothing to say."""
    note = " ".join(str(text or "").split()).strip('"“” ')
    if len(note) <= MAX_NOTE_CHARS:
        return note
    cut = note[: MAX_NOTE_CHARS - 1]
    if " " in cut:
        cut = cut.rsplit(" ", 1)[0]
    return cut.rstrip(" ,;:-") + "…"


class LiveCoach:
    agent = "coach"

    def __init__(
        self,
        model: Any,
        log: ActivityLog,
        *,
        character: str,
        brief: str,
        focus: Mapping[str, Sequence[SkillBehaviour]],
        active: Callable[[], bool] = lambda: True,
    ) -> None:
        """``focus`` is what the roleplay assesses, per skill
        (:func:`app.ingredients.skills.assessed`); ``active`` says whether the
        coach may speak now (shown, and the call not paused)."""
        self.model = model
        self.log = log
        self.character = character
        self.brief = brief.strip()
        self.focus = {skill: tuple(behaviours) for skill, behaviours in focus.items()}
        self.active = active
        self.by_id: Dict[str, SkillBehaviour] = {
            b.id: b for behaviours in self.focus.values() for b in behaviours
        }
        #: The notes given, in order.
        self.notes: List[str] = []
        self.last_note_turn: Optional[int] = None
        self.skipped = 0
        self.silent = 0
        self.missed = 0
        self._in_flight = False
        self.report_signal()

    # -- limits ----------------------------------------------------------------

    def _is_active(self) -> bool:
        try:
            return bool(self.active())
        except Exception:  # noqa: BLE001 - unsure means quiet
            return False

    def may_look(self, turn: int) -> bool:
        """Whether turn ``turn`` may have a note, before any model call."""
        if self._in_flight or not self._is_active():
            return False
        if len(self.notes) >= MAX_NOTES:
            return False
        last = self.last_note_turn
        return last is None or turn - last >= MIN_TURN_GAP

    def report_signal(self) -> None:
        self.log.signal(
            "coach",
            {
                "notes": len(self.notes),
                "skipped": self.skipped,
                "silent": self.silent,
                "missed": self.missed,
            },
        )

    # -- the prompt ------------------------------------------------------------

    def _describe(self, behaviour_id: str) -> Optional[Tuple[str, str]]:
        behaviour = self.by_id.get(behaviour_id) or BEHAVIOUR_BY_ID.get(behaviour_id)
        if behaviour is None:
            return None
        helpful = "unhelpful" if behaviour.kind == "unhelpful" else "helpful"
        return helpful, behaviour.text

    def skills_text(self) -> str:
        blocks = []
        for code, behaviours in self.focus.items():
            skill = SKILL_BY_CODE.get(code)
            name = skill.name if skill else code
            helpful = [b.text for b in behaviours if b.kind != "unhelpful"]
            lines = [f"{name}. Helpful behaviours to aim for:"]
            lines += [f"- {text}" for text in helpful]
            blocks.append("\n".join(lines))
        return "\n\n".join(blocks)

    def labels_text(self, labels: Sequence[str]) -> str:
        lines = []
        for behaviour_id in labels:
            described = self._describe(behaviour_id)
            if described:
                lines.append(f"- {described[1]} ({described[0]})")
        return "\n".join(lines) or "Nothing to note in this turn."

    def tally_text(self, tally: Mapping[str, int]) -> str:
        shown = []
        for behaviour_id, count in tally.items():
            described = self._describe(behaviour_id)
            if described and count:
                times = "once" if count == 1 else f"{count} times"
                shown.append(f"- {described[1]} ({described[0]}, {times})")
        not_yet = [
            f"- {b.text}"
            for b in self.by_id.values()
            if b.kind != "unhelpful" and not b.omission_of and not tally.get(b.id)
        ]
        parts = ["Seen so far:", *(shown or ["- nothing yet"])]
        if not_yet:
            parts += ["Helpful behaviours not seen yet:", *not_yet]
        return "\n".join(parts)

    def messages(
        self,
        *,
        turn: int,
        labels: Sequence[str],
        tally: Mapping[str, int],
        transcript: Sequence[Tuple[str, str]],
    ) -> List[Any]:
        prompt = render(
            COACH_PROMPT,
            brief=self.brief,
            character=self.character,
            skills=self.skills_text(),
            labels=self.labels_text(labels),
            tally=self.tally_text(tally),
            transcript=format_transcript(
                transcript, character=self.character, limit=TRANSCRIPT_LINES
            ),
            given="\n".join(f"- {note}" for note in self.notes) or "None yet.",
        )
        ask = (
            f"The counselor has just finished turn {turn}. Does a note help them "
            "now? Answer in JSON."
        )
        return [SystemMessage(content=prompt), HumanMessage(content=ask)]

    # -- one turn --------------------------------------------------------------

    async def on_learner_turn(
        self,
        *,
        turn: int,
        labels: Sequence[str],
        tally: Mapping[str, int],
        transcript: Sequence[Tuple[str, str]],
    ) -> Optional[str]:
        """After counselor turn ``turn`` (counted from 1) has been labelled:
        the note given, or None."""
        if not self.may_look(turn):
            self.skipped += 1
            self.report_signal()
            return None
        self._in_flight = True
        try:
            answer = await self.model.structured(
                CoachNote,
                self.messages(
                    turn=turn, labels=labels, tally=tally, transcript=transcript
                ),
            )
        finally:
            self._in_flight = False
        if answer is None:
            self.missed += 1
            self.report_signal()
            return None
        note = trim_note(answer.note)
        if not note or note.lower() in ("null", "none"):
            self.silent += 1
            self.report_signal()
            return None
        # Asked again after the call: the counselor may have hidden the coach
        # or paused while the model was thinking.
        if not self._is_active() or len(self.notes) >= MAX_NOTES:
            self.skipped += 1
            self.report_signal()
            return None
        self.notes.append(note)
        self.last_note_turn = turn
        self.log.emit(self.agent, "note", note, {"turn": turn}, ingredient=CODE)
        self.report_signal()
        return note
