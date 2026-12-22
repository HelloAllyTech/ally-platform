"""Chunk 08: production error signatures from a recorded Logs Insights response."""

from __future__ import annotations

import json
from datetime import datetime, timezone

from bug_hunter.queue.auto_retry import retryable
from bug_hunter.signals import error_logs
from bug_hunter.signals.runner import human_only_outcome
from bug_hunter.signals.state import InMemoryState
from tests.signal_fakes import FIXTURES

NOW = datetime(2026, 11, 15, 8, 0, tzinfo=timezone.utc)
GROUPS = {"ally-ai": ["/ally/prod/ally-ai"]}


class FixtureLogs:
    def __init__(self):
        self.data = json.loads((FIXTURES / "cloudwatch.json").read_text())
        self.queries = []

    def query(self, log_group, query, start, end):
        self.queries.append((log_group, start, end))
        return self.data.get(log_group, [])


def test_signatures_group_by_shape_and_scrub() -> None:
    a = error_logs.signature(
        "[2026-11-15T06:54:32+0000] [ERROR] [app.x] [d.py:640] [TraceID:2db2] - "
        "failed for user jane.doe@example.com: 503"
    )
    b = error_logs.signature(
        "[2026-11-15T07:01:00+0000] [ERROR] [app.x] [d.py:640] [TraceID:9f9f] - "
        "failed for user bob@example.com: 503"
    )
    assert a == b and "example.com" not in a


def test_new_signatures_with_app_frames_become_signals() -> None:
    cands, updates = error_logs.collect(
        FixtureLogs(), InMemoryState(), GROUPS, ["ally-ai"], now=NOW
    )
    titles = [c.title for c in cands]
    assert len(cands) == 2  # the two dispatch rows merge; httpx has no app frame
    dispatch = next(c for c in cands if "dispatch" in c.summary)
    assert dispatch.extra == {"count": 15, "mean_7d": 0.0, "new": True}
    assert dispatch.reported_by == "monitoring" and dispatch.key.startswith(
        "log:ally-ai:"
    )
    assert "example.com" not in dispatch.summary
    assert all("httpx" not in t for t in titles)
    assert "error_logs:baseline:ally-ai" in updates


def test_known_signature_only_returns_when_it_spikes() -> None:
    sig = error_logs.signature(
        "[2026-11-15T06:30:32+0000] [ERROR] [app.core.text_generations."
        "openai_text_generation_service] [openai_text_generation_service.py:210] "
        "[TraceID:N/A] - timeout after 30s"
    )
    dispatch_sig = error_logs.signature(
        "[2026-11-15T06:54:32+0000] [ERROR] [app.core.llm.dispatch] [dispatch.py:640] "
        "[TraceID:x] - Gemini call failed for user a@b.co: 503"
    )
    week = {f"2026-11-{d:02d}": 2 for d in range(8, 15)}
    state = InMemoryState(
        {"error_logs:baseline:ally-ai": {sig: dict(week), dispatch_sig: dict(week)}}
    )
    cands, _ = error_logs.collect(FixtureLogs(), state, GROUPS, ["ally-ai"], now=NOW)
    # timeout: 2 today vs 2/day -> quiet; dispatch: 15 today vs 2/day -> spiking
    assert len(cands) == 1 and cands[0].extra["new"] is False
    assert cands[0].title.startswith("spiking")


def test_apps_without_log_groups_are_skipped() -> None:
    logs = FixtureLogs()
    cands, _ = error_logs.collect(logs, InMemoryState(), {}, ["ally-ai"], now=NOW)
    assert cands == [] and logs.queries == []


# the line that went unnoticed from 2026-12-14: coloured, no stack frame
REFUSED = (
    "\x1b[31merror\x1b[39m: [2026-11-15T0{h}:01:18.849Z][3f1c2a9e-0b1d-4c55-9a77-"
    "0d2f6b8e1a{h}{h}][ProductUpdatePipelineService] [PRODUCT-UPDATES] Pipeline pass "
    "failed: GitHub returned 401 for https://api.github.com/repos/o/r/contents/"
    "CHANGELOG.md \u2014 the configured changelog token is rejected, expired or "
    "rate-limited."
)


class Lines:
    def __init__(self, *messages):
        self.rows = [{"@message": m, "count": "1"} for m in messages]

    def query(self, log_group, query, start, end):
        return self.rows


def _collect(*messages, state=None, now=NOW):
    return error_logs.collect(
        Lines(*messages),
        state or InMemoryState(),
        {"ally-be": ["/ally/prod/ally-be"]},
        ["ally-be"],
        now=now,
    )[0]


def test_a_refused_credential_without_a_frame_goes_to_a_person() -> None:
    (cand,) = _collect(*[REFUSED.format(h=h) for h in range(1, 5)])
    assert cand.extra["count"] == 4 and cand.extra["human_only"] is True
    assert cand.severity_hint == "high" and "ProductUpdatePipeline" in cand.summary
    outcome = human_only_outcome(cand)
    assert outcome.status == "escalated" and outcome.cost_usd == 0.0
    assert "crisis" not in outcome.body_md
    assert not retryable({"body_md": outcome.body_md})


def test_it_comes_back_weekly_while_it_keeps_happening() -> None:
    lines = [REFUSED.format(h=h) for h in range(1, 5)]
    today = _collect(*lines)[0].key
    assert _collect(*lines, now=NOW.replace(day=16))[0].key != today
    assert _collect(*lines)[0].key == today


def test_one_offs_sign_ins_and_non_errors_are_left_alone() -> None:
    line = REFUSED.format(h=1)
    assert _collect(line, line) == []  # under the minimum
    assert _collect(*["error: [t][Auth] Invalid token: jwt expired"] * 9) == []
    assert _collect(*["warn: [t][X] the API key is invalid"] * 9) == []
    assert _collect(*["error: [t][X] request timed out after 30s"] * 9) == []
