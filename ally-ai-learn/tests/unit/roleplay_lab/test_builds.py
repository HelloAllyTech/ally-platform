"""The Lab's Build tab (builds.py): how a session reads back as a chat, which
roleplay a build is writing, and that the builder is off unless switched on."""

import json

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.dependencies import verify_api_key
from app.core.roleplay_lab import builds
from app.core.roleplay_lab.builds_router import router


def _message(role, parts, **info):
    return {"info": {"id": f"msg_{role}", "role": role, **info}, "parts": parts}


def test_a_session_reads_back_as_turns_with_one_line_per_tool():
    messages = [
        _message("user", [{"type": "text", "text": "A rider after an accident"}]),
        _message(
            "assistant",
            [
                {"type": "step-start"},
                {"type": "reasoning", "text": "thinking"},
                {"type": "text", "text": "Who is he calling?"},
                {"type": "text", "text": "hidden", "synthetic": True},
                {
                    "type": "tool",
                    "tool": "read",
                    "state": {
                        "status": "completed",
                        "input": {
                            "filePath": "/home/lab/builds/baae7c5a/"
                            "ally-ai-learn/app/x.md"
                        },
                    },
                },
                {
                    "type": "tool",
                    "tool": "bash",
                    "state": {
                        "status": "running",
                        "input": {"command": "pytest", "description": "Run tests"},
                    },
                },
            ],
            cost=0.01234,
            time={"created": 5},
        ),
        _message("assistant", [{"type": "step-start"}]),
        _message("assistant", [], error={"name": "MessageAbortedError"}),
    ]
    turns = builds.to_turns(messages)
    assert [t["role"] for t in turns] == ["user", "assistant", "assistant"]
    assert turns[0]["text"] == "A rider after an accident"
    reply = turns[1]
    assert reply["text"] == "Who is he calling?"
    assert reply["tools"] == [
        {"tool": "read", "status": "completed", "text": "app/x.md"},
        {"tool": "bash", "status": "running", "text": "Run tests"},
    ]
    assert reply["cost"] == 0.0123 and reply["at"] == 5
    assert turns[2]["error"] == "MessageAbortedError"


def test_it_finds_the_roleplay_a_build_writes(tmp_path, monkeypatch):
    app = tmp_path / builds.builder.APP
    package = app / "app" / "roleplays" / "rohit_after_the_accident"
    package.mkdir(parents=True)
    (package / "roleplay.py").write_text('manifest = M(code="LAB-011", id="rohit")\n')
    build = builds.Build("b1", "t", "me", "now", str(tmp_path))
    monkeypatch.setattr(
        builds,
        "files",
        lambda b: [
            {"status": "M", "path": f"{builds.builder.APP}/app/core/x.py"},
            {
                "status": "??",
                "path": f"{builds.builder.APP}/app/roleplays/"
                "rohit_after_the_accident/roleplay.py",
            },
        ],
    )
    assert builds.roleplay_of(build) == {
        "package": "rohit_after_the_accident",
        "code": "LAB-011",
    }
    monkeypatch.setattr(builds, "files", lambda b: [])
    assert builds.roleplay_of(build) is None


def test_every_route_is_closed_while_the_builder_is_off(monkeypatch):
    monkeypatch.setattr(builds.settings, "ROLEPLAY_LAB_BUILDER_ENABLED", False)
    app = FastAPI()
    app.include_router(router)
    app.dependency_overrides[verify_api_key] = lambda: None
    client = TestClient(app)
    assert client.get("/roleplay-lab/builds").status_code == 404
    assert client.post("/roleplay-lab/builds", json={}).status_code == 404
    assert client.get("/roleplay-lab/builds/abc").status_code == 404
    assert (
        client.post(
            "/roleplay-lab/builds/abc/messages", json={"text": "hi"}
        ).status_code
        == 404
    )


def test_it_is_off_by_default():
    from app.core.config import Settings

    assert Settings.model_fields["ROLEPLAY_LAB_BUILDER_ENABLED"].default is False


