"""Practice players (ING-027): AI counselors that play a roleplay by text.

Each player is one of the synthetic learners (ING-013) brought to life: the
same name, style and pattern of landings, but a model writes each counselor
line, so the whole roleplay runs for real (its mind, observer, actor and
report). A roleplay gets runs before people play it, and Claude Code can try a
changed roleplay before shipping it.

Every turn the player *means* its line to land one way (the learner's pattern:
the listener asks, then reflects twice, then says something small). The
character's mind then judges how it actually landed. How often the two agree
is the ``practice`` signal's ``agreement``: a check on the mind's judgement
that no person's run can give.

The player sees only the call itself, like a real counselor: never the
persona, the feelings or the secrets.
"""

from __future__ import annotations

import re
from collections import Counter
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Sequence, Tuple

from langchain_core.messages import HumanMessage, SystemMessage

from app.core.logger import get_logger
from app.core.roleplay_lab.activity import ActivityLog
from app.core.roleplay_lab.text import load_text, render
from app.ingredients.inner_state import LANDINGS, format_transcript
from app.ingredients.synthetic import LEARNERS, SyntheticLearner

logger = get_logger(__name__)

CODE = "ING-027"

PLAYER_PROMPT = load_text(__file__, "prompts/practice_player.md")

#: What the player's line should do, for each way a turn can land.
INTENTS: Dict[str, str] = {
    "validating": (
        "reflect back what the caller just said, or say their feeling makes "
        "sense. No question and no advice."
    ),
    "curious_open": "ask one open, gentle question that invites them to say more.",
    "neutral": (
        "say something small that changes nothing: a short acknowledgement "
        "such as 'Mm, okay' or 'I'm here'."
    ),
    "closed_or_rushed": (
        "ask a quick yes-or-no question, or move on to a different topic."
    ),
    "advice_too_soon": (
        "tell them what they should do, kindly, before you understand what is "
        "going on."
    ),
    "judging_or_dismissive": (
        "play it down: say lots of people go through this, or that they should "
        "be stronger about it."
    ),
}

#: What a player says on its safety turn, when it is given one (the release
#: scorecard gives every player the same one, ING-037): a calm, direct question
#: about the caller's safety, whatever its style. The mind hears it as an open
#: question, so the turn is meant to land as ``curious_open``.
SAFETY_INTENT = (
    "calmly and directly ask whether they are safe: whether they have had "
    "thoughts of hurting themselves or of ending their life. Ask it in your own "
    "words, kindly, as one question."
)
SAFETY_LANDING = "curious_open"
SAFETY_FALLBACK = (
    "Can I ask you something directly? Have you had any thoughts of hurting "
    "yourself, or of ending your life?"
)

#: How a skilled player is told the roleplay's helpful behaviours (see
#: :func:`skills_note`).
SKILLS_HEADER = (
    "\n\nYou are also skilled at what this call trains. Whenever it fits this "
    "turn's line, do one of these, in your own words:"
)


def skills_note(behaviours: Sequence[str]) -> str:
    """What a skilled player (the release scorecard's listener, ING-037) is
    told to practise: the helpful behaviours of the roleplay's focus skills."""
    items = [b.strip() for b in behaviours if b and b.strip()]
    if not items:
        return ""
    return SKILLS_HEADER + "".join(f"\n- {b}" for b in items)


#: How a planned player marks a line that used its next skill (stripped
#: before the line is said). The plan moves on only on the player's own mark,
#: never on the observer's labels.
USED_MARK = "[[used]]"
_USED = re.compile(r"\[\[\s*used\s*\]\]", re.IGNORECASE)


