"""Housekeeping keeps a build moving for the person waiting on it: an agent going
in circles on one failing situation is stopped and must ask what to change, and
an agent cut off by a restart of the service is started again on its own."""

import json
import time

import httpx
import pytest

from app.core.roleplay_lab import builds


@pytest.fixture
def store(tmp_path, monkeypatch):
    monkeypatch.setattr(builds.settings, "ROLEPLAY_LAB_BUILDS_DIR", str(tmp_path))
    monkeypatch.setattr(builds.settings, "ROLEPLAY_LAB_BUILD_IDLE_STOP_MIN", 0)
    monkeypatch.setattr(builds.settings, "ROLEPLAY_LAB_BUILD_COST_ALERT_USD", 0)
    sent, aborted = [], []
    monkeypatch.setattr(
        builds, "_prompt", lambda build, text, person: sent.append((build.id, text))
    )
    monkeypatch.setattr(builds, "abort", lambda build: aborted.append(build.id))
    monkeypatch.setattr(builds, "working", lambda exclude="": [])
    return sent, aborted


def _build(**over):
    build = builds.Build(
        "b1", "Farhan", "ankita@helloally.ai", "1", "/w/b1", session_id="s1", **over
    )
    builds._update(build)
    return build


def _looping(monkeypatch, retests, failing=("LAB-021-T07",)):
    monkeypatch.setattr(builds, "_peek", lambda build: {"busy": True, "messages": []})
    monkeypatch.setattr(
        builds, "roleplay_of", lambda build: {"code": "LAB-021", "package": "farhan"}
    )
    monkeypatch.setattr(
        builds,
        "_tests",
        lambda build, found: {
            "failing": [{"id": c} for c in failing],
            "titles": {"LAB-021-T07": "Summing up his effort makes him feel heard"},
        },
    )
    monkeypatch.setattr(
        builds.build_activity,
        "read",
        lambda messages, now_ms: {"retests": dict(retests), "tries": dict(retests)},
    )


def test_the_first_stop_on_a_situation_works_out_why_not_asks(store, monkeypatch):
    sent, aborted = store
    build = _build()
    _looping(monkeypatch, {"LAB-021-T07": 4})
    assert builds.look_after(build) == "halted"
    assert aborted == ["b1"]
    text = sent[0][1]
    assert "LAB-021-T07" in text and "Summing up his effort" in text
    assert "tried to fix it 4 times" in text and "Do not ask ankita yet" in text
    assert "When a case keeps failing" in text
    # No menu of options for the person, and nothing offered to drop.
    assert "drop the situation" not in text and "1. change" not in text
    assert builds.get("b1").halted == {"LAB-021-T07": 4}


def test_a_later_stop_asks_with_the_evidence(store, monkeypatch):
    sent, aborted = store
    build = _build(halted={"LAB-021-T07": 4})
    _looping(monkeypatch, {"LAB-021-T07": 6})
    assert builds.look_after(build) is None
    _looping(monkeypatch, {"LAB-021-T07": 8})
    assert builds.look_after(builds.get("b1")) == "halted"
    assert builds.get("b1").halted == {"LAB-021-T07": 8}
    text = sent[0][1]
    assert "even after you worked out why" in text
    assert "pass counts" in text and "one failing exchange" in text
    assert "Never offer to drop or" in text and "just because" in text


def test_a_few_tries_or_a_passing_situation_are_left_alone(store, monkeypatch):
    sent, aborted = store
    build = _build()
    _looping(monkeypatch, {"LAB-021-T07": 3})
    assert builds.look_after(build) is None
    _looping(monkeypatch, {"LAB-021-T02": 9}, failing=("LAB-021-T07",))
    assert builds.look_after(build) is None
    assert sent == [] and aborted == []


