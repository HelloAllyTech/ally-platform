"""Escalation report in the artefact folder (GitHub issue arrives in chunk 06):
the §13 header and root cause, why the agent stopped, what it ruled out."""

from __future__ import annotations

import json
from typing import Any

from bug_hunter.graph.budget import with_clock
from bug_hunter.graph.deps import GraphDeps
from bug_hunter.graph.output import escalation_issue
from bug_hunter.graph.state import BugState


def escalation_markdown(state: BugState, scratchpad_text: str) -> str:
    f = state.finding
    title = f.title if f else f"{state.signal.source} {state.signal.ref}"
    lines = [
        f"## Bug\n{title} · app: {state.app} · severity: "
        f"{f.severity if f else 'unknown'} · source: {state.signal.source} "
        f"{state.signal.ref} · confidence: {state.confidence or 'unknown'}",
        "",
        "## Root cause",
        state.root_cause or "(not established)",
        "",
        "## Why the agent stopped",
        state.stop_reason or "(no reason recorded)",
    ]
    if f:
        lines += ["", "## Evidence"] + [f"- {e}" for e in f.evidence]
        lines += ["", "## Suspected files"] + [f"- `{p}`" for p in f.suspected_files]
    if state.repro:
        r = state.repro
        lines += [
            "",
            "## Reproduction attempt",
            f"Test: `{r.test_path}::{r.test_name}` · failure kind: {r.failure_kind} "
            f"· right reason: {r.fails_for_the_right_reason}",
            f"Judgement: {r.judgement}",
            "",
            "```",
            r.failing_output_excerpt[-1500:],
            "```",
        ]
    lines += [
        "",
        "## Ruled out / notes (scratchpad)",
        "",
        scratchpad_text.strip()[-4000:],
    ]
    lines += [
        "",
        "## Budget",
        f"tokens {state.budget_used.tokens} · ${state.budget_used.cost_usd:.3f} · "
        f"{state.budget_used.wall_clock_s:.0f}s",
    ]
    return "\n".join(lines) + "\n"


def make_escalate_node(deps: GraphDeps):
    def escalate(state: BugState) -> dict[str, Any]:
        budget = with_clock(state.budget_used, state.started_at)
        state = state.model_copy(update={"budget_used": budget})
        md = escalation_markdown(state, deps.scratchpad.read())
        path = deps.write_artefact("escalation.md", md)
        deps.write_artefact(
            "escalation.json",
            json.dumps(state.model_dump(exclude={"artefacts"}), indent=1, default=str),
        )
        artefacts = dict(state.artefacts)
        artefacts["escalation"] = str(path)
        # A fix that already passed verify (the failing test passes, no new failures,
        # lint and typecheck clean) is kept on the report even when the run stops on a
        # cap before review (user, 2026-12-11): bug 62's tested one-line fix was lost
        # when ally-web's wall clock ran out between verify and review.
        if state.patch is not None and state.verification is not None:
            if state.verification.passed:
                try:
                    diff = open(state.patch.diff_path, encoding="utf-8").read()
                except OSError:
                    diff = ""
                if diff.strip():
                    artefacts["verified_patch"] = str(
                        deps.write_artefact("verified-fix.patch", diff)
                    )
                    deps.scratchpad.append_note(
                        "escalate: kept the verified fix (verified-fix.patch), "
                        "not reviewed"
                    )
        # Any other change the fix left in the worktree is kept too, under a name that
        # says it is unverified (user, 2026-12-22): bug 124's fix gave up on an
        # out-of-memory crash and its code was lost, so nobody could see what looped.
        # Never read back as a fix: only verified-fix.patch is reused.
        if "verified_patch" not in artefacts and deps.git is not None:
            try:
                left = deps.git.diff(deps.worktree)
            except Exception:  # noqa: BLE001 - the report must still be written
                left = ""
            if left.strip():
                artefacts["unverified_patch"] = str(
                    deps.write_artefact("unverified-fix.patch", left)
                )
                deps.scratchpad.append_note(
                    "escalate: kept the fix's unverified changes (unverified-fix.patch)"
                )
        update: dict[str, Any] = {
            "status": "escalated",
            "artefacts": artefacts,
            "budget_used": budget,
        }
        # GitHub issue labelled bug-hunter (dry-run writes escalation-issue.md)
        try:
            title, body = escalation_issue(state, deps.scratchpad.read())
            issue = deps.github_client().create_or_update_issue(
                title, body, ["bug-hunter"], state.escalation_url
            )
            update["escalation_url"] = issue.url
        except (
            Exception
        ) as exc:  # noqa: BLE001 - the artefact is the record; never fail here
            deps.scratchpad.append_note(f"escalate: issue not created: {exc}")
        return update

    return escalate
