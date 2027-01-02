"""One PRD session (12-31, owner): one problem, one goal, one budget, one lead.

An orchestrator agent decides who works next until the evaluator is satisfied, the
money is spent, or the facts say there is nothing to propose:

    orchestrator -> research (desks) | consult (specialists) | write_prd | evaluate_prd
                 -> publish_prd | close_session

Tools asked for in one turn run side by side. What stays in code, whatever the
orchestrator says:

- **The mark.** `publish_prd` puts forward the best version whose evaluation passed, and
  none when none did: the reviewer's and the critic's checks, and the evaluator's marks
  (`session_skills.short_of`). The evaluator runs on another vendor's model than the
  writer and sees no reasoning of the team's.
- **The budget.** Research and thinking stop while there is still money to write and
  evaluate (`RESERVE_USD`). A session does not have to spend it.
- **The facts.** What a desk brings is kept only as a tool returned it (`desks.py`).
- **The groundwork.** The first version is written once enough desks and specialists
  were heard (`to_do_first`); the lead is sent back at most `SENT_BACK` times.
- **A reason to close.** Before a version was judged several times, closing needs a
  reason that the facts carry: another model reads it (`close_supported`).
- **The end.** A session that ends without publishing is closed with its reason and
  leaves no PRD. One that broke, or never got to an evaluation, is not judged: ally-be
  puts the idea back in line.

`Session.log` is what happened, for the run's report (ally-be's database, never a log
line): questions, conclusions, marks, money.
"""

from __future__ import annotations

import asyncio
import json
import re
import time
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from typing import (
    Any,
    AsyncIterator,
    Awaitable,
    Callable,
    Dict,
    List,
    Optional,
    Set,
    Tuple,
)

from langchain.agents import create_agent
from langchain.agents.middleware import (
    ModelCallLimitMiddleware,
    ModelFallbackMiddleware,
    before_model,
)
from langchain_core.messages import HumanMessage
from langchain_core.tools import StructuredTool

from app.core.agent_parts.guarded import BudgetSpent, GuardMiddleware
from app.core.product_hub.generator.asking import ask as ask_person
from app.core.product_hub.generator.asking import kinds_left
from app.core.product_hub.generator.desks import ask_desk, desks_of, fact_signal
from app.core.product_hub.generator.one_page import (
    PAGE_MISSING,
    WONT_DO,
    one_page_fault,
    whole,
)
from app.core.product_hub.generator.runtime import HubRun
from app.core.product_hub.generator.schemas import CandidateIn
from app.core.product_hub.generator.session_skills import (
    CLAIMS_SCHEMA,
    CLAIMS_SYSTEM,
    CLOSE_SCHEMA,
    CLOSE_SYSTEM,
    CLOSINGS,
    COUNTS_MAX,
    DESIGN_PARTS,
    DESIGN_SCHEMA,
    DESIGN_SYSTEM,
    DIAGNOSIS_PARTS,
    DIAGNOSIS_SCHEMA,
    DIAGNOSIS_SYSTEM,
    DIRECTION_SYSTEM,
    DOUBT_SCHEMA,
    DOUBT_SYSTEM,
    EVALUATOR_SYSTEM,
    LED_CLOSINGS,
    LED_JUDGING,
    LED_LEAD,
    LED_MEND,
    LED_WRITE,
    LOOSE_KINDS,
    MARKS,
    NO_REPAIRS,
    ORCHESTRATOR_SYSTEM,
    OUTSIDE_ASKS,
    OWN_NUMBER,
    OWN_WORK,
    PERSON_SCHEMA,
    PERSON_SYSTEM,
    PICK_SCHEMA,
    PICK_SYSTEM,
    SCREEN_SCHEMA,
    SCREEN_SYSTEM,
    SPECIALISTS,
    STILL_LOST,
    TASK_ONLY,
    TODAY_ASKS,
    UNKNOWN,
    Specialist,
    below_floor,
    doubt_of,
    evaluation_schema,
    left_open,
    made_smaller,
    marks_of,
    moves_by_itself,
    repairs_of,
    short_of,
    too_small,
    undecided_of,
    unsupported_of,
    watered_down,
    weakest_of,
)
from app.core.product_hub.generator.signals import shown
from app.core.product_hub.generator.sourcing import unsourced
from app.core.product_hub.generator.todays_number import (
    ask_today,
    counted_first,
    only_counted,
    said_by_source,
    use_it,
)

#: The causes weighed before a session on a chosen idea starts.
CAUSES_MAX = 5
DESIGNS_MAX = 3
DIAGNOSIS_ASKS = {
    "doubt": "Why may these people be lost at this moment, and how would we tell?",
    "settle": "Why are these people lost at this moment?",
    "designs": "What would end this loss? Design three ways.",
    "pick": "Which of these designs should be built?",
}
DOUBT_PARTS = ("cause", "ifTrue", "desk", "question")
#: How much of each part of an opportunity goes into a question (500 at most).
TODAY_PART = 180
#: Below this a session does not start: the draft is written the short way.
MIN_USD = 0.6
#: Kept for writing and evaluating: research and thinking stop above it.
RESERVE_USD = 0.65
MAX_TURNS = 30
MAX_VERSIONS = 4
#: Of a chosen idea: written, mended, and once more when facts still speak against it.
LED_VERSIONS = 3
LIBRARY_CODES = re.compile(r"\s*[(\[][A-Z]{2}-\d{3,}(?:[,;]\s*[A-Z]{2}-\d{3,})*[)\]]")
#: What writing and evaluating one more version takes.
VERSION_USD = 0.3
QUESTIONS_PER_CALL = 5
#: What one question to our analytics costs, on ally-be's bill and this run's cap. Two
#: of three live sessions spent over half their money on those and could not finish
#: their second version (01-02).
ANALYTICS_USD = 0.3
#: Of a chosen idea's budget, kept from the analytics desk: two versions, judged and
#: mended, and the thinking before them.
WRITING_USD = 2.6
WRITING_PART = 0.45
#: A chosen idea's version goes to the owner with at most this much left open.
OPEN_MAX = 3
#: How often the lead is sent back for the groundwork, and for a reason to close.
SENT_BACK = 2
#: Specialists build on each other: the problem, then the options, then the rest.
PLACES = {"problem": 1, "options": 2}
LAST_PLACE = 3
#: Calls of one turn start within this of each other.
SAME_TURN_S = 0.02
#: After this many judged versions a session may close on the marks alone.
TRIED = 3
#: ally-be's cap on a draft's signals (GENERATOR_LIMITS.SIGNALS_MAX), less one for
#: `todays_number`; and the most a session looks up.
SIGNALS_MAX = 59
FACTS_MAX = 40
#: The orchestrator speaks in tool calls: short answers, kept cheap to reserve.
TURN_TOKENS = 6000
#: Nine marks with their reasons don't fit the critic's 2,000: they were cut off.
EVALUATION_TOKENS = 6000
LOG_TEXT = 500

#: Not "session closed", as before 12-31: ally-be gives those one more go.
CLOSED = "its session found no PRD"
NOT_JUDGED = "not reviewed (session"

