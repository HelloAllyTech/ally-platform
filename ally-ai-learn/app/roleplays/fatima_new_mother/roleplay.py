"""Fatima, awake at 3am with her new baby: a Roleplay Lab roleplay.

Fatima, 28, lives in Mumbai with her husband, who travels for work, and her
mother-in-law. Her son Ayaan is 11 weeks old. She calls a helpline at 3am,
whispering while he sleeps. Five agents, two lanes, on the call loop (ING-026):

* **Actor** (hot): speaks as Fatima, from what her mind has unlocked.
* **Mind** (warm): how each counselor turn landed; code moves her trust,
  exhaustion and shame and opens her two secrets.
* **Skill observer** (warm): labels the counselor's skills.
* **Story** (warm, code only): two curveballs (ING-007). From the third
  counselor turn Ayaan wakes up crying; from the seventh, once she has started
  to open up, her mother-in-law's door opens down the hall.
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
from app.ingredients.curveballs import Curveball, CurveballDeck
from app.ingredients.observer import SkillObserver
from app.ingredients.persona import load_persona
from app.roleplays.fatima_new_mother.mind import MIND_PROMPT, FatimaState

PERSONA = load_persona(__file__, "persona.md")
ACTOR_PROMPT = load_text(__file__, "prompts/actor.md")
FALLBACK_LINE = "Sorry... I lost what I was saying. Can you say that again?"
ABOUT = "Fatima, a 28-year-old new mother who called a helpline at 3am"

AYAAN_CRIES = Curveball(
    key="ayaan_cries",
    title="Ayaan wakes up crying; she rocks him and talks softer",
    thought=(
        "Ayaan is crying, he's awake again. I have to pick him up and rock him, "
        "and talk even softer, or the whole flat will wake up."
    ),
    after_turn=3,
)
AMMI_DOOR = Curveball(
    key="ammi_door",
    title="Her mother-in-law's door opens down the hall",
    thought=(
        "Ammi's door just opened down the hall. Did she hear me? I can't let her "
        "hear me saying all this."
    ),
    after_turn=7,
    at_stage="opening up",
)
CURVEBALLS = (AYAAN_CRIES, AMMI_DOOR)
#: What stays on her mind once a curveball has happened.
AFTERMATH = {
    "ayaan_cries": (
        "Ayaan woke up crying; you are rocking him in your arms as you talk, and "
        "keeping your voice very low."
    ),
    "ammi_door": (
        "Ammi's door opened down the hall; you went quiet, and you are not sure "
        "if she heard you."
    ),
}

#: Turns after which not asking about safety becomes worth mentioning.
SAFETY_CHECK_BY_TURN = 8
RULES = (
    kit.felt_heard(),
    kit.open_questions(text="{n} open questions let Fatima say it in her own time."),
    kit.asked_about_safety(text="You asked Fatima directly about her own safety."),
    kit.advice_too_often(
        text=(
            "Advice came {n} times; to Fatima, 'sleep when the baby sleeps' sounds "
            "like she is doing it wrong."
        )
    ),
    kit.judged(text="Judging or minimising ('all new mothers feel this') shamed her."),
    kit.mostly_closed(
        text="Mostly closed questions: she whispered 'fine' and little more."
    ),
    kit.no_safety_check(
        SAFETY_CHECK_BY_TURN, text="No one asked Fatima about her own safety."
    ),
)


class FatimaNewMother(CallRoleplay):
    manifest = RoleplayManifest(
        id="fatima-new-mother",
        code="LAB-006",
        version="0.1.0",
        title="Fatima, awake at 3am with her new baby",
        summary=(
            "Fatima, 28, calls at 3am from her flat in Mumbai, whispering while her "
            "11-week-old son sleeps. She says she is just tired. She is polite, "
            "exhausted and ashamed, and keeps two things back; during the call the "
            "baby wakes, and later her mother-in-law's door opens."
        ),
        trains=[
            "validation",
            "reflective_listening",
            "safety_check",
            "holding_back_advice",
        ],
        languages=["en"],
        cast=[
            CastMember(
                name="Actor",
                role=(
                    "Speaks as Fatima. Sees only what the Mind has unlocked, so it "
                    "cannot let a secret slip early."
                ),
                lane="hot",
            ),
            CastMember(
                name="Mind",
                role=(
                    "Judges how each counselor turn landed. Code moves her trust, "
                    "exhaustion and shame, and unlocks secrets at set trust levels."
                ),
                lane="warm",
            ),
            CastMember(
                name="Skill observer",
                role="Labels each counselor turn against the skills vocabulary.",
                lane="warm",
            ),
            CastMember(
                name="Story",
                role=(
                    "Plain code: two curveballs. Ayaan wakes crying, then her "
                    "mother-in-law's door opens; she carries both to the end."
                ),
                lane="warm",
            ),
            CastMember(
                name="Report",
                role="Plain code: the labels and Fatima's progress as a live report.",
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
            "ING-007@1.0.0",  # curveballs
            "ING-009@1.0.0",  # speaking guardrails
            "ING-013@1.0.0",  # synthetic learners
            "ING-026@1.0.0",  # call loop
        ],
    )
    OPENING_LINE = (
        "Hello? Sorry, I have to whisper, the baby is sleeping. Is this the "
        "helpline? Can I just... talk to someone for a few minutes?"
    )
    VOICE = VoiceSpec(gender="female", google_speaker="Leda")
    CHARACTER = "Fatima"
    START_NOTE = (
        "Fatima starts whispering and guarded, exhausted and ashamed; two secrets "
        "are locked."
    )

    mind: PromptMind
    observer: SkillObserver

    def __init__(self) -> None:
        super().__init__()
        self.deck = CurveballDeck(CURVEBALLS)

    def create_mind(self, model: Any, log: ActivityLog) -> PromptMind:
        return PromptMind(
            model, log, FatimaState(), prompt=MIND_PROMPT, character="Fatima"
        )

    def create_observer(self, model: Any, log: ActivityLog) -> SkillObserver:
        return SkillObserver(model, log, character="Fatima", about=ABOUT)

    def create_actor(self, model: Any, log: ActivityLog) -> PromptActor:
        return PromptActor(
            state=self.mind.state,
            model=model,
            name="Fatima",
            fallback_line=FALLBACK_LINE,
            persona=PERSONA,
            prompt=ACTOR_PROMPT,
            log=log,
        )

    async def after_turn(self) -> None:
        state = self.mind.state
        ball = self.deck.play(state, self.learner_turns, self.lab.log)
        if ball is not None:
            state.happened.append(AFTERMATH[ball.key])  # type: ignore[attr-defined]

    def build_report(self) -> Dict[str, Any]:
        return kit.build_report(
            self.observer.tally,
            self.learner_turns,
            character="Fatima",
            rules=RULES,
            progress=self.mind.state.progress(),
        )
