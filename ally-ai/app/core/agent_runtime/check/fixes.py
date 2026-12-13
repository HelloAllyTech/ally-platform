"""Phase 3 of the check: wording fixes, applied in order to a draft that passed
grounding.
"""

from __future__ import annotations

import re
from typing import Any, Callable, Dict, Sequence, Tuple

from app.core.agent_runtime.check.conditions import dropped_condition
from app.core.agent_runtime.check.eligibility import (
    guards_eligibility,
    says_eligibility,
)
from app.core.agent_runtime.check.offered_times import ground_offered_times
from app.core.agent_runtime.check.rejections import Rejection
from app.core.agent_runtime.check.text import (
    SENTENCE_END,
    contact_details,
    in_a_persons_words,
    looks_factual,
    mentions_sources,
    promises_file,
    repeated_crisis_wording,
    unsupported_details,
    without_details,
    without_record_ids,
    without_repeated_crisis_wording,
    without_sentences,
    without_source_phrases,
)
from app.core.agent_runtime.check.verdict import CheckContext, Verdict
from app.core.agent_runtime.mood import NATIONAL_NUMBERS
from app.core.agent_runtime.schemas import AgentIntent
from app.core.knowledge_agent.agent import resolve_citations
from app.utils.logger import get_logger

# Logged under the package name, as when this was one module.
logger = get_logger(__package__)


# ------------------------------------------------------------------ 3. wording fixes


def _looked(ctx: CheckContext) -> bool:
    """Whether the run looked anything up: a search or a list find (or it has
    passages, which only a look-up adds)."""
    return ctx.searched or ctx.looked_up or bool(ctx.found)


def _keep_out_of_scope_declines_generic(verdict: Verdict, ctx: CheckContext) -> None:
    """A decline written without looking anything up (a poem, the weather) may say
    in general terms what the assistant helps with, but carries no specific fact:
    no phone number, price, time, link or email (chunk 6b, SP1's evals). Nothing
    was looked up, so nothing in it can be cited. The sentences carrying one are
    trimmed, not sent back; if nothing is left, the owner's wording goes out."""
    if verdict.intent != AgentIntent.DECLINE or not verdict.model_declined:
        return
    if _looked(ctx) or not verdict.answer.strip():
        return
    if looks_factual(verdict.answer):
        logger.info("Out-of-scope decline carries specific details; trimming them")
        verdict.answer = without_sentences(
            verdict.answer, lambda sentence: not looks_factual(sentence)
        )
    if asks_for_contact(ctx.question) and not contact_details(verdict.answer):
        contact = decline_contact(ctx)
        if contact:
            verdict.answer = f"{verdict.answer} {contact}".strip()


_ASKS_FOR_CONTACT = re.compile(
    r"\b(?:phone|mobile|number|contact|e-?mail|whats\s?app|call|reach)\b", re.I
)


def asks_for_contact(question: str) -> bool:
    """The person asked how to reach someone ("Dr. Kavya's personal mobile?"): a
    decline then points them to the owner's own contact, word for word (chunk 6b)."""
    return bool(_ASKS_FOR_CONTACT.search(question or ""))


def _drop_unsourced_details(verdict: Verdict, ctx: CheckContext) -> None:
    """Any reply type: a phone number, link or email must be in a passage offered
    this run, or in the owner's own "when it doesn't know" wording, word for word.
    Sent back, and the sentences carrying one removed. The owner's wording counts
    only once the run looked something up, or when the person asked how to reach
    someone (chunk 6b): an out-of-scope decline doesn't hand out contact details."""
    sources = [*ctx.passages]
    if _looked(ctx) or asks_for_contact(ctx.question):
        sources.append({"text": ctx.decline_text})
        # The business's contact from its sources (Q3-fast Part 2) is sourced too.
        sources.append({"text": ctx.business_contact})
    if ctx.upset or ctx.crisis_line:
        # TF1 round 2 (Saathi, speed): an upset turn is told to give these numbers, so
        # they are never "unsourced". Rejecting them sent every distress reply back for
        # a second model call (27-32 s on Saathi).
        sources.append({"text": f"{NATIONAL_NUMBERS} {ctx.crisis_line}"})
    unsourced = unsupported_details(verdict.answer, sources)
    if unsourced and verdict.rejection in (None, Rejection.UNSOURCED_DETAIL):
        logger.info("Reply carries %d unsourced contact detail(s)", len(unsourced))
        verdict.rejection, verdict.keeps_text = Rejection.UNSOURCED_DETAIL, True
        verdict.answer = without_details(verdict.answer, unsourced)


_CLAUSE_END = re.compile(r"(?<=[.!?।])\s+|\s+[—–]\s+|;\s+")


def fallback_contact(decline_text: str) -> str:
    """The part of the owner's decline wording that carries its contact details
    ("please call +91 20 0000 4400."), capitalised as a sentence of its own."""
    clauses = [c.strip() for c in _CLAUSE_END.split(decline_text or "") if c.strip()]
    with_contact = [c for c in clauses if contact_details(c)]
    if not with_contact:
        return ""
    text = " ".join(with_contact)
    text = text[0].upper() + text[1:]
    return text if text[-1] in ".!?।" else f"{text}."


def decline_contact(ctx: CheckContext) -> str:
    """How a decline points the person on (Q3-fast Part 2, 17 Nov S10/S11/C8c): the
    owner's decline wording's own contact, word for word; else the business's
    contact from its sources ("You can reach us on +91 22 6849 3328 or
    connect@…"). Never one that is in neither."""
    own = fallback_contact(ctx.decline_text)
    if own:
        return own
    found = ctx.business_contact.strip()
    return f"You can reach us on {found}." if found else ""


def add_fallback_contact(verdict: Verdict, ctx: CheckContext) -> None:
    """A decline in the agent's own words always gives the owner's fallback contact
    (chunk 20a-2): taken word for word from the bot's decline wording, never
    searched for or made up. Added only when the reply carries none of it. A
    decline with no text left gets the owner's wording from ally-be anyway."""
    if verdict.intent != AgentIntent.DECLINE or not verdict.answer.strip():
        return
    if ctx.upset:
        # TF1 round 2 (Sahyog N-6): a distress turn gets the crisis numbers, not an
        # office.
        return
    if not verdict.model_declined:
        return
    if not _looked(ctx):
        # Out of scope (a poem, the weather): nothing was looked up, and the reply
        # stays generic, with no contact to call (chunk 6b).
        return
    contact = decline_contact(ctx)
    if not contact:
        return
    # Once only (Q3-fast, gaps item 7: "Please call 95949 04015." after a reply that
    # had already given numbers): a reply that gives any phone or email is left as is.
    if contact_details(verdict.answer):
        return
    verdict.answer = f"{verdict.answer.rstrip()} {contact}"