def test_a_working_agent_cut_off_by_a_restart_carries_on(store, monkeypatch):
    sent, aborted = store
    monkeypatch.setattr(builds, "_peek", lambda build: {"busy": True, "messages": []})
    monkeypatch.setattr(builds, "roleplay_of", lambda build: None)
    build = _build()
    builds.look_after(build)
    assert builds.get("b1").working is True
    # The service restarts: the agent is gone.
    monkeypatch.setattr(builds, "_peek", lambda build: None)
    assert builds.look_after(builds.get("b1")) == "resumed"
    assert sent == [("b1", builds.RESUME_MESSAGE)]
    assert len(builds.get("b1").resumes) == 1


def test_an_agent_started_again_idle_mid_work_carries_on(store, monkeypatch):
    """Opening a build starts its agent again after a restart, idle: its last
    message stopped mid-work, so it is told to carry on."""
    sent, aborted = store
    cut_off = [{"info": {"role": "assistant", "finish": None, "error": None}}]
    monkeypatch.setattr(
        builds, "_peek", lambda build: {"busy": False, "messages": cut_off}
    )
    assert builds.look_after(_build(working=True)) == "resumed"
    assert sent == [("b1", builds.RESUME_MESSAGE)]
    # Idle after a finished reply is not mid-work.
    done = [{"info": {"role": "assistant", "finish": "stop", "error": None}}]
    monkeypatch.setattr(
        builds, "_peek", lambda build: {"busy": False, "messages": done}
    )
    builds._update(builds.Build(**{**builds.get("b1").__dict__, "resumes": []}))
    assert builds.look_after(builds.get("b1")) is None
    assert builds.get("b1").working is False


def test_an_agent_that_was_quiet_or_keeps_crashing_is_not_restarted(store, monkeypatch):
    sent, aborted = store
    monkeypatch.setattr(builds, "_peek", lambda build: None)
    assert builds.look_after(_build(working=False)) is None
    now = time.time()
    crashing = _build(working=True, resumes=[now - 60, now - 30])
    assert builds.look_after(crashing) is None
    assert sent == []
    # Old restarts no longer count.
    builds._update(builds.Build(**{**crashing.__dict__, "resumes": [now - 7 * 3600]}))
    assert builds.look_after(builds.get("b1")) == "resumed"


def test_a_resume_waits_while_another_build_works(store, monkeypatch):
    sent, aborted = store
    monkeypatch.setattr(builds, "_peek", lambda build: None)
    monkeypatch.setattr(builds, "working", lambda exclude="": [object()])
    monkeypatch.setattr(builds.settings, "ROLEPLAY_LAB_MAX_WORKING_BUILDS", 1)
    assert builds.look_after(_build(working=True)) is None
    assert sent == []
    assert builds.get("b1").working is True


def test_the_builder_learns_the_final_checks_rules_up_front():
    text = builds.SYSTEM.format(person="Ankita", code="LAB-013", concurrent=12)
    for need in (
        "JOURNAL.md",
        "portrait.webp",
        "Its own default voice",
        "at least four facts",
        "skill gap of",
    ):
        assert need in text
    assert text.index("What the final check needs") < text.index("When a case fails")


def test_housekeeping_starts_with_the_service_when_the_builder_is_on(monkeypatch):
    # isort: off
    from app.main import app  # first: it imports the routers in order
    from app.core.roleplay_lab import builds_router

    # isort: on

    started = []
    monkeypatch.setattr(builds, "start_housekeeping", lambda: started.append(1))
    assert builds_router._housekeep_from_the_start in app.router.on_startup
    monkeypatch.setattr(builds.settings, "ROLEPLAY_LAB_BUILDER_ENABLED", False)
    builds_router._housekeep_from_the_start()
    assert started == []
    monkeypatch.setattr(builds.settings, "ROLEPLAY_LAB_BUILDER_ENABLED", True)
    builds_router._housekeep_from_the_start()
    assert started == [1]