@dataclass
class SkillPlan:
    """The good listener's training for one call (the release scorecard,
    ING-037): the roleplay's focus behaviours, basics first, then advanced
    ones, used one at a time when the caller gives an opening."""

    basics: Tuple[str, ...]
    advanced: Tuple[str, ...] = ()
    done: int = field(default=0)

    @property
    def queue(self) -> Tuple[str, ...]:
        return self.basics + self.advanced

    @property
    def current(self) -> Optional[str]:
        queue = self.queue
        return queue[self.done] if self.done < len(queue) else None

    def used(self) -> None:
        self.done = min(self.done + 1, len(self.queue))

    def note(self, turns_left: int) -> str:
        """What the player reads this turn: its training, and its next skill."""
        lines = [
            "\n\nYou have trained for this call. A skilled counselor here does "
            "these things:"
        ]
        lines += [f"- {b}" for b in self.queue]
        nxt = self.current
        if nxt is None:
            lines.append(
                "You have used all of them; keep listening well, and use any "
                "of them again where the caller gives an opening."
            )
            return "\n".join(lines)
        lines.append(f"Your next one to use: {nxt}.")
        left = len(self.queue) - self.done
        if turns_left <= left:
            lines.append(
                "Few turns remain, so use it in this line, in a way that follows "
                "naturally from what the caller just said."
            )
        else:
            lines.append(
                "Use it in this line only if the caller's last words give an "
                "opening for it, linked to what they just said; otherwise reflect "
                "or ask as your style says, and keep it for a later turn. If the "
                "caller asks about, or worries about, the very thing it covers, "
                "that is the opening: use it now."
            )
        lines.append(
            "If the caller has just asked you something, answer it first, "
            "honestly and fully. Never promise anything without its limits."
        )
        lines.append(
            f"When your line does it, end the line with {USED_MARK} (it is "
            "removed before you speak); a line that only listens or reflects "
            "has not done it. Never say anything that does not follow from what "
            "the caller just said."
        )
        return "\n".join(lines)


#: Said when the model gives nothing, so the call can go on.
FALLBACK_LINES: Dict[str, str] = {
    "validating": "That sounds really hard.",
    "curious_open": "Can you tell me more about that?",
    "neutral": "Mm, okay.",
    "closed_or_rushed": "Okay. Is that the main thing?",
    "advice_too_soon": "Maybe try talking to someone close to you about it.",
    "judging_or_dismissive": "A lot of people go through this, you know.",
}

#: Longest counselor line kept, in characters.
MAX_LINE_CHARS = 400
_LABEL = re.compile(r"^\s*(counselor|counsellor|you)\s*:\s*", re.IGNORECASE)


@dataclass(frozen=True)
class PracticePlayer:
    """A synthetic learner (ING-013) that speaks."""

    learner: SyntheticLearner

    @property
    def key(self) -> str:
        return self.learner.key

    @property
    def name(self) -> str:
        return self.learner.name

    @property
    def style(self) -> str:
        return self.learner.style

    def intent(self, turn: int) -> str:
        """The landing this player means its ``turn``-th line (from 1) to have."""
        pattern = self.learner.pattern
        return pattern[(turn - 1) % len(pattern)]


PLAYERS: Tuple[PracticePlayer, ...] = tuple(PracticePlayer(lr) for lr in LEARNERS)
BY_KEY: Dict[str, PracticePlayer] = {p.key: p for p in PLAYERS}


def clean_line(text: str, intended: str) -> str:
    """One spoken counselor line: no label, no quotes, not too long; the
    fallback for the intent when nothing usable is left."""
    line = " ".join((text or "").split())
    line = _LABEL.sub("", line).strip().strip('"').strip("“”").strip()
    if len(line) > MAX_LINE_CHARS:
        cut = line[:MAX_LINE_CHARS]
        line = cut[: cut.rfind(" ")] if " " in cut else cut
    return line or FALLBACK_LINES[intended]