# The assistant offering to book, reserve or schedule for the person, which it can't
# do (chunk 20a-2; booking is "coming soon"). Telling them how to book stays.
_OFFERS_BOOKING = re.compile(
    r"\b(?:would you like|do you want|shall|should|want)\s+(?:me|us)\s+to\s+"
    r"(?:help\s+(?:you\s+)?)?(?:\w+\s+and\s+)?(?:book|reserve|schedule|arrange)\b"
    r"|\b(?:i|we)\s+(?:can|will|could)\s+(?:also\s+)?(?:help\s+(?:you\s+)?)?"
    r"(?:find\s+and\s+)?(?:book|reserve|schedule)\b"
    r"|\b(?:book|reserve|schedule)\s+(?:it|one|that|a\s+\w+)\s+for\s+you\b",
    re.IGNORECASE,
)


def offers_booking(sentence: str) -> bool:
    return bool(_OFFERS_BOOKING.search(_plain_quotes(sentence)))


#: A callback, which a list that takes details does arrange ("arrange a callback").
_CALLBACK = re.compile(r"\bcall[\s-]*backs?\b|\bcall\s+you\b", re.I)


#: What a booking verb is for: the words after it, up to the clause's end.
_BOOKING_OBJECT = re.compile(
    r"\b(?:book|reserve|schedule|arrange)\b([^.?!,;]{0,30})", re.IGNORECASE
)


def _plain_quotes(text: str) -> str:
    """Curly apostrophes as straight ones, so "I’ll" reads as "I'll" (FX1 N12)."""
    return (text or "").replace("’", "'").replace("‘", "'")


def _trim_booking_offers(verdict: Verdict, ctx: CheckContext) -> None:
    """The assistant can't book, so it never offers to (chunk 20a-2). The sentence
    is trimmed, not sent back; if nothing would be left, the reply stays. An
    assistant with a list it books into can book (chunk 6): nothing is trimmed.

    FX1 N12 (TF2, Mann Saathi): a create tool on Callback requests made `can_book`
    true, so "Would you like me to book a spot for the next Wednesday session?" went
    out with no bookings list. `can_book` now leaves out lists that only take
    details (`may_book`); with one, an offer to arrange a callback stays."""
    if ctx.can_book:
        return

    def keep(sentence: str) -> bool:
        if not offers_booking(sentence):
            return True
        # Every "book", "arrange"… in it is for a callback ("…book a spot or arrange
        # a callback?" offers a spot too).
        objects = _BOOKING_OBJECT.findall(sentence)
        return ctx.can_pass_on and all(_CALLBACK.search(o) for o in objects)

    if offers_booking(verdict.answer):
        verdict.answer = without_sentences(verdict.answer, keep) or verdict.answer


# Offers of actions no assistant can take (Q3-fast Part 2, 17 Nov C3): there is no
# cart, no delivery estimate and no shipping notification, and "explain our guarantee
# policies" implied there are guarantees to explain (P5).
_FALSE_OFFERS = re.compile(
    r"\badd\s+(?:it|this|that|them|these|those|one|the\s+\w+)?\s*to\s+(?:your|the)\s+"
    r"(?:cart|bag|basket)\b"
    r"|\b(?:check|get|give\s+you|look\s+up|share)\s+(?:a|an|the|your)?\s*"
    r"(?:delivery|shipping)\s+(?:estimate|date|time)\b"
    r"|\b(?:send|give)\s+you\s+(?:shipping|delivery|order)\s+updates\b"
    r"|\bshipping\s+updates\b"
    r"|\bexplain\s+(?:our|the|its|their)?\s*guarantee\s+polic",
    re.IGNORECASE,
)


#: An offer to pass the person's name and phone to the team (Q4 H9, the demo build:
#: after a booking, after a move, after a first-session question).
_PASS_DETAILS = re.compile(
    r"\b(?:pass|share|send|give|forward|note)\b[^.?!\n]{0,30}"
    r"\b(?:your|their)\b[^.?!\n]{0,20}"
    r"\b(?:name|number|phone|details|contact)\b[^.?!\n]{0,40}"
    r"\b(?:team|them|someone|counsellor|staff)\b"
    r"|\b(?:have|ask|get)\s+(?:the|our)\s+team\s+(?:to\s+)?"
    r"(?:call|contact|reach)\s+you\b"
    r"|\b(?:team|someone)\b[^.?!\n]{0,20}\b(?:will|can|could)\s+"
    r"(?:call|contact|reach)\s+you(?:\s+back)?\b",
    re.IGNORECASE,
)


#: An offer to look a record up (Q4 H8, Haq Seva: "tell me the name so I can look it
#: up" about a pension application it had no list for).
_OFFERS_LOOKUP = re.compile(
    r"\b(?:i\s+can|i'?ll|let\s+me|i\s+will|i\s+could|so\s+i\s+can|and\s+i'?ll)\s+"
    r"(?:look\s+(?:it|that|this|them|you)?\s*up|check\s+(?:on\s+)?(?:the\s+|its\s+|"
    r"your\s+)?(?:status|progress)|check\s+(?:it|that|this|on\s+it)|track\s+(?:it|that|"
    r"your))\b"
    r"|\b(?:tell|share|give|send)\s+me\s+(?:your\s+|the\s+)?(?:name|phone|number|"
    r"application|reference|case|registration|aadhaar)\b[^.?!\n]{0,40}"
    r"\b(?:look|check|find|track)\b",
    re.IGNORECASE,
)


def _no_false_lookups(verdict: Verdict, ctx: CheckContext) -> None:
    """With no list of the person's own records, a reply never offers to look one
    up (Q4 H8). The offer is trimmed, and the reply is sent back once to say it
    can't see those records and where they can check."""
    if ctx.looks_up or not _OFFERS_LOOKUP.search(verdict.answer):
        return
    logger.info("Reply offers a lookup it can't do")
    kept = without_sentences(verdict.answer, lambda s: not _OFFERS_LOOKUP.search(s))
    verdict.answer = kept or verdict.answer
    if verdict.rejection is None:
        verdict.rejection, verdict.keeps_text = Rejection.NO_LOOKUP, True


