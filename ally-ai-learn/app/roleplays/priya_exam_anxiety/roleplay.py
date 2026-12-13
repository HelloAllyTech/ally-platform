"""Priya, exam anxiety: the first Roleplay Lab roleplay.

Priya, 19, calls a student helpline from Kota the night before a NEET mock
test. Four agents, two lanes:

* **Actor** (hot): speaks as Priya; the only agent the learner waits on.
* **Mind** (warm): after each counselor turn, judges how it landed; code turns
  that into trust, anxiety and shame and unlocks her two secrets.
* **Skill observer** (warm): labels the counselor's skills, outside the story.
* **Report** (warm, code only): keeps the live skills report.

The warm lane starts the moment the counselor's turn is committed and runs
beside the reply, never in front of it.

Built from shared ingredients (``app/ingredients/``), pinned in the manifest:
the skills vocabulary, observer and report, the persona card, the inner-state
engine, the character actor, the speaking guardrails and the synthetic
learners her tests replay.
"""

from __future__ import annotations

import asyncio
from typing import Any, List, Optional, Tuple

from app.core.logger import get_logger
from app.core.roleplay_lab.contract import (
    Budgets,
    CastMember,
    Roleplay,
    RoleplayManifest,
)
from app.core.roleplay_lab.speech import VoiceSpec
from app.ingredients.observer import SkillObserver
from app.roleplays.priya_exam_anxiety.actor import PriyaActor
from app.roleplays.priya_exam_anxiety.mind import Mind
from app.roleplays.priya_exam_anxiety.observer import make_observer
from app.roleplays.priya_exam_anxiety.report import build_report

logger = get_logger(__name__)

OPENING_LINE = (
    "Hello? Um... is this the student helpline? Sorry, I don't even know why "
    "I'm calling this late."
)
VOICE = VoiceSpec(gender="female", google_speaker="Aoede")


class PriyaExamAnxiety(Roleplay):
    manifest = RoleplayManifest(
        id="priya-exam-anxiety",
        code="LAB-001",
        version="0.2.1",
        title="Priya, the night before a mock test",
        summary=(
            "Priya, 19, calls a student helpline from Kota late at night. Her NEET "
            "mock scores are falling and she can't sleep. She is guarded at first "
            "and has two things she is not ready to say; they come out only if she "
            "feels heard."
        ),
        trains=[
            "reflective_listening",
            "validation",
            "open_questions",
            "safety_check",
            "holding_back_advice",
        ],
        languages=["en"],
        cast=[
            CastMember(
                name="Actor",
                role=(
                    "Speaks as Priya. Sees only what the Mind has unlocked, so it "
                    "cannot let a secret slip early."
                ),
                lane="hot",
            ),
            CastMember(
                name="Mind",
                role=(
                    "Judges how each counselor turn landed. Code turns that into "
                    "trust, anxiety and shame, and unlocks secrets at set trust levels."
                ),
                lane="warm",
            ),
            CastMember(
                name="Skill observer",
                role=(
                    "Labels each counselor turn: open questions, reflections, "
                    "validation, safety checks, advice, judgment."
                ),
                lane="warm",
            ),
            CastMember(
                name="Report",
                role=(
                    "Plain code: turns the labels and Priya's progress into a "
                    "live report."
                ),
                lane="warm",
            ),
        ],
        budgets=Budgets(first_audio_p95_s=2.5, model_calls_per_learner_turn=3),
        ingredients=[
            "ING-001@1.0.0",  # skills vocabulary
            "ING-002@1.1.0",  # skill observer
            "ING-003@1.0.0",  # skills report
            "ING-004@1.0.0",  # persona card
            "ING-005@1.1.0",  # inner state and disclosure gates
            "ING-006@1.1.0",  # character actor
            "ING-009@1.0.0",  # speaking guardrails
            "ING-013@1.0.0",  # synthetic learners (her behaviour tests)
        ],
    )

    def __init__(self) -> None:
        self.lab: Any = None
        self.mind: Optional[Mind] = None
        self.observer: Optional[SkillObserver] = None
        self.transcript: List[Tuple[str, str]] = []
        self.learner_turns = 0

    async def run(self, lab: Any) -> None:
        self.lab = lab
        self.mind = Mind(lab.model("mind", temperature=0.0), lab.log)
        self.observer = make_observer(lab.model("observer", temperature=0.0), lab.log)
        actor = PriyaActor(
            state=self.mind.state,
            model=lab.model("actor", hot=True, temperature=0.8),
            log=lab.log,
        )
        session = await lab.start_voice(actor, VOICE)
        session.on("conversation_item_added", self.on_conversation_item)
        lab.log.emit(
            "mind",
            "state",
            "Priya starts guarded, anxious and ashamed; two secrets are locked.",
            self.mind.state.snapshot(),
        )
        self.publish_report()
        session.say(OPENING_LINE, add_to_chat_ctx=True)

    # -- conversation --------------------------------------------------------

    def on_conversation_item(self, event: Any) -> None:
        """LiveKit calls this for every committed message (synchronously)."""
        item = getattr(event, "item", None)
        text = (getattr(item, "text_content", None) or "").strip()
        if not text:
            return
        role = getattr(item, "role", None)
        if role == "assistant":
            self.transcript.append(("priya", text))
            return
        if role != "user":
            return
        previous_learner = next(
            (t for r, t in reversed(self.transcript) if r == "counselor"), ""
        )
        client_turn = next(
            (t for r, t in reversed(self.transcript) if r == "priya"), ""
        )
        self.transcript.append(("counselor", text))
        self.learner_turns += 1
        self.lab.spawn(
            self.after_learner_turn(
                text, previous_learner, client_turn, list(self.transcript)
            ),
            "priya-warm-lane",
        )

    async def after_learner_turn(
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
                    "[ROLEPLAY_LAB] Priya's warm lane failed: %r",
                    result,
                    exc_info=result,
                )
        self.publish_report()

    def publish_report(self) -> None:
        assert self.mind is not None and self.observer is not None
        self.lab.log.report(
            build_report(self.observer.tally, self.mind.state, self.learner_turns)
        )
