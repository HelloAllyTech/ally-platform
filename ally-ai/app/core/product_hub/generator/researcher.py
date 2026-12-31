"""The researcher subagent: the Hub's answer graph, once per theme, side by side.

    plan --Send(theme)--> research_one (parallel) --> report

There is no research loop here (13g G5). Each theme is one run of the same answer
graph Home questions run (`product_hub.hub_agent.answer_graph`), given this run's
guard, the run token's read tools only, the researcher role and `submit_findings`.
This module is the adapter around it: which themes to research, then what code keeps.
Code keeps a finding only when its `ref` came back from a gateway tool in this run,
and its quote only when the tool's text holds it word for word (rule 5). Findings
become signals with the tool's source (`signals.TOOL_SOURCES`).
"""

from __future__ import annotations

import time
from datetime import datetime, timezone
from typing import Any, Dict, List

from langchain_core.messages import AIMessage
from langgraph.graph import END, START, StateGraph
from langgraph.types import Send

from app.core.agent_parts.researcher import SubmitSpec, ToolSpec
from app.core.product_hub.generator.decisions import BUG_HELD
from app.core.product_hub.generator.runtime import HubRun
from app.core.product_hub.generator.signals import (
    CONTEXT_TOOLS,
    LIBRARY_TOOL,
    LOOKUP_TOOL,
    NEVER_MODEL_TOOLS,
    TOOL_SOURCES,
    bar_counts,
    keys_named,
    meets_bar,
    quote_in,
)
from app.core.product_hub.generator.state import SubagentState
from app.core.product_hub.hub_agent import AnswerJob, answer_graph, tool_specs

MAX_STEPS = 5
#: Themes researched per call, best first (the agent picks; code holds the line).
MAX_THEMES = 8

SUBMIT = SubmitSpec(
    name="submit_findings",
    description=(
        "Submit once: the findings that bear on this theme. Each names the exact ref "
        "a tool returned and quotes the tool's own words. No findings is a fine answer."
    ),
    input_schema={
        "type": "object",
        "properties": {
            "findings": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "ref": {"type": "string"},
                        "quote": {"type": "string"},
                        "bears": {
                            "type": "string",
                            "enum": ["confirms", "sharpens", "contradicts"],
                        },
                    },
                    "required": ["ref", "quote", "bears"],
                },
            }
        },
        "required": ["findings"],
    },
)


def read_tools(run: HubRun) -> List[ToolSpec]:
    """The token's read tools, never `submit_drafts` (rule 2: allowlisted in code by
    ally-be's token; this keeps the write off every model's tool list). What Ally
    already has is `lookup.py`'s to read: it is no evidence for a theme."""
    hidden = {*NEVER_MODEL_TOOLS, LOOKUP_TOOL, LIBRARY_TOOL}
    return tool_specs([t for t in run.request.tools if t.name not in hidden])


def research_job(run: HubRun) -> AnswerJob:
    """The answer graph's job for one theme: this run's guard and read tools (through
    `run.call_tool`, which records what each tool returned), `submit_findings`."""
    return AnswerJob(
        guard=run.guard,
        role_name="researcher",
        role=run.roles["researcher"],
        tools=read_tools(run),
        call_tool=run.call_tool,
        submit=SUBMIT,
        max_steps=MAX_STEPS,
        require_tool=False,
        clean=lambda s: s if isinstance(s, dict) else None,
    )