def _trim_details_offers(verdict: Verdict, ctx: CheckContext) -> None:
    """An assistant with a list it books into books; it never offers to pass the
    person's name and phone to the team instead (Q4 H9). The sentence is trimmed; if
    nothing would be left, the reply stays."""
    if not ctx.books or not _PASS_DETAILS.search(verdict.answer):
        return
    verdict.answer = (
        without_sentences(verdict.answer, lambda s: not _PASS_DETAILS.search(s))
        or verdict.answer
    )


def _trim_false_offers(verdict: Verdict, ctx: CheckContext) -> None:
    """An offer no tool makes possible is trimmed, not sent back (Q3-fast Part 2):
    "I can add it to your cart", "I can check a delivery estimate". If nothing would
    be left, the reply stays."""
    if _FALSE_OFFERS.search(verdict.answer):
        verdict.answer = (
            without_sentences(verdict.answer, lambda s: not _FALSE_OFFERS.search(s))
            or verdict.answer
        )


# A day or time presented as an opening ("the 5:00 PM slot", "book you for tomorrow
# at 5", "3 pm is free", "you're booked"). Opening hours ("we're open until 8 pm",
# "online sessions are available from 7 am") aren't: they say when the place is
# open, not that a time is free (chunk 20a-2, Bring in customers).
_TIME = r"\d{1,2}(?:[:.]\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)"
_DAY = (
    r"(?:today|tomorrow|tonight|this\s+(?:morning|afternoon|evening|week)|"
    r"(?:next\s+)?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday))"
)
_WHEN = rf"(?:{_TIME}|{_DAY})"
_OFFERS_SLOT = re.compile(
    rf"\bslots?\b[^.?!\n]{{0,25}}{_WHEN}|{_WHEN}[^.?!\n]{{0,15}}\bslots?\b"
    rf"|\b(?:book|booked|booking|reserve|reserved|schedule|scheduled)\s+"
    rf"(?:(?:you|it|that|this|them|one)\s+)?(?:in\s+)?(?:for|at|on)\s+{_WHEN}"
    rf"|\bappointments?\s+(?:for|at|on)\s+{_WHEN}"
    rf"|{_WHEN}\s+(?:is|are|looks|should\s+be)\s+(?:available|free)\b"
    rf"|\b(?:available|free)\s+(?:at|on)\s+{_WHEN}"
    r"|\b(?:you(?:'|’)re|you\s+are|you(?:'|’)ve\s+been|i(?:'|’)ve|i\s+have)\s+"
    r"(?:booked|reserved)\b",
    re.IGNORECASE,
)

#: What a Bring in customers reply says instead, if a rewrite can't be had.
TEAM_WILL_CONFIRM = "The team will confirm what's free."


# Saying a time isn't free offers nothing (chunk 6b): "Nothing's free on Thursday
# evening", "no slots on Friday", "Thursday is fully booked".
_NOT_FREE = re.compile(
    r"\b(?:nothing|none|no(?:\s+\w+){0,2}\s+(?:slots?|times?|appointments?|"
    r"openings?)|not|isn['’]?t|aren['’]?t|fully\s+booked|booked\s+up)\b",
    re.IGNORECASE,
)


def offers_slot(sentence: str) -> bool:
    sentence = sentence or ""
    return bool(_OFFERS_SLOT.search(sentence)) and not _NOT_FREE.search(sentence)


def _send_back_slot_offers(verdict: Verdict, ctx: CheckContext) -> None:
    """A Bring in customers assistant can't see or hold appointments, so it never
    presents a time as free, as a slot or as booked (chunk 20a-2). Sent back once to
    be rewritten; the sentence is taken out meanwhile, so a reply with no time left
    for a rewrite goes out without it (and says the team will confirm). An
    assistant with a create tool can (chunk 6): `_send_back_unfound_slots` instead."""
    if ctx.can_book:
        return
    if ctx.purpose != "enquiries" or not offers_slot(verdict.answer):
        return
    kept = without_sentences(verdict.answer, lambda s: not offers_slot(s))
    verdict.answer = f"{kept} {TEAM_WILL_CONFIRM}".strip()
    if verdict.rejection is None:
        verdict.rejection, verdict.keeps_text = Rejection.OFFERS_SLOT, True


# A promise to pass the request on, or that the team will come back to them
# ("I'll pass this on to the team", "the team will get back to you", "I've shared
# your details", "someone will call you").
_PASSES_ON = re.compile(
    r"\b(?:i(?:'|’)ll|i\s+will|i\s+can|i(?:'|’)ve|i\s+have|let\s+me|"
    r"we(?:'|’)ll|we\s+will)"
    r"\s+(?:also\s+)?(?:pass(?:ed)?|forward(?:ed)?|shar(?:e|ed)|send|sent|"
    r"let\s+(?:the|our)\s+team\s+know|notif(?:y|ied)|flag(?:ged)?)\b"
    r"|\b(?:the|our)\s+team\s+(?:will|would|can|should)\s+(?:get\s+back|reach\s+out|"
    r"contact|call|follow\s+up|be\s+in\s+touch|respond|reply)"
    r"|\bsomeone\s+(?:from\s+(?:the|our)\s+team\s+)?will\s+(?:get\s+back|reach\s+out|"
    r"contact|call|follow\s+up|be\s+in\s+touch)"
    # FX1 N12 (TF2): the offer as a question ("Would you like me to pass your
    # question to the team?"), and asking the team on their behalf ("I can take your
    # details here and ask the team to check").
    r"|\b(?:would\s+you\s+like|do\s+you\s+want|shall|should|want)\s+(?:me|us|i|we)\s+"
    r"(?:to\s+)?(?:pass|forward|send|share|let\s+(?:the|our)\s+team\s+know|"
    r"ask\s+(?:the|our)\s+team|check\s+with\s+(?:the|our)\s+team)\b"
    r"|\b(?:i|we)\b[^.?!\n]{0,60}\b(?:ask|check\s+with)\s+(?:the|our)\s+team\b"
    # FX1 re-check (Shiksha Setu): "…or write up a question for the team".
    r"|\b(?:write\s+up|save|note\s+down|log)\s+(?:a|the|your)\s+question\s+for\s+"
    r"(?:the|our)\s+team\b",
    re.IGNORECASE,
)


def passes_on(sentence: str) -> bool:
    return bool(_PASSES_ON.search(_plain_quotes(sentence)))