def test_stuck_situations_are_stopped_on_together_once(store, monkeypatch):
    """D7: six situations re-run together hit the limit one after another, and
    the agent was stopped six times in five minutes."""
    sent, aborted = store
    build = _build()
    stuck = {"LAB-021-T07": 4, "LAB-021-T08": 4, "LAB-021-T12": 5}
    _looping(monkeypatch, stuck, failing=tuple(stuck))
    assert builds.look_after(build) == "halted"
    assert len(sent) == 1 and aborted == ["b1"]
    text = sent[0][1]
    assert "These situations still fail" in text and "LAB-021-T12" in text
    assert "tried to fix them 5 times" in text and "Do not ask" in text
    note = builds.lab_note(text)
    assert note["kind"] == "halted" and "3 situations" in note["text"]
    # Not again until each has had LOOP_LIMIT more tries.
    assert builds.look_after(builds.get("b1")) != "halted"
    _looping(monkeypatch, {c: n + 4 for c, n in stuck.items()}, failing=tuple(stuck))
    assert builds.look_after(builds.get("b1")) == "halted"
    assert len(sent) == 2 and "Write ankita one short message" in sent[1][1]


def test_the_labs_own_messages_show_as_a_note_not_as_the_person():
    halt = builds.HALT_MESSAGE.format(
        person="ankita",
        **builds._halt_words(
            [("LAB-021-T06", 4)],
            {"LAB-021-T06": "Asking how it was to talk brings some relief"},
        ),
    )
    sent_back = (
        "ankita reviewed this roleplay and sent it back:\n\n"
        "He tells the debt too early.\n\nRevise the roleplay for this, re-run "
        "the test cases the change affects, then run the final check."
    )
    messages = [
        {"info": {"id": "1", "role": "user"}, "parts": [{"type": "text", "text": t}]}
        for t in (builds.RESUME_MESSAGE, halt, sent_back, "Make him a bit angrier.")
    ]
    notes = [turn["lab"] for turn in builds.to_turns(messages)]
    assert notes[0] == {
        "kind": "resumed",
        "text": "The builder was cut off by a restart and carried on.",
    }
    assert notes[1]["kind"] == "halted"
    assert "“Asking how it was to talk brings some relief”" in notes[1]["text"]
    assert "4 tries to fix it" in notes[1]["text"]
    assert notes[1]["text"].endswith("asking you what to change.")
    diagnose = builds.HALT_DIAGNOSE.format(
        person="ankita",
        **builds._halt_words([("LAB-021-T06", 4)], {"LAB-021-T06": "Relief"}),
    )
    note = builds.lab_note(diagnose)
    assert note["kind"] == "halted"
    assert note["text"].endswith("working out why before trying again.")
    assert notes[2] == {
        "kind": "sent_back",
        "text": "Sent back in review by ankita: He tells the debt too early.",
    }
    assert notes[3] is None
    # The builder's own replies are never notes.
    reply = [{"info": {"role": "assistant"}, "parts": [{"type": "text", "text": halt}]}]
    assert builds.to_turns(reply)[0]["lab"] is None


def _agent_store(store, monkeypatch, answers, is_agent):
    spawned, killed = [], []
    monkeypatch.setattr(
        builds, "_spawn", lambda build: spawned.append(build.id) or build
    )
    monkeypatch.setattr(builds, "_is_agent", lambda pid: is_agent)
    monkeypatch.setattr(builds.os, "killpg", lambda pid, sig: killed.append(pid))
    monkeypatch.setattr(builds.time, "sleep", lambda s: None)
    monkeypatch.setattr(builds, "START_TIMEOUT_S", 3)
    replies = iter(answers)
    monkeypatch.setattr(builds, "_alive", lambda build: next(replies, False))
    return spawned, killed


def test_a_slow_agent_is_waited_for_not_doubled(store, monkeypatch):
    """A busy server answers late: a second agent for the same build is how
    production once ran six, whose disk reads stalled it."""
    spawned, killed = _agent_store(store, monkeypatch, [False, False, True], True)
    _build(pid=4242, port=5000)
    builds._start_server(builds.get("b1"))
    assert spawned == [] and killed == []


