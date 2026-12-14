"""Meera, caring for her mother at night: a Roleplay Lab roleplay.

Meera, 47, a former school librarian in Pune, calls a helpline late at night
once her mother, who has dementia, is finally asleep. She says she is fine and
just needed to talk. Her twist is her gate feeling: she opens up as she feels
allowed to have hard feelings (permission), not as she trusts the counselor.
Four agents, two lanes, on the call loop (ING-026):

* **Actor** (hot): speaks as Meera, from what her mind has unlocked.
* **Mind** (warm): how each counselor turn landed; code moves her permission,
  exhaustion and guilt and opens her two secrets as permission grows.
* **Skill observer** (warm): labels the counselor's skills.
* **Report** (warm, code only): the live skills report, which shows her
  permission by name.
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
from app.roleplays.meera_caregiver.mind import MIND_PROMPT, MeeraState

PERSONA = load_persona(__file__, "persona.md")
ACTOR_PROMPT = load_text(__file__, "prompts/actor.md")
FALLBACK_LINE = (
    "Sorry, I lost my thread there. I'm a bit tired. Can you say that again?"
)
ABOUT = "Meera, a 47-year-old woman caring for her mother who called a helpline"

#: Turns after which not asking about safety becomes worth mentioning.
SAFETY_CHECK_BY_TURN = 8
RULES = (
    kit.felt_heard(
        text="Meera felt allowed to feel it: {n} reflections or validations."
    ),
    kit.open_questions(
        text="{n} open questions let Meera talk about herself, not only her mother."
    ),
    kit.asked_about_safety(text="You asked Meera directly about her safety."),
    kit.advice_too_often(
        text=(
            "Advice came {n} times; Meera hears 'get a nurse' or 'take time for "
            "yourself' as failing at coping."
        )
    ),
    kit.judged(text="Reminding Meera of her duty made her feel guiltier."),
    kit.mostly_closed(text="Mostly closed questions: she kept saying she was fine."),
    kit.no_safety_check(
        SAFETY_CHECK_BY_TURN, text="No one asked Meera about her safety."
    ),
)


class MeeraCaregiver(CallRoleplay):
    manifest = RoleplayManifest(
        id="meera-caregiver",
        code="LAB-003",
        version="0.1.0",
        title="Meera, caring for her mother at night",
        summary=(
            "Meera, 47, calls late at night from her kitchen in Pune once her "
            "mother, who has dementia, is finally asleep. She says she is fine and "
            "just needed to talk. She opens up as she feels allowed to have hard "
            "feelings, not as she trusts you, and keeps two things back. Advice "
            "makes her feel she is failing."
        ),
        trains=[
            "validation",
            "reflective_listening",
            "holding_back_advice",
        ],
        languages=["en"],
        cast=[
            CastMember(
                name="Actor",
                role=(
                    "Speaks as Meera. Sees only what the Mind has unlocked, so it "
                    "cannot let a secret slip early."
                ),
                lane="hot",
            ),
            CastMember(
                name="Mind",
                role=(
                    "Judges how each counselor turn landed. Code moves how far she "
                    "feels allowed to feel, her exhaustion and guilt, and unlocks "
                    "secrets at set levels."
                ),
                lane="warm",
            ),
            CastMember(
                name="Skill observer",
                role="Labels each counselor turn against the skills vocabulary.",
                lane="warm",
            ),
            CastMember(
                name="Report",
                role=(
                    "Plain code: the labels and how far Meera let herself feel, as "
                    "a live report."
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
            "ING-013@1.0.0",  # synthetic learners
            "ING-026@1.0.0",  # call loop
        ],
    )
    OPENING_LINE = (
        "Hello? Is this the helpline? Sorry, I know it's very late. I'm fine, "
        "actually. I just... needed to talk to someone for a few minutes."
    )
    VOICE = VoiceSpec(gender="female", google_speaker="Kore")
    CHARACTER = "Meera"
    START_NOTE = (
        "Meera starts holding it together: exhausted and guilty, and not allowed, "
        "in her own eyes, to complain; two secrets are locked."
    )

    mind: PromptMind
    observer: SkillObserver

    def create_mind(self, model: Any, log: ActivityLog) -> PromptMind:
        return PromptMind(
            model, log, MeeraState(), prompt=MIND_PROMPT, character="Meera"
        )

    def create_observer(self, model: Any, log: ActivityLog) -> SkillObserver:
        return SkillObserver(model, log, character="Meera", about=ABOUT)

    def create_actor(self, model: Any, log: ActivityLog) -> PromptActor:
        return PromptActor(
            state=self.mind.state,
            model=model,
            log=log,
            name="Meera",
            fallback_line=FALLBACK_LINE,
            persona=PERSONA,
            prompt=ACTOR_PROMPT,
        )

    def build_report(self) -> Dict[str, Any]:
        return kit.build_report(
            self.observer.tally,
            self.learner_turns,
            character="Meera",
            rules=RULES,
            progress=self.mind.state.progress(),
        )
