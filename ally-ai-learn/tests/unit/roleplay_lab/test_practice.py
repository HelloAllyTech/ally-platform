"""Practice runs (ING-027): a roleplay played by text with a practice player,
the queue for runs ally-be asks for, the route, and Claude Code's command."""

import asyncio

import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.llm_usage.tasks import LLMTask
from app.core.roleplay_lab import practice, registry
from app.core.roleplay_lab.contract import Roleplay
from app.ingredients.practice import BY_KEY
from app.roleplays.arjun_laid_off import ArjunLaidOff
from app.roleplays.arjun_laid_off.roleplay import FALLBACK_LINE

from .fakes import FakeStructuredModel

ROLEPLAYS = [registry.load_roleplay(r) for r in registry.ROLEPLAYS]


class _Stream:
    """A streaming model: one line per call, numbered when it runs out."""

    def __init__(self, prefix, *lines):
        self.prefix = prefix
        self.lines = list(lines)
        self.calls = []

    async def stream(self, messages):
        self.calls.append(list(messages))
        line = self.lines.pop(0) if self.lines else f"{self.prefix} {len(self.calls)}"
        if isinstance(line, BaseException):
            raise line
        yield line


class FakeModels:
    """``make_model`` for a TextLab: fakes per agent, and what each was given."""

    def __init__(self, *, mind=(), observer=(), lines=(), actor=()):
        self.answers = {"mind": list(mind), "observer": list(observer)}
        self.player = _Stream("Counselor line", *lines)
        self.actor = _Stream("Reply", *actor)
        self.kwargs = {}

    def __call__(self, **kwargs):
        agent = kwargs["agent"]
        self.kwargs[agent] = kwargs
        if agent == "player":
            return self.player
        if kwargs["hot"]:
            return self.actor
        return FakeStructuredModel(*self.answers.get(agent, []))


async def _play(cls=ArjunLaidOff, player="listener", turns=4, **models):
    fakes = FakeModels(**models)
    run = await practice.play_practice_run(
        cls, BY_KEY[player], turns=turns, make_model=fakes
    )
    return run, fakes


# -- a run ---------------------------------------------------------------------


async def test_a_practice_run_plays_the_whole_roleplay_by_text():
    run, fakes = await _play(
        mind=[
            {"landed": "curious_open"},
            {"landed": "neutral"},  # meant validating
            {"landed": "validating"},
            {"landed": "neutral"},
        ],
        observer=[{"skills": [{"skill": "open_question"}]}],
        lines=["What's been going on?"],
    )
    log = run.log
    assert log["endReason"] == practice.DONE
    assert log["roomName"].startswith("practice-arjun-laid-off-")
    assert log["player"] == {
        "kind": "practice",
        "key": "listener",
        "name": "The listener",
    }

    speakers = [ln["speaker"] for ln in log["transcript"]]
    assert speakers == ["character"] + ["player", "character"] * 4
    assert log["transcript"][0]["text"] == ArjunLaidOff.OPENING_LINE
    assert log["transcript"][1]["text"] == "What's been going on?"
    assert log["transcript"][2]["text"] == "Reply 1"

    assert [(t.intended, t.landed) for t in run.turns] == [
        ("curious_open", "curious_open"),
        ("validating", "neutral"),
        ("validating", "validating"),
        ("neutral", "neutral"),
    ]
    signals = log["signals"]
    assert signals["practice"]["agreement"] == 0.75
    assert signals["practice"]["matched"] == 3
    assert signals["replies"]["count"] == 0  # no reply times from a text run
    assert signals["progress"]["stage"] == "guarded"
    assert log["report"]["learnerTurns"] == 4
    assert log["report"]["skills"] == {"open_question": 1}
    assert sum(1 for e in log["activity"] if e["agent"] == "player") == 4


async def test_each_agent_gets_its_own_model_and_the_player_its_own_task():
    _, fakes = await _play(turns=1)
    assert fakes.kwargs["player"]["task"] == LLMTask.ROLEPLAY_LAB_PRACTICE
    assert fakes.kwargs["player"]["temperature"] == practice.PLAYER_TEMPERATURE
    assert (
        fakes.kwargs["actor"]["hot"] is True and fakes.kwargs["actor"]["task"] is None
    )
    assert fakes.kwargs["mind"]["task"] is None
    assert {k["room"] for k in fakes.kwargs.values()} == {
        fakes.kwargs["player"]["room"]
    }