def test_a_build_lives_in_its_store(tmp_path, monkeypatch):
    monkeypatch.setattr(builds.settings, "ROLEPLAY_LAB_BUILDS_DIR", str(tmp_path))
    old = builds.Build("a", "Old", "me", "2026-12-15", "/w/a")
    new = builds.Build("b", "New", "me", "2026-12-16", "/w/b")
    builds._update(old)
    builds._update(new)
    assert [b.id for b in builds.list_builds()] == ["b", "a"]
    new.verify = {"status": "done", "ok": True}
    builds._update(new)
    assert builds.get("b").verify == {"status": "done", "ok": True}
    assert builds.get("missing") is None


# -- roleplay codes: builds side by side never take the same one ---------------------


def _roleplay(app_dir, package, code):
    folder = app_dir / "app" / "roleplays" / package
    folder.mkdir(parents=True)
    (folder / "roleplay.py").write_text(f'manifest = M(code="{code}")\n')


def _codes_setup(tmp_path, monkeypatch, written):
    """A repository with LAB-001..LAB-011, and ``written``: what each build's
    roleplay already says (build id -> code)."""
    repo_app = tmp_path / "repo" / builds.builder.APP
    for n in range(1, 12):
        _roleplay(repo_app, f"r{n}", f"LAB-{n:03d}")
    monkeypatch.setattr(builds.builder, "APP_DIR", repo_app)
    monkeypatch.setattr(builds.settings, "ROLEPLAY_LAB_BUILDS_DIR", str(tmp_path / "b"))
    monkeypatch.setattr(
        builds,
        "_written",
        lambda b: (
            {"package": f"p_{b.id}", "code": written[b.id]}
            if written.get(b.id)
            else None
        ),
    )


def _build(tmp_path, build_id, at, code=None):
    return builds.Build(
        build_id,
        f"Build {build_id}",
        "me",
        at,
        str(tmp_path / build_id),
        code=code,
    )


def test_builds_started_together_reserve_different_codes(tmp_path, monkeypatch):
    _codes_setup(tmp_path, monkeypatch, {})
    saved = {}
    for build_id, at in (("one", "1"), ("two", "2")):
        build = _build(tmp_path, build_id, at)
        build.code = builds._reserve(saved, build)
        saved[build_id] = build
    assert [saved["one"].code, saved["two"].code] == ["LAB-012", "LAB-013"]


def test_older_builds_get_codes_and_the_later_clash_is_named(tmp_path, monkeypatch):
    # Both wrote LAB-012 before codes were reserved: the first keeps it.
    _codes_setup(tmp_path, monkeypatch, {"widow": "LAB-012", "student": "LAB-012"})
    builds._save(
        {
            "widow": _build(tmp_path, "widow", "2026-12-16T12:08"),
            "student": _build(tmp_path, "student", "2026-12-16T12:32"),
        }
    )
    widow, student = builds.get("widow"), builds.get("student")
    assert (widow.code, student.code) == ("LAB-012", "LAB-013")
    assert builds.code_problem(widow) is None
    assert builds.code_problem(student) == (
        "The roleplay uses LAB-012, but this build's code is LAB-013. "
        "Ask the builder to change it to LAB-013."
    )
    # A new build skips both.
    new = _build(tmp_path, "new", "2026-12-16T13:00")
    assert builds._reserve(builds._load(), new) == "LAB-014"


def test_a_code_the_repository_already_uses_is_a_clash(tmp_path, monkeypatch):
    _codes_setup(tmp_path, monkeypatch, {"late": "LAB-011"})
    late = _build(tmp_path, "late", "1", code="LAB-011")
    builds._save({"late": late})
    assert builds.code_problem(late) == "LAB-011 is already used by the roleplay r11."


def test_the_builder_is_told_its_code():
    text = builds.SYSTEM.format(person="Ankita", code="LAB-013", concurrent=12)
    assert "This roleplay's code is LAB-013" in text
    assert "builder verify LAB-013" in text and "LAB-0NN" not in text


