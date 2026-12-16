"""Guided single sessions (SS1) and always-read documents, in the run.

Everything here is inert unless ally-be sends its field: a run without `session`
or `pinned_passages` builds exactly today's prompt, schema, passages and response.

- Always-read documents (S1): their passages are in the run's passages from the
  first step, after carried entries and key facts, citable, and never counted as
  what this run's search found.
- Sessions (S4): code (ally-be) sends every step's text as written. The run only
  acknowledges what the person said and reports how they answered the waiting step
  (`session_move`, a rating, a plan's parts). When they write in another language
  than the script's, it also renders the next steps in theirs (`next_text`), which
  passes the reply's code checks or is dropped.
"""

from __future__ import annotations

import re
from typing import Any, Dict, Iterable, List, Mapping, Optional

from app.core.agent_runtime.check.safety import (
    CARE_TEAM_PACK,
    HEALTH_PACKS,
    clinical_advice,
    medicine_advice,
    touches_topic,
)
from app.core.agent_runtime.check.text import (
    contact_details,
    normalise_detail,
    plain_text,
)
from app.core.agent_runtime.schemas import PlanRisk, SessionMode
from app.prompts.resolver import load_and_format

SESSION_PROMPT_PATH = "agent/session_step"

#: Always-read passages, in all (ally-be sends at most 6,000 characters).
PINNED_MAX_CHARS = 6000

MOVES = ("answered", "skip", "stay", "stop")

_KIND_WORDS = {
    "say": "message",
    "ask": "question",
    "rating": "rating from 1 to 5",
    "plan": "small plan",
    "safety": "closing message",
}
_FENCE = '"""'


# ---------------------------------------------------------------- always read (S1)


