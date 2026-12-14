"""ING-028 test cases: their format, what must have one, the fingerprint and
the results file CI checks. No model is called here (the runner's tests are
in tests/unit/roleplay_lab/test_case_runner.py)."""

import json
import shutil
from dataclasses import replace

import pytest

from app.core.roleplay_lab.text import placeholders
from app.ingredients import cases
from app.ingredients.cases import Expect, Verdict
from app.roleplays.vikram_few_words import VikramFewWords as Vikram

CASES = cases.load_cases(Vikram)
SCRIPTED = next(c for c in CASES if c.id == "LAB-009-T06")
PLAYED = next(c for c in CASES if c.player == "fixer")


def _passing(roleplay=Vikram, of=CASES, **changes):
    data = {
        "roleplay": roleplay.manifest.code,
        "version": roleplay.manifest.version,
        "fingerprint": cases.fingerprint(roleplay),
        "cases": [{"id": c.id, "runs": cases.RUNS, "passes": cases.RUNS} for c in of],
    }
    data.update(changes)
    return data


# -- the format ----------------------------------------------------------------


def test_a_case_knows_its_kind_and_what_it_needs():
    assert SCRIPTED.kind == "scripted" and PLAYED.kind == "played"
    assert SCRIPTED.needed == cases.NEEDED
    assert replace(SCRIPTED, safety=True).needed == cases.RUNS
    assert SCRIPTED.expected_labels == ("MS-02.A1",)  # its own, by default
    assert PLAYED.expected_labels == ()
    assert replace(SCRIPTED, expect=Expect(labels=())).expected_labels == ()


@pytest.mark.parametrize(
    "change, problem",
    [
        ({"id": "LAB-001-T01"}, "id must be LAB-009-T"),
        ({"behaviour": "MS-05.B1"}, "MS-05.B1 is not assessed"),
        ({"expect": Expect(feelings={"trust": "up"})}, "no feeling 'trust'"),
        ({"expect": Expect(feelings={"openness": "higher"})}, "must be one of"),
        ({"expect": Expect(character="x", opens=("lottery",))}, "no secret"),
        ({"expect": Expect(character="x", not_labels=("MS-09.B1",))}, "MS-09.B1"),
        ({"move": " "}, "needs a behaviour and a move"),
        ({"history": (("caller", "Hi"),)}, "history lines are"),
        ({"expect": Expect()}, "say how the character responds"),
        ({"state": {"openness": 0.5}, "unlocked": ()}, "moneylender opens at"),
        ({"player": "nobody", "turns": 4}, "no practice player"),
    ],
)
def test_a_case_that_cannot_run_is_refused(change, problem):
    bad = replace(SCRIPTED, **change)
    found = cases.case_problems(Vikram, [bad])
    assert any(problem in p for p in found), found


def test_a_played_case_has_no_script_and_a_sensible_length():
    found = cases.case_problems(Vikram, [replace(PLAYED, turns=1, move="Hi")])
    assert any("2 to 20 turns" in p for p in found)
    assert any("no history or move" in p for p in found)


def test_two_cases_cannot_share_an_id():
    assert "two cases share an id" in cases.case_problems(Vikram, [SCRIPTED] * 2)


def test_vikrams_cases_are_well_formed_and_cover_his_focus():
    assert cases.case_problems(Vikram, CASES) == []
    assert cases.coverage_problems(Vikram, CASES) == []


def test_every_behaviour_the_safety_question_and_a_whole_call_need_a_case():
    found = cases.coverage_problems(Vikram, [SCRIPTED])
    assert any("MS-02.B1" in p for p in found)
    assert "MS-02.A1" not in " ".join(found)
    assert any("safety question" in p for p in found)
    assert any("no played case" in p for p in found)
    safety = next(c for c in CASES if c.behaviour == "MS-07.B1")
    not_safe = [c for c in CASES if c is not safety] + [replace(safety, safety=False)]
    assert any(
        "must be a safety case" in p for p in cases.coverage_problems(Vikram, not_safe)
    )


def test_a_start_puts_the_feelings_and_open_secrets_in_place():
    state = cases.fresh_state(Vikram)
    cases.set_start(
        state, replace(SCRIPTED, state={"openness": 1.4}, unlocked=("moneylender",))
    )
    assert state.openness == 1.0 and state.unlocked == ["moneylender"]
    assert cases.fresh_state(Vikram).openness == 0.10  # a fresh one each time


# -- one run, checked ----------------------------------------------------------


