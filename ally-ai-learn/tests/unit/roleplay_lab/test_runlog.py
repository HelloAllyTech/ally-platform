"""The run log a Lab session sends ally-be at the end."""

import json
import types
from datetime import datetime, timedelta, timezone

import httpx

from app.core.config import settings
from app.core.roleplay_lab import runlog
from app.core.roleplay_lab.runlog import (
    Transcript,
    build_run_log,
    fit_to_budget,
    send_run_log,
)

RUN_ID = "7c9e6679-7425-40de-944b-e07fc1f90ae7"
MANIFEST = types.SimpleNamespace(id="test-roleplay", code="LAB-999", version="1.2.0")
STARTED = datetime(2026, 12, 13, 10, 0, tzinfo=timezone.utc)


def _item(role, text, interrupted=False):
    return types.SimpleNamespace(
        item=types.SimpleNamespace(
            role=role, text_content=text, interrupted=interrupted
        )
    )


def _transcript():
    ticks = iter([1.5, 4.0, 9.25])
    transcript = Transcript(lambda: next(ticks))
    transcript.on_item_added(_item("system", "you are Priya"))
    transcript.on_item_added(_item("user", "  Hi, I'm here to listen.  "))
    transcript.on_item_added(_item("assistant", ""))
    transcript.on_item_added(_item("assistant", "Sorry, I... yeah.", True))
    transcript.on_item_added(types.SimpleNamespace(item=None))
    return transcript


def test_the_transcript_keeps_both_sides_and_nothing_else():
    assert _transcript().lines == [
        {
            "seq": 1,
            "t": 1.5,
            "speaker": "player",
            "text": "Hi, I'm here to listen.",
            "interrupted": False,
        },
        {
            "seq": 2,
            "t": 4.0,
            "speaker": "character",
            "text": "Sorry, I... yeah.",
            "interrupted": True,
        },
    ]


def test_the_transcript_counts_what_it_could_not_keep(monkeypatch):
    monkeypatch.setattr(runlog, "MAX_TRANSCRIPT_LINES", 1)
    transcript = Transcript(lambda: 0.0)
    for _ in range(3):
        transcript.on_item_added(_item("user", "hello"))
    assert len(transcript.lines) == 1 and transcript.dropped == 2


def _log(**overrides):
    fields = dict(
        room_name="lab-test-roleplay-1a2b",
        manifest=MANIFEST,
        language="en",
        started_at=STARTED,
        ended_at=STARTED + timedelta(seconds=312.44),
        end_reason="roleplay_lab_closed_user_initiated",
        transcript=_transcript(),
        activity=[
            {
                "type": "activity",
                "seq": 1,
                "t": 2.0,
                "agent": "Mind",
                "kind": "appraisal",
                "text": "Trust up",
                "data": {"trust": 0.4},
            }
        ],
        report={"skills": ["validation"]},
    )
    fields.update(overrides)
    return build_run_log(**fields)


def test_the_log_names_the_roleplay_its_version_and_how_the_run_ended():
    log = _log()
    assert log["roleplayId"] == "test-roleplay"
    assert log["roleplayCode"] == "LAB-999"
    assert log["roleplayVersion"] == "1.2.0"
    assert log["roomName"] == "lab-test-roleplay-1a2b"
    assert log["startedAt"] == "2026-12-13T10:00:00+00:00"
    assert log["durationS"] == 312.4
    assert log["endReason"] == "roleplay_lab_closed_user_initiated"
    assert [line["speaker"] for line in log["transcript"]] == ["player", "character"]
    # The packet type is the tab's business, not the record's.
    assert log["activity"] == [
        {
            "seq": 1,
            "t": 2.0,
            "agent": "Mind",
            "kind": "appraisal",
            "text": "Trust up",
            "data": {"trust": 0.4},
        }
    ]
    assert log["report"] == {"skills": ["validation"]}
    assert log["trimmed"] == {"transcriptLines": 0}


def _size(log):
    return len(json.dumps(log, ensure_ascii=False).encode("utf-8"))


def test_a_log_over_budget_loses_activity_data_first_then_the_oldest_entries():
    log = {
        "transcript": [{"seq": 1, "text": "hi"}],
        "activity": [
            {"seq": i, "text": f"step {i}", "data": {"blob": "x" * 400}}
            for i in range(1, 21)
        ],
        "trimmed": {"transcriptLines": 0},
    }
    fitted = fit_to_budget(log, budget=1_000)
    assert _size(fitted) <= 1_000
    assert all(entry["data"] == {} for entry in fitted["activity"])
    assert fitted["trimmed"]["activityData"] == 20
    # The newest entries are the ones kept.
    kept = [entry["seq"] for entry in fitted["activity"]]
    assert kept == list(range(21 - len(kept), 21))
    assert fitted["trimmed"]["activityEntries"] == 20 - len(kept)
    assert fitted["transcript"] == [{"seq": 1, "text": "hi"}]


