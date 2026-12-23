"""AF3-R: "Needs you", reports and watches as lines (TEXTS-AF3 §3–5).

ally-be finds every item by code from the screens' own reads; these lines carry
them to the relay, which renders each text in the person's language. The model
never decides what needs the person, nor whether a watch fired.
"""

from __future__ import annotations

from typing import Any, Dict, List

#: At most this many items, then "and {n} more" (NY-10), as ally-be shows them.
NEEDS_YOU_SHOWN = 8


def _line(text_id: str, source: str, **values: Any) -> Dict[str, Any]:
    return {"text_id": text_id, "values": values, "source": source}


def needs_you_lines(result: Dict[str, Any], read: int) -> List[Dict[str, Any]]:
    """NY-1, the items (each with its Open), NY-10, NY-12; or NY-11 when nothing."""
    source = f"read:{read}"
    items = [i for i in result.get("items") or [] if isinstance(i, dict)]
    if not items:
        return [_line("NY-11", source)]
    lines = [_line("NY-1", source, n=len(items))]
    for item in items[:NEEDS_YOU_SHOWN]:
        values = dict(item.get("values") or {})
        values["open"] = item.get("open") or ""
        lines.append(_line(str(item.get("text_id")), source, **values))
    if len(items) > NEEDS_YOU_SHOWN:
        lines.append(_line("NY-10", source, n=len(items) - NEEDS_YOU_SHOWN))
    if any(i.get("text_id") == "NY-2" for i in items):
        lines.append(_line("NY-12", source))
    return lines


def my_reports_lines(result: Dict[str, Any], read: int) -> List[Dict[str, Any]]:
    """SC-7 for the reports, WT-4 for the watches (ally-be words each one)."""
    source = f"read:{read}"
    lines = []
    if result.get("reports"):
        lines.append(_line("SC-7", source, reports=result["reports"]))
    if result.get("watches"):
        lines.append(_line("WT-4", source, watches=result["watches"]))
    return lines
