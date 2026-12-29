"""Load → classify → plan, for one builder message (AF1-LOOP-DESIGN.md §4a).

One node in the graph: it reads the run's context from ally-be, sorts the message
(code first, the classify prompt only when code can't), then asks the plan prompt for
one JSON action at a time. Look tools run here (reads); change tools become planned
steps, checked against the reads, that `propose` turns into cards. Nothing is
written here. The planner rides in the runtime context, so tests give a scripted one.
"""

from __future__ import annotations

import json
import logging
import re
import uuid
from typing import Any, Dict, List, Literal, Optional, Protocol, Union

from langgraph.runtime import get_runtime
from pydantic import BaseModel, Field

from app.core.copilot_graph.analysis import analysis_lines, analysis_outputs
from app.core.copilot_graph.analysis import for_plan as _for_plan
from app.core.copilot_graph.analysis import (
    my_bots_lines,
    my_bots_outputs,
    unknown_slots,
)
from app.core.copilot_graph.gateway import CopilotRunContext
from app.core.copilot_graph.releases import RELEASE_LOOK_TOOLS, release_lines
from app.core.copilot_graph.reports import my_reports_lines, needs_you_lines
from app.core.copilot_graph.state import CopilotState, OutwardLine, Step
from app.core.copilot_graph.tool_catalogue import (
    CARE_TOOLS,
    CATALOGUE,
    LIST_TOOLS,
    PAGE_TOOLS,
    RULE_TOOLS,
    SEARCH_TOOLS,
    SHELF_TOOLS,
    core_tools,
    kinds,
    search,
    tool_lines,
)

logger = logging.getLogger(__name__)

#: The most plan passes in one turn (reads included).
MAX_PASSES = 6
#: How much of the turn's reads the planner sees (a whole settings overview fits).
READS_CHARS = 9000
LOOK_TOOLS = kinds("look")
#: Changes planned as steps; set_exact_answer is built here over set_field.
CHANGE_TOOLS = tuple(t for t in kinds("change") if t != "set_exact_answer")
LANGUAGE_NAMES = {
    "en": "English",
    "hi": "Hindi (Devanagari script)",
    "mr": "Marathi (Devanagari script)",
    "hinglish": "Hinglish (Hindi in Latin letters)",
}
#: Closers code can tell apart without a model (P-9): nothing is written.
CLOSERS = {
    "ok",
    "okay",
    "thanks",
    "thank you",
    "that's all",
    "thats all",
    "no that's all",
    "nothing else",
    "bas",
    "bas itna hi",
    "theek hai",
    "thik hai",
    "ठीक है",
    "बस",
    "धन्यवाद",
    "ठीक आहे",
    "बस्स",
    "नाही, एवढंच",
}
#: How a fact's source is named, by the tool that read it.
#: NOTES.md's head at most this long in the plan (the gateway already cuts it to ~2 KB).
NOTES_CHARS = 1200


def _notes_head(context: Dict[str, Any]) -> str:
    """This bot's NOTES.md head from the run's context (AF1 §9), or "none"."""
    notes = ((context.get("memory") or {}).get("NOTES.md") or {}).get("head") or ""
    notes = str(notes).strip()
    return notes[-NOTES_CHARS:] if notes else "none"


READ_LABELS = {
    "read_bot": "your bot's settings",
    "get_allowed_actions": "what you may do",
    "read_history": "History",
    "get_readiness": "the go-live checklist",
    "get_usage": "the usage records",
    "read_memory": "the Copilot's notes",
    "search_knowledge": "the bot's knowledge",
    "find_fact": "the bot's knowledge and settings",
    "check_rules": "the Rules screen's checks",
    "find_shelf_parts": "the shelf",
    "run_test": "Try it",
    "run_checkup": "the Checkup",
    "check_session": "the guided session's checks",
    "analyze": "your bot's records",
    "my_bots": "your bots' numbers",
    "needs_you": "your bots' numbers",
    #: SV3-32: the questions it couldn't answer.
    "unanswered_questions": "the questions it couldn't answer",
    "my_reports": "your reports",
    "check_changes": "the behaviour check",
    "my_releases": "your bot's releases",
    "action_log": "History",
    SEARCH_TOOLS: "the Copilot's tools",
    # SV3-11 (E-17): every look tool has a plain source, one ally-be words in four
    # languages; an unlabelled one showed its tool name ("(from read_bot_files)").
    "read_bot_files": "your bot's settings",
    "run_safety_check": "your bot's records",
    "test_bot": "your bot's records",
    "read_evidence": "your bot's records",
    "load_skill": "the Copilot's notes",
}
#: A refusal's reason key → the fixed text that says it (TEXTS-AF1.md §3).
REFUSAL_TEXTS = {
    "crisis_text": "R-3",
    "locked_rule": "R-4",
    "send": "R-5",
    "publish": "R-6",
    #: SV3-5 (E-11): opening the chat page to anyone with the link is not publishing;
    #: who can chat is set on Share (R-14), not the Publish button (R-6).
    "open_access": "R-14",
    "terms": "R-7",
    "clinical": "R-8",
    "role": "R-1",
    "creator_only": "R-1",
    "not_yet": "R-11",
    #: AF3-M: a bot outside THE BOTS (never said whose, or whether it exists).
    "not_theirs": "XB-5",
}


class Classified(BaseModel):
    kind: Literal["request", "answer", "closer", "correction"] = "request"
    intent: Optional[str] = None
    targets: List[str] = Field(default_factory=list)


#: The optional arguments a tool call may carry, in this order.
ARG_KEYS = (
    "field",
    "event_id",
    "query",
    "question",
    "answer_en",
    "answer",
    # AF2 step 3: passages, Restore and the screen to open.
    "passage_id",
    "old",
    "new",
    "text",
    "to",
    "screen",
    "list",
    "source",
    # AF2 step 4: a screen tool's operation, and a new name.
    "op",
    "name",
)

#: S-77: parts ToolArgs declares that `as_dict` used to drop, so test_bot never got its
#: tier, yes or language, add_source its address, and the shelf its rows or words.
MORE_ARG_KEYS = (
    "tier",
    "language",
    "template",
    "answers",
    "rows",
    "row",
    "url",
    "id",
    "say",
    "languages",
)
#: S-77: yes/no parts, where false is a value too.
FLAG_ARG_KEYS = ("yes", "again")