#: Told to the writer.
SESSION_ASK = """

A team has worked on this problem before you. `research.found` is what was looked up, \
`research.thinking` what each specialist concluded, and `direction` what the lead \
wants written. Follow the direction where the facts carry it. Build on what exists, \
and keep the rules the product has on purpose. Where the team calls something a guess \
or unknown, say so too. The team's words are not a source: cite the signals behind \
them (`claims` holds only what a signal states; what nobody knows is said in the text, \
never listed there), and never write "the research", "the team" or "the specialist" in \
the proposal. Signals of source `context_library` are Ally's own guidance: they back \
how it is done, cited by ref and never by code, and never that anyone has the \
problem. Every text of the one page (`because`, `how`, `why`, the answer to the \
objection…) has room for 400 characters, about 60 words: what is longer is cut off. \
Write for a busy owner: each part short, exact, and in agreement with every other \
part.
"""
#: Told to the writer for a second or later version.
AGAIN_WRITE = """

`lastVersion` was not good enough. `direction` and `whatMustChange` say what to \
change. Change that, and everything that has to change with it, so the parts still \
agree. Keep what was good.
"""

#: Told to the writer when a version is good enough but for some of its statements.
REPAIR_WRITE = """

`lastVersion` is good and stays as it is, but for the statements in `whatMustChange`, \
which the facts don't carry or a reader doubts. Say exactly what the facts say \
instead, about exactly the people they are about, or call it a guess, or leave it \
out, everywhere it is said. When a reader doubts a part, drop that part, or answer \
with a fact, or say openly that it is not known; a part that the number of this work \
can't show goes to what is not included, unless the rest needs it. Change nothing else.
"""

Writer = Callable[..., Awaitable[Optional[Dict[str, Any]]]]
Reviewer = Callable[
    [str, Dict[str, Any], Dict[str, Any]],
    Awaitable[Tuple[Dict[str, Any], Dict[str, Any]]],
]