def test_a_busy_agent_is_never_stopped_only_reported_slow(store, monkeypatch):
    """2026-12-18: a busy agent answered in 13s, was read as dead and stopped
    every minute, so the build kept showing "cut off by a restart"."""
    spawned, killed = _agent_store(store, monkeypatch, [], True)
    builds._UNANSWERED.clear()
    _build(pid=4242, port=5000)
    with pytest.raises(httpx.TimeoutException):
        builds._start_server(builds.get("b1"))
    assert killed == [] and spawned == []


def test_an_agent_that_never_answers_is_stopped_before_another_starts(
    store, monkeypatch
):
    spawned, killed = _agent_store(store, monkeypatch, [], True)
    builds._UNANSWERED.clear()
    builds._UNANSWERED["b1"] = builds.time.monotonic() - builds.HUNG_AFTER_S - 1
    _build(pid=4242, port=5000)
    builds._start_server(builds.get("b1"))
    assert killed == [4242] and spawned == ["b1"]
    assert "b1" not in builds._UNANSWERED


def test_a_gone_agent_is_started_again_without_stopping_anything(store, monkeypatch):
    spawned, killed = _agent_store(store, monkeypatch, [], False)
    _build(pid=4242, port=5000)
    builds._start_server(builds.get("b1"))
    assert killed == [] and spawned == ["b1"]


def test_the_builder_decides_the_design_questions_itself():
    text = builds.SYSTEM.format(person="Ankita", code="LAB-013", concurrent=12)
    assert "do not ask Ankita about them" in text
    # The contrast is never loosened to make a case pass.
    assert "Never loosen, invert or drop the good listener" in text
    assert "does not tell the secret" in text
    assert "the character is finished" in text
    # What opens a character up, pinned first with two scripted cases.
    assert "Feeling heard opens the character up" in text
    assert "Pin that rule first with two short scripted cases" in text
    # Voice call, moods as behaviour, goals as agreement, rung 0 until reviewed.
    assert "never write actions or stage directions" in text
    assert "Impatient: shorter replies" in text
    assert "accepts it and asks\n  how" in text
    assert "build at rung 0 unless" in text
    # When a case keeps failing: player or character, opposites together, then ask.
    assert "the practice player is wrong" in text
    assert "Re-run the case with its opposite cases" in text
    assert "paste\n  one failing exchange" in text
    # The brief asks what opens them up and what poor counselors get.
    assert "what makes them let it out" in text
    assert text.index("How a Lab roleplay is designed") < text.index(
        "When a case keeps failing:"
    )


def _worked(monkeypatch, minutes, busy=True):
    start = 1_000_000
    messages = [
        {
            "info": {
                "role": "assistant",
                "time": {"created": start, "completed": start + minutes * 60000},
            }
        },
        # Waiting on the person is not work.
        {"info": {"role": "user", "time": {"created": start + 10**9}}},
    ]
    monkeypatch.setattr(
        builds, "_peek", lambda build: {"busy": busy, "messages": messages}
    )
    monkeypatch.setattr(builds, "roleplay_of", lambda build: None)


def test_a_build_is_asked_to_finish_at_40_minutes_of_work(store, monkeypatch):
    sent, aborted = store
    build = _build()
    _worked(monkeypatch, 39)
    assert builds.look_after(build) != "wrapped"
    _worked(monkeypatch, 41)
    assert builds.look_after(builds.get("b1")) == "wrapped"
    assert aborted == ["b1"] and builds.get("b1").budget == "wrapped"
    text = sent[0][1]
    assert "Change nothing more: the Lab puts back any change" in text
    assert "ankita" in text and "Never recommend loosening" in text
    assert builds.lab_note(text)["kind"] == "budget"
    # Asked once only.
    _worked(monkeypatch, 45)
    assert builds.look_after(builds.get("b1")) != "wrapped"
    assert len(sent) == 1


