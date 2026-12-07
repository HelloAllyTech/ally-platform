"""The paid half of the verdict reviewer: Gemini (role ``verdict_judge``) with read-only
tools over a sparse checkout of the run's commit, the same way the commit sweep's
falsifier reads code. The free half (what to do with a judgement) is ``judge.py``."""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Any, Callable

from langchain_core.tools import StructuredTool

from bug_hunter.graph.loop import LoopState, ToolLoop, initial_messages, run_loop
from bug_hunter.graph.prompts import load_prompt
from bug_hunter.graph.state import Budget
from bug_hunter.graph.tools import outline_first_read_tools
from bug_hunter.queue.judge import MAX_TURNS, Judgement, SubmitJudgement, prompt_values

log = logging.getLogger(__name__)

READ_TOOLS = ("read_file", "grep", "glob", "list_dir")


def _noop(**_: Any) -> str:
    return "ok"


def model_name(config) -> str:
    return config.model_for("verdict_judge").model


def ref_for(report: dict[str, Any], run_ref: Callable[[str], str | None], head: str):
    """The commit Bug Hunter read: its run's ref, else master's head (an escalation
    without a kept run)."""
    ref = run_ref(report.get("run_id") or "") if report.get("run_id") else None
    return ref or head


def make_judge(
    config,
    wt,
    run_ref: Callable[[str], str | None],
    head: str,
    artefacts_dir: Path,
    model=None,
):
    """A ``judge(report, bug) -> Judgement | None`` that checks out the run's commit in
    the shared sparse worktree ``wt`` and runs the tool loop. ``model`` replaces the
    configured one (tests)."""
    from bug_hunter.signals.sweep_models import sweep_deps

    prompt = load_prompt(config, "verdict_judge")
    spec = config.model_for("verdict_judge")

    def judge(report: dict[str, Any], bug: dict[str, Any]) -> Judgement | None:
        app = report["app"]
        sha = ref_for(report, run_ref, head)
        root = wt.checkout(sha, config.app(app).path)
        deps = sweep_deps(config, app, root, sha, "", artefacts_dir)
        if model is not None:
            deps.models["verdict_judge"] = model
        values = prompt_values(report, bug)
        values["context"] = deps.app_context.render() if deps.app_context else ""
        system = prompt.render(**{k: values[k] for k in prompt.inputs})
        tools = [t for t in outline_first_read_tools(deps) if t.name in READ_TOOLS]
        loop = ToolLoop(
            config=config,
            node="verdict_judge",
            model=deps.model("verdict_judge"),
            spec=spec,
            tools=tools,
            finish_tools=[
                StructuredTool.from_function(
                    func=_noop,
                    name="submit_verdict",
                    description=SubmitJudgement.__doc__ or "",
                    args_schema=SubmitJudgement,
                )
            ],
            scratchpad=deps.scratchpad,
            counter=deps.counter,
            max_turns=MAX_TURNS,
        )
        initial: LoopState = {
            "messages": initial_messages(
                system,
                "Read the code, judge Bug Hunter's report, then finish with "
                "submit_verdict.",
            ),
            "turns": 0,
            "result": None,
            "loop_stop": None,
            "budget_used": Budget(),
            "started_at": "",
            "app": app,
            "node": "verdict_judge",
        }
        out = run_loop(loop.build(), initial, None, None, max_turns=MAX_TURNS)
        used: Budget = out["budget_used"]
        result = out.get("result")
        if not result or result["tool"] != "submit_verdict":
            log.warning(
                "report %s: no verdict (%s), $%.2f",
                report["id"],
                out.get("loop_stop"),
                used.cost_usd,
            )
            judge.last_cost = used.cost_usd  # type: ignore[attr-defined]
            return None
        a = result["args"]
        return Judgement(
            diagnosis=a["diagnosis"],
            fix=a["fix"],
            confidence=a["confidence"],
            reason=a["reason"],
            checked=list(a.get("checked") or []),
            cost_usd=used.cost_usd,
            model=spec.model,
        )

    judge.last_cost = 0.0  # type: ignore[attr-defined]
    return judge