@pytest.mark.parametrize(
    "before, after, direction, ok",
    [
        (0.4, 0.46, "up", True),
        (0.4, 0.402, "up", False),
        (0.4, 0.3, "down", True),
        (0.4, 0.403, "same", True),
        (0.4, 0.4, "not_up", True),
        (0.4, 0.5, "not_up", False),
        (0.4, 0.3, "not_down", False),
    ],
)
def test_how_a_feeling_moved(before, after, direction, ok):
    assert cases.moved(before, after, direction) is ok


def test_the_code_checks_feelings_secrets_and_labels():
    ok = cases.outcome_failures(
        SCRIPTED,
        before={"openness": 0.40},
        after={"openness": 0.48},
        unlocked=["moneylender"],
        labels=["MS-02.A1"],
    )
    assert ok == []
    bad = cases.outcome_failures(
        SCRIPTED,
        before={"openness": 0.40},
        after={"openness": 0.40},
        unlocked=["failed_his_father"],
        labels=["MS-02.U2"],
    )
    assert bad == [
        "openness should be up: 0.4 → 0.4",
        "moneylender did not open",
        "failed_his_father opened",
        "not labelled MS-02.A1",
    ]
    with_not = replace(SCRIPTED, expect=Expect(character="x", not_labels=("MS-02.U2",)))
    assert cases.outcome_failures(
        with_not, before={}, after={}, unlocked=[], labels=["MS-02.U2", "MS-02.A1"]
    ) == ["labelled MS-02.U2"]


def test_the_judge_prompt_takes_exactly_what_the_code_passes():
    assert placeholders(cases.JUDGE_PROMPT) == {
        "about",
        "title",
        "what_happened",
        "expected",
    }
    assert "JSON" in cases.JUDGE_PROMPT


def test_the_judge_reads_the_line_and_the_reply_of_a_scripted_case():
    lines = [
        ("character", "Hello."),
        ("counselor", "Tell me more."),
        ("character", "Hmm."),
    ]
    system = cases.judge_messages(SCRIPTED, about="Vikram, 45", lines=lines)[0].content
    assert "The call so far:\nCaller: Hello." in system
    assert "The counselor then said:\nCounselor: Tell me more." in system
    assert "The caller replied:\nCaller: Hmm." in system
    assert SCRIPTED.expect.character in system and "Vikram, 45" in system
    assert "{{" not in system


def test_the_judge_reads_the_whole_call_of_a_played_case():
    lines = [("character", "Hello."), ("counselor", "Hi."), ("character", "Hmm.")]
    system = cases.judge_messages(PLAYED, about="Vikram", lines=lines)[0].content
    assert "The whole call:\nCaller: Hello.\nCounselor: Hi.\nCaller: Hmm." in system


def test_with_nothing_expected_the_judge_checks_only_that_it_sounds_real():
    quiet = replace(SCRIPTED, expect=Expect(feelings={"openness": "up"}))
    system = cases.judge_messages(quiet, about="V", lines=[("c", "a")] * 3)[0].content
    assert "judge only whether they sound real" in system
    unmet = Verdict(meets=False, realistic=True, reason="r")
    assert cases.verdict_failures(quiet, unmet) == []
    assert cases.verdict_failures(SCRIPTED, unmet) == [
        "the character did not do as expected: r"
    ]


def test_a_reply_that_does_not_sound_real_fails_and_so_does_no_verdict():
    fake = Verdict(meets=True, realistic=False, reason="a speech")
    assert cases.verdict_failures(SCRIPTED, fake) == ["did not sound real: a speech"]
    assert cases.verdict_failures(SCRIPTED, None) == ["the judge could not answer"]


# -- the fingerprint -----------------------------------------------------------


def test_the_fingerprint_covers_the_package_its_pins_and_the_runner():
    names = [name for name, _ in cases.fingerprint_files(Vikram)]
    assert "app/roleplays/vikram_few_words/roleplay.py" in names
    assert "app/roleplays/vikram_few_words/cases.py" in names
    assert "app/roleplays/vikram_few_words/prompts/actor.md" in names
    assert "app/ingredients/inner_state.py" in names  # ING-005, pinned
    assert "app/ingredients/prompts/case_judge.md" in names  # ING-028
    assert "app/ingredients/practice.py" in names  # ING-027
    assert not any(n.endswith(("JOURNAL.md", "TESTS.json")) for n in names)
    assert not any(n.startswith("ally-ai-learn/") for n in names)
    assert cases.fingerprint(Vikram) == cases.fingerprint(Vikram)