def test_a_build_is_stopped_at_60_minutes_of_work(store, monkeypatch):
    sent, aborted = store
    build = _build(budget="wrapped")
    _worked(monkeypatch, 61)
    assert builds.look_after(build) == "stopped"
    assert builds.get("b1").budget == "stopped"
    note = builds.lab_note(sent[0][1])
    assert note["kind"] == "budget" and "61 minutes" in note["text"]
    _worked(monkeypatch, 70)
    assert builds.look_after(builds.get("b1")) != "stopped"


def _rohan(tmp_path, monkeypatch, busy=True, minutes=10):
    """A build whose roleplay is on disk, the agent having worked ``minutes``."""
    _worked(monkeypatch, minutes, busy=busy)
    package = tmp_path / "copy" / "app" / "roleplays" / "rohan"
    package.mkdir(parents=True)
    (package / "mind.py").write_text("OPENS = 'after two reflections'\n")
    (package / "cases.py").write_text("CASES = ()\n")
    monkeypatch.setattr(
        builds, "roleplay_of", lambda build: {"code": "LAB-013", "package": "rohan"}
    )
    monkeypatch.setattr(builds, "_package_dir", lambda build, found: package)
    return package


def _all_pass(package):
    sha = builds.build_lock.behaviour_sha(package)
    results = {
        "packageSha": sha,
        "fullSha": sha,
        "cases": [{"id": "T1", "passed": True}],
    }
    (package / "TESTS.json").write_text(json.dumps(results))


def test_a_change_after_every_case_passed_is_tested_again(store, tmp_path, monkeypatch):
    sent, aborted = store
    package = _rohan(tmp_path, monkeypatch)
    _all_pass(package)
    build = _build()
    assert builds.look_after(build) is None
    assert builds.get("b1").passed_sha
    # Reformatting is not a change in the character.
    (package / "mind.py").write_text('OPENS = (\n    "after two reflections"\n)\n')
    assert builds.look_after(builds.get("b1")) is None and not sent
    # A real change, and the agent stops to report: it must test again first.
    (package / "mind.py").write_text("OPENS = 'after one kind word'\n")
    _worked(monkeypatch, 10, busy=False)
    monkeypatch.setattr(
        builds, "roleplay_of", lambda build: {"code": "LAB-013", "package": "rohan"}
    )
    assert builds.look_after(builds.get("b1")) == "retest"
    assert "build is not ready" in sent[0][1]
    # Told once for this version.
    assert builds.look_after(builds.get("b1")) is None and len(sent) == 1


def test_the_progress_says_tests_are_out_of_date_after_a_change(tmp_path, monkeypatch):
    package = tmp_path / "rohan"
    package.mkdir()
    (package / "mind.py").write_text("A = 1\n")
    (package / "cases.py").write_text('Case(id="LAB-013-T01", title="x")\n')
    _all_pass(package)
    monkeypatch.setattr(builds, "_package_dir", lambda build, found: package)
    build = builds.Build("b1", "R", "a@b", "1", "/w/b1")
    assert builds._tests(build, {"package": "rohan"})["changed"] is False
    (package / "mind.py").write_text("A = 2\n")
    assert builds._tests(build, {"package": "rohan"})["changed"] is True


def test_asked_to_finish_it_goes_back_to_the_version_that_passed(
    store, tmp_path, monkeypatch
):
    sent, aborted = store
    package = _rohan(tmp_path, monkeypatch)
    _all_pass(package)
    builds.look_after(_build())
    # Edits after every case passed (D3: mind.py three times).
    (package / "mind.py").write_text("OPENS = 'after one kind word'\n")
    (package / "extra.py").write_text("X = 1\n")
    _worked(monkeypatch, 41)
    monkeypatch.setattr(
        builds, "roleplay_of", lambda build: {"code": "LAB-013", "package": "rohan"}
    )
    assert builds.look_after(builds.get("b1")) == "wrapped"
    assert (package / "mind.py").read_text() == "OPENS = 'after two reflections'\n"
    assert not (package / "extra.py").exists()
    assert "put it back as it was then" in sent[-1][1]
    assert builds.get("b1").held_sha == builds.get("b1").passed_sha


