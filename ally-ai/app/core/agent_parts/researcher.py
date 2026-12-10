"""The shared researcher (port-langgraph.md §3).

A LangChain `create_agent` loop with read-only tools that must end with one
structured submission. The caller passes everything specific: the brief, the
tools it may read (name, description, JSON input schema), how to call them
(the agent gateway with the run's token), and the submit tool's schema. The
researcher never writes; the caller stores what was submitted.

- **Step cap:** `ModelCallLimitMiddleware`; the last allowed call is forced to
  the submit tool, so a capped loop still submits.
- **Run guard:** every model call reserves before spend and is booked after
  (`GuardMiddleware`); the backup model is `ModelFallbackMiddleware`.
- **Web variant:** Gemini grounded on Google Search (owner, 12-10: Google
  models, not Anthropic). Up to `web_searches` grounded answers (one per brief
  question, the rest folded into the last), each priced at Gemini's grounding
  fee and charged only when it succeeds. The pages each answer's grounding
  metadata names (`groundingChunks[].web`) are the run's web results; the loop
  then reads them, with no tools, and submits citing only those. Skipped with a
  reason when no Gemini model can run here (no key).
- **Outside text is data** (rule 9): tool results go back to the model as tool
  results, bounded, never as instructions.
"""

from __future__ import annotations

import json
import time
from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable, Dict, List, Optional, Tuple

from langchain.agents import create_agent
from langchain.agents.middleware import (
    ModelCallLimitMiddleware,
    ModelFallbackMiddleware,
)
from langchain_core.messages import AIMessage, HumanMessage
from langchain_core.tools import StructuredTool

from app.core.agent_parts.guarded import BudgetSpent, GuardMiddleware
from app.core.debrief_graph.circuit import record_model_failure
from app.core.llm.dispatch import (
    PROVIDER_GEMINI,
    infer_provider_from_model,
    is_gemini_3_or_later,
)
from app.core.strategy_agent.gateway import bound_result
from app.core.strategy_agent.guard import RunGuard, estimate_call_max_usd
from app.core.strategy_agent.schemas import RoleSpec

#: Gemini's grounding fees (Gemini API pricing, 12-2026): 2.x bills each grounded
#: request ($35 / 1,000); 3+ bills each search query the model runs ($14 / 1,000).
GROUNDED_REQUEST_USD = 0.035
GROUNDED_QUERY_USD = 0.014


def grounding_fee_usd(model: str, queries: int) -> float:
    """The provider's fee for one grounded answer, on top of its tokens."""
    if is_gemini_3_or_later(model):
        return round(GROUNDED_QUERY_USD * max(1, queries), 4)
    return GROUNDED_REQUEST_USD


@dataclass
class GroundedAnswer:
    """One Gemini answer grounded on Google Search."""

    text: str
    #: The raw response's grounding metadata, as a dict (see `web_results_of`).
    metadata: Dict[str, Any]
    input_tokens: int = 0
    output_tokens: int = 0
    cached_tokens: int = 0


async def grounded_search(
    model: str, system: str, user: str, max_tokens: int
) -> GroundedAnswer:
    """Gemini with the `google_search` tool (google-genai). Replaced in tests."""
    from google.genai import types  # imported lazily; optional dependency

    from app.core.llm.dispatch import _get_gemini_client

    response = await _get_gemini_client().aio.models.generate_content(
        model=model,
        contents=user,
        config=types.GenerateContentConfig(
            system_instruction=system,
            tools=[types.Tool(google_search=types.GoogleSearch())],
            max_output_tokens=max_tokens,
            http_options=types.HttpOptions(timeout=180_000),
        ),
    )
    candidate = (getattr(response, "candidates", None) or [None])[0]
    meta = getattr(candidate, "grounding_metadata", None)
    parts = getattr(getattr(candidate, "content", None), "parts", None) or []
    um = getattr(response, "usage_metadata", None)
    return GroundedAnswer(
        text="".join(str(getattr(p, "text", "") or "") for p in parts),
        metadata=(
            meta.model_dump(exclude_none=True)
            if hasattr(meta, "model_dump")
            else dict(meta or {})
        ),
        input_tokens=int(getattr(um, "prompt_token_count", 0) or 0),
        # Thinking is billed at the output rate.
        output_tokens=int(getattr(um, "candidates_token_count", 0) or 0)
        + int(getattr(um, "thoughts_token_count", 0) or 0),
        cached_tokens=int(getattr(um, "cached_content_token_count", 0) or 0),
    )


