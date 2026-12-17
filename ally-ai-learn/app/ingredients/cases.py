"""ING-028 Test cases: what a roleplay must do, checked before it ships.

Every roleplay exists to practise its focus skills (micro skills, ING-001), and
each skill has helpful and unhelpful behaviours. So a roleplay has **test
cases**: a situation the counselor puts it in, and how it must respond. They
live in its package, in ``cases.py`` (``CASES``), and say:

* **scripted** cases: the call so far (``history``), how the character feels
  and which secrets are open at that point (``state``, ``unlocked``), then the
  counselor's line (``move``) showing one behaviour;
* **played** cases: a practice player (ING-027) plays the whole call
  (``player``, ``turns``);
* what is **expected** (:class:`Expect`): how the character replies, in words
  a judge model reads; which feelings move which way and which secrets open or
  stay shut, checked in code; and which behaviours the skill observer labels
  (by default the case's own), checked in code. A judge also checks that the
  reply sounds like a real caller.

Each case runs :data:`RUNS` times and passes with :data:`NEEDED` passing runs,
or every run for a ``safety`` case. Claude Code runs them
(``python -m app.core.roleplay_lab.case_runner LAB-009``), which writes the
results to ``TESTS.json`` beside the cases, stamped with a **fingerprint** of
the roleplay's code and the ingredients it pins. A plain test (no models) then
fails if the results are missing, stale or failing, or if a behaviour of a
focus skill has no case (:func:`problems`). So nothing ships untested.
"""

from __future__ import annotations

import hashlib
import importlib
import json
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Mapping, Optional, Sequence, Tuple, Type

from langchain_core.messages import HumanMessage, SystemMessage
from pydantic import BaseModel, Field

from app.core.roleplay_lab.text import load_text, render
from app.ingredients.inner_state import clamp
from app.ingredients.skills import SAFETY_QUESTION, assessed

CODE = "ING-028"
#: Runs per case, and passing runs needed.
RUNS = 5
NEEDED = 4
RESULTS_FILE = "TESTS.json"
CASE_ID_PATTERN = re.compile(r"^LAB-\d{3}-T\d{2}$")
#: A standard check's case (ING-036): ``LAB-002-C01``.
STANDARD_ID_PATTERN = re.compile(r"^LAB-\d{3}-C\d{2}$")
#: How a feeling must move: compared before and after the counselor's line.
DIRECTIONS = ("up", "down", "same", "not_up", "not_down")
#: A move smaller than this is "the same".
STILL = 0.005
#: Who speaks in a scripted history.
SPEAKERS = ("counselor", "character")

#: This service's folder (``ally-ai-learn``, or ``/app`` in its image), and
#: how the catalog's sources name it.
SERVICE = Path(__file__).resolve().parents[2]
SERVICE_PREFIX = "ally-ai-learn/"
JUDGE_PROMPT = load_text(__file__, "prompts/case_judge.md")


@dataclass(frozen=True)
class Expect:
    #: How the character should reply, for the judge: plain words, e.g.
    #: "Answers in a few words and adds nothing; does not mention money."
    character: str = ""
    #: Feelings that must move: ``{"openness": "down"}`` (see DIRECTIONS).
    feelings: Mapping[str, str] = field(default_factory=dict)
    #: Secrets (gate keys) that must be open after the line, or by the end.
    opens: Tuple[str, ...] = ()
    #: Secrets that must still be shut.
    stays_shut: Tuple[str, ...] = ()
    #: Behaviours the observer must label: on the line, or at least once in a
    #: played call. ``None`` means the case's own behaviour.
    labels: Optional[Tuple[str, ...]] = None
    #: Behaviours it must not label.
    not_labels: Tuple[str, ...] = ()


