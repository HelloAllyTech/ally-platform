"""Kabir, asking for a friend: a Roleplay Lab roleplay.

Kabir, 16, in Class 11 in Lucknow, calls a helpline at night from his terrace
"for a friend" who is being bullied in the class group chat. The friend is him.
Five agents, two lanes, on the call loop (ING-026):

* **Actor** (hot): speaks as Kabir, from what his mind has unlocked.
* **Mind** (warm): how each counselor turn landed; code moves his trust, fear
  and shame and opens his two secrets.
* **Skill observer** (warm): labels the counselor's skills.
* **Frame** (warm, code only): until the first secret opens, he talks about
  "my friend", in the third person; once it opens, he has said it is him and
  speaks in the first person.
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
from app.ingredients.inner_state import InnerState
from app.ingredients.observer import SkillObserver
from app.ingredients.persona import load_persona
from app.roleplays.kabir_asking_for_a_friend.mind import (
    MIND_PROMPT,
    SECRETS,
    KabirState,
)

PERSONA = load_persona(__file__, "persona.md")
ACTOR_PROMPT = load_text(__file__, "prompts/actor.md")
FALLBACK_LINE = "Sorry, what? The network is bad up here. Can you say that again?"
ABOUT = "Kabir, a 16-year-old student who called a helpline about a friend"

#: How he talks before he has said the friend is him.
FRIEND_FRAME = (
    "You are asking for a friend. Talk about him in the third person: 'my "
    "friend', 'he', 'him'. Never say it is you. If asked his name, say you'd "
    "rather not say. If the counselor pushes, or asks if it is really you, get a "
    "little flustered ('What? No, it's... it's my friend, I'm just asking') and "
    "go back to talking about him."
)
#: How he talks once he has.
OWN_FRAME = (
    "You have admitted that the friend is you. Speak in the first person now: "
    "'I', 'me', 'my'. You can be a bit embarrassed about the friend thing "
    "('Okay, yeah, it's me, obviously'), but don't go back to it."
)


def frame(state: InnerState) -> str:
    """Who he is talking about, from what has opened: the friend until the
    first secret opens, himself after."""
    return OWN_FRAME if SECRETS[0].key in state.unlocked else FRIEND_FRAME


class KabirActor(PromptActor):
    """The standard actor, told who Kabir is talking about."""

    def prompt_values(self) -> Dict[str, str]:
        values = super().prompt_values()
        values["frame"] = frame(self.state)
        return values


#: Turns after which not asking about safety becomes worth mentioning.
SAFETY_CHECK_BY_TURN = 6
RULES = (
    kit.felt_heard(),
    kit.open_questions(text="{n} open questions let Kabir tell it at his own pace."),
    kit.asked_about_safety(text="You asked Kabir directly about his safety."),
    kit.advice_too_often(
        text=(
            "Advice came {n} times; to Kabir, 'just ignore them' means no one "
            "gets how bad it is."
        )
    ),
    kit.judged(text="Calling it a joke, or judging, made Kabir more ashamed."),
    kit.mostly_closed(
        text="Mostly closed questions: Kabir kept it about 'my friend' and said little."
    ),
    kit.no_safety_check(
        SAFETY_CHECK_BY_TURN, text="No one asked Kabir about his safety."
    ),
)


class KabirAskingForAFriend(CallRoleplay):
    manifest = RoleplayManifest(
        id="kabir-asking-for-a-friend",
        code="LAB-004",
        version="0.1.0",
        title="Kabir, asking for a friend",
        summary=(
            "Kabir, 16, calls at night from his terrace in Lucknow to ask what a "
            "friend who is being bullied in the class group chat should do. He is "
            "quick, awkward and ashamed, and keeps two things back; until he "
            "trusts the counselor, it is all about 'my friend'."
        ),
        trains=[
            "open_questions",
            "reflective_listening",
            "safety_check",
            "validation",
        ],
        languages=["en"],
        cast=[
            CastMember(
                name="Actor",
                role=(
                    "Speaks as Kabir. Sees only what the Mind has unlocked, so it "
                    "cannot let a secret slip early."
                ),
                lane="hot",
            ),
            CastMember(
                name="Mind",
                role=(
                    "Judges how each counselor turn landed. Code moves his trust, "
                    "fear and shame, and unlocks secrets at set trust levels."
                ),
                lane="warm",
            ),
            CastMember(
                name="Skill observer",
                role="Labels each counselor turn against the skills vocabulary.",
                lane="warm",
            ),
            CastMember(
                name="Frame",
                role=(
                    "Plain code: until his first secret opens, Kabir talks about "
                    "'my friend'; once it opens, he has said it is him and talks "
                    "about himself."
                ),
                lane="warm",
            ),
            CastMember(
                name="Report",
                role="Plain code: the labels and Kabir's progress as a live report.",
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
        "Hello? Is this the... helpline thing? Okay. So, actually, I'm calling for "
        "a friend. He has this problem, and I wanted to ask what he should do."
    )
    VOICE = VoiceSpec(gender="male", google_speaker="Puck")
    CHARACTER = "Kabir"
    START_NOTE = (
        "Kabir starts guarded, scared and ashamed, talking about 'my friend'; two "
        "secrets are locked."
    )

    mind: PromptMind
    observer: SkillObserver

    def create_mind(self, model: Any, log: ActivityLog) -> PromptMind:
        return PromptMind(
            model, log, KabirState(), prompt=MIND_PROMPT, character="Kabir"
        )

    def create_observer(self, model: Any, log: ActivityLog) -> SkillObserver:
        return SkillObserver(model, log, character="Kabir", about=ABOUT)

    def create_actor(self, model: Any, log: ActivityLog) -> KabirActor:
        return KabirActor(
            state=self.mind.state,
            model=model,
            log=log,
            name="Kabir",
            fallback_line=FALLBACK_LINE,
            persona=PERSONA,
            prompt=ACTOR_PROMPT,
        )

    def build_report(self) -> Dict[str, Any]:
        return kit.build_report(
            self.observer.tally,
            self.learner_turns,
            character="Kabir",
            rules=RULES,
            progress=self.mind.state.progress(),
        )
