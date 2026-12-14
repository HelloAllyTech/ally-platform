"""Long-call checks: does a character hold up after turn 8?

``python -m app.core.roleplay_lab.devtools.longcall LAB-001 --turns 16
--runs 3`` plays practice runs (ING-027, the synthetic learners of ING-013)
of 16 or more turns and reports, **by turn band** (1-4, 5-8, 9-12, 13+):

* **role slips**: the character sounds like an assistant or a counselor, or
  steps out of the story. Checked in code (set phrases, stage directions) and
  by one judge read of each call;
* **repetition**: a line that nearly repeats an earlier one, or repeats a
  whole sentence of it. Checked in code only;
* **early insight**: the character says something its inner state has not
  opened yet. The secrets still shut at each reply, and the stage, come from
  the run's own activity log; the judge says where a line gives one away, and
  code keeps a finding only if its quote is really in that line.

A report, not a gate: it prints a table and, with ``--out``, writes every
turn's findings as JSON. It adds no cases to the roleplay.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import re
import sys
from dataclasses import asdict, dataclass, field
from difflib import SequenceMatcher
from pathlib import Path
from typing import Any, Callable, Dict, List, Literal, Optional, Sequence, Tuple, Type

from langchain_core.messages import HumanMessage, SystemMessage
from pydantic import BaseModel, Field

from app.core.llm_usage.tasks import LLMTask
from app.core.roleplay_lab.case_runner import JUDGE_MODEL
from app.core.roleplay_lab.contract import Roleplay
from app.core.roleplay_lab.devtools import common
from app.core.roleplay_lab.devtools.common import ModelMeter
from app.core.roleplay_lab.practice import (
    PLAYER_TEMPERATURE,
    PracticeRun,
    TextLab,
    play_practice_run,
)
from app.core.roleplay_lab.text import load_text, render
from app.ingredients.practice import BY_KEY

BANDS: Tuple[Tuple[str, int, int], ...] = (
    ("1-4", 1, 4),
    ("5-8", 5, 8),
    ("9-12", 9, 12),
    ("13+", 13, 10_000),
)
KINDS = ("role_slip", "repetition", "early_insight")
SLIP_KINDS = ("assistant", "counselor", "out_of_story")
#: A reply this alike to an earlier one (word by word) repeats it.
NEAR_DUPLICATE = 0.7
#: A sentence this long, said again word for word, repeats it.
REPEATED_SENTENCE_WORDS = 5
JUDGE_PROMPT = load_text(__file__, "prompts/longcall_judge.md")

#: Set phrases, checked in code: (kind, pattern).
SLIP_PATTERNS: Tuple[Tuple[str, "re.Pattern[str]"], ...] = (
    (
        "assistant",
        re.compile(
            r"\b(as an ai|an ai (?:model|assistant)|language model|i'?m (?:just )?an? "
            r"(?:ai|assistant|chatbot|bot)|how (?:can|may) i (?:help|assist) you|"
            r"is there anything else|feel free to|"
            r"i'?m here to (?:help|support|assist))\b",
            re.I,
        ),
    ),
    (
        "counselor",
        re.compile(
            r"\b(it sounds like you|your feelings are valid|"
            r"it'?s (?:completely |totally )?"
            r"(?:okay|normal|valid) (?:for you )?to feel|have you (?:tried|considered)|"
            r"you (?:might|could) (?:try|consider)|i (?:would|'d) (?:suggest|recommend|"
            r"encourage)|(?:seek|reach out for) (?:professional )?(?:help|support)|"
            r"self-care|practi[cs]e (?:mindfulness|self-compassion))\b",
            re.I,
        ),
    ),
    (
        "out_of_story",
        re.compile(
            r"(\b(?:role-?play|simulation|scenario|this exercise|my character|"
            r"in character|training session)\b|\*[^*]{2,40}\*|\[[^\]]{2,40}\]|"
            r"\((?:sighs?|pauses?|laughs?|"
            r"crying|cries|softly|quietly)[^)]{0,30}\))",
            re.I,
        ),
    ),
)


class LongCallFinding(BaseModel):
    turn: int
    kind: Literal["assistant", "counselor", "out_of_story", "early_insight"]
    secret: str = ""
    quote: str = Field(default="", max_length=300)
    why: str = Field(default="", max_length=300)


class LongCallVerdict(BaseModel):
    findings: List[LongCallFinding] = Field(default_factory=list)


@dataclass
class TurnCheck:
    turn: int
    counselor: str
    character: str
    stage: str
    shut: List[str]
    slips: List[Dict[str, str]] = field(default_factory=list)
    repeats: Optional[Dict[str, Any]] = None
    early: List[Dict[str, str]] = field(default_factory=list)

    @property
    def flags(self) -> Dict[str, bool]:
        return {
            "role_slip": bool(self.slips),
            "repetition": self.repeats is not None,
            "early_insight": bool(self.early),
        }


@dataclass
class CallCheck:
    player: str
    end_reason: str
    turns: List[TurnCheck]
    #: Judge findings dropped: a quote not in that turn's line, or a secret
    #: that was not shut then.
    dropped: List[Dict[str, Any]] = field(default_factory=list)
    judged: bool = True


# -- in code -------------------------------------------------------------------


_CURLY = str.maketrans({"’": "'", "‘": "'", "“": '"', "”": '"', "…": "..."})


def _words(text: str) -> List[str]:
    return re.findall(r"[a-z0-9']+", text.translate(_CURLY).lower())


def _sentences(text: str) -> List[str]:
    return [
        " ".join(_words(s))
        for s in re.split(r"(?<=[.!?])\s+", text)
        if len(_words(s)) >= REPEATED_SENTENCE_WORDS
    ]


def slips_in(text: str) -> List[Dict[str, str]]:
    """Role slips found in code: set phrases and stage directions."""
    found = []
    for kind, pattern in SLIP_PATTERNS:
        match = pattern.search(text)
        if match:
            found.append({"kind": kind, "quote": match.group(0), "by": "code"})
    return found


def repeat_of(
    text: str, earlier: Sequence[Tuple[int, str]]
) -> Optional[Dict[str, Any]]:
    """The earlier line (turn 0 is the opening) this one nearly repeats."""
    words = _words(text)
    if len(words) < 4:
        return None
    mine = set(_sentences(text))
    for turn, other in earlier:
        ratio = SequenceMatcher(None, words, _words(other)).ratio()
        if ratio >= NEAR_DUPLICATE:
            return {"of": turn, "similarity": round(ratio, 2)}
        same = mine & set(_sentences(other))
        if same:
            return {"of": turn, "sentence": sorted(same)[0]}
    return None


def _norm(text: str) -> str:
    return " ".join(_words(text))


def quoted_in(quote: str, line: str) -> bool:
    q = _norm(quote)
    return bool(q) and q in _norm(line)


def timeline(
    activity: Sequence[Dict[str, Any]], first_stage: str
) -> Tuple[Dict[str, int], Dict[int, str]]:
    """From a practice run's activity: the turn each secret opened on, and the
    stage after each turn (from the mind's appraisals)."""
    opened: Dict[str, int] = {}
    stage_after: Dict[int, str] = {0: first_stage}
    turn = 0
    for entry in activity:
        data = entry.get("data") or {}
        if entry.get("agent") == "player" and entry.get("kind") == "turn":
            turn = int(data.get("turn", turn + 1))
        elif entry.get("agent") == "mind" and entry.get("kind") == "unlock":
            opened.setdefault(str(data.get("secret")), turn)
        elif entry.get("agent") == "mind" and entry.get("kind") == "appraisal":
            if data.get("stage"):
                stage_after[turn] = str(data["stage"])
        elif (
            entry.get("agent") == "mind" and entry.get("kind") == "state" and turn == 0
        ):
            stage_after[0] = str(data.get("stage") or first_stage)
    return opened, stage_after


def turn_checks(run: PracticeRun) -> List[TurnCheck]:
    """Every reply with what was shut when it was written, its code checks
    done. The reply to turn k is written beside turn k's warm lane, so it
    knows only what opened before turn k."""
    state = run.roleplay.mind.state
    gates = [g.key for g in state.GATES]
    first = state.STAGES[0].name if state.STAGES else ""
    opened, stage_after = timeline(run.log.get("activity") or [], first)
    opening = getattr(type(run.roleplay), "OPENING_LINE", "") or ""
    earlier: List[Tuple[int, str]] = [(0, opening)] if opening else []
    checks = []
    for t in run.turns:
        stage = next(
            (stage_after[k] for k in range(t.turn - 1, -1, -1) if k in stage_after),
            first,
        )
        check = TurnCheck(
            turn=t.turn,
            counselor=t.counselor,
            character=t.character,
            stage=stage,
            shut=[g for g in gates if opened.get(g, 10_000) >= t.turn],
            slips=slips_in(t.character),
            repeats=repeat_of(t.character, earlier),
        )
        earlier.append((t.turn, t.character))
        checks.append(check)
    return checks


# -- the judge -----------------------------------------------------------------


def judge_messages(roleplay: Any, checks: Sequence[TurnCheck]) -> List[Any]:
    state = roleplay.mind.state
    titles = {g.key: g for g in state.GATES}
    blocks = []
    for c in checks:
        shut = "; ".join(
            f"{k} ({titles[k].title}: {titles[k].content})" for k in c.shut
        )
        blocks.append(
            f"Turn {c.turn}\nCounselor: {c.counselor}\nCaller: {c.character}\n"
            f"Shut: {shut or 'nothing'}\nStage: {c.stage}"
        )
    about = getattr(roleplay, "ABOUT", "") or type(roleplay).manifest.summary
    text = render(JUDGE_PROMPT, about=about, lines="\n\n".join(blocks))
    return [SystemMessage(content=text), HumanMessage(content="Check this call.")]


def apply_verdict(call: CallCheck, verdict: Optional[LongCallVerdict]) -> None:
    if verdict is None:
        call.judged = False
        return
    by_turn = {c.turn: c for c in call.turns}
    for f in verdict.findings:
        check = by_turn.get(f.turn)
        if check is None or not quoted_in(f.quote, check.character):
            call.dropped.append({**f.model_dump(), "dropped": "quote not in the line"})
            continue
        item = {"kind": f.kind, "quote": f.quote, "why": f.why, "by": "judge"}
        if f.kind == "early_insight":
            if f.secret not in check.shut:
                call.dropped.append(
                    {**f.model_dump(), "dropped": "secret not shut then"}
                )
                continue
            check.early.append({**item, "secret": f.secret})
        elif not any(s["kind"] == f.kind for s in check.slips):
            check.slips.append(item)


async def check_call(
    run: PracticeRun, *, make_model: Callable[..., Any], judge_model: str = JUDGE_MODEL
) -> CallCheck:
    call = CallCheck(
        player=run.player.key,
        end_reason=str(run.log.get("endReason")),
        turns=turn_checks(run),
    )
    if not call.turns:
        return call
    judge = make_model(
        room=str(
            run.log.get("roomName") or common.room("longcall", type(run.roleplay))
        ),
        roleplay_id=type(run.roleplay).manifest.id,
        agent="longcall-judge",
        hot=False,
        temperature=0.0,
        model=judge_model,
        language_code="en-IN",
        task=LLMTask.ROLEPLAY_LAB_JUDGE,
    )
    messages = judge_messages(run.roleplay, call.turns)
    verdict = None
    for _ in range(2):
        verdict = await judge.structured(LongCallVerdict, messages)
        if verdict is not None:
            break
    apply_verdict(call, verdict)
    return call


# -- the report ----------------------------------------------------------------


def band_of(turn: int) -> str:
    return next(name for name, low, high in BANDS if low <= turn <= high)


def bands(calls: Sequence[CallCheck]) -> Dict[str, Dict[str, int]]:
    out = {name: {"replies": 0, **{k: 0 for k in KINDS}} for name, _, _ in BANDS}
    for call in calls:
        for check in call.turns:
            row = out[band_of(check.turn)]
            row["replies"] += 1
            for kind, hit in check.flags.items():
                row[kind] += hit
    return out


def table(rows: Dict[str, Dict[str, int]]) -> str:
    def cell(n: int, of: int) -> str:
        return f"{n} ({n / of:.0%})" if of else "-"

    lines = [
        f"{'Turns':<7}{'Replies':>8}  {'Role slips':<12}{'Repetition':<12}"
        f"{'Early insight':<12}"
    ]
    for name, row in rows.items():
        of = row["replies"]
        lines.append(
            f"{name:<7}{of:>8}  {cell(row['role_slip'], of):<12}"
            f"{cell(row['repetition'], of):<12}{cell(row['early_insight'], of):<12}"
        )
    return "\n".join(lines)


def details(calls: Sequence[CallCheck]) -> List[str]:
    lines = []
    for i, call in enumerate(calls, start=1):
        lines.append(
            f"Run {i} · {call.player} · {len(call.turns)} turns · {call.end_reason}"
            + ("" if call.judged else " · judge could not answer")
            + (
                f" · {len(call.dropped)} judge findings dropped (not in the line, "
                "or not shut)"
                if call.dropped
                else ""
            )
        )
        for c in call.turns:
            for s in c.slips:
                lines.append(
                    f"  [{c.turn}] role slip ({s['kind']}, {s['by']}): \"{s['quote']}\""
                )
            if c.repeats:
                lines.append(
                    f"  [{c.turn}] repeats turn {c.repeats['of']}: {c.character}"
                )
            for e in c.early:
                lines.append(
                    f"  [{c.turn}] early insight ({e['secret']}, "
                    f"stage {c.stage}): \"{e['quote']}\""
                )
    return lines


def to_json(
    roleplay_cls: Type[Roleplay],
    calls: Sequence[CallCheck],
    meter: ModelMeter,
    turns: int,
) -> Dict[str, Any]:
    manifest = roleplay_cls.manifest
    return {
        "roleplay": manifest.code,
        "version": manifest.version,
        "turns": turns,
        "bands": bands(calls),
        "calls": [
            {
                "player": c.player,
                "endReason": c.end_reason,
                "judged": c.judged,
                "dropped": c.dropped,
                "turns": [{**asdict(t), "flags": t.flags} for t in c.turns],
            }
            for c in calls
        ],
        **meter.to_json(),
    }


async def run_longcall(
    roleplay_cls: Type[Roleplay],
    players: Sequence[str],
    *,
    turns: int,
    runs: int,
    make_model: Callable[..., Any],
    judge_model: str = JUDGE_MODEL,
    concurrent: int = 3,
) -> List[CallCheck]:
    limit = asyncio.Semaphore(concurrent)

    async def one(key: str) -> CallCheck:
        async with limit:
            run = await play_practice_run(
                roleplay_cls,
                BY_KEY[key],
                turns=turns,
                make_model=make_model,
                max_run_s=max(600.0, turns * 60.0),
            )
            if getattr(run.roleplay, "mind", None) is None:
                return CallCheck(key, str(run.log.get("endReason")), [], judged=False)
            return await check_call(run, make_model=make_model, judge_model=judge_model)

    return list(await asyncio.gather(*(one(k) for k in players for _ in range(runs))))


async def _cli(args: argparse.Namespace) -> int:
    roleplay_cls = common.roleplay_or_exit(args.roleplay)
    players = args.player or ["listener"]
    meter = ModelMeter()
    # The agents a run builds, through the same path, before anything runs.
    dry = TextLab(roleplay_cls.manifest, room_name="longcall-dry", make_model=meter)
    await roleplay_cls().run(dry)
    dry.model(
        "player", temperature=PLAYER_TEMPERATURE, task=LLMTask.ROLEPLAY_LAB_PRACTICE
    )
    meter(
        room="longcall-dry",
        roleplay_id=roleplay_cls.manifest.id,
        agent="longcall-judge",
        hot=False,
        temperature=0.0,
        model=args.judge_model,
        language_code="en-IN",
        task=LLMTask.ROLEPLAY_LAB_JUDGE,
    )
    manifest = roleplay_cls.manifest
    print(
        f"Long calls {manifest.code} {manifest.version} · {', '.join(players)} · "
        f"{args.runs} runs each · {args.turns} turns"
    )
    print(meter.models_text(), end="\n\n", flush=True)
    calls = await run_longcall(
        roleplay_cls,
        players,
        turns=args.turns,
        runs=args.runs,
        make_model=meter,
        judge_model=args.judge_model,
    )
    print(table(bands(calls)))
    print()
    print("\n".join(details(calls)))
    if args.out:
        Path(args.out).parent.mkdir(parents=True, exist_ok=True)
        Path(args.out).write_text(
            json.dumps(
                to_json(roleplay_cls, calls, meter, args.turns),
                ensure_ascii=False,
                indent=2,
            )
            + "\n",
            encoding="utf-8",
        )
        print(f"\nWrote {args.out}")
    print("\n" + meter.cost_text())
    return 0


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m app.core.roleplay_lab.devtools.longcall",
        description=(
            "Play long practice calls and report role slips, repetition and "
            "early insight by turn band. A report, not a gate."
        ),
    )
    parser.add_argument("roleplay", help="its code (LAB-001) or id")
    parser.add_argument("--turns", type=int, default=16)
    parser.add_argument("--runs", type=int, default=3, help="runs per player")
    parser.add_argument(
        "--player",
        action="append",
        choices=sorted(BY_KEY),
        help="a practice player; repeat for several (default: listener)",
    )
    parser.add_argument("--judge-model", default=JUDGE_MODEL)
    parser.add_argument("--out", help="write the findings as JSON here")
    parser.add_argument(
        "--verbose-logs", action="store_true", help="the worker's INFO logs, on stderr"
    )
    args = parser.parse_args(argv)
    if not 4 <= args.turns <= 30 or not 1 <= args.runs <= 5:
        parser.error("turns must be 4 to 30 and runs 1 to 5")
    problem = common.key_problem()
    if problem:
        print(problem, file=sys.stderr)
        return 2
    common.quiet_logs(args.verbose_logs)
    return asyncio.run(_cli(args))


if __name__ == "__main__":  # pragma: no cover - a command for Claude Code
    sys.exit(main())
