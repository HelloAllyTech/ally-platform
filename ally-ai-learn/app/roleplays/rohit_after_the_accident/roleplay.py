"""Rohit, after the accident: a Roleplay Lab roleplay.

Rohit, 34, a food-delivery rider in Pune, calls a helpline late at night after a
bad shift. Two months after a car hit his bike, he is back on the road in pain,
earning less, and feels his family's future is gone. Five agents, two lanes, on
the call loop (ING-026):

* **Actor** (hot): speaks as Rohit, from what his mind has unlocked.
* **Mind** (warm): how each counselor turn landed; code moves his trust, despair
  and guardedness and opens his two secrets.
* **Skill observer** (warm): labels realistic hope (MS-12), rapport and
  self-disclosure (MS-04), and the safety question.
* **Report** (warm, code only): the live report, the counselor's level in MS-12
  and MS-04.
* **Coach** (warm): short notes on the focus skills.

His test cases are in ``cases.py`` (ING-028).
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
from app.core.roleplay_lab.text import load_text
from app.ingredients.call import CallRoleplay, PromptActor, PromptMind
from app.ingredients.persona import load_persona
from app.roleplays.rohit_after_the_accident.mind import MIND_PROMPT, RohitState

PERSONA = load_persona(__file__, "persona.md")
ACTOR_PROMPT = load_text(__file__, "prompts/actor.md")
FALLBACK_LINE = "Sorry... my network is not great. Can you say that again?"


class RohitAfterTheAccident(CallRoleplay):
    manifest = RoleplayManifest(
        id="rohit-after-the-accident",
        code="LAB-011",
        version="0.2.0",
        title="Rohit, after the accident",
        summary=(
            "Rohit, 34, is a food-delivery rider in Pune. Two months after a car "
            "hit his bike, he is back on the road in pain and earning less. Late "
            "at night after a bad shift, he calls feeling his family's future is "
            "gone and tests whether the counselor will be honest with him."
        ),
        brief=(
            "A 34-year-old food-delivery rider in Pune is calling the helpline late "
            "at night after a bad shift. Two months ago a car hit his bike; he is "
            "back on the road, in pain, earning less, and says nothing will get better."
        ),
        focus=[FocusSkill(skill="MS-12"), FocusSkill(skill="MS-04")],
        languages=["en"],
        cast=[
            CastMember(
                name="Actor",
                role=(
                    "Speaks as Rohit. Sees only what the Mind has unlocked, so it "
                    "cannot let a secret slip early."
                ),
                lane="hot",
            ),
            CastMember(
                name="Mind",
                role=(
                    "Judges how each counselor turn landed. Code moves his trust, "
                    "despair and guardedness, and unlocks secrets at set trust levels."
                ),
                lane="warm",
            ),
            CastMember(
                name="Skill observer",
                role=(
                    "Labels each counselor turn with realistic hope (MS-12), rapport "
                    "and self-disclosure (MS-04), and the safety question."
                ),
                lane="warm",
            ),
            CastMember(
                name="Report",
                role=(
                    "Plain code: the counselor's level in MS-12 and MS-04, and how "
                    "far Rohit got, as a live report."
                ),
                lane="warm",
            ),
            CastMember(
                name="Coach",
                role=(
                    "Now and then gives the counselor one short note on the focus "
                    "skills. Reads only the brief and the call, never Rohit's "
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
            "ING-001@2.0.0",  # micro skills
            "ING-002@2.1.0",  # skill observer
            "ING-003@2.0.0",  # skills report
            "ING-004@1.1.0",  # persona card
            "ING-005@1.1.0",  # inner state and disclosure gates
            "ING-006@1.3.0",  # character actor
            "ING-009@1.3.0",  # speaking guardrails
            "ING-013@1.0.0",  # synthetic learners
            "ING-026@1.3.0",  # call loop
            "ING-029@1.0.0",  # live coach
        ],
    )
    OPENING_LINE = (
        "Hello? Is this the helpline... who is this? I just finished a delivery "
        "shift near Hadapsar and honestly, I don't know what is the point anymore."
    )
    VOICE = VoiceSpec(gender="male", google_speaker="Achird")
    CHARACTER = "Rohit"
    START_NOTE = (
        "Rohit starts tired, hopeless and wary; he tests whether the counselor is "
        "honest, and two secrets are locked."
    )
    ABOUT = "Rohit, a 34-year-old food-delivery rider in Pune who called a helpline"
    REPORT_NOTES = {
        "MS-12.U1": (
            "Told his doubts mean nothing will help, {name} heard that the future "
            "really is finished."
        ),
        "MS-12.U2": (
            "The promise sounded false to {name}; his knee, money and shift were "
            "still there."
        ),
        "MS-12.U3": "With no hope offered, {name} went flat and shorter.",
        "MS-04.U1": (
            "When the counselor's story took over, {name} felt there was no room "
            "for his own."
        ),
        "MS-04.U2": (
            "The comparison made {name} feel he was being told to manage like they did."
        ),
        "MS-04.U3": "The personal question embarrassed {name}, and he answered less.",
        "MS-04.U4": (
            "Hearing another caller's private details made {name} wonder what would "
            "be said about him."
        ),
    }

    mind: PromptMind

    def create_mind(self, model: Any, log: ActivityLog) -> PromptMind:
        return PromptMind(
            model, log, RohitState(), prompt=MIND_PROMPT, character="Rohit"
        )

    def create_actor(self, model: Any, log: ActivityLog) -> PromptActor:
        return PromptActor(
            state=self.mind.state,
            model=model,
            log=log,
            name="Rohit",
            fallback_line=FALLBACK_LINE,
            persona=PERSONA,
            prompt=ACTOR_PROMPT,
        )