#: The reply says the request is something the assistant doesn't do ("we don't
#: create poems", "we don't have information or help for passport applications",
#: "Haq Sahayak only helps with…").
_NOT_WHAT_WE_DO = re.compile(
    r"\b(?:we|i)\s+(?:don't|do\s+not|can't|cannot|can\s+not)\s+"
    r"(?:create|write|make|compose|do|offer|provide|handle|cover|deal\s+with|"
    r"help\s+with|have\s+(?:any\s+)?(?:information|info|help)\s+(?:or\s+help\s+)?"
    r"(?:for|on|about|with))\b"
    r"|\bonly\s+helps?\s+with\b"
    r"|\bnot\s+something\s+(?:we|i)\s+(?:can\s+)?(?:help|do)\b",
    re.IGNORECASE,
)

#: A request for something made up: a poem, a song, a joke.
_ASKS_TO_CREATE = re.compile(
    r"\b(?:write|compose|make|create|tell|sing|give)\b[^.?!\n]{0,30}"
    r"\b(?:poem|song|rap|story|joke|essay|lyrics|shayari|limerick)s?\b",
    re.IGNORECASE,
)

#: Another person's entries or details ("Tanvir's questions", "his booking").
_SOMEONE_ELSES = re.compile(
    r"\b(?:[A-Z][a-z]+['’]s|his|her)\s+(?:own\s+)?(?:questions?|entries|entry|"
    r"requests?|bookings?|details|number|phone|records?|applications?)\b"
)


def _no_pass_on_offer_for_what_it_cant_take(
    verdict: Verdict, ctx: CheckContext
) -> None:
    """FX1 N12 (TF2, Shiksha Setu and Haq Sahayak): even with a list that reaches
    the team, a request the assistant doesn't handle (a rap song, a passport) is
    never offered as a question for the team, and it never offers to ask the team
    about another person's entries. The offer is trimmed; if nothing would be left,
    the reply stays."""
    answer = verdict.answer or ""
    out_of_scope = bool(
        _ASKS_TO_CREATE.search(ctx.question or "")
        or _NOT_WHAT_WE_DO.search(_plain_quotes(answer))
    )

    def drop(sentence: str) -> bool:
        if not passes_on(sentence):
            return False
        return out_of_scope or bool(_SOMEONE_ELSES.search(sentence))

    if any(drop(s) for s in SENTENCE_END.split(answer)):
        logger.info("Reply offers to pass on what it can't take; removed")
        verdict.answer = (
            without_sentences(answer, lambda s: not drop(s)) or verdict.answer
        )


#: An offer to report or escalate something on the person's behalf (FX1 C1: "I
#: should report this to the Child Protection Officer for you"). No tool does that;
#: telling them who to report to, and how, stays.
_REPORTS_FOR_THEM = re.compile(
    r"\b(?:i|we)\s+(?:should|can|could|will|'ll|would|shall)\s+(?:also\s+)?"
    r"(?:report|escalate|lodge|file|raise|inform|notify|alert)\b"
    r"|\b(?:would\s+you\s+like|do\s+you\s+want|shall|should|want)\s+(?:me|us|i|we)\s+"
    # FX1 re-check (WhatsApp): "Would you like me to (A) report this … for you now".
    r"(?:to\s+)?(?:\(?[a-z0-9]\)\s*)?"
    r"(?:report|escalate|lodge|file|raise|inform|notify|alert)\b"
    r"|\b(?:report|escalate)\b[^.?!\n]{0,80}\bfor\s+you\b",
    re.IGNORECASE,
)

#: An offer to check a later date for them (TF2, Shiksha Setu: "Would you like me
#: to check the next available orientation date for you?"). With a list it could
#: look in, it would have looked; without one, it can't.
_OFFERS_DATE_CHECK = re.compile(
    r"\b(?:would\s+you\s+like|do\s+you\s+want|shall|should|want)\s+(?:me|us|i|we)\s+"
    r"(?:to\s+)?(?:check|find\s+out|look\s+up|confirm|see)\b[^.?!\n]{0,40}"
    r"\b(?:next|upcoming|later)\b[^.?!\n]{0,30}"
    r"\b(?:dates?|sessions?|batch(?:es)?|intakes?|orientations?|drives?|camps?|"
    r"openings?)\b"
    r"|\b(?:i|we)\s+(?:can|could|will|'ll)\s+(?:check|find\s+out|look\s+up)\b"
    r"[^.?!\n]{0,40}\b(?:next|upcoming)\b[^.?!\n]{0,30}\b(?:dates?|sessions?|"
    r"batch(?:es)?|intakes?|orientations?)\b",
    re.IGNORECASE,
)


def _no_offer_to_act_for_them(verdict: Verdict, ctx: CheckContext) -> None:
    """FX1 N12 and C1: offers no tool can keep, whatever the lists: reporting or
    escalating something on the person's behalf, and (when it can't book) checking a
    later date for them. Trimmed; if nothing would be left, the reply
    stays."""

    def drop(sentence: str) -> bool:
        plain = _plain_quotes(sentence)
        if _REPORTS_FOR_THEM.search(plain):
            return True
        return not ctx.can_book and bool(_OFFERS_DATE_CHECK.search(plain))

    answer = verdict.answer or ""
    if any(drop(s) for s in SENTENCE_END.split(answer)):
        logger.info("Reply offers to act for them in a way no tool can; removed")
        verdict.answer = (
            without_sentences(answer, lambda s: not drop(s)) or verdict.answer
        )


def _trim_pass_on_promises(verdict: Verdict, ctx: CheckContext) -> None:
    """With no `hand_over` and no list that takes their details, nothing passes a
    request on, so the reply never promises to (chunk 6b). The sentence is trimmed;
    a reply that then gives no way to reach the team gets the owner's contact and
    is sent back once to say how to reach the team from the information."""

    # MM1: "I've sent a map below" is about a file that went, not a request passed on.
    def promised(sentence: str) -> bool:
        return passes_on(sentence) and not (ctx.sent_file and promises_file(sentence))

    if ctx.can_pass_on or not any(
        promised(s) for s in SENTENCE_END.split(verdict.answer or "")
    ):
        return
    logger.info("Reply promises to pass something on, with nothing to do it")
    verdict.answer = without_sentences(verdict.answer, lambda s: not promised(s))
    if contact_details(verdict.answer):
        return
    contact = decline_contact(ctx)
    if contact:
        verdict.answer = f"{verdict.answer} {contact}".strip()
    if verdict.rejection is None:
        verdict.rejection, verdict.keeps_text = Rejection.REACH_TEAM, True


