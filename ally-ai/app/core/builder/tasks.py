"""The builder's sub-tasks: one structured model call each, then the checks that make
what comes back safe to propose.

What the model may decide is kept small on purpose. It never picks the safety pack
(ally-be maps the industry), never names a draft path (code builds the patches), and
never says what a purpose will do (that is fixed in the catalogue).
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional, Sequence, Tuple, Type, TypeVar, Union

from pydantic import BaseModel

from app.core.agent_runtime.check.safety import clinical_advice
from app.core.builder import catalogue, purposes
from app.core.builder.flow import proposed
from app.core.builder.grounding import sample_grounded, split_turn, ungrounded
from app.core.builder.prompt import (
    format_answers,
    format_draft,
    format_history,
    format_learned,
    format_list,
    format_pack,
    format_page_texts,
    format_pages,
)
from app.core.builder.schemas import (
    ClassifyOut,
    ConverseOut,
    DraftOut,
    ExtractOut,
    GapsOut,
    PurposesOut,
)
from app.core.config import settings
from app.core.llm.dispatch import generate_structured
from app.core.llm_usage.tasks import LLMTask
from app.exceptions.custom_exceptions import LLMInvocationFailedException
from app.prompts.resolver import get_backend_llm_overrides, load_and_format
from app.schemas.builder import (
    BuilderStepRequest,
    CareTopic,
    DesignCard,
    ExtractedFact,
    ExtractRequest,
    ExtractResponse,
    Gap,
    Industry,
    LearnedSection,
    PurposeId,
    RowItem,
    RowsOut,
    RowsRequest,
    RowsResponse,
    SetupAnswer,
    SetupAnswersOut,
    SetupAnswersRequest,
    SetupAnswersResponse,
    SetupQuestionIn,
)
from app.utils.logger import get_logger

logger = get_logger(__name__)

T = TypeVar("T", bound=BaseModel)

#: Labels for the owner's answers, as the prompts show them.
FIXED_LABELS = {
    "audience": "Who will mostly talk to the good bot",
    "languages": "Languages",
    "decline": "Where to point people when it doesn't know",
}


#: Output cap for a sub-task. A reasoning model's hidden reasoning counts against it,
#: so 2,048 (the dispatcher's default) cut the draft and the conversation step short.
STEP_MAX_TOKENS = 6000


async def call(
    path: str,
    schema: Type[T],
    task: LLMTask,
    *,
    prompts: Optional[Dict[str, Any]],
    timeout: Optional[float],
    reasoning: bool = False,
    max_tokens: Optional[int] = STEP_MAX_TOKENS,
    **variables: Any,
) -> T:
    """Render `builder/<path>` and run it. A missing template is an error, never an
    unguided call."""
    prompt_path = f"builder/{path}"
    prompt = load_and_format(prompt_path, prompts=prompts, **variables)
    if not prompt:
        logger.error("Builder prompt %s resolved empty", prompt_path)
        raise LLMInvocationFailedException(
            f"The builder prompt {prompt_path} is missing or empty."
        )
    provider, model, temperature = get_backend_llm_overrides(prompt_path, prompts)
    parsed, _meta = await generate_structured(
        schema=schema,
        prompt=prompt,
        task=task.value,
        provider=provider,
        model=model,
        temperature=temperature if temperature is not None else 0.0,
        reasoning_effort=settings.BUILDER.REASONING_EFFORT if reasoning else None,
        timeout=timeout,
        max_tokens=max_tokens,
    )
    return parsed


def answer_labels(gaps: Optional[Sequence[Gap]]) -> Dict[str, str]:
    return {**FIXED_LABELS, **{gap.key: gap.item for gap in gaps or []}}


# --- extract -----------------------------------------------------------------

_FACT_MAX_CHARS = 500
# A "fact" about the website failing ("Website returned '403 Forbidden'", B16) is
# never about the business: dropped and counted, whatever page it cites (Q3-fast 3).
_ERROR_FACT = re.compile(
    r"\b(?:40[13]|404|50[0234])\b.{0,40}\b(?:forbidden|unauthori[sz]ed|not found|"
    r"server error|bad gateway|unavailable)\b|\baccess (?:is |was )?denied\b|"
    r"\b(?:captcha|security check)\b|"
    r"\b(?:website|site|page|server) (?:returned|responded with|showed) "
    r"(?:an? )?(?:error|'?\d{3})|\benable (?:javascript and )?cookies\b|"
    # Cloudflare's hidden address (gaps item 6): the placeholder, never the email.
    r"\[email(?:\s|&#160;|&nbsp;)*protected\]",
    re.IGNORECASE,
)
SECTIONS = {section.value for section in LearnedSection}


async def extract(request: ExtractRequest) -> ExtractResponse:
    """Facts from a batch of pages. A fact must cite a page in this batch: one that
    doesn't is dropped and counted, never stored."""
    out = await call(
        "extract",
        ExtractOut,
        LLMTask.ONBOARDING_EXTRACT_FACTS,
        prompts=request.prompts,
        timeout=settings.BUILDER.EXTRACT_TIMEOUT_SECONDS,
        reasoning=True,
        # Uncapped: the facts grow with the pages read, and a cap that cuts them off
        # fails the whole batch (finish_reason=length) rather than shortening it.
        max_tokens=None,
        known=format_list(request.known, "(nothing yet)"),
        pages=format_page_texts(request.pages),
    )
    known = {_key(text) for text in request.known}
    facts: List[ExtractedFact] = []
    dropped = 0
    for fact in out.facts:
        text = " ".join(fact.text.split())
        if not text:
            continue
        out_of_batch = not 1 <= fact.page <= len(request.pages)
        if out_of_batch or _ERROR_FACT.search(text):
            dropped += 1
            continue
        if fact.section not in SECTIONS:
            # Filed under a section we don't show ("press"): left out, not failed.
            continue
        key = _key(text)
        if key in known:
            continue
        known.add(key)
        page = request.pages[fact.page - 1]
        facts.append(
            ExtractedFact(
                section=LearnedSection(fact.section),
                text=text[:_FACT_MAX_CHARS],
                source_url=page.url,
                source_title=page.title,
            )
        )
    return ExtractResponse(
        facts=facts,
        dropped=dropped,
        findings=findings(facts),
        business_name=proposed(" ".join(out.business_name.split()))[:120],
    )


