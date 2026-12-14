"""Which jobs are Roleplay Lab jobs."""

import json
import types

import pytest

from app.core.roleplay_lab.dispatch import (
    ROLEPLAY_LAB_ROOM_PREFIX,
    lab_dispatch_for_job,
    parse_lab_dispatch,
)

LAB = json.dumps(
    {"kind": "roleplay_lab", "roleplayId": "priya-exam-anxiety", "language": "hi"}
)


def _job(room_name, job_metadata=None, room_metadata=None):
    return types.SimpleNamespace(
        metadata=job_metadata,
        room=types.SimpleNamespace(name=room_name, metadata=room_metadata),
    )


def test_a_lab_dispatch_is_parsed():
    dispatch = parse_lab_dispatch(LAB)
    assert dispatch.roleplay_id == "priya-exam-anxiety"
    assert dispatch.language == "hi"


RUN_ID = "7c9e6679-7425-40de-944b-e07fc1f90ae7"


def test_the_run_id_is_read_when_it_is_a_uuid():
    dispatch = parse_lab_dispatch(
        json.dumps(
            {
                "kind": "roleplay_lab",
                "roleplayId": "priya-exam-anxiety",
                "runId": RUN_ID.upper(),
            }
        )
    )
    assert dispatch.run_id == RUN_ID
    assert parse_lab_dispatch(LAB).run_id is None


@pytest.mark.parametrize("run_id", ["../../etc", "", 42, "not-a-uuid"])
def test_a_bad_run_id_is_dropped_and_the_job_stays_a_lab_job(run_id):
    dispatch = parse_lab_dispatch(
        json.dumps(
            {
                "kind": "roleplay_lab",
                "roleplayId": "priya-exam-anxiety",
                "runId": run_id,
            }
        )
    )
    assert dispatch is not None
    assert dispatch.run_id is None


def _with_voice(voice):
    return json.dumps(
        {"kind": "roleplay_lab", "roleplayId": "priya-exam-anxiety", "voice": voice}
    )


def test_the_voice_staff_chose_is_read():
    voice = {
        "id": "a1b2",
        "name": "Leda",
        "provider": "GOOGLE",
        "config": {"voice_name": "en-IN-Chirp3-HD-Leda", "languageCode": "en-IN"},
        "gender": "female",  # extra fields are ignored
    }
    dispatch = parse_lab_dispatch(_with_voice(voice))
    assert dispatch.voice.provider == "GOOGLE" and dispatch.voice.name == "Leda"
    assert dispatch.voice.config["voice_name"] == "en-IN-Chirp3-HD-Leda"
    assert parse_lab_dispatch(LAB).voice is None


@pytest.mark.parametrize(
    "voice",
    ["Leda", 42, ["google"], {"config": {}}, {"provider": ""}, {"provider": "x" * 41}],
)
def test_a_bad_voice_is_dropped_and_the_job_stays_a_lab_job(voice):
    dispatch = parse_lab_dispatch(_with_voice(voice))
    assert dispatch is not None and dispatch.voice is None


def test_language_defaults_to_english():
    dispatch = parse_lab_dispatch(
        json.dumps({"kind": "roleplay_lab", "roleplayId": "priya-exam-anxiety"})
    )
    assert dispatch.language == "en"


def test_extra_fields_are_ignored():
    dispatch = parse_lab_dispatch(
        json.dumps(
            {
                "kind": "roleplay_lab",
                "roleplayId": "priya-exam-anxiety",
                "environment": "dev",
            }
        )
    )
    assert dispatch is not None


@pytest.mark.parametrize(
    "raw",
    [
        None,
        "",
        "{}",
        "not json",
        "roleplay_lab",  # names the kind, is not JSON
        json.dumps(["roleplay_lab"]),
        json.dumps({"kind": "ally_guide", "note": "roleplay_lab"}),
        json.dumps({"kind": "roleplay_lab"}),
        json.dumps({"kind": "roleplay_lab", "roleplayId": ""}),
        json.dumps({"kind": "roleplay_lab", "roleplayId": "x" * 81}),
        # A scenario envelope never mentions the kind and is never parsed.
        json.dumps({"scenario": {"id": 7}, "conversationId": "c1"}),
    ],
)
def test_anything_else_is_not_a_lab_dispatch(raw):
    assert parse_lab_dispatch(raw) is None


def test_a_lab_room_with_a_lab_dispatch_is_a_lab_job():
    job = _job(f"{ROLEPLAY_LAB_ROOM_PREFIX}priya-exam-anxiety-1a2b", job_metadata=LAB)
    assert lab_dispatch_for_job(job).roleplay_id == "priya-exam-anxiety"


def test_room_metadata_is_the_fallback_when_the_job_carries_none():
    # Locally the worker auto-joins rooms with an empty job payload.
    job = _job("lab-priya-exam-anxiety-1a2b", job_metadata="", room_metadata=LAB)
    assert lab_dispatch_for_job(job) is not None


def test_a_lab_payload_in_any_other_room_is_not_a_lab_job():
    # A learner's scenario room can never be taken for a Lab session.
    assert lab_dispatch_for_job(_job("room-123", job_metadata=LAB)) is None
    assert lab_dispatch_for_job(_job("guide-abc", room_metadata=LAB)) is None


def test_a_lab_room_without_a_lab_payload_is_not_a_lab_job():
    assert lab_dispatch_for_job(_job("lab-x", job_metadata="{}")) is None


def test_a_job_without_a_room_is_not_a_lab_job():
    assert lab_dispatch_for_job(types.SimpleNamespace(metadata=LAB)) is None