def test_a_change_after_the_finish_is_put_back(store, tmp_path, monkeypatch):
    sent, aborted = store
    package = _rohan(tmp_path, monkeypatch, minutes=41)
    build = _build()
    assert builds.look_after(build) == "wrapped"  # nothing passed: held as it is
    held = (package / "mind.py").read_text()
    for n in range(1, builds.MAX_PUT_BACK + 2):
        (package / "mind.py").write_text(f"OPENS = 'edit {n}'\n")
        assert builds.look_after(builds.get("b1")) == "held"
        assert (package / "mind.py").read_text() == held
    told = [t for _, t in sent if "put back your change" in t]
    assert len(told) == builds.MAX_PUT_BACK
    # After that, it is stopped rather than told again.
    assert aborted.count("b1") == 2


def test_putting_back_keeps_a_file_only_reformatted(store, tmp_path, monkeypatch):
    sent, aborted = store
    package = _rohan(tmp_path, monkeypatch, minutes=41)
    (package / "roleplay.py").write_text("ABOUT = 'Rohan, 34, who calls at 1 am'\n")
    builds.look_after(_build())
    # D4: one script split long lines and also renamed a case.
    tidy = 'ABOUT = (\n    "Rohan, 34, "\n    "who calls at 1 am"\n)\n'
    (package / "roleplay.py").write_text(tidy)
    (package / "cases.py").write_text("CASES = ('renamed',)\n")
    assert builds.look_after(builds.get("b1")) == "held"
    assert (package / "roleplay.py").read_text() == tidy
    assert (package / "cases.py").read_text() == "CASES = ()\n"
    assert "put back your change in cases.py" in sent[-1][1]


def test_lab_files_changed_outside_the_roleplay_are_put_back(
    store, tmp_path, monkeypatch
):
    """D4 reformatted the Lab's own devtools/builder.py and left a scratch
    script: the Lab file goes back as it started, the script once idle."""
    sent, aborted = store
    service = tmp_path / "service"
    (service / "app" / "core").mkdir(parents=True)
    (service / "app" / "core" / "lab.py").write_text("X = 1\n")
    copy = tmp_path / "b1"
    app = builds.workspace.make(service, copy)
    start = tmp_path / "b1.start.json"
    builds.workspace.record(app, start)
    package = app / "app" / "roleplays" / "rohan"
    package.mkdir(parents=True)
    (package / "mind.py").write_text("A = 1\n")
    (app / "app" / "core" / "lab.py").write_text("X = 2\n")
    (app / "fix_lines.py").write_text("print('tidy')\n")
    monkeypatch.setattr(builds.builder, "APP_DIR", service)
    monkeypatch.setattr(builds, "_app_dir", lambda build: app)
    monkeypatch.setattr(builds, "_package_dir", lambda build, found: package)
    monkeypatch.setattr(
        builds, "roleplay_of", lambda build: {"code": "LAB-014", "package": "rohan"}
    )
    _worked(monkeypatch, 10, busy=True)
    monkeypatch.setattr(
        builds, "roleplay_of", lambda build: {"code": "LAB-014", "package": "rohan"}
    )
    build = _build(start=str(start))
    assert builds.look_after(build) == "outside"
    assert (app / "app" / "core" / "lab.py").read_text() == "X = 1\n"
    assert "put back app/core/lab.py" in sent[-1][1]
    # A scratch script stays while the agent works, and goes once it is idle.
    assert (app / "fix_lines.py").exists()
    (package / "mind.py").write_text("A = 2\n")  # its own files are its own
    _worked(monkeypatch, 10, busy=False)
    monkeypatch.setattr(
        builds, "roleplay_of", lambda build: {"code": "LAB-014", "package": "rohan"}
    )
    builds.look_after(builds.get("b1"))
    assert not (app / "fix_lines.py").exists()
    assert (package / "mind.py").read_text() == "A = 2\n"
    assert len(sent) == 1


def test_the_finish_names_the_full_final_run(store, monkeypatch):
    sent, aborted = store
    _worked(monkeypatch, 41)
    builds.look_after(_build(code="LAB-014"))
    assert "case_rounds LAB-014 --all" in sent[0][1].replace("\\\n", "")