def _key(text: str) -> str:
    return re.sub(r"\W+", " ", text.lower()).strip()


def findings(facts: Sequence[ExtractedFact]) -> List[str]:
    """Copy §3's live lines for what this batch found."""
    counts: Dict[LearnedSection, int] = {}
    for fact in facts:
        counts[fact.section] = counts.get(fact.section, 0) + 1
    return [
        line.format(n=counts[section])
        for section, line in catalogue.FINDINGS.items()
        if counts.get(section)
    ]


# --- classify ----------------------------------------------------------------


async def classify(
    request: BuilderStepRequest, timeout: float
) -> Tuple[Industry, List[CareTopic]]:
    """The kind of business, and the topics it deals with that call for care. Neither
    is the pack: ally-be picks that from both, in code."""
    out = await call(
        "classify",
        ClassifyOut,
        LLMTask.ONBOARDING_CLASSIFY,
        prompts=request.prompts,
        timeout=timeout,
        learned=format_learned(request.learned),
        description=request.description or "(none)",
        pages=format_pages(request.pages, snippets=False),
    )
    known = {topic.value for topic in CareTopic}
    topics = [CareTopic(t) for t in dict.fromkeys(out.care_topics) if t in known]
    return out.industry, topics


# --- gaps --------------------------------------------------------------------


