"""A build's copy of the service and what it changed, with no git anywhere."""

import json

from app.core.roleplay_lab import builds, workspace
from app.core.roleplay_lab.devtools import builder

REGISTRY = "app/core/roleplay_lab/registry.py"


def _service(root):
    """A small stand-in for the service, with the clutter a checkout has."""
    app = root / "service"
    (app / "app" / "roleplays" / "rohit").mkdir(parents=True)
    (app / "app" / "roleplays" / "rohit" / "roleplay.py").write_text(
        'manifest = M(code="LAB-011")\n'
    )
    (app / "app" / "core" / "roleplay_lab").mkdir(parents=True)
    (app / REGISTRY).write_text('ROLEPLAYS = {\n    "rohit": "x",\n}\n')
    for clutter in (".git", ".venv/bin", "htmlcov", "app/__pycache__"):
        (app / clutter).mkdir(parents=True)
        (app / clutter / "junk").write_text("junk")
    (app / ".env").write_text("OPENAI_API_KEY=sk-1\nDB_PASSWORD=x\n")
    (app / "coverage.xml").write_text("<x/>")
    (app / "run.log").write_text("log")
    return app


def test_the_copy_is_named_for_the_service_and_leaves_clutter_out(tmp_path):
    copy = workspace.make(_service(tmp_path), tmp_path / "build")
    assert copy == tmp_path / "build" / "ally-ai-learn"
    assert (copy / "app" / "roleplays" / "rohit" / "roleplay.py").exists()
    for gone in (".git", ".venv", "htmlcov", "app/__pycache__", "coverage.xml"):
        assert not (copy / gone).exists(), gone
    # The agent's runs need the model key, never the others; the record lists none.
    assert (copy / ".env").read_text() == (
        f"OPENAI_API_KEY=sk-1\nDB_PASSWORD={workspace.REMOVED}\n"
    )
    assert not any(".env" in name for name in workspace.fingerprints(copy))


def test_it_reads_what_changed_against_the_start(tmp_path):
    copy = workspace.make(_service(tmp_path), tmp_path / "build")
    start = workspace.record(copy, tmp_path / "start.json")
    assert workspace.changes(copy, start) == []
    package = copy / "app" / "roleplays" / "meena"
    package.mkdir()
    (package / "roleplay.py").write_text('manifest = M(code="LAB-015")\n')
    (copy / "app" / "roleplays" / "rohit" / "roleplay.py").write_text("changed\n")
    (copy / REGISTRY).unlink()
    (copy / "app" / "__pycache__").mkdir(exist_ok=True)
    (copy / "app" / "__pycache__" / "x.pyc").write_text("cache")
    assert workspace.changes(copy, start) == [
        {"status": "D", "path": f"ally-ai-learn/{REGISTRY}"},
        {"status": "A", "path": "ally-ai-learn/app/roleplays/meena/roleplay.py"},
        {"status": "M", "path": "ally-ai-learn/app/roleplays/rohit/roleplay.py"},
    ]
    # The record is kept outside the copy, where the agent cannot rewrite it.
    assert json.loads((tmp_path / "start.json").read_text())["files"]


def test_the_registry_diff_shows_only_what_was_added(tmp_path):
    copy = workspace.make(_service(tmp_path), tmp_path / "build")
    start = workspace.record(copy, tmp_path / "start.json")
    (copy / REGISTRY).write_text(
        'ROLEPLAYS = {\n    "rohit": "x",\n    "meena": "y",\n}\n'
    )
    diff = workspace.diff(copy, start, f"ally-ai-learn/{REGISTRY}")
    assert builder.registry_problems(diff) == []
    assert '+    "meena": "y",' in diff
    (copy / REGISTRY).write_text("ROLEPLAYS = {}\n")
    lost = workspace.diff(copy, start, f"ally-ai-learn/{REGISTRY}")
    assert builder.registry_problems(lost)[0].startswith("the registry lost")


def test_the_check_reads_scope_from_the_start_record(tmp_path, monkeypatch):
    copy = workspace.make(_service(tmp_path), tmp_path / "build")
    record = tmp_path / "start.json"
    workspace.record(copy, record)
    monkeypatch.setattr(builder, "APP_DIR", copy)
    (copy / "app" / "roleplays" / "meena").mkdir()
    (copy / "app" / "roleplays" / "meena" / "roleplay.py").write_text("x\n")
    checks = {c.name: c for c in builder.start_checks("meena", record)}
    assert checks["scope"].ok and checks["registry"].ok
    (copy / "fix_lines.py").write_text("x\n")
    checks = {c.name: c for c in builder.start_checks("meena", record)}
    assert checks["scope"].details == [
        "changed outside the roleplay: ally-ai-learn/fix_lines.py"
    ]


def test_the_check_fails_without_a_start_record(tmp_path, monkeypatch):
    monkeypatch.delenv(builder.BASE_ENV, raising=False)
    checks = builder.start_checks("meena", builder.base_path(None))
    assert [c.ok for c in checks] == [False, False]
    assert "no record of where the build started" in checks[0].details[0]
    monkeypatch.setenv(builder.BASE_ENV, str(tmp_path / "start.json"))
    assert builder.base_path(None) == tmp_path / "start.json"