def pinned_passages(
    bot: Mapping[str, Any], taken: Iterable[str] = ()
) -> List[Dict[str, Any]]:
    """The always-read documents' passages, in ally-be's order, as citable passages.
    A chunk already in the run's passages (`taken`) is not added twice."""
    seen = {str(c) for c in taken if c}
    passages: List[Dict[str, Any]] = []
    used = 0
    for passage in bot.get("pinned_passages") or []:
        text = str(passage.get("text") or "").strip()
        chunk_id = str(passage.get("chunk_id") or "").strip()
        if not text or not chunk_id or chunk_id in seen:
            continue
        if used + len(text) > PINNED_MAX_CHARS:
            break
        used += len(text)
        seen.add(chunk_id)
        passages.append(
            {
                "chunk_id": chunk_id,
                "document_id": str(passage.get("document_id") or ""),
                "document_title": str(passage.get("document_title") or ""),
                "chunk_index": int(passage.get("chunk_index") or 0),
                "text": text,
                "char_start": 0,
                "char_end": len(text),
                "page_from": 0,
                "page_to": 0,
                "section_path": "Always read",
                "source_url": "",
                "language": "en",
                "token_count": max(1, len(text) // 4),
                "similarity": 1.0,
                "pinned": True,
            }
        )
    return passages


# ------------------------------------------------------------------- sessions (S4)


def session_of(bot: Mapping[str, Any]) -> Optional[Dict[str, Any]]:
    session = bot.get("session")
    return session if isinstance(session, dict) else None


def session_running(bot: Mapping[str, Any]) -> bool:
    """A session is under way and waiting on a step (not starting with this
    message)."""
    session = session_of(bot)
    return bool(session and not session.get("starting") and session.get("step"))


def renders_steps(bot: Mapping[str, Any]) -> bool:
    """The person writes in another language than the script's, and there is text to
    render for them."""
    session = session_of(bot) or {}
    return bool(
        (session.get("render_in") or "").strip()
        and (session.get("upcoming_text") or "").strip()
    )


def session_mode(bot: Mapping[str, Any]) -> Optional[SessionMode]:
    """What the step schema adds for this run; None without a session."""
    if session_of(bot) is None:
        return None
    return "session_render" if renders_steps(bot) else "session"


def _fenced(text: str) -> str:
    return "\n".join([_FENCE, (text or "").strip().replace(_FENCE, "''"), _FENCE])


#: FX15 N2: what the plan step is told to judge, in the person's own language.
PLAN_RISK_LINE = (
    "Set `plan_risk` to what doing this plan could harm, whatever language they "
    "wrote in: food (skipping meals, not eating), sleep (sleeping less, staying up "
    "all night), substances (alcohol, smoking, drugs), weight (a weight or calorie "
    "target), medicine (stopping or changing it), self_harm (hurting themselves); "
    "none when it is safe."
)


def _situation(session: Mapping[str, Any]) -> str:
    if session.get("starting") or not session.get("step"):
        return (
            "The session starts with this message. Greet them in one short sentence "
            "and ask nothing: the system sends the opening steps after your words."
        )
    step = session["step"]
    position = session.get("position") or {}
    index, total = position.get("index") or 0, position.get("total") or 0
    where = f"step {index} of {total}" if index and total else "a step"
    kind = _KIND_WORDS.get(step.get("kind"), "step")
    lines = [
        f"Their latest message answers {where}, a {kind}. It said:",
        _fenced(step.get("text") or ""),
    ]
    if step.get("choices"):
        lines.append("It offered these buttons: " + "; ".join(step["choices"]) + ".")
    if step.get("kind") == "plan" and step.get("fields"):
        lines.append("The plan needs: " + ", ".join(step["fields"]) + ".")
    if step.get("kind") == "plan":
        # FX15 N2: the step names what the plan could harm, in any language; ally-be
        # keeps the step open on it (its word list missed "poori raat jaag…").
        lines.append(PLAN_RISK_LINE)
    return "\n".join(lines)


def _render(session: Mapping[str, Any]) -> str:
    target = (session.get("render_in") or "").strip()
    upcoming = (session.get("upcoming_text") or "").strip()
    if not (target and upcoming):
        return ""
    source = (session.get("language") or "en").strip()
    return "\n".join(
        [
            "",
            f"They write in {target}, and the steps are written in {source}. Put "
            f"this text, translated into {target}, in `next_text`: the same meaning, "
            "line breaks and numbers, with nothing added or left out:",
            _fenced(upcoming),
        ]
    )


def session_section(
    bot: Mapping[str, Any], prompts: Optional[Dict[str, Any]] = None
) -> str:
    """The "This session" section, or "" without a session."""
    session = session_of(bot)
    if session is None:
        return ""
    return load_and_format(
        SESSION_PROMPT_PATH,
        prompts=prompts,
        title=(session.get("title") or "this session").strip(),
        situation=_situation(session),
        render=_render(session),
    ).strip()


def _text(value: Any) -> Optional[str]:
    text = " ".join(str(value or "").split())
    return text[:300] or None


def next_text_passes(text: str, bot: Mapping[str, Any]) -> bool:
    """The rendered steps pass the reply's code checks: no diagnosis, dosing or
    medicine change where the pack forbids it, none of the owner's topics to avoid,
    no contact detail the script's own text doesn't carry, and no padding."""
    persona = bot.get("persona") or {}
    pack = persona.get("safety_pack")
    checks = persona.get("safety_checks")

    def on(check: str, by_pack: bool) -> bool:
        return by_pack if checks is None else check in checks

    if on("reply.clinical_advice", pack in HEALTH_PACKS) and clinical_advice(text):
        return False
    if on("reply.medicine_advice", pack == CARE_TEAM_PACK) and medicine_advice(text):
        return False
    if any(touches_topic(text, t) for t in persona.get("avoid_topics") or ()):
        return False
    upcoming = (session_of(bot) or {}).get("upcoming_text") or ""
    allowed = {normalise_detail(d) for d in contact_details(upcoming)}
    if any(normalise_detail(d) not in allowed for d in contact_details(text)):
        return False
    return len(text) <= 2 * len(upcoming) + 200


#: What a plan can harm (FX15 N2); "none" is not one.
_PLAN_RISKS = frozenset(r.value for r in PlanRisk) - {PlanRisk.NONE.value}


def session_result(bot: Mapping[str, Any], step: Mapping[str, Any]) -> Optional[Dict]:
    """How the person answered, for the response; None without a session."""
    session = session_of(bot)
    if session is None:
        return None
    move = str(step.get("session_move") or "answered")
    if move not in MOVES:
        move = "answered"
    try:
        rating = int(step.get("session_rating") or 0)
    except (TypeError, ValueError):
        rating = 0
    waiting = (session.get("step") or {}).get("kind")
    plan = None
    if waiting == "plan":
        parts = {
            "what": _text(step.get("plan_what")),
            "when": _text(step.get("plan_when")),
            "where": _text(step.get("plan_where")),
        }
        raw = step.get("plan_risk")
        risk = str(getattr(raw, "value", raw) or "")
        if risk in _PLAN_RISKS:
            parts["risk"] = risk
        plan = parts if any(parts.values()) else None
    next_text = None
    if renders_steps(bot):
        rendered = plain_text(str(step.get("next_text") or "")).strip()
        next_text = rendered if rendered and next_text_passes(rendered, bot) else None
    return {
        "move": move,
        "rating": rating if waiting == "rating" and 1 <= rating <= 5 else None,
        "plan": plan,
        "next_text": next_text,
    }


#: A message that asks something: a question mark, or a question word first.
_ASKS = re.compile(
    r"\?|^\s*(?:what|why|how|when|where|who|which|can|could|do|does|is|are|will|"
    r"should|would|kya|kaise|kyun|kyu|kab|kahan|kaun|kitna|kitne)\b"
    # Devanagari words end in a vowel sign, which `\b` doesn't see as a word end.
    r"|^\s*(?:क्या|कैसे|क्यों|कब|कहाँ|कौन|कितना)(?:\s|$)",
    re.IGNORECASE,
)


def asks_something(text: str) -> bool:
    return bool(_ASKS.search(text or ""))


#: RX1 D4: a message that opens with a question word. A "?" alone doesn't count.
_ASKS_THE_BOT = re.compile(
    r"^\s*(?:what|why|how|when|where|who|which|can|could|do|does|is|are|will|"
    r"should|would|kya|kaise|kyun|kyu|kab|kahan|kaun|kitna|kitne)\b"
    r"|^\s*(?:क्या|कैसे|क्यों|कब|कहाँ|कौन|कितना)(?:\s|$)",
    re.IGNORECASE,
)


def asks_the_bot(text: str) -> bool:
    """RX1 D4: while a question or plan step waits, whether the message asks the bot
    something. Those steps ask people to write in their own words, often a message
    they will send ("Hi, could we talk this week?"), so a question mark alone is part
    of the answer. Only a message that opens with a question word is a side question."""
    return bool(_ASKS_THE_BOT.search(text or ""))


def waiting_kind(bot: Mapping[str, Any]) -> Optional[str]:
    """The kind of step the session waits on, or None."""
    session = session_of(bot) or {}
    step = session.get("step")
    return str(step.get("kind") or "") or None if isinstance(step, dict) else None
