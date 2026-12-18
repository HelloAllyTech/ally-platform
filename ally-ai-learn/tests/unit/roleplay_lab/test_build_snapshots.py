"""The Build tab's reads come from a snapshot: at once, refreshed in the
background, never two refreshes for one build, and never a very old one."""

import pytest

from app.core.roleplay_lab import build_snapshots as snaps


@pytest.fixture(autouse=True)
def clean():
    snaps.forget()
    yield
    snaps.forget()


class Agent:
    """A build read that counts its calls and can be made to fail."""

    def __init__(self):
        self.calls = 0
        self.broken = False

    def __call__(self):
        self.calls += 1
        if self.broken:
            raise TimeoutError("agent busy")
        return {"turns": self.calls}


def test_the_first_read_is_done_in_full():
    agent = Agent()
    assert snaps.read("b1", agent, now=100.0) == {"turns": 1}
    assert agent.calls == 1


def test_a_fresh_snapshot_is_served_without_asking_the_agent():
    agent = Agent()
    snaps.read("b1", agent)
    jobs = []
    assert snaps.read("b1", agent, background=jobs.append) == {"turns": 1}
    assert agent.calls == 1 and jobs == []


def test_an_old_snapshot_is_served_at_once_and_refreshed_once_behind_it():
    agent = Agent()
    snaps.read("b1", agent)
    later = snaps._snapshots["b1"][0] + snaps.FRESH_S + 1
    jobs = []
    # Two reads while the refresh is under way: one refresh, both answered now.
    assert snaps.read("b1", agent, now=later, background=jobs.append) == {"turns": 1}
    assert snaps.read("b1", agent, now=later, background=jobs.append) == {"turns": 1}
    assert len(jobs) == 1 and agent.calls == 1
    jobs[0]()
    assert snaps.read("b1", agent, background=jobs.append) == {"turns": 2}


def test_a_failed_refresh_keeps_the_last_snapshot():
    agent = Agent()
    snaps.read("b1", agent)
    agent.broken = True
    later = snaps._snapshots["b1"][0] + snaps.FRESH_S + 1
    jobs = []
    snaps.read("b1", agent, now=later, background=jobs.append)
    jobs[0]()  # fails, logged
    assert snaps.read("b1", agent, now=later, background=jobs.append) == {"turns": 1}


def test_a_snapshot_too_old_is_not_served_so_a_real_failure_shows():
    agent = Agent()
    snaps.read("b1", agent)
    agent.broken = True
    much_later = snaps._snapshots["b1"][0] + snaps.MAX_AGE_S + 1
    with pytest.raises(TimeoutError):
        snaps.read("b1", agent, now=much_later)


def test_an_action_refreshes_the_snapshot_straight_away():
    agent = Agent()
    snaps.read("b1", agent)
    jobs = []
    snaps.stale("b1", agent, background=jobs.append)
    assert len(jobs) == 1
    jobs[0]()
    assert snaps.read("b1", agent, background=jobs.append) == {"turns": 2}
