"""Prompt assembly for the conversational agent.

Templates are `app/prompts/agent/*.txt`, resolved through the shared resolver, so the
Skills Store can override the text, model and temperature. What is rendered here is
the part that must not be overridable: passage numbering (the citation contract),
the tool list (it must match the step schema) and the persona fence.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional, Sequence

from app.core.agent_runtime.tools import send_media
from app.core.agent_runtime.tools.base import Tool
from app.core.config import settings
from app.core.knowledge_agent.prompt import (
    format_history,
    format_passages,
    format_persona,
)
from app.core.knowledge_agent.schemas import is_general
from app.prompts.resolver import load_and_format

AGENT_PROMPT_PATH = "agent/system"
#: How to use the business's lists (chunk 6): only for a run with list tools.
LISTS_PROMPT_PATH = "agent/lists"
#: Characters of conversation the agent reads (v1 keeps 1,500 over six
#: messages); ten messages of a WhatsApp chat fit.
AGENT_HISTORY_CHARS = 3000

#: Not "reference material": the check refuses a reply that talks about sources, so
#: this line must not lead the model into saying it.
NO_TOPICS = "(no topics listed: say you answer questions about the organisation)"


def format_topics(topics: Optional[Sequence[str]]) -> str:
    """One title per line: what the bot can truthfully say it covers."""
    lines = [f"- {topic.strip()}" for topic in topics or [] if topic and topic.strip()]
    return "\n".join(lines) or NO_TOPICS


GENERAL_SCOPE = (
    "You may also answer general questions that aren't about the organisation (for "
    "example, what CBT is) from general knowledge, but only after a search found "
    "nothing relevant, and say in a few words that it's general information. "
    "Anything about the organisation, its product, people, policies, prices or "
    "contacts never comes from general knowledge: search, and cite what you find."
)
DOCUMENTS_SCOPE = (
    "Everything you state must come from the passages; you don't answer from "
    "general knowledge."
)


def format_answer_scope(answer_mode: Optional[str]) -> str:
    return GENERAL_SCOPE if is_general(answer_mode) else DOCUMENTS_SCOPE


def format_feedback(feedback: Optional[str]) -> str:
    """Why check sent the previous draft back; empty on a first draft."""
    if not feedback:
        return ""
    return f"\n# Your previous draft was not sent\n{feedback}\n"


def format_searches(records: Sequence[Dict[str, Any]]) -> str:
    """Searches made for this message, so the model does not repeat one, and what
    each gateway tool did (chunk 3b): a failed one is shown as not done, so the
    agent never says it worked."""
    if not records:
        return "(none yet)"
    lines: List[str] = []
    for record in records:
        if record.get("list_kind"):
            lines.append(_format_list_call(record))
            continue
        if record.get("kind") == "gateway":
            done = (
                "done"
                if record.get("ok")
                else f"failed ({record.get('error') or 'error'}), not done"
            )
            said = record.get("said")
            # MM1: ally-be's own line for the result, when the tool has one.
            lines.append(
                f"- `{record.get('tool')}`: {done}" + (f" ({said})" if said else "")
            )
            continue
        added = record.get("added") or []
        found = (
            f"added passages {', '.join(str(n) for n in added)}"
            if added
            else "nothing relevant or new"
        )
        lines.append(f'- {record.get("tool")}: "{record.get("query", "")}" → {found}')
    return "\n".join(lines)


def _numbers(added: Sequence[int]) -> str:
    if not added:
        return ""
    if len(added) == 1:
        return f"passage {added[0]}"
    return f"passages {added[0]}–{added[-1]}"


def _format_list_call(record: Dict[str, Any]) -> str:
    """What a list tool did (chunk 6): what a find found, a write done, or a
    refusal's reason and its alternatives. A failure is shown as not done."""
    tool = f"- `{record.get('tool')}`"
    added = record.get("added") or []
    if not record.get("ok"):
        message = record.get("message")
        if message:
            line = f"{tool}: refused ({message}), not done"
            return f"{line}; alternatives → {_numbers(added)}" if added else line
        return f"{tool}: failed ({record.get('error') or 'error'}), not done"
    if record.get("list_kind") != "find":
        return f"{tool}: done → {_numbers(added)}" if added else f"{tool}: done"
    aggregate = record.get("aggregate")
    if aggregate:
        kind = str(aggregate.get("kind") or "")
        what = "count" if kind == "count" else kind.replace("sum:", "total of ")
        return f"{tool}: {what} = {aggregate.get('value')}"
    if record.get("nearest") == "other_details" and added:
        return (
            f"{tool}: none fit those details near then; by time alone, the nearest "
            f"→ {_numbers(added)} (they don't fit: never book one; tell them "
            "plainly what doesn't fit and offer a way forward: what these allow, "
            "or passing it to the team)"
        )
    if record.get("nearest") and added:
        return (
            f"{tool}: none at that time; the nearest free → {_numbers(added)} "
            "(tell them that time isn't free and offer these)"
        )
    if record.get("without_words") and added:
        # FX15 B-C1: no entry is named with their words ("workshop"); these fit the
        # rest of what they asked (from now, open), and are often what they meant.
        return (
            f"{tool}: no entry named with those words; what fits the rest of what "
            f"they asked → {_numbers(added)} (say none is named that, then offer "
            "the ones that match what they meant)"
        )
    total = record.get("total")
    found = f"{total} found" if isinstance(total, int) else f"{len(added)} found"
    return f"{tool}: {found} → {_numbers(added)}" if added else f"{tool}: none found"


