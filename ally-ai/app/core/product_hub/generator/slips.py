"""Small slips in a finished draft, put right before its checks (12-25: a question
with nobody to ask cost a whole write-up). Code only, and it only takes away: nothing
here adds a word of its own. ally-be's gate has the same rules (generator.rules
`parseDraft`).
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Set

SUMMARY_SENTENCES = 2
ANSWERS_MIN = 2
ANSWERS_MAX = 4

#: Dots that end no sentence, though both services count one after them.
_ABBREVIATIONS = (
    (re.compile(r"\be\.g\.,?", re.I), "for example"),
    (re.compile(r"\bi\.e\.,?", re.I), "that is"),
    (re.compile(r"\bvs\."), "vs"),
)


def two_sentences(text: str) -> str:
    for dots, words in _ABBREVIATIONS:
        text = dots.sub(words, text)
    parts = [p.strip() for p in re.split(r"(?<=[.!?])\s+", text.strip()) if p.strip()]
    return " ".join(parts[:SUMMARY_SENTENCES])


def tidy(draft: Dict[str, Any], optional: Set[str]) -> Dict[str, Any]:
    """The draft with its small slips put right. A question with nobody named stays:
    ally-be asks whoever Settings lists, then the product owners."""
    prd = {k: v for k, v in (draft.get("prd") or {}).items() if v or k not in optional}
    questions: List[Dict[str, Any]] = []
    for q in draft.get("questions") or []:
        answers = list(dict.fromkeys(q.get("proposedAnswers") or []))[:ANSWERS_MAX]
        if len(answers) >= ANSWERS_MIN:
            questions.append({**q, "proposedAnswers": answers})
            continue
        # Nothing to choose between: it stands as an open point where it belongs.
        at = q.get("criterionKey")
        if at and prd.get(at):
            prd[at] = f"{prd[at]}\n\nStill open: {q['text']}"
    return {
        **draft,
        "summary": two_sentences(draft.get("summary") or ""),
        "prd": prd,
        "questions": questions,
    }
