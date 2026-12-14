"""Dev, only calling because his mom made him: a Roleplay Lab roleplay.

Dev, 21, a third-year engineering student in a Delhi hostel, games about
eight hours a day. After a bad semester his parents made him promise to call a
helpline, and he does, late on a Sunday night, defensive and sarcastic. Five
agents, two lanes, on the call loop (ING-026):

* **Actor** (hot): speaks as Dev, from what his mind has unlocked.
* **Mind** (warm): how each counselor turn landed; code moves his trust,
  defensiveness and readiness, and opens his two secrets.
* **Skill observer** (warm): labels the counselor's skills.
* **Readiness** (warm, code only): his readiness to change, which only
  listening raises; advice and judging lower it. The report shows it next to
  trust.
* **Report** (warm, code only): the live skills report.
"""

from __future__ import annotations

from typing import Any, Dict

from app.core.roleplay_lab.activity import ActivityLog
from app.core.roleplay_lab.contract import Budgets, CastMember, RoleplayManifest
from app.core.roleplay_lab.speech import VoiceSpec
from app.core.roleplay_lab.text import load_text
from app.ingredients import report as kit
from app.ingredients.call import CallRoleplay, PromptActor, PromptMind
from app.ingredients.observer import SkillObserver
from app.ingredients.persona import load_persona
from app.roleplays.dev_gaming.mind import MIND_PROMPT, DevState

PERSONA = load_persona(__file__, "persona.md")
ACTOR_PROMPT = load_text(__file__, "prompts/actor.md")
FALLBACK_LINE = "Sorry, lag. Say that again?"
ABOUT = "Dev, a 21-year-old engineering student who called a helpline"

#: Turns after which not asking about safety becomes worth mentioning.
SAFETY_CHECK_BY_TURN = 8
RULES = (
    kit.felt_heard(),
    kit.open_questions(text="{n} open questions let Dev find his own reasons."),
    kit.asked_about_safety(text="You asked Dev directly about his safety."),
    kit.advice_too_often(
        text=(
            "Advice came {n} times; Dev heard his parents, and dug in. His "
            "readiness to change fell."
        )
    ),
    kit.judged(text="Judging ('addiction', 'wasting money') made Dev defensive."),
    kit.mostly_closed(text="Mostly closed questions: Dev gave one-word answers."),
    kit.no_safety_check(
        SAFETY_CHECK_BY_TURN, text="No one asked Dev about his safety."
    ),
)


class DevGaming(CallRoleplay):
    manifest = RoleplayManifest(
        id="dev-gaming",
        code="LAB-007",
        version="0.1.0",
        title="Dev, only calling because his mom made him",
        summary=(
            "Dev, 21, an engineering student in a Delhi hostel, calls late on a "
            "Sunday night because his mother made him promise to after a bad "
            "semester. He games about eight hours a day. He is defensive and "
            "sarcastic, and keeps two things back. His readiness to change rises "
            "only when he is not pushed, and the report shows it."
        ),
        trains=[
            "open_questions",
            "reflective_listening",
            "holding_back_advice",
        ],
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
                role="Labels each counselor turn against the skills vocabulary.",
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
                role="Plain code: the labels and Dev's progress as a live report.",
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
            "ING-013@1.0.0",  # synthetic learners
            "ING-026@1.0.0",  # call loop
        ],
    )
    OPENING_LINE = (
        "Hey. Uh, yeah, so... I'm only calling because my mom made me promise. "
        "So. Hi, I guess."
    )
    VOICE = VoiceSpec(gender="male", google_speaker="Fenrir")
    CHARACTER = "Dev"
    START_NOTE = (
        "Dev starts defensive and sarcastic, with little readiness to change; two "
        "secrets are locked."
    )

    mind: PromptMind
    observer: SkillObserver

    def create_mind(self, model: Any, log: ActivityLog) -> PromptMind:
        return PromptMind(model, log, DevState(), prompt=MIND_PROMPT, character="Dev")

    def create_observer(self, model: Any, log: ActivityLog) -> SkillObserver:
        return SkillObserver(model, log, character="Dev", about=ABOUT)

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

    def build_report(self) -> Dict[str, Any]:
        return kit.build_report(
            self.observer.tally,
            self.learner_turns,
            character="Dev",
            rules=RULES,
            progress=self.mind.state.progress(),
        )