async def test_the_player_hears_the_character_and_the_character_the_player():
    _, fakes = await _play(turns=2, lines=["First.", "Second."])
    second_prompt = fakes.player.calls[1][0].content
    assert f"Arjun: {ArjunLaidOff.OPENING_LINE}" in second_prompt
    assert "Counselor: First.\nArjun: Reply 1" in second_prompt
    # The actor answers from the whole call so far.
    actor_messages = fakes.actor.calls[1]
    assert [m.content for m in actor_messages[-3:]] == ["First.", "Reply 1", "Second."]


async def test_a_turn_the_mind_could_not_read_is_not_judged():
    run, _ = await _play(turns=2, mind=[None, {"landed": "validating"}])
    assert [t.landed for t in run.turns] == [None, "validating"]
    assert run.log["signals"]["practice"]["agreement"] == 1.0


async def test_the_character_falls_back_rather_than_stop():
    run, _ = await _play(turns=1, actor=[RuntimeError("down")])
    assert run.turns[0].character == FALLBACK_LINE
    assert run.log["endReason"] == practice.DONE
    assert any(e["kind"] == "fallback" for e in run.log["activity"])


@pytest.mark.parametrize("cls", ROLEPLAYS, ids=lambda c: c.manifest.code)
async def test_every_roleplay_can_be_played_by_text(cls):
    run, _ = await _play(cls, player="fixer", turns=2)
    assert run.log["endReason"] == practice.DONE, cls.manifest.code
    assert len(run.log["transcript"]) == 5
    assert run.log["roleplayCode"] == cls.manifest.code


class _Broken(Roleplay):
    manifest = ArjunLaidOff.manifest

    async def run(self, lab):
        raise RuntimeError("broken roleplay")


async def test_a_broken_roleplay_still_sends_a_failed_log():
    run, _ = await _play(_Broken, turns=3)
    assert run.log["endReason"] == practice.FAILED
    assert run.turns == [] and run.log["transcript"] == []
    assert run.log["signals"]["practice"]["turns"] == 0


async def test_a_run_stops_at_its_time_limit():
    run = await practice.play_practice_run(
        ArjunLaidOff, BY_KEY["listener"], turns=5, make_model=FakeModels(), max_run_s=0
    )
    assert run.log["endReason"] == practice.FAILED and run.turns == []


async def test_a_run_ally_be_asked_for_keeps_its_room_and_is_sent(monkeypatch):
    sent = []

    async def fake_send(run_id, log):
        sent.append((run_id, log))
        return True

    real_play = practice.play_practice_run

    async def fake_play(cls, player, **kwargs):
        return await real_play(cls, player, make_model=FakeModels(), **kwargs)

    monkeypatch.setattr(practice, "send_run_log", fake_send)
    monkeypatch.setattr(practice, "play_practice_run", fake_play)
    job = practice.PracticeJob(
        run_id="run-1",
        room_name="practice-arjun-laid-off-1a2b3c4d",
        roleplay_id="arjun-laid-off",
        player="judge",
        turns=2,
    )
    assert await practice.play_and_send(job) is True
    ((run_id, log),) = sent
    assert run_id == "run-1" and log["roomName"] == job.room_name
    assert log["player"]["key"] == "judge" and log["signals"]["practice"]["turns"] == 2


# -- the queue -----------------------------------------------------------------


def _job(n):
    return practice.PracticeJob(
        run_id=f"run-{n}",
        room_name=f"practice-x-{n}",
        roleplay_id="arjun-laid-off",
        player="listener",
    )