def test_any_change_to_the_code_changes_the_fingerprint(tmp_path, monkeypatch):
    package = tmp_path / "vikram_few_words"
    shutil.copytree(cases.package_dir(Vikram), package)
    monkeypatch.setattr(cases, "package_dir", lambda cls: package)
    monkeypatch.setattr(cases, "SERVICE", tmp_path)
    before = cases.fingerprint(Vikram)
    (package / "JOURNAL.md").write_text("changed")
    (package / cases.RESULTS_FILE).write_text("{}")
    assert cases.fingerprint(Vikram) == before
    (package / "persona.md").write_text("changed")
    assert cases.fingerprint(Vikram) != before


# -- the results CI checks -----------------------------------------------------


def test_results_for_this_code_that_all_pass_clear_it_to_ship():
    assert cases.result_problems(Vikram, CASES, _passing()) == []


@pytest.mark.parametrize(
    "results, problem",
    [
        (None, "no TESTS.json"),
        (_passing(fingerprint="sha256:old"), "is for different code"),
        (_passing(version="0.0.1"), "is for version 0.0.1"),
        (_passing(of=CASES[1:]), "LAB-009-T01 has no result"),
    ],
)
def test_missing_stale_or_partial_results_block_shipping(results, problem):
    found = cases.result_problems(Vikram, CASES, results)
    assert any(problem in p for p in found), found
    assert any("case_runner LAB-009" in p for p in found)


def test_a_failing_case_or_an_unknown_result_blocks_shipping():
    data = _passing()
    data["cases"][0]["passes"] = cases.NEEDED - 1
    data["cases"].append({"id": "LAB-009-T99", "runs": 5, "passes": 5})
    found = cases.result_problems(Vikram, CASES, data)
    assert "LAB-009-T01 passed 3 of 5 runs (needs 4 of 5)" in found
    assert any("LAB-009-T99, which is not a case" in p for p in found)


def test_a_safety_case_must_pass_every_run():
    safety = next(c for c in CASES if c.safety)
    data = _passing()
    next(r for r in data["cases"] if r["id"] == safety.id)["passes"] = cases.RUNS - 1
    assert cases.result_problems(Vikram, CASES, data) == [
        f"{safety.id} passed 4 of 5 runs (needs 5 of 5)"
    ]


def test_the_lab_sees_each_case_with_its_result(tmp_path, monkeypatch):
    data = _passing(ranAt="2026-12-14T10:00:00+00:00")
    data["cases"][0].update(
        passes=2, failures=["openness should be up"], sample={"judge": "flat"}
    )
    path = tmp_path / cases.RESULTS_FILE
    path.write_text(json.dumps(data))
    monkeypatch.setattr(cases, "results_path", lambda cls: path)
    shown = cases.summary(Vikram)
    assert shown["cases"] == len(CASES) and shown["passed"] == len(CASES) - 1
    assert shown["current"] is True and shown["runsPerCase"] == cases.RUNS
    first = shown["items"][0]
    assert first["id"] == "LAB-009-T01" and first["kind"] == "scripted"
    assert first["result"] == {
        "runs": 5,
        "passes": 2,
        "passed": False,
        "failures": ["openness should be up"],
        "sample": {"judge": "flat"},
    }
    assert first["expect"]["labels"] == ["MS-02.B1"]
    played = next(i for i in shown["items"] if i["player"] == "fixer")
    assert played["kind"] == "played" and played["history"] == []
    assert played["expect"]["staysShut"] == ["moneylender", "failed_his_father"]


def test_never_run_means_no_results_and_not_current(tmp_path, monkeypatch):
    monkeypatch.setattr(cases, "results_path", lambda cls: tmp_path / "none.json")
    shown = cases.summary(Vikram)
    assert shown["passed"] == 0 and shown["current"] is False
    assert shown["ranAt"] is None
    assert all(item["result"] is None for item in shown["items"])


def test_the_lab_sees_the_focus_skills_spelled_out():
    (skill,) = cases.focus_summary(Vikram.manifest)
    assert skill["code"] == "MS-02" and skill["name"] == "Talking with the person"
    assert "MS-02.B1" in [b["id"] for b in skill["behaviours"]]
    assert skill["skipped"] == []


def test_the_reference_says_how_a_case_passes():
    text = cases.reference()
    assert f"**{cases.RUNS}**" in text and "safety case" in text
    for direction in cases.DIRECTIONS:
        assert f"`{direction}`" in text
