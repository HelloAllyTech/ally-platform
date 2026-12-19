"""Roleplays published from the Build tab (bundles.py): packed, checked, and
loaded by the worker without being in this repository."""

import base64
from pathlib import Path

import pytest

import app.roleplays as roleplays
from app.core.roleplay_lab import builds, bundles, registry
from app.core.roleplay_lab.contract import Roleplay

VIKRAM = Path(roleplays.__path__[0]) / "vikram_few_words"


def _as_published(package: str, roleplay_id: str, persona_extra: str = ""):
    """Vikram's files as if the Build tab had written them as ``package``."""
    files = bundles.pack(VIKRAM)["files"]
    out = {}
    for name, entry in files.items():
        if "text" in entry:
            text = entry["text"].replace("vikram_few_words", package)
            text = text.replace('"vikram-few-words"', f'"{roleplay_id}"')
            if name == "persona.md":
                text += persona_extra
            entry = {"text": text}
        out[name] = entry
    return out


@pytest.fixture
def ally_be(monkeypatch, tmp_path):
    """A pretend ally-be serving published roleplays, and a clean cache."""
    served = {}

    def get(path):
        if path == bundles.PUBLISHED_PATH:
            return {"roleplays": [dict(v, files=None) for v in served.values()]}
        roleplay_id = path.split("/")[-2]
        return served[roleplay_id]

    def publish(roleplay_id, package, files, sha=None):
        served[roleplay_id] = {
            "roleplayId": roleplay_id,
            "code": "LAB-099",
            "package": package,
            "version": len(served) + 1,
            "sha256": sha or bundles.file_hash(files),
            "files": files,
        }

    paths = list(roleplays.__path__)
    monkeypatch.setattr(bundles, "_get", get)
    monkeypatch.setattr(bundles, "cache_dir", lambda: tmp_path)
    monkeypatch.setattr(bundles, "_loaded", {})
    monkeypatch.setattr(bundles, "_index_at", 0.0)
    monkeypatch.setattr(
        bundles,
        "published_index",
        lambda refresh=False: {k: dict(v) for k, v in served.items()},
    )
    yield publish
    roleplays.__path__[:] = paths
    for name in [n for n in list(__import__("sys").modules) if "zz_published" in n]:
        del __import__("sys").modules[name]


def test_packing_keeps_every_file_and_skips_build_output(tmp_path):
    package = tmp_path / "p"
    (package / "prompts").mkdir(parents=True)
    (package / "roleplay.py").write_text("x = 1\n")
    (package / "prompts" / "actor.md").write_text("Speak.")
    (package / "portrait.webp").write_bytes(b"\xff\xd8\x00\x01")
    (package / "__pycache__").mkdir()
    (package / "__pycache__" / "roleplay.cpython-312.pyc").write_bytes(b"\x00")
    packed = bundles.pack(package)
    assert sorted(packed["files"]) == [
        "portrait.webp",
        "prompts/actor.md",
        "roleplay.py",
    ]
    assert packed["files"]["portrait.webp"] == {
        "base64": base64.b64encode(b"\xff\xd8\x00\x01").decode()
    }
    assert packed["sha256"] == bundles.file_hash(packed["files"])
    assert packed["sizeBytes"] == 6 + 6 + 4


def test_every_built_in_roleplay_keeps_to_the_allowed_imports():
    for package in sorted(Path(roleplays.__path__[0]).iterdir()):
        if package.is_dir() and package.name != "__pycache__":
            files = bundles.python_sources(bundles.pack(package)["files"])
            assert bundles.import_problems(files, package.name) == [], package.name


def test_code_that_reaches_outside_the_ingredients_is_refused():
    code = (
        "import os\n"
        "from subprocess import run\n"
        "from livekit.agents import llm, cli\n"
        "from app.roleplays.someone_else.mind import X\n"
        "from app.core.config import settings\n"
        "open('/etc/passwd')\n"
        "eval('1')\n"
        "().__class__.__subclasses__()\n"
    )
    problems = bundles.import_problems({"mind.py": code}, "mine")
    assert len(problems) == 8
    assert (
        bundles.import_problems(
            {"mind.py": "from livekit.agents import llm\nfrom .persona import P\n"},
            "mine",
        )
        == []
    )


def test_the_worker_plays_a_published_roleplay(ally_be):
    ally_be(
        "zz-published-vikram",
        "zz_published_vikram",
        _as_published("zz_published_vikram", "zz-published-vikram"),
    )
    cls = registry.load_roleplay("zz-published-vikram")
    assert cls is not None and issubclass(cls, Roleplay)
    assert cls.manifest.id == "zz-published-vikram"
    assert registry.portrait_file(cls) is not None  # files beside it load too
    assert "zz-published-vikram" in registry.published_ids()


