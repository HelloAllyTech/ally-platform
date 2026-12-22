"""The worker (chunk 10): takes one bug off ``bughunter.bugs`` at a time, according to
the mode, runs it through the same run path as the daily job, files its report and
moves the bug to its board status.

- off: starts nothing (and the daily job collects nothing).
- manual: starts bugs an admin queued (Start fix / Retry in the dashboard) and staff
  reports (source ``reported``).
- autonomous: starts queued bugs first, then staff reports, then the backlog, oldest
  first.

A staff report starts by itself as soon as it is filed (user, 2026-12-01). Every mode
keeps the caps: ``settings.daily_run_limit`` runs per day (default 10, user
2026-11-16) and the $15/day spend ledger. Past the run limit only staff reports still
start; past the spend cap nothing does. Bugs that wait keep the reason and start the
next day. The kill switch (`bug-hunter pause`) stops
the worker too. Output follows ``pr.output_mode`` (suggested_fix until the holdout
milestone, CONTEXT.md rule 8), whatever the mode.
"""

from __future__ import annotations

import re
import time
from dataclasses import dataclass
from datetime import datetime
from datetime import time as dtime
from datetime import timezone
from typing import Any, Callable, Sequence

from bug_hunter import spend
from bug_hunter.config import BugHunterConfig
from bug_hunter.queue.store import (
    ABANDON_MARGIN_S,
    REPORTED,
    Bug,
    BugQueue,
    SettingsStore,
    board_status,
)
from bug_hunter.reports.store import PrivateReportsRepo, Report, ReportStore
from bug_hunter.signals.base import Candidate
from bug_hunter.signals.dispatcher import (
    HUMAN_STATUSES,
    REPORT_DETAIL_FIELDS,
    RunOutcome,
)
from bug_hunter.signals.state import SignalState, is_enabled

APP_UNKNOWN = "app unknown: pick the app and press Start fix"


@dataclass
class WorkResult:
    action: str  # off | paused | idle | waiting | ran
    bug_id: int | None = None
    status: str | None = None
    reason: str | None = None
    cost_usd: float = 0.0


def day_start(now: datetime) -> datetime:
    """Midnight of the ledger's day (IST) as a UTC instant, for the run count."""
    local = now.astimezone(spend.ledger_tz())
    start = datetime.combine(local.date(), dtime.min, tzinfo=spend.ledger_tz())
    return start.astimezone(timezone.utc)