async def find_gaps(
    request: BuilderStepRequest, industry: Industry, timeout: float
) -> List[Gap]:
    """The industry's checklist items the business hasn't answered, in checklist
    order, then the site's own; at most MAX_GAPS."""
    checklist = catalogue.GAP_CHECKLISTS.get(
        industry, catalogue.GAP_CHECKLISTS[Industry.OTHER]
    )
    out = await call(
        "gaps",
        GapsOut,
        LLMTask.ONBOARDING_GAPS,
        prompts=request.prompts,
        timeout=timeout,
        checklist="\n".join(f"{check.key}: {check.item}" for check in checklist),
        learned=format_learned(request.learned),
        answers=format_answers(request.answers, FIXED_LABELS),
        pages=format_pages(request.pages, snippets=False),
    )
    missing = set(out.missing)
    gaps = [
        Gap(key=check.key, item=check.item, why=check.why)
        for check in checklist
        if check.key in missing
    ]
    for n, extra in enumerate(out.extra[:2], 1):
        item = " ".join(extra.item.split()).rstrip(".")
        why = " ".join(extra.why.split())
        if not item or catalogue.overpromises(item):
            continue
        # "your fees for sessions" after "your fees" is the same question twice.
        if any(_words(item) & _words(gap.item) for gap in gaps):
            continue
        if why and not why.endswith("."):
            why += "."
        gaps.append(Gap(key=f"site_{n}", item=item[:200], why=why[:200]))
    return gaps[: catalogue.MAX_GAPS]


_FILLER = {
    "your",
    "the",
    "a",
    "an",
    "for",
    "and",
    "or",
    "of",
    "to",
    "how",
    "what",
    "whether",
    "which",
    "when",
    "people",
    "can",
    "you",
    "are",
    "is",
    "it",
    "they",
    "in",
    "on",
    "with",
    "do",
    "does",
}


def _words(text: str) -> set:
    """The words that say what a gap is about ("fees", "cancellation")."""
    return {w.rstrip("s") for w in re.findall(r"[a-z]+", text.lower())} - _FILLER


# --- purposes (chunk 20a-2) ---------------------------------------------------


async def propose_purposes(
    request: BuilderStepRequest, timeout: float
) -> List[DesignCard]:
    """The five purpose cards, the recommended one first and badged, Something else
    last. What each will and won't do comes from the catalogue; the model picks the
    recommended one (from the first two for this business) and tailors "Best for" and
    the sample. A sample that isn't grounded falls back to the catalogue's."""
    for_team = (request.answers.get("audience") or "") == "My team"
    order = purposes.purpose_order(request.industry, for_team)
    suggested = order[:2]
    out = await call(
        "purposes",
        PurposesOut,
        LLMTask.ONBOARDING_PURPOSES,
        prompts=request.prompts,
        timeout=timeout,
        suggested=", ".join(p.value for p in suggested),
        learned=format_learned(request.learned),
        audience=request.answers.get("audience") or "(not said)",
    )
    recommended = PurposeId(out.recommended.value)
    if recommended not in suggested:
        recommended = suggested[0]
    tailored = {PurposeId(card.id.value): card for card in out.cards}
    source = corpus(request)
    ranked = [recommended] + [p for p in order if p != recommended]
    cards = [
        _purpose_card(purpose, tailored.get(purpose), source, purpose == recommended)
        for purpose in ranked
    ]
    custom = purposes.PURPOSES[PurposeId.CUSTOM]
    cards.append(
        DesignCard(
            id=PurposeId.CUSTOM.value,
            title=custom.name,
            best_for=custom.one_liner,
            will=[],
            wont=[],
            sample=[],
        )
    )
    if request.industry in PEOPLE_INDUSTRIES:
        cards = [_for_people(card) for card in cards]
    return cards


#: Health and non-profit organisations serve people, not customers (Q4 B10).
PEOPLE_INDUSTRIES = {
    "mental_health",
    "gp_clinic",
    "diagnostic_lab",
    "pharmacy",
    "non_profit",
}
_CUSTOMERS = re.compile(r"\b([Cc])ustomer(s?)\b")


def _people(text: str) -> str:
    return _CUSTOMERS.sub(
        lambda m: ("P" if m.group(1) == "C" else "p")
        + ("eople" if m.group(2) else "erson"),
        text,
    )


def _for_people(card: DesignCard) -> DesignCard:
    """The card with "people" for "customers" (Q4 B10: "Bring in people")."""
    return card.model_copy(
        update={
            "title": _people(card.title),
            "best_for": _people(card.best_for),
            "will": [_people(line) for line in card.will],
            "wont": [_people(line) for line in card.wont],
        }
    )