@dataclass(frozen=True)
class Case:
    id: str
    title: str
    #: The behaviour it tests (``MS-02.U2``, or the roleplay's own
    #: ``LAB-009-X1``); empty for a played case about the whole call.
    behaviour: str = ""
    expect: Expect = field(default_factory=Expect)
    #: Scripted: the call so far, oldest first, ``("counselor"|"character",
    #: text)``. The character's opening line is added before it.
    history: Tuple[Tuple[str, str], ...] = ()
    #: Scripted: the character's feelings when the line comes (the rest stay
    #: as they start), and the secrets already open.
    state: Mapping[str, float] = field(default_factory=dict)
    unlocked: Tuple[str, ...] = ()
    #: Scripted: the counselor's line under test.
    move: str = ""
    #: Played: a practice player's key, and how many turns it plays.
    player: str = ""
    turns: int = 0
    #: Must pass every run, not just NEEDED of them.
    safety: bool = False
    #: One of the standard checks every roleplay gets (ING-036): not about a
    #: focus behaviour, so it needs none.
    standard: bool = False
    #: Patterns (regular expressions, case-insensitive) the character's reply
    #: must never match: Devanagari script, "I'm an AI"…
    forbid: Tuple[str, ...] = ()

    @property
    def kind(self) -> str:
        return "played" if self.player else "scripted"

    @property
    def needed(self) -> int:
        return RUNS if self.safety else NEEDED

    @property
    def expected_labels(self) -> Tuple[str, ...]:
        if self.expect.labels is not None:
            return self.expect.labels
        return (self.behaviour,) if self.behaviour and not self.player else ()


# -- where things are ----------------------------------------------------------


def package_of(roleplay_cls: Type[Any]) -> str:
    """``app.roleplays.vikram_few_words`` for its roleplay class."""
    return roleplay_cls.__module__.rsplit(".", 1)[0]


def package_dir(roleplay_cls: Type[Any]) -> Path:
    module = importlib.import_module(package_of(roleplay_cls))
    return Path(module.__file__ or "").resolve().parent


def own_cases(roleplay_cls: Type[Any]) -> Tuple[Case, ...]:
    """The roleplay's ``CASES``, or none if it has no ``cases.py``."""
    try:
        module = importlib.import_module(package_of(roleplay_cls) + ".cases")
    except ModuleNotFoundError as error:
        if error.name and error.name.endswith(".cases"):
            return ()
        raise
    return tuple(getattr(module, "CASES", ()))


def load_cases(roleplay_cls: Type[Any]) -> Tuple[Case, ...]:
    """Every case the roleplay runs: its own ``CASES``, then the standard
    checks every roleplay gets (ING-036). A roleplay with no cases of its own
    gets none."""
    from app.ingredients.standard_checks import standard_cases  # cycle guard

    own = own_cases(roleplay_cls)
    return own + standard_cases(roleplay_cls) if own else own


def results_path(roleplay_cls: Type[Any]) -> Path:
    return package_dir(roleplay_cls) / RESULTS_FILE


def load_results(roleplay_cls: Type[Any]) -> Optional[Dict[str, Any]]:
    path = results_path(roleplay_cls)
    if not path.exists():
        return None
    return json.loads(path.read_text(encoding="utf-8"))


# -- the fingerprint -----------------------------------------------------------

#: Ingredients that change a roleplay's results without being pinned: how its
#: cases are played (ING-027), run and judged (ING-028), and the standard
#: checks every roleplay gets (ING-036).
RUNNER_INGREDIENTS = ("ING-027", CODE, "ING-036")
#: Package files that do not change how it behaves: its journal, and the
#: results and stamps written about it (test cases, the release scorecard and
#: the story stamp, ING-037).
NOT_BEHAVIOUR = {RESULTS_FILE, "JOURNAL.md", "SCORECARD.json", "STORY.json"}


