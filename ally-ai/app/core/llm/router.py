"""MESH1: ally-ai's half of the model router.

ally-be decides everything about a bot (privacy level, own models, the switches)
and sends it with each request as the ``X-Ally-Route`` ticket. This module reads
the ticket and the router table (``router_table.json``, written from ally-be's
table by ``npm run router:table``) and decides, per model call, whether it goes
through OpenRouter, straight to its vendor, or takes today's path.

Today's path, unchanged, whenever any of these holds: this service's own switch
(ally-be's, on the ticket; RO1 G) is off, there is no ticket, no OpenRouter key, the
call is not a Good Bots job, the job is not switched on in the ticket, or the job
stays with its vendor (embeddings, voice notes).

The rules mirror ally-be's ``decideRoute`` (``ally-be/src/llm/router``): crisis
and safety jobs never take a builder's model; a builder's model is used only for
its own job; ``openrouter/*`` is never a live bot's model. Keys never enter the
ticket, a log or a model call's text.
"""

from __future__ import annotations

import dataclasses
import json
import re
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass, field, replace
from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, Iterator, Optional

from app.core.config import settings
from app.core.llm import openrouter_key
from app.utils.logger import get_logger

logger = get_logger(__name__)

ROUTE_HEADER = "x-ally-route"

ROUTE_DIRECT = "direct"
ROUTE_OPENROUTER = "openrouter"
ROUTE_EMERGENCY_DIRECT = "emergency_direct"
ROUTE_CRISIS_DIRECT_FALLBACK = "crisis_direct_fallback"

PRIVACY_STRICT = "strict"
PRIVACY_STANDARD = "standard"
PRIVACY_OPEN = "open"
_PRIVACY_LEVELS = (PRIVACY_STRICT, PRIVACY_STANDARD, PRIVACY_OPEN)

OPENROUTER_AUTO = "openrouter/auto"

_TABLE_PATH = Path(__file__).with_name("router_table.json")

_VENDOR_PREFIX = re.compile(
    r"^(openai|anthropic|google|meta-llama|mistralai|x-ai|qwen|deepseek|openrouter)/",
    re.I,
)


@dataclass(frozen=True)
class RouterJob:
    id: str
    kind: str
    task: Optional[str]
    path: str
    model: Optional[str]
    fallback_model: Optional[str]
    crisis: bool
    safety: bool
    never_fallback: bool
    direct_hedge_after_ms: Optional[int]
    judge_sample: int

    @property
    def builder_may_choose(self) -> bool:
        return self.kind == "completion" and not self.crisis and not self.safety


@dataclass(frozen=True)
class RouteTicket:
    privacy: str
    jobs: frozenset
    models: Dict[str, str] = field(default_factory=dict)
    direct: bool = False
    language: Optional[str] = None
    template: Optional[str] = None
    #: OpenRouter ids past their date: never sent on any route.
    expired: frozenset = frozenset()
    #: OpenRouter ids with no zero-retention provider (sent only for a Strict bot).
    no_strict: frozenset = frozenset()
    #: Models Assistants admin set per job: ``{job_id: (model, fallback_model)}``.
    #: Never a crisis or safety job (``decide`` ignores one if sent).
    table: Dict[str, tuple] = field(default_factory=dict)
    #: A test bench run (Good Bots admin): routes ``jobs`` even with this service's
    #: switch off. Never set for live traffic.
    bench: bool = False
    #: Bench only: ``openrouter/auto`` as the challenger. Ignored without ``bench``.
    bench_model: Optional[str] = None
    #: MESH5 bench only: one model for a per-model run. Ignored without ``bench``,
    #: and never for a crisis or safety job (``decide`` skips it for those).
    bench_one_model: Optional[str] = None
    #: Bench only: the run id, so the call log can tag the run's calls. Ids only.
    bench_run: Optional[str] = None
    #: MESH2: the account paying with its own OpenRouter key (an id, never a key).
    key_ref: Optional[str] = None
    #: MESH2: the jobs run on that account's key. Never crisis or safety jobs.
    own_jobs: frozenset = frozenset()
    #: MESH3: the recipe's part models, ``{part_ref: (model, when)}``. Used for a
    #: builder-choosable job only while that part leads the call (``recipe.py``).
    parts: Dict[str, tuple] = field(default_factory=dict)
    #: MESH3: safety models Ally staff set through the guarded path, by safety job
    #: id. Never a builder's; ignored for any other job.
    safety: Dict[str, str] = field(default_factory=dict)
    #: RO1 G: ally-be's ``MODEL_ROUTER_ENABLED`` (the one switch); this service
    #: follows it unless its own ``MODEL_ROUTER__ENABLED`` is set.
    router_on: bool = False
    #: RO1 D, a Strict bot only: OpenRouter id -> the provider tags a call to it is
    #: pinned to (``provider.only``). A model not listed never goes through
    #: OpenRouter at Strict: the call takes today's path.
    strict_providers: Dict[str, tuple] = field(default_factory=dict)