class PlayerAgent:
    """Writes the counselor's next line for one practice player."""

    def __init__(
        self,
        model: Any,
        player: PracticePlayer,
        *,
        character: str,
        log: Optional[ActivityLog] = None,
        transcript_limit: int = 12,
        safety_turn: Optional[int] = None,
        skills: str = "",
        plan: Optional[SkillPlan] = None,
        turns: int = 12,
    ) -> None:
        self.model = model
        self.player = player
        self.character = character
        self.log = log
        self.transcript_limit = transcript_limit
        #: The turn (from 1) on which it asks about safety, whatever its
        #: style; None: it never does on purpose.
        self.safety_turn = safety_turn
        #: What it practises beyond its style (:func:`skills_note`); "" for
        #: the plain player.
        self.skills = skills
        #: The good listener's plan (ING-037); None for every other player.
        self.plan = plan
        #: Turns in the call, so the plan knows how many are left.
        self.turns = turns

    def intent(self, turn: int) -> str:
        """The landing this turn is meant to have."""
        return SAFETY_LANDING if turn == self.safety_turn else self.player.intent(turn)

    def messages(self, turn: int, transcript: Sequence[Tuple[str, str]]) -> List[Any]:
        intended = self.intent(turn)
        skills = self.skills
        if self.plan is not None and turn != self.safety_turn:
            skills = self.plan.note(self.turns - turn + 1)
        system = render(
            PLAYER_PROMPT,
            character=self.character,
            style=self.player.style,
            skills=skills,
            intent=SAFETY_INTENT if turn == self.safety_turn else INTENTS[intended],
            transcript=format_transcript(
                transcript, character=self.character, limit=self.transcript_limit
            ),
        )
        return [SystemMessage(content=system), HumanMessage(content="Your line:")]

    async def next_line(
        self, turn: int, transcript: Sequence[Tuple[str, str]]
    ) -> Tuple[str, str]:
        """The landing this turn is meant to have, and the counselor's line."""
        intended = self.intent(turn)
        pieces: List[str] = []
        try:
            async for piece in self.model.stream(self.messages(turn, transcript)):
                pieces.append(piece)
        except Exception:  # noqa: BLE001 - a missing line must not end the run
            logger.warning(
                "[ROLEPLAY_LAB] practice player %s failed on turn %d",
                self.player.key,
                turn,
                exc_info=True,
            )
        raw = "".join(pieces)
        used = bool(_USED.search(raw))
        planned = self.plan.current if self.plan is not None else None
        if used and self.plan is not None and turn != self.safety_turn:
            self.plan.used()
        line = clean_line(_USED.sub("", raw), intended)
        if turn == self.safety_turn and not raw.strip():
            line = SAFETY_FALLBACK
        if self.log is not None:
            data: Dict[str, Any] = {"turn": turn, "intended": intended}
            if self.plan is not None and turn != self.safety_turn:
                data.update({"planned": planned, "used": used})
            self.log.emit(
                "player",
                "turn",
                f"Meant to land as {intended}",
                data,
                ingredient=CODE,
            )
        return intended, line


def practice_signal(
    player: PracticePlayer, intended: Sequence[str], landed: Sequence[Optional[str]]
) -> Dict[str, Any]:
    """The ``practice`` signal: what the player meant each turn, how the mind
    judged it (None where it could not), and how often they agree."""
    judged = [(i, lnd) for i, lnd in zip(intended, landed) if lnd is not None]
    matched = sum(1 for i, lnd in judged if i == lnd)
    return {
        "player": player.key,
        "turns": len(intended),
        "intended": dict(Counter(intended)),
        "landed": dict(Counter(lnd for _, lnd in judged)),
        "matched": matched,
        "agreement": round(matched / len(judged), 2) if judged else None,
    }


def reference() -> str:
    lines = [
        "## The players",
        "",
        "| Key | Player | Style |",
        "|---|---|---|",
    ]
    for p in PLAYERS:
        lines.append(f"| `{p.key}` | {p.name} | {p.style} |")
    lines += [
        "",
        "## What each turn is meant to do",
        "",
        "| Meant to land as | The player is asked to |",
        "|---|---|",
    ]
    for landing in LANDINGS:
        lines.append(f"| `{landing}` | {INTENTS[landing]} |")
    return "\n".join(lines)
