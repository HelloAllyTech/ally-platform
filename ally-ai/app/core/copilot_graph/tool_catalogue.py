"""The Copilot core's tools, described once (AF2-B, chunk-af2 §1: structured action plus
tool search).

Each plan pass is one structured call whose schema names only the tools on offer. The
core tools are always offered and described in the plan prompt's static part (so it
stays cacheable); every other tool is found by `search_tools`, by code: the message
seeds a search before the first pass, and the planner may search again with its own
words. The search is a multilingual word match over each tool's words (English, Hindi,
Marathi, Hinglish): no model call, so it costs nothing and gives the same answer twice.

A tool is offered only when ally-be's run context lists it (the person's permissions);
search never widens that.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass, field
from typing import Dict, Iterable, List, Literal, Sequence, Tuple

Kind = Literal["look", "change", "turn"]

#: How many tools one search brings in at most.
LIST_WORDS = (
    "list",
    "lists",
    "booking",
    "bookings",
    "slot",
    "slots",
    "appointment",
    "appointments",
    "sessions",
    "detail",
    "details",
    "field",
    "column",
    "entries",
    "suchi",
    "list",
    "सूची",
    "लिस्ट",
    "यादी",
    "बुकिंग",
    "स्लॉट",
)
SEARCH_LIMIT = 6


@dataclass(frozen=True)
class ToolSpec:
    name: str
    kind: Kind
    #: The line the plan prompt shows: its arguments and what it does.
    line: str
    #: Words a builder might use for this job, in en / hi / mr / Hinglish.
    words: Tuple[str, ...] = field(default_factory=tuple)
    #: Offered on every pass (described in the prompt's static part).
    core: bool = False


SEARCH_TOOLS = "search_tools"
#: AF2 step 4: the Lists screen's tools (ally-be's LIST_TOOLS).
LIST_TOOLS = (
    "create_list",
    "set_list",
    "set_list_field",
    "set_list_rule",
    "set_list_abilities",
    "edit_list_rows",
)

#: AF2 step 4: Share → Chat page's tools (ally-be's PAGE_TOOLS).
PAGE_TOOLS = (
    "set_chat_page",
    "set_start_cards",
    "set_access",
)

#: AF2 step 4: the Rules screen's change tools (ally-be's RULE_TOOLS).
RULE_TOOLS = (
    "set_rule",
    "remove_rule",
)

RULE_WORDS = (
    "rule",
    "rules",
    "when",
    "whenever",
    "if",
    "then",
    "always",
    "every reply",
    "outside hours",
    "after hours",
    "upset",
    "questions",
    "नियम",
    "जब",
    "तो",
)

#: The words a rule is made of (ally-be's registry, the ones a rule made here may use).
RULE_VOCAB = (
    'when: "every_reply" | "message_arrives" | "outside_hours" | "person_upset" | '
    '"questions_asked" (with "n"); then (one or more, comma-separated): '
    '"limit_questions" (with "n") | "offer_else" | "ask_detail" (with "detail") | '
    '"explain_again" | "end_politely" | "hand_over" | "show_support" | '
    '"pause_kindly" | '
    '"offer_callback" | "stop_offers" | "say_hours_offer_callback"; or a reply check '
    'instead of when/then, check: "never_diagnose" | "guides_only" | '
    '"figures_from_sources" | "no_eligibility_verdict"'
)

#: AF2 step 4: the shelf's change tools (ally-be's SHELF_TOOLS); find_shelf_parts looks.
SHELF_TOOLS = (
    "add_shelf_part",
    "remove_shelf_part",
    "save_part",
)

SHELF_WORDS = (
    "shelf",
    "part",
    "parts",
    "ready-made",
    "ready made",
    "readymade",
    "add-on",
    "template part",
    "your parts",
    "शेल्फ",
    "हिस्सा",
    "भाग",
)

PAGE_WORDS = (
    "page",
    "chat page",
    "website",
    "link",
    "share",
    "पेज",
    "पेज़",
    "पान",
    "वेबसाइट",
)

CATALOGUE: Dict[str, ToolSpec] = {
    spec.name: spec
    for spec in (
        ToolSpec(
            "read_bot",
            "look",
            'read_bot {"field": "<field name>"} or {}: the bot\'s settings (name, label, value). Look.',  # noqa: E501
            core=True,
        ),
        ToolSpec(
            "get_allowed_actions",
            "look",
            "get_allowed_actions {}: what this person may do on this bot. Look.",
            core=True,
        ),
        ToolSpec(
            "get_readiness",
            "look",
            "get_readiness {}: what is left before going live, with who closes each item. Look.",  # noqa: E501
            core=True,
        ),
        ToolSpec(
            "get_usage",
            "look",
            "get_usage {}: this bot's spend this month from the usage records (amounts for its creator only). Look.",  # noqa: E501
            core=True,
        ),
        ToolSpec(
            "set_field",
            "change",
            'set_field {"field": "<a field name from THE BOT\'s fields>", "value": <new value>}: change one setting. The person approves it on a card.',  # noqa: E501
            core=True,
        ),
        ToolSpec(
            "read_history",
            "look",
            'read_history {} or {"field": "<field name>"}: the bot\'s recent changes, newest first, each with its event_id. Look.',  # noqa: E501
            core=True,
        ),
        ToolSpec(
            "undo_change",
            "change",
            'undo_change {"event_id": "<event_id from read_history>"}: put one change back. The person approves it on a card.',  # noqa: E501
            core=True,
        ),
        ToolSpec(
            "search_knowledge",
            "look",
            'search_knowledge {"query": "<words>"}: passages the bot answers from, with their source. Look.',  # noqa: E501
            core=True,
        ),
        ToolSpec(
            "find_fact",
            "look",
            'find_fact {"value": "<the old value, e.g. 200 or Sunday>"}: every passage and setting that holds it. Look.',  # noqa: E501
            core=True,
        ),
        ToolSpec(
            "set_exact_answer",
            "change",
            'set_exact_answer {"question": "<the question people ask>", "answer_en": "<the answer in English>", "answer": "<the answer in the person\'s language, if not English>"}: add or change one exact answer, word for word. The person approves it on a card.',  # noqa: E501
            core=True,
        ),
        ToolSpec(
            "read_memory",
            "look",
            "read_memory {}: all of NOTES (this bot's change record) and the person's saved preferences. Look.",  # noqa: E501
            core=True,
        ),
        # AF2 step 3: AF1's leftovers (a passage, an older value, a screen).
        ToolSpec(
            "edit_passage",
            "change",
            'edit_passage {"passage_ids": ["<passage_id from search_knowledge or find_fact>"], "old": "<the words now>", "new": "<the words instead>"}: change words in the passages that hold them, all on one card. The person approves it on a card.',  # noqa: E501
            core=True,
        ),
        ToolSpec(
            "add_passage",
            "change",
            'add_passage {"text": "<the new fact, in the person\'s words>"}: add a passage the bot answers from. The person approves it on a card.',  # noqa: E501
            core=True,
        ),
        ToolSpec(
            "remove_passage",
            "change",
            'remove_passage {"passage_id": "<passage_id from search_knowledge>"}: the bot stops answering from that passage. The person approves it on a card.',  # noqa: E501
            words=(
                "remove",
                "delete",
                "drop",
                "passage",
                "knowledge",
                "outdated",
                "wrong",
                "hatao",
                "hata",
                "nikalo",
                "हटाओ",
                "हटा",
                "हटवा",
                "काढा",
                "काढून",
                "पुराना",
                "जुना",
                "जुनी",
            ),
        ),
        ToolSpec(
            "restore_change",
            "change",
            'restore_change {"event_id": "<event_id from read_history>", "to": "before" or "after"}: bring back an older value: what it had before that change ("before"), or what that change set ("after"). The person approves it on a card.',  # noqa: E501
            core=True,
        ),
        ToolSpec(
            "open_screen",
            "turn",
            'open_screen {"screen": "<knowledge | safety | setup_answers | chat_page_look | chat_page_address | consent_questions | ai_and_cost | budget | list | whatsapp | contacts | campaigns | support_access | remove_or_archive>", "list": "<for list>"}: show the screen where the person does a job themselves. Nothing on it is filled in.',  # noqa: E501
            core=True,
        ),
        # AF2 step 4: the Lists screen (never its entries: those are people's data).
        # "value" is JSON text: strict structured output has no free maps.
        ToolSpec(
            "create_list",
            "change",
            'create_list {"name": "<the list\'s name>", "fields": ["<detail label>", ...]}: make a new list with those details (each a text detail; set_list_field changes a type after). The person approves it on a card.',  # noqa: E501
            words=LIST_WORDS + ("new", "make", "create", "banao", "बनाओ", "बनवा"),
        ),
        ToolSpec(
            "set_list",
            "change",
            'set_list {"list": "<list name>", "name": "<new name>"} renames it; set_list {"list": "<list name>", "op": "identity", "field": "<a detail linked to a person>"} says whose entry each one is. The person approves it on a card.',  # noqa: E501
            words=LIST_WORDS + ("rename", "name", "whose", "person", "identity"),
        ),
        ToolSpec(
            "set_list_field",
            "change",
            'set_list_field {"list": "<list name>", "op": "add", "label": "<detail>", "type": "text | long_text | number | money | date | datetime | duration | select | boolean | phone | email | url", "required": true|false, "private": true|false} adds one detail; {"op": "edit", "field": "<detail>", and only what changes: label, required, private, bot_fills (whether the bot may fill it in, in a chat)}; {"op": "remove", "field": "<detail>"}. One detail per call. The person approves it on a card.',  # noqa: E501
            words=LIST_WORDS
            + ("add", "remove", "required", "private", "phone", "email"),
        ),
        ToolSpec(
            "set_list_rule",
            "change",
            'set_list_rule {"list": "<list name>", "op": "add", "kind": "capacity", "field": "<detail>", "max": N} (at most N per that detail), {"kind": "limit_per_person", "max": N} (at most N per person), {"kind": "unique", "fields": ["<detail>"]} (no two the same); {"op": "remove", "kind": ...} takes one away. The person approves it on a card.',  # noqa: E501
            words=LIST_WORDS
            + (
                "rule",
                "capacity",
                "max",
                "most",
                "per",
                "once",
                "only",
                "limit",
                "full",
                "double",
                "unique",
                "ek",
                "बार",
                "एक",
                "जास्तीत",
            ),
        ),
        ToolSpec(
            "set_list_abilities",
            "change",
            'set_list_abilities {"list": "<list name>", "look_up": "on"|"off", "add": "on"|"off", "change": "on"|"off"} (only what changes): what the bot may do with a list in chats: look up, add or change entries. The person approves it on a card.',  # noqa: E501
            words=LIST_WORDS
            + ("allow", "let", "look", "book", "abilities", "can", "may", "switch"),
        ),
        ToolSpec(
            "edit_list_rows",
            "change",
            'edit_list_rows {"list": "<list name>", "op": "add"|"edit"|"remove"|"clear_examples"|"repeat", ...}: the list\'s entries (slots, events, rows) the owner made, never ones people made in chat. add: "rows" is up to 20 entries, each a JSON object text of detail and value. edit: "row" is the entry\'s title, "value" a JSON object text of the details that change. remove: "rows" are entry titles. clear_examples removes a template\'s examples. repeat: "value" is a JSON object text with field (a date and time detail), days (1 Monday to 7 Sunday), start and end (HH:MM), every_minutes, until (YYYY-MM-DD) and values; a break (no 1 pm) is two repeats. The person approves it on a card.',  # noqa: E501
            words=LIST_WORDS
            + (
                "entry",
                "entries",
                "row",
                "rows",
                "slot",
                "slots",
                "event",
                "workshop",
                "timetable",
                "example",
                "sample",
                "repeat",
                "weekly",
            ),
        ),
        ToolSpec(
            "set_chat_page",
            "change",
            'set_chat_page {"part": "name"|"assistant_name"|"welcome"|"colour"|"bubble"|"theme", "value": "<the new words, a hex colour, brand|dark, or light|dark|auto>"}: the chat page\'s name, the name on its replies, its welcome line, colour, website bubble colour or theme. Never puts it live. The person approves it on a card.',  # noqa: E501
            words=PAGE_WORDS
            + (
                "welcome",
                "colour",
                "color",
                "theme",
                "bubble",
                "title",
                "look",
                "rang",
                "रंग",
                "स्वागत",
            ),
        ),
        ToolSpec(
            "set_start_cards",
            "change",
            'set_start_cards {"op": "add", "title": "<card words>", "send": "<the message a tap sends>"} or {"op": "add", "list": "<list name>"} or {"op": "remove", "title": "<card words>"} or {"op": "auto"}: the cards a new chat on the page starts with. The person approves it on a card.',  # noqa: E501
            words=PAGE_WORDS
            + (
                "start card",
                "start cards",
                "card",
                "cards",
                "button",
                "buttons",
                "कार्ड",
                "बटन",
            ),
        ),
        ToolSpec(
            "set_access",
            "change",
            'set_access {"op": "add"|"remove", "emails": "<email addresses the person gave>"}: who is on the chat page\'s invite list. Who may open it at all is set_field "accessMode". The person approves it on a card.',  # noqa: E501
            words=PAGE_WORDS
            + (
                "invite",
                "invited",
                "email",
                "emails",
                "access",
                "allow",
                "people",
                "निमंत्रण",
                "ईमेल",
            ),
        ),
        ToolSpec(
            "set_rule",
            "change",
            'set_rule {"op": "add", "when": "<when>", "then": "<then, then>", "n": N, "detail": "<detail>"} or {"op": "add", "check": "<check>"} or {"op": "on"|"off", "rule": "<the rule\'s key or words>"}: an if→then rule or a reply check, from fixed words ('  # noqa: E501
            + RULE_VOCAB
            + "). The same save checks as the Rules screen. The person approves it on a card.",  # noqa: E501
            words=RULE_WORDS,
        ),
        ToolSpec(
            "remove_rule",
            "change",
            'remove_rule {"rule": "<the rule\'s key or words>"}: take a rule away. Never one that gives the helpline or answers someone upset. The person approves it on a card.',  # noqa: E501
            words=RULE_WORDS + ("remove", "delete", "drop", "हटाओ", "hatao"),
        ),
        ToolSpec(
            "check_rules",
            "look",
            'check_rules {"when": ..., "then": ...} or {"check": ...} (as set_rule) or {"text": "<an instruction>"}: what saving it would say (refused, a clash, a note). Nothing is saved. Look.',  # noqa: E501
            words=RULE_WORDS + ("check", "clash", "conflict", "instruction"),
        ),
        ToolSpec(
            "set_quick_replies",
            "change",
            'set_quick_replies {"op": "add", "name": "<short name>", "text": "<the words it sends>", "value": "<words that trigger it, comma-separated>"} or {"op": "edit", "name": ..., "text": ...} or {"op": "on"|"off"|"remove", "name": ...}: the bot\'s own quick replies. Never a reply Ally provides (crisis, consent, commands) or a helpline number. The person approves it on a card.',  # noqa: E501
            words=(
                "quick reply",
                "quick replies",
                "auto reply",
                "canned",
                "keyword",
                "when someone types",
                "जवाब",
                "क्विक",
            ),
        ),
        ToolSpec(
            "mark_checklist",
            "change",
            'mark_checklist {"value": "shared"|"learned"}: tick a checklist item only the owner can: they shared the chat page\'s link, or what the bot learned looks right to them. Only when they said so. The person approves it on a card.',  # noqa: E501
            words=(
                "checklist",
                "shared",
                "shared the link",
                "looks right",
                "learned",
                "tick",
                "चेकलिस्ट",
            ),
        ),
        ToolSpec(
            "write_note",
            "change",
            'write_note {"text": "<the decision and why, in the person\'s words>"}: keep a decision in this bot\'s notes, which you read at every start. Never a phone number, email or ID. The person approves it on a card.',  # noqa: E501
            words=(
                "note",
                "remember",
                "decided",
                "decision",
                "keep in mind",
                "याद",
                "नोट",
                "yaad",
            ),
        ),
        ToolSpec(
            "check_session",
            "look",
            'check_session {"value": "<the session script as JSON: title, language, steps>"}: every problem with a guided session before it is saved with set_field "session". Nothing is saved. Look.',  # noqa: E501
            words=(
                "session",
                "guided session",
                "steps",
                "check",
                "script",
                "सत्र",
                "सेशन",
            ),
        ),
        ToolSpec(
            "find_shelf_parts",
            "look",
            'find_shelf_parts {"query": "<what the person wants, a few words>"} or {}: the ready-made parts this bot can add from the shelf (lists, guided sessions, rules, set answers), what it has, what waits for Publish. Look.',  # noqa: E501
            words=SHELF_WORDS + ("find", "show", "which", "what", "dikhao"),
        ),
        ToolSpec(
            "add_shelf_part",
            "change",
            'add_shelf_part {"part": "<the part\'s title from find_shelf_parts>"}: add a ready-made part to the bot (on a live bot it waits for Publish). A part that clashes with what the bot has is chosen on the Shelf screen. The person approves it on a card.',  # noqa: E501
            words=SHELF_WORDS + ("add", "use", "install", "जोड़ो", "jodo"),
        ),
        ToolSpec(
            "remove_shelf_part",
            "change",
            'remove_shelf_part {"part": "<its title>"}: take a part that waits for Publish back out. The person approves it on a card.',  # noqa: E501
            words=SHELF_WORDS + ("remove", "take back", "undo", "हटाओ", "hatao"),
        ),
        ToolSpec(
            "save_part",
            "change",
            'save_part {"kind": "list"|"session"|"rule"|"exact_answers", "name": "<the list\'s name or the rule\'s key>", "title": "<optional title>"}: save one of the bot\'s parts to Your parts, to reuse on other bots. Never a safety rule. The person approves it on a card.',  # noqa: E501
            words=SHELF_WORDS + ("save", "reuse", "other bots", "copy", "सेव"),
        ),
        ToolSpec(
            SEARCH_TOOLS,
            "turn",
            'search_tools {"query": "<the job in a few words>"}: find more tools for a job the tools offered do not cover (lists, sessions, rules, the chat page, shelf parts...). Its answer lists them; they are offered from then on.',  # noqa: E501
            core=True,
        ),
    )
}


def kinds(kind: Kind) -> Tuple[str, ...]:
    return tuple(name for name, spec in CATALOGUE.items() if spec.kind == kind)


def core_tools() -> Tuple[str, ...]:
    return tuple(name for name, spec in CATALOGUE.items() if spec.core)


_TOKEN = re.compile(r"[\wऀ-ॿ]+", re.UNICODE)
#: Words too common to tell tools apart.
_STOP = {
    "the",
    "a",
    "an",
    "to",
    "of",
    "and",
    "or",
    "it",
    "my",
    "bot",
    "this",
    "that",
    "is",
    "in",
    "for",
    "on",
    "me",
    "please",
    "can",
    "you",
    "do",
    "kar",
    "karo",
    "kardo",
    "do",
    "ka",
    "ki",
    "ke",
    "hai",
    "ko",
    "se",
    "mein",
    "aur",
    "ya",
    "को",
    "का",
    "की",
    "के",
    "है",
    "में",
    "और",
    "करो",
    "कर",
    "दो",
    "चा",
    "ची",
    "चे",
    "आहे",
    "मध्ये",
    "करा",
}


def _tokens(text: str) -> List[str]:
    plain = unicodedata.normalize("NFC", text.lower())
    return [t for t in _TOKEN.findall(plain) if t not in _STOP and len(t) > 1]


def _score(query: Sequence[str], spec: ToolSpec) -> int:
    vocab = set(_tokens(" ".join(spec.words) + " " + spec.name.replace("_", " ")))
    hits = 0
    for word in query:
        if word in vocab:
            hits += 2
        # A word's stem (bookings → booking, सत्रों → सत्र) still counts, once.
        elif len(word) > 3 and any(v.startswith(word[:4]) for v in vocab if len(v) > 3):
            hits += 1
    return hits


def search(
    query: str, permitted: Iterable[str], *, exclude: Iterable[str] = ()
) -> List[str]:
    """The tools (by name) whose words best match the query, at most SEARCH_LIMIT,
    among those the person may use, leaving out ones already offered."""
    allowed = set(permitted)
    skip = set(exclude)
    words = _tokens(query)
    if not words:
        return []
    scored = [
        (_score(words, spec), name)
        for name, spec in CATALOGUE.items()
        if name in allowed and name not in skip and not spec.core
    ]
    ranked = sorted((s for s in scored if s[0] > 0), key=lambda s: (-s[0], s[1]))
    return [name for _, name in ranked[:SEARCH_LIMIT]]


def tool_lines(names: Iterable[str]) -> str:
    """The prompt lines for these tools, one per line, or "none"."""
    lines = [f"- {CATALOGUE[n].line}" for n in names if n in CATALOGUE]
    return "\n".join(lines) if lines else "none"
