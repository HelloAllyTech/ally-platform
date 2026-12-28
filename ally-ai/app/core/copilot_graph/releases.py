"""AF3-L: the behaviour diff and releases as lines (TEXTS-AF3 §6–7).

ally-be decides everything by code: whether a diff started, what each release
changed, which one is live. These lines carry its text ids and values to the
relay, which renders each in the person's language.
"""

from __future__ import annotations

from typing import Any, Dict, List

#: The look tools whose results are lines by code.
RELEASE_LOOK_TOOLS = ("check_changes", "my_releases")


def release_lines(result: Dict[str, Any], read: int) -> List[Dict[str, Any]]:
    """Each item ally-be sent, as a line, in its order."""
    source = f"read:{read}"
    lines = []
    for item in result.get("items") or []:
        if isinstance(item, dict) and item.get("text_id"):
            lines.append(
                {
                    "text_id": str(item["text_id"]),
                    "values": dict(item.get("values") or {}),
                    "source": source,
                }
            )
    return lines