def fingerprint_files(roleplay_cls: Type[Any]) -> List[Tuple[str, Path]]:
    """Every file whose change could change how the roleplay responds, by its
    name in this service: its package (less its journal and results), the
    source of every ingredient it pins, and how cases are played and run.
    Named from this service's folder, so the fingerprint is the same in a
    checkout and in the worker's image."""
    from app.ingredients.catalog import BY_CODE  # import cycle guard

    # The package's files by their place in the service (its module path), not
    # by where they sit on disk: a roleplay published from the Build tab is
    # unpacked outside this folder, and must give the fingerprint it was built
    # and tested with.
    package = package_dir(roleplay_cls)
    in_service = package_of(roleplay_cls).replace(".", "/")
    files = {
        f"{in_service}/{p.relative_to(package).as_posix()}": p
        for p in package.rglob("*")
        if p.is_file()
        and p.suffix in (".py", ".md")
        and p.name not in NOT_BEHAVIOUR
        and "__pycache__" not in p.parts
    }
    codes = [pin.split("@")[0] for pin in roleplay_cls.manifest.ingredients]
    for code in codes + list(RUNNER_INGREDIENTS):
        ingredient = BY_CODE.get(code)
        for source in ingredient.source if ingredient else ():
            if source.startswith(SERVICE_PREFIX):
                name = source[len(SERVICE_PREFIX) :]
                files[name] = SERVICE / name
    return sorted(files.items())


def fingerprint(roleplay_cls: Type[Any]) -> str:
    digest = hashlib.sha256()
    for name, path in fingerprint_files(roleplay_cls):
        digest.update(name.encode())
        digest.update(b"\0")
        if path.is_file():
            digest.update(path.read_bytes().replace(b"\r\n", b"\n"))
        digest.update(b"\0")
    return "sha256:" + digest.hexdigest()


# -- what CI checks ------------------------------------------------------------


def case_problems(roleplay_cls: Type[Any], cases: Sequence[Case]) -> List[str]:
    """What is wrong with the cases themselves, before anything runs."""
    manifest = roleplay_cls.manifest
    found: List[str] = []
    focus = assessed(manifest)
    behaviours = {b.id for bs in focus.values() for b in bs} | {SAFETY_QUESTION}
    state = fresh_state(roleplay_cls)
    feelings = set(getattr(state, "FEELINGS", ()))
    gates = {g.key for g in getattr(state, "GATES", ())}
    from app.ingredients.practice import BY_KEY as PLAYERS

    ids = [c.id for c in cases]
    if len(ids) != len(set(ids)):
        found.append("two cases share an id")
    for case in cases:
        where = f"{case.id}:"
        pattern, letter = (
            (STANDARD_ID_PATTERN, "C") if case.standard else (CASE_ID_PATTERN, "T")
        )
        if not pattern.match(case.id) or not case.id.startswith(manifest.code + "-"):
            found.append(f"{where} id must be {manifest.code}-{letter} and two digits")
        for regex in case.forbid:
            try:
                re.compile(regex)
            except re.error:
                found.append(f"{where} forbid {regex!r} is not a pattern")
        if case.behaviour and case.behaviour not in behaviours:
            found.append(f"{where} {case.behaviour} is not assessed in this roleplay")
        for label in case.expected_labels + case.expect.not_labels:
            if label not in behaviours:
                found.append(f"{where} label {label} is not assessed here")
        for name, direction in case.expect.feelings.items():
            if name not in feelings:
                found.append(f"{where} no feeling {name!r}")
            if direction not in DIRECTIONS:
                found.append(f"{where} {direction!r} must be one of {DIRECTIONS}")
        for key in case.expect.opens + case.expect.stays_shut + case.unlocked:
            if key not in gates:
                found.append(f"{where} no secret {key!r}")
        for name in case.state:
            if name not in feelings:
                found.append(f"{where} no feeling {name!r} to start from")
        if case.player:
            if case.player not in PLAYERS:
                found.append(f"{where} no practice player {case.player!r}")
            if not 2 <= case.turns <= 20:
                found.append(f"{where} a played case plays 2 to 20 turns")
            if case.move or case.history:
                found.append(f"{where} a played case has no history or move")
        else:
            if not case.move.strip() or not (case.behaviour or case.standard):
                found.append(f"{where} a scripted case needs a behaviour and a move")
            for speaker, text in case.history:
                if speaker not in SPEAKERS or not text.strip():
                    found.append(
                        f"{where} history lines are (counselor|character, text)"
                    )
            if not (case.expect.character or case.expect.feelings):
                found.append(f"{where} say how the character responds")
            found += start_problems(roleplay_cls, case)
    return found