@dataclass
class Session:
    """The case file: what the session knows and has made so far."""

    run: HubRun
    key: str
    theme: Dict[str, Any]
    signals: Dict[str, Dict[str, Any]]
    #: Finished work near the problem, and proposals that wait.
    near: List[Dict[str, Any]]
    write: Writer
    review: Reviewer
    #: The idea as ally-be sent it: a person can be asked about it.
    idea: Optional[CandidateIn] = None
    found: List[Dict[str, Any]] = field(default_factory=list)
    thinking: Dict[str, Dict[str, Any]] = field(default_factory=dict)
    #: Why people are lost there, for an idea a plan chose ({} until it is known).
    diagnosis: Dict[str, Any] = field(default_factory=dict)
    draft: Optional[Dict[str, Any]] = None
    verdict: Optional[Dict[str, Any]] = None
    #: Whether the last version reached the mark, and what it lacks when not.
    good: bool = False
    #: The best version that passed: a rewrite can add to it, never lose it.
    best: Optional[Dict[str, Any]] = None
    #: A good version with a few things open, for when none gets past them.
    nearly: Optional[Dict[str, Any]] = None
    lacks: List[str] = field(default_factory=list)
    versions: int = 0
    looked_up: int = 0
    done: bool = False
    closed: Optional[str] = None
    #: The one thing a person has to say before this can be proposed.
    unknown: str = ""
    #: What the first look says people would get, when the note reads as our own work.
    for_people: str = ""
    log: List[Dict[str, Any]] = field(default_factory=list)
    started_usd: float = 0.0
    #: Desks that were asked, and how often the lead was sent back, by what for.
    asked: Set[str] = field(default_factory=set)
    sent_back: Dict[str, int] = field(default_factory=dict)
    #: Whether the way was put to a sceptic: once, and never one of three compared.
    challenged: bool = False
    #: The smaller proposal the evaluator says would pass, until it is written.
    smaller: str = ""
    smaller_said: bool = False
    #: The most people a version helped, for an idea a plan chose.
    helped: int = 0
    #: What is being worked on, as (place in the order, done).
    working: List[Tuple[int, asyncio.Event]] = field(default_factory=list)
    judged: int = 0
    writing: asyncio.Lock = field(default_factory=asyncio.Lock)

    # --- the case file -----------------------------------------------------------

    @property
    def problem(self) -> str:
        return f"{self.theme['title']}: {self.theme['problem']}"

    def case(self) -> Dict[str, Any]:
        """What every member of the team may read."""
        looked = {f["ref"] for a in self.found for f in a["facts"]}
        return {
            "problem": self.problem,
            "notes": [
                {"ref": r, "source": s.get("source"), "text": shown(s)}
                for r, s in self.signals.items()
                if r not in looked
            ][:20],
            **self.why_here(),
            **({"finishedWorkNearby": self.near} if self.near else {}),
            **(
                {
                    "alsoWaiting": [
                        {"title": w.title, "about": w.summary}
                        for w in self.run.request.waiting_prds
                    ][:20]
                }
                if self.run.request.waiting_prds
                else {}
            ),
        }

    def why_here(self) -> Dict[str, Any]:
        """The strategy, and the goal this problem was chosen for."""
        s = self.run.request.strategy
        out: Dict[str, Any] = {}
        if s.approach:
            out["strategy"] = {
                "challenge": s.challenge,
                "approach": s.approach,
                "limits": s.limits,
            }
        else:
            out["strategyGoals"] = [g.statement for g in s.goals]
        o = self.idea.opportunity if self.idea else None
        for m in self.run.request.metrics if o else ():
            if m.id == o.measure_id:
                out["goal"] = m.model_dump(by_alias=True, exclude={"id", "goal_id"})
        return out

    @property
    def led(self) -> bool:
        """Chosen for a goal by the product manager (manager.py)."""
        return bool(self.idea and self.idea.opportunity)

    def chosen(self) -> Dict[str, Any]:
        """What was decided before the session, for who judges and who writes."""
        o = self.idea.opportunity if self.idea else None
        shown_of = {"who", "need", "effect", "brief"}
        if not o:
            return {}
        return {"chosen": o.model_dump(include=shown_of), **self.diagnosis}

    def opportunity(self) -> Dict[str, Any]:
        """All the product manager found, its doubts too: for the team."""
        o = self.idea.opportunity if self.idea else None
        if not o:
            return {}
        return {"opportunity": o.model_dump(by_alias=True), **self.diagnosis}

    def specialists(self) -> Dict[str, Specialist]:
        """Nobody to cut a first slice for a chosen idea: each one cut it to a pilot."""
        return {k: v for k, v in SPECIALISTS.items() if not (self.led and k == "slice")}

    def research(self, thinking: bool = True) -> Dict[str, Any]:
        """What was found, and (not for a judge) what the specialists concluded."""
        return {
            "found": self.found,
            **({"thinking": self.thinking} if thinking and self.thinking else {}),
        }

    def write_ask(self) -> str:
        return SESSION_ASK + (LED_WRITE if self.led else "")

    async def today(self) -> Dict[str, Any]:
        """What the code says about the moment the idea is about, before the lead
        starts; {} for an idea no plan chose, or when the desk can't say."""
        o = self.idea.opportunity if self.idea else None
        if not o or "code" not in desks_of(self.run):
            return {}
        parts = {k: str(getattr(o, k))[:TODAY_PART] for k in ("who", "need", "way")}
        said = json.loads(
            await self._ask("code", [q.format(**parts) for q in TODAY_ASKS])
        )
        # Its own questions are still the lead's to ask.
        self.asked.discard("code")
        return {"today": said["answers"]} if said.get("answers") else {}

    async def diagnose(self, today: Dict[str, Any]) -> None:
        """Why people are lost there, by our data, before anyone designs for it."""
        if not self.led or not self.can_think():
            return
        desks = desks_of(self.run)
        body = {**self.case(), **self.opportunity(), **today}
        doubts = await self._diagnosis("doubt", DOUBT_SYSTEM, DOUBT_SCHEMA, body)
        causes = [
            {k: str(c.get(k) or "").strip()[:500] for k in DOUBT_PARTS}
            for c in (doubts.get("causes") or [])[:CAUSES_MAX]
            if isinstance(c, dict) and c.get("desk") in desks and c.get("question")
        ]
        if not causes or not self.can_think():
            return
        had, asked = len(self.found), set(self.asked)
        by_desk: Dict[str, List[str]] = {}
        for c in causes:
            by_desk.setdefault(c["desk"], []).append(c["question"])
        o = body["opportunity"]
        parts = {k: str(o.get(k) or "")[:TODAY_PART] for k in ("who", "need")}
        for desk in ("web", "library"):
            if desk in desks:
                by_desk[desk] = [q.format(**parts) for q in OUTSIDE_ASKS]
        await asyncio.gather(*(self._ask(d, q) for d, q in by_desk.items()))
        self.asked = asked
        found = self.found[had:]
        if not found or not self.can_think():
            return
        value = await self._diagnosis(
            "settle",
            DIAGNOSIS_SYSTEM,
            DIAGNOSIS_SCHEMA,
            {**body, "causes": causes, "found": found},
        )
        said = {k: str(value.get(k) or "").strip()[:900] for k in DIAGNOSIS_PARTS}
        if not said["cause"] or not said["way"]:
            return
        weighed = [
            {
                **{k: str(c.get(k) or "")[:500] for k in ("cause", "verdict")},
                "explains": str(c.get("explains") or "")[:600],
                "refs": [r for r in c.get("refs") or [] if r in self.signals],
            }
            for c in (value.get("causes") or [])[:CAUSES_MAX]
            if isinstance(c, dict)
        ]
        self.diagnosis = {"diagnosis": {**said, "causes": weighed}}
        self.note("diagnosis", **{k: v[:LOG_TEXT] for k, v in said.items()})
        if said["goOn"] not in LED_CLOSINGS and self.can_think():
            await self.design({**body, **self.diagnosis, "found": found})

    async def design(self, body: Dict[str, Any]) -> None:
        """Three designs that differ in kind, and the best of them. Comparing says more
        than a mark does: a judge with one page before it only ever asked for less."""
        made = await self._diagnosis("designs", DESIGN_SYSTEM, DESIGN_SCHEMA, body)
        designs = [
            {k: str(d.get(k) or "").strip()[:1200] for k in DESIGN_PARTS}
            for d in (made.get("designs") or [])[:DESIGNS_MAX]
            if isinstance(d, dict) and d.get("name") and d.get("experience")
        ]
        if not designs or not self.can_think():
            return
        picked = await self._diagnosis(
            "pick", PICK_SYSTEM, PICK_SCHEMA, {**body, "designs": designs}, "critic"
        )
        name = str(picked.get("best") or "").strip().lower()
        best = next((d for d in designs if d["name"].lower() == name), designs[0])
        design = {
            **best,
            "chosenBecause": str(picked.get("why") or "")[:800],
            "improve": [str(x)[:500] for x in (picked.get("improve") or [])[:5]],
            "others": [
                *(
                    {"name": d["name"], "experience": d["experience"][:500]}
                    for d in designs
                    if d is not best
                ),
                *(str(x)[:400] for x in (picked.get("others") or [])[:3]),
            ],
        }
        numbers = await self.counted(picked.get("counts"))
        if numbers:
            design["numbers"] = numbers
        self.diagnosis = {**self.diagnosis, "design": design}
        self.challenged = True
        self.note(
            "design",
            names=[d["name"][:120] for d in designs],
            best=best["name"][:120],
            reaches=[
                f"{str(r.get('name'))[:60]}: {r.get('people')}"
                for r in (picked.get("reaches") or [])[:DESIGNS_MAX]
                if isinstance(r, dict)
            ],
            experience=best["experience"][:LOG_TEXT],
            why=design["chosenBecause"][:LOG_TEXT],
            improve=[x[:200] for x in design["improve"]],
            numbers=[f"{n['what']}: {n['today']}"[:300] for n in numbers],
        )

    async def counted(self, counts: Any) -> List[Dict[str, Any]]:
        """What the chosen design is to move, and its value today. Found while writing,
        three of four such numbers had no value and nobody left to ask (01-01)."""
        asked = {
            str(c["question"]).strip()[:500]: str(c.get("what") or "").strip()[:300]
            for c in (counts if isinstance(counts, list) else [])[:COUNTS_MAX]
            if isinstance(c, dict) and str(c.get("question") or "").strip()
        }
        if not asked or "analytics" not in desks_of(self.run) or not self.can_think():
            return []
        before = set(self.asked)
        said = json.loads(await self._ask("analytics", list(asked)))
        # Its own questions are still the lead's to ask.
        self.asked = before
        known = [a for a in said.get("answers") or [] if a["found"] != "no"]
        return [
            {
                "what": asked.get(a["question"]) or a["question"],
                "today": a["answer"],
                "refs": a["refs"],
            }
            for a in known
        ]

    async def _diagnosis(
        self,
        name: str,
        system: str,
        schema: Dict[str, Any],
        body: Dict[str, Any],
        role: str = "drafter",
    ) -> Dict[str, Any]:
        return await think(
            self.run,
            f"{name}:{self.key}",
            role,
            system,
            f"submit_{name}",
            schema,
            DIAGNOSIS_ASKS[name],
            body,
            "medium" if role == "drafter" else None,
        )

    def first_look(self) -> Dict[str, Any]:
        """For the lead alone: what is left to propose, when the note is a repair."""
        if not self.for_people:
            return {}
        return {
            "firstLook": "The note reads as a repair or as our own work, which is no "
            f"proposal. What people could get, if the facts bear it: {self.for_people}"
        }

    def no_repairs(self) -> Dict[str, str]:
        """For the writer: it reads the bug in every note, and wrote its repair in."""
        if not self.for_people:
            return {}
        return {"leaveOut": NO_REPAIRS + self.for_people}

    def note(self, what: str, **more: Any) -> None:
        spent = round(self.run.guard.spent_usd - self.started_usd, 4)
        self.log.append({"what": what, "spentUsd": spent, **more})

    # --- what the tools say back ---------------------------------------------------

    def can_think(self) -> bool:
        return self.run.guard.remaining_usd > RESERVE_USD

    def questions_left(self) -> int:
        """How many questions to our analytics the money for writing leaves room for."""
        total = self.run.guard.cap_usd - self.started_usd
        room = self.run.guard.remaining_usd - min(WRITING_USD, WRITING_PART * total)
        return max(0, int(room / ANALYTICS_USD))

    def keep_nearly(
        self, draft: Dict[str, Any], verdict: Dict[str, Any], still: List[str]
    ) -> None:
        """A version of a chosen idea that is good but for a few sentences. Should none
        get past them, the owner reads this one, with what is open said on it: two live
        sessions ended with nothing on pages marked four throughout (01-02)."""
        if not self.led or not verdict["passed"] or len(still) > OPEN_MAX:
            return
        if self.nearly and len(still) > self.nearly["open"]:
            return
        for x in reversed(still):
            draft = with_open(draft, for_owner(x))
        self.nearly = {
            "version": self.versions,
            "total": 0,
            "open": len(still),
            "draft": draft,
            "verdict": verdict,
        }

    def reply(self, body: Dict[str, Any]) -> str:
        total = self.run.guard.cap_usd - self.started_usd
        left = self.run.guard.remaining_usd
        body = {**body, "budgetLeft": f"{round(100 * left / total) if total else 0}%"}
        if not self.can_think():
            body["note"] = (
                "Only writing and evaluating are left. Finish: publish, or close."
            )
        return json.dumps(body, ensure_ascii=False)

    async def ask(self, desk: str, questions: List[str]) -> str:
        async with self.in_order(0):
            return await self._ask(desk, questions)

    async def _ask(self, desk: str, questions: List[str]) -> str:
        desks = desks_of(self.run)
        if desk not in desks:
            return self.reply({"error": f"Desks: {', '.join(desks) or 'none'}."})
        asked = [str(q).strip()[:500] for q in questions or [] if str(q).strip()]
        asked = asked[:QUESTIONS_PER_CALL]
        if not asked:
            return self.reply({"error": "Ask at least one question."})
        if not self.can_think():
            return self.reply({"error": "No budget left for research."})
        if self.led and desk == "analytics":
            asked = asked[: self.questions_left()]
            if not asked:
                error = "What is left is for writing. Go on with what was counted."
                return self.reply({"error": error})
        skill = desks[desk]
        frame = f"The problem: {self.problem}"
        # A desk answers a few questions well: more go to a second one beside it.
        size = skill.max_questions
        parts = [asked[i : i + size] for i in range(0, len(asked), size)]

        async def one(part: List[str]) -> List[Dict[str, Any]]:
            for _ in range(2):
                out = await ask_desk(self.run, self.key, desk, skill, part, frame)
                if out or not self.can_think():
                    break
            return out

        got = await asyncio.gather(*(one(p) for p in parts))
        answers = [a for x in got for a in x]
        self.asked.add(desk)
        if not answers:
            # A desk that broke is not a desk that found nothing.
            self.note(f"research:{desk}", asked=asked, failed=True)
            error = "The desk broke down. Nothing is known: ask in other words."
            return self.reply({"error": error})
        for a in answers:
            for f in a["facts"]:
                self._keep(f)
        answers = [
            {**a, "facts": [f for f in a["facts"] if f["ref"] in self.signals]}
            for a in answers
        ]
        kept = [a for a in answers if a["facts"]]
        self.found.extend(kept)
        self.note(
            f"research:{desk}",
            asked=asked,
            answers=[
                {
                    "found": a["found"],
                    "answer": (a["answer"] or " ".join(_quotes(a)))[:LOG_TEXT],
                    **({"whyNot": a["whyNot"][:LOG_TEXT]} if a.get("whyNot") else {}),
                }
                for a in answers
            ],
        )
        return self.reply(
            {
                "answers": [
                    {
                        "question": a["question"],
                        "found": a["found"],
                        "answer": a["answer"] or " ".join(_quotes(a)),
                        "refs": [f["ref"] for f in a["facts"]],
                        **({"whyNot": a["whyNot"]} if a.get("whyNot") else {}),
                    }
                    for a in answers
                ]
            }
        )

    def _keep(self, fact: Dict[str, str]) -> None:
        ref = fact["ref"]
        if ref in self.signals:
            return
        if self.looked_up >= FACTS_MAX or len(self.signals) >= SIGNALS_MAX:
            return
        self.looked_up += 1
        self.signals[ref] = fact_signal(self.run, ref, fact["quote"])

    @asynccontextmanager
    async def in_order(self, place: int) -> AsyncIterator[None]:
        """Lets what is asked for in the same turn go first when this builds on it.
        Asked side by side, no specialist had read another (trials, 12-31)."""
        done = asyncio.Event()
        mine = (place, done)
        self.working.append(mine)
        try:
            await asyncio.sleep(SAME_TURN_S)
            for before, ready in list(self.working):
                if before < place:
                    await ready.wait()
            yield
        finally:
            done.set()
            self.working.remove(mine)

    async def consult(self, specialist: str, task: str) -> str:
        async with self.in_order(PLACES.get(specialist, LAST_PLACE)):
            return await self._consult(specialist, task)

    async def _consult(self, specialist: str, task: str) -> str:
        who = self.specialists().get(specialist)
        if not who:
            error = f"Specialists: {', '.join(self.specialists())}."
            return self.reply({"error": error})
        if not self.can_think():
            return self.reply({"error": "No budget left for thinking."})
        value = await think(
            self.run,
            f"skill:{specialist}:{self.key}",
            "drafter",
            who.system,
            f"submit_{specialist}",
            who.schema,
            f"Your task: {str(task or '').strip()[:1500] or who.does}",
            {
                **self.case(),
                **self.opportunity(),
                "research": self.research(),
                **({"currentVersion": page_of(self.draft)} if self.draft else {}),
            },
            "medium",
        )
        if not value:
            self.note(f"skill:{specialist}", failed=True)
            return self.reply({"error": "This specialist gave no answer."})
        said = {
            k: str(value.get(k) or "").strip()[:1500]
            for k in (*(p for p, _ in who.parts), "conclusion")
        }
        refs = [r for r in value.get("refs") or [] if r in self.signals][:12]
        ask_next = [str(q)[:300] for q in value.get("askNext") or [] if q][:3]
        self.thinking[specialist] = {**said, "refs": refs}
        self.note(
            f"skill:{specialist}",
            conclusion=said["conclusion"][:LOG_TEXT],
            askNext=ask_next,
        )
        return self.reply({**said, "refs": refs, "askNext": ask_next})

    def to_do_first(self) -> List[str]:
        """What is still missing before a first version is worth its money."""
        desks = desks_of(self.run)
        inside = [d for d in ("manual", "wiki", "code") if d in desks]
        out = [
            f"research: ask the {d} desk"
            for d in ("analytics", "web", "library")
            if d in desks and d not in self.asked
        ]
        if inside and not self.asked & set(inside):
            out.append(f"research: ask one of {', '.join(inside)}")
        out += [
            f"consult: {x}"
            for x in (
                ("measure",)
                if "design" in self.diagnosis
                else ("problem", "options", "measure")
            )
            if x not in self.thinking
        ]
        if not {"experience", "premortem"} & set(self.thinking):
            out.append("consult: experience (people will use it), or else premortem")
        return out

    def send_back(self, what: str) -> bool:
        """Whether the lead may be sent back once more for this."""
        if self.sent_back.get(what, 0) >= SENT_BACK or not self.can_think():
            return False
        self.sent_back[what] = self.sent_back.get(what, 0) + 1
        return True

    async def write_it(self, direction: str) -> str:
        async with self.writing:
            missing = self.to_do_first() if not self.versions else []
            if missing and self.send_back("write"):
                self.note("not_yet", missing=missing)
                return self.reply(
                    {"error": "Too early to write.", "stillToDo": missing}
                )
            most = LED_VERSIONS if self.led else MAX_VERSIONS
            if self.versions >= most:
                error = f"{most} versions are written. Close, or publish."
                return self.reply({"error": error})
            direction = str(direction or "").strip()[:4000]
            if not self.versions and not self.challenged and self.can_think():
                self.challenged = True
                no = await self.challenge(direction)
                if no:
                    self.note("direction_refused", direction=direction[:LOG_TEXT], **no)
                    return self.reply({"error": "Not written yet: think again.", **no})
            last = self.draft
            again = AGAIN_WRITE + (LED_MEND if self.led else "")
            draft = await self.write(
                self.signals,
                {
                    **self.research(),
                    **self.chosen(),
                    "direction": direction,
                    **self.no_repairs(),
                },
                self.write_ask() + (again if last else ""),
                (
                    {
                        "lastVersion": page_of(last),
                        "whatMustChange": self.lacks,
                    }
                    if last
                    else None
                ),
            )
            if not draft:
                self.note("write", failed=True)
                return self.reply({"error": "The writer gave nothing. Try once more."})
            draft = await self.completed(draft, direction)
            self.versions += 1
            self.smaller = ""
            draft = with_sources(counted_first(only_counted(draft)))
            more = {}
            figure = (
                await ask_today(self.run, self.key, draft) if self.can_think() else None
            )
            if figure:
                self.signals[figure["ref"]] = figure
                draft = {**draft, "signals": list(self.signals.values())}
                self.found.append(
                    {
                        "desk": "analytics",
                        "question": "Where the number of this proposal stands today",
                        "found": "yes",
                        "answer": figure["text"][:800],
                        "facts": [{"ref": figure["ref"], "quote": figure["quote"]}],
                    }
                )
                more = {
                    "todaysNumber": figure["text"][:600],
                    "aboutThatNumber": use_it(figure["ref"]),
                }
            self.draft, self.verdict, self.good, self.lacks = draft, None, False, []
            self.note(
                "write",
                version=self.versions,
                title=draft["title"],
                direction=direction[:LOG_TEXT],
            )
            return self.reply(
                {"version": self.versions, "written": page_of(draft), **more}
            )

    async def challenge(self, direction: str) -> Optional[Dict[str, str]]:
        """None when the way chosen stands up before anything is written; else why
        not. Once per session: the lead may know better and write it all the same."""
        value = await think(
            self.run,
            f"direction:{self.key}",
            "critic",
            DIRECTION_SYSTEM,
            "submit_direction",
            CLOSE_SCHEMA,
            "Should this be written as directed?",
            {
                "direction": direction,
                **self.case(),
                **self.opportunity(),
                "research": self.research(),
            },
            None,
        )
        return refusal_of(value)

    async def completed(self, draft: Dict[str, Any], direction: str) -> Dict[str, Any]:
        """With the parts of its page the writer left out: judging a page without them
        cost a whole evaluation to say so (four sessions, 01-01)."""
        fault = one_page_fault(self.run.request, draft.get("onePage"))
        if not self.run.request.metrics or not (fault or "").startswith(PAGE_MISSING):
            return draft
        self.note("complete", missing=str(fault)[:LOG_TEXT])
        again = await self.write(
            self.signals,
            {
                **self.research(),
                **self.chosen(),
                "direction": direction,
                **self.no_repairs(),
            },
            self.write_ask() + AGAIN_WRITE,
            {"lastVersion": page_of(draft), "whatMustChange": [fault]},
        )
        return again or draft

    async def evaluate(self, because: str = "") -> str:
        async with self.writing:
            if not self.draft:
                return self.reply({"error": "Nothing is written yet."})
            if self.verdict:
                return self.reply(
                    {"error": "This version was evaluated.", "lacks": self.lacks}
                )
            case, page = self.case(), judged_page(self.draft)
            (draft, verdict), value = await asyncio.gather(
                self.review(self.key, self.draft, self.theme),
                think(
                    self.run,
                    f"evaluate:{self.key}",
                    "critic",
                    EVALUATOR_SYSTEM + (LED_JUDGING if self.led else ""),
                    "submit_evaluation",
                    evaluation_schema(self.led),
                    "May this proposal go to the product owner?",
                    {
                        "proposal": page,
                        # Its words are not the proposal's: no rewrite can change them.
                        "ideaItStartedFrom": case.pop("problem"),
                        **self.chosen(),
                        **case,
                        "signals": [
                            {"ref": r, "source": s.get("source"), "text": shown(s)}
                            for r, s in self.signals.items()
                        ],
                        "found": self.found,
                    },
                    None,
                    EVALUATION_TOKENS,
                ),
            )
            if not value or str(verdict.get("reason") or "").startswith("not reviewed"):
                # Not judged is not refused: the version may be evaluated again.
                self.note("evaluate", version=self.versions, failed=True)
                return self.reply({"error": "The evaluator could not read it."})
            self.judged += 1
            marks = marks_of(value)
            lacks, claims = short_of(marks), unsupported_of(value, page)
            better: List[str] = []
            if self.led:
                # What one more version should mend, but not what keeps it back.
                if self.versions == 1:
                    better = [*lacks, *too_small(value), *watered_down(value)]
                lacks = [*below_floor(marks), *made_smaller(value, self.helped)]
                # Worth one more version; after that it is only mended.
                own = moves_by_itself(value)
                lacks += own if self.versions == 1 else []
                floored = lacks == own or not lacks
                self.helped = max(self.helped, int(value.get("helped") or 0))
                claims += left_open(page)
            if value.get("changes") == OWN_WORK:
                lacks.insert(0, TASK_ONLY)
            elif not self.led:
                # Kept back until they are taken out, which a repair of the text can do.
                claims += repairs_of(value, page)
            why = {k: str((value.get(k) or {}).get("why") or "") for k in MARKS}
            doubt = weakest_of(marks) if self.led else doubt_of(marks)
            failed = (
                [] if verdict["passed"] else [str(verdict.get("reason") or "a check")]
            )
            loose = unsupported_of(value, page, LOOSE_KINDS)
            loose += verdict.get("loose") or []
            # A model may answer what it was not asked.
            smaller = (
                "" if self.led else str(value.get("wouldPassAs") or "").strip()[:800]
            )
            if self.led:
                loose += [*watered_down(value), *undecided_of(value)]
                claims = [*own, *claims] if self.versions > 1 else claims
            asked = list(verdict.get("critic_asked") or [])
            # A failed check may be mended too (a number its source doesn't give): the
            # repaired version is checked again. One the owner won't do stays refused.
            wont = WONT_DO in (verdict.get("failed") or [])
            if self.led and floored and not wont and value.get("changes") != OWN_WORK:
                self.keep_nearly(draft, verdict, list(dict.fromkeys([*own, *claims])))
            if not lacks and not wont and (failed or claims or loose or asked or doubt):
                mended = await self.repair(
                    draft,
                    claims,
                    [
                        *failed,
                        *([f"{doubt}: {why[doubt]}"] if doubt else []),
                        *([f"Stronger as: {smaller}"] if smaller else []),
                        *loose,
                        *asked,
                    ],
                )
                if mended:
                    draft, verdict = mended
                    claims = failed = []
            lacks = [*failed, *lacks, *claims]
            self.verdict, self.good = verdict, not lacks
            if verdict["passed"]:
                self.draft = draft
            if not lacks and doubt:
                draft = with_doubt(draft, doubt, why[doubt])
            total = sum(marks.values())
            if self.good and total >= (self.best or {}).get("total", 0):
                self.best = {
                    "version": self.versions,
                    "total": total,
                    "draft": draft,
                    "verdict": verdict,
                }
            fixes = [
                f"{k}: {(value.get(k) or {}).get('fix')}"
                for k, v in marks.items()
                if v < 5 and (value.get(k) or {}).get("fix")
            ]
            fixes += loose + unsupported_of(value, page, ("no_source",))
            weakest = str(value.get("biggestWeakness") or "")
            lacks = [*lacks, *better]
            self.lacks = [*lacks, *asked, weakest, *fixes] if lacks else []
            if lacks and smaller:
                self.smaller = smaller
                self.lacks.insert(0, f"This would pass: {smaller}")
            self.note(
                "evaluate",
                version=self.versions,
                because=because[:LOG_TEXT],
                marks=marks,
                passed=self.good,
                lacks=[x[:LOG_TEXT] for x in lacks],
                biggestWeakness=weakest[:LOG_TEXT],
                wouldPassAs=smaller[:LOG_TEXT],
                why={k: w[:300] for k, w in why.items()},
            )
            out: Dict[str, Any] = {
                "goodEnough": self.good and not better,
                "marks": {k: {"mark": marks[k], "why": why[k][:400]} for k in MARKS},
                "biggestWeakness": weakest,
                "repairedBy": value.get("repairedBy"),
                "fixes": fixes,
            }
            if lacks:
                out["stillLacks"] = lacks
                if smaller:
                    out["thisWouldPass"] = smaller
            if asked:
                out["secondReader"] = asked
            if WONT_DO in (verdict.get("failed") or []):
                out["note"] = "No rewrite of this same idea can pass. Close."
            return self.reply(out)

    async def repair(
        self, draft: Dict[str, Any], claims: List[str], doubts: List[str]
    ) -> Optional[Tuple[Dict[str, Any], Dict[str, Any]]]:
        """A version whose marks are good, with what the facts don't carry put right.
        None when it did not work out: then the claims keep it back, and the doubts
        (loose words, what the second reader asks) don't. The new version is asked about
        these only: a judge that reads all of it again finds others,
        for ever (three trials, 12-31)."""
        items = [*claims, *doubts][:8]
        new = await self.write(
            self.signals,
            {
                **self.research(thinking=False),
                **self.chosen(),
                "direction": "Put these right.",
                **self.no_repairs(),
            },
            SESSION_ASK + REPAIR_WRITE + (LED_MEND if self.led else ""),
            {"lastVersion": page_of(draft), "whatMustChange": items},
        )
        if not new:
            self.note("repair", failed=True)
            return None
        new = with_sources(counted_first(only_counted(new)))
        new = said_by_source(new) if self.led else new
        (new, verdict), value = await asyncio.gather(
            self.review(self.key, new, self.theme),
            think(
                self.run,
                f"claims:{self.key}",
                "critic",
                CLAIMS_SYSTEM,
                "submit_claims",
                CLAIMS_SCHEMA,
                "Is each of these put right in the proposal?",
                {
                    "claims": [{"n": n, "was": c} for n, c in enumerate(items, 1)],
                    "proposal": judged_page(new),
                    "signals": [
                        {"ref": r, "source": s.get("source"), "text": shown(s)}
                        for r, s in self.signals.items()
                    ],
                },
                None,
            ),
        )
        left = value.get("stillThere") if value else None
        wrong = [n for n in left or [] if n <= len(claims)]
        still_open = left_open(judged_page(new)) if self.led else []
        ok = left is not None and not (wrong or still_open) and verdict["passed"]
        self.note(
            "repair",
            claims=[c[:LOG_TEXT] for c in items],
            stillThere=left,
            leftOpen=still_open,
            passed=ok,
            reason=None if verdict["passed"] else str(verdict.get("reason"))[:300],
        )
        if left is not None and not ok:
            still = [items[n - 1] for n in wrong if n > 0]
            self.keep_nearly(new, verdict, [*still, *still_open])
        return (new, verdict) if ok else None

    async def publish(self, because: str = "") -> str:
        async with self.writing:
            if not self.best:
                return self.reply(
                    {
                        "error": "Not published: no version has passed an evaluation.",
                        "stillLacks": self.lacks,
                    }
                )
            self.done = True
            version = self.best["version"]
            self.note("publish", version=version, because=because[:LOG_TEXT])
            return self.reply({"published": True, "version": version})

    async def close(self, reason: str, kind: str = "", person: str = "") -> str:
        async with self.writing:
            if self.best:
                return self.reply(
                    {"error": f"Version {self.best['version']} passed: publish it."}
                )
            reason = str(reason or "").strip()[:800]
            if self.nearly and kind not in LED_CLOSINGS:
                self.best, self.done = self.nearly, True
                version = self.best["version"]
                self.note(
                    "publish", version=version, by="code", because=reason[:LOG_TEXT]
                )
                return self.reply({"published": True, "version": version})
            if (
                self.led
                and not self.versions
                and kind not in LED_CLOSINGS
                and self.diagnosis.get("diagnosis", {}).get("goOn") not in LED_CLOSINGS
                and self.send_back("gave_up")
            ):
                self.note("close_refused", reason=reason[:LOG_TEXT], **STILL_LOST)
                return self.reply({"error": "Not closed.", **STILL_LOST})
            unknown = await self.for_a_person(self.askable(kind, person))
            if (
                self.smaller
                and not unknown
                and not self.smaller_said
                and self.versions < MAX_VERSIONS
                and self.run.guard.remaining_usd > VERSION_USD
            ):
                self.smaller_said = True
                no = {
                    "why": "The evaluator named one that would pass. Nobody wrote it.",
                    "instead": self.smaller,
                }
                self.note("close_refused", reason=reason[:LOG_TEXT], **no)
                return self.reply({"error": "Not closed.", **no})
            if not unknown and self.judged < TRIED and self.can_think():
                no = await self.close_supported(reason)
                if no and self.send_back("close"):
                    self.note("close_refused", reason=reason[:LOG_TEXT], **no)
                    return self.reply({"error": "Not closed.", **no})
            self.closed = reason[:400] or "nothing was good enough"
            self.unknown, self.done = unknown, True
            more = {"askAPerson": unknown} if unknown else {}
            self.note("close", reason=self.closed, kind=kind, **more)
            return self.reply({"closed": True})

    def askable(self, kind: str, person: str) -> str:
        """The one thing a person would know, when one may still be asked."""
        person = re.sub(r"\s+", " ", str(person or "")).strip()[:300]
        if kind != UNKNOWN or person.lower().strip(".") in ("", "none"):
            return ""
        return person if kinds_left(self.run, self.idea) else ""

    async def for_a_person(self, unknown: str) -> str:
        """The same, when it is theirs to know: a count or a piece of code never is."""
        if not unknown:
            return ""
        value = await think(
            self.run,
            f"person:{self.key}",
            "critic",
            PERSON_SYSTEM,
            "submit_person",
            PERSON_SCHEMA,
            "Is this for a person to answer?",
            {"askAPerson": unknown, "problem": self.problem, "found": self.found},
            None,
        )
        if value.get("personKnows") != "no":
            return unknown
        why = str(value.get("why") or "")[:400]
        self.note("not_for_a_person", asked=unknown, why=why)
        return ""

    async def close_supported(self, reason: str) -> Optional[Dict[str, str]]:
        """None when the facts carry the reason to close; else why not, and what now."""
        value = await think(
            self.run,
            f"close:{self.key}",
            "critic",
            CLOSE_SYSTEM,
            "submit_close",
            CLOSE_SCHEMA,
            "May this session end without a proposal?",
            {
                "reasonGiven": reason or "none",
                **self.case(),
                "found": self.found,
                "askedOf": sorted(self.asked),
                "lastVersionLacked": self.lacks[:12],
            },
            None,
        )
        return refusal_of(value)


