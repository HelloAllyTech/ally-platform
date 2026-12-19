"""What the Build tab says the builder is doing, read from its tool calls."""

from app.core.roleplay_lab import build_activity, builds

NOW = 10_000_000


def _call(tool, start, status="completed", **given):
    return {
        "type": "tool",
        "tool": tool,
        "state": {
            "status": status,
            "input": given,
            "time": {"start": start, "end": None if status == "running" else start + 5},
        },
    }


def _messages(*parts):
    return [{"info": {"role": "assistant"}, "parts": list(parts)}]


def test_each_tool_call_has_a_plain_kind():
    def kind(tool, **given):
        return build_activity.kind_of(_call(tool, 0, **given))

    assert kind("bash", command="python -m app.core.roleplay_lab.case_runner X") == (
        "cases",
        [],
    )
    assert kind("bash", command="python -m ...case_runner X --case A --case B") == (
        "retest",
        ["A", "B"],
    )
    assert kind("bash", command="python -m ...devtools.precheck LAB-017")[0] == (
        "precheck"
    )
    assert kind("bash", command="make fix && make lint")[0] == "tidy"
    assert kind("bash", command="python -m ...devtools.builder verify X")[0] == "check"
    assert kind("bash", command="ls app/roleplays")[0] == "reading"
    assert kind("edit", filePath="/b/app/roleplays/x/cases.py")[0] == "tests"
    assert kind("write", filePath="/b/app/roleplays/x/persona.md")[0] == "writing"
    assert kind("grep", pattern="MS-")[0] == "reading"


def test_a_running_command_is_what_it_is_doing_and_since_when():
    raw = build_activity.read(
        _messages(
            _call("edit", NOW - 90_000, filePath="x/persona.md"),
            _call(
                "bash", NOW - 60_000, status="running", command="case_runner --case T01"
            ),
        ),
        NOW,
    )
    assert raw["now"] == "retest" and raw["cases"] == ["T01"]
    assert raw["sinceMs"] == NOW - 60_000


def test_editing_and_tidying_read_as_one_stretch_of_work():
    raw = build_activity.read(
        _messages(
            _call("bash", NOW - 600_000, command="case_runner X"),
            _call("edit", NOW - 300_000, filePath="x/persona.md"),
            _call("bash", NOW - 200_000, command="make fix && make lint"),
            _call("edit", NOW - 20_000, filePath="x/persona.md"),
        ),
        NOW,
    )
    assert raw["now"] == "writing" and raw["sinceMs"] == NOW - 300_000


def test_nothing_running_for_a_while_is_thinking():
    raw = build_activity.read(
        _messages(_call("edit", NOW - 5 * 60_000, filePath="x/persona.md")), NOW
    )
    assert raw["now"] == "thinking"


def _tests(failing=(), ran=16):
    return {
        "total": 16,
        "ran": ran,
        "passed": ran - len(failing),
        "failing": [{"id": f} for f in failing],
        "titles": {"T01": "Real warmth takes a little heat out"},
    }


def test_changing_the_roleplay_after_a_test_run_is_fixing():
    raw = {"now": "writing", "cases": [], "sinceMs": NOW, "tidyRuns": 0, "retests": {}}
    assert builds._activity(raw, _tests(ran=0), NOW)["now"] == "writing"
    assert builds._activity(raw, _tests(["T01"]), NOW)["now"] == "fixing"


def test_it_says_when_the_builder_seems_to_go_in_circles():
    base = {"now": "retest", "cases": ["T01"], "sinceMs": NOW, "tidyRuns": 0}
    looped = builds._activity({**base, "retests": {"T01": 3}}, _tests(["T01"]), NOW)
    assert looped["stuck"] == {
        "kind": "retest",
        "id": "T01",
        "title": "Real warmth takes a little heat out",
        "times": 3,
    }
    assert looped["cases"] == [
        {"id": "T01", "title": "Real warmth takes a little heat out"}
    ]
    # Re-run often but passing now: not stuck.
    assert (
        builds._activity({**base, "retests": {"T01": 3}}, _tests(), NOW)["stuck"]
        is None
    )
    tidy = builds._activity(
        {**base, "now": "tidy", "tidyRuns": 3, "retests": {}}, _tests(), NOW
    )
    assert tidy["stuck"] == {"kind": "tidy", "times": 3}
    quiet = builds._activity(
        {**base, "now": "thinking", "sinceMs": NOW - 12 * 60_000, "retests": {}},
        _tests(),
        NOW,
    )
    assert quiet["stuck"] == {"kind": "quiet", "minutes": 12}


def test_case_titles_are_read_from_one_string_or_several():
    source = """
    Case(
        id="LAB-017-T01",
        title="Real warmth takes a little heat out",
    ),
    Case(
        id="LAB-017-T11",
        title=(
            "A listener hears the anger, "
            "and the secret opens"
        ),
    ),
    """
    assert builds.case_titles(source) == {
        "LAB-017-T01": "Real warmth takes a little heat out",
        "LAB-017-T11": "A listener hears the anger, and the secret opens",
    }


def test_a_try_is_a_re_run_after_a_change():
    def run(*cases):
        command = "python -m app.core.roleplay_lab.case_rounds LAB-017 " + " ".join(
            f"--case {c}" for c in cases
        )
        return {
            "type": "tool",
            "tool": "bash",
            "state": {"input": {"command": command}},
        }

    edit = {"type": "tool", "tool": "edit", "state": {"input": {"filePath": "mind.py"}}}
    parts = [
        run("T07", "T08"),  # the first run of them: no change yet
        edit,
        run("T07", "T08"),  # one try for each, in one run
        run("T07"),  # unchanged, to pool runs: not a try
        edit,
        edit,
        run("T07"),
    ]
    raw = build_activity.read([{"parts": parts}], 0)
    assert raw["tries"] == {"T07": 2, "T08": 1}
    assert raw["retests"] == {"T07": 4, "T08": 2}


def test_a_run_that_lets_the_runner_choose_counts_its_situations():
    """D10's builder re-ran with no --case 17 times (case_rounds then runs the
    failing ones) and the loop-stop counted none of it."""

    def run(*failing, done=True):
        state = {
            "input": {
                "command": "poetry run python -m app.core.roleplay_lab."
                "case_rounds LAB-020 --concurrent 20"
            }
        }
        if done:
            state["output"] = (
                "\n".join(
                    f"FAIL {c} 0/10 (needs 8) A listener reaches the debt"
                    for c in failing
                )
                + "\nPASS LAB-020-T03 5/5 (needs 4) Told he is weak\n2 of 3 cases pass."
            )
        return {"type": "tool", "tool": "bash", "state": state}

    edit = {"type": "tool", "tool": "edit", "state": {"input": {"filePath": "mind.py"}}}
    parts = [
        run("LAB-020-T09"),
        edit,
        run("LAB-020-T09", "LAB-020-T01"),
        edit,
        run("LAB-020-T09"),
        edit,
        run(done=False),  # still running: nothing printed yet
    ]
    raw = build_activity.read([{"parts": parts}], 0)
    assert raw["tries"]["LAB-020-T09"] == 2 and raw["tries"]["LAB-020-T01"] == 1
    assert raw["tries"]["LAB-020-T03"] == 2  # ran (and passed) both times
    # What the Build tab says it is re-running stays what the agent named.
    assert all(c["cases"] == [] for c in build_activity._calls([{"parts": parts}]))
