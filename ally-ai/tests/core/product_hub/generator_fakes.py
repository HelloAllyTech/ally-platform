"""Deterministic stand-ins for the generator's models: a rule-following chat model
(main agent, namer, researcher loop, drafter, reviewer) and a topic embedder.

They test the wiring and every rule code enforces, not model quality: the live eval
(`scripts/product_hub_generator_eval.py`) measures that on real Gemini.
"""

from __future__ import annotations

import hashlib
import json
import math
import re
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from langchain_core.language_models import BaseChatModel
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage
from langchain_core.outputs import ChatGeneration, ChatResult
from langchain_core.utils.function_calling import convert_to_openai_tool
from pydantic import Field

from app.core.product_hub.generator.session_skills import (
    DESIGN_PARTS,
    MARKS,
    SPECIALISTS,
)

TOPICS: Dict[str, List[str]] = {
    "offline": [
        "offline",
        "signal drops",
        "network",
        "no connection",
        "reconnect",
        "internet",
        "back online",
    ],
    "supervise": [
        "team view",
        "my team",
        "team is doing",
        "team overview",
        "supervisors visit",
        "across my team",
    ],
    "pdf": ["pdf"],
    "leaderboard": ["leaderboard", "ranking"],
    "calendar": ["calendar"],
    "darkmode": ["dark mode"],
    # Piece 7: a theme only packed signals raise (no note behind it).
    "language": ["wrong language", "replies in english", "hindi learners"],
}
TITLES = {
    "offline": (
        "Work lost when offline",
        "Counsellors lose practice work when the network drops.",
    ),
    "supervise": (
        "No view across my team",
        "Supervisors cannot see trends across my team.",
    ),
    "pdf": ("Export reports as pdf", "People want session reports as pdf."),
    "leaderboard": ("Learner leaderboard ranking", "Learners want a leaderboard."),
    "calendar": ("Calendar sync for practice", "Practice is not in the calendar."),
    "darkmode": ("Dark mode", "The screen is too bright: dark mode."),
    "language": (
        "Roleplays answer in the wrong language",
        "Hindi learners get replies in English.",
    ),
}
#: What a rewritten answer says (the reviewer then passes it).
REWRITTEN = "now with the detail."
GOALS = {"offline": "goal-field", "supervise": "goal-supervise"}
DIMS = 24


def topics_of(text: str) -> List[str]:
    t = (text or "").lower()
    return [k for k, words in TOPICS.items() if any(w in t for w in words)]


def topic_embed(text: str) -> List[float]:
    """offline and supervise share a dimension, so a note on both sits close to
    each (cos 0.82) while the two themes stay apart (cos 0.5)."""
    v = [0.0] * DIMS
    found = topics_of(text)
    index = {k: i for i, k in enumerate(TOPICS)}
    for k in found:
        v[index[k]] = 1.0
        if k in ("offline", "supervise"):
            v[len(TOPICS)] = 1.0
    if not found:
        h = int(hashlib.sha256(text.encode()).hexdigest(), 16)
        v[len(TOPICS) + 1 + h % (DIMS - len(TOPICS) - 1)] = 1.0
    n = math.sqrt(sum(x * x for x in v)) or 1.0
    return [x / n for x in v]


async def fake_embedder(model: str, texts: List[str]) -> List[List[float]]:
    return [topic_embed(t) for t in texts]


async def fake_same_change(run, key, text, candidates):
    """The decision model's duplicate check in the planted world: the same topic is
    the same change."""
    from app.core.product_hub.generator.signals import cosine

    v = topic_embed(text)
    return [
        0.95 if cosine(v, topic_embed(f"{t}. {p}")) >= 0.85 else 0.05
        for t, p in candidates
    ]


def _ai(text: str = "", calls: Optional[List[Dict[str, Any]]] = None) -> AIMessage:
    return AIMessage(
        content=text,
        tool_calls=[
            {
                "name": c["name"],
                "args": c.get("args", {}),
                "id": f"call-{i}-{c['name']}",
            }
            for i, c in enumerate(calls or [])
        ],
        usage_metadata={
            "input_tokens": 2000,
            "output_tokens": 300,
            "total_tokens": 2300,
        },
    )


