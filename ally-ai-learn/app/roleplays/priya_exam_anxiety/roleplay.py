"""Priya, exam anxiety: the first Roleplay Lab roleplay.

Priya, 19, calls a student helpline from Kota the night before a NEET mock
test. Four agents, two lanes, on the call loop (ING-026):

* **Actor** (hot): speaks as Priya; the only agent the learner waits on.
* **Mind** (warm): after each counselor turn, judges how it landed; code turns
  that into trust, anxiety and shame and unlocks her two secrets.
* **Skill observer** (warm): labels the counselor's behaviours in her focus
  skills, exploring and normalising feelings (MS-05) and empathy, warmth and
  genuineness (MS-06).
* **Report** (warm, code only): the live report, the counselor's level in
  MS-05 and MS-06.

The warm lane starts the moment the counselor's turn is committed and runs
beside the reply, never in front of it. Her mind and actor are her own classes
(``mind.py``, ``actor.py``); the observer and the report are the call loop's,
built from her manifest's focus.

Her test cases are in ``cases.py`` (ING-028).
"""

from __future__ import annotations

from typing import Any

from app.core.roleplay_lab.activity import ActivityLog
from app.core.roleplay_lab.contract import (
    Budgets,
    CastMember,
    FocusSkill,
    RoleplayManifest,
)
from app.core.roleplay_lab.speech import VoiceSpec
from app.ingredients.call import CallRoleplay
from app.roleplays.priya_exam_anxiety.actor import PriyaActor
from app.roleplays.priya_exam_anxiety.mind import Mind

OPENING_LINE = (
    "Hello? Um... is this the student helpline? Sorry, I don't even know why "
    "I'm calling this late."
)
VOICE = VoiceSpec(gender="female", google_speaker="Leda")


class PriyaExamAnxiety(CallRoleplay):
    manifest = RoleplayManifest(
        id="priya-exam-anxiety",
        code="LAB-001",
        version="0.3.4",
        title="Priya, the night before a mock test",
        summary=(
            "Priya, 19, calls a student helpline from Kota late at night. Her NEET "
            "mock scores are falling and she can't sleep. She is guarded at first "
            "and has two things she is not ready to say; they come out only if she "
            "feels heard."
        ),
        brief=(
            "A 19-year-old student is calling a student helpline from Kota late at "
            "night. She can't sleep before a mock test tomorrow morning, and isn't "
            "sure she should be calling."
        ),
        focus=[FocusSkill(skill="MS-05"), FocusSkill(skill="MS-06")],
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
                    "Labels each counselor turn with the helpful and unhelpful "
                    "behaviours of exploring feelings (MS-05) and empathy (MS-06), "
                    "and the safety question."
                ),
                lane="warm",
            ),
            CastMember(
                name="Report",
                role=(
                    "Plain code: the counselor's level in MS-05 and MS-06, and how "
                    "far Priya got, as a live report."
                ),
                lane="warm",
            ),
            CastMember(
                name="Coach",
                role=(
                    "Now and then gives the counselor one short note on the focus "
                    "skills. Reads only the brief and the call, never Priya's "
                    "persona or secrets."
                ),
                lane="warm",
            ),
        ],
        budgets=Budgets(
            first_audio_p95_s=2.5,
            model_calls_per_learner_turn=4,
            cost_per_minute_usd=0.055,
        ),
        ingredients=[
            "ING-001@2.3.0",  # micro skills
            "ING-002@2.4.0",  # skill observer
            "ING-003@2.0.0",  # skills report
            "ING-004@1.1.0",  # persona card
            "ING-005@1.1.0",  # inner state and disclosure gates
            "ING-006@1.3.0",  # character actor
            "ING-009@1.3.0",  # speaking guardrails
            "ING-013@1.0.0",  # synthetic learners (her behaviour tests)
            "ING-026@1.4.0",  # call loop
            "ING-029@1.0.0",  # live coach
        ],
    )
    OPENING_LINE = OPENING_LINE
    VOICE = VOICE
    CHARACTER = "Priya"
    START_NOTE = "Priya starts guarded, anxious and ashamed; two secrets are locked."
    ABOUT = "Priya, a 19-year-old NEET student in Kota who called a helpline"
    REPORT_NOTES = {
        "MS-05.U1": (
            "{name} heard that she is overreacting, and said sorry for calling."
        ),
        "MS-05.U2": "Played down, {name} said 'it's fine' and kept the rest back.",
        "MS-05.U3": "Pushed to name a feeling, {name} got flustered and said less.",
        "MS-06.U1": "{name} heard her worry called silly, and felt more ashamed.",
        "MS-06.U2": (
            "Brushed off, {name} went back to 'everyone in Kota is stressed'."
        ),
        "MS-06.U3": "It did not sound real to {name}, and she pulled back.",
    }

    mind: Mind

    def create_mind(self, model: Any, log: ActivityLog) -> Mind:
        return Mind(model, log)

    def create_actor(self, model: Any, log: ActivityLog) -> PriyaActor:
        return PriyaActor(state=self.mind.state, model=model, log=log)