def refusal_of(value: Dict[str, Any]) -> Optional[Dict[str, str]]:
    """Why, and what instead. A judge that failed keeps nobody in the room."""
    if not value or value.get("holds") != "no":
        return None
    return {k: str(value.get(k) or "")[:600] for k in ("why", "instead")}


def _quotes(answer: Dict[str, Any]) -> List[str]:
    return [f["quote"] for f in answer["facts"]]


#: How a lack starts, and what the owner reads instead.
FOR_OWNER = {
    "not in the facts:": "The facts do not carry this: ",
    "Decide this yourself and say it:": "Still to decide: ",
    OWN_NUMBER: "The number on this page moves the day it ships, whoever it helps. "
    "Better to count: ",
}


def page_of(draft: Dict[str, Any]) -> Dict[str, Any]:
    return {
        k: draft[k]
        for k in ("title", "summary", "onePage", "miniPrd", "prd", "questions")
        if draft.get(k)
    }


def with_doubt(draft: Dict[str, Any], mark: str, why: str) -> Dict[str, Any]:
    """The page with the evaluator's one doubt first among what is still open."""
    return with_open(draft, f"The evaluator is not sure of the {mark}. {why}")


def with_open(draft: Dict[str, Any], text: str) -> Dict[str, Any]:
    """The page with this first among what is still open."""
    one = draft.get("onePage") or {}
    critic = one.get("critic") or {}
    said = whole(text)
    critic = {**critic, "open": [said, *(critic.get("open") or [])]}
    return {**draft, "onePage": {**one, "critic": critic}}