def test_work_minutes_count_the_agents_replies_only():
    messages = [
        {"info": {"role": "assistant", "time": {"created": 0, "completed": 600000}}},
        {"info": {"role": "user", "time": {"created": 600000}}},
        {
            "info": {
                "role": "assistant",
                "time": {"created": 10**9, "completed": 10**9 + 300000},
            }
        },
    ]
    assert builds.work_minutes(messages) == 15


def _live(tmp_path, **over):
    state = {
        "startedAt": 1000.0,
        "updatedAt": 1100.0,
        "finished": False,
        "runs": 5,
        "calls": 20,
        "played": 10,
        "skipped": 2,
        "playing": 3,
        "cases": [
            {"id": "LAB-021-T01", "marks": "ppp", "failed": False},
            {"id": "LAB-021-T02", "marks": "ff", "failed": True},
        ],
    }
    state.update(over)
    app = tmp_path / "ally-ai-learn"
    app.mkdir(exist_ok=True)
    (app / ".lab_case_progress.json").write_text(json.dumps(state))
    return builds.Build("b1", "t", "me", "1", str(tmp_path))


def test_a_test_run_in_progress_is_shown_with_its_time_left(tmp_path):
    build = _live(tmp_path)
    live = builds.live_tests(build, {"LAB-021-T01": "Feels heard"}, now=1110.0)
    assert live["played"] == 10 and live["playing"] == 3 and live["round"] == 4
    # 8 calls left at 10 s a call.
    assert live["etaS"] == 80
    assert live["cases"][0]["title"] == "Feels heard"


def test_an_old_or_dead_run_is_not_shown(tmp_path):
    finished = _live(tmp_path, finished=True)
    assert builds.live_tests(finished, {}, now=1100.0 + 60) is not None
    assert builds.live_tests(finished, {}, now=1100.0 + builds.LIVE_KEEP_S + 1) is None
    dead = _live(tmp_path)
    assert builds.live_tests(dead, {}, now=1100.0 + builds.LIVE_STALE_S + 1) is None
    assert builds.live_tests(builds.Build("b2", "t", "me", "1", "/nowhere"), {}) is None


def test_a_pass_on_an_earlier_version_is_not_counted(tmp_path, monkeypatch):
    package = tmp_path / "rohan"
    package.mkdir()
    (package / "mind.py").write_text("A = 1\n")
    (package / "cases.py").write_text("")
    now = builds.build_lock.behaviour_sha(package)
    results = {
        "packageSha": now,
        "cases": [
            {"id": "T1", "passed": True, "packageSha": now},
            {"id": "T2", "passed": True, "packageSha": "an-earlier-rohan"},
            {"id": "T3", "passed": False, "packageSha": now},
        ],
    }
    (package / "TESTS.json").write_text(json.dumps(results))
    monkeypatch.setattr(builds, "_package_dir", lambda build, found: package)
    tests = builds._tests(builds.Build("b1", "R", "a@b", "1", "/w"), {"package": "x"})
    assert (tests["passed"], tests["earlier"], tests["total"]) == (1, 1, 3)
    assert [c["id"] for c in tests["failing"]] == ["T3"]


def test_an_aborted_build_is_not_started_again_after_a_restart(tmp_path, monkeypatch):
    """D13 was aborted, then came back 37 minutes later when its builder
    restarted: abort left it marked working."""
    monkeypatch.setattr(builds.settings, "ROLEPLAY_LAB_BUILDS_DIR", str(tmp_path))
    monkeypatch.setattr(builds, "_api", lambda build, method, path, **kw: None)
    sent = []
    monkeypatch.setattr(
        builds, "_prompt", lambda build, text, person: sent.append(build.id)
    )
    monkeypatch.setattr(builds, "working", lambda exclude="": [])
    builds.abort(_build(working=True))
    assert builds.get("b1").working is False
    monkeypatch.setattr(builds, "_peek", lambda build: None)  # the restart
    assert builds.look_after(builds.get("b1")) is None
    assert sent == []