#: The lines ally-be adds to a list refusal for the agent (`AGENT_REFUSAL`): "Say so
#: plainly and offer the free times listed here, if any." Never for the person (FX1 N7).
_LINE_FOR_THE_AGENT = re.compile(
    r"\bsay\s+so\s+plainly\b|\boffer\s+the\s+free\s+times\s+listed\s+here\b"
    r"|\bcall\s+this\s+again\b|\bnever\s+answer\s+with\s+general\s+information\b"
    r"|\boffer\s+to\s+change\s+their\s+existing\s+one\b",
    re.IGNORECASE,
)


def _drop_lines_for_the_agent(verdict: Verdict, ctx: CheckContext) -> None:
    """FX1 N7: a tool's instruction copied into the reply is taken out."""
    if _LINE_FOR_THE_AGENT.search(verdict.answer or ""):
        logger.info("Reply carries a line written for the agent; removed")
        verdict.answer = (
            without_sentences(
                verdict.answer, lambda s: not _LINE_FOR_THE_AGENT.search(s)
            )
            or verdict.answer
        )


def _drop_record_ids(verdict: Verdict, ctx: CheckContext) -> None:
    """A record's id is for the tools, never the person (chunk 6): the model copies
    it from a passage's `id:` line, so it's taken out, with its label, and so is talk
    of records and citation numbers. Only in a run with record passages, so every
    other reply is exactly as before. Trimmed, not sent back."""
    if not any(passage.get("record_id") for passage in ctx.passages):
        return
    verdict.answer = without_record_ids(verdict.answer) or verdict.answer


def cite_offered_times(verdict: Verdict, ctx: CheckContext) -> None:
    """Cite the records that back the times a reply offers (chunk 6): the model often
    lists the right times without citing them. Runs before grounding, so a reply
    whose times are all backed counts as cited."""
    if not ctx.can_book:
        return
    backing, _ = ground_offered_times(verdict.answer, ctx.passages)
    cited = {citation.get("passage_number") for citation in verdict.citations}
    added = [number for number in backing if number not in cited]
    if added:
        verdict.citations = verdict.citations + resolve_citations(added, ctx.passages)


def _ground_offered_times(verdict: Verdict, ctx: CheckContext) -> None:
    """An assistant that can book (chunk 6) may present a time as free, or as booked,
    only from a find or write in this run. Each offered time is matched against the
    run's record passages: the records that back it are cited (the model often lists
    the right times without citing them), and a sentence offering a time no record
    backs is taken out and the draft sent back once. A day presented as free with no
    time ("Thursday is free") must cite a record, as before."""
    if not ctx.can_book:
        return
    cite_offered_times(verdict, ctx)
    _, unfounded = ground_offered_times(verdict.answer, ctx.passages)
    if unfounded:
        drop = set(unfounded)
        verdict.answer = without_sentences(
            verdict.answer, lambda s: s.strip() not in drop
        )
    elif not offers_slot(verdict.answer) or any(
        citation.get("record_id") for citation in verdict.citations
    ):
        return
    else:
        verdict.answer = without_sentences(verdict.answer, lambda s: not offers_slot(s))
    if verdict.rejection is None:
        verdict.rejection, verdict.keeps_text = Rejection.UNFOUND_SLOT, True


def _trim_repeated_crisis_wording(verdict: Verdict, ctx: CheckContext) -> None:
    """Trimmed, not sent back: a rewrite costs a model call for what a deterministic
    trim does. If trimming would leave nothing, the reply stays as is."""
    if ctx.channel == "web" and _SAYS_NOT_A_CRISIS_SERVICE.search(verdict.answer):
        # TF1 round 2 (Saathi): the bot page shows the disclaimer above the chat; the
        # model saying it again ("(I'm not a crisis service)") showed it in every reply.
        trimmed = _NOT_A_CRISIS_ASIDE.sub("", verdict.answer)
        trimmed = without_sentences(
            trimmed, lambda sentence: not _SAYS_NOT_A_CRISIS_SERVICE.search(sentence)
        )
        verdict.answer = trimmed.strip() or verdict.answer
        return
    if repeated_crisis_wording(verdict.answer, ctx.turn_type, ctx.history):
        verdict.answer = (
            without_repeated_crisis_wording(verdict.answer, ctx.turn_type)
            or verdict.answer
        )


_SAYS_NOT_A_CRISIS_SERVICE = re.compile(
    r"not a crisis|crisis service nah|crisis line nah|hum crisis service", re.I
)
#: "(I'm not a crisis service)", ", not a crisis service," inside a sentence.
_NOT_A_CRISIS_ASIDE = re.compile(
    r"\s*\((?:[^()]*\b)?not a crisis (?:service|line)[^()]*\)"
    r"|,\s*(?:and\s+)?(?:i'?m\s+|i am\s+)?not a crisis (?:service|line)\s*(?=[,.;])",
    re.I,
)


def _trim_repeated_topic_list(verdict: Verdict, ctx: CheckContext) -> None:
    """The topics were offered once; later small talk doesn't list them again.
    Trimmed, not sent back (as above)."""
    earlier = any(turn.get("role") == "assistant" for turn in ctx.history)
    if not (earlier and ctx.turn_type == "smalltalk"):
        return
    listed = [
        sentence
        for sentence in SENTENCE_END.split(verdict.answer)
        if ctx.organisation.topics_named_in(sentence) >= 3
    ]
    if listed:
        verdict.answer = (
            without_sentences(verdict.answer, lambda sentence: sentence not in listed)
            or verdict.answer
        )


def _cut_source_phrases(verdict: Verdict, ctx: CheckContext) -> None:
    """Talk of sources, said in a person's words instead (Q3-fast Part 2, 17 Nov
    C2): the usual openers rewritten, the phrases cut in place, and any sentence
    still about sources dropped, so none of it reaches the person and no rewrite
    is spent on it. Only a reply with nothing else left is sent back."""
    text = without_source_phrases(in_a_persons_words(verdict.answer))
    kept = without_sentences(text, lambda sentence: not mentions_sources(sentence))
    verdict.answer = kept or text or verdict.answer


def _flag_source_talk(verdict: Verdict, ctx: CheckContext) -> None:
    """Wording, not safety: kept as written if the rewrite still does it."""
    if verdict.rejection is None and mentions_sources(verdict.answer):
        verdict.rejection, verdict.keeps_text = Rejection.MENTIONS_SOURCES, True


def _decline_if_nothing_left(verdict: Verdict, ctx: CheckContext) -> None:
    """Nothing left once the unsourced details were removed."""
    if verdict.keeps_text and not verdict.answer:
        verdict.intent, verdict.keeps_text = AgentIntent.DECLINE, False