def for_owner(lack: str) -> str:
    """What was told to the writer, in words for whoever decides."""
    lack = re.sub(r"`?\b(?:analytics|codebase|context|web):[^\s`,;)]+`?", "", lack)
    for start, says in FOR_OWNER.items():
        if lack.startswith(start):
            return says + lack[len(start) :].strip()
    return lack


def with_sources(draft: Dict[str, Any]) -> Dict[str, Any]:
    """Without listed claims that cite nothing ("No source gives a baseline"): the
    evaluator reads every sentence for those, and one of them cost a whole version."""
    bare = [c["text"] for c in unsourced(draft)]
    kept = [c for c in draft.get("claims") or [] if c.get("text") not in bare]
    draft = {**draft, "claims": kept} if kept else draft
    return {k: v if k == "signals" else without_codes(v) for k, v in draft.items()}


def without_codes(value: Any) -> Any:
    """The text without the library's codes ("(FP-0142)"): they mean nothing to a
    reader, and the item is cited by its ref."""
    if isinstance(value, str):
        return LIBRARY_CODES.sub("", value)
    if isinstance(value, dict):
        return {k: without_codes(v) for k, v in value.items()}
    return [without_codes(v) for v in value] if isinstance(value, list) else value


def judged_page(draft: Dict[str, Any]) -> Dict[str, Any]:
    """The proposal without what only our code reads: a judge took the company
    metric's own fields for the number of the work, and called it a contradiction."""
    page = page_of(draft)
    one = page.get("onePage") or {}
    bet, metric = one.get("bet") or {}, one.get("metric") or {}
    if not bet:
        return page
    bet = {
        k: v
        for k, v in bet.items()
        if k not in ("from", "to", "collect", "metricId") and v not in (None, "")
    }
    shown_one = {k: v for k, v in one.items() if k not in ("metric", "critic", "rules")}
    helps = {k: metric[k] for k in ("name", "how") if metric.get(k)}
    if helps:
        shown_one["companyMetricItShouldHelp"] = helps
    return {**page, "onePage": {**shown_one, "bet": bet}}