def test_a_build_kept_before_copies_still_loads(tmp_path, monkeypatch):
    monkeypatch.setattr(builds.settings, "ROLEPLAY_LAB_BUILDS_DIR", str(tmp_path))
    old = {
        "id": "baae7c5a",
        "title": "Meena",
        "created_by": "me",
        "created_at": "1",
        "worktree": "/b/baae7c5a",
        "branch": "lab-build/baae7c5a",
        "base_commit": "9dd1923b",
        "code": "LAB-015",
    }
    (tmp_path / "builds.json").write_text(json.dumps([old]))
    build = builds.get("baae7c5a")
    assert build.folder == "/b/baae7c5a" and build.start is None
    assert builds.files(build) == []


def test_a_new_build_is_a_plain_copy_with_its_start_record(tmp_path, monkeypatch):
    monkeypatch.setattr(builder, "APP_DIR", _service(tmp_path))
    monkeypatch.setattr(builds.settings, "ROLEPLAY_LAB_BUILDS_DIR", str(tmp_path / "b"))
    monkeypatch.setattr(builds, "_api", lambda *a, **k: {"id": "ses_1"})
    build = builds.create("Meena", "me", build_id="baae7c5a", code="LAB-015")
    copy = tmp_path / "b" / "baae7c5a" / "ally-ai-learn"
    assert build.folder == str(tmp_path / "b" / "baae7c5a")
    assert (copy / "app").is_dir() and not (copy / ".git").exists()
    assert build.start == str(tmp_path / "b" / "baae7c5a.start.json")
    assert builds.files(build) == []
    (copy / "app" / "roleplays" / "meena").mkdir()
    (copy / "app" / "roleplays" / "meena" / "roleplay.py").write_text(
        'manifest = M(code="LAB-015")\n'
    )
    assert builds.roleplay_of(build) == {"package": "meena", "code": "LAB-015"}
    assert "branch" not in json.dumps(
        json.loads((tmp_path / "b" / "builds.json").read_text())
    )


def test_a_roleplay_is_described_as_its_designer_sees_it():
    from app.core.roleplay_lab.devtools import describe
    from app.core.roleplay_lab.practice import find_roleplay

    vikram = describe.describe(find_roleplay("LAB-009"))
    assert vikram["title"] == "Vikram, after the flood took his shop's stock"
    assert [s["code"] for s in vikram["focusSkills"]] == ["MS-02"]
    assert [round(s["unlocksAt"], 2) for s in vikram["secrets"]] == [0.45, 0.7]
    assert vikram["story"].startswith("You are Vikram")
    assert vikram["tests"][0]["id"] == "LAB-009-T01" and vikram["problems"] == []
    # Twists are found by what they are, whatever the roleplay calls them.
    arjun = describe.describe(find_roleplay("LAB-002"))
    assert arjun["twists"] and all(t["title"] for t in arjun["twists"])


def test_the_preview_is_read_again_only_when_the_roleplay_changes(
    tmp_path, monkeypatch
):
    build = builds.Build("b1", "t", "me", "1", str(tmp_path))
    found = {"package": "meena", "code": "LAB-015"}
    sha = {"now": "a"}
    calls = []
    monkeypatch.setattr(builds, "roleplay_of", lambda b: found)
    monkeypatch.setattr(builds, "_package_hash", lambda b, f: sha["now"])
    monkeypatch.setattr(builds, "_portrait", lambda folder: None)
    monkeypatch.setattr(builds, "_previews", {})

    def describe(b, f):
        calls.append(sha["now"])
        if sha["now"] == "c":
            return {"problems": ["mind.py does not load yet"]}
        return {"title": f"Meena {sha['now']}", "problems": []}

    monkeypatch.setattr(builds, "_describe", describe)
    assert builds.preview(build)["title"] == "Meena a"
    assert builds.preview(build)["title"] == "Meena a" and calls == ["a"]
    sha["now"] = "b"
    assert builds.preview(build)["title"] == "Meena b" and calls == ["a", "b"]
    # Mid-edit it does not load: the last good reading stays, marked stale.
    sha["now"] = "c"
    stale = builds.preview(build)
    assert stale["title"] == "Meena b" and stale["stale"]
    assert stale["problems"] == ["mind.py does not load yet"]


def test_a_file_gone_since_listed_is_left_out_not_an_error(tmp_path, monkeypatch):
    """A tool's temporary file (isort's *.isorted) can vanish mid-read."""
    app = _service(tmp_path)
    gone = app / "app" / "roleplays" / "rohit" / "roleplay.py.isorted"
    gone.write_text("x")
    listed = list(workspace._files(app))
    gone.unlink()
    monkeypatch.setattr(workspace, "_files", lambda _app: iter(listed))
    found = workspace.fingerprints(app)
    assert "ally-ai-learn/app/roleplays/rohit/roleplay.py.isorted" not in found
    assert "ally-ai-learn/app/roleplays/rohit/roleplay.py" in found