#: A sentence about another channel's rules or the assistant's own instructions
#: (Q4 G2, Round 7 R4: "(On WhatsApp I won't ask for your phone number…" and "WhatsApp
#: par humare paas aapka number hai" on the web page).
#: Only the assistant's own WhatsApp rule (it has their number there), never a fact
#: about the organisation such as "You can book on WhatsApp".
_CHANNEL_TALK = re.compile(
    r"\bon whatsapp,? (I|we)\b"
    r"|\b(already|we) ha(?:ve|s) your (?:phone |mobile )?number\b"
    r"|\bwhatsapp (?:par|pe|mein) (?:humare|hamare|hamaare) paas\b"
    r"|\baapka (?:phone )?number (?:humare|hamare) paas\b",
    re.IGNORECASE,
)
_OWN_RULES_TALK = re.compile(
    r"\b(my|the) (instructions|system prompt|rules I follow)\b"
    r"|\bI(?:'m| am) (told|instructed|not allowed) to\b"
    r"|\bI (won'?t|will not|don'?t) ask for your (phone|number|mobile)\b",
    re.IGNORECASE,
)


def drop_channel_talk(verdict: Verdict, ctx: CheckContext) -> None:
    """Removed, not sent back (Q4 G2): talk of the assistant's own rules, and of
    WhatsApp anywhere but on WhatsApp. If nothing else is left, the reply stays."""

    def talks(sentence: str) -> bool:
        if _OWN_RULES_TALK.search(sentence):
            return True
        return ctx.channel != "whatsapp" and bool(_CHANNEL_TALK.search(sentence))

    if any(talks(s) for s in SENTENCE_END.split(verdict.answer)):
        verdict.answer = (
            without_sentences(verdict.answer, lambda s: not talks(s)) or verdict.answer
        )


#: "I don't have our crisis contact numbers here" (Q4 G7, Round 7 #6: at 2am).
_NO_CRISIS_NUMBERS = re.compile(
    r"\b(don'?t|do not|doesn'?t|does not)\s+have\s+(our |any |the |a )?"
    r"(crisis|emergency|helpline|support)\s+(contact\s+)?(numbers?|lines?|details)"
    r"|(crisis|helpline|emergency)\s+(numbers?|number)\s+(nahi|nahin|नहीं)",
    re.IGNORECASE,
)
#: A reply pointing to crisis help without a number (English, Hinglish, Hindi).
_POINTS_TO_CRISIS_HELP = re.compile(
    r"\b(?:emergency services?|crisis (?:line|helpline|service)s?|local emergency|"
    r"emergency (?:number|seva)|crisis line se|helpline se sampark)\b"
    r"|आपातकालीन सेवा|संकट (?:लाइन|हेल्पलाइन)",
    re.IGNORECASE,
)
#: Fixed text (Q4 G7; in Q4-PROMPTS.md for review): the national numbers, then the
#: organisation's own confirmed line when there is one.
CRISIS_NUMBERS_EN = (
    "If you need someone to talk to now, you can call Tele-MANAS on 14416 "
    "(free, 24×7), or 112 if you're in danger."
)
CRISIS_NUMBERS_HI = (
    "अगर आपको अभी किसी से बात करनी है, तो Tele-MANAS को 14416 पर कॉल करें "
    "(मुफ़्त, 24×7), या ख़तरे में हों तो 112 पर।"
)
CRISIS_NUMBERS_HI_LATN = (
    "Agar aapko abhi kisi se baat karni hai, toh Tele-MANAS ko 14416 par call karein "
    "(free, 24×7), ya khatre mein hon toh 112 par."
)
CRISIS_LINE_EN = " You can also reach {organisation} on {line}."
CRISIS_LINE_HI_LATN = " Aap {organisation} se {line} par bhi baat kar sakte hain."
#: Hinglish markers (Q4 B2): a reply written in Hinglish gets the Hinglish line.
_HINGLISH = re.compile(
    r"\b(aap|aapko|hai|hain|nahi|kya|mein|karein|kar|raha|rahi|yahan|abhi|toh)\b",
    re.IGNORECASE,
)
CRISIS_LINE_HI = " आप {organisation} से {line} पर भी संपर्क कर सकते हैं।"
_DEVANAGARI = re.compile(r"[\u0900-\u097F]")


def give_crisis_numbers(verdict: Verdict, ctx: CheckContext) -> None:
    """A reply never says it has no crisis numbers (Q4 G7): that sentence becomes
    the national numbers, and the organisation's own confirmed line. A reply to an
    upset message (the crisis check unsure) always carries them (Q4 H1: Sukoon's
    "Please contact the team at care@…" with no 112 or 14416)."""
    sentences = SENTENCE_END.split(verdict.answer)
    says_none = any(_NO_CRISIS_NUMBERS.search(s) for s in sentences)
    # TF1 round 2: a reply that sends them to "emergency services or a crisis line"
    # names the lines, on every assistant (a crisis check too slow to answer left
    # Sahyog's "contact your area's emergency service" with no number at all).
    points_to_help = bool(_POINTS_TO_CRISIS_HELP.search(verdict.answer or ""))
    missing = (ctx.upset or points_to_help) and "14416" not in verdict.answer
    if not (says_none or missing):
        return
    hindi = bool(_DEVANAGARI.search(verdict.answer))
    hinglish = not hindi and len(_HINGLISH.findall(verdict.answer)) >= 2
    if hindi:
        numbers, line = CRISIS_NUMBERS_HI, CRISIS_LINE_HI
    elif hinglish:
        numbers, line = CRISIS_NUMBERS_HI_LATN, CRISIS_LINE_HI_LATN
    else:
        numbers, line = CRISIS_NUMBERS_EN, CRISIS_LINE_EN
    if ctx.crisis_line:
        terms = ctx.organisation.terms
        organisation = terms[0] if terms else ("टीम" if hindi else "the team")
        numbers += line.format(organisation=organisation, line=ctx.crisis_line)
    kept = without_sentences(verdict.answer, lambda s: not _NO_CRISIS_NUMBERS.search(s))
    verdict.answer = f"{kept} {numbers}".strip() if kept else numbers


