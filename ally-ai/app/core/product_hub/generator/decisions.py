"""Decision-model checks on the namer's themes (12-17).

The 12-16 prod run showed two failures a decision model answers well:

- **Lumping.** The namer may put unrelated notes in one theme ("Reduce compliance and
  onboarding friction" held a consent screen, phone login and a walkthrough), so two
  notes about two problems made "2 signals" and passed the bar. Asking a note against
  the theme's own description does not catch it (the description lists every need, so
  each note "matches": 0.86-0.96 measured). Asking note against note does: each member
  of a theme of two or more is compared with the theme's other members ("does this
  note raise the other's problem?"); notes linked at ``PAIR_MIN`` or more form
  groups, the largest keeps the theme and every other group becomes a theme of its
  own (so a pair of bugs inside a bigger theme comes out together). Measured 12-17
  on the planted weeks and paraphrases of the prod lumps (best of both directions):
  real pairs 0.44-0.99, unrelated pairs 0.00-0.10 (one borderline, leaderboard vs
  team trends, 0.40).
- **Bugs drafted as Opportunities.** Each group of notes is also asked, as a whole,
  whether it describes a bug, an idea or a question. A bug is held (``BUG_HELD``) and
  never researched or drafted; ally-be then asks the note's writer whether to report it.
  What a bug and an idea are comes from Settings' definitions (12-25, owner: the one
  source for what the Hub's words mean); ``KINDS`` is only for a run that brings none.
  Read as a group because one note often explains another ("the exercise doesn't
  open" next to "it says it isn't available in the app yet"): note by note, a tie held
  ideas as bugs. Measured 12-25 with Settings' wording on
  41 synthetic groups, three readings each: bugs held 63 of 63 (all 0.86 or more), ideas
  held 4 of 60 (three of them one group, complaints about a report that never existed).
- **A bug one person noticed.** A note that stands alone is asked the same question
  (12-25, owner), once: ``HubRun.single_kinds`` remembers its answer until Settings'
  words change. Measured on 80 synthetic single notes, three readings each, half of them
  after the cut-off was settled: at the groups' cut-off, bugs held 93 of 96 (terse ones
  such as "login broken" 48 of 48), missing features and complaints about something
  that works 0 of 96, notes too vague to tell 6 of 48.

One request per grouped note (one pair question per other member of its themes, up to
``MAX_PAIRS``) and one per group or new single note. Code does every count; the model
only answers "same problem?" and "what is this?". A person's answer beats the model's: a
group with a note someone said is not a bug is never held, and one with a reported note
always is.

Optional by design: no key, a failed call or a spent budget skips the check for that
note (the namer's grouping stands), and the ``decisions`` step records why.
Thresholds belong to the model (``jev-latest``): re-measure on a model change.
"""

from __future__ import annotations

import asyncio
import hashlib
import time
from dataclasses import dataclass, field
from typing import Any, Callable, Dict, List, Optional, Tuple

from app.core.llm import decision as dm
from app.core.llm_usage.emitter import emit_llm_usage
from app.core.product_hub.generator.runtime import FEATURE, USAGE_TASK, HubRun
from app.core.product_hub.generator.schemas import GeneratorRunRequest

TASK_ID = "product-hub-generator-decisions"
#: A held theme's reason, wherever the bar is checked (grouping and research).
BUG_HELD = "reads as a bug: bugs go to Bug Hunter, not a draft"
#: A member stays when some other member is the same problem at this P(yes) or more.
PAIR_MIN = 0.3
#: A group reads as a bug at this probability or more, by Settings' definitions.
BUG_MIN = 0.8
#: The same, by the wording used when a run brings no definitions.
BUG_MIN_FALLBACK = 0.5
#: Pair questions per note (one request holds 32 questions).
MAX_PAIRS = dm.MAX_QUESTIONS
CONCURRENCY = 8
#: Characters of a note sent, as the state and inside a pair question.
NOTE_CHARS = 1200
PAIR_CHARS = 600
#: Notes of a group read together (they fit one request's state at PAIR_CHARS each).
GROUP_NOTES = 9