def work_once(
    config: BugHunterConfig,
    settings: SettingsStore,
    queue: BugQueue,
    reports: ReportStore,
    ledger: spend.Where,
    start_run: Callable[[Candidate], RunOutcome],
    state: SignalState | None = None,
    reports_repo: PrivateReportsRepo | None = None,
    now: datetime | None = None,
    open_pr: Callable[[Report], str] | None = None,
) -> WorkResult:
    now = now or datetime.now(timezone.utc)
    if open_pr is not None and (state is None or is_enabled(state)):
        do_actions(queue, reports, open_pr)
    # First, a bug whose worker died mid-run goes to Failed with the reason, so Retry
    # works; otherwise it would sit in In progress for ever. Cleanup, so in every mode.
    queue.fail_abandoned(
        lambda app: config.limits.run.wall_clock_s(app) + ABANDON_MARGIN_S, now=now
    )
    current = settings.get()
    if current.mode == "off":
        return WorkResult("off")
    if state is not None and not is_enabled(state):
        return WorkResult("paused")
    day = spend.day_of(now.isoformat())
    projected = spend.total_for(day, path=ledger) + config.limits.run.max_cost_usd
    if projected > spend.DAILY_CAP_USD:
        reason = f"waiting: daily spend cap (${spend.DAILY_CAP_USD:.0f})"
        queue.note_waiting(reason, current.mode)
        return WorkResult("waiting", reason=reason)
    limit_reason = None
    if queue.started_since(day_start(now)) >= current.daily_run_limit:
        # past the run limit a staff report still starts; the rest wait for tomorrow
        limit_reason = f"waiting: daily run limit ({current.daily_run_limit}) reached"
        queue.note_waiting(limit_reason, current.mode)
    bug = queue.claim(
        current.mode,
        now=now,
        apps=config.limits.signals.apps,
        reported_only=limit_reason is not None,
    )
    if bug is None:
        if limit_reason:
            return WorkResult("waiting", reason=limit_reason)
        return WorkResult("idle")
    assert bug.id is not None
    if not bug.app or bug.app not in config.limits.signals.apps:
        reason = APP_UNKNOWN if not bug.app else f"{bug.app} is not a rollout app"
        queue.finish(bug.id, "backlog", reason=reason)
        return WorkResult("ran", bug.id, "backlog", reason)
    candidate = bug.candidate()
    try:
        outcome = start_run(candidate)
    except Exception as exc:  # noqa: BLE001 - recorded on the bug, the loop goes on
        outcome = RunOutcome(
            "", "failed", 0.0, f"run failed: {type(exc).__name__}: {exc}"[:500]
        )
    if outcome.cost_usd:
        spend.record(
            outcome.cost_usd, "worker", f"{bug.source} {bug.signal_key}", path=ledger
        )
    report = Report(
        day=day,
        source=bug.source,
        app=bug.app,
        signal_key=bug.signal_key,
        status=outcome.status,
        title=bug.title,
        body_md=outcome.body_md,
        run_id=outcome.run_id or None,
        cost_usd=outcome.cost_usd,
        **{k: v for k, v in outcome.details.items() if k in REPORT_DETAIL_FIELDS},
    )
    if reports_repo is not None and outcome.status in HUMAN_STATUSES:
        report.private_issue = reports_repo.post(
            f"[{outcome.status}] {bug.app}: {bug.title}",
            outcome.body_md,
            ["bug-hunter", bug.source, bug.app, outcome.status],
        )
    saved = reports.add(report)
    status = board_status(outcome.status)
    reason = None
    if status == "failed":
        first_line = outcome.body_md.splitlines()[0][:300] if outcome.body_md else ""
        reason = (
            outcome.details.get("stop_reason")
            or first_line
            or f"run ended as {outcome.status}"
        )
    elif status == "done":
        reason = "no bug" if outcome.status == "closed_not_bug" else "duplicate"
    retry_fields: dict[str, Any] = {}
    if bug.source == REPORTED and outcome.status == "closed_not_bug":
        tried = tried_apps(bug)
        nxt = next_app(bug.app, tried, config.limits.signals.apps)
        if nxt:
            # a staff report is a person saying something broke, and a run reads one
            # app: look in the next likely app once before closing (user, 2026-12-21)
            status = "queued"
            reason = f"no bug found in {bug.app}: now looking in {nxt}"
            payload = dict(bug.payload)
            payload["tried_apps"] = tried
            retry_fields = {"app": nxt, "payload": payload}
        else:
            reason = "no bug (looked in " + ", ".join(tried) + ")"
    pr_url = real_pr_url(outcome.details.get("pr_url"))
    pr_fields: dict[str, Any] = {}
    if pr_url:
        # the strict gate opened a draft PR: it is still Bug Hunter's case until a
        # person merges it (In progress, as on the old board)
        status = "pr_open"
        pr_fields = {
            "pr_url": pr_url,
            "pr_number": pr_number(pr_url),
            "pr_opened_by": "agent",
        }
    elif status == "needs_you" and outcome.details.get("pr_gate_blockers"):
        reason = "asks you before a PR: " + "; ".join(
            outcome.details["pr_gate_blockers"]
        )
    elif status == "needs_you" and candidate.extra.get("human_reason"):
        reason = candidate.extra["human_reason"]
    queue.finish(
        bug.id,
        status,
        reason=reason[:500] if reason else None,
        run_id=outcome.run_id or None,
        report_id=saved.id,
        **pr_fields,
        **retry_fields,
    )
    return WorkResult("ran", bug.id, status, reason, outcome.cost_usd)