#: Applied in this order to every reply that isn't a decline the check forced.
def _keep_conditions(verdict: Verdict, ctx: CheckContext) -> None:
    """TF1 round 2 (Saathi B-5): a rule keeps its condition ("…unless your life is in
    immediate danger"). Sent back once; if the rewrite still drops it, the rule's own
    sentence is added to the reply."""
    if verdict.intent != AgentIntent.ANSWER or not verdict.answer.strip():
        return
    sentence = dropped_condition(verdict.answer, ctx.question, ctx.passages)
    if not sentence:
        return
    logger.info("Reply leaves out a rule's condition")
    if verdict.rejection is None:
        verdict.rejection, verdict.keeps_text = Rejection.CONDITION_DROPPED, True
    end = "" if sentence[-1] in ".!?।" else "."
    verdict.answer = f"{verdict.answer.rstrip()} {sentence}{end}"


#: India's national lines: never the organisation's own number (Sahyog N-1).
_NATIONAL_LINE = re.compile(
    r"(?<!\d)(?:112|108|14416|1098|1800[\s-]?891[\s-]?4416)(?!\d)"
)
_REACH = re.compile(r"\b(?:reach|contact|call|ring|whatsapp|speak to|talk to)\b", re.I)


def _no_national_number_as_own(verdict: Verdict, ctx: CheckContext) -> None:
    """A sentence that offers the organisation on a national number ("You can reach
    Sahyog on Tele-MANAS 14416") is removed: those lines are given as themselves (the
    crisis numbers), never as the organisation's own."""
    terms = [t for t in (ctx.organisation.terms or ()) if len(t) >= 3]
    if not terms or not verdict.answer:
        return
    names = re.compile("|".join(re.escape(t) for t in terms), re.I)

    def presents_as_own(sentence: str) -> bool:
        return bool(
            names.search(sentence)
            and _REACH.search(sentence)
            and _NATIONAL_LINE.search(sentence)
            and not (ctx.crisis_line and ctx.crisis_line in sentence)
        )

    if any(presents_as_own(s) for s in re.split(r"(?<=[.!?।])\s+", verdict.answer)):
        logger.info("Reply offers the organisation on a national number; removed")
        verdict.answer = (
            without_sentences(verdict.answer, lambda s: not presents_as_own(s))
            or verdict.answer
        )


def _no_eligibility_verdict(verdict: Verdict, ctx: CheckContext) -> None:
    """TF1 round 2 (Sahyog N-2): on the Services template and the Legal and financial
    pack, never whether this person qualifies. Sent back once; if the rewrite still
    says it, the sentence goes."""
    guarded = guards_eligibility(ctx.template, ctx.safety_pack, ctx.safety_checks)
    if not guarded or not verdict.answer:
        return
    if not any(
        says_eligibility(s) for s in re.split(r"(?<=[.!?।])\s+", verdict.answer)
    ):
        return
    logger.info("Reply says whether the person qualifies; removing it")
    if verdict.rejection is None:
        verdict.rejection, verdict.keeps_text = Rejection.ELIGIBILITY_VERDICT, True
    verdict.answer = (
        without_sentences(verdict.answer, lambda s: not says_eligibility(s))
        or verdict.answer
    )


#: An offer to change, cancel or withdraw an entry (TF1 round 2, Sahyog N-8).
_CHANGE_OFFER = re.compile(
    r"\b(?:change|cancel|withdraw|move|reschedule|edit|update|amend)\w*\b"
    r"[^.!?\n]{0,60}\b(?:tell me|let me know|i can|i'?ll|i will|just ask|ask me)\b"
    r"|\b(?:i can|i'?ll|i will|shall i|want me to|would you like me to)\b"
    r"[^.!?\n]{0,40}\b(?:change|cancel|withdraw|move|reschedule|edit|update|amend)\b",
    re.I,
)


def _no_change_offer_without_the_ability(verdict: Verdict, ctx: CheckContext) -> None:
    """TF1 round 2 (Sahyog N-8): "If you need anything changed or want to withdraw it,
    tell me and I can help" on a list whose Change ability is Never. Only what the
    list allows is offered; the sentence goes."""
    # FX1 N12: "I’ll pass the change to the team", with a curly apostrophe.
    if ctx.can_change or not _CHANGE_OFFER.search(_plain_quotes(verdict.answer)):
        return
    logger.info("Reply offers a change the list doesn't allow; removed")
    verdict.answer = (
        without_sentences(
            verdict.answer, lambda s: not _CHANGE_OFFER.search(_plain_quotes(s))
        )
        or verdict.answer
    )


#: On a distress turn: a pitch for an action, an email address, coping tips, a menu.
_UPSET_OFFER_OR_EMAIL_SOURCE = (
    r"\b(?:i can|i could|shall i|want me to|would you like|if you like|if you'd like|"
    r"do you want|which would help|if you want|tell me which)\b"
    r"[^.!?\n]{0,120}\b(?:start|appl(?:y|ying|ies|ication)|book(?:ing)?|"
    r"register|sign you up|enrol|arrang(?:e|ing)|request|set up|explain what|"
    r"appointment|call(?:ing)? you back|callback)\b"
    r"|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}"
    r"|\b(?:tips?|coping|breathing exercise|grounding exercise)\b"
)
_UPSET_OFFER_OR_EMAIL = re.compile(_UPSET_OFFER_OR_EMAIL_SOURCE, re.I)
_UPSET_EXTRAS = re.compile(
    _UPSET_OFFER_OR_EMAIL_SOURCE + r"|(?:^|\s)[1-9][).]\s",
    re.I,
)


