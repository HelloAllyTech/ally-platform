"""The mini PRD: what the product owner reads before accepting a draft.

The case answers say whose problem it is and why it matters. This adds the three things
a decision also needs: who will be able to do what, what Ally already has, and what is
left out. No technical plan: that is written after the product owner accepts. The
drafter writes it in the same call as the draft; code keeps only what it may (rule 3).
"""

from __future__ import annotations

from typing import Any, Callable, Dict, List

#: ally-be holds the same limits (mini-prd.rules.ts).
STORIES_MAX = 5
ITEMS_MAX = 5
TEXT_MAX = 400

#: Rejections the drafter reads: the closest to this problem, then the newest.
REJECTIONS_CLOSEST = 2
REJECTIONS_NEWEST = 3
REJECTED_PRD_MAX = 1500

MINI_PRD_SCHEMA: Dict[str, Any] = {
    "type": "object",
    "properties": {
        "userStories": {
            "type": "array",
            "description": "Who can do what, and why: one plain sentence each.",
            "items": {"type": "string"},
        },
        "existing": {
            "type": "array",
            "description": "What Ally already has, each with its codebase refs.",
            "items": {
                "type": "object",
                "properties": {
                    "text": {"type": "string"},
                    "signalRefs": {"type": "array", "items": {"type": "string"}},
                },
                "required": ["text", "signalRefs"],
            },
        },
        "notIncluded": {
            "type": "array",
            "description": "What this Opportunity leaves out: one plain sentence each.",
            "items": {"type": "string"},
        },
    },
    "required": ["userStories", "existing", "notIncluded"],
}


def _lines(raw: Any, most: int, clean: Callable[[str], str]) -> List[str]:
    out: List[str] = []
    for x in raw if isinstance(raw, list) else []:
        text = clean(x.strip()) if isinstance(x, str) else ""
        if text and len(text) <= TEXT_MAX and text not in out:
            out.append(text)
    return out[:most]


def read_mini_prd(
    raw: Any, signals: Dict[str, Dict[str, Any]], clean: Callable[[str], str]
) -> Dict[str, List[str]]:
    """The mini PRD as the draft keeps it. What Ally already has is kept only when it
    cites something the lookup returned: the model's memory of the product is no fact.
    """
    v = raw if isinstance(raw, dict) else {}
    looked_up = {r for r, s in signals.items() if s.get("source") == "codebase"}
    existing = [
        x.get("text")
        for x in (v.get("existing") if isinstance(v.get("existing"), list) else [])
        if isinstance(x, dict) and set(x.get("signalRefs") or []) & looked_up
    ]
    return {
        "userStories": _lines(v.get("userStories"), STORIES_MAX, clean),
        "existing": _lines(existing, ITEMS_MAX, clean),
        "notIncluded": _lines(v.get("notIncluded"), ITEMS_MAX, clean),
    }


#: Finished work the critic compares a draft with.
RELEASED_SHOWN = 6


def released_near(draft: Dict[str, Any]) -> List[Dict[str, Any]]:
    """The finished work a draft looks like, for the writer and the critic."""
    found = {
        o.get("code")
        or o["title"]: {
            "code": o.get("code"),
            "title": o["title"],
            "about": str(o.get("problem") or "")[:400],
            "on": str(o.get("releasedAt") or "")[:10],
        }
        for o in [*(draft.get("duplicates") or []), *(draft.get("similar") or [])]
        if str(o.get("stage") or "").lower() == "released"
    }
    return list(found.values())[:RELEASED_SHOWN]


def rejections_for(
    feedback: List[Any], similarity: List[float]
) -> List[Dict[str, Any]]:
    """The product owner's past rejections the drafter learns from: the ones closest to
    this problem, then the newest, each with the PRD they read when they said no."""
    ranked = sorted(range(len(feedback)), key=lambda i: -similarity[i])
    newest = sorted(
        range(len(feedback)), key=lambda i: feedback[i].decided_at, reverse=True
    )
    chosen = ranked[:REJECTIONS_CLOSEST]
    chosen += [i for i in newest if i not in chosen][:REJECTIONS_NEWEST]
    return [
        {
            "title": feedback[i].title,
            "whyRejected": feedback[i].feedback[:600],
            **(
                {"prdTheyRead": feedback[i].prd[:REJECTED_PRD_MAX]}
                if feedback[i].prd
                else {}
            ),
        }
        for i in chosen
    ]