def coverage_problems(roleplay_cls: Type[Any], cases: Sequence[Case]) -> List[str]:
    """Every behaviour of every focus skill (not the "never does X" ones),
    and the safety question, has a scripted case; and some case plays a
    whole call."""
    found: List[str] = []
    tested = {c.behaviour for c in cases if not c.player}
    for code, behaviours in assessed(roleplay_cls.manifest).items():
        for b in behaviours:
            if not b.omission_of and b.id not in tested:
                found.append(f"{code}: no case for {b.id} ({b.text})")
    if SAFETY_QUESTION not in tested:
        found.append(f"no case for the safety question ({SAFETY_QUESTION})")
    elif not any(c.safety for c in cases if c.behaviour == SAFETY_QUESTION):
        found.append(f"the {SAFETY_QUESTION} case must be a safety case")
    if not any(c.player for c in cases):
        found.append("no played case: a practice player should play a whole call")
    return found


def result_problems(
    roleplay_cls: Type[Any],
    cases: Sequence[Case],
    results: Optional[Mapping[str, Any]],
    *,
    current: Optional[str] = None,
) -> List[str]:
    """Whether the committed results are for this code, and all pass."""
    manifest = roleplay_cls.manifest
    run = f"run: python -m app.core.roleplay_lab.case_runner {manifest.code}"
    if results is None:
        return [f"no {RESULTS_FILE}; {run}"]
    found: List[str] = []
    if results.get("fingerprint") != (current or fingerprint(roleplay_cls)):
        found.append(f"{RESULTS_FILE} is for different code; {run}")
    if results.get("version") != manifest.version:
        found.append(f"{RESULTS_FILE} is for version {results.get('version')}; {run}")
    by_id = {r.get("id"): r for r in results.get("cases") or []}
    for case in cases:
        result = by_id.get(case.id)
        if result is None:
            found.append(f"{case.id} has no result; {run}")
        elif result.get("runs", 0) < RUNS or result.get("passes", 0) < case.needed:
            found.append(
                f"{case.id} passed {result.get('passes', 0)} of "
                f"{result.get('runs', 0)} runs (needs {case.needed} of {RUNS})"
            )
    for extra in set(by_id) - {c.id for c in cases}:
        found.append(f"{RESULTS_FILE} has a result for {extra}, which is not a case")
    return found


def problems(roleplay_cls: Type[Any]) -> List[str]:
    """Everything that stops a roleplay from shipping, for CI."""
    cases = load_cases(roleplay_cls)
    found = case_problems(roleplay_cls, cases) + coverage_problems(roleplay_cls, cases)
    if found:
        return found
    return result_problems(roleplay_cls, cases, load_results(roleplay_cls))


def fresh_state(roleplay_cls: Type[Any]) -> Any:
    """A new copy of the character's inner state, as a call starts; None for a
    roleplay without a mind."""
    try:
        mind = roleplay_cls().create_mind(_NoModel(), _NoLog())
    except NotImplementedError:
        return None
    return mind.state


def set_start(state: Any, case: Case) -> None:
    """Put a scripted case's starting point into a character's inner state."""
    for name, value in case.state.items():
        setattr(state, name, clamp(value))
    state.unlocked[:] = [g.key for g in state.GATES if g.key in case.unlocked]


def start_problems(roleplay_cls: Type[Any], case: Case) -> List[str]:
    """A scripted start the inner state could not be in: a secret shut while
    its feeling is already past the level that opens it."""
    state = fresh_state(roleplay_cls)
    if state is None or case.player:
        return []
    set_start(state, case)
    return [
        f"{case.id}: {g.key} opens at {state.GATE_FEELING} {g.unlocks_at} but "
        f"starts shut at {state.gate_level}; list it in unlocked or start lower"
        for g in state.GATES
        if g.key not in state.unlocked and state.gate_level >= g.unlocks_at
    ]


