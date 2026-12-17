"""A build's final check never stays "running" for ever: it is stopped at a time
limit, and one whose process is gone (the service restarted) is recorded as
stopped, so the Build tab offers to run it again."""

import os
import subprocess
import sys
import time

import pytest

from app.core.roleplay_lab import builds


@pytest.fixture
def store(tmp_path, monkeypatch):
    monkeypatch.setattr(builds.settings, "ROLEPLAY_LAB_BUILDS_DIR", str(tmp_path))
    monkeypatch.setattr(builds, "_checking", set())
    return tmp_path


def _running(verify, build_id="b"):
    build = builds.Build(build_id, "Ravi", "me", "2026-12-17", "/w/b", verify=verify)
    builds._update(build)
    return build


def _dead_pid():
    proc = subprocess.Popen([sys.executable, "-c", "pass"])
    proc.wait()
    return proc.pid


def test_a_check_whose_process_is_gone_is_recorded_as_stopped(store):
    _running({"status": "running", "startedAt": time.time(), "pid": _dead_pid()})
    check = builds.get("b").verify
    assert check["status"] == "done" and check["ok"] is False
    assert check["stopped"] is True
    assert check["markdown"] == builds.CHECK_LOST
    # It stays recorded, and the list says the same.
    assert builds.list_builds()[0].verify["markdown"] == builds.CHECK_LOST


def test_a_check_saved_before_its_process_was_noted_stops_once_overdue(store):
    long_ago = time.time() - builds.VERIFY_TIMEOUT_S - builds.VERIFY_GRACE_S - 1
    _running({"status": "running", "startedAt": long_ago})
    assert builds.get("b").verify["markdown"] == builds.CHECK_LOST


def test_a_check_still_running_is_left_alone(store):
    _running({"status": "running", "startedAt": time.time(), "pid": os.getpid()})
    assert builds.get("b").verify["status"] == "running"
    _running({"status": "running", "startedAt": time.time()}, build_id="c")
    assert builds.get("c").verify["status"] == "running"


def test_a_check_running_in_this_process_is_trusted_to_its_thread(store):
    long_ago = time.time() - builds.VERIFY_TIMEOUT_S - builds.VERIFY_GRACE_S - 1
    _running({"status": "running", "startedAt": long_ago, "pid": _dead_pid()})
    builds._checking.add("b")
    assert builds.get("b").verify["status"] == "running"


def test_a_check_started_again_is_not_overwritten(store):
    _running({"status": "running", "startedAt": 2.0})
    assert builds._stop_check("b", 1.0, builds.CHECK_LOST).verify == {
        "status": "running",
        "startedAt": 2.0,
    }


def test_a_check_past_the_time_limit_is_stopped_with_its_output(
    store, tmp_path, monkeypatch
):
    real_popen = subprocess.Popen
    hang = "import sys, time; print('collecting tests', file=sys.stderr, flush=True)"
    hang += "; time.sleep(60)"

    def popen(_args, **kwargs):
        return real_popen([sys.executable, "-c", hang], **kwargs)

    monkeypatch.setattr(builds.subprocess, "Popen", popen)
    monkeypatch.setattr(builds, "VERIFY_TIMEOUT_S", 1)
    monkeypatch.setattr(builds, "_app_dir", lambda build: tmp_path)
    monkeypatch.setattr(builds, "_agent_env", lambda model: dict(os.environ))
    started_at = time.time()
    build = _running({"status": "running", "startedAt": started_at})
    found = {"code": "LAB-011", "package": "ravi_angry_driver"}

    builds._run_check(build, found, tmp_path / "out", None, started_at)

    assert time.time() - started_at < 30
    check = builds.get("b").verify
    assert check["status"] == "done" and check["ok"] is False and check["stopped"]
    assert check["markdown"].startswith(builds.CHECK_TIMED_OUT)
    assert "collecting tests" in check["markdown"]
    assert check["code"] == "LAB-011"


def test_the_check_runs_with_the_default_case_tuning(monkeypatch, tmp_path):
    """A build's copy keeps the unit tests it started with, and its own .env
    carries the server's tuning; the check plays no cases, so it runs with the
    default, which an environment variable sets over the .env file."""
    monkeypatch.setenv("ROLEPLAY_LAB_BUILD_CASE_CONCURRENT", "6")
    monkeypatch.setattr(builds.settings, "ROLEPLAY_LAB_BUILD_CASE_CONCURRENT", 6)
    assert builds._check_env(None)["ROLEPLAY_LAB_BUILD_CASE_CONCURRENT"] == "12"
    # The environment wins over a copy's .env file.
    from app.core.config import Settings

    (tmp_path / ".env").write_text("ROLEPLAY_LAB_BUILD_CASE_CONCURRENT=6\n")
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("ROLEPLAY_LAB_BUILD_CASE_CONCURRENT", "12")
    assert Settings().ROLEPLAY_LAB_BUILD_CASE_CONCURRENT == 12