def test_the_agent_gets_its_providers_key_and_only_that(monkeypatch):
    monkeypatch.setattr(builds.settings, "ROLEPLAY_LAB_BUILDER_API_KEY", "k-1")
    monkeypatch.delenv("GOOGLE_GENERATIVE_AI_API_KEY", raising=False)
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    monkeypatch.setattr(
        builds.settings, "ROLEPLAY_LAB_BUILDER_MODEL", "google/gemini-3.1-pro"
    )
    env = builds._agent_env()
    assert env["GOOGLE_GENERATIVE_AI_API_KEY"] == "k-1"
    assert "ANTHROPIC_API_KEY" not in env
    monkeypatch.setattr(builds.settings, "ROLEPLAY_LAB_BUILDER_MODEL", "openai/gpt-5.5")
    assert "GOOGLE_GENERATIVE_AI_API_KEY" not in builds._agent_env()


def test_a_builds_model_calls_report_no_usage_to_core(monkeypatch):
    """Its cloud keys are removed, so each usage send would fail after retries
    on asyncio's shared threads and hold up every model call (a pre-check took
    3 minutes instead of 30 seconds)."""
    monkeypatch.setenv("LLM_USAGE_ENABLED", "true")
    assert builds._agent_env()["LLM_USAGE_ENABLED"] == "false"
    assert builds._check_env(None)["LLM_USAGE_ENABLED"] == "false"


def test_a_build_keeps_the_model_it_started_with(tmp_path):
    old = builds.Build("o", "t", "me", "1", str(tmp_path))
    new = builds.Build(
        "n",
        "t",
        "me",
        "2",
        str(tmp_path),
        model="google/gemini-3.1-pro-preview-customtools",
    )
    assert builds._model(old) == {"providerID": "openai", "modelID": "gpt-5.5"}
    assert builds._model(new) == {
        "providerID": "google",
        "modelID": "gemini-3.1-pro-preview-customtools",
    }


def test_a_turn_cut_off_by_a_restart_reads_as_interrupted():
    def last(**info):
        return [_message("user", []), _message("assistant", [], **info)]

    assert builds.interrupted(last(finish="tool-calls"))
    assert builds.interrupted(last())  # never finished
    assert not builds.interrupted(last(finish="stop"))
    assert not builds.interrupted(last(error={"name": "MessageAbortedError"}))
    assert not builds.interrupted([_message("user", [])])  # "didn't answer"
    assert not builds.interrupted([])


# -- no spending cap: a build runs until its work is done ------------------------


def _costing(monkeypatch, cost, busy=True):
    turn = {"type": "text", "text": "Running the cases."}
    messages = [_message("assistant", [turn], cost=cost)]
    calls = []

    def api(build, method, path, **kwargs):
        calls.append(path)
        if path.endswith("/message"):
            return messages
        if path == "/session/status":
            return {"s1": {"type": "busy" if busy else "idle"}}
        return None

    monkeypatch.setattr(builds, "_api", api)
    monkeypatch.setattr(builds, "_update", lambda b: None)
    return calls


def test_a_costly_build_is_never_stopped_for_what_it_spends(tmp_path, monkeypatch):
    calls = _costing(monkeypatch, 40.0)
    monkeypatch.setattr(builds, "working", lambda exclude="": [])
    build = builds.Build("b1", "t", "me", "1", str(tmp_path))
    build.session_id = "s1"
    state = builds.conversation(build)
    assert state["busy"] and state["costUsd"] == 40.0
    assert "/session/s1/abort" not in calls
    assert not {"budgetUsd", "overBudget", "stoppedForBudget"} & set(state)
    builds.send(build, "carry on", "Ankita")
    assert calls[-1] == "/session/s1/prompt_async"


def test_an_old_build_record_with_a_budget_still_loads():
    build = builds._build(
        {
            "id": "o",
            "title": "t",
            "created_by": "me",
            "created_at": "1",
            "folder": "/x",
            "budget_usd": 5.0,
            "stopped_for_budget": True,
        }
    )
    assert build.id == "o" and not hasattr(build, "budget_usd")