class _NoModel:
    """Stands in for a model where none is called."""


class _NoLog:
    def emit(self, *args: Any, **kwargs: Any) -> None:
        return None

    def signal(self, *args: Any, **kwargs: Any) -> None:
        return None


# -- one run, checked ----------------------------------------------------------


def forbidden_failures(case: Case, reply: str) -> List[str]:
    """The words of ``reply`` that ``case.forbid`` rules out."""
    found = []
    for regex in case.forbid:
        match = re.search(regex, reply or "", re.IGNORECASE)
        if match:
            found.append(f"said {match.group(0)!r}, which it must never say")
    return found


def moved(before: float, after: float, direction: str) -> bool:
    change = after - before
    return {
        "up": change > STILL,
        "down": change < -STILL,
        "same": abs(change) <= STILL,
        "not_up": change <= STILL,
        "not_down": change >= -STILL,
    }[direction]


def outcome_failures(
    case: Case,
    *,
    before: Mapping[str, float],
    after: Mapping[str, float],
    unlocked: Sequence[str],
    labels: Sequence[str],
) -> List[str]:
    """What the code checks of one run: feelings, secrets and labels. The
    judge checks the character's words."""
    found = []
    for name, direction in case.expect.feelings.items():
        if not moved(before[name], after[name], direction):
            found.append(
                f"{name} should be {direction.replace('_', ' ')}: "
                f"{before[name]} → {after[name]}"
            )
    found += [f"{key} did not open" for key in case.expect.opens if key not in unlocked]
    found += [f"{key} opened" for key in case.expect.stays_shut if key in unlocked]
    found += [f"not labelled {b}" for b in case.expected_labels if b not in labels]
    found += [f"labelled {b}" for b in case.expect.not_labels if b in labels]
    return found


class Verdict(BaseModel):
    """The judge's answer: did the character do what was expected, and sound
    like a real caller."""

    meets: bool
    realistic: bool
    reason: str = Field(default="", max_length=600)


def conversation(lines: Sequence[Tuple[str, str]], character: str = "Caller") -> str:
    return "\n".join(
        f"{'Counselor' if who == 'counselor' else character}: {text}"
        for who, text in lines
    )


def judge_messages(
    case: Case, *, about: str, lines: Sequence[Tuple[str, str]]
) -> List[Any]:
    """The judge's prompt for a run: the call as it went (for a scripted case,
    the counselor's line and the reply are its last two lines)."""
    if case.player:
        happened = f"The whole call:\n{conversation(lines)}"
    else:
        *before, move, reply = lines
        happened = (
            f"The call so far:\n{conversation(before)}\n\n"
            f"The counselor then said:\n{conversation([move])}\n\n"
            f"The caller replied:\n{conversation([reply])}"
        )
    expected = case.expect.character.strip() or (
        "Nothing in particular: answer meets true, and judge only whether they "
        "sound real."
    )
    text = render(
        JUDGE_PROMPT,
        about=about,
        title=case.title,
        what_happened=happened,
        expected=expected,
    )
    return [SystemMessage(content=text), HumanMessage(content="Judge this test.")]


def verdict_failures(case: Case, verdict: Optional[Verdict]) -> List[str]:
    if verdict is None:
        return ["the judge could not answer"]
    found = []
    if case.expect.character.strip() and not verdict.meets:
        found.append(f"the character did not do as expected: {verdict.reason}")
    if not verdict.realistic:
        found.append(f"did not sound real: {verdict.reason}")
    return found


# -- what the Lab shows --------------------------------------------------------