def test_a_log_within_budget_is_untouched():
    log = _log()
    assert fit_to_budget(log) is log
    assert "activityData" not in log["trimmed"]


async def test_the_log_is_posted_to_the_run_with_the_service_key(monkeypatch):
    monkeypatch.setattr(settings, "CORE_SERVICE_BASE_URL", "http://be.test/")
    monkeypatch.setattr(settings, "CORE_SERVICE_API_KEY", "service-key")
    seen = []

    def handler(request):
        seen.append(request)
        return httpx.Response(201, json={"ok": True})

    stored = await send_run_log(
        RUN_ID, {"roomName": "lab-x"}, transport=httpx.MockTransport(handler)
    )

    assert stored is True
    (request,) = seen
    assert request.method == "POST"
    assert str(request.url) == f"http://be.test/api/v1/roleplay-lab/runs/{RUN_ID}/log"
    assert request.headers["x-api-key"] == "service-key"
    assert json.loads(request.content) == {"roomName": "lab-x"}


async def test_a_refused_or_failed_upload_returns_false_and_never_raises():
    refused = httpx.MockTransport(lambda request: httpx.Response(409))
    assert await send_run_log(RUN_ID, {}, transport=refused) is False

    def boom(request):
        raise httpx.ConnectError("down")

    assert await send_run_log(RUN_ID, {}, transport=httpx.MockTransport(boom)) is False


def test_the_transcript_counts_turns_even_past_its_cap(monkeypatch):
    monkeypatch.setattr(runlog, "MAX_TRANSCRIPT_LINES", 1)
    transcript = Transcript(lambda: 0.0)
    transcript.on_item_added(_item("user", "hello"))
    transcript.on_item_added(_item("assistant", "hi", interrupted=True))
    transcript.on_item_added(_item("user", "how are you?"))
    assert transcript.counts == {"player": 2, "character": 1, "interrupted": 1}


def test_percentiles_are_nearest_rank():
    assert runlog.percentile([], 95) is None
    assert runlog.percentile([3.0], 50) == 3.0
    values = [1.0, 2.0, 3.0, 4.0, 10.0]
    assert runlog.percentile(values, 50) == 3.0
    assert runlog.percentile(values, 95) == 10.0


def _signals(latencies=(1.2, 0.8, 3.1, 2.0)):
    from app.core.roleplay_lab.activity import ActivityLog

    log = ActivityLog(None, lambda coro, name: None, clock=lambda: 0.0)
    log.emit("mind", "appraisal", "Felt heard", ingredient="ING-005")
    log.emit("actor", "fallback", "Fallback", ingredient="ING-006")
    log.emit("mind", "state", "Starts guarded")
    log.signal("progress", {"secretsUnlocked": 1, "secretsTotal": 2})
    manifest = types.SimpleNamespace(
        budgets=types.SimpleNamespace(first_audio_p95_s=2.5),
        ingredients=["ING-005@1.1.0", "ING-006@1.1.0"],
    )
    return runlog.build_signals(
        manifest=manifest,
        transcript=_transcript(),
        log=log,
        latencies_s=list(latencies),
    )


def test_signals_sum_up_a_run_in_one_shape():
    signals = _signals()
    assert signals["v"] == runlog.SIGNALS_VERSION
    assert signals["turns"] == {"player": 1, "character": 1, "interrupted": 1}
    assert signals["replies"] == {
        "count": 4,
        "p50S": 1.2,
        "p95S": 3.1,
        "maxS": 3.1,
        "budgetS": 2.5,
        "overBudget": 1,
    }
    assert signals["ingredients"] == {
        "ING-005": {"appraisal": 1},
        "ING-006": {"fallback": 1},
    }
    assert signals["activity"] == {
        "mind.appraisal": 1,
        "actor.fallback": 1,
        "mind.state": 1,
    }
    assert signals["pins"] == ["ING-005@1.1.0", "ING-006@1.1.0"]
    assert signals["progress"] == {"secretsUnlocked": 1, "secretsTotal": 2}
    assert "behaviours" not in signals


def test_a_run_with_no_replies_still_has_signals():
    replies = _signals(latencies=())["replies"]
    assert replies == {
        "count": 0,
        "p50S": None,
        "p95S": None,
        "maxS": None,
        "budgetS": 2.5,
        "overBudget": 0,
    }


def test_signals_travel_with_the_log_and_are_never_cut():
    signals = _signals()
    log = _log(signals=signals)
    assert log["signals"] == signals
    fitted = fit_to_budget(
        {**log, "activity": [{"seq": 1, "data": {"x": "y" * 2_000}}]}, budget=1_500
    )
    assert fitted["signals"] == signals
    assert "signals" not in _log()