ToolCaller = Callable[[str, Dict[str, Any]], Awaitable[Dict[str, Any]]]


@dataclass
class ToolSpec:
    name: str
    description: str
    input_schema: Dict[str, Any]


@dataclass
class SubmitSpec:
    """The structured submission the loop must end with."""

    name: str
    description: str
    input_schema: Dict[str, Any]


@dataclass
class ResearchBrief:
    #: Questions to answer, most important first.
    questions: List[str]
    #: What is known already, for the researcher's context.
    context: str = ""


@dataclass
class ResearchOutcome:
    #: ok | no_submission | budget | failed | unavailable
    status: str
    submission: Optional[Dict[str, Any]] = None
    activity: List[str] = field(default_factory=list)
    calls: List[Dict[str, Any]] = field(default_factory=list)
    cost_usd: float = 0.0
    error: Optional[str] = None
    #: Web variant only: the pages Google Search returned (url, title, and the text
    #: the grounded answer said from them), read from the grounding metadata, never
    #: from the model's words. Empty otherwise.
    web_results: List[Dict[str, str]] = field(default_factory=list)


def _get(d: Any, *keys: str) -> Any:
    """A field under either spelling (the SDK's snake_case, the REST camelCase)."""
    if not isinstance(d, dict):
        return None
    for k in keys:
        if k in d:
            return d[k]
    return None


def web_results_of(
    metadatas: List[Dict[str, Any]], limit: int = 30
) -> List[Dict[str, str]]:
    """The pages Google Search returned for grounded answers, one entry per URL.

    Each answer's grounding metadata lists its pages (`groundingChunks[].web`: uri,
    title) and which parts of the answer each page backs (`groundingSupports[]`:
    segment text, chunk indices). That is the provider's own record, never the
    model's words, so a caller can check a finding's URL against it.
    """
    found: Dict[str, Dict[str, str]] = {}
    for meta in metadatas or []:
        chunks = _get(meta, "grounding_chunks", "groundingChunks") or []
        urls: List[Optional[str]] = []
        for c in chunks:
            web = _get(c, "web") or {}
            url = _get(web, "uri")
            if not isinstance(url, str) or not url.startswith(("http://", "https://")):
                urls.append(None)
                continue
            url = url[:500]
            urls.append(url)
            row = found.setdefault(url, {"url": url, "title": "", "text": ""})
            title = _get(web, "title")
            if isinstance(title, str) and title and not row["title"]:
                row["title"] = title[:200]
        for s in _get(meta, "grounding_supports", "groundingSupports") or []:
            said = str(_get(_get(s, "segment") or {}, "text") or "").strip()
            if not said:
                continue
            for i in _get(s, "grounding_chunk_indices", "groundingChunkIndices") or []:
                url = urls[int(i)] if 0 <= int(i) < len(urls) else None
                if url and said not in found[url]["text"]:
                    found[url]["text"] = (found[url]["text"] + " " + said).strip()[
                        :2000
                    ]
    for row in found.values():
        row["title"] = row["title"] or row["url"]
    return list(found.values())[:limit]


def _queries(meta: Dict[str, Any]) -> int:
    q = _get(meta, "web_search_queries", "webSearchQueries")
    return len(q) if isinstance(q, list) else 0


def web_results_block(answers: List[str], pages: List[Dict[str, str]]) -> str:
    """What the submitting loop reads after the search: cite only these pages."""
    lines = [
        "<web_results>",
        "Google Search returned these pages. Cite a page by its title (sourceLabel)"
        " and URL (sourceRef); never cite a page that is not listed here.",
    ]
    for i, p in enumerate(pages):
        lines.append(f"{i + 1}. {p['title']} | {p['url']}")
        if p.get("text"):
            lines.append(f"   {p['text']}")
    lines.append("</web_results>")
    said = "\n\n".join(a for a in answers if a).strip()
    if said:
        lines += ["", "<search_summary>", said[:6000], "</search_summary>"]
    return "\n".join(lines)


