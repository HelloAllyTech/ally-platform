"""The fast case runs for the builder: a failing case stops early, a passing
case plays every run, and --case results are kept (pooled for unchanged code)."""

import asyncio
import json
from types import SimpleNamespace

from app.core.roleplay_lab import case_rounds
from app.core.roleplay_lab.case_runner import RunResult
from app.ingredients import cases as kit


def _case(cid, needed=4, player=None):
    return SimpleNamespace(id=cid, needed=needed, player=player, title=cid)


def _play(outcomes):
    """Each case's runs, in order: True passes."""
    left = {k: list(v) for k, v in outcomes.items()}
    played = {k: 0 for k in outcomes}

    async def play(roleplay_cls, case, **kwargs):
        played[case.id] += 1
        ok = left[case.id].pop(0)
        return RunResult([] if ok else ["no"], lines=[("counselor", "hi")])

    return {"played": play, "scripted": play}, played


def test_a_failing_case_stops_once_it_cannot_pass():
    plays, played = _play({"T1": [False, False, True, True, True]})
    found = asyncio.run(
        case_rounds.run_rounds(None, [_case("T1")], concurrent=1, play=plays)
    )
    assert played["T1"] == 2
    assert found[0]["passed"] is False and found[0]["stoppedEarly"] == 3


def test_a_passing_case_plays_every_run():
    plays, played = _play({"T1": [True, False, True, True, True]})
    found = asyncio.run(
        case_rounds.run_rounds(None, [_case("T1")], concurrent=1, play=plays)
    )
    assert played["T1"] == kit.RUNS
    assert found[0]["passed"] is True and found[0]["passes"] == 4


def test_runs_go_round_by_round():
    order = []

    async def play(roleplay_cls, case, **kwargs):
        order.append(case.id)
        return RunResult([])

    asyncio.run(
        case_rounds.run_rounds(
            None,
            [_case("A", needed=1), _case("B", needed=1)],
            runs=2,
            concurrent=1,
            play={"played": play, "scripted": play},
        )
    )
    assert order == ["A", "B", "A", "B"]


def _entry(cid, runs, passes, fp=None):
    found = {
        "id": cid,
        "runs": runs,
        "passes": passes,
        "passed": passes >= 4 and runs >= 5,
    }
    if fp:
        found["fingerprint"] = fp
    return found


def test_a_rerun_of_unchanged_code_is_pooled_at_the_same_rate():
    previous = {"fingerprint": "f1", "cases": [_entry("T1", 5, 3), _entry("T2", 5, 5)]}
    cases = [_case("T1"), _case("T2")]
    lucky = case_rounds.merge(
        None, previous, cases, [_entry("T1", 5, 5)], "j", current="f1"
    )
    t1 = lucky["cases"][0]
    assert (t1["runs"], t1["passes"], t1["passed"], t1["pooled"]) == (10, 8, True, True)
    unlucky = case_rounds.merge(
        None, previous, cases, [_entry("T1", 5, 4)], "j", current="f1"
    )
    assert unlucky["cases"][0]["passed"] is False  # 7 of 10 is under 4 of 5
    # The file keeps its full run's fingerprint, and the other case.
    assert lucky["fingerprint"] == "f1" and lucky["cases"][1]["passes"] == 5


def test_a_rerun_after_a_change_replaces_the_old_result():
    previous = {"fingerprint": "f1", "cases": [_entry("T1", 5, 1)]}
    merged = case_rounds.merge(
        None, previous, [_case("T1")], [_entry("T1", 5, 5)], "j", current="f2"
    )
    t1 = merged["cases"][0]
    assert (t1["runs"], t1["passes"], t1["passed"]) == (5, 5, True)
    assert "pooled" not in t1 and t1["fingerprint"] == "f2"
    # Still the old code's file: the final check asks for one more full run.
    assert merged["fingerprint"] == "f1" and merged["partial"] is True


def test_the_first_run_plays_every_case():
    cases = [_case("T1"), _case("T2")]
    assert case_rounds.plan(cases, None, "f1") == ("full", cases)


def test_later_runs_play_only_failing_or_new_cases():
    previous = {"fingerprint": "f1", "cases": [_entry("T1", 5, 5), _entry("T2", 5, 2)]}
    cases = [_case("T1"), _case("T2"), _case("T3")]
    how, chosen = case_rounds.plan(cases, previous, "f2")
    assert how == "some" and [c.id for c in chosen] == ["T2", "T3"]


def test_all_passing_after_a_change_plays_every_case_once_more():
    previous = {"fingerprint": "f1", "partial": True, "cases": [_entry("T1", 5, 5)]}
    how, chosen = case_rounds.plan([_case("T1")], previous, "f2")
    assert how == "full"


def test_all_passing_on_this_code_plays_nothing():
    previous = {"fingerprint": "f1", "cases": [_entry("T1", 5, 5)]}
    assert case_rounds.plan([_case("T1")], previous, "f1") == ("none", [])


def test_a_removed_case_loses_its_result():
    previous = {"fingerprint": "f1", "cases": [_entry("T1", 5, 1), _entry("OLD", 5, 5)]}
    merged = case_rounds.merge(
        None, previous, [_case("T1")], [_entry("T1", 5, 5)], "j", current="f2"
    )
    assert [r["id"] for r in merged["cases"]] == ["T1"]


def test_the_run_reports_each_call_as_it_finishes():
    plays, _ = _play({"T1": [True] * 5, "T2": [False, False, True, True, True]})
    seen = []
    asyncio.run(
        case_rounds.run_rounds(
            None,
            [_case("T1"), _case("T2")],
            concurrent=1,
            play=plays,
            report=lambda state: seen.append(state),
        )
    )
    assert seen[0]["played"] == 0 and seen[0]["calls"] == 10
    last = seen[-1]
    assert last["finished"] is True and last["played"] == 7 and last["skipped"] == 3
    rows = {r["id"]: r for r in last["cases"]}
    assert rows["T1"]["marks"] == "ppppp" and rows["T1"]["passed"] is True
    assert rows["T2"]["marks"] == "ff" and rows["T2"]["failed"] is True
    # It said so while running, not only at the end.
    assert any(s["playing"] for s in seen)


def test_a_progress_report_that_fails_never_stops_the_run():
    plays, played = _play({"T1": [True] * 5})

    def broken(state):
        raise OSError("disk full")

    found = asyncio.run(
        case_rounds.run_rounds(
            None, [_case("T1")], concurrent=1, play=plays, report=broken
        )
    )
    assert found[0]["passed"] is True


def test_progress_is_written_whole(tmp_path):
    path = tmp_path / "p.json"
    case_rounds.write_progress({"played": 3}, path)
    assert json.loads(path.read_text()) == {"played": 3}
    assert not path.with_name("p.json.tmp").exists()