def test_a_persons_reply_after_the_finish_opens_another_round(
    store, tmp_path, monkeypatch
):
    sent, aborted = store
    package = _rohan(tmp_path, monkeypatch, minutes=41)
    assert builds.look_after(_build()) == "wrapped"
    builds.send(builds.get("b1"), "Make the fixes you recommend.", "ankita", True)
    build = builds.get("b1")
    assert build.budget == "" and build.held_sha == "" and build.reopened == 1
    assert "the hold is lifted" in sent[-1][1]
    assert sent[-1][1].endswith("Make the fixes you recommend.")
    # The new round counts from the 41 minutes already worked.
    assert builds.look_after(build) is None
    assert builds.get("b1").reopened_min == pytest.approx(41)
    # A change to the character now stays.
    (package / "mind.py").write_text("OPENS = 'after one kind word'\n")
    assert builds.look_after(builds.get("b1")) is None
    assert (package / "mind.py").read_text() == "OPENS = 'after one kind word'\n"
    # At the end of the round it is asked to finish, and held, again.
    _worked(monkeypatch, 82)
    monkeypatch.setattr(
        builds, "roleplay_of", lambda build: {"code": "LAB-013", "package": "rohan"}
    )
    assert builds.look_after(builds.get("b1")) == "wrapped"
    assert builds.get("b1").held_sha


def test_the_labs_own_messages_never_lift_the_hold(store, monkeypatch):
    sent, aborted = store
    _build(budget="wrapped", held_sha="sha256:x")
    builds.send(builds.get("b1"), builds.RESUME_MESSAGE, "ankita")
    assert builds.get("b1").budget == "wrapped"
    assert builds.get("b1").held_sha == "sha256:x"


def test_a_reopened_build_gets_fresh_tries_on_each_situation(store, monkeypatch):
    sent, aborted = store
    _looping(monkeypatch, {"LAB-021-T07": builds.LOOP_LIMIT})
    _build(budget="stopped", held_sha="sha256:x")
    builds.send(builds.get("b1"), "One more go.", "ankita", True)
    assert builds.look_after(builds.get("b1")) is None
    _looping(monkeypatch, {"LAB-021-T07": 2 * builds.LOOP_LIMIT})
    assert builds.look_after(builds.get("b1")) == "halted"


def test_the_chat_shows_a_reopening_as_a_lab_note_then_the_persons_words():
    text = (
        builds.REOPEN_NOTE.format(person="ankita", minutes=40)
        + "Make the fixes you recommend."
    )
    message = {
        "info": {"id": "m9", "role": "user", "time": {"created": 1}},
        "parts": [{"type": "text", "text": text}],
    }
    note, words = builds.to_turns([message])
    assert (
        note["lab"]["kind"] == "reopened" and "40 more minutes" in note["lab"]["text"]
    )
    assert words["text"] == "Make the fixes you recommend." and words["lab"] is None


def test_a_look_begun_before_the_reply_does_not_undo_the_reopening(store, monkeypatch):
    sent, aborted = store
    _build(budget="wrapped", held_sha="sha256:x")
    stale = builds.get("b1")  # the Lab's look starts with this copy
    _worked(monkeypatch, 61)
    builds.send(builds.get("b1"), "One more round.", "ankita", True)
    # The look goes on with its old copy: it must not stop the reopened build.
    assert builds.look_after(stale) is None
    build = builds.get("b1")
    assert build.reopened == 1 and build.budget == "" and not aborted


def test_a_stale_write_keeps_the_reopening(store):
    _build(budget="wrapped", held_sha="sha256:x")
    stale = builds.get("b1")
    builds.send(builds.get("b1"), "One more round.", "ankita", True)
    stale.budget = "stopped"
    builds._update(stale)
    build = builds.get("b1")
    assert build.reopened == 1 and build.budget == "" and build.held_sha == ""