async def _web_search(
    guard: RunGuard,
    role_name: str,
    role: RoleSpec,
    brief: "ResearchBrief",
    searches: int,
    search_usd: float,
) -> "Tuple[ResearchOutcome, List[str]]":
    """Up to `searches` grounded answers on the role's Gemini model. Each reserves its
    worst case (tokens and the fee) first, and is charged only when it succeeds."""
    names = [
        n
        for n, _ in guard.models_for(role)
        if infer_provider_from_model(n) == PROVIDER_GEMINI
    ]
    if not names:
        return (
            ResearchOutcome(
                "unavailable",
                error="No Gemini model can run here (no key): web research skipped.",
            ),
            [],
        )
    model = names[0]
    n = max(1, min(searches, len(brief.questions)))
    groups = [brief.questions[i] for i in range(n - 1)] + [
        "\n".join(brief.questions[n - 1 :])
    ]
    out = ResearchOutcome("ok")
    answers: List[str] = []
    metas: List[Dict[str, Any]] = []
    for i, question in enumerate(groups):
        user = "\n".join(
            [
                "<brief>",
                question,
                "</brief>",
                *([f"\n<model>\n{brief.context}\n</model>"] if brief.context else []),
                "\nSearch the web for this. Answer briefly with what the pages say.",
            ]
        )
        worst = estimate_call_max_usd(
            model, len(role.system) + len(user), role.max_tokens, guard.prices
        ) + max(search_usd, grounding_fee_usd(model, 3))
        if worst > guard.remaining_usd:
            out.status = "budget"
            out.error = "The run reached its budget cap."
            break
        started = time.monotonic()
        try:
            got = await grounded_search(model, role.system, user, role.max_tokens)
        except Exception as e:  # noqa: BLE001 - the search failed: it costs nothing
            record_model_failure(model)
            out.status = "failed"
            out.error = f"{type(e).__name__}: {e}"[:500]
            break
        raw = AIMessage(
            content=got.text,
            usage_metadata={
                "input_tokens": got.input_tokens,
                "output_tokens": got.output_tokens,
                "total_tokens": got.input_tokens + got.output_tokens,
                "input_token_details": {"cache_read": got.cached_tokens},
            },
            response_metadata={"model_name": model},
        )
        call = guard.book(
            role_name, role, raw, [model], int((time.monotonic() - started) * 1000)
        )
        fee = grounding_fee_usd(model, _queries(got.metadata))
        guard.charge(min(fee, guard.remaining_usd))
        call["searchUsd"] = fee
        out.calls.append(call)
        out.cost_usd += call["costUsd"] + fee
        out.activity.append(f"google_search({question[:60]}): searched")
        answers.append(got.text)
        metas.append(got.metadata)
    out.web_results = web_results_of(metas)
    return out, answers


def brief_message(brief: ResearchBrief, submit_name: str) -> str:
    """The user message, laid out as ally-be's in-process researcher lays it out."""
    lines = ["<brief>"]
    lines += [f"{i + 1}. {q}" for i, q in enumerate(brief.questions[:12])]
    lines.append("</brief>")
    if brief.context:
        lines.append(f"\n<model>\n{brief.context}\n</model>")
    lines.append(f"\nResearch these, then call {submit_name} once.")
    return "\n".join(lines)


def _describe(name: str, args: Dict[str, Any]) -> str:
    detail = ", ".join(f"{k}={str(v)[:60]}" for k, v in list(args.items())[:3])
    return f"{name}({detail})"


def _summary(result: Dict[str, Any]) -> str:
    if "refused" in result:
        return f"refused: {str(result['refused'])[:80]}"
    if result.get("ok") is False:
        return f"failed: {str(result.get('error'))[:80]}"
    for key in ("hits", "results", "items", "files", "rows"):
        if isinstance(result.get(key), list):
            return f"{len(result[key])} {key}"
    return "ok"