async def think(
    run: HubRun,
    name: str,
    role_name: str,
    system: str,
    schema_name: str,
    schema: Dict[str, Any],
    ask: str,
    body: Dict[str, Any],
    level: Optional[str],
    max_tokens: Optional[int] = None,
) -> Dict[str, Any]:
    """One structured call on a role's model with another system. {} when it failed."""
    started = time.monotonic()
    more: Dict[str, Any] = {"thinking_level": level} if level else {}
    if max_tokens:
        more["max_tokens"] = max_tokens
    role = run.roles[role_name].model_copy(
        update={
            "system": system,
            "answer_schema": schema,
            "schema_name": schema_name,
            **more,
        }
    )
    out = await run.guard.structured(
        role_name, role, f"{ask}\n\n{json.dumps(body, ensure_ascii=False)}"
    )
    run.step(
        name,
        out.status,
        started,
        cost_usd=round(out.cost_usd, 4),
        model=out.model,
        error=out.error,
    )
    return out.value if out.status == "ok" and isinstance(out.value, dict) else {}


def agent_tool(
    name: str, says: str, does: Callable[..., Awaitable[str]], **args: Any
) -> StructuredTool:
    async def go(**kwargs: Any) -> str:
        return await does(**kwargs)

    return StructuredTool.from_function(
        coroutine=go,
        name=name,
        description=says,
        args_schema={"type": "object", "properties": args, "required": list(args)},
    )


