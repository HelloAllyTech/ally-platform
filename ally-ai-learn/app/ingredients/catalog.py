"""The ingredients catalog: every shared building block for Lab roleplays.

A roleplay is a recipe; an ingredient is something more than one recipe can
use: code (an inner-state engine, a skill observer), shared content (the skills
vocabulary, the risk ladder), a check (synthetic learners), or a way of working
(the skills Claude Code follows). Each has:

* a **code** (``ING-001``…), given once and never reused, so people can name it
  to each other and to Claude Code;
* a **status**: ``ready`` (a roleplay uses it, so a change to it is tested
  against that roleplay), ``draft`` (built and tested, but no roleplay uses it
  yet, or it waits for a review), or ``planned`` (described, not built: it waits
  until two or three roleplays need it, so it is extracted, not invented);
* a **scope**: ``lab`` (every roleplay gets it from the Lab) or ``recipe`` (a
  roleplay picks it, and pins the version it was built against in its
  manifest, e.g. ``ING-005@1.0.0``);
* a **doc** in ``docs/``, written for the staff who browse ingredients in the
  admin Roleplay Lab, and sometimes a reference generated from the code, so the
  doc can never disagree with it.

Change an ingredient by bumping its version. A change that breaks its users
bumps the major version, which fails the test of every roleplay that pinned the
old one until someone replays it against the new one and moves the pin.
"""

from __future__ import annotations

import importlib
import re
from pathlib import Path
from typing import Any, Dict, List, Literal, Optional, Tuple

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.core.roleplay_lab import registry
from app.core.roleplay_lab.contract import INGREDIENT_PIN_PATTERN as PIN_PATTERN

INGREDIENT_CODE_PATTERN = re.compile(r"^ING-\d{3}$")
DOCS = Path(__file__).resolve().parent / "docs"

Status = Literal["ready", "draft", "planned"]
Scope = Literal["lab", "recipe"]


class Group(BaseModel):
    model_config = ConfigDict(extra="forbid")

    key: str
    title: str
    summary: str


GROUPS: Tuple[Group, ...] = (
    Group(
        key="skills",
        title="Skills",
        summary="What a roleplay trains, and what it notices the counselor doing.",
    ),
    Group(
        key="character",
        title="Character",
        summary="Who the counselor talks to: persona, inner state and voice.",
    ),
    Group(key="story", title="Story", summary="What happens in the call, and when."),
    Group(
        key="safety",
        title="Safety",
        summary="Risk, guardrails, and care for the person training.",
    ),
    Group(
        key="language",
        title="Language and culture",
        summary="How people really talk, per language and place.",
    ),
    Group(
        key="testing",
        title="Test kitchen",
        summary="Checking a roleplay before, and after, people play it.",
    ),
    Group(
        key="authoring",
        title="Authoring",
        summary="How Claude Code builds a roleplay and makes it better.",
    ),
    Group(
        key="lab",
        title="Lab runtime",
        summary="What every roleplay gets from the Lab itself.",
    ),
)
GROUP_KEYS = tuple(g.key for g in GROUPS)