def format_tools(
    tools: Sequence[Tool],
    media_items: Optional[Sequence[Dict[str, Any]]] = None,
) -> str:
    """Each tool's name, what it does and its input fields: the step schema's fields.
    MM1: `send_media` is followed by the "What you can send" list it picks from."""
    if not tools:
        return "(no tools left: reply now with what you have)"
    blocks: List[str] = []
    for tool in tools:
        # A list tool's fields go by their alias, the list's own keys (chunk 6).
        fields = ", ".join(
            f"`{info.alias or name}`: {info.description or info.alias or name}"
            for name, info in tool.input_model.model_fields.items()
        )
        blocks.append(f"- `{tool.name}`: {tool.description} Input: {fields}.")
        if tool.name == send_media.NAME:
            listed = send_media.media_block(media_items)
            if listed:
                blocks.append(listed)
    return "\n".join(blocks)


def system_channel(channel: Optional[str]) -> str:
    """Where the chat is, as the system prompt's first line says it (chunk 6b):
    "over WhatsApp" (the words before 6b, byte for byte), "on the website" for the bot
    page and the bubble, else "in this chat" (Try it, an eval)."""
    value = (channel or "").strip().lower()
    if value == "whatsapp":
        return "over WhatsApp"
    if value == "web":
        return "on the website"
    return "in this chat"


def build_agent_prompt(
    message: str,
    *,
    passages: List[Dict[str, Any]],
    history: Optional[List[Dict[str, str]]] = None,
    searches: Sequence[Dict[str, Any]] = (),
    feedback: Optional[str] = None,
    answer_mode: Optional[str] = None,
    tools: Sequence[Tool] = (),
    tool_budget: int = 0,
    knowledge_topics: Optional[Sequence[str]] = None,
    decline_text: Optional[str] = None,
    max_chars: int = 1400,
    persona: Optional[Dict[str, Any]] = None,
    prompts: Optional[Dict[str, Any]] = None,
    lists: bool = False,
    today: str = "",
    run_today: str = "",
    memory: str = "",
    history_lead: str = "",
    can_book: bool = False,
    channel: Optional[str] = None,
    takes_details: bool = False,
    mood: str = "",
    playbooks: str = "",
    media_items: Optional[Sequence[Dict[str, Any]]] = None,
    session: str = "",
    reply_language: str = "",
) -> str:
    """The agent step's prompt. Empty when the template is missing (the caller
    refuses to run unguided). `session` (SS1) is the guided session's section, last,
    so it is the final word on this turn; empty, the prompt is exactly as before."""
    body = load_and_format(
        AGENT_PROMPT_PATH,
        prompts=prompts,
        message=message.strip(),
        passages=format_passages(passages),
        history=_with_lead(
            history_lead,
            format_history(
                history,
                max_turns=settings.AGENT_RUNTIME.MAX_HISTORY_MESSAGES,
                max_chars=AGENT_HISTORY_CHARS,
            ),
        ),
        feedback=format_feedback(feedback),
        answer_scope=format_answer_scope(answer_mode),
        searches=format_searches(searches),
        tools=format_tools(tools, media_items),
        tool_budget=tool_budget,
        knowledge_topics=format_topics(knowledge_topics),
        decline_text=(decline_text or "").strip() or "I don't have that information.",
        max_chars=max_chars,
        channel=system_channel(channel),
        # S-57: the date on every run, so a bot without lists knows it too.
        today=run_today,
    )
    if not body:
        return body
    # The persona goes first, fenced and ranked below the rules that follow, as in
    # v1's answer prompt.
    # With list tools (chunk 6), the lists section follows the purpose.
    section = (
        load_and_format(LISTS_PROMPT_PATH, prompts=prompts, today=today).strip()
        if lists
        else ""
    )
    # Memory (chunk 8a) follows the lists; Bring in customers' booking variant is
    # chosen when the run can book.
    prompt = (
        format_persona(
            persona,
            prompts,
            lists=section,
            memory=memory,
            can_book=can_book,
            channel=channel,
            takes_details=takes_details,
            mood=mood,
            playbooks=playbooks,
        )
        + body
    )
    if session.strip():
        prompt = f"{prompt.rstrip()}\n\n{session.strip()}\n"
    line = reply_language_line(reply_language)
    if line:
        prompt = f"{prompt.rstrip()}\n\n{line}\n"
    return prompt


#: SV3-17 (E-22): the language each message is in, as ally-be read it, and how
#: to write it. Marathi was answered in Hindi (the prompt's Devanagari examples
#: are Hindi) and English in Hinglish.
_REPLY_LANGUAGES = {
    "en": "English",
    "hi": "Hindi in Devanagari script",
    "hi-latn": "Hinglish: Hindi written in Latin letters",
    "mr": "Marathi in Devanagari script (Marathi, not Hindi)",
    "bn": "Bengali",
    "ta": "Tamil",
    "te": "Telugu",
    "gu": "Gujarati",
    "kn": "Kannada",
    "ml": "Malayalam",
    "pa": "Punjabi",
}


def reply_language_line(code: str) -> str:
    """SV3-17: one line naming the language of the person's latest message. Empty
    for a code it doesn't know, so the prompt is exactly as before."""
    name = _REPLY_LANGUAGES.get((code or "").strip().lower())
    if not name:
        return ""
    return (
        f"# Reply language\nTheir latest message is in {name}. Write the whole reply "
        f"in {name}, whatever language the passages or earlier messages are in."
    )


def _with_lead(lead: str, history: str) -> str:
    """The person's name and this chat's summary ahead of the last messages (chunk
    8a); the history exactly as today when there's neither."""
    return f"{lead}\n{history}" if lead else history
