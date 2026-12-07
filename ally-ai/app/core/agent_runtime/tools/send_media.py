"""`send_media` (chunk MM1): attach one of the organisation's own files to a reply.

The owner uploads photos, videos, recordings and PDFs, each with a "Send this
when…" line. ally-be offers the published, active ones that suit the person's
language as `media_items` (a short reference, kind, title and line; never the file
or a link), and names `send_media` in the gateway only then. The agent attaches at
most one, when its line clearly fits; ally-be checks it and sends it with the reply,
only with a normal answer. Texts: `docs/agents-v2/TEXTS-MM1.md` §6, approved 7 Dec.
"""

from __future__ import annotations

from typing import Any, Dict, Iterable, Mapping, Optional

from pydantic import BaseModel, Field

from app.core.agent_runtime.tools.gateway import gateway_tool

NAME = "send_media"

#: Model-facing (TEXTS-MM1 §6a).
REF_DESCRIPTION = 'The file\'s reference from "What you can send", for example m1.'
ASKED_AGAIN_DESCRIPTION = "True only if the person asked for this same file again."


class SendMediaInput(BaseModel):
    # Defaults: step schemas build each tool's input empty. ally-be refuses "".
    ref: str = Field("", description=REF_DESCRIPTION, max_length=40)
    asked_again: bool = Field(False, description=ASKED_AGAIN_DESCRIPTION)


#: Model-facing (TEXTS-MM1 §6a; revised after the media eval, approved 7 Dec).
DESCRIPTION = (
    "Attach one of the organisation's own files (a photo, video, recording or PDF) "
    'to your reply, from the list under "What you can send". Before every reply, '
    'read that list: when an item\'s "send when" line fits this message or the step '
    "you just completed (for example, a booking you just confirmed), attach it "
    "first, then reply. At most one per reply. Your reply must still answer fully "
    "on its own; the file adds to it. Say in a few words what you've sent (for "
    'example, "I\'ve sent a map below"). Never attach a file to a reply about '
    "someone's safety, an emergency or a refusal, or when the line only touches the "
    "subject. If it says the file was already sent, don't attach it again unless "
    "they asked for it again."
)

#: Model-facing (TEXTS-MM1 §6b).
HEADING = (
    "What you can send (attach at most one with send_media, only when its line "
    "clearly fits):"
)
KINDS = {"image": "photo", "video": "video", "audio": "recording", "document": "PDF"}
MAX_ITEMS = 20


def _one_line(value: Any, limit: int) -> str:
    return " ".join(str(value or "").split())[:limit].replace('"', "'")


def media_block(items: Optional[Iterable[Mapping[str, Any]]]) -> str:
    """The "What you can send" list (TEXTS-MM1 §6b): one line per item, the owner's
    title and line quoted as data, newlines removed. "" with none."""
    lines = []
    for item in list(items or [])[:MAX_ITEMS]:
        ref = _one_line(item.get("ref"), 40)
        title = _one_line(item.get("title"), 80)
        when = _one_line(item.get("send_when"), 160)
        if not (ref and title and when):
            continue
        kind = KINDS.get(str(item.get("kind") or ""), "file")
        lines.append(f'- {ref} · {kind} · "{title}" · send when: {when}')
    return "\n".join([HEADING, *lines]) if lines else ""


def _said(outcome: Dict[str, Any]) -> Optional[str]:
    """ally-be's own line for the result (TEXTS-MM1 §6c), when it gave one."""
    result = outcome.get("result") or {}
    message = result.get("message") if isinstance(result, Mapping) else None
    return " ".join(str(message).split())[:300] if message else None


TOOL = gateway_tool(
    NAME,
    DESCRIPTION,
    SendMediaInput,
    risk="low",
    summarize=_said,
)


def sent_media(tool_calls: Iterable[Mapping[str, Any]]) -> bool:
    """Whether a file went with this run: a `send_media` or `send_source_file` call
    that ally-be accepted."""
    return any(
        call.get("tool") in (NAME, "send_source_file") and call.get("ok")
        for call in tool_calls or ()
    )