def test_a_new_version_replaces_the_old_one_in_the_same_process(ally_be):
    package = "zz_published_vikram"
    ally_be(
        "zz-published-vikram", package, _as_published(package, "zz-published-vikram")
    )
    first = registry.load_roleplay("zz-published-vikram")
    first_dir = registry.portrait_file(first).parent
    ally_be(
        "zz-published-vikram",
        package,
        _as_published(package, "zz-published-vikram", "\nVersion two.\n"),
    )
    second = registry.load_roleplay("zz-published-vikram")
    second_dir = registry.portrait_file(second).parent
    assert second is not first and second_dir != first_dir
    assert "Version two." in (second_dir / "persona.md").read_text()
    # Only the new version stays on the search path.
    assert str(first_dir.parent) not in roleplays.__path__
    assert str(second_dir.parent) in roleplays.__path__


def test_the_worker_refuses_tampered_or_unsafe_files(ally_be):
    files = _as_published("zz_published_a", "zz-a")
    ally_be("zz-a", "zz_published_a", files, sha="0" * 64)  # hash does not match
    assert registry.load_roleplay("zz-a") is None
    bad = dict(files, **{"mind.py": {"text": "import os\n"}})
    ally_be("zz-b", "zz_published_b", bad)
    assert registry.load_roleplay("zz-b") is None
    escape = dict(files, **{"../../evil.py": {"text": "x = 1\n"}})
    ally_be("zz-c", "zz_published_c", escape)
    assert registry.load_roleplay("zz-c") is None
    ally_be("zz-d", "vikram_few_words", files)  # a built-in's name
    assert registry.load_roleplay("zz-d") is None


def _build_with_vikram(tmp_path, monkeypatch, verify):
    app = tmp_path / builds.builder.APP / "app" / "roleplays"
    target = app / "vikram_few_words"
    target.mkdir(parents=True)
    for name, entry in bundles.pack(VIKRAM)["files"].items():
        (target / name).parent.mkdir(parents=True, exist_ok=True)
        (target / name).write_bytes(bundles._raw(entry))
    build = builds.Build(
        "b1",
        "t",
        "me",
        "1",
        str(tmp_path),
        code="LAB-009",
        verify=verify,
    )
    found = {"package": "vikram_few_words", "code": "LAB-009"}
    monkeypatch.setattr(builds, "roleplay_of", lambda b: found)
    monkeypatch.setattr(builds, "code_problem", lambda b: None)
    return build, bundles.pack(target)["sha256"]


def test_a_build_publishes_only_what_its_check_passed_on(tmp_path, monkeypatch):
    build, sha = _build_with_vikram(tmp_path, monkeypatch, {})
    assert builds.package(build)["problems"] == [
        "Run the check, and publish once it passes."
    ]
    draft = builds.package(build, draft=True)
    assert draft["ok"] and draft["roleplayId"] == "vikram-few-words"
    build.verify = {"status": "done", "ok": True, "sha256": "0" * 64}
    assert builds.package(build)["problems"] == [
        "The roleplay changed since its check passed: run it again."
    ]
    build.verify = {"status": "done", "ok": True, "sha256": sha, "markdown": "ok"}
    ready = builds.package(build)
    assert ready["ok"] and ready["code"] == "LAB-009" and ready["sha256"] == sha
    assert ready["checkReport"] == "ok"


def test_packing_leaves_out_a_file_gone_since_listed(tmp_path, monkeypatch):
    package = tmp_path / "p"
    package.mkdir()
    (package / "roleplay.py").write_text("x = 1\n")
    gone = package / "roleplay.py.isorted"
    gone.write_text("x")
    listed = sorted(package.rglob("*"))
    gone.unlink()
    monkeypatch.setattr(type(package), "rglob", lambda self, pattern: iter(listed))
    monkeypatch.setattr(type(package), "is_file", lambda self: True)
    packed = bundles.pack(package)
    assert sorted(packed["files"]) == ["roleplay.py"]
    assert packed["sha256"] == bundles.file_hash(packed["files"])


def test_a_published_roleplay_shows_the_ingredients_it_pins(ally_be):
    from app.ingredients import catalog as ingredients

    ally_be(
        "zz-published-vikram",
        "zz_published_vikram",
        _as_published("zz_published_vikram", "zz-published-vikram"),
    )
    cls = registry.load_roleplay("zz-published-vikram")
    users = ingredients.used_by()
    for pin in cls.manifest.ingredients:
        code = pin.split("@")[0]
        assert any(u["title"] == cls.manifest.title for u in users[code]), code