#: AF2 step 4: a list change's typed parts (strict output has no free maps).
LIST_ARG_KEYS = (
    "label",
    "type",
    "required",
    "private",
    "bot_fills",
    "kind",
    "max",
    "fields",
    "look_up",
    "add",
    "change",
    #: SV3-20 (E-25): create_list's "whose entry it is" detail.
    "person",
)


#: AF2 step 4: Knowledge → Sources (ally-be's SOURCE_TOOLS) and their typed parts.
SOURCE_TOOLS = ("add_source", "remove_source", "reread_source")
SOURCE_ARG_KEYS = ("op", "source", "title", "text", "url", "value")

#: AF3-X: analyze's code and the datasets it reads.
ANALYZE_ARG_KEYS = ("code", "datasets", "bots")

#: AF3-R: the change tools for reports and watches (cards in the person's own thread).
REPORT_TOOLS = ("schedule_report", "watch_for", "stop_report")

#: AF3-R: a report's or a watch's parts; 0 (Sunday) and false are values too.
REPORT_ARG_KEYS = (
    "what",
    "frequency",
    "time",
    "weekday",
    "month_day",
    "bot",
    "event",
    "minutes",
    "every",
    "once",
)

#: AF3-L: roll back. SV3-6 (E-32): no publish_changes; publishing is
#: the owner's button (R-6).
RELEASE_TOOLS = ("roll_back",)

#: AF2 step 4: a chat page change's typed parts.
PAGE_ARG_KEYS = ("part", "title", "send", "emails")

#: AF2 step 4: a rule's typed parts (when, thens or a reply check, blanks, which rule).
RULE_ARG_KEYS = ("when", "then", "check", "n", "detail", "rule")

#: AF2 step 4: a shelf part's (and a note's) typed parts.
SHELF_ARG_KEYS = (
    "op",
    "value",
    "part",
    "title",
    "kind",
    "name",
    "list",
    "rule",
    "text",
    "rows",
    "n",
    "when",
    "say",
    "languages",
)


#: AF2 step 4: a new draft bot, a template, the Media screen (the gateway checks each).
BOT_TOOLS = ("create_bot", "use_template", "set_media")
BOT_ARG_KEYS = ("op", "name", "text", "template", "answers", "value", "title")
BOT_TARGETS = {"create_bot": "bot", "use_template": "template", "set_media": "media"}


_NEVER_WORDS = re.compile(
    r"\bnever\b|\bdon'?t ever\b|\bkabhi nahi?n?\b|\bkabhi mat\b"
    r"|कभी नहीं|कभी मत|कधीही नाही|कधीच",
    re.IGNORECASE,
)
_ALWAYS_WORDS = re.compile(
    r"\balways\b|\bhamesha\b|\bhumesha\b|हमेशा|नेहमी", re.IGNORECASE
)


def rule_kind_as_said(kind: Any, message: str) -> Any:
    """SV3-43: "never when …; say …" is a never rule that says something instead,
    not an always rule. The kind follows the person's own word when they said only
    one of the two."""
    if kind != "always":
        return kind
    if _NEVER_WORDS.search(message) and not _ALWAYS_WORDS.search(message):
        return "never"
    return kind


def _screen_of(tool: str) -> str:
    """The card's screen, for its target (the relay names it)."""
    return {
        "write_note": "note",
        "mark_checklist": "checklist",
        "edit_checkup": "checkup",
        "set_quick_replies": "replies",
        "plan_bot": "plan",
        "set_safety_pack": "safety",
        "set_safety_rule": "safety",
    }.get(tool, "shelf")


def _same_list_change(a: Dict[str, Any], b: Dict[str, Any]) -> bool:
    """The same change to the same list (a list named in another case is the same)."""

    def key(args: Dict[str, Any]) -> str:
        rest = {k: v for k, v in args.items() if k != "list"}
        rest["list"] = str(args.get("list", "")).lower()
        return json.dumps(rest, sort_keys=True, ensure_ascii=False)

    return key(a) == key(b)


#: The screens open_screen may name (ally-be's GUIDE_SCREENS): the relay names them.
SCREENS = (
    "knowledge",
    "knowledge_source",
    "safety",
    "setup_answers",
    "chat_page_look",
    "chat_page_address",
    "consent_questions",
    "ai_and_cost",
    "budget",
    "list",
    "campaigns",
    "contacts",
    "whatsapp",
    "whatsapp_templates",
    "support_access",
    "remove_or_archive",
)