def _payload(messages) -> Dict[str, Any]:
    text = str(
        next(m for m in reversed(messages) if isinstance(m, HumanMessage)).content
    )
    start = text.find("{")
    return json.loads(text[start:]) if start >= 0 else {}


def _question(p: Dict[str, Any]) -> Dict[str, Any]:
    """What the question call decides, by the words of the check that failed."""
    words = {"evidence bar": "evidence", "empty": "answer", "fits_strategy": "goal"}
    kind = next((k for w, k in words.items() if w in p["checkFailed"]), "source")
    return {
        "worthAsking": "yes" if kind in p["kinds"] else "no",
        "why": "People clearly have this problem.",
        "kind": kind,
        "question": f"What would you add ({len(p['answersSoFar']) + 1})?",
        "suggestedAnswers": ["It happens often", "It happened once"],
        "understood": "Trainers retype scores.",
        "missing": "How often it happens.",
        "unsure": p["leftEmpty"],
    }


TOO_SMALL = "This looks too small, because one click fixes it."


def one_page(metrics: List[Dict[str, Any]], over: Dict[str, Any]) -> Dict[str, Any]:
    """A page that passes, with `over` laid on its bet."""
    by = datetime.now(timezone.utc).date() + timedelta(days=60)
    return {
        "bet": {
            "build": "An export to a sheet",
            "who": "Trainers",
            "metricId": metrics[0]["id"],
            "to": "45%",
            "by": by.isoformat(),
            "because": "Retyping is what stops them.",
            "becauseRefs": ["made-up"],
            "collect": "",
            **over,
        },
        "objection": {"text": "Few would use it.", "answer": "Six asked for it."},
        "effort": {"size": "small", "why": "One button."},
        "sees": ["An Export button on the scores page."],
        "check": {"kind": "before_after", "why": "Few people.", "how": "Four weeks."},
    }


