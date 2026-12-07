"""Question-card formats, ported from ally-be's ``engine/strategy-formats.ts``.

The fake gateway normalises drafted cards as ally-be does, and the simulated owner's
choices are checked with the same rules, so a card or an answer the real system would
refuse is refused here too. Keep in step with the TypeScript; a test pins the shared
behaviour on examples.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional

MAX_OPTIONS = 5

FORMATS: Dict[str, Dict[str, Any]] = {
    "pick_one": {"label": "Pick one", "min": 2, "max": MAX_OPTIONS},
    "pick_several": {"label": "Pick several", "min": 3, "max": MAX_OPTIONS},
    "rank": {"label": "Rank these", "min": 3, "max": MAX_OPTIONS},
    "this_vs_that": {"label": "This vs that", "min": 2, "max": 2},
    "scale": {"label": "Scale", "min": 0, "max": 0},
    "allocate": {"label": "Allocate 100 points", "min": 2, "max": MAX_OPTIONS},
    "yes_no": {"label": "Yes or no", "min": 2, "max": 2},
}


def normalise_draft(draft: Dict[str, Any]) -> Dict[str, Any]:
    """``{"ok": True, format, options, formatConfig?}`` or ``{"ok": False, error}``."""
    fmt = draft.get("format") if draft.get("format") in FORMATS else "pick_one"
    seen: set = set()
    options: List[Dict[str, Any]] = []
    for index, option in enumerate(draft.get("options") or []):
        label = str((option or {}).get("label") or "").strip()[:200]
        if not label:
            continue
        oid = str(option.get("id") or "").strip()[:40] or f"o{index + 1}"
        while oid in seen:
            oid = f"{oid}_{index + 1}"
        seen.add(oid)
        clean: Dict[str, Any] = {"id": oid, "label": label}
        if option.get("consequence"):
            clean["consequence"] = str(option["consequence"]).strip()[:240]
        if option.get("evidenceIds"):
            clean["evidenceIds"] = [str(e) for e in option["evidenceIds"]][:5]
        if option.get("contrarian"):
            clean["contrarian"] = True
        options.append(clean)

    cfg = draft.get("formatConfig") or {}
    if fmt == "scale":
        lo = _num(cfg.get("min"), 1)
        hi = _num(cfg.get("max"), 5)
        if hi <= lo:
            return {"ok": False, "error": "Scale max must exceed min."}
        out_cfg: Dict[str, Any] = {"min": lo, "max": hi}
        for key in ("minLabel", "maxLabel"):
            if cfg.get(key):
                out_cfg[key] = str(cfg[key])[:60]
        return {"ok": True, "format": fmt, "options": [], "formatConfig": out_cfg}

    if fmt in ("pick_several", "rank") and len(options) == 2:
        fmt = "pick_one"
    rule = FORMATS[fmt]
    if len(options) < rule["min"]:
        return {
            "ok": False,
            "error": f"{rule['label']} needs at least {rule['min']} options.",
        }
    options = options[: rule["max"]]
    result: Dict[str, Any] = {"ok": True, "format": fmt, "options": options}
    if fmt == "pick_several" and _num(cfg.get("maxPicks"), 0) > 0:
        result["formatConfig"] = {"maxPicks": min(int(cfg["maxPicks"]), len(options))}
    return result


def _num(value: Any, default: float) -> float:
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def validate_choice(
    card: Dict[str, Any],
    choice: Optional[Dict[str, Any]],
    free_text: Optional[str],
) -> Optional[str]:
    """An error for the owner, or None when the choice fits the card."""
    has_text = bool(free_text and free_text.strip())
    empty = not choice or (
        choice.get("optionId") is None
        and not choice.get("optionIds")
        and not choice.get("order")
        and choice.get("value") is None
        and not choice.get("allocation")
    )
    if empty:
        return None if has_text else "Pick an option or write your own answer."
    ids = {o["id"] for o in card.get("options", [])}
    fmt = card.get("format")
    cfg = card.get("formatConfig") or {}
    if fmt in ("pick_one", "yes_no", "this_vs_that"):
        return (
            None
            if choice.get("optionId") in ids
            else "That option is not on this card."
        )
    if fmt == "pick_several":
        picked = choice.get("optionIds") or []
        if not picked or any(p not in ids for p in picked):
            return "Pick one or more options from this card."
        if len(set(picked)) != len(picked):
            return "Each option once."
        max_picks = cfg.get("maxPicks")
        return (
            f"Pick at most {max_picks}."
            if max_picks and len(picked) > max_picks
            else None
        )
    if fmt == "rank":
        order = choice.get("order") or []
        complete = (
            len(order) == len(ids)
            and len(set(order)) == len(order)
            and set(order) == ids
        )
        return None if complete else "Put every option in order."
    if fmt == "scale":
        lo, hi = cfg.get("min", 1), cfg.get("max", 5)
        value = _num(choice.get("value"), float("nan"))
        return None if lo <= value <= hi else f"Choose a value from {lo} to {hi}."
    if fmt == "allocate":
        alloc = choice.get("allocation") or {}
        if any(k not in ids or _num(v, -1) < 0 for k, v in alloc.items()):
            return "Points can only go to options on this card."
        total = sum(_num(v, 0) for v in alloc.values())
        return None if round(total) == 100 else "Points must add up to 100."
    return "Unknown card format."


def describe_choice(
    card: Dict[str, Any],
    choice: Optional[Dict[str, Any]],
    free_text: Optional[str] = None,
    confidence: Optional[float] = None,
) -> str:
    """One readable line, as ally-be writes it into the decision log."""
    labels = {o["id"]: o["label"] for o in card.get("options", [])}

    def label(oid: str) -> str:
        return labels.get(oid, oid)

    parts: List[str] = []
    choice = choice or {}
    if choice.get("optionId"):
        parts.append(f"Chose: {label(choice['optionId'])}")
    if choice.get("optionIds"):
        parts.append("Chose: " + "; ".join(label(i) for i in choice["optionIds"]))
    if choice.get("order"):
        parts.append(
            "Ranked: "
            + " ".join(f"{n + 1}. {label(i)}" for n, i in enumerate(choice["order"]))
        )
    if choice.get("value") is not None:
        cfg = card.get("formatConfig") or {}
        parts.append(
            f"Scale: {choice['value']} ({cfg.get('min', 1)} = "
            f"{cfg.get('minLabel', 'low')}, {cfg.get('max', 5)} = "
            f"{cfg.get('maxLabel', 'high')})"
        )
    if choice.get("allocation"):
        parts.append(
            "Points: "
            + ", ".join(
                f"{label(k)} {v}"
                for k, v in choice["allocation"].items()
                if _num(v, 0) > 0
            )
        )
    if confidence is not None:
        parts.append(f"How sure: {round(confidence * 100)}%")
    if free_text and free_text.strip():
        parts.append(f"In their words: {free_text.strip()}")
    return " | ".join(parts)