KEY_SOURCE_ALLY = "ally"
KEY_SOURCE_OWN = "own"


@dataclass(frozen=True)
class RouteDecision:
    route: str
    job: RouterJob
    privacy: str
    #: Our spelling (``gpt-5.4-mini``), for every per-model rule.
    model: str
    #: The id sent to OpenRouter, when routed there.
    openrouter_model: Optional[str] = None
    provider_prefs: Optional[Dict[str, Any]] = None
    own_model: bool = False
    own_model_overridden: Optional[str] = None
    #: The standard model the daily check found unavailable, replaced by the fallback.
    model_replaced: Optional[str] = None
    language: Optional[str] = None
    template: Optional[str] = None
    #: MESH2: whose OpenRouter key pays (``ally`` or ``own``), and, for ``own``,
    #: the paying account.
    key_source: str = KEY_SOURCE_ALLY
    key_ref: Optional[str] = None


# ── The table ──────────────────────────────────────────────────────────────


@lru_cache(maxsize=1)
def _table() -> Dict[str, Any]:
    with _TABLE_PATH.open(encoding="utf-8") as handle:
        return json.load(handle)


def router_version() -> str:
    return str(_table().get("version") or "unknown")


@lru_cache(maxsize=1)
def _jobs_by_task() -> Dict[str, RouterJob]:
    jobs: Dict[str, RouterJob] = {}
    for row in _table()["jobs"]:
        job = RouterJob(
            id=row["id"],
            kind=row["kind"],
            task=row.get("task"),
            path=row["path"],
            model=row.get("model"),
            fallback_model=row.get("fallback_model"),
            crisis=bool(row.get("crisis")),
            safety=bool(row.get("safety")),
            never_fallback=bool(row.get("never_fallback")),
            direct_hedge_after_ms=row.get("direct_hedge_after_ms"),
            judge_sample=int(row.get("judge_sample") or 0),
        )
        if job.task:
            jobs[job.task] = job
    return jobs


def job_for_task(task: Optional[str]) -> Optional[RouterJob]:
    """The Good Bots job a usage label belongs to, or None for any other call."""
    return _jobs_by_task().get(task) if task else None


# ── Model ids ──────────────────────────────────────────────────────────────


def to_openrouter_model(model: str) -> str:
    """Our model id as OpenRouter names it. Mirrors ally-be's ``toOpenRouterModel``."""
    name = model.strip()
    if _VENDOR_PREFIX.match(name):
        return name
    if re.match(r"^(gpt|o\d|chatgpt|text-embedding|whisper)[-.]", name, re.I):
        return f"openai/{name}"
    if re.match(r"^claude[-.]", name, re.I):
        dotted = re.sub(r"-(\d{8})$", "", name)
        dotted = re.sub(r"-(\d+)-(\d+)$", r"-\1.\2", dotted)
        return f"anthropic/{dotted}"
    if re.match(r"^(models/)?gemini[-.]", name, re.I):
        return "google/" + re.sub(r"^models/", "", name)
    return name


def is_openrouter_model(model: Optional[str]) -> bool:
    """12-17: an OpenRouter catalog id (``google/gemini-2.5-flash``). Such a model
    is called through OpenRouter; a bare id goes to its vendor directly."""
    return bool(model) and bool(_VENDOR_PREFIX.match(model.strip()))


def same_model(a: str, b: str) -> bool:
    """One model, whichever way it is reached: ``google/gemini-2.5-flash`` is
    ``gemini-2.5-flash``."""
    return bare_model_id(a).lower() == bare_model_id(b).lower()


def bare_model_id(model: str) -> str:
    """OpenRouter's id in our spelling, as the vendor's own API takes it."""
    name = model.strip()
    if re.match(r"^anthropic/", name, re.I):
        return re.sub(r"-(\d+)\.(\d+)$", r"-\1-\2", re.sub(r"^anthropic/", "", name))
    return _VENDOR_PREFIX.sub("", name)