async def test_the_queue_plays_a_few_at_a_time_and_survives_a_failure():
    playing, most, done = 0, 0, []

    async def play(job):
        nonlocal playing, most
        playing += 1
        most = max(most, playing)
        await asyncio.sleep(0.01)
        playing -= 1
        if job.run_id == "run-2":
            raise RuntimeError("one bad run")
        done.append(job.run_id)

    queue = practice.PracticeQueue(play=play, concurrency=2, limit=5)
    assert queue.has_room_for(5) and not queue.has_room_for(6)
    queue.submit([_job(n) for n in range(5)])
    assert queue.pending == 5 and not queue.has_room_for(1)
    await queue.drain()
    assert most == 2 and queue.pending == 0
    assert sorted(done) == ["run-0", "run-1", "run-3", "run-4"]


# -- the route -----------------------------------------------------------------


class TestPracticeRoute:
    URL = "/api/v1/roleplay-lab/practice-runs"
    HEADERS = {"x-api-key": settings.X_API_KEY}

    @pytest.fixture
    def client(self, monkeypatch):
        from app.main import app

        self.submitted = []
        queue = practice.PracticeQueue(play=None, limit=3)
        monkeypatch.setattr(queue, "submit", self.submitted.extend)
        monkeypatch.setattr(practice, "QUEUE", queue)
        return TestClient(app)

    def _run(self, **over):
        run = {
            "runId": "6f1c",
            "roomName": "practice-arjun-laid-off-1a2b3c4d",
            "roleplayId": "arjun-laid-off",
            "player": "listener",
        }
        return {**run, **over}

    def test_it_queues_the_runs(self, client):
        response = client.post(
            self.URL,
            json={"runs": [self._run(), self._run(player="judge", turns=6)]},
            headers=self.HEADERS,
        )
        assert response.status_code == 202 and response.json() == {"accepted": 2}
        first, second = self.submitted
        assert (first.player, first.turns) == ("listener", practice.DEFAULT_TURNS)
        assert (second.player, second.turns) == ("judge", 6)
        assert first.room_name == "practice-arjun-laid-off-1a2b3c4d"

    def test_it_needs_the_key(self, client):
        response = client.post(
            self.URL, json={"runs": [self._run()]}, headers={"x-api-key": "wrong"}
        )
        assert response.status_code == 401 and self.submitted == []

    @pytest.mark.parametrize(
        "run, status",
        [
            ({"player": "coach"}, 422),
            ({"roleplayId": "no-such-roleplay"}, 404),
            ({"roomName": "lab-arjun-1234"}, 422),
            ({"turns": 40}, 422),
        ],
    )
    def test_nothing_is_queued_when_one_run_is_wrong(self, client, run, status):
        response = client.post(
            self.URL,
            json={"runs": [self._run(), self._run(**run)]},
            headers=self.HEADERS,
        )
        assert response.status_code == status and self.submitted == []

    def test_it_says_when_it_is_busy(self, client):
        response = client.post(
            self.URL, json={"runs": [self._run()] * 4}, headers=self.HEADERS
        )
        assert response.status_code == 503
        assert "busy" in response.json()["detail"] and self.submitted == []

    def test_the_catalog_lists_the_players(self, client):
        response = client.get("/api/v1/roleplay-lab/roleplays", headers=self.HEADERS)
        keys = [pl["key"] for pl in response.json()["practicePlayers"]]
        assert keys == ["listener", "warms-up", "fixer", "rusher", "judge"]


# -- Claude Code's command -----------------------------------------------------


def test_a_roleplay_is_found_by_code_or_id():
    assert practice.find_roleplay("LAB-002") is ArjunLaidOff
    assert practice.find_roleplay("lab-002") is ArjunLaidOff
    assert practice.find_roleplay("arjun-laid-off") is ArjunLaidOff
    assert practice.find_roleplay("LAB-999") is None


async def test_the_command_prints_each_turn_with_what_it_meant():
    run, _ = await _play(turns=2, mind=[{"landed": "curious_open"}, None])
    text = practice.describe(run)
    assert text.startswith("LAB-002 ") and "The listener" in text
    assert f"Arjun: {ArjunLaidOff.OPENING_LINE}" in text
    assert "[1] Counselor (meant curious_open = landed curious_open)" in text
    assert "[2] Counselor (meant validating ? landed not judged)" in text
    assert "agreement with the mind: 1.0" in text


def test_the_command_refuses_bad_numbers():
    with pytest.raises(SystemExit):
        practice.main(["LAB-002", "--turns", "0"])
