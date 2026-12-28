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
    # AF3-X step 5: a spreadsheet's rows, from an analysis's table, on one card.
    "import_rows",
)

#: AF2 step 4: the knowledge's upkeep (ally-be's CARE_TOOLS).
CARE_TOOLS = (
    "regroup_book",
    "set_answer",
    "settle_gap",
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
            'create_list {"name": "<the list\'s name>", "fields": ["<detail label>", ...]}: make a new list with those details (a detail named "Time", "Date", "Phone", "Fee" and so on takes that type). Add "person": true when each entry is for one person (bookings, sign-ups, registrations): then a limit per person can be set. The person approves it on a card.',  # noqa: E501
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
            'set_list_rule {"list": "<list name>", "op": "add", "kind": "capacity", "field": "<detail>", "max": N} (at most N per that detail; for "N seats" or "N places" leave out field and the time or session detail of the list is used), {"kind": "limit_per_person", "max": N} (at most N per person), {"kind": "unique", "fields": ["<detail>"]} (no two the same); {"op": "remove", "kind": ...} takes one away. The person approves it on a card.',  # noqa: E501
            words=LIST_WORDS
            + (
                "rule",
                "capacity",
                "seats",
                "places",
                "spots",
                "seat",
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
            "regroup_book",
            "change",
            'regroup_book {"op": "start"|"retry"|"apply"|"discard"|"undo"}: reorganise the bot\'s knowledge into new chapters (it spends the bot\'s credits; the card shows how much), switch to the new version when it is ready, set it aside, or undo the switch within 7 days. The person approves it on a card.',  # noqa: E501
            words=(
                "reorganise",
                "reorganize",
                "regroup",
                "chapters",
                "chapter",
                "organise",
                "tidy",
                "book",
                "knowledge",
                "switch",
                "undo",
            ),
        ),
        ToolSpec(
            "set_answer",
            "change",
            'set_answer {"name": "<the setup question, or its key>", "text": "<the answer>"}: a written answer to one of the template\'s setup questions (Your answers), applied as setup would have. Never the helpline, the safety pack or the care team. The person approves it on a card.',  # noqa: E501
            words=(
                "answer",
                "answers",
                "question",
                "setup",
                "skipped",
                "template",
                "fill",
                "जवाब",
                "उत्तर",
            ),
        ),
        ToolSpec(
            "settle_gap",
            "change",
            'settle_gap {"op": "answer"|"decline"|"dismiss", "question": "<the question as listed>", "text": "<the answer, for answer>"}: a question it couldn\'t answer: answer it (an exact answer and a test question), say it shouldn\'t answer it, or dismiss it. Never a crisis question. The person approves it on a card.',  # noqa: E501
            words=(
                "unanswered",
                "gap",
                "gaps",
                "couldn't",
                "can't answer",
                "missed",
                "dismiss",
                "decline",
                "questions",
                "asked",
            ),
        ),
        ToolSpec(
            "create_bot",
            "change",
            'create_bot {"name": "<the new bot\'s name>", "text": "<who it is for and what it does, in the person\'s words>", "template": "<a template\'s name, only if one fits>", "answers": "<the template\'s setup answers as a JSON object text, only those given>"}: a NEW draft bot for the person (not this one). It is a draft nobody can reach until they share it. Ask for the name and purpose if the message leaves them open. The person approves it on a card.',  # noqa: E501
            words=(
                "new bot",
                "another bot",
                "second bot",
                "create a bot",
                "make a bot",
                "naya bot",
                "नया बॉट",
                "नवीन बॉट",
            ),
        ),
        ToolSpec(
            "use_template",
            "change",
            'use_template {"op": "install", "template": "<template name>", "value": "<setup answers as a JSON object text>"} or {"op": "upgrade", "value": "<{"part": "new"} for a part the owner changed that should take the new text>"}: add a template\'s lists, abilities and checkup questions to this bot (the safety pack only gets stricter), or upgrade it to its template\'s newest version (parts the owner changed are kept unless they say otherwise). The person approves it on a card.',  # noqa: E501
            words=("template", "use case", "upgrade", "newer version", "टेम्पलेट"),
        ),
        ToolSpec(
            "set_media",
            "change",
            'set_media {"op": "edit", "title": "<file title>", "value": "<JSON object text: title, send_when, caption, alt, languages, on>"} or {"op": "remove"|"restore", "title": "<file title>"} or {"op": "add_document", "title": "<one of the bot\'s own PDFs>"} or {"op": "image_alt", "title": "<image file name or kind>", "text": "<alt text>"} or {"op": "remove_image"|"restore_image", "title": ...}: the files the bot may send (and when) and the chat page\'s images. Uploading a file stays on the Media screen. The person approves it on a card.',  # noqa: E501
            words=(
                "media",
                "file",
                "pdf",
                "photo",
                "image",
                "video",
                "brochure",
                "poster",
                "send when",
                "caption",
                "alt",
                "फोटो",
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
            "add_source",
            "change",
            'add_source {"op": "text", "title": "<title>", "text": "<the words>"} or {"op": "page", "url": "https://...", "title": "<optional>"} or {"op": "pool", "source": "<a document in Ally\'s library>"} or {"op": "rename", "source": "<its title>", "title": "<new title>"}: something new for the bot to read. A file is uploaded by hand on the Knowledge screen. The person approves it on a card.',  # noqa: E501
            words=(
                "source",
                "sources",
                "website",
                "page",
                "link",
                "url",
                "document",
                "paste",
                "library",
                "read",
                "learn",
                "rename",
            ),
        ),
        ToolSpec(
            "remove_source",
            "change",
            'remove_source {"source": "<its title or address>"} or {"op": "forget_failed"}: stop the bot reading a source (a page from its website comes back with Undo), or forget a website that couldn\'t be read. Never passages typed by hand (remove_passage). The person approves it on a card.',  # noqa: E501
            words=(
                "source",
                "website",
                "page",
                "document",
                "remove",
                "stop reading",
                "forget",
                "delete",
                "out of date",
            ),
        ),
        ToolSpec(
            "reread_source",
            "change",
            'reread_source {"source": "<its title or address>"}: read one of its own pages or files again (the page as it is now). The person approves it on a card.',  # noqa: E501
            words=(
                "read again",
                "refresh",
                "re-read",
                "reread",
                "update",
                "out of date",
                "website",
                "page",
                "source",
            ),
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
            "run_test",
            "look",
            'run_test {"text": "<a message a visitor might send>", "value": ["<earlier visitor line>", "<earlier bot line>", ...]} or {"op": "passages", "text": "<a question>"}: ask the bot as Try it does and read its reply (or only which passages a question finds, free). A test: nothing is sent to anyone or saved. Says what it costs. Look.',  # noqa: E501
            words=(
                "try",
                "test",
                "ask it",
                "what would it say",
                "reply",
                "preview",
                "passages",
                "टेस्ट",
                "पूछ",
                "check karo",
            ),
        ),
        ToolSpec(
            "run_checkup",
            "look",
            'run_checkup {"op": "all"|"failed"} or {"op": "one", "title": "<the question>"} or {"op": "read", "name": "<run id>"} or {"op": "suggest"}: run the Checkup\'s questions and read what passed and what didn\'t, try one, read a run still going, or suggest new questions from the pages (nothing added). Says what it costs; a run over $0.25 is started on the Checkup screen. Look.',  # noqa: E501
            words=(
                "checkup",
                "check-up",
                "test questions",
                "run the questions",
                "passed",
                "failed",
                "suggest questions",
                "चेकअप",
                "जांच",
            ),
        ),
        ToolSpec(
            "edit_checkup",
            "change",
            'edit_checkup {"op": "add", "text": "<question>", "kind": "answer"|"dont_know"|"decline"|"person", "value": ["<what the reply must say>", ...]} or {"op": "edit", "title": "<question>", "text": ..., "kind": ..., "value": [...]} or {"op": "on"|"off"|"remove", "title": "<question>"} or {"op": "answer", "title": "<question it could not answer>", "text": "<the owner\'s answer>"} or {"op": "not_offered", "title": ...} or {"op": "keep", "value": ["<a suggestion as JSON: question, facts>", ...]}: the Checkup\'s questions. Never Ally\'s safety questions. The person approves it on a card.',  # noqa: E501
            words=(
                "checkup",
                "check-up",
                "test question",
                "add a question",
                "must say",
                "we don't offer",
                "keep",
                "चेकअप",
                "सवाल",
            ),
        ),
        ToolSpec(
            "set_safety_pack",
            "change",
            'set_safety_pack {"value": "<a stricter safety pack: mental_health, medical, pharmacy, minors, legal_financial>"}: move the bot to a STRICTER safety pack. A less strict one is the owner\'s, on the Safety screen: refuse "locked_rule". The person approves it on a card.',  # noqa: E501
            words=(
                "safety pack",
                "stricter",
                "safety",
                "pack",
                "minors",
                "medical",
                "mental health",
            ),
        ),
        ToolSpec(
            "set_safety_rule",
            "change",
            'set_safety_rule {"op": "add", "kind": "never"|"always"|"handover", "when": "<when it applies>", "say": "<what it says>"} or {"op": "tighten", "rule": "<rule name>", "value": "<a stricter choice>"|"text": "<stricter words>"} or {"op": "on", "rule": ...} or {"op": "remove", "rule": "<your own rule>"}: the Safety screen\'s rules, only ever stricter. Switching one off, rewording it or going back to the standard rule: refuse "locked_rule". Never a helpline number or a crisis text. The person approves it on a card.',  # noqa: E501
            words=("safety rule", "never", "always", "handover", "stricter", "safety"),
        ),
        ToolSpec(
            "run_safety_check",
            "look",
            'run_safety_check {"op": "crisis", "languages": ["en", ...]} runs the crisis check as the Safety screen does (a failing language is turned off for people, as there); {"op": "rule", "kind": ..., "when": ..., "text": "<one message>"} tries a rule on one message, nothing saved. Look.',  # noqa: E501
            words=("crisis check", "safety check", "test safety", "try rule", "crisis"),
        ),
        ToolSpec(
            "analyze",
            "look",
            'analyze {} lists the bot\'s datasets (conversations, replies, sessions, usage, each list) with their columns; analyze {"code": "<Python>", "datasets": ["<name>", ...]} runs the code over them in a sandbox and returns what it gave to out (numbers, tables, charts). For counts, trends, comparisons and charts of the bot\'s own records. Add "bots": ["all"] (or ["<bot name>", ...]) for the person\'s other bots too: every row then has its bot\'s name in the bot column, so group by bot. Write each number in the answer as {{name}} of an out.number. Look.',  # noqa: E501
            words=(
                "how many",
                "count",
                "number of",
                "trend",
                "chart",
                "graph",
                "compare",
                "per day",
                "per week",
                "each week",
                "last month",
                "busiest",
                "average",
                "percent",
                "analyse",
                "analyze",
                "stats",
                "report",
                "spreadsheet",
                "kitne",
                "kitni",
                "कितने",
                "कितनी",
                "किती",
                "तुलना",
                "चार्ट",
                "ग्राफ",
            ),
        ),
        ToolSpec(
            "my_bots",
            "look",
            'my_bots {} (or {"bots": ["<bot name>", ...]}) lists every bot of this organisation the person may see, with the last 30 days\' messages, people, answered, declined, unanswered questions, conversations waiting for a person, what is left before going live, this month\'s spend for the bots they made, and totals. Counts only. For "my bots", "all my bots", "which bot", "each bot", "across bots". Look.',  # noqa: E501
            words=(
                "my bots",
                "all my bots",
                "all bots",
                "every bot",
                "each bot",
                "which bot",
                "across",
                "other bot",
                "my assistants",
                "all assistants",
                # SV3-31 (E-30): "how is the bot doing?", in four languages.
                "how is the bot",
                "how is it doing",
                "how's it doing",
                "how is my bot",
                "how are my bots",
                "doing",
                "performance",
                "kaisa chal",
                "kaise chal",
                "कैसा चल",
                "कैसे चल",
                "कसा चालला",
                "कसा चाललाय",
                "कसं चाललं",
                "कशी चालली",
                "sab bots",
                "saare bots",
                "kaunsa bot",
                "sabhi",
                "सभी",
                "सारे",
                "कौन सा",
                "सगळे",
                "सर्व",
                "कोणता",
            ),
        ),
        ToolSpec(
            "action_log",
            "look",
            'action_log {} (or {"bots": ["<bot name>", ...]}) lists what the Copilot changed and worked out across the person\'s bots, newest first: each change in words, who, whether it is still in force and whether Undo is on its row; each analysis with the datasets it read and what it gave. For "what did you change", "what have you done", "show your changes". Look.',  # noqa: E501
            words=(
                "what did you change",
                "what have you changed",
                "what did you do",
                "what have you done",
                "your changes",
                "changes you made",
                "action log",
                "kya badla",
                "kya kiya",
                "क्या बदला",
                "क्या किया",
                "काय बदलले",
                "काय केले",
            ),
        ),
        ToolSpec(
            "needs_you",
            "look",
            "needs_you {} lists what waits on the person across their bots, found by code: safety moments not looked at, people waiting for a person, call-backs not done, full events, steps before going live, failed checks, questions it couldn't answer this week. Each with an Open. Crisis alerts are unchanged; this only reminds. Look.",  # noqa: E501
            words=(
                "needs me",
                "needs you",
                "need my attention",
                "anything i should",
                "what should i look at",
                "what's waiting",
                "pending",
                "dhyaan",
                "kya dekhna",
                "kuch pending",
                "ध्यान",
                "बाकी",
                "क्या देखना",
                "लक्ष",
                "काय पाहायचं",
            ),
        ),
        ToolSpec(
            "unanswered_questions",
            "look",
            'unanswered_questions {} lists the questions people asked this bot that it could not answer, most asked first, with how often (at most 10, and the total), and where the owner answers them. For "what couldn\'t it answer", "unanswered questions", "what did people ask that it didn\'t know". Look.',  # noqa: E501
            words=(
                "unanswered",
                "couldn't answer",
                "could not answer",
                "didn't know",
                "did not know",
                "can't answer",
                "not answered",
                "jawab nahi",
                "jawab nahin",
                "pata nahi tha",
                "जवाब नहीं",
                "उत्तर नहीं",
                "नहीं बता पाया",
                "उत्तर देता आले नाही",
                "उत्तर नाही",
                "माहीत नव्हते",
            ),
        ),
        ToolSpec(
            "my_reports",
            "look",
            "my_reports {} lists this person's scheduled reports and watches on this bot, with ids. Look.",  # noqa: E501
            words=(
                "my reports",
                "my watches",
                "what am i watching",
                "scheduled",
                "reports",
                "watching",
                "रिपोर्ट",
                "अहवाल",
                "nazar",
                "नज़र",
            ),
        ),
        ToolSpec(
            "schedule_report",
            "change",
            'schedule_report {"what": "weekly_report|morning_brief|needs_you", "frequency": "daily|weekly|monthly", "time": "HH:MM", "weekday": 0-6 (0 Sunday), "month_day": 1-28} posts a report into this chat on a schedule, never to a visitor. Leave out what they didn\'t say (weekly: Monday 09:00; morning brief: 08:00, only when they ask for it). The person approves it on a card.',  # noqa: E501
            words=(
                "every monday",
                "every week",
                "every morning",
                "every day",
                "every month",
                "weekly report",
                "morning brief",
                "tell me how my bots did",
                "schedule",
                "har hafte",
                "har subah",
                "har somvaar",
                "हर हफ़्ते",
                "हर सुबह",
                "हर सोमवार",
                "दर आठवड्याला",
                "दर सोमवारी",
                "रोज सकाळी",
            ),
        ),
        ToolSpec(
            "watch_for",
            "change",
            'watch_for {"kind": "event_full|waiting|safety_unseen|list_entry", "bot": "<bot name, else this bot>", "event": "<event name>", "list": "<list name>", "n": <more than n people>, "minutes": <for over minutes>, "every": "15min|60min|daily", "once": true|false} tells the person in this chat when a count on the screens changes, checked by code. Credits and anything else: refuse with what it can watch. The person approves it on a card.',  # noqa: E501
            words=(
                "tell me when",
                "tell me if",
                "let me know when",
                "let me know if",
                "alert me",
                "watch",
                "fills up",
                "is full",
                "bata dena",
                "batana jab",
                "jab bhar",
                "बता देना",
                "जब भर",
                "सांग",
                "कळव",
                "भरलं की",
            ),
        ),
        ToolSpec(
            "stop_report",
            "change",
            'stop_report {"what": "<weekly_report|morning_brief|needs_you>"} or {"kind": "<the watch\'s kind>"} stops one of the person\'s reports or watches (my_reports lists them). The person approves it on a card.',  # noqa: E501
            words=(
                "stop the",
                "stop watching",
                "stop the report",
                "no more reports",
                "band karo",
                "बंद करो",
                "बंद कर",
                "नज़र रखना बंद",
                "थांबव",
            ),
        ),
        ToolSpec(
            "check_changes",
            "look",
            "check_changes {} checks how a live bot would answer differently with its waiting changes (saved test chats, Ally's safety checks, recent topics with names hidden; Ally pays). It takes minutes: it starts now and posts its result in this chat. The person then publishes with the Publish button. Look.",  # noqa: E501
            words=(
                "what would change",
                "what changes",
                "check my changes",
                "before publishing",
                "compare",
                "difference",
                "क्या बदलेगा",
                "kya badlega",
                "काय बदलेल",
                # SV3-5 (E-14): "unhe check karo, phir publish" never offered the check.
                "check karo",
                "badlav check",
                "check the changes",
                "बदलाव जाँचो",
                "बदल तपासा",
            ),
        ),
        ToolSpec(
            "my_releases",
            "look",
            "my_releases {} lists the bot's releases, newest first, the live one marked, each with when, who and what changed. Look.",  # noqa: E501
            words=(
                "releases",
                "versions",
                "what changed in my bot",
                "history of versions",
                "रिलीज़",
                "वर्जन",
                "release",
            ),
        ),
        ToolSpec(
            "roll_back",
            "change",
            'roll_back {"release": <number>} puts the bot back to an earlier release in one step (my_releases lists them; without a number, the one before the live one). Safety stays as it is now. The person approves it on a card.',  # noqa: E501
            words=(
                "roll back",
                "rollback",
                "go back to",
                "undo the release",
                "previous version",
                "yesterday's version",
                "वापस",
                "pichla version",
                "पहले वाला",
                "मागच्या",
            ),
        ),
        ToolSpec(
            "import_rows",
            "change",
            'import_rows {"list": "<list name>", "source": "<a table_ref from analyze>"}: adds a spreadsheet\'s rows to a list (slots, events, workshops; never people\'s entries). First run analyze on the upload_ dataset with code that gives out.table a table whose columns are the list\'s details, one row per entry; the card shows the count and the rows left out. The person approves it on a card.',  # noqa: E501
            words=(
                "spreadsheet",
                "sheet",
                "csv",
                "excel",
                "import",
                "upload",
                "file",
                "शीट",
                "फ़ाइल",
                "फाइल",
            ),
        ),
        ToolSpec(
            "test_bot",
            "look",
            'test_bot {"op": "options", "language": "<en|hi|hinglish|mr>"} shows the test choices with their cost and today\'s limit; {"tier": "quick"|"standard"|"full", "language": ...} tests the bot\'s working copy with simulated people (nothing is sent or saved; Ally pays); add "yes": true only after the person said yes to its cost; {"op": "skip"} when they chose not to test. Its answer says what failed and next: fix or evidence. Look.',  # noqa: E501
            words=(
                "test",
                "try",
                "check",
                "simulate",
                "tier",
                "quick",
                "standard",
                "full",
                "जाँच",
                "टेस्ट",
                "तपास",
            ),
        ),
        ToolSpec(
            "read_evidence",
            "look",
            'read_evidence {"language": "<en|hi|hinglish|mr>"}: the evidence card: what was built, which tests ran, pass or fail per check, what was fixed, what is left, the safety line. Built by code; show its lines as they are. Look.',  # noqa: E501
            words=(
                "evidence",
                "result",
                "report",
                "how did it do",
                "ready",
                "publish",
                "नतीजा",
                "रिपोर्ट",
            ),
        ),
        ToolSpec(
            "read_bot_files",
            "look",
            'read_bot_files {} lists the bot as files (settings, each list, quick replies) and whether each list can do its job; {"path": "<a file>"} reads one whole. Read it before planning a whole bot and after building a part. Look.',  # noqa: E501
            words=(
                "files",
                "whole bot",
                "everything",
                "check",
                "ready",
                "list",
                "overview",
            ),
        ),
        ToolSpec(
            "load_skill",
            "look",
            'load_skill {"id": "<an id from THE BOT\'s skills>"}: that skill\'s instructions, for a job its line fits (rule 31). Look.',  # noqa: E501
            core=True,
        ),
        ToolSpec(
            "plan_bot",
            "change",
            'plan_bot {"name": "<the bot\'s name>", "rows": ["<each part as a JSON object text: part (about|knowledge|list|session|rules|exact_answers|languages|safety|helpers|start_cards|chat_page), name (a list\'s or session\'s), what, check (a testable done line), by_hand (only when the person must do it, and why)>", ...]} for "make me a bot for ..." or "build the rest": one card with every part. {"op": "done"|"skip", "n": <part>} marks one. The person approves it on a card.',  # noqa: E501
            words=(
                "make me a bot",
                "build",
                "plan",
                "whole bot",
                "bot for",
                "set up",
                "बनाओ",
                "बना दो",
                "बनव",
                "bot banao",
            ),
            core=True,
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
