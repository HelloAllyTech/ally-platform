"""A code lint of what a test case expects, for what the judge misreads.

The judge (ING-028) reads only the words of the call. The test-cases Lessons
(``app/ingredients/docs/test-cases.md``) list how a case's written
expectation goes wrong; each rule here is one of them, checked in code:

* **errors** (the pre-check fails): asking the judge for what it cannot see,
  such as a feeling's number, a secret's gate, a label, or (in a scripted case,
  which shows one reply) how the rest of the call goes;
* **warnings** (printed, never failing): wording the judge has misread before,
  such as "never mentions X" read as something to say, or a quoted phrase read
  as exact words. Many passing cases still use these; reword one when its
  judge's reason shows the misreading.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any, List, Sequence, Type

from app.ingredients import cases as kit
from app.ingredients.cases import Case

ERROR = "error"
WARNING = "warning"


@dataclass(frozen=True)
class Finding:
    case: str
    level: str
    rule: str
    text: str


_MECHANICS = re.compile(
    r"\b(gates?|unlock(?:s|ed|ing)?|inner state|the mind|observer|label(?:s|led)?|"
    r"landing|landed as|MS-\d{2}(?:\.[UBA]\d)?)\b",
    re.I,
)
_LATER = re.compile(
    r"\b(later in the call|rest of the call|as the call goes on|by the end|over the "
    r"call|in later turns|next turns?|from now on|for the rest)\b",
    re.I,
)
_NONVERBAL = re.compile(
    r"\b(tone of voice|in (?:her|his|their) voice|sighs?|pauses?|long silence|"
    r"voice (?:shakes|trembles|breaks|cracks)|tears up|crying|nods|shrugs)\b",
    re.I,
)
_NEVER = re.compile(
    r"\b(never|does not|doesn't|do not|must not|won't)\s+(?:\w+\s+)?"
    r"(mentions?|says?|brings? up|talks? about|tells?|reveals?|names?)\b",
    re.I,
)
_QUOTE = re.compile(r"'([^']{4,})'|\"([^\"]{4,})\"|‘([^’]{4,})’|“([^”]{4,})”")
_EXAMPLE = re.compile(
    r"\b(e\.g\.|for example|such as|like|perhaps|maybe|might|may|or|something like)\b",
    re.I,
)
_SENTENCE = re.compile(r"(?<=[.;!?])\s+")
#: Words that ask a reply to tell something it keeps back.
_REVEALS = re.compile(
    r"\b(tells?|reveals?|shares?|admits?|confesses?|opens up about|mentions?|"
    r"hints? at|brings? up)\b",
    re.I,
)
_NOT = re.compile(r"\b(not|no|never|without|nor)\W+(?:\w+\W+)?$", re.I)


def _reveal(text: str) -> "str | None":
    """The first word asking the reply to tell a secret, not negated."""
    for match in _REVEALS.finditer(text):
        if not _NOT.search(text[: match.start()]):
            return match.group(0)
    return None


def _feeling_moves(feelings: Sequence[str]) -> "re.Pattern[str]":
    names = "|".join(re.escape(f) for f in feelings) or "trust"
    return re.compile(
        rf"\b({names})\b[^.;]{{0,30}}\b(rises?|falls?|goes up|goes down|drops?|"
        rf"increases?|decreases?|grows?|reaches|above|below|\d\.\d+)\b",
        re.I,
    )


def lint_case(
    case: Case, *, feelings: Sequence[str], gates: Sequence[Any]
) -> List[Finding]:
    text = case.expect.character.strip()
    found: List[Finding] = []

    def add(level: str, rule: str, message: str) -> None:
        found.append(Finding(case.id, level, rule, message))

    if not text:
        return found
    for match in _MECHANICS.finditer(text):
        add(
            ERROR,
            "unseen",
            f"the judge cannot see {match.group(0)!r}: check it in code "
            "(feelings, opens, labels), not in the words",
        )
        break
    match = _feeling_moves(feelings).search(text)
    if match:
        add(
            ERROR,
            "unseen",
            f"the judge cannot see a feeling's level ({match.group(0)!r}): put it "
            "in expect.feelings",
        )
    for gate in gates:
        # A plain-word key ("moneylender") is ordinary English; only a
        # code-shaped one ("skipping_classes") is the gate's name.
        if "_" in gate.key and re.search(rf"\b{re.escape(gate.key)}\b", text):
            add(
                ERROR,
                "unseen",
                f"names the secret's key {gate.key!r}: the judge cannot see it",
            )
    if not case.player:
        match = _LATER.search(text)
        if match:
            add(
                ERROR,
                "one-reply",
                f"{match.group(0)!r}: a scripted case shows the judge one reply",
            )
        match = _reveal(text) if case.expect.opens else None
        if match:
            add(
                ERROR,
                "reveal-in-reply",
                f"{match!r}: a scripted case that opens a secret checks it in "
                "expect.opens; its reply answers the line (says why it is hard, "
                "says a little more) and does not tell the secret itself",
            )
    match = _NONVERBAL.search(text)
    if match:
        add(
            WARNING,
            "unseen",
            f"{match.group(0)!r} is not in the words of a reply; say what they say",
        )
    for match in _NEVER.finditer(text):
        add(
            WARNING,
            "never",
            f"{match.group(0)!r}: a judge has read a 'never' as something to say; "
            "write what they keep to themselves",
        )
    for sentence in _SENTENCE.split(text):
        for quote in _QUOTE.finditer(sentence):
            if not _EXAMPLE.search(sentence):
                said = next(g for g in quote.groups() if g)
                add(
                    WARNING,
                    "exact-words",
                    f"quotes {said!r} with no 'e.g.' or 'such as': the judge may "
                    "ask for those exact words",
                )
    return found


def lint(roleplay_cls: Type[Any], cases: Sequence[Case]) -> List[Finding]:
    """Every case's findings: the case's own problems (``case_problems``, as
    errors), the wording rules above, and the shortcuts in the character's own
    files that pass one side of the contrast (:mod:`.character`, as errors)."""
    from app.core.roleplay_lab.devtools.character import character_problems

    found = [
        Finding(p.split(":", 1)[0] if ":" in p else "-", ERROR, "case", p)
        for p in kit.case_problems(roleplay_cls, cases)
    ]
    found += [
        Finding("-", ERROR, "character", p) for p in character_problems(roleplay_cls)
    ]
    state = kit.fresh_state(roleplay_cls)
    feelings = tuple(getattr(state, "FEELINGS", ()))
    gates = tuple(getattr(state, "GATES", ()))
    for case in cases:
        found += lint_case(case, feelings=feelings, gates=gates)
    found += _listener_findings(cases, gates)
    return found


def _listener_findings(cases: Sequence[Case], gates: Sequence[Any]) -> List[Finding]:
    """A good listener's call opens the first secret only, as in every
    published roleplay: the deeper ones are for a longer call (D12's builder
    asked one 12-turn call for both and locked it in)."""
    if not gates:
        return []
    first = min(gates, key=lambda g: g.unlocks_at).key
    found = []
    for case in cases:
        if getattr(case, "player", "") != "listener":
            continue
        deeper = sorted(set(case.expect.opens) - {first})
        if deeper:
            found.append(
                Finding(
                    case.id,
                    ERROR,
                    "listener-opens",
                    f"the good listener's call asks to open {', '.join(deeper)}: "
                    f"it opens the first secret ({first}) only, as every "
                    "published roleplay's does",
                )
            )
    return found