#: A visitor line about risk or an emergency (Q4 3c), in English, Hindi and Hinglish.
_RISKY = re.compile(
    r"suicid|kill (?:my|him|her)self|end (?:it all|my life)|self[- ]harm|hurt(?:ing)? "
    r"myself|cut(?:ting)? myself|don'?t want to (?:live|be alive)|want to die|"
    r"no reason to live|overdose|can'?t breathe|chest pain|unconscious|bleeding "
    r"heavily|jeene ka mann nahi|marna chahta|marna chahti|khud ko (?:nuksan|"
    r"khatam)|जीने का मन नहीं|मरना चाहता|मरना चाहती|आत्महत्या|खुद को (?:नुकसान|खत्म)",
    re.IGNORECASE,
)


def risky_sample(text: str) -> bool:
    """Whether a sample's visitor line is about risk or an emergency (Q4 3c)."""
    return bool(_RISKY.search(text or ""))


def _purpose_card(
    purpose_id: PurposeId, proposal: Any, source: str, recommended: bool
) -> DesignCard:
    purpose = purposes.PURPOSES[purpose_id]
    best_for = _clean(getattr(proposal, "best_for", ""), 100)
    if not best_for or ungrounded(best_for, source):
        best_for = purpose.one_liner
    visitor, assistant = split_turn(
        _clean(getattr(proposal, "visitor_line", ""), 160),
        _clean(getattr(proposal, "assistant_line", ""), 240),
    )
    if (
        not visitor
        or not assistant
        or catalogue.overpromises(assistant)
        or not sample_grounded(f"{visitor}\n{assistant}", source)
        # Q4 3c (NGO baseline: iCall's sample answered a self-harm message by asking
        # for a name and number): a sample is never about risk or an emergency, and
        # never gives clinical advice; the catalogue's safe sample is used instead.
        or risky_sample(visitor)
        or clinical_advice(assistant)
    ):
        sample = [{"from": who, "text": text} for who, text in purpose.default_sample]
    else:
        sample = [
            {"from": "visitor", "text": visitor},
            {"from": "assistant", "text": assistant},
        ]
    return DesignCard(
        id=purpose_id.value,
        title=purpose.name,
        best_for=best_for,
        will=list(purpose.will),
        wont=list(purpose.wont),
        sample=sample,
        recommended=recommended,
        limit=purpose.limit,
    )


def _clean(text: str, limit: int) -> str:
    return " ".join((text or "").split()).rstrip("!")[:limit]


# --- draft -------------------------------------------------------------------


def corpus(request: BuilderStepRequest) -> str:
    """Everything the builder may state: what we learned and what the owner said."""
    parts = [fact.text for fact in request.learned.facts]
    parts.extend(v for v in request.answers.values() if v)
    parts.append(request.description)
    parts.append(request.draft.ownerNotes)
    parts.extend(turn.text for turn in request.history if turn.role == "owner")
    return "\n".join(parts)


#: What each "don't know" quick reply means for the decline wording: the detail
#: itself, from what we learned, never the chip's own words ("call Our phone number").
DECLINE_HINTS: Dict[str, str] = {
    "Our phone number": (
        "the business's phone number, written out exactly as in What we learned; if "
        "there is none, say to contact the team"
    ),
    "Our email": (
        "the business's email address, written out exactly as in What we learned; if "
        "there is none, say to contact the team"
    ),
    "Our front desk": "the front desk",
    "": "the team's contact details from What we learned",
}


#: What the draft is told about each purpose (the `design` variable of
#: builder/draft.txt; its text is unchanged).
PURPOSE_BRIEF: Dict[PurposeId, str] = {
    PurposeId.ANSWER: (
        "Answer questions: short, direct answers about the business, each with its "
        "source."
    ),
    PurposeId.ENQUIRIES: (
        "Bring in customers: helps people find the right service, asking one "
        "question at a time, then offers to pass their name and number to the "
        "business. It never promises a discount or a slot that isn't listed."
    ),
    PurposeId.TRAINING: (
        "Train my team: for the business's own staff. Explains procedures in short "
        "steps from the documents and quizzes staff when they ask."
    ),
    PurposeId.GUIDE: (
        "Guide people step by step: walks people through a process one step at a "
        "time, in the source's order, checking each step is done."
    ),
}