class ToolArgs(BaseModel):
    """A tool's arguments in a fixed shape (strict structured output has no free maps).
    `value` is the new value; a list or a number may come as JSON text."""

    field: Optional[str] = None
    value: Optional[Union[str, float, bool, List[str]]] = None
    event_id: Optional[str] = None
    #: search_knowledge's words.
    query: Optional[str] = None
    #: set_exact_answer: the question; the answer in English and in their language.
    question: Optional[str] = None
    answer_en: Optional[str] = None
    answer: Optional[str] = None
    #: edit_passage / remove_passage: passage ids a read returned.
    passage_id: Optional[str] = None
    passage_ids: Optional[List[str]] = None
    #: edit_passage: the words now, and the words instead.
    old: Optional[str] = None
    new: Optional[str] = None
    #: add_passage: the words to add.
    text: Optional[str] = None
    #: restore_change: "before" (what it had before that change), "after" (what it set).
    to: Optional[Literal["before", "after"]] = None
    #: open_screen: the screen, and the list or source it shows.
    screen: Optional[str] = None
    list: Optional[str] = None
    source: Optional[str] = None
    #: AF2 step 4, the Lists screen: add | edit | remove | identity, and a new name.
    #: AF2 Part C: test_bot's tier, the builder's yes, a fresh run, the reply language.
    tier: Optional[str] = None
    yes: Optional[bool] = None
    again: Optional[bool] = None
    language: Optional[str] = None
    op: Optional[str] = None
    #: AF2 step 4: create_bot / use_template: a template's name, and its setup answers
    #: (a JSON object text).
    template: Optional[str] = None
    answers: Optional[str] = None
    #: AF2 step 4: edit_list_rows's entries (each a JSON object of details, or a title).
    rows: Optional[List[str]] = None
    row: Optional[str] = None
    name: Optional[str] = None
    #: AF2 step 4: add_source's web page address.
    url: Optional[str] = None
    #: A list's detail: its label and type, and its switches.
    label: Optional[str] = None
    type: Optional[str] = None
    required: Optional[bool] = None
    private: Optional[bool] = None
    bot_fills: Optional[bool] = None
    #: A list's rule: capacity | limit_per_person | unique, its most, its details.
    kind: Optional[str] = None
    max: Optional[int] = None
    #: SV3-20: create_list: each entry is one person's (a booking, a sign-up).
    person: Optional[bool] = None
    fields: Optional[List[str]] = None
    #: What the bot may do with a list in chats.
    look_up: Optional[Literal["on", "off"]] = None
    add: Optional[Literal["on", "off"]] = None
    change: Optional[Literal["on", "off"]] = None
    #: The chat page: which part (name | assistant_name | welcome | colour | bubble |
    #: theme), a start card's words and the message a tap sends, emails to invite.
    part: Optional[str] = None
    title: Optional[str] = None
    send: Optional[str] = None
    emails: Optional[str] = None
    #: A rule: its when, its thens (comma-separated), or a reply check; the blanks (a
    #: number, a detail to ask for); and which rule (key or words) to switch or remove.
    when: Optional[str] = None
    then: Optional[str] = None
    check: Optional[str] = None
    n: Optional[int] = None
    detail: Optional[str] = None
    rule: Optional[str] = None
    #: AF2 Part D: load_skill's skill id, from THE BOT's skills.
    id: Optional[str] = None
    #: AF2 step 4: a safety rule's words, and the crisis check's languages.
    say: Optional[str] = None
    languages: Optional[List[str]] = None
    #: AF3-X: analyze's Python, and the datasets it reads (names from analyze {}).
    code: Optional[str] = None
    datasets: Optional[List[str]] = None
    #: AF3-M: the bots a question covers: ["all"], or their names (analyze, my_bots).
    bots: Optional[List[str]] = None
    #: AF3-R: schedule_report's what and when, watch_for's bot, event, wait and checks.
    what: Optional[str] = None
    frequency: Optional[str] = None
    time: Optional[str] = None
    weekday: Optional[int] = None
    month_day: Optional[int] = None
    bot: Optional[str] = None
    event: Optional[str] = None
    minutes: Optional[int] = None
    every: Optional[str] = None
    once: Optional[bool] = None
    #: AF3-L: roll_back's release number.
    release: Optional[int] = None

    def as_dict(self) -> Dict[str, Any]:
        out: Dict[str, Any] = {}
        for key in ARG_KEYS:
            if getattr(self, key):
                out[key] = getattr(self, key)
        if self.passage_ids:
            out["passage_ids"] = [str(i) for i in self.passage_ids]
        # A list change's own parts: false and 0 are values too.
        for key in LIST_ARG_KEYS:
            if getattr(self, key) is not None:
                out[key] = getattr(self, key)
        for key in PAGE_ARG_KEYS + RULE_ARG_KEYS + ANALYZE_ARG_KEYS + MORE_ARG_KEYS:
            if getattr(self, key):
                out[key] = getattr(self, key)
        for key in FLAG_ARG_KEYS:
            if getattr(self, key) is not None:
                out[key] = getattr(self, key)
        for key in REPORT_ARG_KEYS:
            if getattr(self, key) is not None:
                out[key] = getattr(self, key)
        if self.release is not None:
            out["release"] = self.release
        if self.value is not None:
            value: Any = self.value
            if isinstance(value, str) and value[:1] in "[{":
                try:
                    value = json.loads(value)
                except ValueError:
                    pass
            out["value"] = value
        return out


class Fact(BaseModel):
    fact: str
    read: int


class PlanAction(BaseModel):
    action: Literal["call", "ask", "refuse", "answer", "done_planning"]
    tool: Optional[str] = None
    args: ToolArgs = Field(default_factory=ToolArgs)
    reason: Optional[str] = None
    text: Optional[str] = None
    options: List[str] = Field(default_factory=list)
    reason_key: Optional[str] = None
    detail: Optional[str] = None
    #: A "not_yet" refusal's screen, where the person can do it themselves.
    screen: Optional[str] = None
    facts: List[Fact] = Field(default_factory=list)
    #: An "ask" that is the interview's next question: its question_id.
    topic: Optional[str] = None


class Planner(Protocol):
    async def classify(self, inputs: Dict[str, str]) -> Classified: ...

    async def plan(self, inputs: Dict[str, str]) -> PlanAction: ...


def _line(text_id: str, source: str, **values: Any) -> OutwardLine:
    return {"text_id": text_id, "values": values, "source": source}


def closer_by_code(message: str) -> bool:
    plain = re.sub(r"[.!।?,]+", " ", message.strip().lower())
    return " ".join(plain.split()) in CLOSERS


def _summary(context: Dict[str, Any]) -> str:
    """Whether the bot is live, and its parts by name, label and choices (no values)."""
    bot = context.get("bot") or {}
    fields = [
        {k: f[k] for k in ("field", "label", "choices", "copilot_may_change") if k in f}
        for f in bot.get("fields") or []
        if isinstance(f, dict) and f.get("field")
    ]
    summary: Dict[str, Any] = {"live": bool(bot.get("live")), "fields": fields}
    # AF2 step 4: the lists, by name, with their details, rules and switches.
    if bot.get("lists"):
        summary["lists"] = bot["lists"]
    # AF2 step 7: the whole-bot plan being built, the next part first.
    if bot.get("plan"):
        summary["plan"] = bot["plan"]
    # AF2 Part D: the skills it may load, one `id: when to use it` line each.
    if bot.get("skills"):
        summary["skills"] = bot["skills"]
    return json.dumps(summary, ensure_ascii=False)