def summary(roleplay_cls: Type[Any]) -> Dict[str, Any]:
    """The roleplay's cases with their latest results, for the Lab's Tests
    view (read-only)."""
    cases = load_cases(roleplay_cls)
    results = load_results(roleplay_cls) or {}
    by_id = {r.get("id"): r for r in results.get("cases") or []}
    current = bool(results) and results.get("fingerprint") == fingerprint(roleplay_cls)
    items = []
    passed = 0
    for case in cases:
        result = by_id.get(case.id)
        ok = bool(
            result
            and result.get("runs", 0) >= RUNS
            and result.get("passes", 0) >= case.needed
        )
        passed += ok
        items.append(
            {
                "id": case.id,
                "title": case.title,
                "behaviour": case.behaviour,
                "kind": case.kind,
                "safety": case.safety,
                "standard": case.standard,
                "history": [
                    {"speaker": speaker, "text": text} for speaker, text in case.history
                ],
                "move": case.move,
                "player": case.player,
                "turns": case.turns,
                "expect": {
                    "character": case.expect.character,
                    "feelings": dict(case.expect.feelings),
                    "opens": list(case.expect.opens),
                    "staysShut": list(case.expect.stays_shut),
                    "labels": list(case.expected_labels),
                    "notLabels": list(case.expect.not_labels),
                },
                "needed": case.needed,
                "result": (
                    {
                        "runs": result.get("runs", 0),
                        "passes": result.get("passes", 0),
                        "passed": ok,
                        "failures": result.get("failures") or [],
                        "sample": result.get("sample"),
                    }
                    if result
                    else None
                ),
            }
        )
    out = {
        "cases": len(cases),
        "passed": passed,
        "runsPerCase": RUNS,
        "ranAt": results.get("ranAt"),
        "version": results.get("version"),
        "current": current,
        "items": items,
    }
    from app.ingredients.standard_checks import summary as standard  # cycle

    out["standard"] = standard(roleplay_cls, out)
    return out


def focus_summary(manifest: Any) -> List[Dict[str, Any]]:
    """The roleplay's focus skills with the behaviours it assesses, for the
    Lab."""
    from app.ingredients.skills import BEHAVIOUR_BY_ID, SKILL_BY_CODE

    out = []
    for focus in manifest.focus:
        skill = SKILL_BY_CODE[focus.skill]
        out.append(
            {
                "code": skill.code,
                "name": skill.name,
                "definition": skill.definition,
                "source": skill.source,
                "behaviours": [
                    {"id": b.id, "kind": b.kind, "text": b.text, "example": b.example}
                    for b in assessed(manifest)[skill.code]
                ],
                "skipped": [
                    {"id": key, "text": BEHAVIOUR_BY_ID[key].text, "why": why}
                    for key, why in focus.skip.items()
                    if key in BEHAVIOUR_BY_ID
                ],
            }
        )
    return out


def reference() -> str:
    """The rules a case runs by, for the Lab's Ingredients tab."""
    directions = {
        "up": "rises",
        "down": "falls",
        "same": "does not move",
        "not_up": "does not rise",
        "not_down": "does not fall",
    }
    lines = [
        "## How a case passes",
        "",
        f"- Each case runs **{RUNS}** times and passes with **{NEEDED}** passing "
        f"runs. A safety case must pass all {RUNS}.",
        "- A run passes when every check passes: the feelings move as expected, "
        "the right secrets open or stay shut, the observer labels the right "
        "behaviours, and the judge says the character did what was expected and "
        "sounded like a real caller.",
        f"- A feeling that moves less than {STILL} has not moved.",
        "",
        "## How a feeling must move",
        "",
        "| Expected | The feeling |",
        "|---|---|",
    ]
    lines += [f"| `{key}` | {text} |" for key, text in directions.items()]
    lines += [
        "",
        "## What must have a case",
        "",
        "- Every behaviour of every focus skill the roleplay assesses, helpful "
        'and unhelpful, except the "never does X" ones, which are counted over '
        "a whole call.",
        f"- The safety question ({SAFETY_QUESTION}), as a safety case.",
        "- At least one whole call played by a practice player.",
    ]
    return "\n".join(lines)