QUESTION = "Someone asking how something works or what to do."
#: Only for a run without definitions (an ally-be from before 12-25).
KINDS = {
    "bug": (
        "A software defect: something that errors, crashes, loses or shows wrong or "
        "missing data, or a step that fails, in a feature that worked before or was "
        "built to do this. Often: 'since Monday', 'it worked before', 'again'."
    ),
    "build": (
        "A need the product does not meet well yet: something new, a change in how "
        "it works, or making it better at what it does, including speed on slow "
        "phones, working without internet, and how well the AI characters behave "
        "(their language, accuracy or tone), even when the note describes the "
        "problem as something going wrong."
    ),
    "question": QUESTION,
}
KIND_ASK = "What do these product notes, all about one problem, describe?"


def kind_question(req: GeneratorRunRequest) -> Tuple[dm.Choice, float]:
    """The question a group is asked, and the probability that makes it a bug."""
    bug = req.definition_words.get("bug")
    idea = req.definition_words.get("idea")
    if not (bug and bug.is_ and idea and idea.is_):
        return dm.Choice(instructions=KIND_ASK, criteria=KINDS), BUG_MIN_FALLBACK
    return (
        dm.Choice(
            instructions=KIND_ASK,
            criteria={"bug": bug.text(), "idea": idea.text(), "question": QUESTION},
        ),
        BUG_MIN,
    )


def words_key(req: GeneratorRunRequest) -> str:
    """Which words a note was read in: it is read again only when they change."""
    said = {k: req.definition_words.get(k) for k in ("bug", "idea", "note")}
    text = "|".join(f"{k}:{w.text() if w else ''}" for k, w in said.items())
    return hashlib.sha256(text.encode()).hexdigest()[:16]


def pair_question(other: str) -> dm.Noul:
    # "even if this note also raises other problems": a note that raises two
    # problems (the planted many-to-many note) half-matches each single-problem
    # note under a plain "same problem?" (0.10-0.33 measured); asked this way, and
    # both ways round, its best match is 0.44 or more.
    return dm.Noul(
        instructions=(
            "Does this note raise the same problem as the following other note, even "
            "if this note also raises other problems? Other note: "
            f'"{other[:PAIR_CHARS]}"'
        ),
        true=(
            "Yes: this note describes the other note's problem, or a case of it, "
            "alone or alongside other problems; work on that problem would address "
            "part of this note."
        ),
        false=(
            "No: different problems that would need different changes, even if "
            "both are about the same users, the same screen or the same stage (such "
            "as onboarding)."
        ),
    )


#: An open Opportunity is the same change as a finished draft at this P(yes) or more,
#: and the draft is dropped as its duplicate. Measured 12-18 on prod's 400 open
#: Opportunities, every one asked (4,800 pairs): a draft's title and summary against
#: its true duplicate 0.92-0.97, unrelated Opportunities 0.41 or less, no false match.
#: Embedding cosine could not: unrelated pairs reached 0.86 and true duplicates ranked
#: 6th to 39th, so the model asks about every Opportunity, not the nearest few.
SAME_CHANGE_MIN = 0.6
#: From here an Opportunity is shown to the reviewer model as possibly the same.
SAME_CHANGE_SHOWN = 0.3
OPP_CHARS = 500


def same_change_question(title: str, problem: str) -> dm.Noul:
    text = f"{title}. {problem}" if problem and problem != title else title
    return dm.Noul(
        instructions=(
            "Would building the proposal in the state also deliver this existing "
            "Opportunity, because both ask for the same product change for the same "
            "people? Answer no when they only share an area, a screen or a kind of "
            f'user. Existing Opportunity: "{text[:OPP_CHARS]}"'
        ),
        true="Both ask for the same change; building one builds the other.",
        false="Different changes, even if they touch the same screen, users or topic.",
    )