#: The person's language → the exact answer's own language key (Marathi has none yet).
EXACT_ANSWER_LANGUAGE = {"hi": "hi", "hinglish": "hi-latn"}


def _norm(text: str) -> str:
    return " ".join(str(text or "").lower().split()).strip(" ?.!")


async def _exact_answer_step(
    gateway: Any, args: "ToolArgs", language: str, reads: List[Dict[str, Any]]
) -> Optional[List[Dict[str, Any]]]:
    """The whole exact-answers list with one entry added or replaced by its question.

    The model names the question and the answer; the list, its ids and its shape are
    built here from a fresh read, so nothing else in it moves.
    """
    question = (args.question or "").strip()
    answer_en = (args.answer_en or "").strip()
    answer = (args.answer or "").strip()
    if not question or not (answer_en or answer):
        return None
    result = await gateway.look("read_bot", {"field": "exactAnswers"})
    reads.append(
        {
            "tool": "read_bot",
            "args": {"field": "exactAnswers"},
            "result": result,
            "source": result.get("label") or "Exact answers",
        }
    )
    if result.get("refused") or result.get("ok") is False:
        return None
    current = result.get("value")
    items = (
        [dict(i) for i in current if isinstance(i, dict)]
        if isinstance(current, list)
        else []
    )
    answers: Dict[str, str] = {"en": answer_en or answer}
    key = EXACT_ANSWER_LANGUAGE.get(language)
    if key and answer and answer != answers["en"]:
        answers[key] = answer
    for item in items:
        if _norm(item.get("question", "")) == _norm(question):
            item["answers"] = {**(item.get("answers") or {}), **answers}
            item["on"] = True
            return items
    items.append(
        {
            "id": str(uuid.uuid4()),
            "question": question,
            "wordings": [],
            "answers": answers,
            "on": True,
            "origin": "copilot",
        }
    )
    return items


def _clip(value: Any, limit: int = 3000) -> str:
    text = json.dumps(value, ensure_ascii=False, default=str)
    return text if len(text) <= limit else text[:limit] + "…"


def _known_fields(reads: List[Dict[str, Any]]) -> Dict[str, Dict[str, Any]]:
    """Every field a read in this turn returned: a change may name only these."""
    fields: Dict[str, Dict[str, Any]] = {}
    for r in reads:
        result = r.get("result") or {}
        for f in result.get("fields") or []:
            fields[str(f.get("field"))] = f
        if result.get("field"):
            fields[str(result["field"])] = result
    return fields


# A topic's aside meant for the model ("the screen shows the ways…; the author may…"),
# never shown to the builder. Asides with examples for people stay.
_MODEL_ASIDE = re.compile(r"\s*\([^)]*\b(?:author|screen)\b[^)]*\)", re.I)


def _question_of(ask: str) -> str:
    """An interview topic's words ("who will use the good bot") as a question."""
    text = _MODEL_ASIDE.sub("", " ".join(str(ask).split())).rstrip(" ?.")
    return f"{text[:1].upper()}{text[1:]}?" if text else ""


def _interview_ask(topic: Dict[str, Any]) -> OutwardLine:
    """An interview topic asked by code: its own words, put in the person's language
    by the language hook."""
    return _line(
        "ASK",
        "interview",
        text=_question_of(topic.get("ask") or topic.get("label") or ""),
        options=[],
        topic=str(topic.get("question_id") or ""),
    )


def _ask_open(open_question: Optional[Dict[str, Any]]) -> List[OutwardLine]:
    """After a closer the interview's open question again, so it never stalls."""
    return [_interview_ask(open_question)] if open_question else []


def _known_passages(reads: List[Dict[str, Any]]) -> set:
    """Every passage a read in this turn returned: a change may name only these."""
    found = set()
    for r in reads:
        for p in (r.get("result") or {}).get("passages") or []:
            found.add(str(p.get("passage_id")))
    return found


def _screen_line(screen: str, **names: Any) -> OutwardLine:
    """TL-12: where a by-hand job is done; the relay names it and shows its button."""
    values = {"screen": screen, **{k: v for k, v in names.items() if v}}
    # A knowledge source's name is a value here, so the line is built, not `_line`'d.
    return {"text_id": "TL-12", "values": values, "source": f"screen:{screen}"}


def _known_events(reads: List[Dict[str, Any]]) -> set:
    """Every History row a read in this turn returned: an undo may name only these."""
    events = set()
    for r in reads:
        for c in (r.get("result") or {}).get("changes") or []:
            events.add(str(c.get("event_id")))
    return events