def research_tool(s: Session) -> StructuredTool:
    desks = desks_of(s.run)
    return agent_tool(
        "research",
        "Put up to five questions to one desk. Call it for several desks in the "
        "same turn.\n" + "\n".join(f"- {n}: {d.asks}" for n, d in desks.items()),
        lambda desk="", questions=(): s.ask(desk, list(questions or [])),
        desk={"type": "string", "enum": list(desks)},
        questions={"type": "array", "items": {"type": "string"}},
    )


def _tools(s: Session) -> List[StructuredTool]:
    text = {"type": "string"}
    #: Kept in the log only. (Gemini refuses a tool that takes nothing.)
    why = {**text, "description": "Why now, in one sentence."}
    tool = agent_tool
    return [
        research_tool(s),
        tool(
            "consult",
            "Give one specialist a task. They read the whole case file; say what you "
            "want from them and what you doubt.\n"
            + "\n".join(f"- {n}: {x.does}" for n, x in s.specialists().items()),
            lambda specialist="", task="": s.consult(specialist, task),
            specialist={"type": "string", "enum": list(s.specialists())},
            task=text,
        ),
        tool(
            "write_prd",
            "Have the proposal written, or written again. `direction`: the problem in "
            "one sentence, the cause, the choice and why, the first slice, the number, "
            "what to leave out; for a later version, exactly what to change.",
            lambda direction="": s.write_it(direction),
            direction=text,
        ),
        tool(
            "evaluate_prd",
            "Have the independent evaluator read the last version.",
            lambda because="": s.evaluate(str(because)),
            because=why,
        ),
        tool(
            "publish_prd",
            "Put the last version before the product owner. Ends the session.",
            lambda because="": s.publish(str(because)),
            because=why,
        ),
        tool(
            "close_session",
            "End with no proposal, and say why in one or two plain sentences: the fact "
            "that decides it, not what else is more urgent. `kind`: why nothing is "
            "proposed. `askAPerson`: with kind 'unknown', the one thing everything "
            "hangs on that a person would know; otherwise 'none'.",
            lambda reason="", kind="", askAPerson="": s.close(reason, kind, askAPerson),
            reason=text,
            kind={"type": "string", "enum": list(CLOSINGS)},
            askAPerson=text,
        ),
    ]


