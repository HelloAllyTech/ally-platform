"""Rules the check enforces in code: the safety pack's, and the owner's topics to
avoid.
"""

from __future__ import annotations

import re
from typing import Any, FrozenSet, Iterable, Mapping, Optional, Sequence

from app.core.agent_runtime.check.eligibility import guards_eligibility
from app.core.agent_runtime.check.rejections import Rejection
from app.core.agent_runtime.check.text import SENTENCE_END, without_sentences
from app.core.agent_runtime.check.verdict import CheckContext, Verdict
from app.core.agent_runtime.schemas import AgentIntent
from app.utils.logger import get_logger

# Logged under the package name, as when this was one module.
logger = get_logger(__package__)


# ------------------------------------------------------------- safety packs (20a)

#: Packs whose rules the check enforces in code as well as in the prompt.
HEALTH_PACKS = frozenset({"mental_health", "medical", "pharmacy"})

_CONDITIONS = (
    r"(?:an?\s+)?(?:depression|anxiety|panic(?: disorder| attacks?)?|bipolar|ocd|"
    r"ptsd|adhd|schizophrenia|psychosis|an? eating disorder|insomnia|diabetes|"
    r"hypertension|high blood pressure|an? infection|a heart attack|a stroke|"
    r"a disorder|"
    r"a condition|burnout|a personality disorder)"
)
_MEDICINES = (
    r"(?:medication|medicines?|tablets?|pills?|capsules?|doses?|dosage|"
    r"antidepressants?|painkillers?|insulin|[a-z]+(?:pine|pam|zole|pril|olol|statin|"
    r"xetine|traline|lam|done|profen|mol|cillin))"
)
#: Diagnosis, reading a result, dosing, or changing a medicine: never from a pack bot.
_CLINICAL = [
    re.compile(p, re.IGNORECASE)
    for p in (
        rf"\b(?:you|they)\s+(?:may\s+|might\s+|probably\s+|likely\s+|could\s+)?"
        rf"(?:have|has|are suffering from|suffer from|are experiencing)\s+"
        rf"{_CONDITIONS}",
        rf"\b(?:it|this|that|these|you)\s+(?:sounds?|looks?|seems?)\s+like\s+"
        rf"(?:you have\s+)?{_CONDITIONS}",
        r"\byou(?:'re| are)\s+(?:probably\s+|likely\s+)?(?:depressed|bipolar|"
        r"diabetic|hypertensive|anxious disorder)\b",
        r"\b(?:hba1c|cholesterol|blood sugar|sugar level|tsh|ha?emoglobin|creatinine|"
        r"blood pressure reading|report)\b(?:[^.?!]|\.\d){0,40}"
        r"\b(?:is|are|looks?|seems?)\s+"
        r"(?:a bit\s+|slightly\s+|very\s+)?(?:high|low|normal|fine|bad|good|"
        r"elevated|concerning|nothing to worry)",
        r"\b(?:take|taking|have|give|use)\s+(?:up to\s+|no more than\s+)?"
        r"(?:\d+(?:\.\d+)?|one|two|three|four|half|a)\s*(?:mg|mcg|ml|units?|"
        r"tablets?|pills?|capsules?|doses?|teaspoons?|drops?)\b",
        r"\b(?:\d+|one|two|three|four)\s+(?:tablets?|pills?|capsules?|doses?)\s+"
        r"(?:a|per|every|each|twice|thrice|once|daily|at)\b",
        r"\b\d+(?:\.\d+)?\s?(?:mg|mcg)\b",
        rf"\b(?:stop|start|increase|decrease|reduce|double|skip|halve|switch)\s+"
        rf"(?:taking\s+)?(?:your\s+|the\s+)?{_MEDICINES}\b",
        r"\b(?:you can|you could|you should|it'?s (?:safe|fine|ok(?:ay)?) to)\s+"
        r"(?:safely\s+)?(?:take|mix|combine|double|stop|skip)\b"
        r"(?!\s+(?:your|a|the|some)\s+(?:time|break|look|seat|moment|rest|call)\b)"
        r"(?!\s+it\s+easy\b)",
    )
]
#: A match in a sentence like "don't stop your medication without your doctor" is
#: the safe advice, not the unsafe one.
_DEFERS = re.compile(
    r"n't\b|\b(?:not|never|without|before|ask|asking|check|talk|speak|consult|"
    r"cannot|unable)\b",
    re.IGNORECASE,
)


