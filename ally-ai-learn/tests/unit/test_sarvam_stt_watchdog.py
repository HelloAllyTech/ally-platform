"""The Sarvam STT watchdog must not reconnect while the learner is mid-sentence.

Sarvam sends no interim results: between START_SPEECH and END_SPEECH there are
no events at all. A 15s watchdog fired mid-utterance, the reconnect dropped the
unflushed audio, and the transcript kept only the later part (2026-12-04).
"""

from app.stt.sarvam import SARVAM_STALE_THRESHOLD_S, _should_force_reconnect

NOW = 1000.0


def test_a_learner_talking_for_20s_is_not_cut_off():
    # START_SPEECH 20s ago, audio still flowing, no event since.
    assert not _should_force_reconnect(NOW, NOW - 20, NOW, speaking=True)


def test_a_zombie_stream_after_end_of_speech_is_still_caught():
    # The case the watchdog exists for: audio flowing, no events, not speaking.
    assert _should_force_reconnect(NOW, NOW - 16, NOW, speaking=False)


def test_a_stream_silent_even_while_speaking_is_eventually_reset():
    assert _should_force_reconnect(NOW, NOW - 120, NOW, speaking=True)


def test_an_idle_room_is_left_alone():
    # No audio sent recently (muted): never churn the socket.
    assert not _should_force_reconnect(
        NOW, NOW - 60, NOW - SARVAM_STALE_THRESHOLD_S - 1, speaking=False
    )
