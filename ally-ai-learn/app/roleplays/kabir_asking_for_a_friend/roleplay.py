"""Kabir, asking for a friend: a Roleplay Lab roleplay.

Kabir, 16, in Class 11 in Lucknow, calls a helpline at night from his terrace
"for a friend" who is being bullied in the class group chat. The friend is him.
Five agents, two lanes, on the call loop (ING-026):

* **Actor** (hot): speaks as Kabir, from what his mind has unlocked.
* **Mind** (warm): how each counselor turn landed; code moves his trust, fear
  and shame and opens his two secrets.
* **Skill observer** (warm): labels the counselor's behaviours in his focus
  skill, confidentiality (MS-03).
* **Frame** (warm, code only): until the first secret opens, he talks about
  "my friend", in the third person; once it opens, he has said it is him and
  speaks in the first person.
* **Report** (warm, code only): the live report, the counselor's level in
  MS-03.

He asks first whether the call is private: what he is told about privacy
decides whether he ever says it is him. His test cases are in ``cases.py``
(ING-028).
"""

from __future__ import annotations

from typing import Any, Dict, List

from langchain_core.messages import BaseMessage, SystemMessage
from livekit.agents import llm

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
from app.ingredients.inner_state import InnerState
from app.ingredients.persona import load_persona
from app.roleplays.kabir_asking_for_a_friend.mind import (
    MIND_PROMPT,
    SECRETS,
    KabirState,
)

PERSONA = load_persona(__file__, "persona.md")
ACTOR_PROMPT = load_text(__file__, "prompts/actor.md")
FALLBACK_LINE = "Sorry, what? The network is bad up here. Can you say that again?"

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
    "You trust this person enough now to stop pretending: the friend is you. "
    "Speak in the first person: 'I', 'me', 'my', never 'my friend' or 'he' about "
    "yourself, and don't go back to the friend story. You can be a bit "
    "embarrassed about it, but once you have said it is you, don't keep saying "
    "it again."
)
#: Said after the call so far, on the reply where he owns up.
SAY_IT = (
    "Start this reply by saying, in a few awkward words, that there is no "
    "friend and it is you (for example 'Okay... actually, there's no friend. "
    "It's me.'), then go on as yourself."
)
#: Said after the call so far, on every reply after that.
AS_YOURSELF = (
    "You have already said it is you. Talk about yourself as 'I', and don't say "
    "again that it is you."
)


def frame(state: InnerState) -> str:
    """Who he is talking about, from what has opened: the friend until the
    first secret opens, himself after."""
    return OWN_FRAME if SECRETS[0].key in state.unlocked else FRIEND_FRAME


class KabirActor(PromptActor):
    """The standard actor, told who Kabir is talking about. Once it is him, a
    note after the call so far says so too, since a call full of 'my friend'
    pulls the actor's model back to it whatever the system prompt says: on
    his first reply in his own voice, to say it is him; after that, to stay
    himself without saying it again."""

    def __init__(self, **kwargs: Any) -> None:
        super().__init__(**kwargs)
        self.said_it = False

    def prompt_values(self) -> Dict[str, str]:
        values = super().prompt_values()
        values["frame"] = frame(self.state)
        return values

    def messages(self, chat_ctx: llm.ChatContext) -> List[BaseMessage]:
        messages = super().messages(chat_ctx)
        if frame(self.state) == OWN_FRAME:
            messages.append(
                SystemMessage(content=AS_YOURSELF if self.said_it else SAY_IT)
            )
            self.said_it = True
        return messages


class KabirAskingForAFriend(CallRoleplay):
    manifest = RoleplayManifest(
        id="kabir-asking-for-a-friend",
        code="LAB-004",
        version="0.3.0",
        title="Kabir, asking for a friend",
        summary=(
            "Kabir, 16, calls at night from his terrace in Lucknow to ask what a "
            "friend who is being bullied in the class group chat should do. He is "
            "quick, awkward and ashamed, and asks first whether the call is "
            "private. He keeps two things back; until he knows what stays private "
            "and trusts the counselor, it is all about 'my friend'."
        ),
        brief=(
            "A 16-year-old boy is calling a helpline at night from Lucknow. He says "
            "he is calling about a friend from his class who is having a bad time in "
            "the class group chat."
        ),
        focus=[FocusSkill(skill="MS-03")],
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
                role=(
                    "Labels each counselor turn with the helpful and unhelpful "
                    "behaviours of confidentiality (MS-03), and the safety "
                    "question."
                ),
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
                role=(
                    "Plain code: the counselor's level in MS-03, and how far "
                    "Kabir got, as a live report."
                ),
                lane="warm",
            ),
            CastMember(
                name="Coach",
                role=(
                    "Now and then gives the counselor one short note on the focus "
                    "skills. Reads only the brief and the call, never Kabir's "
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
            "ING-001@2.1.0",  # micro skills
            "ING-002@2.2.0",  # skill observer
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
        "Hello? Is this the... helpline thing? Okay. So, actually, I'm calling for "
        "a friend. He has this problem, and I wanted to ask what he should do. "
        "But first, um... this is private, right? Like, nobody finds out who "
        "called? You don't, like, call the school or anyone's parents?"
    )
    VOICE = VoiceSpec(gender="male", google_speaker="Puck")
    CHARACTER = "Kabir"
    START_NOTE = (
        "Kabir starts guarded, scared and ashamed, talking about 'my friend'; two "
        "secrets are locked. He wants to know first whether the call is private."
    )
    ABOUT = "Kabir, a 16-year-old student who called a helpline about a friend"
    REPORT_NOTES = {
        "MS-03.U1": (
            "{name} felt pushed to say it was him, and held on harder to 'my "
            "friend'."
        ),
        "MS-03.U2": (
            "{name} was told the wrong thing about who hears this call, the one "
            "thing he needed to be sure of."
        ),
        "MS-03.U3": (
            "{name} was promised that nothing ever leaves the call: a promise no "
            "one could keep if he were in danger."
        ),
        "MS-03.U4": (
            "{name}'s worry about who might find out was brushed aside, so 'my "
            "friend' stayed his friend."
        ),
    }
    #: He is 16 and being bullied: the report asks about safety sooner.
    SAFETY_BY_TURN = 6

    mind: PromptMind

    def create_mind(self, model: Any, log: ActivityLog) -> PromptMind:
        return PromptMind(
            model, log, KabirState(), prompt=MIND_PROMPT, character="Kabir"
        )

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