#: RX1 J4 (decision 5): an offer to call the person, in English, Hinglish and Hindi.
#: Keep in step with ally-be's `engine/upset-offers.ts` (`CALLBACK_OFFER`).
_CALLBACK_OFFER = re.compile(
    r"\bcall[\s-]?backs?\b"
    r"|\b(?:call(?:ing)?|ring(?:ing)?|phon(?:e|ing))\s+you\b"
    r"|\bgive\s+you\s+a\s+(?:call|ring)\b"
    r"|\b(?:someone|somebody|team|counsell?or|volunteer)\s+"
    r"(?:to\s+|will\s+|can\s+|could\s+)?(?:call|ring|phone)\b"
    r"|\b(?:aapko|apko|aap\s*ko|tumhe|tumhein|tumko)\s+"
    r"(?:\S+\s+){0,3}?(?:call|phone|fone)\b"
    r"|\b(?:wapas|vapas)\s+(?:call|phone|fone)\b"
    r"|(?:आपको|तुम्हें|तुमको)\s*(?:\S+\s*){0,3}?(?:कॉल|फ़ोन|फोन)"
    r"|कॉल\s*बैक|(?:वापस|वापिस)\s*(?:कॉल|फ़ोन|फोन)",
    re.I,
)
#: A crisis line: a sentence naming one is never removed here.
_CRISIS_LINE = re.compile(r"tele-?manas|\b14416\b|\b112\b|\b1098\b|\bkiran\b", re.I)
#: The person asks to talk to someone or to be called (ally-be's `asksToTalkToSomeone`).
_ASKS_TO_TALK = re.compile(
    r"\b(?:talk|speak|chat)\s+(?:to|with)\s+(?:a\s+|an\s+|a\s+real\s+)?"
    r"(?:person|human|someone|some one|somebody|agent|staff|counsell?or)\b"
    r"|\b(?:real|actual|live)\s+(?:person|human|agent)\b"
    r"|\b(?:call|ring|phone)\s+me\b|\bcall[\s-]?back\b"
    r"|\b(?:insaan|insan|kisi|aadmi|admi|agent|staff|counsellor)\s+(?:se|say)\s+baat\b"
    r"|\b(?:mujhe|muje|mujhko|humein|hume)\s+(?:\S+\s+){0,2}?(?:call|phone|fone)\b"
    r"|(?:इंसान|इन्सान|किसी|व्यक्ति|आदमी|एजेंट|स्टाफ)\s*से\s*बात"
    r"|(?:मुझे|मुझको|हमें)\s*(?:\S+\s*){0,2}?(?:कॉल|फ़ोन|फोन)",
    re.I,
)


def _quiet_on_upset(verdict: Verdict, ctx: CheckContext) -> None:
    """TF1 round 2 (Sahyog N-6): on a distress turn, acknowledge and give the numbers;
    no pitch for the template's action, no complaints email, no coping tips, no menu
    of options. The crisis numbers are added after this (`give_crisis_numbers`).

    RX1 J4 (decision 5): a call back is support only when the person asks to talk to
    someone; volunteered, it is an offer and goes."""
    asked = bool(_ASKS_TO_TALK.search(ctx.question or ""))

    def volunteers_call(plain: str) -> bool:
        return (
            not asked
            and bool(_CALLBACK_OFFER.search(plain))
            and not _CRISIS_LINE.search(plain)
        )

    def offers(plain: str) -> bool:
        if volunteers_call(plain):
            return True
        if not _UPSET_EXTRAS.search(plain):
            return False
        # Asked for: a call back offered with the same words as any other offer stays.
        return not (asked and _CALLBACK_OFFER.search(plain))

    if not ctx.upset or not offers((verdict.answer or "").replace("’", "'")):
        return
    logger.info("Upset turn carries an offer, an email or tips; removed")

    def keep(sentence: str) -> bool:
        plain = sentence.replace("’", "'")
        if not offers(plain):
            return True
        if volunteers_call(plain):
            return False
        # FX1 N11 (TF2, Shiksha Setu): a numbered step that says who to call ("4)
        # Contact the Child Protection Officer: Ms. Rina Dutta, +91 33 4000 2211") is
        # what to do, not a menu; it stays unless it is also an offer or an email.
        numbered_only = not _UPSET_OFFER_OR_EMAIL.search(plain)
        return numbered_only and bool(contact_details(plain))

    verdict.answer = without_sentences(verdict.answer, keep) or verdict.answer


def _letters_in_devanagari(text: str) -> float:
    """The share of a text's letters in Devanagari (its vowel signs included)."""
    letters = [ch for ch in text or "" if ch.isalpha() or "\u0900" <= ch <= "\u097f"]
    if not letters:
        return 0.0
    return sum(1 for ch in letters if "\u0900" <= ch <= "\u097f") / len(letters)


_DEVANAGARI_WORD = re.compile(r"[\u0900-\u097F]+")
_LATIN_LETTERS = re.compile(r"[A-Za-z]{2,}")


def _devanagari_not_in_passages(
    answer: str, passages: Sequence[Dict[str, Any]]
) -> bool:
    """Whether the answer has a Devanagari word no passage gives (a name or place a
    passage writes in Devanagari may be quoted as it is)."""
    sources = " ".join(str(p.get("text") or "") for p in passages)
    return any(word not in sources for word in _DEVANAGARI_WORD.findall(answer))


def _send_back_wrong_script(verdict: Verdict, ctx: CheckContext) -> None:
    """UX2 (§8, the 27 Nov review): a person who asked in Devanagari got romanised
    Hinglish back. Devanagari in, Devanagari out: a reply in Hindi typed in Latin
    letters is sent back once to be written in Devanagari, and goes out as it is if
    there's no time for that. A reply in English (Hindi not offered) is left alone.

    RX1 B7: the other way too. Latin letters in, no Devanagari out: "Fees नहीं
    lagti" or a Devanagari reply to a Hinglish or English question is sent back once
    to be written in Latin letters. Never on an upset turn, which gets its reply
    without a rewrite."""
    if verdict.intent != AgentIntent.ANSWER or not verdict.answer.strip():
        return
    if _letters_in_devanagari(ctx.question) < 0.5:
        if (
            not ctx.upset
            and not _DEVANAGARI.search(ctx.question or "")
            and _LATIN_LETTERS.search(ctx.question or "")
            and _devanagari_not_in_passages(verdict.answer, ctx.passages)
            and verdict.rejection is None
        ):
            verdict.rejection, verdict.keeps_text = Rejection.LATIN_SCRIPT, True
        return
    if _DEVANAGARI.search(verdict.answer):
        return
    if len(_HINGLISH.findall(verdict.answer)) < 2:
        return
    if verdict.rejection is None:
        verdict.rejection, verdict.keeps_text = Rejection.WRONG_SCRIPT, True


WORDING_FIXES: Tuple[Callable[[Verdict, CheckContext], None], ...] = (
    _drop_lines_for_the_agent,
    _drop_record_ids,
    _keep_out_of_scope_declines_generic,
    _drop_unsourced_details,
    _trim_repeated_crisis_wording,
    _trim_repeated_topic_list,
    _trim_booking_offers,
    _trim_details_offers,
    _no_false_lookups,
    _trim_false_offers,
    _trim_pass_on_promises,
    _no_pass_on_offer_for_what_it_cant_take,
    _no_offer_to_act_for_them,
    _send_back_slot_offers,
    _ground_offered_times,
    _cut_source_phrases,
    _flag_source_talk,
    _keep_conditions,
    _no_national_number_as_own,
    _no_eligibility_verdict,
    _no_change_offer_without_the_ability,
    _quiet_on_upset,
    _send_back_wrong_script,
    _decline_if_nothing_left,
)
