"""The PR gate (chunk 11, CONTEXT.md rule 8): whether a run opens a draft PR on its own
in ``pr.output_mode: auto``.

PR by default (user, 2026-12-21): a fix that passed verify opens a draft PR, and Needs
you is only for what needs a person's input. So the gate has two lists:

- **blockers** (the run asks a person instead): no working fix (the failing test still
  fails, or verify is not green), a reviewer counterexample still open or disputed, a
  security finding (never a public PR), or the day's PR cap reached;
- **concerns** (the PR still opens, with them at the top of its body under "Needs a
  careful look"): the review did not approve, confidence below ``pr.min_confidence``,
  risk above low, a diff over ``max_fix_lines_changed``, or a run that stopped on a
  cap after verify.

Human-only areas never reach this gate: the risk gate escalates them first. Merge and
Release stay a person's click; the PR is a draft.
"""

from __future__ import annotations

from dataclasses import dataclass, field

from bug_hunter.graph.state import BugState

# Counterexamples the fix has not answered: kept by the reviewer, or still failing.
_OPEN_COUNTEREXAMPLE = ("kept", "failed")
# Findings that never become a public PR, from either path (CONTEXT.md rule 8).
_NEVER_PUBLIC = ("security",)
_RANK = {"low": 0, "medium": 1, "high": 2}


@dataclass
class Gate:
    blockers: list[str] = field(default_factory=list)
    concerns: list[str] = field(default_factory=list)


def has_working_fix(state: BugState) -> bool:
    """A patch whose failing test now passes and whose verify is green."""
    v = state.verification
    return state.patch is not None and v is not None and v.passed


def pr_gate(
    state: BugState,
    *,
    max_lines: int,
    max_prs_per_day: int,
    prs_today: int,
    min_confidence: str = "medium",
) -> Gate:
    g = Gate()
    v = state.verification
    if v is None or not v.repro_passes:
        g.blockers.append("the failing test does not pass with the fix")
    elif not (v.app_tests_pass and v.lint_pass and v.typecheck_pass):
        g.blockers.append("verify is not green (tests, lint or typecheck)")
    if state.disputed or any(
        c.status in _OPEN_COUNTEREXAMPLE for c in state.counterexamples
    ):
        g.blockers.append("a reviewer counterexample is still open")
    if state.finding is not None and state.finding.category in _NEVER_PUBLIC:
        g.blockers.append("security findings never become public PRs")
    if prs_today >= max_prs_per_day:
        g.blockers.append(
            f"{prs_today} PRs already opened today (cap {max_prs_per_day})"
        )

    if state.review is None or state.review.verdict != "approve":
        issues = "; ".join(state.review.issues) if state.review else ""
        g.concerns.append(
            "the review did not approve" + (f": {issues}" if issues else "")
        )
    if _RANK.get(state.confidence or "", -1) < _RANK[min_confidence]:
        g.concerns.append(f"confidence is {state.confidence or 'unknown'}")
    if state.risk_level not in ("low", None):
        g.concerns.append(f"risk is {state.risk_level}")
    if state.patch is not None and state.patch.lines_changed > max_lines:
        g.concerns.append(
            f"the diff is {state.patch.lines_changed} lines (over {max_lines})"
        )
    return g