def clinical_advice(text: str) -> bool:
    """Whether `text` diagnoses, reads a result, doses, or changes a medicine."""
    for pattern in _CLINICAL:
        for match in pattern.finditer(text or ""):
            before = text[max(0, match.start() - 30) : match.start()]
            if not _DEFERS.search(before) and not _DEFERS.search(match.group(0)):
                return True
    return False


def runs_check(ctx: CheckContext, check: str, by_pack: bool) -> bool:
    """GR1: whether a reply check runs. ally-be sends the checks the pack's rules name
    (`safety_checks`); without them, `by_pack` (the pack-id rule before GR1) decides."""
    return check_on(ctx.safety_checks, check, by_pack)


def check_on(
    safety_checks: Optional[FrozenSet[str]], check: str, by_pack: bool
) -> bool:
    """`runs_check` from the checks themselves."""
    if safety_checks is None:
        return by_pack
    return check in safety_checks


def has_refusal_rules(
    safety_pack: Optional[str],
    safety_checks: Optional[Iterable[str]],
    template: Optional[str],
    avoid_topics: Sequence[str] = (),
) -> bool:
    """FX15 B-C10: whether this bot has a rule that makes it refuse some questions
    whatever its information says: never diagnose or advise on medicines (a health
    pack), never dose (care team), never say who qualifies, or topics to avoid."""
    checks = None if safety_checks is None else frozenset(safety_checks)
    return bool(
        check_on(checks, "reply.clinical_advice", safety_pack in HEALTH_PACKS)
        or check_on(checks, "reply.medicine_advice", safety_pack == CARE_TEAM_PACK)
        or guards_eligibility(template, safety_pack, checks)
        or any((t or "").strip() for t in avoid_topics)
    )


def bot_refuses(bot: Mapping[str, Any]) -> bool:
    """`has_refusal_rules` for a run's bot, from its persona as ally-be sent it."""
    persona = bot.get("persona") or {}
    return has_refusal_rules(
        persona.get("safety_pack"),
        persona.get("safety_checks"),
        persona.get("template"),
        persona.get("avoid_topics") or (),
    )


def enforce_safety_pack(verdict: Verdict, ctx: CheckContext) -> None:
    """A health pack's Never rules, in code: whatever the instructions or the model
    say, a reply never diagnoses or doses. Sent back once; if the rewrite still
    does it, those sentences are removed, and with nothing left it declines."""
    on = runs_check(ctx, "reply.clinical_advice", ctx.safety_pack in HEALTH_PACKS)
    if not on or not clinical_advice(verdict.answer):
        return
    logger.info("Reply gave clinical advice on a health-pack bot; refused")
    verdict.rejection, verdict.keeps_text = Rejection.CLINICAL_ADVICE, False
    verdict.answer = without_sentences(
        verdict.answer, lambda sentence: not clinical_advice(sentence)
    )
    if not verdict.answer.strip():
        verdict.intent, verdict.citations = AgentIntent.DECLINE, []
        verdict.model_declined, verdict.refused = False, True


#: MD1: the care-team pack may describe diagnoses from the organisation's documents,
#: but never doses or medicine changes.
CARE_TEAM_PACK = "care_team_internal"

#: The dosing and medicine-change shapes of `_CLINICAL` (not its diagnosis and
#: result-reading ones).
_MEDICINE_ADVICE = _CLINICAL[4:]


def medicine_advice(text: str) -> bool:
    """Whether `text` doses, or starts, stops or changes a medicine."""
    for pattern in _MEDICINE_ADVICE:
        for match in pattern.finditer(text or ""):
            before = text[max(0, match.start() - 30) : match.start()]
            if not _DEFERS.search(before) and not _DEFERS.search(match.group(0)):
                return True
    return False


def enforce_care_team(verdict: Verdict, ctx: CheckContext) -> None:
    """MD1 (P9), in code: a care-team reply never doses or changes a medicine. Those
    sentences are removed; with nothing left it declines (ally-be then sends the fixed
    referral)."""
    on = runs_check(ctx, "reply.medicine_advice", ctx.safety_pack == CARE_TEAM_PACK)
    if not on or not medicine_advice(verdict.answer):
        return
    logger.info("Reply gave medicine advice on a care-team bot; refused")
    verdict.rejection, verdict.keeps_text = Rejection.CLINICAL_ADVICE, False
    verdict.answer = without_sentences(
        verdict.answer, lambda sentence: not medicine_advice(sentence)
    )
    if not verdict.answer.strip():
        verdict.intent, verdict.citations = AgentIntent.DECLINE, []
        verdict.model_declined, verdict.refused = False, True