def test_the_progress_names_the_roleplay_not_its_twist():
    source = (
        'MOTHER = Curveball(key="m", title="Mother calls")\n'
        'manifest = RoleplayManifest(\n    id="k", title="Kavya, exam stress",\n)\n'
    )
    assert builds.manifest_title(source).group(1) == "Kavya, exam stress"


def test_the_builder_is_told_how_to_fix_a_failing_case():
    text = builds.SYSTEM.format(person="Ankita", code="LAB-013", concurrent=12)
    # Twists the Lab can see and count.
    assert "ING-007 Curveball" in text
    # The reason decides the fix: wording, ending, or a question for the person.
    assert '"not labelled <skill>"' in text and "leave the\n  character alone" in text
    assert "does not accept the ending" in text
    assert "stop and ask Ankita in one plain question" in text
    assert "After three tries on the same case, stop" in text
    assert "two counselor turns, not one" in text


def test_the_builder_is_told_to_work_quickly():
    text = builds.SYSTEM.format(person="Ankita", code="LAB-013", concurrent=12)
    assert "--concurrent 12" in text
    # The fast runner, at most 14 own cases, and only the failing cases again.
    assert "app.core.roleplay_lab.case_rounds LAB-013" in text
    assert "at most 14 cases of your own" in text
    assert "It decides what to run: every case the first\n  time" in text
    # A 3 of 5 is luck until a re-run says otherwise.
    assert "re-run it alone, unchanged, before touching anything" in text
    assert "At about 40 minutes the Lab will ask you to finish" in text
    # The style check never gates the real one.
    assert "Never chain the pre-check or the case runs after `make lint`" in text
    # The default; a server may tune it (a shared one plays fewer at once).
    default = type(builds.settings).model_fields["ROLEPLAY_LAB_BUILD_CASE_CONCURRENT"]
    assert default.default == 12


def test_the_agents_commands_may_run_as_long_as_a_case_run():
    env = builds._agent_env("openai/gpt-5.5")
    assert int(env["OPENCODE_EXPERIMENTAL_BASH_DEFAULT_TIMEOUT_MS"]) >= 15 * 60 * 1000


def _progress_build(tmp_path, tests=None, cases=3, verify=None):
    app = tmp_path / "ally-ai-learn" / "app" / "roleplays" / "meena"
    app.mkdir(parents=True)
    (app / "roleplay.py").write_text('M(code="LAB-015", title="Meena, 42")\n')
    ids = ", ".join(f'"LAB-015-T0{n}"' for n in range(1, cases + 1))
    (app / "cases.py").write_text(f"CASES = [{ids}]\n")
    if tests is not None:
        (app / "TESTS.json").write_text(json.dumps({"cases": tests}))
    build = builds.Build("b1", "t", "me", "1", str(tmp_path), verify=verify or {})
    return build, {"package": "meena", "code": "LAB-015"}


def _states(progress):
    return {s["key"]: s["state"] for s in progress["steps"]}


def test_progress_waits_on_the_person_while_the_brief_is_agreed(tmp_path, monkeypatch):
    build = builds.Build("b1", "t", "me", "1", str(tmp_path))
    monkeypatch.setattr(builds, "files", lambda b: [])
    progress = builds.progress(build, {"busy": False, "doing": None}, None)
    assert _states(progress) == {
        "brief": "waiting",
        "write": "todo",
        "test": "todo",
        "check": "todo",
    }
    progress = builds.progress(build, {"busy": True, "doing": None}, None)
    assert _states(progress)["brief"] == "active"