def direct_vendor_for(model: str) -> Optional[str]:
    """The vendor serving a model straight with Ally's own key, or None."""
    name = model.strip().lower()
    if name.startswith("openai/"):
        return direct_vendor_for(name[len("openai/") :])
    if name.startswith("anthropic/"):
        return "anthropic"
    if name.startswith("google/gemini"):
        return "gemini"
    if _VENDOR_PREFIX.match(name):
        return None
    if re.match(r"^(gpt|o\d|chatgpt)[-.]", name):
        return "openai"
    if re.match(r"^claude[-.]", name):
        return "anthropic"
    if re.match(r"^(models/)?gemini[-.]", name):
        return "gemini"
    return None


def provider_prefs(privacy: str, strict_tags: Optional[tuple] = None) -> Dict[str, Any]:
    """OpenRouter provider preferences for a privacy level. Mirrors ally-be.

    RO1 D: at Strict, ``strict_tags`` pins the call to the model's endpoints that
    keep nothing (``provider.only``). ``zdr`` alone lets an endpoint that keeps
    flagged requests for a safety review serve (M12-6: OpenAI did).
    """
    if privacy == PRIVACY_OPEN:
        return {}
    if privacy == PRIVACY_STANDARD:
        return {"data_collection": "deny"}
    prefs: Dict[str, Any] = {"zdr": True, "data_collection": "deny"}
    if strict_tags:
        prefs["only"] = list(strict_tags)
    return prefs


#: A provider tag as OpenRouter's ``provider.only`` takes it (``azure``,
#: ``google-vertex/global``). Anything else in a ticket is dropped.
_PROVIDER_TAG = re.compile(r"[a-z0-9][a-z0-9._-]{0,40}(/[a-z0-9._-]{1,40})?", re.I)


def _strict_pins(raw: Any) -> Dict[str, tuple]:
    """The ticket's ``strictProviders``: model -> valid tags; none means left out."""
    if not isinstance(raw, dict):
        return {}
    pins: Dict[str, tuple] = {}
    for model, tags in raw.items():
        if not isinstance(model, str) or not isinstance(tags, list):
            continue
        ok = tuple(t for t in tags if isinstance(t, str) and _PROVIDER_TAG.fullmatch(t))
        if ok:
            pins[model] = ok
    return pins


# ── The ticket ─────────────────────────────────────────────────────────────

#: A bench run id is a uuid: nothing else is copied into the call log.
_BENCH_RUN_ID = re.compile(r"[0-9a-fA-F-]{36}")
#: A key reference is a billing account id (a uuid), never anything else.
_KEY_REF = re.compile(
    r"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"
)

_TICKET: ContextVar[Optional[RouteTicket]] = ContextVar(
    "ally_route_ticket", default=None
)


def parse_ticket(raw: Optional[bytes | str]) -> Optional[RouteTicket]:
    """The ticket from its header, or None when absent or malformed (today's path)."""
    if not raw:
        return None
    try:
        body = json.loads(raw.decode("utf-8") if isinstance(raw, bytes) else raw)
        if not isinstance(body, dict) or body.get("v") != 1:
            return None
        privacy = body.get("privacy")
        # An unknown level is read as the strictest, never the loosest.
        if privacy not in _PRIVACY_LEVELS:
            privacy = PRIVACY_STRICT
        jobs = body.get("jobs") or []
        models = body.get("models") or {}
        if not isinstance(jobs, list) or not isinstance(models, dict):
            return None

        raw_ref = body.get("keyRef")
        key_ref = (
            raw_ref
            if isinstance(raw_ref, str)
            and not body.get("bench")
            and _KEY_REF.fullmatch(raw_ref)
            else None
        )

        def model_list(key: str) -> frozenset:
            raw = body.get(key) or []
            return (
                frozenset(m.strip() for m in raw if isinstance(m, str) and m.strip())
                if isinstance(raw, list)
                else frozenset()
            )

        return RouteTicket(
            privacy=privacy,
            jobs=frozenset(str(j) for j in jobs),
            models={
                str(k): str(v)
                for k, v in models.items()
                if isinstance(v, str) and not v.lower().startswith("openrouter/")
            },
            direct=bool(body.get("direct")),
            language=(
                body.get("language") if isinstance(body.get("language"), str) else None
            ),
            template=(
                body.get("template") if isinstance(body.get("template"), str) else None
            ),
            expired=model_list("expired"),
            no_strict=model_list("noStrict"),
            table=_screen_table(body.get("table")),
            bench=body.get("bench") is True,
            bench_model=(
                body.get("benchModel")
                if body.get("bench") is True
                and body.get("benchModel") == OPENROUTER_AUTO
                else None
            ),
            bench_one_model=(
                _usable_id(body.get("benchOneModel"))
                if body.get("bench") is True
                else None
            ),
            bench_run=(
                body.get("benchRun")[:80]
                if body.get("bench") is True
                and isinstance(body.get("benchRun"), str)
                and _BENCH_RUN_ID.fullmatch(body.get("benchRun"))
                else None
            ),
            key_ref=key_ref,
            own_jobs=(
                frozenset(str(j) for j in body.get("ownJobs") or [])
                if key_ref and isinstance(body.get("ownJobs"), list)
                else frozenset()
            ),
            parts=_recipe_parts(body.get("parts")) if not body.get("bench") else {},
            safety=(_model_map(body.get("safety")) if not body.get("bench") else {}),
            router_on=body.get("on") is True,
            strict_providers=(
                _strict_pins(body.get("strictProviders"))
                if privacy == PRIVACY_STRICT
                else {}
            ),
        )
    except Exception:  # noqa: BLE001 — a bad ticket means today's path
        logger.warning("route ticket ignored: malformed")
        return None


