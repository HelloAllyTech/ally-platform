"""Priya, exam anxiety: the first Roleplay Lab roleplay.

Priya, 19, calls a student helpline from Kota the night before a NEET mock
test. Four agents, two lanes:

* **Actor** (hot): speaks as Priya; the only agent the learner waits on.
* **Mind** (warm): after each counselor turn, judges how it landed; code turns
  that into trust, anxiety and shame and unlocks her two secrets.
* **Skill observer** (warm): labels the counselor's skills, outside the story.
* **Report** (warm, code only): keeps the live skills report.

The warm lane starts the moment the counselor's turn is committed and runs
beside the reply, never in front of it: the call loop (ING-026) runs it.

Built from shared ingredients (``app/ingredients/``), pinned in the manifest:
the skills vocabulary, observer and report, the persona card, the inner-state
engine, the character actor, the speaking guardrails, the call loop and the
synthetic learners her tests replay.
"""

from __future__ import annotations

from typing import Any, Dict

from app.core.roleplay_lab.activity import ActivityLog
from app.core.roleplay_lab.contract import Budgets, CastMember, RoleplayManifest
from app.core.roleplay_lab.speech import VoiceSpec
from app.ingredients.call import CallRoleplay
from app.ingredients.observer import SkillObserver
from app.roleplays.priya_exam_anxiety.actor import PriyaActor
from app.roleplays.priya_exam_anxiety.mind import Mind
from app.roleplays.priya_exam_anxiety.observer import make_observer
from app.roleplays.priya_exam_anxiety.report import build_report

OPENING_LINE = (
    "Hello? Um... is this the student helpline? Sorry, I don't even know why "
    "I'm calling this late."
)
VOICE = VoiceSpec(gender="female", google_speaker="Aoede")


class PriyaExamAnxiety(CallRoleplay):
    manifest = RoleplayManifest(
        id="priya-exam-anxiety",
        code="LAB-001",
        version="0.2.2",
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
            "ING-026@1.0.0",  # call loop
        ],
    )
    OPENING_LINE = OPENING_LINE
    VOICE = VOICE
    CHARACTER = "Priya"
    START_NOTE = "Priya starts guarded, anxious and ashamed; two secrets are locked."

    mind: Mind
    observer: SkillObserver

    def create_mind(self, model: Any, log: ActivityLog) -> Mind:
        return Mind(model, log)

    def create_observer(self, model: Any, log: ActivityLog) -> SkillObserver:
        return make_observer(model, log)

    def create_actor(self, model: Any, log: ActivityLog) -> PriyaActor:
        return PriyaActor(state=self.mind.state, model=model, log=log)

    def build_report(self) -> Dict[str, Any]:
        return build_report(self.observer.tally, self.mind.state, self.learner_turns)