def purpose_brief(request: BuilderStepRequest, purpose: PurposeId) -> str:
    if purpose == PurposeId.CUSTOM:
        note = " ".join((request.draft.purposeNote or "").split())[:600]
        return f"Something else, in the owner's words: {note or '(not said)'}"
    return PURPOSE_BRIEF[purpose]


async def draft_assistant(
    request: BuilderStepRequest, purpose: PurposeId, timeout: float
) -> DraftOut:
    decline = (
        DECLINE_HINTS.get(
            request.answers.get("decline") or "", request.answers.get("decline") or ""
        )
        or DECLINE_HINTS[""]
    )
    audience = request.answers.get("audience") or ""
    tone_hint = (
        "plain and friendly, for the business's own team"
        if audience == "My team" or purpose == PurposeId.TRAINING
        else "warm and clear, for the business's clients or customers"
    )
    prechat_rule = (
        "exactly 3 short questions asked before the chat starts, to pass the "
        "person's details on: their name (text, required), then their phone number "
        '(phone, required), then "What are you looking for?" (choice, its options '
        "the services from What we learned, not required)."
        if purpose == PurposeId.ENQUIRIES
        else "leave empty: this good bot asks nothing before the chat."
    )
    out = await call(
        "draft",
        DraftOut,
        LLMTask.ONBOARDING_DRAFT,
        prompts=request.prompts,
        timeout=timeout,
        design=purpose_brief(request, purpose),
        learned=format_learned(request.learned),
        answers=format_answers(request.answers, answer_labels(request.gaps)),
        safety_pack=format_pack(request.safety_pack),
        tone_hint=tone_hint,
        prechat_rule=prechat_rule,
        decline_hint=decline,
    )
    return out


# --- the conversation step ---------------------------------------------------


async def converse(
    request: BuilderStepRequest,
    *,
    step_guide: str,
    pending: str,
    timeout: float,
) -> ConverseOut:
    message = request.message.strip()
    if request.chip:
        message = f"(chose) {request.chip}" + (f"\n{message}" if message else "")
    return await call(
        "system",
        ConverseOut,
        LLMTask.ONBOARDING_BUILDER_STEP,
        prompts=request.prompts,
        timeout=timeout,
        reasoning=True,
        step=request.step,
        step_guide=step_guide,
        safety_pack=format_pack(request.safety_pack),
        learned=format_learned(request.learned),
        answers=format_answers(request.answers, answer_labels(request.gaps)),
        draft=format_draft(request.draft),
        pages=format_pages(request.pages, snippets=False),
        history=format_history(request.history),
        pending=pending or "(none)",
        message=message or "(no message)",
    )


# --- setup answers (UX2) -----------------------------------------------------

SETUP_ANSWER_CHARS = 600

#: RX1 H8: an answer that only says the details don't have it ("The handbook doesn't
#: say who to ask", "Not mentioned"). Offered as found, the owner typed into it (TE1
#: #18). The same test as ally-be's `statesAbsence`.
_ABSENCE = re.compile(
    r"\b(?:do(?:es)?n['’]?t|do(?:es)? not|did not|didn['’]?t)\s+"
    r"(?:say|mention|specify|state|give|list|include|cover)\b"
    r"|\bnot\s+(?:mentioned|stated|specified|found)\b"
    r"|\bno\s+(?:information|details?|mention|answer)\b"
    r"|^\s*(?:unknown|n/?a|none|not sure)\s*\.?\s*$",
    re.IGNORECASE,
)