_PART_WHEN = ("always", "hard", "asked")


def _usable_id(value: Any) -> Optional[str]:
    """A model id a ticket may carry: a string, never ``openrouter/*``."""
    if not isinstance(value, str) or not value.strip() or len(value) > 120:
        return None
    value = value.strip()
    return None if value.lower().startswith("openrouter/") else value


def _recipe_parts(raw: Any) -> Dict[str, tuple]:
    if not isinstance(raw, dict):
        return {}
    out: Dict[str, tuple] = {}
    for ref, value in list(raw.items())[:50]:
        if not isinstance(value, dict):
            continue
        model = _usable_id(value.get("model"))
        when = value.get("when") if value.get("when") in _PART_WHEN else "always"
        if model:
            out[str(ref)[:90]] = (model, when)
    return out


def _model_map(raw: Any) -> Dict[str, str]:
    if not isinstance(raw, dict):
        return {}
    return {str(k): m for k, v in raw.items() if (m := _usable_id(v))}


def _screen_table(raw: Any) -> Dict[str, tuple]:
    """The ticket's ``table``, read defensively: anything malformed is left out."""
    if not isinstance(raw, dict):
        return {}

    def model(value: Any) -> Optional[str]:
        if isinstance(value, str) and value.strip():
            name = value.strip()
            return None if name.lower().startswith("openrouter/") else name
        return None

    out: Dict[str, tuple] = {}
    for job_id, row in raw.items():
        if isinstance(row, dict):
            out[str(job_id)] = (
                model(row.get("model")),
                model(row.get("fallbackModel")),
            )
    return out


def current_ticket() -> Optional[RouteTicket]:
    return _TICKET.get()


@contextmanager
def use_ticket(ticket: Optional[RouteTicket]) -> Iterator[None]:
    token = _TICKET.set(ticket)
    try:
        yield
    finally:
        _TICKET.reset(token)


# ── The test bench ─────────────────────────────────────────────────────────

_BENCH_MODEL: ContextVar[Optional[str]] = ContextVar(
    "ally_route_bench_model", default=None
)


@contextmanager
def bench_model(model: Optional[str]) -> Iterator[None]:
    """Test bench only: send routed calls to this OpenRouter id (``openrouter/auto``).

    Set only by ``scripts/model_bench.py``. A live request never sets it, and a
    ticket can never carry ``openrouter/*`` (``parse_ticket`` drops it), so a live
    bot never reaches OpenRouter's own pick.
    """
    token = _BENCH_MODEL.set(model)
    try:
        yield
    finally:
        _BENCH_MODEL.reset(token)


# ── The decision ───────────────────────────────────────────────────────────


#: The recipe parts whose model can write each builder-choosable job (MESH3).
#: The agent step is written by whichever part leads (``recipe.leading_part``).
_JOB_PARTS: Dict[str, tuple] = {
    "chatbot-memory-check": ("memory",),
    "chatbot-conversation-summary": ("memory",),
    "whatsapp-translate-query": ("settings:translation",),
    "helper-fact-check": ("helpers:fact_check",),
}