def build_researcher_graph(run: HubRun):
    req = run.request
    note_ids = {n.id for n in req.notes}

    def plan(state: SubagentState):
        themes = state.get("themes") or {}
        asked = state["messages"][-1].content if state.get("messages") else ""
        # Every theme may be researched: a theme below the bar can reach it with what
        # the tools find (that is how bug findings, UX signals and issues count). Over
        # the bar first, then the closest to it.
        # A theme held as a bug (decisions.py) is Bug Hunter's: never researched.
        eligible = sorted(
            (k for k in themes if not themes[k].get("heldAsBug")),
            key=lambda k: (
                not themes[k].get("meetsBar"),
                -((themes[k].get("counts") or {}).get("signals") or 0),
                k,
            ),
        )
        keys = keys_named(str(asked), eligible) or eligible
        keys = keys[:MAX_THEMES]
        if not keys or not read_tools(run):
            return [Send("report", {"key": ""})]
        return [Send("research_one", {"key": k, "themes": themes}) for k in keys]

    async def research_one(state: SubagentState) -> Dict[str, Any]:
        key = state["key"]
        theme = (state.get("themes") or {})[key]
        started = time.monotonic()
        quotes = [s.get("quote") for s in theme["signals"].values() if s.get("quote")][
            :6
        ]
        asked = {
            "steps": [],
            "questions": [
                "What evidence confirms, sharpens or contradicts this problem: "
                f"{theme['title']}: {theme['problem']}",
                "Which Opportunities or past work are close to it?",
            ],
            "frame": "What the team's notes say:\n"
            + "\n".join(f"- {q}" for q in quotes),
        }
        # A theme that times out (the graph's node timeout) or errors is one failed
        # theme, not a failed run.
        try:
            out = await answer_graph().ainvoke(
                asked,
                {"run_name": f"product_hub_researcher:{key}"},
                context=research_job(run),
            )
        except Exception as e:  # noqa: BLE001
            out = {"outcome": "failed", "steps": [{"error": type(e).__name__}]}
        outcome = out.get("outcome") or "failed"
        step = (out.get("steps") or [{}])[-1]
        if outcome == "budget":
            run.stopped_for_budget = True
        else:
            run.researched.add(key)
        kept: List[Dict[str, Any]] = []
        have = set(theme["refs"])
        now = datetime.now(timezone.utc).isoformat()
        for f in (out.get("answer") or {}).get("findings") or []:
            ref = str((f or {}).get("ref") or "")
            tool = run.returned_refs.get(ref)
            if not tool or ref in have or tool in CONTEXT_TOOLS:
                # Not returned by a tool in this run, already cited, or context only.
                continue
            quote = str(f.get("quote") or "")
            nid = ref.split(":", 1)[1] if ref.startswith("note:") else None
            kept.append(
                {
                    "ref": ref,
                    "source": run.tool_sources.get(tool)
                    or TOOL_SOURCES.get(tool, tool),
                    "sourceRef": ref,
                    "noteId": nid if nid in note_ids else None,
                    "seenAt": run.returned_seen.get(ref) or now,
                    "quote": quote[:280] if quote_in(quote, run.tool_texts) else None,
                    "text": quote[:600],
                    "bears": f.get("bears"),
                    "tool": tool,
                }
            )
            have.add(ref)
        run.step(
            f"research:{key}",
            outcome,
            started,
            cost_usd=step.get("cost_usd") or 0.0,
            model=step.get("model"),
            kept=len(kept),
            error=step.get("error"),
        )
        return {"findings": {key: kept}}

    def rebar(state: SubagentState) -> Dict[str, Dict[str, Any]]:
        """Each researched theme's bar again, with what research kept (code, rule 3).
        Evidence that contradicts a theme never counts toward it."""
        themes = state.get("themes") or {}
        out: Dict[str, Dict[str, Any]] = {}
        for key, kept in (state.get("findings") or {}).items():
            theme = themes.get(key)
            if not theme or not kept:
                continue
            sigs = list(theme["signals"].values()) + [
                f for f in kept if f.get("bears") != "contradicts"
            ]
            missing = (
                BUG_HELD
                if theme.get("heldAsBug")
                else meets_bar(sigs, req.evidence_bar)
            )
            out[key] = {
                **theme,
                "counts": bar_counts(sigs),
                "meetsBar": missing is None,
                "missing": missing,
                **(
                    {"liftedByResearch": True}
                    if missing is None and not theme.get("meetsBar")
                    else {}
                ),
            }
        return out

    def report(state: SubagentState) -> Dict[str, Any]:
        findings = state.get("findings") or {}
        rebarred = rebar(state)
        if not read_tools(run):
            text = "No read tools in this run: research skipped."
        elif not findings:
            text = "Nothing researched (no theme was named)."
        else:
            text = "Research done:\n" + "\n".join(
                f"- {k}: {len(v)} new signal{'s' if len(v) != 1 else ''}"
                + (
                    f" ({sum(1 for s in v if s.get('bears') == 'contradicts')} "
                    "contradict it)"
                    if any(s.get("bears") == "contradicts" for s in v)
                    else ""
                )
                + (
                    (
                        "; now meets the bar"
                        if rebarred[k]["meetsBar"]
                        else f"; still below the bar: {rebarred[k]['missing']}"
                    )
                    if k in rebarred
                    else ""
                )
                for k, v in findings.items()
            )
        if run.stopped_for_budget:
            text += "\nThe run's budget is spent: finish now."
        out: Dict[str, Any] = {"messages": [AIMessage(content=text)]}
        if rebarred:
            out["themes"] = rebarred
        return out

    g = StateGraph(SubagentState)
    g.add_node("research_one", research_one)
    g.add_node("report", report)
    g.add_conditional_edges(START, plan, ["research_one", "report"])
    g.add_edge("research_one", "report")
    g.add_edge("report", END)
    return g.compile(name="product_hub_researcher")