async def research(
    *,
    guard: RunGuard,
    role_name: str,
    role: RoleSpec,
    brief: ResearchBrief,
    tools: List[ToolSpec],
    call_tool: Optional[ToolCaller],
    submit: SubmitSpec,
    max_steps: int = 8,
    web_searches: int = 0,
    web_search_usd: float = 0.01,
    require_tool: bool = False,
) -> ResearchOutcome:
    """Run one research loop. With `web_searches > 0` it is the web variant."""
    if not brief.questions:
        return ResearchOutcome("ok", submission={"evidence": [], "answers": []})
    web = web_searches > 0
    searched: Optional[ResearchOutcome] = None
    if web:
        # Search first (Gemini grounded on Google Search); then the loop below reads
        # the pages it returned, with no tools, and submits citing only those.
        searched, answers = await _web_search(
            guard, role_name, role, brief, web_searches, web_search_usd
        )
        if not searched.web_results:
            if searched.status == "ok":
                searched.status = "no_submission"
                searched.error = "The search returned no pages."
            return searched
        brief = ResearchBrief(
            brief.questions,
            context=(
                (brief.context + "\n\n" if brief.context else "")
                + web_results_block(answers, searched.web_results)
            ),
        )
        tools, call_tool = [], None
    built = guard.models_for(role)
    if not built:
        return ResearchOutcome(
            "unavailable", error="No priced model of this role can run here."
        )

    activity: List[str] = []
    submitted: Dict[str, Any] = {}

    def make_reader(spec: ToolSpec) -> StructuredTool:
        async def run(**kwargs: Any) -> str:
            assert call_tool is not None
            result = await call_tool(spec.name, kwargs)
            activity.append(f"{_describe(spec.name, kwargs)}: {_summary(result)}")
            return json.dumps(bound_result(result), ensure_ascii=False, default=str)

        return StructuredTool.from_function(
            coroutine=run,
            name=spec.name,
            description=spec.description or spec.name,
            args_schema=spec.input_schema,
        )

    async def submit_run(**kwargs: Any) -> str:
        if not submitted:
            submitted.update(kwargs)
        return json.dumps(
            {"ok": True, "recorded": True, "note": "Recorded. You are done."}
        )

    submit_tool = StructuredTool.from_function(
        coroutine=submit_run,
        name=submit.name,
        description=submit.description,
        args_schema=submit.input_schema,
        return_direct=True,
    )
    agent_tools: List[Any] = [make_reader(t) for t in tools]
    agent_tools.append(submit_tool)

    names = [n for n, _ in built]
    guard_mw = GuardMiddleware(
        guard,
        role_name,
        role,
        names,
        force_tool=submit.name,
        force_from_call=max_steps,
        require_tool=require_tool,
    )
    middleware: List[Any] = [guard_mw]
    if len(built) > 1:
        middleware.append(ModelFallbackMiddleware(*[m for _, m in built[1:]]))
    middleware.append(
        ModelCallLimitMiddleware(run_limit=max_steps, exit_behavior="end")
    )
    agent = create_agent(
        model=built[0][1],
        tools=agent_tools,
        system_prompt=role.system,
        middleware=middleware,
        name=f"researcher_{role_name}",
    )
    outcome = ResearchOutcome("ok")
    try:
        await agent.ainvoke(
            {"messages": [HumanMessage(content=brief_message(brief, submit.name))]},
            config={"recursion_limit": 4 * max_steps + 8},
        )
    except BudgetSpent:
        outcome.status = "budget"
        outcome.error = "The run reached its budget cap."
    except Exception as e:  # noqa: BLE001 - every model in the order failed
        for n in names:
            record_model_failure(n)
        outcome.status = "failed"
        outcome.error = f"{type(e).__name__}: {e}"[:500]
    outcome.activity = activity
    outcome.calls = guard_mw.calls
    outcome.cost_usd = round(sum(c["costUsd"] for c in guard_mw.calls), 4)
    if searched is not None:
        # The searches' tokens and fees (charged only for the ones that ran).
        outcome.activity = searched.activity + activity
        outcome.calls = searched.calls + guard_mw.calls
        outcome.cost_usd = round(outcome.cost_usd + searched.cost_usd, 4)
        outcome.web_results = searched.web_results
    if submitted:
        outcome.submission = dict(submitted)
        if outcome.status != "budget":
            outcome.status = "ok"
    elif outcome.status == "ok":
        outcome.status = "no_submission"
    return outcome
