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


def analysis_lines(result: Dict[str, Any], read: int) -> List[Dict[str, Any]]:
    """AN-1 per chart (its SVG and rows), AN-2 per table, from one read."""
    lines: List[Dict[str, Any]] = []
    for c in result.get("charts") or []:
        lines.append(
            {
                "text_id": "AN-1",
                "values": {
                    "name": c.get("name"),
                    "title": c.get("title") or c.get("name"),
                    "columns": c.get("columns") or [],
                    "rows": list(c.get("rows") or [])[:LINE_ROWS],
                    # ally-be keeps the SVG under this ref; the line never carries it.
                    "chart_ref": c.get("chart_ref") or "",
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
                    "rows": list(t.get("rows") or [])[:LINE_ROWS],
                    "total_rows": t.get("total_rows"),
                },
                "source": f"read:{read}",
            }
        )
    return lines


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