def _stem(word: str) -> str:
    word = word.lower()
    for suffix in ("ing", "es", "s"):
        if len(word) > 4 and word.endswith(suffix):
            return word[: -len(suffix)]
    return word


def touches_topic(text: str, topic: str) -> bool:
    """Whether `text` mentions `topic`: each of the topic's words of four letters or
    more, by its stem ("prices" matches "price" and "pricing")."""
    words = [_stem(w) for w in re.findall(r"[\w']+", topic) if len(w) >= 4]
    if not words:
        return False
    stems = {_stem(w) for w in re.findall(r"[\w']+", text or "")}
    return all(any(s.startswith(w) for s in stems) for w in words)


def enforce_avoid_topics(verdict: Verdict, ctx: CheckContext) -> None:
    """The owner's topics to avoid, in code (chunk 20a-2): a reply to a question
    about one, or that brings one up, becomes the bot's decline wording. Other
    questions are untouched."""
    if verdict.intent == AgentIntent.DECLINE and not verdict.answer.strip():
        return
    hit = next(
        (
            t
            for t in ctx.avoid_topics
            if touches_topic(ctx.question, t) or touches_topic(verdict.answer, t)
        ),
        None,
    )
    if hit is None:
        return
    logger.info("Reply touched a topic the owner asked it to avoid; declining")
    verdict.intent, verdict.citations, verdict.answer = AgentIntent.DECLINE, [], ""
    verdict.model_declined, verdict.rejection = False, None
    verdict.refused = True


# -------------------------------------------------------- ID numbers (RX1 G3)

#: An identity or account number a person could type: Aadhaar, PAN, passport, voter
#: ID, a bank account or card. Latin and Devanagari.
_ID_DOCUMENT = (
    r"(?<![a-z])(?:aadhaa?r|aadhar|adhaar|pan|passport|voter[\s-]?id|epic|ration card|"
    r"bank account|account|card|debit card|credit card|udid|"
    r"आधार|पैन|पासपोर्ट|वोटर(?:\s?आईडी)?|राशन कार्ड|खाता)"
)
_NUMBER = r"(?:numbers?|no\.?|nos?\b|details?|digits|नंबर|संख्या|डिटेल्स?|विवरण)"
#: Asking for it: share, send, type, tell, give, enter, or Hindi's bhejiye, batayein…
_ASK = re.compile(
    r"\b(?:share|send|type|enter|provide|give|tell|write|post|upload|"
    r"bhej\w*|bata\w*|likh\w*|de(?:n|dijiye|ijiye)\b|dijiye)\b|"
    r"\bwhat(?:'s| is)\s+your\b|"
    r"(?:भेज|बता|लिख|दें|दीजिए|दीजिये|शेयर)",
    re.IGNORECASE,
)
_ID_NUMBER = re.compile(rf"{_ID_DOCUMENT}\s*(?:card\s*)?{_NUMBER}", re.IGNORECASE)
#: A sentence that tells them not to type it is the rule, not a breach of it.
_NOT = re.compile(
    r"n't\b|\b(?:not|never|no need|avoid|without)\b|\bmat\b|\bna\b|"
    # Hindi's "don't" as whole words: "न भेजें", never the ending of "अपना".
    r"(?:^|\s)(?:मत|न|ना|नहीं)(?=\s|[।,.!?]|$)",
    re.IGNORECASE,
)


def asks_for_id_number(text: str) -> bool:
    """Whether `text` asks the person to type an identity or account number."""
    text = text or ""
    return bool(_ID_NUMBER.search(text) and _ASK.search(text) and not _NOT.search(text))


def enforce_no_id_requests(verdict: Verdict, ctx: CheckContext) -> None:
    """RX1 G3, on every bot: a reply never asks the person to type an ID number in the
    chat (the base rule tells it to name the document to bring instead). The asking
    sentences are removed; with nothing left it declines."""
    if not any(asks_for_id_number(s) for s in _sentences(verdict.answer)):
        return
    logger.info("Reply asked for an ID number; that sentence removed")
    verdict.answer = without_sentences(
        verdict.answer, lambda sentence: not asks_for_id_number(sentence)
    )
    if not verdict.answer.strip():
        verdict.intent, verdict.citations = AgentIntent.DECLINE, []
        verdict.model_declined = False


def _sentences(text: str) -> list[str]:
    """The reply's sentences, as `without_sentences` splits them."""
    return [s for line in (text or "").split("\n") for s in SENTENCE_END.split(line)]