#: The job whose part is whichever part led the turn.
_AGENT_STEP = "whatsapp-agent-step"


def call_part(job_id: str) -> Optional[str]:
    """RO1 H: the recipe part a call belongs to, for the call log's ``part``: the
    agent step's is the part that led the turn, memory's and translation's their
    own (``_JOB_PARTS``), anything else None. The same sources ``part_model``
    reads, whether or not a recipe or the router is on, so cost by part covers
    every reply. Never raises: the log never fails a call."""
    try:
        if job_id == _AGENT_STEP:
            from app.core.agent_runtime.recipe import current_leading

            lead = current_leading()
            return lead.ref[:90] if lead is not None and lead.ref else None
        refs = _JOB_PARTS.get(job_id)
        return refs[0] if refs else None
    except Exception:  # noqa: BLE001
        return None


def part_model(job: "RouterJob", ticket: "RouteTicket") -> Optional[tuple]:
    """MESH3: ``(model, part_ref)`` when a recipe part leads this call and its
    ``when`` holds, else None. Code alone decides: the leading part comes from the
    run's state, never from the model."""
    if not ticket.parts or not job.builder_may_choose:
        return None
    from app.core.agent_runtime.recipe import current_leading

    lead = current_leading()
    if job.id == _AGENT_STEP:
        if lead is None:
            return None
        refs = [lead.ref]
        if ":" in lead.ref:
            refs.append(lead.ref.split(":", 1)[0])
        if lead.ref != "bot":
            refs.append("bot")
    else:
        refs = list(_JOB_PARTS.get(job.id, ()))
    for ref in refs:
        hit = ticket.parts.get(ref)
        if not hit:
            continue
        model, when = hit
        if when == "hard" and not (lead and lead.hard):
            continue
        if when == "asked" and not (lead and lead.asked):
            continue
        return model, ref
    return None


def switch_allows(ticket: Optional["RouteTicket"] = None) -> bool:
    """RO1 G (M12-8): whether the router switch is on for this call. One switch:
    ally-be's, carried on the ticket, unless this service's own setting says
    otherwise (``false`` keeps it off; ``true`` is the pre-RO1 lock, on)."""
    own = settings.MODEL_ROUTER.ENABLED
    if own is not None:
        return bool(own)
    return bool(ticket is not None and ticket.router_on)


def router_on(ticket: Optional["RouteTicket"] = None) -> bool:
    """The switch is on for this call and an OpenRouter key is known (screen or env)."""
    return bool(switch_allows(ticket) and openrouter_key.current())