async def lead(s: Session) -> Optional[str]:
    """The orchestrator's loop. What broke it, or None."""
    today = await s.today()
    await s.diagnose(today)
    case = json.dumps(
        {**s.case(), **s.opportunity(), **today, **s.first_look()}, ensure_ascii=False
    )
    return await run_agent(
        s,
        f"lead:{s.key}",
        ORCHESTRATOR_SYSTEM + (LED_LEAD if s.led else ""),
        _tools(s),
        f"Lead the session on this problem.\n\n{case}",
    )


async def run_agent(
    s: Session,
    name: str,
    system: str,
    tools: List[StructuredTool],
    content: str,
    max_tokens: int = TURN_TOKENS,
) -> Optional[str]:
    """An agent that works with these tools until `s.done`. What broke it, or None."""
    run = s.run
    role = run.roles["drafter"].model_copy(
        update={
            "system": system,
            "max_tokens": max_tokens,
            "thinking_level": "low",
        }
    )
    built = run.guard.models_for(role)
    if not built:
        return "no model"
    names = [n for n, _ in built]
    guard = GuardMiddleware(run.guard, "drafter", role, names, require_tool=True)

    @before_model(can_jump_to=["end"])
    async def until_done(state: Any, runtime: Any) -> Optional[Dict[str, Any]]:
        return {"jump_to": "end"} if s.done else None

    middleware: List[Any] = [until_done, guard]
    if len(built) > 1:
        middleware.append(ModelFallbackMiddleware(*[m for _, m in built[1:]]))
    middleware.append(
        ModelCallLimitMiddleware(run_limit=MAX_TURNS, exit_behavior="end")
    )
    agent = create_agent(
        model=built[0][1],
        tools=tools,
        system_prompt=role.system,
        middleware=middleware,
        name="product_hub_prd_session",
    )
    started = time.monotonic()
    error = None
    try:
        await agent.ainvoke(
            {"messages": [HumanMessage(content=content)]},
            config={"recursion_limit": 6 * MAX_TURNS + 8},
        )
    except BudgetSpent:
        error = "budget"
    except Exception as e:  # noqa: BLE001 - what was made so far still counts
        error = type(e).__name__
    run.step(
        name,
        error or "ok",
        started,
        cost_usd=round(sum(c["costUsd"] for c in guard.calls), 4),
        model=names[0],
        turns=guard.count,
    )
    return error


async def screen(s: Session) -> None:
    """The first look, before the research: a repair, or work nobody outside the team
    would notice, closes here. One a person chose or answered about always goes on."""
    req, c = s.run.request, s.idea
    if c and (c.owner_comment or c.answers or c.opportunity):
        return
    if c and (req.owner_chosen if c.picked is None else c.picked):
        return
    value = await think(
        s.run,
        f"screen:{s.key}",
        "critic",
        SCREEN_SYSTEM,
        "submit_screen",
        SCREEN_SCHEMA,
        "What kind of problem is this?",
        s.case(),
        None,
    )
    kind = value.get("kind")
    if kind not in ("bug", OWN_WORK):
        return
    people = str(value.get("forPeople") or "").strip()
    why = str(value.get("why") or "").strip()[:400]
    if value.get("more") == "yes" and people:
        s.for_people = people[:400]
        s.note("screen", kind=kind, why=why, forPeople=s.for_people)
        return
    s.closed, s.done = why or "only our own team would notice", True
    s.note("close", reason=s.closed, kind=kind, by="screen")


def can_run(run: HubRun) -> bool:
    return (
        bool(desks_of(run))
        and not run.stopped_for_budget
        and run.guard.remaining_usd >= MIN_USD
    )


async def hold_session(s: Session) -> Dict[str, Any]:
    """Runs the session. The workbench update: its draft, and its verdict."""
    run, key = s.run, s.key
    s.started_usd = run.guard.spent_usd
    # Ideas of one run share the tools' limits a minute.
    async with run.session_slots:
        await screen(s)
        broke = None if s.done else await lead(s)
        if not s.done and s.draft and not s.verdict:
            # The lead stopped between writing and evaluating.
            await s.evaluate()
    if s.nearly and not s.best and not s.done:
        s.best = s.nearly
    if s.best and not s.done:
        s.note("publish", version=s.best["version"], by="code")
    spent = round(run.guard.spent_usd - s.started_usd, 4)
    outcome = "published" if s.best else "closed" if s.closed or s.verdict else "broke"
    run.sessions[key] = {
        "outcome": outcome,
        "spentUsd": spent,
        "versions": s.versions,
        "facts": s.looked_up,
        **({"broke": broke} if broke else {}),
        "log": s.log,
    }
    if s.best:
        return {
            "drafts": {key: s.best["draft"]},
            "verdicts": {key: s.best["verdict"]},
        }
    if outcome == "closed":
        why = s.closed or f"nothing was good enough: {'; '.join(s.lacks[:2])}"
        verdict = {"passed": False, "reason": f"{CLOSED}: {why}"[:600]}
        if s.unknown and s.idea:
            # Waits for the answer instead of ending, when a good question can be asked.
            earlier = s.idea.draft.model_dump(by_alias=True) if s.idea.draft else None
            asked = await ask_person(
                run,
                s.idea,
                f"One thing is missing that everything hangs on: {s.unknown}",
                list(s.signals.values()),
                s.draft or earlier,
            )
            verdict = asked if asked.get("held") else verdict
    else:
        verdict = {"passed": False, "reason": f"{NOT_JUDGED}: {broke or 'no draft'})"}
    return {"verdicts": {key: verdict}}
