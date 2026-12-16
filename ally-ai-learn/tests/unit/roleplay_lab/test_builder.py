"""The builder's own check (devtools.builder): what it lets a build change, and
how it reports. Its roleplay checks reuse the Lab's own, tested elsewhere."""

import json

from app.core.roleplay_lab.devtools import builder
from app.core.roleplay_lab.devtools.builder import Check, Report

PKG = "rohit_after_the_accident"


def test_a_build_may_change_only_its_package_its_test_and_the_registry():
    changed = [
        f"ally-ai-learn/app/roleplays/{PKG}/persona.md",
        f"ally-ai-learn/app/roleplays/{PKG}/prompts/actor.md",
        f"ally-ai-learn/app/roleplays/{PKG}/__pycache__/roleplay.cpython-312.pyc",
        f"ally-ai-learn/tests/unit/roleplays/test_{PKG}.py",
        "ally-ai-learn/app/core/roleplay_lab/registry.py",
    ]
    assert builder.scope_problems(changed, PKG) == []


def test_anything_else_is_named():
    changed = [
        "ally-ai-learn/app/ingredients/skills.py",
        "ally-ai-learn/app/roleplays/arjun_laid_off/persona.md",
        f"ally-ai-learn/app/roleplays/{PKG}_v2/persona.md",
        "ally-ai-learn/tests/unit/roleplays/test_every_call.py",
    ]
    assert builder.scope_problems(changed, PKG) == sorted(
        f"changed outside the roleplay: {path}" for path in changed
    )


def test_the_registry_may_gain_one_entry_and_lose_nothing():
    one = (
        "+++ b/registry.py\n"
        '+    "rohit": (\n'
        '+        "app.roleplays.rohit:Rohit"\n'
        "+    ),\n"
    )
    assert builder.registry_problems(one) == []
    assert builder.registry_problems("") == []
    lost = (
        "--- a/registry.py\n"
        '-    "priya": "app.roleplays.priya:Priya",\n'
        '+    "x": "y",\n'
    )
    assert builder.registry_problems(lost) == ["the registry lost 1 line(s)"]
    many = "".join(f'+    "r{i}": "app.roleplays.r{i}:R",\n' for i in range(4))
    assert builder.registry_problems(many) == [
        "the registry gained 4 lines (one entry is at most 3)"
    ]


def test_the_report_is_ready_only_when_every_check_passes(tmp_path):
    passing = Report("LAB-011", PKG, [Check("scope", True), Check("lint", True)])
    assert passing.ok
    assert "**Ready for review**" in builder.render(passing)

    failing = Report(
        "LAB-011",
        PKG,
        [Check("scope", True), Check("story stamp", False, ["the story changed"])],
        build={"model": "openai/gpt-5.5", "minutes": 55.4, "cost_usd": 13.51},
    )
    text = builder.render(failing)
    assert "**Not ready**" in text
    assert "- FAIL story stamp\n  - the story changed" in text
    assert "openai/gpt-5.5 in 55.4 min, agent cost $13.51" in text

    builder.write_report(failing, str(tmp_path))
    saved = json.loads((tmp_path / "report.json").read_text())
    assert saved["ok"] is False and saved["checks"][1]["name"] == "story stamp"
    assert (tmp_path / "report.md").read_text() == text


def test_the_agent_cost_adds_up_its_steps(tmp_path):
    log = tmp_path / "run.jsonl"
    log.write_text(
        "\n".join(
            [
                json.dumps({"part": {"type": "step-finish", "cost": 0.5}}),
                json.dumps({"part": {"type": "text", "text": "hi"}}),
                "not json",
                json.dumps({"part": {"type": "step-finish", "cost": 1.25}}),
            ]
        )
    )
    assert builder.agent_cost(log) == 1.75
    assert builder.agent_cost(tmp_path / "missing.jsonl") == 0.0


def test_the_agent_may_not_rewrite_history_or_reach_out():
    rules = builder.OPENCODE_CONFIG["permission"]
    for command in ("git push*", "git commit*", "git reset*", "git checkout*"):
        assert rules["bash"][command] == "deny"
    assert rules["webfetch"] == rules["websearch"] == "deny"
    assert rules["external_directory"] == "deny"
    assert "stamp" in builder.BRIEF_RULES and "devtools.builder verify" in (
        builder.BRIEF_RULES.replace("\n  ", " ")
    )


def test_build_runs_opencode_locked_down_with_the_rules_added(tmp_path, monkeypatch):
    brief = tmp_path / "brief.md"
    brief.write_text("Build LAB-011, Rohit.")
    seen = {}

    def fake_run(cmd, cwd, env, stdout, stderr):
        seen.update(cmd=cmd, env=env, cwd=cwd)
        stdout.write(json.dumps({"part": {"type": "step-finish", "cost": 2.0}}) + "\n")
        return type("Done", (), {"returncode": 0})()

    monkeypatch.setattr(builder.subprocess, "run", fake_run)
    built = builder.build(
        str(brief), "LAB-011", PKG, model="openai/gpt-5.5", out=str(tmp_path / "out")
    )
    cmd = seen["cmd"]
    assert cmd[:6] == ["opencode", "run", "--auto", "-m", "openai/gpt-5.5", "--title"]
    prompt = cmd[-1]
    assert prompt.startswith("Build LAB-011, Rohit.")
    assert f"devtools.builder verify LAB-011\n  --package {PKG}" in prompt
    assert json.loads(seen["env"]["OPENCODE_CONFIG_CONTENT"]) == builder.OPENCODE_CONFIG
    assert seen["env"]["OPENCODE_DISABLE_EXTERNAL_SKILLS"] == "1"
    assert seen["cwd"] == builder.APP_DIR
    assert built["cost_usd"] == 2.0 and built["exit_code"] == 0


def test_nothing_in_the_agents_config_waits_for_a_person():
    permission = builder.OPENCODE_CONFIG["permission"]
    assert permission["question"] == "deny" and permission["doom_loop"] == "deny"
    assert "ask" not in json.dumps(permission)
