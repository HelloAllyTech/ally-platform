"""The activity log the Lab tab reads."""

import json

from app.core.roleplay_lab.activity import (
    MAX_ENTRIES,
    MAX_PACKET_BYTES,
    MAX_TEXT_CHARS,
    ActivityLog,
)

from .fakes import Published, Spawner, make_log


async def test_entries_have_the_standard_shape_in_order():
    published, spawner = Published(), Spawner()
    log = make_log(published, spawner)
    log.hello({"id": "test-roleplay"}, "en")
    log.emit("mind", "appraisal", "Felt heard", {"trust": 0.3})
    log.emit("observer", "skill", "Reflection")
    log.report({"learnerTurns": 1})
    await spawner.drain()

    hello, first, second, report = published.messages
    assert hello == {
        "type": "hello",
        "roleplay": {"id": "test-roleplay"},
        "language": "en",
    }
    assert first == {
        "type": "activity",
        "seq": 1,
        "t": 1.0,
        "agent": "mind",
        "kind": "appraisal",
        "text": "Felt heard",
        "data": {"trust": 0.3},
    }
    assert second["seq"] == 2 and second["data"] == {}
    assert report == {"type": "report", "data": {"learnerTurns": 1}}
    assert log.latest_report == {"learnerTurns": 1}
    assert set(spawner.names) == {"roleplay-lab-activity"}


async def test_long_text_is_cut():
    published, spawner = Published(), Spawner()
    log = make_log(published, spawner)
    log.emit("mind", "appraisal", "x" * (MAX_TEXT_CHARS + 50))
    await spawner.drain()
    assert len(published.messages[0]["text"]) == MAX_TEXT_CHARS


async def test_an_oversized_packet_is_dropped_not_sent():
    published, spawner = Published(), Spawner()
    log = make_log(published, spawner)
    log.emit("mind", "state", "big", {"blob": "y" * MAX_PACKET_BYTES})
    await spawner.drain()
    assert published.messages == []
    # It is still kept in memory: the session's own record is complete.
    assert len(log.entries) == 1


async def test_data_that_is_not_json_is_dropped():
    published, spawner = Published(), Spawner()
    log = make_log(published, spawner)
    log.emit("mind", "state", "odd", {"value": object()})
    await spawner.drain()
    assert published.messages == []


async def test_a_failed_publish_never_raises():
    spawner = Spawner()
    log = make_log(Published(fail=True), spawner)
    log.emit("mind", "state", "anything")
    await spawner.drain()  # no exception


def test_without_a_room_nothing_is_sent():
    spawner = Spawner()
    log = ActivityLog(None, spawner)
    log.emit("mind", "state", "anything")
    assert spawner.pending == []
    assert len(log.entries) == 1


def test_memory_is_capped():
    spawner = Spawner()
    log = make_log(Published(), spawner)
    for i in range(MAX_ENTRIES + 5):
        log.emit("mind", "state", str(i))
    spawner.close()
    assert len(log.entries) == MAX_ENTRIES
    assert log.entries[0]["text"] == "5"


async def test_non_ascii_text_survives():
    published, spawner = Published(), Spawner()
    log = make_log(published, spawner)
    log.emit("actor", "line", "बहुत डर लग रहा है")
    await spawner.drain()
    assert published.messages[0]["text"] == "बहुत डर लग रहा है"
    assert json.dumps(published.messages[0], ensure_ascii=False)


async def test_it_counts_every_entry_and_what_each_ingredient_did():
    published, spawner = Published(), Spawner()
    log = make_log(published, spawner)
    log.emit("mind", "appraisal", "Felt heard", ingredient="ING-005")
    log.emit("mind", "appraisal", "Felt rushed", ingredient="ING-005")
    log.emit("mind", "unlock", "Ready to share", ingredient="ING-005")
    log.emit("director", "cue", "Time for the twist")
    await spawner.drain()

    assert log.counts == {"mind.appraisal": 2, "mind.unlock": 1, "director.cue": 1}
    assert log.ingredient_events == {"ING-005": {"appraisal": 2, "unlock": 1}}
    # The tab sees which ingredient did it; a roleplay's own agent has none.
    assert published.messages[0]["ingredient"] == "ING-005"
    assert "ingredient" not in published.messages[3]


def _quiet_log():
    """A log that publishes nothing, so no send is left un-awaited."""
    return ActivityLog(None, Spawner(), clock=lambda: 0.0)


def test_counts_survive_the_entries_being_trimmed(monkeypatch):
    from app.core.roleplay_lab import activity

    monkeypatch.setattr(activity, "MAX_ENTRIES", 2)
    log = _quiet_log()
    for _ in range(5):
        log.emit("observer", "skill", "Reflection", ingredient="ING-002")
    assert len(log.entries) == 2
    assert log.counts["observer.skill"] == 5
    assert log.ingredient_events["ING-002"]["skill"] == 5


def test_a_runaway_roleplay_cannot_grow_the_counts_without_end(monkeypatch):
    from app.core.roleplay_lab import activity

    monkeypatch.setattr(activity, "MAX_COUNTED_KINDS", 3)
    log = _quiet_log()
    for i in range(6):
        log.emit("agent", f"kind-{i}", "x")
    log.emit("agent", "kind-0", "x")
    assert log.counts == {"agent.kind-0": 2, "agent.kind-1": 1, "agent.kind-2": 1}


def test_signals_keep_the_latest_value_and_refuse_strangers_quietly():
    log = _quiet_log()
    log.signal("progress", {"secretsUnlocked": 0})
    log.signal("progress", {"secretsUnlocked": 1})
    log.signal("behaviours", {"counts": {"reflection": 2}, "turns": 3})
    log.signal("mood", {"happy": True})
    log.signal("behaviours", {"bad": object()})
    assert log.signals == {
        "progress": {"secretsUnlocked": 1},
        "behaviours": {"counts": {"reflection": 2}, "turns": 3},
    }
