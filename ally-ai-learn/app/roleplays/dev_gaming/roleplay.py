"""Dev, only calling because his mom made him: a Roleplay Lab roleplay.

Dev, 21, a third-year engineering student in a Delhi hostel, games about
eight hours a day. After a bad semester his parents made him promise to call a
helpline, and he does, late on a Sunday night, defensive and sarcastic. Five
agents, two lanes, on the call loop (ING-026):

* **Actor** (hot): speaks as Dev, from what his mind has unlocked.
* **Mind** (warm): how each counselor turn landed; code moves his trust,
  defensiveness and readiness, and opens his two secrets.
* **Skill observer** (warm): labels the counselor's behaviours in his focus
  skills, setting goals together (MS-11) and coping and past solutions
  (MS-13).
* **Readiness** (warm, code only): his readiness to change, which only
  listening raises; advice and judging lower it. The report shows it next to
  trust.
* **Report** (warm, code only): the live report, the counselor's level in
  MS-11 and MS-13.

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
from app.roleplays.dev_gaming.mind import MIND_PROMPT, DevState

PERSONA = load_persona(__file__, "persona.md")
ACTOR_PROMPT = load_text(__file__, "prompts/actor.md")
FALLBACK_LINE = "Sorry, lag. Say that again?"


class DevGaming(CallRoleplay):
    manifest = RoleplayManifest(
        id="dev-gaming",
        code="LAB-007",
        version="0.2.1",
        title="Dev, only calling because his mom made him",
        summary=(
            "Dev, 21, an engineering student in a Delhi hostel, calls late on a "
            "Sunday night because his mother made him promise to after a bad "
            "semester. He games about eight hours a day. He is defensive and "
            "sarcastic, and keeps two things back. His readiness to change rises "
            "only when he is not pushed, and the report shows it."
        ),
        brief=(
            "A 21-year-old engineering student is calling from his hostel in Delhi "
            "late on a Sunday night. His semester grades came in low, and his mother "
            "made him promise to call."
        ),
        focus=[FocusSkill(skill="MS-11"), FocusSkill(skill="MS-13")],
        languages=["en"],
        cast=[
            CastMember(
                name="Actor",
                role=(
                    "Speaks as Dev. Sees only what the Mind has unlocked, so it "
                    "cannot let a secret slip early."
                ),
                lane="hot",
            ),
            CastMember(
                name="Mind",
                role=(
                    "Judges how each counselor turn landed. Code moves his trust, "
                    "defensiveness and readiness, and unlocks secrets by trust."
                ),
                lane="warm",
            ),
            CastMember(
                name="Skill observer",
                role=(
                    "Labels each counselor turn with the helpful and unhelpful "
                    "behaviours of setting goals (MS-11) and coping (MS-13), and "
                    "the safety question."
                ),
                lane="warm",
            ),
            CastMember(
                name="Readiness",
                role=(
                    "Plain code: his readiness to change rises only when he is not "
                    "pushed; advice and judging lower it. Shown next to trust."
                ),
                lane="warm",
            ),
            CastMember(
                name="Report",
                role=(
                    "Plain code: the counselor's level in MS-11 and MS-13, and "
                    "Dev's trust and readiness to change, as a live report."
                ),
                lane="warm",
            ),
            CastMember(
                name="Coach",
                role=(
                    "Now and then gives the counselor one short note on the focus "
                    "skills. Reads only the brief and the call, never Dev's "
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
        "Hey. Uh, yeah, so... I'm only calling because my mom made me promise. "
        "So. Hi, I guess."
    )
    VOICE = VoiceSpec(gender="male", google_speaker="Zubenelgenubi")
    CHARACTER = "Dev"
    START_NOTE = (
        "Dev starts defensive and sarcastic, with little readiness to change; two "
        "secrets are locked."
    )
    ABOUT = "Dev, a 21-year-old engineering student who called a helpline"
    REPORT_NOTES = {
        "MS-11.U1": (
            "{name} said what he wanted and heard it would never happen, so he "
            "stopped saying."
        ),
        "MS-11.U2": "{name} could tell that promise was not real.",
        "MS-11.U3": (
            "A goal handed to him sounded like his parents to {name}; his "
            "readiness to change fell."
        ),
        "MS-13.U1": "{name} heard gaming called a waste, and dug in.",
        "MS-13.U2": "{name} took it as a pass: one more match, and nothing to change.",
    }

    mind: PromptMind

    def create_mind(self, model: Any, log: ActivityLog) -> PromptMind:
        return PromptMind(model, log, DevState(), prompt=MIND_PROMPT, character="Dev")

    def create_actor(self, model: Any, log: ActivityLog) -> PromptActor:
        return PromptActor(
            state=self.mind.state,
            model=model,
            name="Dev",
            fallback_line=FALLBACK_LINE,
            persona=PERSONA,
            prompt=ACTOR_PROMPT,
            log=log,
        )
