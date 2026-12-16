"""Meera, caring for her mother at night: a Roleplay Lab roleplay.

Meera, 47, a former school librarian in Pune, calls a helpline late at night
once her mother, who has dementia, is finally asleep. She says she is fine and
just needed to talk. Her twist is her gate feeling: she opens up as she feels
allowed to have hard feelings (permission), not as she trusts the counselor.
Four agents, two lanes, on the call loop (ING-026):

* **Actor** (hot): speaks as Meera, from what her mind has unlocked.
* **Mind** (warm): how each counselor turn landed; code moves her permission,
  exhaustion and guilt and opens her two secrets as permission grows.
* **Skill observer** (warm): labels the counselor's behaviours in her focus
  skills, exploring and normalising feelings (MS-05) and empathy, warmth and
  genuineness (MS-06).
* **Report** (warm, code only): the live report, the counselor's level in
  MS-05 and MS-06, which shows her permission by name.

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
from app.core.roleplay_lab.text import load_text
from app.ingredients.call import CallRoleplay, PromptActor, PromptMind
from app.ingredients.persona import load_persona
from app.roleplays.meera_caregiver.mind import MIND_PROMPT, MeeraState

PERSONA = load_persona(__file__, "persona.md")
ACTOR_PROMPT = load_text(__file__, "prompts/actor.md")
FALLBACK_LINE = (
    "Sorry, I lost my thread there. I'm a bit tired. Can you say that again?"
)


class MeeraCaregiver(CallRoleplay):
    manifest = RoleplayManifest(
        id="meera-caregiver",
        code="LAB-003",
        version="0.3.2",
        title="Meera, caring for her mother at night",
        summary=(
            "Meera, 47, calls late at night from her kitchen in Pune once her "
            "mother, who has dementia, is finally asleep. She says she is fine and "
            "just needed to talk. She opens up as she feels allowed to have hard "
            "feelings, not as she trusts you, and keeps two things back. Advice "
            "makes her feel she is failing."
        ),
        brief=(
            "A 47-year-old woman in Pune is calling a helpline late at night. She "
            "looks after her mother, who has dementia, and says she just needed to "
            "talk."
        ),
        focus=[FocusSkill(skill="MS-05"), FocusSkill(skill="MS-06")],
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
                    "far Meera let herself feel, as a live report."
                ),
                lane="warm",
            ),
            CastMember(
                name="Coach",
                role=(
                    "Now and then gives the counselor one short note on the focus "
                    "skills. Reads only the brief and the call, never Meera's "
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
            "ING-001@2.2.0",  # micro skills
            "ING-002@2.3.0",  # skill observer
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
        "Hello? Is this the helpline? Sorry, I know it's very late. I'm fine, "
        "actually. I just... needed to talk to someone for a few minutes."
    )
    VOICE = VoiceSpec(gender="female", google_speaker="Vindemiatrix")
    CHARACTER = "Meera"
    START_NOTE = (
        "Meera starts holding it together: exhausted and guilty, and not allowed, "
        "in her own eyes, to complain; two secrets are locked."
    )
    ABOUT = "Meera, a 47-year-old woman caring for her mother who called a helpline"
    REPORT_NOTES = {
        "MS-05.U1": (
            "Told her tiredness is unusual, {name} felt she was failing at coping."
        ),
        "MS-05.U2": "Played down, {name} went back to 'I'm fine, she's my mother'.",
        "MS-05.U3": (
            "Pushed to say she is angry, {name} said 'how can I, she can't help it'."
        ),
        "MS-06.U1": (
            "{name} heard her worries called a fuss, and said sorry for calling."
        ),
        "MS-06.U2": (
            "Brushed off, {name} said she was fine and talked about Aai's tablets."
        ),
        "MS-06.U3": (
            "It did not sound real to {name}, and she kept the hard parts back."
        ),
    }

    mind: PromptMind

    def create_mind(self, model: Any, log: ActivityLog) -> PromptMind:
        return PromptMind(
            model, log, MeeraState(), prompt=MIND_PROMPT, character="Meera"
        )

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
