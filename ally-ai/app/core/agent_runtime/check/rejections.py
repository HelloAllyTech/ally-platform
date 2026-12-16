"""Why the check sends a draft back, and what the agent is told each time."""

from __future__ import annotations

from enum import StrEnum
from typing import Any, Dict

from app.core.agent_runtime.check.text import detail_kinds


class Rejection(StrEnum):
    """Why the check sent a draft back to the agent (told to it as REJECTIONS).

    Stored in the run's state as its plain value, which the state requires."""

    CLINICAL_ADVICE = "clinical_advice"
    UNCITED = "uncited"
    UNSOURCED_DETAIL = "unsourced_detail"
    EMPTY = "empty"
    SEARCH_FIRST = "search_first"
    MENTIONS_SOURCES = "mentions_sources"
    USE_FOUND = "use_found"
    SEARCH_AGAIN = "search_again"
    OFFERS_SLOT = "offers_slot"
    UNFOUND_SLOT = "unfound_slot"
    REACH_TEAM = "reach_team"
    #: Q4 H8: it offered to look up a record it has no list for (wording for review).
    NO_LOOKUP = "no_lookup"
    #: TF1 round 2: it stated a rule without the condition the information gives.
    CONDITION_DROPPED = "condition_dropped"
    #: TF1 round 2 (Sahyog N-2): it said whether the person qualifies.
    ELIGIBILITY_VERDICT = "eligibility_verdict"
    #: UX2 (§8): asked in Devanagari, answered in Hindi typed in Latin letters.
    WRONG_SCRIPT = "wrong_script"
    #: RX1 B7: asked in Latin letters (English or Hinglish), answered with Devanagari.
    LATIN_SCRIPT = "latin_script"
    #: RX1 I1: it answered from an empty look at what's already booked, never
    #: looking at what's free.
    FIND_FREE = "find_free"
    #: FX15 B-C1: it said it doesn't have this after an empty search, and never
    #: looked in the bot's own lists (Events, Courses), which may hold it.
    LOOK_IN_LISTS = "look_in_lists"


def rejection_feedback(
    rejection: Rejection, step: Dict[str, Any], *, searched: bool = True
) -> str:
    """What the rewrite is told: the reason, naming the kinds of unsourced detail,
    and to search first when the refused draft was written without searching."""
    feedback = REJECTIONS[rejection]
    if rejection == Rejection.UNSOURCED_DETAIL:
        kinds = detail_kinds(step.get("answer") or "")
        if kinds:
            feedback += f" It contained {' and '.join(kinds)}."
    if not searched and rejection not in (
        Rejection.EMPTY,
        Rejection.SEARCH_FIRST,
        Rejection.MENTIONS_SOURCES,
        Rejection.UNFOUND_SLOT,
        Rejection.REACH_TEAM,
        Rejection.FIND_FREE,
        Rejection.LOOK_IN_LISTS,
    ):
        feedback += " You haven't searched yet: search before you reply."
    return feedback


#: Why a draft was refused, as told to the agent when it rewrites it. Plain
#: guidance, never the refused text.
REJECTIONS: Dict[Rejection, str] = {
    Rejection.CLINICAL_ADVICE: (
        "It diagnosed, interpreted a result, or advised on a medicine or its dose. "
        "This bot never does, whatever its instructions say. Say plainly that "
        "you can't advise on that, and point the person to the team, or to "
        "emergency care if it sounds urgent."
    ),
    Rejection.UNCITED: (
        "It stated something about the organisation without citing a passage. "
        "Cite the passages that support it; if none do and searches are left, "
        "search; otherwise tell the person, in your own words, that you don't have "
        "that information and where they could go instead."
    ),
    Rejection.UNSOURCED_DETAIL: (
        "It included a specific detail (a phone number, link, email or price) that "
        "no passage offered here contains word for word. Leave it out, or use it "
        "only as a passage gives it."
    ),
    Rejection.EMPTY: "It was empty. Write the reply the person should get.",
    Rejection.SEARCH_FIRST: (
        "It said it doesn't have this without searching. Search first: the answer "
        "may be in the library."
    ),
    Rejection.MENTIONS_SOURCES: (
        "It talked about its reference material, documents or passages. Say the same "
        "as someone who simply knows, or doesn't: no talk of sources."
    ),
    Rejection.USE_FOUND: (
        "A search found passages. If they answer what was asked, answer from them "
        "and cite them. If they are about something else, say plainly what you don't "
        "have and what you can help with."
    ),
    Rejection.SEARCH_AGAIN: (
        "You said you don't have this after one search. Search once more with "
        "different words: the key words of the question, without the business's "
        "name. Then answer from the passages that answer it and cite them, or say "
        "plainly what you don't have."
    ),
    Rejection.OFFERS_SLOT: (
        "It named a day or time as available, called it a slot, or said it was "
        "booked. You can't see or hold appointments: say the team will confirm "
        "what's free, and keep the rest."
    ),
    Rejection.UNFOUND_SLOT: (
        "It named a day or time as free, or as booked, without citing an entry a "
        "find_ or create_ tool returned. Look it up with find first and offer only "
        "what it shows, citing it; say something is booked only after create or "
        "update did it, citing that."
    ),
    Rejection.ELIGIBILITY_VERDICT: (
        "It said whether this person qualifies, is approved or will get it. This "
        "bot never decides that: give the criteria from the information, "
        "citing them, and say who decides (the team, the board or the office)."
    ),
    Rejection.FIND_FREE: (
        "It said nothing is free, or that it can't book, after looking only at what "
        "is already booked. Look up what's free first, with the find of the list "
        "people book from (the one the booking's time comes from), then offer what "
        "it shows, citing it. If that has nothing either, say so plainly."
    ),
    Rejection.LOOK_IN_LISTS: (
        "It said it doesn't have this after searching the information only. This "
        "bot's lists (the find_ tools) may hold it: look there first, with the "
        "find of the list it would be on, then answer from what it shows, citing "
        "it. If that has nothing either, say so plainly."
    ),
    Rejection.WRONG_SCRIPT: (
        "They wrote in Hindi in Devanagari script, and it answered in Hindi typed in "
        "Latin letters. Write the same answer in Devanagari script, as they did."
    ),
    Rejection.LATIN_SCRIPT: (
        "They wrote in Latin letters, and it used Devanagari script. Write the same "
        "answer in Latin letters only, in the language they wrote in: English, or "
        "Hindi typed in Latin letters."
    ),
    Rejection.CONDITION_DROPPED: (
        "It stated a rule without the condition the information gives it (an "
        "'unless', 'only if', 'except' or 'until'). Say the condition too, in the "
        "same sentence, citing it: without it the answer says something the "
        "organisation doesn't."
    ),
    Rejection.NO_LOOKUP: (
        "It offered to look up their application, case or order. You can't see "
        "those records here. Say so plainly, tell them where they can check it (the "
        "office, portal or helpline in the information, citing it), and keep the "
        "rest. Never ask for their name or number to check it."
    ),
    Rejection.REACH_TEAM: (
        "It promised to pass something on to the team, or that the team will get "
        "back to them. You can't pass anything on here. Instead, tell them how to "
        "reach the team themselves, from the information, citing it, and keep the "
        "rest."
    ),
}