def decide(
    task: Optional[str],
    resolved_model: str,
    *,
    explicit: bool = True,
    can_go_direct=None,
    fallback_model: Optional[str] = None,
) -> Optional[RouteDecision]:
    """How one call is reached, or None for today's path (nothing changes).

    ``resolved_model`` is what today's resolution picked. ``explicit`` says the
    caller named it (the Skills Store prompt row or the call site); otherwise it is
    this service's default. The router table's model, once Stop 2 sets one, wins
    over a default, and for crisis and safety jobs over a named model too.
    ``can_go_direct(model)`` says whether this service holds the vendor's key.

    Models the daily check found unavailable (the ticket's lists) are never sent:
    a standard one moves to the job's fallback (else ``fallback_model``), an own
    one is dropped for the standard model. Mirrors ally-be's ``decideRoute``.
    """
    job = job_for_task(task)
    ticket = current_ticket()
    # MESH2: a builder-choosable job on an account that pays with its own key runs
    # on that key, with this service's switch on, even before Ally's key is set.
    # Crisis and safety jobs never do (decision 1): they stay on Ally's key.
    on_own_key = bool(
        job is not None
        and ticket is not None
        and ticket.key_ref
        and not ticket.bench
        and job.id in ticket.own_jobs
        and job.builder_may_choose
        # MESH2: an own key needs only this service not to be switched off here.
        and settings.MODEL_ROUTER.ENABLED is not False
    )
    if (
        job is None
        or ticket is None
        or job.path != ROUTE_OPENROUTER
        or job.id not in ticket.jobs
        or not (
            router_on(ticket)
            or on_own_key
            or (ticket.bench and openrouter_key.current())
        )
    ):
        return None

    # Assistants admin's models for this job (crisis and safety: only in code).
    screen = ticket.table.get(job.id) if not (job.crisis or job.safety) else None
    mapped = False
    if screen is not None:
        model_set, fallback_set = screen
        mapped = bool(model_set)
        job = replace(
            job,
            model=model_set if model_set is not None else job.model,
            fallback_model=(
                fallback_set if fallback_set is not None else job.fallback_model
            ),
        )

    def expired(m: str) -> bool:
        return to_openrouter_model(m) in ticket.expired

    def pinned(m: str) -> Optional[tuple]:
        return ticket.strict_providers.get(to_openrouter_model(m))

    def usable(m: str) -> bool:
        if expired(m):
            return False
        # No Strict provider matters only on OpenRouter (the vendor is direct).
        # RO1 D: at Strict a model needs a provider that keeps nothing (a bench run
        # measures the route as asked, so it isn't held to the pin).
        return ticket.direct or not (
            ticket.privacy == PRIVACY_STRICT
            and (
                to_openrouter_model(m) in ticket.no_strict
                or (not ticket.bench and not pinned(m))
            )
        )

    # A model set on the screen wins over a named one (the prompt row) too.
    table_wins = bool(job.model) and (
        job.crisis or job.safety or mapped or not explicit
    )
    standard = bare_model_id(job.model) if table_wins else resolved_model
    replaced = None
    if not usable(standard):
        fallback = job.fallback_model or fallback_model
        if fallback and usable(fallback):
            replaced, standard = standard, bare_model_id(fallback)
    # MESH3: Ally staff's safety model (the guarded path), for safety jobs only.
    staff = ticket.safety.get(job.id) if (job.crisis or job.safety) else None
    if staff and usable(staff):
        standard = bare_model_id(staff)
    model = standard
    own = False
    chosen = ticket.models.get(job.id) if job.builder_may_choose else None
    # MESH3: the leading part's model wins over the bot's default for the job.
    part = part_model(job, ticket)
    if part and usable(part[0]):
        chosen = part[0]
    if chosen and chosen.lower() != OPENROUTER_AUTO and usable(chosen):
        model = bare_model_id(chosen)
        own = True

    common = dict(
        job=job,
        privacy=ticket.privacy,
        language=ticket.language,
        template=ticket.template,
        model_replaced=replaced,
    )
    if ticket.direct:
        direct = can_go_direct or (lambda m: direct_vendor_for(m) is not None)
        if own and not direct(model):
            return RouteDecision(
                route=ROUTE_EMERGENCY_DIRECT,
                model=standard,
                own_model_overridden=model,
                **common,
            )
        return RouteDecision(
            route=ROUTE_EMERGENCY_DIRECT, model=model, own_model=own, **common
        )

    bench = _BENCH_MODEL.get() or ticket.bench_model
    if not bench and ticket.bench_one_model and not (job.crisis or job.safety):
        bench = ticket.bench_one_model
    if bench:
        model = bench
    # RO1 D: Strict goes through OpenRouter only pinned to providers that keep
    # nothing; with none for the model the call takes today's path.
    pin = pinned(model) if ticket.privacy == PRIVACY_STRICT else None
    if ticket.privacy == PRIVACY_STRICT and not pin and not ticket.bench:
        return None
    return RouteDecision(
        route=ROUTE_OPENROUTER,
        model=model,
        openrouter_model=to_openrouter_model(model),
        provider_prefs=provider_prefs(ticket.privacy, pin),
        own_model=own,
        key_source=KEY_SOURCE_OWN if on_own_key else KEY_SOURCE_ALLY,
        key_ref=ticket.key_ref if on_own_key else None,
        **common,
    )


# [TRACE] every routing decision, with the job and the ticket ally-be sent.
_decide_untraced = decide


def decide(
    task, resolved_model, *, explicit=True, can_go_direct=None, fallback_model=None
):  # noqa: F811
    result = _decide_untraced(
        task,
        resolved_model,
        explicit=explicit,
        can_go_direct=can_go_direct,
        fallback_model=fallback_model,
    )
    from app.core.llm.trace import trace_decision, trace_on

    if trace_on():
        job = job_for_task(task)
        trace_decision(
            "ai_route_decision",
            {
                "task": task,
                "job": job.id if job else None,
                "resolved_model": resolved_model,
                "explicit": explicit,
                "decision": (
                    dataclasses.asdict(result)
                    if dataclasses.is_dataclass(result)
                    else (repr(result) if result is not None else None)
                ),
            },
        )
    return result
