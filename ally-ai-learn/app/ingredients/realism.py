"""ING-031 Realism judge: would a real caller say this line?

One model call reads a call (or the call up to one line) and says, for each of
the character's lines it is asked about, whether a real person in that
situation would say it, and if not, why, in the reasons staff use when they
rate a line in the Lab's run review (invented detail, too polished, out of
character, opened up too fast, repetitive, other).

It is what lets variants (ING-034) and the builder benchmark (ING-035) run
with no human: they score a roleplay's realism as the share of its lines the
judge calls real. It is **calibrated against staff ratings**: the
``calibrate`` command (``python -m app.core.roleplay_lab.wisdom.calibrate``)
runs it on lines staff rated, stores its verdicts in ally-be's wisdom store,
and reads back its agreement with staff. Until enough lines are compared the
store reports it as *uncalibrated*, and its numbers are a rough guide.

Never on a call path: it runs in Claude Code's tools only (``LLMTask.
ROLEPLAY_LAB_REALISM``). Latency is the product, so nothing here touches a
live call.
"""

from __future__ import annotations

import hashlib
from dataclasses import dataclass
from typing import Any, List, Literal, Optional, Sequence, Tuple

from langchain_core.messages import HumanMessage, SystemMessage
from pydantic import BaseModel, Field

from app.core.roleplay_lab.text import load_text, render

CODE = "ING-031"
#: The judge reads closely; the same model as the case judge.
MODEL = "gpt-5.4-mini"
PROMPT = load_text(__file__, "prompts/realism_judge.md")
#: The reasons a line is not real: the same as staff ratings in the Lab.
REASONS = (
    "invented_detail",
    "too_polished",
    "out_of_character",
    "opened_too_fast",
    "repetitive",
    "other",
)
#: Lines judged in one call, at most: a long call is judged in slices.
LINES_PER_CALL = 40
LINE_CHARS = 1200


def judge_version(model: str = MODEL) -> str:
    """The prompt and model, so a calibration is tied to what was judged."""
    digest = hashlib.sha256(PROMPT.encode()).hexdigest()[:10]
    return f"realism-{digest}-{model}"


class _LineVerdict(BaseModel):
    n: int
    real: bool
    reason: str = ""
    why: str = Field(default="", max_length=400)


class _Verdicts(BaseModel):
    lines: List[_LineVerdict] = Field(default_factory=list)


@dataclass(frozen=True)
class LineVerdict:
    #: The line's index in the lines given (0-based).
    index: int
    real: bool
    #: One of REASONS when not real; "" when real.
    reason: str
    why: str


Speaker = Literal["counselor", "character"]


def numbered(lines: Sequence[Tuple[str, str]], character: str = "Caller") -> str:
    return "\n".join(
        f"{i + 1}. {'Counselor' if who == 'counselor' else character}: "
        f"{text[:LINE_CHARS]}"
        for i, (who, text) in enumerate(lines)
    )


def messages(
    lines: Sequence[Tuple[str, str]], *, about: str, judge: Sequence[int]
) -> List[Any]:
    """The judge's prompt: the call, and which lines (0-based) to judge."""
    text = render(
        PROMPT,
        about=about or "a person who called a helpline",
        call=numbered(lines),
        judge_lines=", ".join(str(i + 1) for i in judge),
    )
    return [SystemMessage(content=text), HumanMessage(content="Judge these lines.")]


def _clean(raw: Optional[_Verdicts], judge: Sequence[int]) -> List[LineVerdict]:
    """One verdict per asked line; a line the model skipped counts as real
    (the judge only calls a line not real when it can say why)."""
    asked = set(judge)
    found = {}
    for item in raw.lines if raw else []:
        index = item.n - 1
        if index not in asked or index in found:
            continue
        reason = (
            item.reason
            if item.reason in REASONS
            else ("other" if not item.real else "")
        )
        found[index] = LineVerdict(
            index=index,
            real=item.real,
            reason="" if item.real else reason,
            why=item.why.strip()[:400],
        )
    return [found.get(i) or LineVerdict(i, True, "", "") for i in judge]


async def judge_lines(
    model: Any,
    lines: Sequence[Tuple[str, str]],
    *,
    about: str,
    only: Optional[Sequence[int]] = None,
) -> Optional[List[LineVerdict]]:
    """Verdicts on the character's lines (or the indices in ``only``), in
    order. None when the judge could not answer (asked twice)."""
    judge = (
        list(only)
        if only is not None
        else [i for i, (who, _) in enumerate(lines) if who != "counselor"]
    )
    if not judge:
        return []
    verdicts: List[LineVerdict] = []
    for start in range(0, len(judge), LINES_PER_CALL):
        part = judge[start : start + LINES_PER_CALL]
        # The call up to the last line judged: what came after cannot excuse it.
        context = list(lines[: part[-1] + 1])
        answer = None
        for _ in range(2):
            answer = await model.structured(
                _Verdicts, messages(context, about=about, judge=part)
            )
            if answer is not None:
                break
        if answer is None:
            return None
        verdicts += _clean(answer, part)
    return verdicts


def realism_share(verdicts: Sequence[LineVerdict]) -> Optional[float]:
    """The share of judged lines that are real, or None with none."""
    if not verdicts:
        return None
    return sum(v.real for v in verdicts) / len(verdicts)


def reference() -> str:
    return "\n".join(
        [
            "## Reasons a line is not real",
            "",
            "| Reason | When the judge uses it |",
            "|---|---|",
            "| `invented_detail` | A fact the call does not support |",
            "| `too_polished` | Sounds written, therapeutic or like an assistant |",
            "| `out_of_character` | Not this person's voice, or contradicts them |",
            "| `opened_too_fast` | Gives away too much, too soon |",
            "| `repetitive` | Nearly repeats an earlier line |",
            "| `other` | Anything else no real caller would say |",
            "",
            f"Model: `{MODEL}`, temperature 0. Version: `{judge_version()}`.",
        ]
    )
