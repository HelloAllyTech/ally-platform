"""The release scorecard keeps one whole call per practice player, so staff can
read how the roleplay goes with a good counselor and with poor ones."""

import asyncio
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.roleplay_lab import scorecard
from app.core.roleplay_lab.practice import PracticeTurn
from app.core.roleplay_lab.scorecard import CallScore, example_call

LINES = [{"speaker": "counselor", "text": "Hello"}]


def _call(score, lines=LINES):
    return CallScore("rusher", score, True, {}, 1, "", lines=lines)


def test_the_example_is_the_call_closest_to_the_players_average():
    calls = [_call(25), _call(50, [{"speaker": "counselor", "text": "Mid"}]), _call(75)]
    assert example_call(calls) == {
        "score": 50,
        "lines": [{"speaker": "counselor", "text": "Mid"}],
    }


def test_broken_calls_and_calls_without_words_are_never_the_example():
    assert example_call([_call(None), _call(50, [])]) is None
    assert example_call([_call(None), _call(30)])["score"] == 30


def test_a_played_call_keeps_what_was_said(monkeypatch):
    run = SimpleNamespace(
        log={"report": {"focus": []}, "endReason": ""},
        turns=[
            PracticeTurn(1, "open", None, "How are you?", "Not good."),
            PracticeTurn(2, "reflect", None, "That sounds hard.", ""),
        ],
    )

    async def fake_run(*args, **kwargs):
        return run

    monkeypatch.setattr(scorecard, "play_practice_run", fake_run)
    monkeypatch.setattr(scorecard, "good_plan", lambda cls: None)
    call = asyncio.run(scorecard.play_call(object, "rusher", make_model=None))
    assert call.lines == [
        {"speaker": "counselor", "text": "How are you?"},
        {"speaker": "character", "text": "Not good."},
        {"speaker": "counselor", "text": "That sounds hard."},
    ]


def test_the_calls_come_from_the_latest_scorecard(monkeypatch):
    data = {
        "ranAt": "2026-12-17T09:00:00+00:00",
        "turns": 12,
        "players": [
            {
                "player": "listener",
                "name": "The listener",
                "role": "good",
                "average": 75,
                "example": {"score": 75, "lines": LINES},
            },
            {"player": "rusher", "name": "The rusher", "role": "poor", "average": 40},
        ],
    }
    monkeypatch.setattr(scorecard, "load_scorecard", lambda cls: data)
    monkeypatch.setattr(scorecard, "summary", lambda cls: {"current": True})
    calls = scorecard.practice_calls(object)
    assert calls["current"] is True and calls["turns"] == 12
    assert calls["calls"][0]["example"] == {"score": 75, "lines": LINES}
    # A scorecard run before calls were kept still lists its players.
    assert calls["calls"][1]["example"] is None
    monkeypatch.setattr(scorecard, "load_scorecard", lambda cls: None)
    assert scorecard.practice_calls(object) is None


class TestPracticeCallsEndpoint:
    URL = "/api/v1/roleplay-lab/roleplays/{}/practice-calls"

    @pytest.fixture
    def client(self):
        from app.main import app

        return TestClient(app)

    def test_it_needs_the_api_key(self, client):
        url = self.URL.format("priya-exam-anxiety")
        assert client.get(url).status_code == 422
        assert client.get(url, headers={"x-api-key": "wrong"}).status_code == 401

    def test_it_serves_the_calls_or_says_there_are_none(self, client, monkeypatch):
        headers = {"x-api-key": settings.X_API_KEY}
        monkeypatch.setattr(scorecard, "practice_calls", lambda cls: {"calls": []})
        ok = client.get(self.URL.format("priya-exam-anxiety"), headers=headers)
        assert ok.status_code == 200 and ok.json() == {"calls": []}
        assert client.get(self.URL.format("nobody"), headers=headers).status_code == 404
        monkeypatch.setattr(scorecard, "practice_calls", lambda cls: None)
        none = client.get(self.URL.format("priya-exam-anxiety"), headers=headers)
        assert none.status_code == 404
