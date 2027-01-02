"""Today's number for the bet, asked for before the draft is judged (12-31).

    check -> figure: ask_today(draft) -> judge -> (one rewrite, with the answer)

A writer picks the number its work moves, and mostly could not say what it is today, or
took it from an old note. The product's own figures often can. So code asks the
Analytics Agent once, in the words of `bet.result`, and the answer becomes a signal of
source `analytics` that the one rewrite must use.

Only totals come back (ally-be checks the query and its rows). The answer is a figure,
never evidence that someone has the problem: it is `uncounted`. A question that fails
or can't be answered changes nothing.
"""

from __future__ import annotations

import time
from datetime import datetime, timezone
from typing import Any, Dict, Optional

from app.core.product_hub.generator.lookup import SIGNALS_MAX
from app.core.product_hub.generator.one_page import says_number
from app.core.product_hub.generator.runtime import HubRun

ASK_TOOL = "hub_gen_ask_analytics"
#: ally-be's cap on a question (GENERATOR_LIMITS.ANALYTICS_QUESTION_MAX).
QUESTION_MAX = 300
QUOTE_CHARS = 400
#: What the product counts itself. A number in a note or a report is as old as the note.
COUNTED_SOURCES = {"analytics", "org_usage", "quality_judges", "ai_costs"}
#: What a page says when its number was taken from words and nobody has counted it yet.
COUNT_FIRST = "Counted once in the product's own data, the same way, before building."
_ASK = "Over the last 90 days, without test organisations: "
_TOTALS = " Give this as one number, and the totals behind it."


def question_for(result: Dict[str, Any]) -> str:
    what = str(result.get("what") or "").strip().rstrip(".?")
    unit = str(result.get("unit") or "").strip()
    if not what:
        return ""
    room = QUESTION_MAX - len(_ASK) - len(_TOTALS) - len(unit) - 6
    return f"{_ASK}{what[:room]}{f' (in {unit})' if unit else ''}.{_TOTALS}"


def _result(draft: Dict[str, Any]) -> Dict[str, Any]:
    return ((draft.get("onePage") or {}).get("bet") or {}).get("result") or {}


def only_counted(draft: Dict[str, Any]) -> Dict[str, Any]:
    """The draft without a number for today that came from somebody's words. A sourceRef
    that names nothing is left for the page's own check to refuse."""
    result = _result(draft)
    source = next(
        (
            s.get("source")
            for s in draft["signals"]
            if s["ref"] == result.get("sourceRef")
        ),
        None,
    )
    if result.get("from") is None or source is None or source in COUNTED_SOURCES:
        return draft
    return _with_result(draft, _cleared(result))


def counted_first(draft: Dict[str, Any]) -> Dict[str, Any]:
    """The draft whose number has no value for today says that we count it first: a
    page with fours everywhere was lost because nobody wrote that line (01-02)."""
    result = _result(draft)
    if not result.get("what") or result.get("from") is not None:
        return draft
    if str(result.get("collect") or "").strip():
        return draft
    return _with_result(draft, {**result, "collect": COUNT_FIRST})


def said_by_source(draft: Dict[str, Any]) -> Dict[str, Any]:
    """The draft without a number for today that its source does not say. For a repair:
    the writer was told once."""
    result = _result(draft)
    texts = {s["ref"]: s.get("text") or s.get("quote") or "" for s in draft["signals"]}
    start = result.get("from")
    if start is None or says_number(texts.get(result.get("sourceRef"), ""), start):
        return draft
    return _with_result(draft, _cleared(result))


def _cleared(result: Dict[str, Any]) -> Dict[str, Any]:
    return {
        **result,
        "from": None,
        "to": None,
        "sourceRef": "",
        "collect": result.get("collect") or COUNT_FIRST,
    }


def _with_result(draft: Dict[str, Any], result: Dict[str, Any]) -> Dict[str, Any]:
    page = draft["onePage"]
    return {**draft, "onePage": {**page, "bet": {**page["bet"], "result": result}}}


def needs_number(draft: Dict[str, Any]) -> bool:
    """Whether the bet names what it counts and has no number for today."""
    result = _result(draft)
    return bool(result.get("what")) and result.get("from") is None


async def ask_today(
    run: HubRun, key: str, draft: Dict[str, Any]
) -> Optional[Dict[str, Any]]:
    """The signal with the answer, or None."""
    if (
        not any(t.name == ASK_TOOL for t in run.request.tools)
        or len(draft["signals"]) >= SIGNALS_MAX
        or not needs_number(draft)
    ):
        return None
    started = time.monotonic()
    question = question_for(draft["onePage"]["bet"]["result"])
    res = await run.call_tool(ASK_TOOL, {"question": question})
    items = res.get("items") if isinstance(res, dict) and res.get("ok") else None
    item = next((i for i in items or [] if i.get("sourceRef") and i.get("text")), None)
    have = {s["ref"] for s in draft["signals"]}
    if not item or item["sourceRef"] in have:
        run.step(f"figure:{key}", "none", started)
        return None
    run.step(f"figure:{key}", "found", started)
    text = str(item["text"])
    return {
        "ref": item["sourceRef"],
        "source": "analytics",
        "sourceRef": item["sourceRef"],
        "noteId": None,
        "seenAt": item.get("seenAt") or datetime.now(timezone.utc).isoformat(),
        "quote": text[:QUOTE_CHARS],
        "text": text,
        "tool": ASK_TOOL,
        "uncounted": True,
    }


def use_it(ref: str) -> str:
    """What the rewrite is told about the answer."""
    return (
        f"The product's own figures were asked about bet.result: signal {ref} has the "
        "answer. If it counts what bet.result says, put its number in `from` with that "
        "sourceRef, set a careful `to`, and say plainly in `because` when it is much "
        "lower or higher than the page assumed. If it shows that a step the work "
        "relies on does not happen today, fix that step first. If it counts something "
        "else, keep `from` empty and say in `collect` how we count it."
    )
