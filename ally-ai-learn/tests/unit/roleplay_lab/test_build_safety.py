"""What keeps a build safe to run on a production server: no secrets in its
copy or its agent's environment, one working build at a time, idle agents
stopped, spending reported, and commands that reach out refused."""

import pytest

from app.core.roleplay_lab import builds, workspace
from app.core.roleplay_lab.devtools import builder

SECRETS = {
    "DATABASE_URL": "postgres://ally:hunter2@db:5432/ally",
    "AWS_SECRET_ACCESS_KEY": "aws",
    "AWS_ACCESS_KEY_ID": "aws-id",
    "LIVEKIT_API_SECRET": "lk",
    "LIVEKIT_API_KEY": "lk-key",
    "SLACK_ALERTS_API_TOKEN": "xoxb",
    "CORE_SERVICE_API_KEY": "core",
    "DEEPGRAM_API_KEY": "dg",
    "GOOGLE_APPLICATION_CREDENTIALS": "/srv/sa.json",
    "REDIS_URL": "redis://:pw@redis:6379",
    "SOME_URL": "https://user:pw@example.com/x",
}
KEPT = {
    "OPENAI_API_KEY": "sk-1",
    "GOOGLE_API_KEY": "g-1",
    "PATH": "/usr/bin",
    "HOME": "/home/lab",
    "CORE_SERVICE_BASE_URL": "http://be:8001",
    "ENVIRONMENT": "production",
    "LIVEKIT_URL": "wss://livekit",
    "LIVEKIT_LOG_LEVEL": "info",
}


def test_a_builds_environment_keeps_model_keys_and_blanks_every_other_secret():
    # Kept by name, so settings that must be set still load, but never the value.
    assert workspace.safe_env({**SECRETS, **KEPT}) == {
        **{name: workspace.removed(value) for name, value in SECRETS.items()},
        **KEPT,
    }


def test_a_builds_copy_holds_a_dotenv_without_the_secrets(tmp_path):
    source = tmp_path / "service"
    (source / "app").mkdir(parents=True)
    (source / "app" / "x.py").write_text("x = 1\n")
    lines = [f"{k}={v}" for k, v in {**SECRETS, **KEPT}.items()]
    (source / ".env").write_text(
        "# settings\n" + "\n".join(lines) + "\nexport AWS_REGION=x\n"
    )
    app = workspace.make(source, tmp_path / "build")
    copied = (app / ".env").read_text()
    for name, value in SECRETS.items():
        blank = workspace.removed(value)
        assert f"{name}={blank}" in copied and f"={value}" not in copied
    assert f"export AWS_REGION={workspace.REMOVED}" in copied
    assert "OPENAI_API_KEY=sk-1" in copied and "# settings" in copied


def test_a_removed_address_is_still_an_address_so_the_service_starts():
    # boto3 builds its SQS client from AWS_ENDPOINT_URL when the app is
    # imported; plain text there broke every build's unit tests.
    import boto3

    blank = workspace.safe_env({"AWS_ENDPOINT_URL": "http://localstack:4566"})
    url = blank["AWS_ENDPOINT_URL"]
    assert url == workspace.REMOVED_URL and "localstack" not in url
    boto3.client(
        "sqs",
        endpoint_url=url,
        region_name="ap-south-1",
        aws_access_key_id=workspace.REMOVED,
        aws_secret_access_key=workspace.REMOVED,
    )
    assert workspace.removed("hunter2") == workspace.REMOVED


def test_the_agent_never_gets_the_services_secrets(monkeypatch):
    for name, value in SECRETS.items():
        monkeypatch.setenv(name, value)
    monkeypatch.setattr(builds.settings, "OPENAI_API_KEY", "sk-live")
    env = builds._agent_env("openai/gpt-5.5")
    assert all(env[name] == workspace.removed(v) for name, v in SECRETS.items())
    assert env["OPENAI_API_KEY"] == "sk-live"