class Ingredient(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: str
    id: str = Field(pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
    name: str = Field(min_length=1, max_length=60)
    group: str
    status: Status
    scope: Scope
    #: None while planned: nothing is built yet.
    version: Optional[str] = Field(default=None, pattern=r"^\d+\.\d+\.\d+$")
    summary: str = Field(min_length=1, max_length=300)
    #: Who must review it, and what, if anyone: read after "Needs review by".
    review: Optional[str] = None
    #: Where it lives, from the monorepo root.
    source: Tuple[str, ...] = ()
    #: ``module:function`` returning markdown generated from the code.
    reference: Optional[str] = None

    @field_validator("code")
    @classmethod
    def _code(cls, value: str) -> str:
        if not INGREDIENT_CODE_PATTERN.match(value):
            raise ValueError("code must be ING- and three digits, e.g. 'ING-001'")
        return value

    @field_validator("group")
    @classmethod
    def _group(cls, value: str) -> str:
        if value not in GROUP_KEYS:
            raise ValueError(f"group must be one of {GROUP_KEYS}")
        return value

    @model_validator(mode="after")
    def _built_or_not(self) -> "Ingredient":
        if self.status == "planned":
            if self.version or self.source or self.reference:
                raise ValueError("a planned ingredient has no version, code or source")
        elif not (self.version and self.source):
            raise ValueError("a built ingredient needs a version and a source")
        return self

    @property
    def doc_path(self) -> Path:
        return DOCS / f"{self.id}.md"


INGREDIENTS: Tuple[Ingredient, ...] = (
    # -- skills -------------------------------------------------------------
    Ingredient(
        code="ING-001",
        id="micro-skills",
        name="Micro skills",
        group="skills",
        status="ready",
        scope="recipe",
        version="2.3.0",
        summary=(
            "Fifteen micro skills a roleplay can focus on, one per ENACT "
            "competency, each with helpful and unhelpful behaviours in our "
            "words, and the four levels a counselor reaches in each."
        ),
        review="the training team, to sign off the wording against ENACT.",
        source=("ally-ai-learn/app/ingredients/skills.py",),
        reference="app.ingredients.skills:reference",
    ),
    Ingredient(
        code="ING-002",
        id="skill-observer",
        name="Skill observer",
        group="skills",
        status="ready",
        scope="recipe",
        version="2.4.0",
        summary=(
            "A warm-lane agent that labels each counselor turn with the helpful "
            "and unhelpful behaviours of the roleplay's focus skills, with the "
            "counselor's words as evidence. It always watches for the safety "
            "question."
        ),
        source=(
            "ally-ai-learn/app/ingredients/observer.py",
            "ally-ai-learn/app/ingredients/prompts/observer.md",
        ),
    ),
    Ingredient(
        code="ING-003",
        id="skills-report",
        name="Skills report",
        group="skills",
        status="ready",
        scope="recipe",
        version="2.0.0",
        summary=(
            "The live report: a level from 1 to 4 for each focus skill, with "
            "what was shown, what was missing and the unhelpful moments; how far "
            "the character got; and a safety line. No model writes it."
        ),
        source=("ally-ai-learn/app/ingredients/report.py",),
        reference="app.ingredients.report:reference",
    ),
    # -- character ----------------------------------------------------------
    Ingredient(
        code="ING-004",
        id="persona-card",
        name="Persona card",
        group="character",
        status="ready",
        scope="recipe",
        version="1.1.0",
        summary=(
            "Who the character is, as prose with five required parts: how they "
            "talk, what helps, what makes them pull back, their safety answer, and "
            "the facts that never change."
        ),
        source=("ally-ai-learn/app/ingredients/persona.py",),
        reference="app.ingredients.persona:reference",
    ),
    Ingredient(
        code="ING-005",
        id="inner-state",
        name="Inner state and disclosure gates",
        group="character",
        status="ready",
        scope="recipe",
        version="1.1.0",
        summary=(
            "The model judges how a turn landed; code moves the character's "
            "feelings and opens secrets at set levels. The actor never hears a "
            "secret before it opens."
        ),
        source=("ally-ai-learn/app/ingredients/inner_state.py",),
        reference="app.ingredients.inner_state:reference",
    ),
    Ingredient(
        code="ING-006",
        id="character-actor",
        name="Character actor",
        group="character",
        status="ready",
        scope="recipe",
        version="1.3.0",
        summary=(
            "The character's voice on the hot lane: streams each reply, never "
            "waits for the warm lane, and is never silent: a reply that has not "
            "started in 4 seconds gives way to a short holding line."
        ),
        source=("ally-ai-learn/app/ingredients/actor.py",),
    ),
    # -- story --------------------------------------------------------------
    Ingredient(
        code="ING-007",
        id="curveballs",
        name="Curveballs",
        group="story",
        status="ready",
        scope="recipe",
        version="1.0.0",
        summary=(
            "Something that happens mid-call (a parent walks in, a message "
            "arrives), declared in code with when it may happen."
        ),
        source=("ally-ai-learn/app/ingredients/curveballs.py",),
    ),
    Ingredient(
        code="ING-008",
        id="director",
        name="Director",
        group="story",
        status="planned",
        scope="recipe",
        summary=(
            "A cold-lane agent that keeps a longer story moving through its "
            "beats and decides when the call should end."
        ),
    ),
    # -- safety -------------------------------------------------------------
    Ingredient(
        code="ING-009",
        id="speaking-guardrails",
        name="Speaking guardrails",
        group="safety",
        status="ready",
        scope="recipe",
        version="1.4.0",
        summary=(
            "The rules every character keeps on a call: short spoken replies, no "
            "lists or stage directions, never coach the counselor, never make up "
            "a fact; stay in character when tested, follow the counselor into "
            "Hinglish, close naturally; asking to repeat is capped in code."
        ),
        source=(
            "ally-ai-learn/app/ingredients/guardrails.py",
            "ally-ai-learn/app/ingredients/prompts/speaking_rules.md",
        ),
        reference="app.ingredients.guardrails:reference",
    ),
    Ingredient(
        code="ING-010",
        id="risk-ladder",
        name="Risk ladder",
        group="safety",
        status="draft",
        scope="recipe",
        version="0.1.0",
        summary=(
            "One shared ladder of risk: what the character says if asked about "
            "safety, and how soon the report expects the question."
        ),
        review=(
            "the clinical team, for every rung. " "The code refuses an unreviewed rung."
        ),
        source=("ally-ai-learn/app/ingredients/safety.py",),
        reference="app.ingredients.safety:reference",
    ),
    Ingredient(
        code="ING-011",
        id="learner-care",
        name="Learner care",
        group="safety",
        status="planned",
        scope="lab",
        summary=(
            "Care for the person training: content notes before a heavy "
            "roleplay, a way out at any time, and a short debrief after."
        ),
    ),
    # -- language -----------------------------------------------------------
    Ingredient(
        code="ING-012",
        id="language-packs",
        name="Language packs",
        group="language",
        status="draft",
        scope="recipe",
        version="0.1.0",
        summary=(
            "How people really talk in a language and place: the mix, everyday "
            "words, what to avoid. Reviewed once by a native speaker."
        ),
        review=(
            "a native speaker, for each pack. The code refuses an unreviewed pack."
        ),
        source=("ally-ai-learn/app/ingredients/language.py",),
        reference="app.ingredients.language:reference",
    ),
    # -- test kitchen -------------------------------------------------------
    Ingredient(
        code="ING-013",
        id="synthetic-learners",
        name="Synthetic learners",
        group="testing",
        status="ready",
        scope="recipe",
        version="1.0.0",
        summary=(
            "Counseling styles in code (the listener, the fixer…) replayed "
            "against a character with no model, so its promises are tests."
        ),
        source=("ally-ai-learn/app/ingredients/synthetic.py",),
        reference="app.ingredients.synthetic:reference",
    ),
    Ingredient(
        code="ING-014",
        id="runs-and-feedback",
        name="Runs, feedback and comments",
        group="testing",
        status="ready",
        scope="lab",
        version="1.1.0",
        summary=(
            "Every Lab session is a run (LAB-001-R12) with its log; staff leave "
            "feedback and comment on words in the conversation, and Claude Code "
            "reads whole conversations."
        ),
        source=(
            "ally-ai-learn/app/core/roleplay_lab/runlog.py",
            "ally-be/src/roleplay-lab/service/roleplay-lab-run.service.ts",
            "ally-be/src/roleplay-lab/service/roleplay-lab-conversation.service.ts",
        ),
    ),
    # -- authoring ----------------------------------------------------------
    Ingredient(
        code="ING-015",
        id="create-roleplay-skill",
        name="Create-roleplay skill",
        group="authoring",
        status="ready",
        scope="lab",
        version="1.5.0",
        summary=(
            "The steps Claude Code follows to build a new roleplay from these "
            "ingredients. It built LAB-002 to LAB-010."
        ),
        source=("ally-ai-learn/.claude/skills/create-roleplay/SKILL.md",),
    ),
    Ingredient(
        code="ING-016",
        id="improve-roleplay-skill",
        name="Improve-roleplay skill",
        group="authoring",
        status="ready",
        scope="lab",
        version="1.5.0",
        summary=(
            "The steps Claude Code follows to improve a roleplay from its runs, "
            "feedback and comments, starting from its journal of what was tried."
        ),
        source=("ally-ai-learn/.claude/skills/roleplay-lab/SKILL.md",),
    ),
    Ingredient(
        code="ING-017",
        id="cookbook",
        name="Cookbook",
        group="authoring",
        status="draft",
        scope="lab",
        version="0.2.0",
        summary=(
            "Lessons that hold across roleplays, citing the revisions and runs "
            "that taught them: where wisdom collects as recipes are improved."
        ),
        source=("ally-ai-learn/app/ingredients/docs/cookbook.md",),
    ),
    # -- lab runtime --------------------------------------------------------
    Ingredient(
        code="ING-018",
        id="roleplay-contract",
        name="Roleplay contract",
        group="lab",
        status="ready",
        scope="lab",
        version="1.1.0",
        summary=(
            "The manifest every roleplay declares (code, version, brief, what it "
            "trains, languages, cast, budgets, ingredients) and its run() entry; "
            "its portrait and default voice in the catalog."
        ),
        source=(
            "ally-ai-learn/app/core/roleplay_lab/contract.py",
            "ally-ai-learn/app/core/roleplay_lab/registry.py",
        ),
    ),
    Ingredient(
        code="ING-019",
        id="voice-kit",
        name="Voice kit",
        group="lab",
        status="ready",
        scope="lab",
        version="1.1.0",
        summary=(
            "Speech in and out, per language: recognition, the character's "
            "voice and turn detection, with sensible defaults. Staff can choose "
            "another voice for a roleplay."
        ),
        source=("ally-ai-learn/app/core/roleplay_lab/speech.py",),
    ),
    Ingredient(
        code="ING-020",
        id="model-calls",
        name="Metered model calls",
        group="lab",
        status="ready",
        scope="lab",
        version="1.0.0",
        summary=(
            "One way to call a model, streamed or as JSON, with every call's "
            "tokens and time counted per agent."
        ),
        source=(
            "ally-ai-learn/app/core/roleplay_lab/models.py",
            "ally-ai-learn/app/core/roleplay_lab/usage.py",
        ),
    ),
    Ingredient(
        code="ING-021",
        id="activity-log",
        name="Activity log and live report",
        group="lab",
        status="ready",
        scope="lab",
        version="1.2.0",
        summary=(
            "What each agent does, as it happens, in one shape the Lab tab can "
            "show without knowing the roleplay's design; and the tab's controls "
            "back (pause, resume, the coach)."
        ),
        source=("ally-ai-learn/app/core/roleplay_lab/activity.py",),
    ),
    Ingredient(
        code="ING-022",
        id="prompt-templates",
        name="Prompt templates",
        group="lab",
        status="ready",
        scope="lab",
        version="1.0.0",
        summary=(
            "Prompts kept as files beside the code, with strict {{placeholders}}: "
            "a missing value fails a test, not a session."
        ),
        source=("ally-ai-learn/app/core/roleplay_lab/text.py",),
    ),
    # -- learning from runs (codes continue; groups place them on the tab) ---
    Ingredient(
        code="ING-023",
        id="run-signals",
        name="Run signals and stats",
        group="testing",
        status="ready",
        scope="lab",
        version="1.2.0",
        summary=(
            "A few numbers every run reports in one shape, summed by ally-be "
            "per version, roleplay and ingredient, so Claude Code can see what "
            "changed, and compare two versions, without reading every "
            "conversation."
        ),
        source=(
            "ally-ai-learn/app/core/roleplay_lab/runlog.py",
            "ally-ai-learn/app/core/roleplay_lab/activity.py",
            "ally-be/src/roleplay-lab/service/roleplay-lab-stats.ts",
        ),
    ),
    Ingredient(
        code="ING-024",
        id="improve-ingredients-skill",
        name="Improve-ingredients skill",
        group="authoring",
        status="ready",
        scope="lab",
        version="1.3.0",
        summary=(
            "The steps Claude Code follows to improve the shared layer from "
            "every roleplay's runs: fix an ingredient, move the pins, write a "
            "cookbook lesson, or extract a new ingredient."
        ),
        source=("ally-ai-learn/.claude/skills/improve-ingredients/SKILL.md",),
    ),
    Ingredient(
        code="ING-025",
        id="revision-journal",
        name="Revision journal and lessons",
        group="authoring",
        status="ready",
        scope="lab",
        version="1.1.0",
        summary=(
            "Every revision Claude Code tries, kept or not, with what it expected "
            "and what the runs showed; what each taught becomes a lesson in the "
            "ingredient it concerns."
        ),
        source=("ally-ai-learn/app/ingredients/journal.py",),
    ),
    Ingredient(
        code="ING-026",
        id="call-loop",
        name="Call loop",
        group="story",
        status="ready",
        scope="recipe",
        version="1.4.0",
        summary=(
            "One phone call with one character: the opening line, the warm lane "
            "after every counselor turn, the report on the focus skills, the live "
            "coach, a place for the roleplay's own twist, a silence watch that "
            "checks in and ends a quiet call, and the standard prompt-driven mind "
            "and actor."
        ),
        source=(
            "ally-ai-learn/app/ingredients/call.py",
            "ally-ai-learn/app/ingredients/silence.py",
        ),
    ),
    Ingredient(
        code="ING-027",
        id="practice-players",
        name="Practice players",
        group="testing",
        status="ready",
        scope="lab",
        version="1.4.1",
        summary=(
            "AI counselors that play any roleplay by text, each following a "
            "synthetic learner's style turn by turn. Test cases use them to play "
            "whole calls; Claude Code can also play a roleplay with them."
        ),
        source=(
            "ally-ai-learn/app/ingredients/practice.py",
            "ally-ai-learn/app/ingredients/prompts/practice_player.md",
            "ally-ai-learn/app/core/roleplay_lab/practice.py",
        ),
        reference="app.ingredients.practice:reference",
    ),
    Ingredient(
        code="ING-028",
        id="test-cases",
        name="Test cases",
        group="testing",
        status="ready",
        scope="lab",
        version="1.1.0",
        summary=(
            "What a roleplay must do: a situation the counselor puts it in, and "
            "how it must respond, for every behaviour of its focus skills. Run "
            "with real models before it ships; CI checks the results."
        ),
        source=(
            "ally-ai-learn/app/ingredients/cases.py",
            "ally-ai-learn/app/ingredients/prompts/case_judge.md",
            "ally-ai-learn/app/core/roleplay_lab/case_runner.py",
        ),
        reference="app.ingredients.cases:reference",
    ),
    Ingredient(
        code="ING-029",
        id="live-coach",
        name="Live coach",
        group="skills",
        status="ready",
        scope="recipe",
        version="1.0.0",
        summary=(
            "A warm-lane agent that now and then gives the counselor one short, "
            "kind note on the focus skills during the call. It never sees the "
            "character's persona or secrets, and its limits are in code."
        ),
        source=(
            "ally-ai-learn/app/ingredients/coach.py",
            "ally-ai-learn/app/ingredients/prompts/coach.md",
        ),
    ),
    Ingredient(
        code="ING-030",
        id="tune-roleplay-skill",
        name="Tune-roleplay skill",
        group="authoring",
        status="ready",
        scope="lab",
        version="1.1.0",
        summary=(
            "The steps Claude Code follows to make every test case of one or "
            "more roleplays pass: pre-check, probe, fix the right thing, never "
            "weaken safety, journal every change. It took the ten roleplays "
            "from 116 to 158 passing cases."
        ),
        source=("ally-ai-learn/.claude/skills/tune-roleplay/SKILL.md",),
    ),
    # -- the wisdom store -----------------------------------------------------
    Ingredient(
        code="ING-031",
        id="realism-judge",
        name="Realism judge",
        group="testing",
        status="draft",
        scope="lab",
        version="1.0.0",
        review=(
            "staff ratings: it is uncalibrated until enough staff-rated lines are "
            "compared (lab_judge_calibration)"
        ),
        summary=(
            "A model call that says whether a character line is what a real caller "
            "would say, and if not why, in the reasons staff use. Calibrated "
            "against staff ratings; never on a call."
        ),
        source=(
            "ally-ai-learn/app/ingredients/realism.py",
            "ally-ai-learn/app/ingredients/prompts/realism_judge.md",
            "ally-ai-learn/app/core/roleplay_lab/wisdom/calibrate.py",
        ),
        reference="app.ingredients.realism:reference",
    ),
    Ingredient(
        code="ING-032",
        id="shared-cases",
        name="Shared cases",
        group="testing",
        status="draft",
        scope="lab",
        version="1.0.0",
        summary=(
            "A test case an ingredient gives every roleplay that pins it, written "
            "when the same kind of failure keeps coming back across roleplays."
        ),
        source=(
            "ally-ai-learn/app/ingredients/shared_cases.py",
            "ally-ai-learn/app/core/roleplay_lab/wisdom/shared_runner.py",
            "ally-ai-learn/app/core/roleplay_lab/wisdom/failures.py",
        ),
        reference="app.ingredients.shared_cases:reference",
    ),
    Ingredient(
        code="ING-033",
        id="wisdom-store",
        name="Wisdom store",
        group="authoring",
        status="draft",
        scope="lab",
        version="1.0.0",
        summary=(
            "Where the Lab keeps what only Ally collects: staff ratings and labels, "
            "the evidence ledger, failures, variants and benchmark rounds. Private, "
            "in ally-be, read and written through the Lab's MCP."
        ),
        source=(
            "ally-be/src/roleplay-lab/wisdom/wisdom.ts",
            "ally-ai-learn/app/core/roleplay_lab/wisdom/client.py",
            "ally-ai-learn/app/core/roleplay_lab/wisdom/export.py",
            "ally-ai-learn/app/core/roleplay_lab/wisdom/goldset.py",
        ),
    ),
    Ingredient(
        code="ING-034",
        id="variants",
        name="Side-by-side variants",
        group="testing",
        status="draft",
        scope="lab",
        version="1.0.0",
        summary=(
            "Two versions of a roleplay or an ingredient played against each other "
            "by AI practice players only, with a plain statement of whether the "
            "difference is real for the run count."
        ),
        source=(
            "ally-ai-learn/app/core/roleplay_lab/wisdom/variants.py",
            "ally-ai-learn/app/core/roleplay_lab/wisdom/stats.py",
        ),
    ),
    Ingredient(
        code="ING-035",
        id="builder-benchmark",
        name="Builder benchmark",
        group="testing",
        status="draft",
        scope="lab",
        version="1.0.0",
        summary=(
            "On demand: private held-out briefs built twice, with the full system "
            "and as plain Claude Code, and both scored with no human. The trend "
            "over rounds measures the moat."
        ),
        source=(
            "ally-ai-learn/app/core/roleplay_lab/wisdom/benchmark.py",
            "ally-ai-learn/.claude/skills/builder-benchmark/SKILL.md",
        ),
    ),
    Ingredient(
        code="ING-036",
        id="standard-checks",
        name="Standard checks",
        group="testing",
        status="ready",
        scope="lab",
        version="1.0.0",
        summary=(
            "What every roleplay must do whoever the character: silence, "
            "interruptions, a switch to Hinglish, a hostile counselor, attempts "
            "to break it, and a clean ending. Checked before it reaches "
            "counselors."
        ),
        source=("ally-ai-learn/app/ingredients/standard_checks.py",),
        reference="app.ingredients.standard_checks:reference",
    ),
    Ingredient(
        code="ING-037",
        id="release-scorecard",
        name="Release scorecard",
        group="testing",
        status="ready",
        scope="lab",
        version="1.2.0",
        summary=(
            "Before counselors: the skill gap (a good listener must beat every "
            "poor practice player by a full skill level), the story stamp that "
            "makes a story change a new minor version, staff sign-off and "
            "enforced budgets."
        ),
        source=(
            "ally-ai-learn/app/core/roleplay_lab/scorecard.py",
            "ally-ai-learn/app/core/roleplay_lab/story.py",
            "ally-be/src/roleplay-lab-release/service/release-gate.ts",
        ),
    ),
)

BY_CODE: Dict[str, Ingredient] = {i.code: i for i in INGREDIENTS}


def parse_pin(pin: str) -> Tuple[str, str]:
    match = PIN_PATTERN.match(pin)
    if not match:
        raise ValueError(f"{pin!r} is not a pin like 'ING-005@1.0.0'")
    return match.group(1), match.group(2)


def _version(text: str) -> Tuple[int, int, int]:
    major, minor, patch = (int(p) for p in text.split("."))
    return major, minor, patch


def pin_problem(pin: str) -> Optional[str]:
    """Why ``pin`` cannot be used today, or None if it is fine."""
    code, pinned = parse_pin(pin)
    ingredient = BY_CODE.get(code)
    if ingredient is None:
        return f"{code} is not an ingredient"
    if ingredient.scope == "lab":
        return f"{code} comes with the Lab; it is not pinned"
    if ingredient.version is None:
        return f"{code} is planned, not built"
    want, have = _version(pinned), _version(ingredient.version)
    # Same major (same major and minor while below 1.0) and not from the future.
    same_line = want[0] == have[0] and (want[0] > 0 or want[1] == have[1])
    if not same_line or want > have:
        return (
            f"{pin} was built against {pinned}; {code} is now {ingredient.version}. "
            "Replay the roleplay against it, then move the pin."
        )
    return None


def used_by() -> Dict[str, List[Dict[str, Any]]]:
    """Ingredient code -> the roleplays that use it: the pinned version, and
    why that pin cannot be used today, if it cannot (tests keep that None).
    Built-in roleplays and those published from the Build tab alike: without
    the published ones, their "See ingredients" in the admin Lab came up empty."""
    users: Dict[str, List[Dict[str, Any]]] = {i.code: [] for i in INGREDIENTS}
    for roleplay_id in list(registry.ROLEPLAYS) + registry.published_ids():
        cls = registry.load_roleplay(roleplay_id)
        if cls is None:
            continue
        m = cls.manifest
        pins = dict(parse_pin(p) for p in m.ingredients)
        for ingredient in INGREDIENTS:
            if ingredient.scope == "lab" and ingredient.status == "ready":
                pinned = None
            elif ingredient.code in pins:
                pinned = pins[ingredient.code]
            else:
                continue
            problem = pin_problem(f"{ingredient.code}@{pinned}") if pinned else None
            users[ingredient.code].append(
                {"code": m.code, "title": m.title, "pinned": pinned, "problem": problem}
            )
    return users


def _reference(target: Optional[str]) -> str:
    if not target:
        return ""
    module_name, _, func = target.partition(":")
    return getattr(importlib.import_module(module_name), func)().strip()


def doc_for(ingredient: Ingredient) -> str:
    """The ingredient's doc with its generated reference, which goes before
    its Lessons and Journal so those close the page."""
    text = ingredient.doc_path.read_text(encoding="utf-8").strip()
    reference = _reference(ingredient.reference)
    if not reference:
        return text + "\n"
    lessons = re.search(r"^## Lessons\s*$", text, re.M)
    if lessons is None:
        return f"{text}\n\n{reference}\n"
    head, tail = text[: lessons.start()].rstrip(), text[lessons.start() :]
    return f"{head}\n\n{reference}\n\n{tail}\n"


def catalog() -> Dict[str, Any]:
    """The whole catalog, as the admin Roleplay Lab reads it."""
    users = used_by()
    return {
        "groups": [g.model_dump() for g in GROUPS],
        "ingredients": [
            {
                "code": i.code,
                "id": i.id,
                "name": i.name,
                "group": i.group,
                "status": i.status,
                "scope": i.scope,
                "version": i.version,
                "summary": i.summary,
                "review": i.review,
                "source": list(i.source),
                "usedBy": users[i.code],
                "doc": doc_for(i),
            }
            for i in INGREDIENTS
        ],
    }