async def understand_node(state: CopilotState) -> Dict[str, Any]:
    message = (state.get("message") or "").strip()
    if not message:
        return {}
    runtime = get_runtime(CopilotRunContext).context
    gateway, planner = runtime.gateway, runtime.planner
    language = state.get("language") or "en"
    outward: List[OutwardLine] = list(state.get("outward") or [])
    hooks = list(state.get("hooks_log") or [])
    run = state["run_id"]

    context = await gateway.context()
    if context.get("refused"):
        outward.append(
            _line("P-8", "context", label="", reason=context.get("code") or "refused")
        )
        return {"outward": outward}
    interview = context.get("interview") or {}
    open_question = interview.get("open") if isinstance(interview, dict) else None
    if closer_by_code(message):
        outward.append(_line("P-9", "closer"))
        outward.extend(_ask_open(open_question))
        return {"outward": outward, "hooks_log": hooks + [{"hook": "closer"}]}
    if planner is None:
        return {}

    # SV3-48: a short answer to the planner's own question ("haan", "16 seats a class")
    # was planned as a new request, so a list job never finished. The question and the
    # request it was about ride in OPEN INTERVIEW QUESTION for one turn.
    pending = state.get("last_ask") or None
    request = (pending or {}).get("request") or message
    if pending:
        asked_before = {
            "you_asked": pending.get("asked") or "",
            "about_their_earlier_message": request,
            **({"interview": interview} if open_question else {}),
        }
        open_slot = _clip(asked_before, 1500)
    else:
        open_slot = _clip(interview, 1500) if open_question else "none"
    base = {
        "bot_summary": _summary(context),
        "open_question": open_slot,
        "message": message,
    }
    kind = await planner.classify(base)
    if kind.kind == "closer":
        outward.append(_line("P-9", "closer"))
        outward.extend(_ask_open(open_question))
        return {"outward": outward}

    reads: List[Dict[str, Any]] = []
    steps: List[Step] = []
    seen: set = set()
    free_ask: Optional[str] = None
    # What this person may use (ally-be's run context), as the catalogue knows it.
    tools = [t for t in context.get("tools") or [] if t in CATALOGUE]
    # Built here over set_field (the registry's own validation), so offered with it.
    if "set_field" in tools:
        tools.append("set_exact_answer")
    # Run here by code, over the tools above: it never widens them.
    tools.append(SEARCH_TOOLS)
    # AF2-B: the core tools on every pass; the rest found by search, the message first.
    core = set(core_tools())
    active = [t for t in tools if t in core]
    # AF2 step 4: a bot with lists is offered the list tools from the start (a list job
    # was asked about or refused before search_tools brought them in).
    if (context.get("bot") or {}).get("lists"):
        active += [t for t in tools if t in LIST_TOOLS and t not in active]
    # AF3-M: a person with more than one bot is offered my_bots from the start.
    if len((context.get("bot") or {}).get("bots") or []) > 1 and "my_bots" in tools:
        active += [t for t in ("my_bots",) if t not in active]
    active += search(
        f"{request} {message}" if pending else message, tools, exclude=active
    )
    # A turn that looked but planned nothing and said nothing gets one last pass with no
    # look tools: it answers from what it read, proposes, asks or refuses (J07, J46).
    final = False
    for pass_no in range(MAX_PASSES):
        if pass_no == MAX_PASSES - 1 and reads and not steps and not outward:
            final = True
        # The last pass may still change (a card), only not look again.
        offered = (
            [t for t in active if t not in LOOK_TOOLS and t != SEARCH_TOOLS]
            if final
            else active
        )
        action = await planner.plan(
            {
                **base,
                "language_name": LANGUAGE_NAMES.get(language, "English"),
                "allowed_actions": _clip(context.get("actor") or {}, 1200),
                "tools": ", ".join(offered)
                + (" (no more looks: use the reads so far)" if final else ""),
                # What is already planned comes first, so it is never cut off and
                # never planned again; then the reads, indexed for "answer".
                "reads": _clip(
                    {
                        "planned": [
                            {"tool": st["tool"], "args": st["args"]} for st in steps
                        ],
                        "reads": [
                            {
                                "read": i,
                                "tool": r["tool"],
                                "result": _for_plan(r["result"]),
                            }
                            for i, r in enumerate(reads)
                        ],
                    },
                    READS_CHARS,
                ),
                "notes_head": _notes_head(context),
                "more_tools": tool_lines(t for t in offered if t not in core),
                # The schema's tool names (popped before the prompt is formatted).
                "_offered": list(offered),
            }
        )
        # Names only (never the person's words or values): what the plan chose.
        logger.info(
            "[COPILOT_GRAPH] plan pass=%s action=%s tool=%s field=%s",
            len(reads),
            action.action,
            action.tool or "",
            (action.args.field if action.args else "") or "",
        )
        silent = bool(reads) and not steps and not outward and not final
        if action.action == "done_planning":
            if silent:
                final = True
                hooks.append({"hook": "plan", "decision": "answer_after_look"})
                continue
            break
        # The same call twice is a loop, not a plan: what is planned stands.
        if action.action == "call":
            again = (action.tool, json.dumps(action.args.as_dict(), sort_keys=True))
            if again in seen:
                hooks.append(
                    {"hook": "plan", "decision": "repeat", "tool": action.tool}
                )
                if silent:
                    final = True
                    continue
                break
            seen.add(again)
        if action.action == "ask":
            if not action.topic:
                free_ask = action.text or ""
            outward.append(
                _line(
                    "ASK",
                    "plan",
                    text=action.text or "",
                    options=action.options,
                    topic=action.topic or "",
                )
            )
            break
        if action.action == "refuse":
            # SV3-5 (E-14): "check them, then publish" ran check_changes, then refused
            # the publishing; the check's own lines (it started, Ally pays, or nothing
            # waits) were dropped. A release look's lines are said before the refusal.
            for i, r in enumerate(reads):
                got = r.get("result") or {}
                if got.get("ok") is True and r["tool"] in RELEASE_LOOK_TOOLS:
                    outward.extend(release_lines(got, i))
            text_id = REFUSAL_TEXTS.get(action.reason_key or "", "R-13")
            who = "creator" if action.reason_key == "creator_only" else "author"
            if text_id == "R-11":
                # R-11 names the screen and what it needs: never shown with blanks.
                if not (action.screen and action.detail):
                    hooks.append({"hook": "plan", "decision": "not_yet_without_screen"})
                outward.append(
                    _line(
                        text_id,
                        "plan",
                        screen=action.screen or "Settings",
                        what=action.detail or "",
                    )
                )
                # AF2: a screen it knows comes with its button (TL-12).
                if action.screen in SCREENS:
                    outward.append(_screen_line(action.screen))
                break
            outward.append(_line(text_id, "plan", who=who, action=""))
            break
        if action.action == "answer":
            analysed: Dict[int, Dict[str, Any]] = {}
            #: AF3-M: my_bots reads the facts came from, and each one's first fact.
            across: Dict[int, Dict[str, Any]] = {}
            first_fact: Dict[int, int] = {}
            for fact in action.facts:
                i = fact.read
                if not isinstance(i, int) or not 0 <= i < len(reads):
                    hooks.append({"hook": "claims", "decision": "fact_without_read"})
                    continue
                # A read that failed or was refused holds no facts (J52: an error
                # message once came back as one).
                got = reads[i].get("result") or {}
                if got.get("refused") or got.get("ok") is False or got.get("error"):
                    hooks.append(
                        {"hook": "claims", "decision": "fact_from_failed_read"}
                    )
                    continue
                values = {
                    "fact": fact.fact,
                    "source": reads[i]["source"],
                    # The kind of source, which ally-be names in every language.
                    "source_kind": READ_LABELS.get(reads[i]["tool"], ""),
                }
                if reads[i]["tool"] == "my_bots":
                    # AF3-M: the same by code: a figure in the fact must be one of the
                    # bots' own numbers or a total ally-be added up.
                    values["outputs"] = my_bots_outputs(got)
                    across.setdefault(i, got)
                    first_fact.setdefault(i, len(outward))
                if reads[i]["tool"] == "analyze":
                    # AF3-X: ally-be fills {{name}} from these and refuses any other
                    # figure; the model's own copy of a number is never used.
                    values["outputs"] = analysis_outputs(got)
                    missing = unknown_slots(fact.fact, got)
                    if missing:
                        hooks.append(
                            {"hook": "claims", "decision": "slot_without_output"}
                        )
                    analysed.setdefault(i, got)
                outward.append(
                    {"text_id": "L-1", "values": values, "source": f"read:{i}"}
                )
            # Each analysis a fact came from shows its charts and tables once.
            for i, got in analysed.items():
                outward.extend(analysis_lines(got, i))
                if got.get("not_found"):
                    outward.append(_line("XB-5", f"read:{i}"))
            # AF3-R: "Needs you" and the reports list are lines by code, once each.
            for i, r in enumerate(reads):
                got = r.get("result") or {}
                if got.get("ok") is not True:
                    continue
                if r["tool"] == "needs_you":
                    outward.extend(needs_you_lines(got, i))
                elif r["tool"] == "my_reports":
                    outward.extend(my_reports_lines(got, i))
                elif r["tool"] in RELEASE_LOOK_TOOLS:
                    outward.extend(release_lines(got, i))
            # AF3-M: an answer across bots leads with how many (XB-1), or says there is
            # one (XB-6); its table has an Open per bot; a bot not theirs is XB-5.
            for i in sorted(across, key=lambda k: -first_fact[k]):
                got = across[i]
                bots = [b for b in got.get("bots") or [] if isinstance(b, dict)]
                if len(bots) >= 2:
                    lead = _line("XB-1", f"read:{i}", n=len(bots), days=got.get("days"))
                elif len(bots) == 1 and not got.get("not_found"):
                    lead = _line("XB-6", f"read:{i}", bot=bots[0].get("bot") or "")
                else:
                    lead = None
                if lead:
                    outward.insert(first_fact[i], lead)
                outward.extend(my_bots_lines(got, i))
                if got.get("not_found"):
                    outward.append(_line("XB-5", f"read:{i}"))
            break
        tool = action.tool or ""
        if tool not in offered:
            hooks.append({"hook": "plan", "decision": "tool_not_offered", "tool": tool})
            continue
        if tool == SEARCH_TOOLS:
            query = str(action.args.query or "")
            found = search(query, tools, exclude=active)
            active += found
            reads.append(
                {
                    "tool": tool,
                    "args": {"query": query},
                    "result": {
                        "ok": True,
                        "found": [CATALOGUE[t].line for t in found] or "none",
                    },
                    "source": READ_LABELS[SEARCH_TOOLS],
                }
            )
            hooks.append({"hook": "tools", "decision": "search", "found": found})
            continue
        if tool in LOOK_TOOLS:
            args = action.args.as_dict()
            if tool in RELEASE_LOOK_TOOLS:
                # AF3-L: the diff's card is posted later, in the person's language.
                args["language"] = language
            result = await gateway.look(tool, args)
            if tool == "analyze":
                # Names only: whether it ran, and what it gave (never a value).
                logger.info(
                    "[COPILOT_GRAPH] analyze code=%s ok=%s error=%s numbers=%s "
                    "tables=%s charts=%s",
                    bool(args.get("code")),
                    result.get("ok"),
                    result.get("error") or result.get("refused"),
                    sorted((result.get("numbers") or {}).keys()),
                    len(result.get("tables") or []),
                    len(result.get("charts") or []),
                )
            label = result.get("label") or READ_LABELS.get(tool, "your bot's settings")
            reads.append(
                {"tool": tool, "args": args, "result": result, "source": label}
            )
            continue
        if tool == "set_exact_answer":
            built = await _exact_answer_step(gateway, action.args, language, reads)
            if not built:
                hooks.append({"hook": "target", "decision": "exact_answer_incomplete"})
                continue
            steps.append(
                {
                    "step_id": f"{run}:s{len(steps) + 1}",
                    "tool": "set_field",
                    "args": {"field": "exactAnswers", "value": built},
                    "target": "field:exactAnswers",
                    "level": "change_draft",
                    "status": "planned",
                }
            )
            continue
        if tool == "open_screen":
            screen = str(action.args.screen or "")
            if screen not in SCREENS:
                hooks.append({"hook": "target", "decision": "unknown_screen"})
                continue
            if not any(line.get("source") == f"screen:{screen}" for line in outward):
                outward.append(
                    _screen_line(
                        screen, list=action.args.list, source=action.args.source
                    )
                )
            continue
        if tool in ("edit_passage", "remove_passage"):
            # A passage change names passages a read in this turn returned (hook 3).
            args = action.args.as_dict()
            named = [str(i) for i in args.get("passage_ids") or []]
            if args.get("passage_id"):
                named.append(str(args["passage_id"]))
            known = _known_passages(reads)
            if not named or any(i not in known for i in named):
                hooks.append({"hook": "target", "decision": "unknown_passage"})
                continue
            keep = ("passage_id", "passage_ids", "old", "new")
            steps.append(
                {
                    "step_id": f"{run}:s{len(steps) + 1}",
                    "tool": tool,
                    "args": {k: v for k, v in args.items() if k in keep},
                    "target": "knowledge:" + ",".join(sorted(named)),
                    "level": "change_draft",
                    "status": "planned",
                }
            )
            continue
        if tool == "add_passage":
            text = str(action.args.text or "").strip()
            if not text:
                hooks.append({"hook": "target", "decision": "empty_passage"})
                continue
            steps.append(
                {
                    "step_id": f"{run}:s{len(steps) + 1}",
                    "tool": tool,
                    "args": {"text": text},
                    "target": f"knowledge:new:{len(steps) + 1}",
                    "level": "change_draft",
                    "status": "planned",
                }
            )
            continue
        if tool in LIST_TOOLS:
            # AF2 step 4: the gateway reads the list and checks the change; a list
            # it doesn't know is refused there, with the lists it has.
            args = action.args.as_dict()
            named = str(args.get("list") or args.get("name") or "").strip()
            if not named:
                hooks.append({"hook": "target", "decision": "unknown_list"})
                continue
            keep = (
                "list",
                "name",
                "op",
                "field",
                "value",
                "rows",
                "row",
                # AF3-X step 5: import_rows's table.
                "source",
            ) + LIST_ARG_KEYS
            # A detail, rule or switch change needs what it changes (a remove: which).
            given = [k for k in ("value",) + LIST_ARG_KEYS if args.get(k) is not None]
            if (
                tool in ("set_list_rule", "set_list_abilities", "set_list_field")
                and not given
                and not (args.get("op") == "remove" and args.get("field"))
            ):
                hooks.append({"hook": "target", "decision": "list_without_value"})
                continue
            mine = {k: v for k, v in args.items() if k in keep}
            if any(
                st["tool"] == tool and _same_list_change(st["args"], mine)
                for st in steps
            ):
                hooks.append({"hook": "plan", "decision": "repeat", "tool": tool})
                continue
            steps.append(
                {
                    "step_id": f"{run}:s{len(steps) + 1}",
                    "tool": tool,
                    "args": mine,
                    # One card per change (two changes to one list are two cards); a
                    # refusal line names the list (the relay drops the count).
                    "target": f"list:{named}:{len(steps) + 1}",
                    "level": "change_draft",
                    "status": "planned",
                }
            )
            continue
        if tool in CARE_TOOLS:
            # AF2 step 4: the gateway reads the book, Your answers or the open questions
            # and checks the change (crisis questions and safety answers refused there).
            args = action.args.as_dict()
            keep = ("op", "name", "question", "text", "answer", "value", "field")
            mine = {k: v for k, v in args.items() if k in keep and v is not None}
            if tool != "regroup_book" and not mine:
                hooks.append({"hook": "target", "decision": "care_without_value"})
                continue
            if any(st["tool"] == tool and st["args"] == mine for st in steps):
                hooks.append({"hook": "plan", "decision": "repeat", "tool": tool})
                continue
            screen = {"regroup_book": "book", "set_answer": "answers"}.get(tool, "gaps")
            steps.append(
                {
                    "step_id": f"{run}:s{len(steps) + 1}",
                    "tool": tool,
                    "args": mine,
                    "target": f"{screen}:{tool}:{len(steps) + 1}",
                    "level": "change_draft",
                    "status": "planned",
                }
            )
            continue
        if tool in PAGE_TOOLS:
            # AF2 step 4: the gateway reads the page and checks the change (never its
            # status); a change with nothing in it is no card.
            args = action.args.as_dict()
            # The part is sometimes given as `field` ("welcome"), as set_field takes it.
            if tool == "set_chat_page" and args.get("field") and not args.get("part"):
                args["part"] = args["field"]
            keep = ("op", "value", "list") + PAGE_ARG_KEYS
            mine = {k: v for k, v in args.items() if k in keep}
            if not mine:
                hooks.append({"hook": "target", "decision": "page_without_value"})
                continue
            if any(
                st["tool"] == tool and _same_list_change(st["args"], mine)
                for st in steps
            ):
                hooks.append({"hook": "plan", "decision": "repeat", "tool": tool})
                continue
            steps.append(
                {
                    "step_id": f"{run}:s{len(steps) + 1}",
                    "tool": tool,
                    "args": mine,
                    "target": f"page:{tool}:{len(steps) + 1}",
                    "level": "change_draft",
                    "status": "planned",
                }
            )
            continue
        if tool in RELEASE_TOOLS:
            # AF3-L: the gateway checks the diff (publish) or finds the release.
            args = action.args.as_dict()
            mine = {k: v for k, v in args.items() if k == "release"}
            mine["language"] = language
            if any(st["tool"] == tool and st["args"] == mine for st in steps):
                hooks.append({"hook": "plan", "decision": "repeat", "tool": tool})
                continue
            steps.append(
                {
                    "step_id": f"{run}:s{len(steps) + 1}",
                    "tool": tool,
                    "args": mine,
                    "target": f"releases:{tool}:{len(steps) + 1}",
                    "level": "change_draft",
                    "status": "planned",
                }
            )
            continue
        if tool in REPORT_TOOLS:
            # AF3-R: the gateway checks the when and finds the bot, event or list.
            args = action.args.as_dict()
            mine = {
                k: v
                for k, v in args.items()
                if k in REPORT_ARG_KEYS + ("kind", "n", "list")
            }
            if any(st["tool"] == tool and st["args"] == mine for st in steps):
                hooks.append({"hook": "plan", "decision": "repeat", "tool": tool})
                continue
            steps.append(
                {
                    "step_id": f"{run}:s{len(steps) + 1}",
                    "tool": tool,
                    "args": mine,
                    "target": f"reports:{tool}:{len(steps) + 1}",
                    "level": "change_draft",
                    "status": "planned",
                }
            )
            continue
        if tool in SHELF_TOOLS or tool in (
            "write_note",
            "mark_checklist",
            "edit_checkup",
            "set_quick_replies",
            "plan_bot",
            "set_safety_pack",
            "set_safety_rule",
        ):
            # AF2 step 4: the gateway finds the part and checks its clashes.
            args = action.args.as_dict()
            keep = SHELF_ARG_KEYS
            mine = {k: v for k, v in args.items() if k in keep}
            if tool == "set_safety_rule" and "kind" in mine:
                said = rule_kind_as_said(mine["kind"], message)
                if said != mine["kind"]:
                    hooks.append({"hook": "plan", "decision": "rule_kind_as_said"})
                    mine["kind"] = said
            if not mine:
                hooks.append({"hook": "target", "decision": "shelf_without_value"})
                continue
            if any(
                st["tool"] == tool and _same_list_change(st["args"], mine)
                for st in steps
            ):
                hooks.append({"hook": "plan", "decision": "repeat", "tool": tool})
                continue
            steps.append(
                {
                    "step_id": f"{run}:s{len(steps) + 1}",
                    "tool": tool,
                    "args": mine,
                    "target": f"{_screen_of(tool)}:{tool}:{len(steps) + 1}",
                    "level": "change_draft",
                    "status": "planned",
                }
            )
            continue
        if tool in SOURCE_TOOLS:
            # AF2 step 4: the gateway finds the source and checks the change.
            args = action.args.as_dict()
            mine = {k: v for k, v in args.items() if k in SOURCE_ARG_KEYS}
            if not mine:
                hooks.append({"hook": "target", "decision": "source_without_value"})
                continue
            if any(
                st["tool"] == tool and _same_list_change(st["args"], mine)
                for st in steps
            ):
                hooks.append({"hook": "plan", "decision": "repeat", "tool": tool})
                continue
            steps.append(
                {
                    "step_id": f"{run}:s{len(steps) + 1}",
                    "tool": tool,
                    "args": mine,
                    "target": f"sources:{tool}:{len(steps) + 1}",
                    "level": "change_draft",
                    "status": "planned",
                }
            )
            continue
        if tool in BOT_TOOLS:
            # AF2 step 4: the gateway reads the screen and checks the change.
            args = action.args.as_dict()
            mine = {k: v for k, v in args.items() if k in BOT_ARG_KEYS}
            if not mine:
                hooks.append({"hook": "target", "decision": "bot_without_value"})
                continue
            if any(
                st["tool"] == tool and _same_list_change(st["args"], mine)
                for st in steps
            ):
                hooks.append({"hook": "plan", "decision": "repeat", "tool": tool})
                continue
            steps.append(
                {
                    "step_id": f"{run}:s{len(steps) + 1}",
                    "tool": tool,
                    "args": mine,
                    "target": f"{BOT_TARGETS[tool]}:{tool}:{len(steps) + 1}",
                    "level": "change_draft",
                    "status": "planned",
                }
            )
            continue
        if tool in RULE_TOOLS:
            # AF2 step 4: the gateway checks the rule as the Rules screen saves it.
            args = action.args.as_dict()
            mine = {
                k: v for k, v in args.items() if k in ("op", "value") + RULE_ARG_KEYS
            }
            if not mine:
                hooks.append({"hook": "target", "decision": "rule_without_value"})
                continue
            if any(
                st["tool"] == tool and _same_list_change(st["args"], mine)
                for st in steps
            ):
                hooks.append({"hook": "plan", "decision": "repeat", "tool": tool})
                continue
            steps.append(
                {
                    "step_id": f"{run}:s{len(steps) + 1}",
                    "tool": tool,
                    "args": mine,
                    "target": f"rule:{tool}:{len(steps) + 1}",
                    "level": "change_draft",
                    "status": "planned",
                }
            )
            continue
        if tool in ("undo_change", "restore_change"):
            # Undo and Restore name a History row a read in this turn returned (hook 3).
            event_id = str(action.args.event_id or "")
            if event_id not in _known_events(reads):
                result = await gateway.look("read_history", {})
                reads.append(
                    {
                        "tool": "read_history",
                        "args": {},
                        "result": result,
                        "source": result.get("label") or "History",
                    }
                )
                hooks.append(
                    {"hook": "target", "decision": "unknown_event", "event": event_id}
                )
                continue
            undo_args: Dict[str, Any] = {"event_id": event_id}
            if tool == "restore_change":
                undo_args["to"] = action.args.to or "after"
            steps.append(
                {
                    "step_id": f"{run}:s{len(steps) + 1}",
                    "tool": tool,
                    "args": undo_args,
                    "target": f"event:{event_id}",
                    "level": "change_draft",
                    "status": "planned",
                }
            )
            continue
        # A change names a field a read in this turn returned (hook 3), or reads it.
        field = str(action.args.field or "")
        # An answer to the open interview question writes only that question's fields.
        if (
            kind.kind == "answer"
            and open_question
            and field not in (open_question.get("fields") or [])
        ):
            hooks.append(
                {"hook": "target", "decision": "wrong_question", "field": field}
            )
            continue
        known = _known_fields(reads)
        if field not in known:
            result = await gateway.look("read_bot", {"field": field} if field else {})
            reads.append(
                {
                    "tool": "read_bot",
                    "args": {"field": field},
                    "result": result,
                    "source": result.get("label") or field,
                }
            )
            if (
                result.get("refused")
                or result.get("ok") is False
                or not result.get("field")
            ):
                hooks.append(
                    {"hook": "target", "decision": "unknown_field", "field": field}
                )
                continue
        steps.append(
            {
                "step_id": f"{run}:s{len(steps) + 1}",
                "tool": tool,
                "args": {"field": field, "value": action.args.as_dict().get("value")},
                "target": f"field:{field}",
                "level": "change_draft",
                "status": "planned",
            }
        )
    # The interview's next question, asked by code once the open one is answered:
    # the topic's own words, put in the person's language by the language hook.
    answered = open_question and any(
        st["tool"] == "set_field"
        and st["args"].get("field") in (open_question.get("fields") or [])
        for st in steps
    )
    asked = any(line["text_id"] == "ASK" for line in outward)
    then = (interview.get("then") or []) if answered and not asked else []
    # Not answered ("Let's carry on.", a fact for another setting): the open question
    # again, so the interview never stalls on a turn that asks nothing (AF1 Part D).
    ask_next = then[0] if then else (open_question if not (asked or answered) else None)
    if ask_next:
        outward.append(_interview_ask(ask_next))
    # Names only: which hooks stopped what, and how the turn was classified.
    logger.info(
        "[COPILOT_GRAPH] planned kind=%s steps=%s lines=%s hooks=%s",
        kind.kind,
        len(steps),
        len(outward),
        ",".join(f"{h.get('hook')}:{h.get('decision')}" for h in hooks),
    )
    if not steps and not outward:
        outward.append(_line("R-13", "plan"))
    earlier = list(state.get("steps") or [])
    return {
        "steps": earlier + steps,
        "outward": outward,
        "hooks_log": hooks,
        "message": None,
        "last_ask": {"asked": free_ask, "request": request} if free_ask else None,
    }