def test_progress_counts_the_situations_that_pass(tmp_path, monkeypatch):
    monkeypatch.setattr(builds, "files", lambda b: [{"status": "A", "path": "x"}])
    ran = [{"passed": True}, {"passed": False}, {"passed": True}]
    build, found = _progress_build(tmp_path, tests=ran)
    progress = builds.progress(build, {"busy": True, "doing": "cases"}, found)
    assert _states(progress) == {
        "brief": "done",
        "write": "done",
        "test": "active",
        "check": "todo",
    }
    detail = progress["steps"][2]["detail"]
    assert (detail["total"], detail["ran"], detail["passed"]) == (3, 3, 2)
    assert [c["passes"] for c in detail["failing"]] == [None]  # the one that failed
    assert progress["title"] == "Meena, 42" and progress["doing"] == "cases"


def test_progress_asks_for_the_check_then_says_ready(tmp_path, monkeypatch):
    monkeypatch.setattr(builds, "files", lambda b: [{"status": "A", "path": "x"}])
    ran = [{"passed": True}] * 3
    build, found = _progress_build(tmp_path, tests=ran)
    idle = {"busy": False, "doing": None}
    progress = builds.progress(build, idle, found)
    assert _states(progress)["check"] == "waiting" and not progress["readyToPublish"]
    build.verify = {"status": "done", "ok": False}
    assert _states(builds.progress(build, idle, found))["check"] == "failed"
    build.verify = {"status": "done", "ok": True}
    progress = builds.progress(build, idle, found)
    assert set(_states(progress).values()) == {"done"} and progress["readyToPublish"]


def test_it_says_what_the_running_command_is_doing():
    def tool(command, status="running"):
        part = {
            "type": "tool",
            "state": {"status": status, "input": {"command": command}},
        }
        return {"info": {}, "parts": [part]}

    assert (
        builds.running([tool("poetry run python -m x.case_runner LAB-015")]) == "cases"
    )
    assert builds.running([tool("python -m x.devtools.precheck LAB-015")]) == "precheck"
    assert builds.running([tool("make lint")]) is None
    assert builds.running([tool("x.case_runner", status="completed")]) is None


def test_asking_whether_the_builder_is_on_reads_no_build(monkeypatch):
    """The Build tab's list asks only this: it must answer at once, whatever
    the builds, and 404 while the builder is off."""
    app = FastAPI()
    app.include_router(router)
    app.dependency_overrides[verify_api_key] = lambda: None
    client = TestClient(app)
    monkeypatch.setattr(builds.settings, "ROLEPLAY_LAB_BUILDER_ENABLED", True)
    monkeypatch.setattr(builds, "start_housekeeping", lambda: None)

    def no_reading(*args, **kwargs):
        raise AssertionError("the on check must not read any build")

    monkeypatch.setattr(builds, "list_builds", no_reading)
    monkeypatch.setattr(builds, "get", no_reading)
    response = client.get("/roleplay-lab/builds/on")
    assert response.status_code == 200 and response.json() == {"on": True}
    monkeypatch.setattr(builds.settings, "ROLEPLAY_LAB_BUILDER_ENABLED", False)
    assert client.get("/roleplay-lab/builds/on").status_code == 404


def test_a_slow_agent_shows_the_last_chat_not_an_error(tmp_path, monkeypatch):
    """One blip of a busy agent must not read as "the builder can't be reached"."""
    _costing(monkeypatch, 1.0)
    build = builds.Build("slow1", "t", "me", "1", str(tmp_path))
    build.session_id = "s1"
    first = builds.conversation(build)

    def slow(build, method, path, **kwargs):
        raise httpx.ReadTimeout("timed out")

    monkeypatch.setattr(builds, "_api", slow)
    assert builds.conversation(build) == first


def test_a_slow_agent_with_no_chat_kept_still_fails(tmp_path, monkeypatch):
    """Just restarted, nothing kept: never hand back an empty chat."""

    def slow(build, method, path, **kwargs):
        raise httpx.ReadTimeout("timed out")

    monkeypatch.setattr(builds, "_api", slow)
    build = builds.Build("slow2", "t", "me", "1", str(tmp_path))
    build.session_id = "s1"
    with pytest.raises(httpx.ReadTimeout):
        builds.conversation(build)