async def same_change(
    run: HubRun,
    key: str,
    text: str,
    candidates: List[Tuple[str, str]],
    question: Callable[[str, str], dm.Noul] = same_change_question,
    role: str = "duplicates",
) -> Optional[List[float]]:
    """P(same change) for each (title, problem) candidate, in order: every candidate
    is asked, 32 to a request, side by side (about $0.0015 for 400). None when the
    check could not run (the reviewer model then judges duplicates alone). Records a
    `<role>:<key>` step."""
    started = time.monotonic()
    if not candidates:
        return None
    # Each request costs about $0.0001; refuse once the run's cap is that close.
    if run.guard.remaining_usd <= 0.0001 * (len(candidates) // dm.MAX_QUESTIONS + 1):
        run.step(f"{role}:{key}", "budget", started)
        return None
    chunks = [
        candidates[i : i + dm.MAX_QUESTIONS]
        for i in range(0, len(candidates), dm.MAX_QUESTIONS)
    ]
    gate = asyncio.Semaphore(CONCURRENCY)

    async def ask(chunk: List[Tuple[str, str]]) -> dm.Decision:
        async with gate:
            return await dm.decide(
                f"Proposal: {text[:NOTE_CHARS]}",
                {f"o{i}": question(t, p) for i, (t, p) in enumerate(chunk)},
            )

    got = await asyncio.gather(*[ask(c) for c in chunks], return_exceptions=True)
    out: List[float] = []
    cost, tokens_in, tokens_out, model, error = 0.0, 0, 0, None, None
    for chunk, d in zip(chunks, got):
        if isinstance(d, BaseException):
            error = error or str(d)[:160]
            continue
        cost += d.cost_usd
        tokens_in += d.input_tokens
        tokens_out += d.output_tokens
        model = d.model
        out.extend(d.answers[f"o{i}"].yes for i in range(len(chunk)))
    if cost:
        run.guard.charge(cost)
        emit_llm_usage(
            dm.PROVIDER,
            model,
            USAGE_TASK,
            (tokens_in, tokens_out, tokens_in + tokens_out),
            metadata={
                "feature": FEATURE,
                "aiTaskId": TASK_ID,
                "runId": run.request.run_id,
                "role": role,
                "engine": "ai",
            },
        )
    if error:
        # A partial answer could miss the one duplicate: skip the check instead.
        run.step(
            f"{role}:{key}", "error", started, error=error, cost_usd=round(cost, 6)
        )
        return None
    run.step(
        f"{role}:{key}",
        "ok",
        started,
        model=model,
        cost_usd=round(cost, 6),
        checked=len(candidates),
        same=sum(p >= SAME_CHANGE_MIN for p in out),
    )
    return out


@dataclass
class NoteVerdicts:
    """What the model said about one note: P(same problem) per other note."""

    same: Dict[str, float] = field(default_factory=dict)


@dataclass
class CheckReport:
    checked: int = 0
    skipped: int = 0
    removed: List[Dict[str, Any]] = field(default_factory=list)
    bug_themes: List[str] = field(default_factory=list)
    #: Each group read, with its P(bug).
    kinds: List[Dict[str, Any]] = field(default_factory=list)
    cost_usd: float = 0.0
    model: Optional[str] = None
    error: Optional[str] = None


async def _ask(
    run: HubRun, ref: str, text_of_ref: Dict[str, str], others: List[str]
) -> Tuple[str, Optional[NoteVerdicts], float, Optional[str], Optional[str]]:
    """One note's request. Returns (ref, verdicts or None, cost, model, error)."""
    others = others[:MAX_PAIRS]
    questions: Dict[str, dm.Question] = {}
    for i, o in enumerate(others):
        questions[f"p{i}"] = pair_question(text_of_ref.get(o, ""))
    # A request costs about $0.00005 at most; refuse once the run's cap is reached.
    if run.guard.remaining_usd <= 0.0001:
        return ref, None, 0.0, None, "budget"
    try:
        d = await dm.decide(f"Note: {text_of_ref.get(ref, '')[:NOTE_CHARS]}", questions)
    except dm.DecisionError as e:
        return ref, None, 0.0, None, str(e)[:160]
    v = NoteVerdicts()
    for i, o in enumerate(others):
        v.same[o] = d.answers[f"p{i}"].yes
    _spent(run, d)
    return ref, v, d.cost_usd, d.model, None


def _spent(run: HubRun, d: dm.Decision) -> None:
    run.guard.charge(d.cost_usd)
    emit_llm_usage(
        dm.PROVIDER,
        d.model,
        USAGE_TASK,
        (d.input_tokens, d.output_tokens, d.input_tokens + d.output_tokens),
        metadata={
            "feature": FEATURE,
            "aiTaskId": TASK_ID,
            "runId": run.request.run_id,
            "role": "grouping",
            "engine": "ai",
        },
    )


async def _reads_as_bug(
    run: HubRun,
    group: List[str],
    text_of_ref: Dict[str, str],
    answers: Dict[str, str],
    report: CheckReport,
    note_id: Optional[str] = None,
) -> bool:
    """Whether a group of notes is a bug. A person's answer settles it; otherwise the
    model reads the notes together. No answer is not a bug: the grouping stands.
    ``note_id``: a note on its own, read once and then remembered."""
    said = {answers[r] for r in group if r in answers}
    if said:
        return "not_bug" not in said
    question, least = kind_question(run.request)
    if note_id in run.single_kinds:
        return run.single_kinds[note_id] >= least
    if run.guard.remaining_usd <= 0.0001:
        report.error = report.error or "budget"
        return False
    notes = "\n".join(
        f"- {text_of_ref.get(r, '')[:PAIR_CHARS]}" for r in group[:GROUP_NOTES]
    )
    try:
        d = await dm.decide(f"Notes:\n{notes}", {"kind": question})
    except dm.DecisionError as e:
        report.error = report.error or str(e)[:160]
        return False
    _spent(run, d)
    report.cost_usd += d.cost_usd
    k = d.answers["kind"]
    p = k.probabilities.get("bug", 1.0 if k.choice == "bug" else 0.0)
    report.kinds.append({"notes": group[:20], "bug": round(p, 3)})
    if note_id:
        run.single_kinds_read[note_id] = round(p, 3)
    return p >= least


def _pair(a: str, b: str, verdicts: Dict[str, NoteVerdicts]) -> Optional[float]:
    """P(same problem) for two notes, the higher of the two ways round; None when
    neither was answered."""
    ps = [
        verdicts[x].same[y]
        for x, y in ((a, b), (b, a))
        if x in verdicts and y in verdicts[x].same
    ]
    return max(ps) if ps else None


def _groups(members: List[str], verdicts: Dict[str, NoteVerdicts]) -> List[List[str]]:
    """The theme's members in connected groups: two notes are linked when they share
    a problem (or when neither was answered: the namer's grouping stands). A pair of
    bugs put inside a bigger theme matches only each other, so it comes out as a
    group of its own rather than riding on each other (12-17 eval)."""
    parent = {m: m for m in members}

    def root(m: str) -> str:
        while parent[m] != m:
            parent[m] = parent[parent[m]]
            m = parent[m]
        return m

    for i, a in enumerate(members):
        for b in members[i + 1 :]:
            p = _pair(a, b, verdicts)
            if p is None or p >= PAIR_MIN:
                parent[root(a)] = root(b)
    groups: Dict[str, List[str]] = {}
    for m in members:
        groups.setdefault(root(m), []).append(m)
    # Largest first; on a tie, the group holding the earliest member.
    return sorted(groups.values(), key=lambda g: (-len(g), members.index(g[0])))


async def check_themes(
    run: HubRun,
    raw_themes: List[Dict[str, Any]],
    text_of_ref: Dict[str, str],
    answers: Optional[Dict[str, str]] = None,
    singles: Optional[Dict[str, str]] = None,
) -> Tuple[List[Dict[str, Any]], Dict[str, bool], CheckReport]:
    """Check every theme of two or more members, any with a note a person already said
    is or isn't a bug (``answers``: ref -> ``bug`` or ``not_bug``), and any note
    standing alone (``singles``: ref -> note id, the notes that may be read alone).

    Returns the themes split into their connected groups (the largest keeps the
    theme; each other group becomes a theme named from its first note's text) with
    ``readsAsBug`` set, a map key -> True for themes
    held as bugs, and a report for the run's steps.
    """
    report = CheckReport()
    grouped = [t for t in raw_themes if len(t["members"]) >= 2]
    answers = answers or {}
    singles = singles or {}
    if not grouped and not answers and not singles:
        return raw_themes, {}, report
    others_of: Dict[str, List[str]] = {}
    for t in grouped:
        for r in t["members"]:
            seen = others_of.setdefault(r, [])
            seen.extend(o for o in t["members"] if o != r and o not in seen)
    sem = asyncio.Semaphore(CONCURRENCY)

    async def one(ref: str):
        async with sem:
            return await _ask(run, ref, text_of_ref, others_of[ref])

    results = await asyncio.gather(*(one(r) for r in others_of))
    verdicts: Dict[str, NoteVerdicts] = {}
    for ref, v, cost, model, error in results:
        report.cost_usd += cost
        if v is None:
            report.skipped += 1
            report.error = report.error or error
            continue
        report.checked += 1
        report.model = report.model or model
        verdicts[ref] = v

    split = [
        (t, _groups(t["members"], verdicts))
        for t in raw_themes
        if len(t["members"]) >= 2
        or any(r in answers or r in singles for r in t["members"])
    ]

    async def kind_of(group: List[str]) -> bool:
        async with sem:
            alone = singles.get(group[0]) if len(group) == 1 else None
            return await _reads_as_bug(run, group, text_of_ref, answers, report, alone)

    flat = [g for _, groups in split for g in groups]
    bugs = iter(await asyncio.gather(*(kind_of(g) for g in flat)))
    groups_of = {id(t): groups for t, groups in split}

    out: List[Dict[str, Any]] = []
    held: Dict[str, bool] = {}
    for t in raw_themes:
        if id(t) not in groups_of:
            out.append(t)
            continue
        groups = groups_of[id(t)]
        for i, group in enumerate(groups):
            bug = next(bugs)
            if i == 0:
                theme = {**t, "members": group, "readsAsBug": bug}
            else:
                first = text_of_ref.get(group[0], "")
                theme = {
                    "key": f"{t['key']}-split-{i}",
                    "title": first[:80],
                    "problem": first[:200],
                    "members": group,
                    "rememberedKey": None,
                    "splitFrom": t["key"],
                    "readsAsBug": bug,
                }
                for r in group:
                    report.removed.append(
                        {
                            "theme": t["key"],
                            "ref": r,
                            "bestMatch": round(
                                max(
                                    (_pair(r, o, verdicts) or 0.0 for o in groups[0]),
                                    default=0.0,
                                ),
                                3,
                            ),
                        }
                    )
            if bug:
                held[theme["key"]] = True
                report.bug_themes.append(theme["key"])
            out.append(theme)
    return out, held, report


def report_step(run: HubRun, report: CheckReport, started: float) -> None:
    asked = report.checked or report.kinds
    status = "done" if asked else ("skipped" if report.skipped else "none")
    run.step(
        "decisions",
        status,
        started,
        model=report.model,
        cost_usd=round(report.cost_usd, 6),
        checked=report.checked,
        skipped=report.skipped,
        removed=report.removed[:40],
        bugThemes=report.bug_themes[:20],
        kinds=report.kinds[:40],
        **({"error": report.error} if report.error else {}),
    )
