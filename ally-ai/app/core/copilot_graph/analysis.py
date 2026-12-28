"""AF3-X: what an `analyze` read gives the answer (chunk-af3 §3 AF3-X 4).

The plan writes a number as ``{{name}}``; ally-be fills it from the run's outputs by
code and refuses any figure nobody gave. Here the read's outputs ride on the fact's
line, and its charts and tables become their own lines (AN-1, AN-2) for the panel.
A chart's SVG stays in ally-be under its ref; the plan sees only its rows.
"""

from __future__ import annotations

import re
from typing import Any, Dict, List

SLOT = re.compile(r"\{\{\s*([a-z][a-z0-9_]{0,40})\s*\}\}")
#: Rows of one table or chart the outward line carries (the gateway sends at most 40).
LINE_ROWS = 40


def analysis_outputs(result: Dict[str, Any]) -> Dict[str, Any]:
    """The run's numbers and the rows of its tables and charts, for binding."""
    return {
        "numbers": dict(result.get("numbers") or {}),
        "tables": [
            {"rows": list(t.get("rows") or [])[:LINE_ROWS]}
            for t in result.get("tables") or []
        ],
        "charts": [
            {"rows": list(c.get("rows") or [])[:LINE_ROWS]}
            for c in result.get("charts") or []
        ],
    }


def unknown_slots(text: str, result: Dict[str, Any]) -> List[str]:
    """Slots in the fact that name no number the run gave."""
    numbers = result.get("numbers") or {}
    return [n for n in SLOT.findall(text or "") if n not in numbers]


def _opens(result: Dict[str, Any]) -> List[Dict[str, str]]:
    """AF3-M: the Open link of each bot a read covered, as ally-be wrote it."""
    return [
        {"bot": str(b.get("bot") or ""), "open": str(b.get("open") or "")}
        for b in result.get("bots") or []
        if isinstance(b, dict) and b.get("open")
    ]


def _rows(rows: Any, numbers: Dict[str, Any]) -> List[Any]:
    """A table's rows, a cell naming one of the run's numbers shown as that number
    (code that put ``registrations_0`` in a cell meant the figure, not the key)."""
    out = []
    for row in list(rows or [])[:LINE_ROWS]:
        if isinstance(row, list):
            row = [
                numbers[c] if isinstance(c, str) and c in numbers else c for c in row
            ]
        out.append(row)
    return out


def analysis_lines(result: Dict[str, Any], read: int) -> List[Dict[str, Any]]:
    """AN-1 per chart (its SVG and rows), AN-2 per table, from one read."""
    lines: List[Dict[str, Any]] = []
    opens = _opens(result)
    numbers = result.get("numbers") or {}
    for c in result.get("charts") or []:
        lines.append(
            {
                "text_id": "AN-1",
                "values": {
                    "name": c.get("name"),
                    "title": c.get("title") or c.get("name"),
                    "columns": c.get("columns") or [],
                    "rows": _rows(c.get("rows"), numbers),
                    # ally-be keeps the SVG under this ref; the line never carries it.
                    "chart_ref": c.get("chart_ref") or "",
                    "opens": opens,
                },
                "source": f"read:{read}",
            }
        )
    for t in result.get("tables") or []:
        lines.append(
            {
                "text_id": "AN-2",
                "values": {
                    "name": t.get("name"),
                    "title": t.get("name"),
                    "columns": t.get("columns") or [],
                    "rows": _rows(t.get("rows"), numbers),
                    "total_rows": t.get("total_rows"),
                    "opens": opens,
                },
                "source": f"read:{read}",
            }
        )
    return lines


#: my_bots' per-bot figures a fact may cite, in this order (counts only).
MY_BOTS_FIGURES = (
    "messages",
    "people",
    "answered",
    "declined",
    "open_unanswered",
    "waiting_for_person",
    "left_to_do",
    "usage_usd",
)
#: The columns of the "your bots" table the answer shows, with an Open per bot.
MY_BOTS_COLUMNS = ("bot", "messages", "people", "waiting_for_person", "left_to_do")
DATE = re.compile(r"^(\d{4})-(\d{2})-(\d{2})")


def my_bots_outputs(result: Dict[str, Any]) -> Dict[str, Any]:
    """AF3-M: what a my_bots fact may cite, for ally-be's number check: each bot's
    figures, the totals ally-be added up, the count of bots and the days counted."""
    rows: List[List[Any]] = []
    for b in result.get("bots") or []:
        if not isinstance(b, dict):
            continue
        rows.append(
            [b.get("bot")] + [b.get(k) for k in MY_BOTS_FIGURES if b.get(k) is not None]
        )
        when = DATE.match(str(b.get("last_message_at") or ""))
        if when:
            rows.append([int(x) for x in when.groups()])
    numbers = {
        f"total_{k}": v
        for k, v in (result.get("totals") or {}).items()
        if isinstance(v, (int, float)) and not isinstance(v, bool)
    }
    numbers["total_bots"] = result.get("total_bots") or len(result.get("bots") or [])
    if result.get("days"):
        numbers["days"] = result["days"]
    return {"numbers": numbers, "tables": [{"rows": rows}], "charts": []}


def my_bots_lines(result: Dict[str, Any], read: int) -> List[Dict[str, Any]]:
    """AF3-M: one AN-2 table of the bots' own numbers, an Open link per bot."""
    bots = [b for b in result.get("bots") or [] if isinstance(b, dict)]
    if len(bots) < 2:
        return []
    return [
        {
            "text_id": "AN-2",
            "values": {
                "name": "your_bots",
                "title": "your_bots",
                "columns": list(MY_BOTS_COLUMNS),
                "rows": [[b.get(c) for c in MY_BOTS_COLUMNS] for b in bots][:LINE_ROWS],
                "total_rows": len(bots),
                "opens": _opens(result),
            },
            "source": f"read:{read}",
        }
    ]


def for_plan(result: Any) -> Any:
    """A read's result as the plan sees it: a chart's SVG is said, not shown."""
    if not isinstance(result, dict) or not result.get("charts"):
        return result
    out = dict(result)
    out["charts"] = [
        {k: v for k, v in c.items() if k not in ("svg", "chart_ref")} | {"drawn": True}
        for c in result["charts"]
        if isinstance(c, dict)
    ]
    out.pop("receipt", None)
    return out