class RuleModel(BaseChatModel):
    """Answers from the bound tools and the conversation, like a careful agent."""

    bound: List[str] = Field(default_factory=list)
    log: List[str] = Field(default_factory=list)
    fail_main: bool = False
    #: 12-18: the orchestrator names only its first draft to the reviewer, as on prod.
    review_first_only: bool = False
    #: Criteria whose first answer fails its check, and ones no rewrite can fix.
    first_unmet: List[str] = Field(default_factory=list)
    never_met: List[str] = Field(default_factory=list)
    #: 12-23: titles of what doesn't fit the definitions, when it is asked.
    unfit: List[str] = Field(default_factory=list)
    misfit: str = "too_small"
    #: 12-25: titles the definitions pull both ways on.
    borderline: List[str] = Field(default_factory=list)
    #: review question -> how many reviews still answer it "no".
    say_no: Dict[str, int] = Field(default_factory=dict)
    #: A sentence the drafter gives no source for.
    bare: Optional[str] = None
    #: Criteria the drafter and every rewrite leave empty.
    empty: List[str] = Field(default_factory=list)
    #: What the question (over `_question`) and lesson calls answer; requests by tool.
    question: Dict[str, Any] = Field(default_factory=dict)
    lessons: List[Dict[str, Any]] = Field(default_factory=list)
    #: The new words for a lesson that is rewritten or merged.
    new_lesson: str = ""
    asked: Dict[str, List[str]] = Field(default_factory=dict)
    #: 12-29: changes to the first one page and to the rewritten one; what the critic
    #: says no to (check -> how many times), and the non-goal it says this breaks.
    page: Dict[str, Any] = Field(default_factory=dict)
    better_page: Dict[str, Any] = Field(default_factory=dict)
    critic_no: Dict[str, int] = Field(default_factory=dict)
    #: The word it uses for those: "no", or "fix" for what could be better.
    critic_word: str = "no"
    breaks: str = "none"
    #: A bet on a direct result: what its critic adds (title of a PRD with the same
    #: cause, and whether it is only a bug; `critic_no` counts keeps_note too).
    same_cause: Optional[str] = None
    bug: bool = False
    #: Its other answers: whether that PRD leaves this one's problem, what the number
    #: counts, and whether it is only the team's own decision.
    still_needed: str = "no"
    counts: str = "own"
    internal: bool = False
    #: 12-31, a session (session.py): the evaluator's marks per version (one number for
    #: all, or per mark; the last one repeats), and what the lead does instead of the
    #: usual: turns of (tool, args), then the usual.
    marks: List[Any] = Field(default_factory=lambda: [5])
    turns: List[Any] = Field(default_factory=list)
    lead_breaks: bool = False
    #: What the judge of a wish to close says, one per time ("yes" when used up), and
    #: the claims its evaluator finds no fact for, per version.
    close_holds: List[str] = Field(default_factory=list)
    unsupported: List[Any] = Field(default_factory=list)
    still_there: List[int] = Field(default_factory=list)
    smaller: str = ""
    changes: str = "product"
    #: For an idea a plan chose, per version: people lost, helped, and left undecided.
    sizes: List[Dict[str, Any]] = Field(default_factory=list)
    #: The name of the design that is picked (the second of three, unless said).
    picks: str = "Design 1"
    repairs: List[str] = Field(default_factory=list)
    #: Whether what is unknown is for a person to answer.
    person_knows: str = "yes"
    #: The first look, before the lead starts.
    screen: Dict[str, Any] = Field(default_factory=dict)
    #: What the sceptic says of the direction before the first version.
    way_holds: List[str] = Field(default_factory=list)

    @property
    def _llm_type(self) -> str:
        return "rule"

    def bind_tools(self, tools, *, tool_choice=None, **kwargs):
        clone = self.model_copy()
        clone.bound = [convert_to_openai_tool(t)["function"]["name"] for t in tools]
        clone.log = self.log
        clone.asked, clone.say_no = self.asked, self.say_no
        clone.critic_no = self.critic_no
        clone.marks, clone.turns = self.marks, self.turns
        clone.close_holds, clone.unsupported = self.close_holds, self.unsupported
        clone.way_holds, clone.sizes = self.way_holds, self.sizes
        return clone

    def _generate(self, messages, stop=None, run_manager=None, **kwargs) -> ChatResult:
        msg = self._answer(messages)
        self.log.append(",".join(self.bound) or "plain")
        return ChatResult(generations=[ChatGeneration(message=msg)])

    async def _agenerate(self, messages, stop=None, run_manager=None, **kwargs):
        return self._generate(messages, stop, run_manager, **kwargs)

    # --- policies --------------------------------------------------------------

    @staticmethod
    def _why_lost(name: str, messages) -> Dict[str, Any]:
        """Two causes, of which the one that wasn't given holds."""
        if name == "submit_doubt":
            one = {"ifTrue": "We would see it.", "question": "Of them, how many?"}
            return {
                "causes": [
                    {**one, "cause": "No export.", "desk": "code"},
                    {**one, "cause": "Nobody came.", "desk": "analytics"},
                    {**one, "cause": "The moon.", "desk": "oracle"},
                ]
            }
        ref = {"refs": ["made-up"]}
        return {
            "causes": [
                {"cause": "No export.", "verdict": "falls", "explains": "2", **ref},
                {"cause": "Nobody came.", "verdict": "holds", "explains": "30", **ref},
            ],
            "cause": "Most never came.",
            "people": "Thirty who never came.",
            "way": "Start it for them.",
            "number": "People who start: 10 of 40.",
            "effect": "Ten more.",
            "goOn": "yes",
            "why": "The counts say so.",
        }

    def _answer(self, messages) -> AIMessage:
        b = set(self.bound)
        for tool in b:
            self.asked.setdefault(tool, []).append(str(messages[-1].content))
        if "publish_prd" in b:
            return self._lead(messages)
        if "submit_answers" in b:
            return self._desk(messages)
        if "submit_doubt" in b or "submit_settle" in b:
            [name] = b
            return _ai(calls=[{"name": name, "args": self._why_lost(name, messages)}])
        if "submit_designs" in b:
            one = {k: f"{k} said." for k in DESIGN_PARTS}
            designs = [
                {**one, "name": f"Design {i}", "experience": f"They get {i}."}
                for i in range(4)
            ]
            return _ai(calls=[{"name": "submit_designs", "args": {"designs": designs}}])
        if "submit_pick" in b:
            args = {"best": self.picks, "why": "It reaches them all."}
            args.update(improve=["Do it for them."], others=["Design 0 waits."])
            ask = "How many practise again within a week?"
            args["counts"] = [{"what": "People who come back", "question": ask}]
            return _ai(calls=[{"name": "submit_pick", "args": args}])
        if "submit_evaluation" in b:
            m = self.marks.pop(0) if len(self.marks) > 1 else self.marks[0]
            args = {
                k: {
                    "why": f"{k} was read.",
                    "score": m.get(k, 5) if isinstance(m, dict) else m,
                    "fix": f"Mend the {k}.",
                }
                for k in MARKS
            }
            args.update(checked="All.", biggestWeakness="It is thin.")
            args["repairedBy"] = "facts"
            args["wouldPassAs"] = self.smaller
            args["changes"] = self.changes
            args["repairs"] = self.repairs
            args.update(self.sizes.pop(0) if self.sizes else {})
            args["unsupported"] = self.unsupported.pop(0) if self.unsupported else []
            return _ai(calls=[{"name": "submit_evaluation", "args": args}])
        if "submit_claims" in b:
            args = {"why": "Read.", "stillThere": self.still_there}
            return _ai(calls=[{"name": "submit_claims", "args": args}])
        if "submit_direction" in b:
            holds = self.way_holds.pop(0) if self.way_holds else "yes"
            args = {"why": "It hides the cause.", "holds": holds}
            args["instead"] = "Repair the cause."
            return _ai(calls=[{"name": "submit_direction", "args": args}])
        if "submit_screen" in b:
            args = {"why": "Read.", "forPeople": "Work kept.", "kind": "product"}
            args["more"] = "no"
            args.update(self.screen)
            return _ai(calls=[{"name": "submit_screen", "args": args}])
        if "submit_person" in b:
            args = {"why": "It is a count.", "personKnows": self.person_knows}
            return _ai(calls=[{"name": "submit_person", "args": args}])
        if "submit_close" in b:
            holds = self.close_holds.pop(0) if self.close_holds else "yes"
            args = {"why": "So it is.", "holds": holds, "instead": "Ask the code."}
            return _ai(calls=[{"name": "submit_close", "args": args}])
        for name, who in SPECIALISTS.items():
            if f"submit_{name}" in b:
                args = {k: f"{name}: {k}." for k, _ in who.parts}
                args.update(conclusion=f"Do as {name} says.", refs=["made-up"])
                args["askNext"] = ["How many?"]
                return _ai(calls=[{"name": f"submit_{name}", "args": args}])
        if "submit_question" in b:
            args = {**_question(_payload(messages)), **self.question}
            return _ai(calls=[{"name": "submit_question", "args": args}])
        if "submit_lessons" in b:
            args = {"lessons": self.lessons}
            return _ai(calls=[{"name": "submit_lessons", "args": args}])
        if "submit_lesson" in b:
            args = {"text": self.new_lesson}
            return _ai(calls=[{"name": "submit_lesson", "args": args}])
        if "submit_without" in b:
            p = _payload(messages)
            args = {
                "title": p["title"],
                "summary": p["summary"],
                "answers": {k: f"{k}: without it." for k in p["answers"]},
                "userStories": p["userStories"],
            }
            return _ai(calls=[{"name": "submit_without", "args": args}])
        if "submit_names" in b:
            return self._names(_payload(messages))
        if "submit_draft" in b:
            return self._draft(_payload(messages))
        if "submit_one_page" in b:
            p = _payload(messages)
            over = self.better_page if p.get("whatWentWrong") else self.page
            args = {
                "onePage": one_page(p["metrics"], over),
                "miniPrd": {
                    "userStories": ["A trainer can export."],
                    "existing": [],
                    "notIncluded": ["Printing."],
                },
            }
            return _ai(calls=[{"name": "submit_one_page", "args": args}])
        if "submit_critique" in b:
            args = {"against": {"id": self.breaks, "evidence": "It is this."}}
            for k in ("believable", "objection_answered", "not_built", "checkable"):
                no = self.critic_no.get(k, 0) > 0
                if no:
                    self.critic_no[k] -= 1
                args[k] = {
                    "answer": self.critic_word if no else "yes",
                    "evidence": f"{k} is weak." if no else f"{k} holds.",
                }
            also = _payload(messages).get("alsoWaiting") or []
            lost = self.critic_no.get("keeps_note", 0) > 0
            if lost:
                self.critic_no["keeps_note"] -= 1
            args.update(
                keeps_note={
                    "answer": "fix" if lost else "yes",
                    "evidence": "The pilot was lost." if lost else "Kept.",
                },
                plain_bug={
                    "answer": "yes" if self.bug else "no",
                    "evidence": "It crashes.",
                },
                same_cause={
                    "id": next(
                        (w["id"] for w in also if w["title"] == self.same_cause),
                        "none",
                    ),
                    "still_needed": self.still_needed,
                    "evidence": "One cause.",
                },
                result_counts={"answer": self.counts, "evidence": "It counts opens."},
                internal={
                    "answer": "yes" if self.internal else "no",
                    "evidence": "It is a policy.",
                },
            )
            return _ai(calls=[{"name": "submit_critique", "args": args}])
        if "submit_rewrite" in b:
            p = _payload(messages)
            return _ai(
                calls=[
                    {
                        "name": "submit_rewrite",
                        "args": {
                            "answers": {
                                f["key"]: f"{f['key']}: {REWRITTEN}"
                                for f in p["failed"]
                                if f["key"] not in self.empty
                            },
                            "notIncluded": ["The rest of the work."],
                            **(
                                {"onePage": one_page(p["metrics"], self.better_page)}
                                if p.get("metrics")
                                else {}
                            ),
                            "claims": [
                                {
                                    "section": p["failed"][0]["key"],
                                    "text": "Said in the notes.",
                                    "signalRefs": [p["signals"][0]["ref"], "nope"],
                                }
                            ],
                        },
                    }
                ]
            )
        if "submit_review" in b:
            yes = {"answer": "yes", "evidence": "the cited notes say so"}
            p = _payload(messages)

            def said(check: str):
                if self.say_no.get(check, 0) <= 0:
                    return yes
                self.say_no[check] -= 1
                return {"answer": "no", "evidence": f"{check} is not shown."}

            asked = str(messages[-1].content)
            mine = set(topics_of(p["draft"]["title"]))
            same = [
                o["code"]
                for o in p.get("similarOpportunities") or []
                if mine & set(topics_of(o["title"]))
            ]
            checks = {}
            for c in p.get("caseCriteria") or []:
                text = p["draft"]["prd"].get(c["key"]) or ""
                bad = c["key"] in self.never_met or (
                    c["key"] in self.first_unmet and REWRITTEN not in text
                )
                checks[c["key"]] = (
                    {"answer": "no", "evidence": f"{c['key']} is vague."}
                    if bad
                    else yes
                )
            return _ai(
                calls=[
                    {
                        "name": "submit_review",
                        "args": {
                            "supported": said("supported"),
                            "not_duplicate": (
                                {"answer": "no", "evidence": f"Same as {same[0]}"}
                                if same
                                else yes
                            ),
                            "fits_strategy": said("fits_strategy"),
                            **(
                                {
                                    "good_opportunity": (
                                        {
                                            "answer": "no",
                                            "evidence": TOO_SMALL,
                                            "problem": self.misfit,
                                        }
                                        if p["draft"]["title"] in self.unfit
                                        else (
                                            {
                                                "answer": "borderline",
                                                "evidence": TOO_SMALL,
                                            }
                                            if p["draft"]["title"] in self.borderline
                                            else yes
                                        )
                                    )
                                }
                                if "good_opportunity" in asked
                                else {}
                            ),
                            **({"checklist": checks} if checks else {}),
                        },
                    }
                ]
            )
        if "submit_findings" in b:
            return self._research(messages)
        if "submit_facts" in b:
            return self._look_up(messages)
        if "submit_cards" in b:
            p = _payload(messages)
            return _ai(
                calls=[
                    {
                        "name": "submit_cards",
                        "args": {
                            "cards": [
                                {
                                    "themeKey": t["themeKey"],
                                    "why": f"{t['title']} costs people time.",
                                    "size": t["evidence"],
                                    "fits": "no" if t["title"] in self.unfit else "yes",
                                    "whyNot": (
                                        "One click." if t["title"] in self.unfit else ""
                                    ),
                                }
                                for t in p["themes"]
                            ]
                        },
                    }
                ]
            )
        if "task" in b:
            if self.fail_main:
                raise RuntimeError("main agent model is down")
            return self._main(messages)
        return _ai("ok")

    def _lead(self, messages) -> AIMessage:
        """Research and frame, write, evaluate; then publish, or write once more."""
        if self.lead_breaks:
            raise RuntimeError("the lead's model is down")
        if self.turns:
            turn = self.turns.pop(0)
            return _ai(calls=[{"name": n, "args": a} for n, a in turn])
        said = [
            (m.name, json.loads(str(m.content)))
            for m in messages
            if isinstance(m, ToolMessage)
        ]
        names = [n for n, _ in said]
        last, body = said[-1] if said else (None, {})
        if "write_prd" not in names and "research" not in names:
            ask = {"questions": ["How many lose work offline, and is it known?"]}
            return _ai(
                calls=[
                    {"name": "research", "args": {"desk": d, **ask}}
                    for d in ("analytics", "code", "web", "library")
                ]
                + [
                    {"name": "consult", "args": {"specialist": x, "task": "Do it."}}
                    for x in ("problem", "options", "measure", "experience")
                ]
            )
        if last == "evaluate_prd" and body.get("goodEnough"):
            return _ai(calls=[{"name": "publish_prd"}])
        if names.count("write_prd") >= 2 and last != "write_prd":
            args = {"reason": "It stayed thin.", "kind": "few_people"}
            return _ai(calls=[{"name": "close_session", "args": args}])
        if last == "write_prd":
            return _ai(calls=[{"name": "evaluate_prd"}])
        args = {"direction": "Keep the work safe on the phone."}
        return _ai(calls=[{"name": "write_prd", "args": args}])

    def _desk(self, messages) -> AIMessage:
        """Asks its tool once, then answers with what came back, word for word."""
        results = [m for m in messages if isinstance(m, ToolMessage)]
        if not results:
            tool = next(t for t in self.bound if t != "submit_answers")
            field = "question" if "ask" in tool else "query"
            return _ai(calls=[{"name": tool, "args": {field: "offline network"}}])
        items = json.loads(str(results[-1].content)).get("items") or []
        facts = [{"ref": i["sourceRef"], "quote": i["text"]} for i in items]
        facts.append({"ref": "made-up", "quote": "Everyone does."})
        answer = {
            "question": 1,
            "found": "yes",
            "answer": "Some people do.",
            "facts": facts,
        }
        return _ai(calls=[{"name": "submit_answers", "args": {"answers": [answer]}}])

    def _names(self, p: Dict[str, Any]) -> AIMessage:
        themes = []
        for c in p["clusters"]:
            by_topic: Dict[str, List[str]] = {}
            for n in c["notes"]:
                for t in topics_of(n["text"]):
                    by_topic.setdefault(t, []).append(n["ref"])
            for n in c.get("nearbyNotesFromOtherClusters") or []:
                for t in topics_of(n["text"]):
                    if t in by_topic:
                        by_topic[t].append(n["ref"])
            for topic, members in by_topic.items():
                title, problem = TITLES[topic]
                themes.append(
                    {
                        "cluster": c["cluster"],
                        "key": topic,
                        "title": title,
                        "problem": problem,
                        "members": members,
                    }
                )
        return _ai(calls=[{"name": "submit_names", "args": {"themes": themes}}])

    def _draft(self, p: Dict[str, Any]) -> AIMessage:
        key = p["theme"]["key"]
        refs = [s["ref"] for s in p["signals"] if s.get("bears") != "contradicts"]
        people = p["peopleYouMayAsk"]
        recipients = []
        for why in ("author", "expertise", "similar_work"):
            hit = next((x for x in people if x["why"] == why), None)
            if hit:
                recipients.append({"userId": hit["userId"], "why": why})
        args = {
            "title": p["theme"]["title"],
            "summary": f"{p['theme']['problem']} It matters to those who wrote in.",
            "strategyGoalId": GOALS.get(re.sub(r"-\d+$", "", key), "none"),
            **({"typeKey": p["types"][1]["key"]} if p.get("types") else {}),
            "prd": {
                s: "" if s in self.empty else f"{s}: from the notes."
                for s in p.get("requiredSections")
                or [c["key"] for c in p.get("caseCriteria") or []]
            },
            "miniPrd": {
                "userStories": ["A counsellor can keep notes with no network."],
                "existing": [
                    {
                        "text": "Scribe keeps a draft on the phone.",
                        "signalRefs": [
                            s["ref"]
                            for s in p["signals"]
                            if s.get("source") == "codebase"
                        ],
                    },
                    # Cites nothing the lookup returned: dropped.
                    {"text": "Ally has offline sync.", "signalRefs": refs[:1]},
                ],
                "notIncluded": ["Supervisor reports."],
            },
            "claims": [
                {
                    "section": (
                        p["caseCriteria"][1]["key"]
                        if p.get("caseCriteria")
                        else "problem"
                    ),
                    "text": p["theme"]["problem"],
                    "signalRefs": refs,
                },
                *(
                    [{"section": "scope", "text": self.bare, "signalRefs": []}]
                    if self.bare
                    else []
                ),
            ],
            "questions": [
                {
                    "text": "How often does this happen?",
                    "proposedAnswers": ["Daily", "Weekly"],
                    "recipients": recipients[:2],
                    **(
                        {"criterionKey": p["caseCriteria"][0]["key"]}
                        if p.get("caseCriteria")
                        else {}
                    ),
                },
                *(
                    [
                        {
                            "text": "Which goal?",
                            "proposedAnswers": ["A", "B"],
                            "recipients": recipients[:1],
                            "criterionKey": "not-a-criterion",
                        }
                    ]
                    if p.get("caseCriteria")
                    else []
                ),
            ],
        }
        if p.get("metrics"):
            args["onePage"] = one_page(p["metrics"], self.page)
        return _ai(calls=[{"name": "submit_draft", "args": args}])

    def _research(self, messages) -> AIMessage:
        tools = [t for t in self.bound if t != "submit_findings"]
        results = [m for m in messages if isinstance(m, ToolMessage)]
        if not results and tools:
            question = str(messages[-1].content)
            topic = (topics_of(question) or ["none"])[0]
            query = " ".join(TOPICS.get(topic, ["x"]))
            return _ai(calls=[{"name": t, "args": {"query": query}} for t in tools])
        findings = []
        for m in results:
            try:
                data = json.loads(m.content)
            except ValueError:
                continue
            items = (data.get("items") or []) if isinstance(data, dict) else []
            for r in items:  # G3's answer: {ok, source, items: [{sourceRef, ...}]}
                findings.append(
                    {
                        "ref": r["sourceRef"],
                        "quote": r["text"][:80],
                        "bears": "confirms",
                    }
                )
        return _ai(calls=[{"name": "submit_findings", "args": {"findings": findings}}])

    def _look_up(self, messages) -> AIMessage:
        results = [m for m in messages if isinstance(m, ToolMessage)]
        if not results:
            topic = (topics_of(str(messages[-1].content)) or ["none"])[0]
            args = {"where": "product", "query": " ".join(TOPICS.get(topic, ["x"]))}
            return _ai(calls=[{"name": "hub_gen_codebase", "args": args}])
        items = json.loads(results[0].content).get("items") or []
        facts = [{"ref": i["sourceRef"], "quote": i["text"]} for i in items]
        # What code must refuse: a ref no tool returned, and words no tool said.
        facts.append({"ref": "codebase:made-up", "quote": "x"})
        if items:
            facts.insert(0, {"ref": items[-1]["sourceRef"], "quote": "Invented words"})
        return _ai(calls=[{"name": "submit_facts", "args": {"facts": facts}}])

    def _main(self, messages) -> AIMessage:
        done = [m for m in messages if isinstance(m, ToolMessage)]
        grouping = next(
            (str(m.content) for m in done if "over the bar" in str(m.content)), ""
        )
        over = re.findall(r"^- ([a-z0-9-]+): .*meets the bar", grouping, re.M)
        below = re.findall(
            r"^- ([a-z0-9-]+): .*below the bar: ([^;)]*)", grouping, re.M
        )
        research = next(
            (str(m.content) for m in done if "Research done" in str(m.content)), ""
        )
        lifted = re.findall(r"^- ([a-z0-9-]+): .*now meets the bar", research, re.M)
        to_draft = over + [k for k in lifted if k not in over]
        step = len(done)
        # Piece 9: the scout groups and researches, then finishes (code picks).
        scouting = "Do not write drafts or cards" in str(messages[0].content)
        if scouting and step == 2:
            step = 4
        if step == 0:
            return _ai(
                calls=[
                    {
                        "name": "task",
                        "args": {
                            "subagent_type": "grouping",
                            "description": "Group this week's signals.",
                        },
                    }
                ]
            )
        if step == 1:
            return _ai(
                calls=[
                    {
                        "name": "task",
                        "args": {
                            "subagent_type": "researcher",
                            # Over the bar, and below it where research may lift it.
                            "description": "Research "
                            + ", ".join(over + [k for k, _ in below]),
                        },
                    }
                ]
            )
        if step == 2:
            return _ai(
                calls=[
                    {
                        "name": "task",
                        "args": {
                            "subagent_type": "drafter",
                            "description": "Draft " + ", ".join(to_draft),
                        },
                    }
                ]
            )
        if step == 3:
            return _ai(
                calls=[
                    {
                        "name": "task",
                        "args": {
                            "subagent_type": "reviewer",
                            "description": "Review "
                            + ", ".join(
                                to_draft[:1] if self.review_first_only else to_draft
                            ),
                        },
                    }
                ]
            )
        if step == 4:
            first = _payload(
                messages[:1] + [m for m in messages if isinstance(m, HumanMessage)][:1]
            )
            # A live prompt may still ask for these; `finish` leaves them out.
            lessons = [
                {
                    "decisionId": d["decisionId"],
                    "lesson": "The owner rejected this: " + d["feedback"][:80],
                }
                for d in first.get("newOwnerDecisions") or []
            ]
            return _ai(
                calls=[
                    {
                        "name": "finish",
                        "args": {
                            "watching": [
                                {"themeKey": k, "missing": m} for k, m in below
                            ],
                            "lessons": lessons,
                        },
                    }
                ]
            )
        return _ai("Done.")


def models_factory(model: RuleModel):
    def build(name: str, max_tokens: int, **_: Any):
        return model

    return build
