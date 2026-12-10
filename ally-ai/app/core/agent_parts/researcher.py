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
- **Web variant:** Anthropic's server-side web search through
  `langchain-anthropic`. It is skipped with a reason when no Anthropic model can
  run here (no key), as in-process. The searches are billed by the provider per
  use, so their whole allowance is reserved up front.
- **Outside text is data** (rule 9): tool results go back to the model as tool
  results, bounded, never as instructions.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable, Dict, List, Optional

from langchain.agents import create_agent
from langchain.agents.middleware import (
    ModelCallLimitMiddleware,
    ModelFallbackMiddleware,
)
from langchain_core.messages import HumanMessage
from langchain_core.tools import StructuredTool

from app.core.agent_parts.guarded import BudgetSpent, GuardMiddleware
from app.core.debrief_graph.circuit import record_model_failure
from app.core.llm.dispatch import PROVIDER_ANTHROPIC, infer_provider_from_model
from app.core.strategy_agent.gateway import bound_result
from app.core.strategy_agent.guard import RunGuard
from app.core.strategy_agent.schemas import RoleSpec

#: Anthropic's server-side search tool (langchain-anthropic passes it through).
WEB_SEARCH_TOOL_TYPE = "web_search_20250305"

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
    #: Web variant only: the pages the provider's search returned (url, title, and
    #: the text the answer cited from them), read from the search's own result
    #: blocks, never from the model's words. Empty otherwise.
    web_results: List[Dict[str, str]] = field(default_factory=list)


def _blocks(message: Any) -> List[Dict[str, Any]]:
    content = getattr(message, "content", None)
    return (
        [b for b in content if isinstance(b, dict)] if isinstance(content, list) else []
    )


def web_results_of(messages: List[Any], limit: int = 30) -> List[Dict[str, str]]:
    """The pages a server-side web search returned, in order, one entry per URL.

    Anthropic answers with `web_search_tool_result` blocks (url and title per page; the
    page text is encrypted) and cites what it used in text blocks' `citations`
    (`web_search_result_location`: url, title, cited_text). Both are the provider's
    own record, so a caller can check a finding's URL against them.
    """
    found: Dict[str, Dict[str, str]] = {}

    def add(url: Any, title: Any, text: Any = "") -> None:
        if not isinstance(url, str) or not url.startswith(("http://", "https://")):
            return
        row = found.setdefault(url, {"url": url, "title": "", "text": ""})
        if isinstance(title, str) and title and not row["title"]:
            row["title"] = title[:200]
        if isinstance(text, str) and text and text not in row["text"]:
            row["text"] = (row["text"] + " " + text).strip()[:2000]

    for m in messages or []:
        for b in _blocks(m):
            if b.get("type") == "web_search_tool_result" and isinstance(
                b.get("content"), list
            ):
                for r in b["content"]:
                    if isinstance(r, dict) and r.get("type") == "web_search_result":
                        add(r.get("url"), r.get("title"))
            for c in b.get("citations") or []:
                if (
                    isinstance(c, dict)
                    and c.get("type") == "web_search_result_location"
                ):
                    add(c.get("url"), c.get("title"), c.get("cited_text"))
    return list(found.values())[:limit]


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
    built = guard.models_for(role)
    web = web_searches > 0
    if web:
        built = [
            (n, m)
            for n, m in built
            if infer_provider_from_model(n) == PROVIDER_ANTHROPIC
        ]
    if not built:
        return ResearchOutcome(
            "unavailable",
            error=(
                "No Anthropic model can run here (no key): web research skipped."
                if web
                else "No priced model of this role can run here."
            ),
        )
    if web and not guard.charge(web_searches * web_search_usd):
        return ResearchOutcome("budget", error="The run reached its budget cap.")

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
    agent_tools: List[Any] = [] if web else [make_reader(t) for t in tools]
    if web:
        agent_tools.append(
            {
                "type": WEB_SEARCH_TOOL_TYPE,
                "name": "web_search",
                "max_uses": web_searches,
            }
        )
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
        result = await agent.ainvoke(
            {"messages": [HumanMessage(content=brief_message(brief, submit.name))]},
            config={"recursion_limit": 4 * max_steps + 8},
        )
        if web and isinstance(result, dict):
            outcome.web_results = web_results_of(result.get("messages") or [])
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
    outcome.cost_usd = round(sum(c["costUsd"] for c in guard_mw.calls), 4) + (
        web_searches * web_search_usd if web else 0.0
    )
    if submitted:
        outcome.submission = dict(submitted)
        if outcome.status != "budget":
            outcome.status = "ok"
    elif outcome.status == "ok":
        outcome.status = "no_submission"
    return outcome