# Where a staff report goes next when its app shows no bug: the app on the other end of
# the call. A screen's error usually comes from ally-be; ally-be's AI features call
# ally-ai and ally-ai-learn, which are called from ally-be. Seen 2026-12-08..11: a
# roleplay-start crash filed against ally-ai-learn was in the web app, a Scribe field
# gap filed against ally-ai was in ally-be.
NEXT_APP = {
    "ally-web": "ally-be",
    "ally-mobile": "ally-be",
    "ally-ai": "ally-be",
    "ally-ai-learn": "ally-be",
    "ally-be": "ally-web",
}


def tried_apps(bug: Bug) -> list[str]:
    """The apps this bug has been looked for in, this run's app included."""
    tried = [a for a in bug.payload.get("tried_apps") or [] if isinstance(a, str)]
    if bug.app and bug.app not in tried:
        tried.append(bug.app)
    return tried


def next_app(app: str | None, tried: list[str], apps: Sequence[str]) -> str | None:
    """One more app to look in after "no bug", or None: a staff report is looked for in
    two apps at most ("No bug" stays a correct answer, CONTEXT.md rule 5)."""
    if len(tried) >= 2:
        return None
    nxt = NEXT_APP.get(app or "")
    return nxt if nxt and nxt in apps and nxt not in tried else None


def real_pr_url(url: Any) -> str | None:
    """A PR link, not the dry-run client's placeholder."""
    return url if isinstance(url, str) and "/pull/" in url else None


def pr_number(url: str) -> int | None:
    match = re.search(r"/pull/(\d+)", url)
    return int(match.group(1)) if match else None


def do_actions(
    queue: BugQueue,
    reports: ReportStore,
    open_pr: Callable[[Report], str],
) -> list[tuple[int, str, str]]:
    """Run what admins asked for (chunk 11): today, Open PR on a suggested fix.

    Each action ends done (the PR link) or failed (why), and the bug moves to
    In progress with its PR. Returns (action id, status, result) per action."""
    from bug_hunter.queue.actions import ActionRefused

    results = []
    for action in queue.pending_actions():
        bug = queue.get(action.bug_id)
        report = reports.get(bug.report_id) if bug and bug.report_id else None
        if action.kind != "open_pr" or bug is None or report is None:
            status, result = "failed", "no suggested fix to open a PR from"
        elif bug.pr_url:
            status, result = "done", bug.pr_url  # opened already: a no-op
        else:
            try:
                url = open_pr(report)
                status, result = "done", url
                queue.finish(
                    bug.id,
                    "pr_open",
                    reason=None,
                    pr_url=url,
                    pr_number=pr_number(url),
                    pr_opened_by="admin",
                )
            except ActionRefused as exc:
                status, result = "failed", str(exc)
            except Exception as exc:  # noqa: BLE001 - recorded on the action
                status, result = "failed", f"{type(exc).__name__}: {exc}"[:500]
        queue.finish_action(action.id, status, result)
        results.append((action.id, status, result))
    return results


def work_loop(
    once: Callable[[], WorkResult],
    interval_s: float = 30.0,
    max_iterations: int | None = None,
    sleep: Callable[[float], None] = time.sleep,
    log: Callable[[str], None] = print,
    code_changed: Callable[[], bool] | None = None,
) -> None:
    """Run ``once`` forever (or ``max_iterations`` times). A run that finished goes
    straight to the next bug; otherwise wait ``interval_s``.

    ``code_changed`` is asked between bugs, never during one: when the checkout has
    moved on (the daily job pulls master), the loop returns so the service manager
    starts the worker again on the new code, without cutting a paid run short."""
    n = 0
    while max_iterations is None or n < max_iterations:
        n += 1
        if code_changed is not None and code_changed():
            log("new code in the checkout: stopping to restart on it")
            return
        try:
            result = once()
        except Exception as exc:  # noqa: BLE001 - one bad iteration never stops it
            log(f"worker error: {type(exc).__name__}: {exc}")
            sleep(interval_s)
            continue
        if result.action == "ran":
            log(f"bug {result.bug_id} -> {result.status} (${result.cost_usd:.2f})")
            continue
        if result.action == "waiting":
            log(result.reason or "waiting")
        sleep(interval_s)
