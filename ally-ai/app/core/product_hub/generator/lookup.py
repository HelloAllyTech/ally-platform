"""What Ally already has, looked up just before a theme is drafted (12-23).

    draft_one: look_up(theme) -> drafter -> reviewer

One short run of the shared answer graph per theme, given only the codebase tool (the
product catalogue, the code, the developer wiki, pull requests merged lately). It runs
here, not in the researcher, because a liked card is drafted in a run of its own that
does no research (piece 9).

What it finds becomes signals of source `codebase` the draft can cite. They are
context: `signals.CONTEXT_SOURCES` keeps them out of the evidence bar and out of "new
evidence" for a rejected theme. Code keeps a fact only when its ref came back from the
tool in this run and its quote is the tool's own words (rule 5). A lookup that fails,
finds nothing or can't be afforded never stops the draft.
"""

from __future__ import annotations

import time
from datetime import datetime, timezone
from typing import Any, Dict, List

from app.core.agent_parts.researcher import SubmitSpec
from app.core.product_hub.generator import prompts
from app.core.product_hub.generator.runtime import HubRun
from app.core.product_hub.generator.signals import LOOKUP_TOOL, quote_in
from app.core.product_hub.hub_agent import AnswerJob, answer_graph, tool_specs

SOURCE = "codebase"
MAX_STEPS = 8
MAX_FACTS = 8
QUOTE_CHARS = 400
#: Below this the money goes to the draft itself.
MIN_USD = 0.15
#: ally-be's cap on a draft's signals (GENERATOR_LIMITS.SIGNALS_MAX): facts take only
#: the room the evidence leaves.
SIGNALS_MAX = 60

SUBMIT = SubmitSpec(
    name="submit_facts",
    description=(
        "Submit once: what Ally already has that bears on this problem, most telling "
        "first. Each fact names the exact ref the tool returned and quotes the tool's "
        "own words. No facts is a fine answer."
    ),
    input_schema={
        "type": "object",
        "properties": {
            "facts": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "ref": {"type": "string"},
                        "quote": {"type": "string"},
                    },
                    "required": ["ref", "quote"],
                },
            }
        },
        "required": ["facts"],
    },
)


async def look_up(
    run: HubRun, key: str, theme: Dict[str, Any], signals: Dict[str, Dict[str, Any]]
) -> Dict[str, Dict[str, Any]]:
    """ref -> signal: what the product, code and docs say, or {}."""
    tools = [t for t in run.request.tools if t.name == LOOKUP_TOOL]
    room = min(MAX_FACTS, SIGNALS_MAX - len(signals))
    if not tools or room <= 0 or run.guard.remaining_usd < MIN_USD:
        return {}
    started = time.monotonic()
    quotes = [s.get("quote") for s in signals.values() if s.get("quote")][:4]
    job = AnswerJob(
        guard=run.guard,
        role_name="researcher",
        role=run.roles["researcher"].model_copy(
            update={"system": prompts.LOOKUP_SYSTEM}
        ),
        tools=tool_specs(tools),
        call_tool=run.call_tool,
        submit=SUBMIT,
        max_steps=MAX_STEPS,
        require_tool=False,
        clean=lambda s: s if isinstance(s, dict) else None,
    )
    try:
        out = await answer_graph().ainvoke(
            {
                "steps": [],
                "questions": [
                    "What can people already do in Ally about this problem, on "
                    "which screen, and what can they still not do: "
                    f"{theme['title']}: {theme['problem']}",
                    "Does the product limit this on purpose (a rule, a setting, a "
                    "role, a stated reason)?",
                    "Which parts of the product would a change here touch?",
                ],
                "frame": "What the team's signals say:\n"
                + "\n".join(f"- {q}" for q in quotes),
            },
            {"run_name": f"product_hub_lookup:{key}"},
            context=job,
        )
    except Exception as e:  # noqa: BLE001 - never a reason to lose the draft
        out = {"outcome": "failed", "steps": [{"error": type(e).__name__}]}
    now = datetime.now(timezone.utc).isoformat()
    facts: List[Dict[str, Any]] = []
    have = set(signals)
    for f in (out.get("answer") or {}).get("facts") or []:
        f = f if isinstance(f, dict) else {}
        ref = str(f.get("ref") or "")
        quote = str(f.get("quote") or "").strip()[:QUOTE_CHARS]
        if (
            ref in have
            or run.returned_refs.get(ref) != LOOKUP_TOOL
            or not quote_in(quote, run.tool_texts)
        ):
            continue
        have.add(ref)
        facts.append(
            {
                "ref": ref,
                "source": SOURCE,
                "sourceRef": ref,
                "noteId": None,
                "seenAt": run.returned_seen.get(ref) or now,
                "quote": quote,
                "text": quote,
                "tool": LOOKUP_TOOL,
            }
        )
        if len(facts) >= room:
            break
    step = (out.get("steps") or [{}])[-1]
    run.step(
        f"lookup:{key}",
        out.get("outcome") or "failed",
        started,
        cost_usd=step.get("cost_usd") or 0.0,
        model=step.get("model"),
        kept=len(facts),
        error=step.get("error"),
    )
    return {f["ref"]: f for f in facts}