def test_the_agent_may_not_reach_other_machines_or_read_secrets():
    rules = builder.OPENCODE_CONFIG["permission"]["bash"]
    for pattern in (
        "sudo*",
        "docker*",
        "curl*",
        "wget*",
        "ssh*",
        "printenv*",
        "*/proc/*",
        "*.env*",
        "*credentials*",
    ):
        assert rules[pattern] == "deny", pattern


# -- one working build at a time -----------------------------------------------------


def _build(build_id, **over):
    build = builds.Build(build_id, "t", "me", "1", "/x", session_id="s1", code="LAB-1")
    for key, value in over.items():
        setattr(build, key, value)
    return build


def test_a_message_waits_while_another_build_works(monkeypatch):
    mine, other = _build("mine"), _build("other")
    monkeypatch.setattr(builds.settings, "ROLEPLAY_LAB_MAX_WORKING_BUILDS", 1)
    monkeypatch.setattr(builds, "list_builds", lambda: [mine, other])
    monkeypatch.setattr(
        builds, "_peek", lambda b: {"busy": b.id == "other", "messages": []}
    )
    sent = []
    monkeypatch.setattr(builds, "_api", lambda *a, **k: sent.append(a))
    with pytest.raises(builds.TooManyBuilds, match="Another build is working"):
        builds.send(mine, "go on", "Ankita")
    assert sent == []
    # Its own work never counts against it, and no limit means no wait.
    builds.send(other, "go on", "Ankita")
    monkeypatch.setattr(builds.settings, "ROLEPLAY_LAB_MAX_WORKING_BUILDS", 0)
    builds.send(mine, "go on", "Ankita")
    assert len(sent) == 2


# -- housekeeping ----------------------------------------------------------------------

NOW = 1_800_000_000_000


def _state(monkeypatch, busy, cost, last_ms):
    messages = [
        {
            "info": {
                "id": "m",
                "role": "assistant",
                "cost": cost,
                "time": {"created": last_ms - 1000, "completed": last_ms},
            },
            "parts": [{"type": "text", "text": "Done."}],
        }
    ]
    monkeypatch.setattr(builds, "_peek", lambda b: {"busy": busy, "messages": messages})
    monkeypatch.setattr(builds, "_update", lambda b: None)
    stopped = []
    monkeypatch.setattr(builds, "stop", lambda b: stopped.append(b.id))
    return stopped


def test_spending_is_reported_each_time_it_passes_another_step(monkeypatch, caplog):
    monkeypatch.setattr(builds.settings, "ROLEPLAY_LAB_BUILD_COST_ALERT_USD", 15.0)
    build = _build("b1")
    _state(monkeypatch, busy=True, cost=16.2, last_ms=NOW)
    assert builds.look_after(build, NOW) == "alerted"
    assert build.alerted_usd == 15.0
    assert "has spent $16.20 so far and is still working" in caplog.text
    # Not again until it passes $30.
    assert builds.look_after(build, NOW) is None
    _state(monkeypatch, busy=True, cost=31.0, last_ms=NOW)
    assert builds.look_after(build, NOW) == "alerted" and build.alerted_usd == 30.0


def test_a_quiet_agent_is_stopped_and_a_working_one_never(monkeypatch):
    monkeypatch.setattr(builds.settings, "ROLEPLAY_LAB_BUILD_IDLE_STOP_MIN", 20)
    monkeypatch.setattr(builds.settings, "ROLEPLAY_LAB_BUILD_COST_ALERT_USD", 0)
    build = _build("b1")
    stopped = _state(monkeypatch, busy=False, cost=1, last_ms=NOW - 21 * 60_000)
    assert builds.look_after(build, NOW) == "stopped" and stopped == ["b1"]
    stopped = _state(monkeypatch, busy=False, cost=1, last_ms=NOW - 5 * 60_000)
    assert builds.look_after(build, NOW) is None and stopped == []
    stopped = _state(monkeypatch, busy=True, cost=1, last_ms=NOW - 60 * 60_000)
    assert builds.look_after(build, NOW) is None and stopped == []


def test_an_agent_that_is_not_running_is_left_alone(monkeypatch):
    monkeypatch.setattr(builds, "_peek", lambda b: None)
    assert builds.look_after(_build("b1"), NOW) is None