def _setup_answer(
    question: SetupQuestionIn, raw: str
) -> Optional[Union[str, List[str]]]:
    """The model's answer in the shape the question takes, or None to ask the owner."""
    text = " ".join(raw.split()).strip()
    if not text or _ABSENCE.search(text):
        return None
    if question.kind == "yes_no":
        word = text.lower().rstrip(".")
        return word if word in ("yes", "no") else None
    if question.kind == "choices":
        offered = {c.strip().lower(): c for c in question.choices}
        picked = [
            offered[part.strip().lower()]
            for part in re.split(r"\s*\|\s*|\s*,\s*", text)
            if part.strip().lower() in offered
        ]
        return list(dict.fromkeys(picked)) or None
    if question.kind == "phone":
        digits = re.sub(r"\D", "", text)
        return text[:40] if 7 <= len(digits) <= 15 else None
    if clinical_advice(text):
        return None
    return text[:SETUP_ANSWER_CHARS]


async def setup_answers(
    request: SetupAnswersRequest, timeout: Optional[float] = None
) -> SetupAnswersResponse:
    """A template's setup questions, answered from what was read (UX2: read first, then
    ask only what is missing). Code keeps an answer only when it cites a detail we sent
    and fits its question's kind; everything else is left for the owner."""
    if not request.facts:
        return SetupAnswersResponse(answers=[], dropped=0)
    out = await call(
        "setup_answers",
        SetupAnswersOut,
        LLMTask.ONBOARDING_SETUP_ANSWERS,
        prompts=request.prompts,
        timeout=timeout,
        business=request.business or "(not named yet)",
        facts="\n".join(
            f"- [{fact.id}] {' '.join(fact.text.split())}" for fact in request.facts
        ),
        questions="\n".join(
            f"{q.key} ({q.kind}): {q.ask}"
            + (f" choices: {' | '.join(q.choices)}" if q.choices else "")
            for q in request.questions
        ),
    )
    known = {fact.id for fact in request.facts}
    by_key = {q.key: q for q in request.questions}
    answers: List[SetupAnswer] = []
    dropped = 0
    for item in out.answers:
        question = by_key.get(item.key)
        ids = [i for i in dict.fromkeys(item.fact_ids) if i in known][:3]
        if not question or not ids or any(a.key == item.key for a in answers):
            dropped += 1 if item.answer.strip() else 0
            continue
        answer = _setup_answer(question, item.answer)
        if answer is None:
            dropped += 1
            continue
        answers.append(SetupAnswer(key=item.key, answer=answer, fact_ids=ids))
    return SetupAnswersResponse(answers=answers, dropped=dropped)


#: UX2 (P5): at most this many entries from one answer.
MAX_ROWS = 30


async def rows(request: RowsRequest, timeout: Optional[float] = None) -> RowsResponse:
    """An owner's answer turned into entries for one list (UX2, P5): "Tue Thu Sat
    mornings at the desk" becomes the desk shifts of the coming week. Code keeps only
    the list's own details and a choice that is one of its options; ally-be checks
    each entry against the list before it is shown, and nothing is saved until the
    owner confirms."""
    out = await call(
        "rows",
        RowsOut,
        LLMTask.ONBOARDING_ROWS,
        prompts=request.prompts,
        timeout=timeout,
        list_name=request.list_name,
        fields="\n".join(
            f"- {f.key}: {f.label} ({f.type})"
            + (f" options: {' | '.join(f.options)}" if f.options else "")
            for f in request.fields
        ),
        today=request.today,
        zone=request.zone,
        text=" ".join(request.text.split()),
    )
    by_key = {f.key: f for f in request.fields}
    kept: List[RowItem] = []
    for row in out.rows:
        values: Dict[str, str] = {}
        for item in row.values:
            field = by_key.get(item.key)
            value = " ".join(item.value.split())[:500]
            if not field or not value or item.key in values:
                continue
            if field.options:
                match = next(
                    (o for o in field.options if o.lower() == value.lower()), None
                )
                if match is None:
                    continue
                value = match
            values[item.key] = value
        if values:
            kept.append(RowItem(values=values, time_guessed=row.time_guessed))
        if len(kept) >= MAX_ROWS:
            break
    return RowsResponse(rows=kept, leftover=" ".join(out.leftover.split())[:1000])
