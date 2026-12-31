"""What the model is asked to return for each Storypot job.

These are answers, not commands: ally-be reads them as data, decides every field of the
storyboard itself and checks the result before anything is saved or drawn.
"""

from typing import List, Literal, Optional

from pydantic import BaseModel, Field

SceneType = Literal[
    "bigNumber",
    "oneCharacter",
    "twoCharacters",
    "list",
    "quote",
    "image",
    "calendar",
    "callToAction",
]


class CharacterPlan(BaseModel):
    kind: Literal["child", "adult"] = "adult"
    expression: Literal["calm", "smile", "laugh", "surprised"] = "smile"
    holds: Literal["book", "none"] = "none"


class ScenePlan(BaseModel):
    """How one scene looks. Which fields matter depends on `type`."""

    sentences: List[int] = Field(
        ..., description="Numbers of the script sentences this scene speaks, in order."
    )
    type: SceneType
    caption: str = Field("", description="Short line at the bottom, 2 to 6 words.")
    value: Optional[str] = Field(None, description="bigNumber: the number, as digits.")
    unit: Optional[str] = Field(None, description="bigNumber: the word after it.")
    icon: Optional[Literal["clock", "none"]] = None
    character: Optional[CharacterPlan] = None
    left: Optional[CharacterPlan] = None
    right: Optional[CharacterPlan] = None
    title: Optional[str] = Field(None, description="list: its heading.")
    items: Optional[List[str]] = Field(None, description="list: 2 to 4 short items.")
    text: Optional[str] = Field(None, description="quote: the quoted words.")
    attribution: Optional[str] = None
    image_id: Optional[str] = Field(None, description="image: an id from the list.")
    alt: Optional[str] = None
    headline: Optional[str] = None
    day: Optional[str] = Field(None, description="calendar: MON, TUE … SUN.")
    action: Optional[str] = Field(None, description="callToAction: 1 to 4 words.")
    detail: Optional[str] = None


class WordingSuggestion(BaseModel):
    sentence: int = Field(..., description="Number of the sentence to change.")
    after: str = Field(..., description="The whole sentence as you would word it.")
    reason: str = Field(..., description="Why, in one short plain sentence.")


class ScenePlans(BaseModel):
    scenes: List[ScenePlan]
    suggestions: List[WordingSuggestion] = Field(default_factory=list)


# ---- Checking a video before approval (facts and safety) ----


class FoundClaim(BaseModel):
    line: int = Field(..., description="Number of the line the claim is in.")
    text: str = Field(..., description="The claim, quoted exactly from that line.")
    supported_by: Optional[int] = Field(
        None, description="Number of the fact that supports it, or null if none does."
    )


class SafetyFlag(BaseModel):
    line: int = Field(..., description="Number of the line with the problem.")
    problem: str = Field(..., description="What is wrong, in one short plain sentence.")
    blocks: bool = Field(
        ..., description="True if the video must not go out until this is fixed."
    )


class CheckResult(BaseModel):
    claims: List[FoundClaim] = Field(default_factory=list)
    safety: List[SafetyFlag] = Field(default_factory=list)
    topics: List[Literal["health", "mental_health", "children"]] = Field(
        default_factory=list
    )


# ---- Captions for sharing ----

Platform = Literal["instagram", "facebook", "linkedin"]


class PlatformCaption(BaseModel):
    platform: Platform
    text: str


class ShareCaptions(BaseModel):
    captions: List[PlatformCaption] = Field(default_factory=list)


# ---- Writing a script from an idea or a template ----


class WrittenSentence(BaseModel):
    text: str = Field(..., description="One sentence of the script.")
    facts: List[int] = Field(
        default_factory=list,
        description="Numbers of the facts this sentence relies on. Empty if none.",
    )


class ScriptDraft(BaseModel):
    questions: List[str] = Field(
        default_factory=list,
        description="At most three things only the organisation can tell you.",
    )
    title: str = ""
    sentences: List[WrittenSentence] = Field(default_factory=list)
    scenes: List[ScenePlan] = Field(default_factory=list)


# ---- Changing a storyboard by chat ----


class SceneLook(BaseModel):
    """How a scene should look after a change. Leave a field out to keep it as it is."""

    type: Optional[SceneType] = None
    caption: Optional[str] = None
    value: Optional[str] = None
    unit: Optional[str] = None
    icon: Optional[Literal["clock", "none"]] = None
    character: Optional[CharacterPlan] = None
    left: Optional[CharacterPlan] = None
    right: Optional[CharacterPlan] = None
    title: Optional[str] = None
    items: Optional[List[str]] = None
    text: Optional[str] = None
    attribution: Optional[str] = None
    image_id: Optional[str] = None
    alt: Optional[str] = None
    headline: Optional[str] = None
    day: Optional[str] = None
    action: Optional[str] = None
    detail: Optional[str] = None


class SceneChange(BaseModel):
    op: Literal["update", "add", "remove", "move"]
    scene: int = Field(
        ...,
        description=(
            "The scene's number. For add: the new scene goes after this one "
            "(0 puts it first)."
        ),
    )
    to: Optional[int] = Field(None, description="move: the position it moves to.")
    narration: Optional[str] = Field(
        None, description="New spoken words. Leave out to keep the words as they are."
    )
    look: Optional[SceneLook] = None


class ChatChange(BaseModel):
    reply: str = Field(..., description="One or two plain sentences to the person.")
    changes: List[SceneChange] = Field(default_factory=list)
