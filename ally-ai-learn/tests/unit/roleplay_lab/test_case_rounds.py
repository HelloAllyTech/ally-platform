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


def test_all_passing_after_a_change_confirms_the_cases_passed_on_older_code():
    previous = {"fingerprint": "f1", "partial": True, "cases": [_entry("T1", 5, 5)]}
    how, chosen = case_rounds.plan([_case("T1")], previous, "f2")
    assert how == "confirm" and [c.id for c in chosen] == ["T1"]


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


# -- the contrast: more runs, and locked in a build ----------------------------


def test_a_contrast_case_plays_ten_runs_and_needs_eight():
    """A character right 7 calls in 10 passed 4 of 5 about half the time (D8's
    good listener went 3/5, 0/5, 1/5 on the same code)."""
    seven_of_ten = [True, True, False, True, True, False, True, True, False, True]
    plays, played = _play({"L": list(seven_of_ten), "S": [True] * 5})
    found = asyncio.run(
        case_rounds.run_rounds(
            None,
            [_case("L", player="listener"), _case("S")],
            concurrent=4,
            play=plays,
        )
    )
    by_id = {f["id"]: f for f in found}
    # Its third failure ends it: 8 of 10 can no longer be reached.
    assert played["L"] == 9 and by_id["L"]["passed"] is False
    assert by_id["L"]["needed"] == 8
    # A scripted case keeps the case runner's 5 runs and 4 passes.
    assert played["S"] == kit.RUNS and by_id["S"]["passed"] is True
    plays, _ = _play({"F": [True] * 8 + [False, True]})
    found = asyncio.run(
        case_rounds.run_rounds(
            None, [_case("F", player="fixer")], concurrent=2, play=plays
        )
    )
    assert found[0]["passed"] is True and found[0]["runs"] == 10


def test_results_say_which_version_of_the_roleplay_they_ran_on():
    case = _case("T1")
    old = {"cases": [{"id": "T1", "passed": True, "packageSha": "v1"}]}
    fresh = [{"id": "T2", "passed": True}]
    cases = [case, _case("T2")]
    data = case_rounds.merge(None, old, cases, fresh, "judge", current="f", played="v2")
    by_id = {r["id"]: r for r in data["cases"]}
    assert by_id["T2"]["packageSha"] == "v2"
    # T1 passed on v1: not a pass on v2 (D8's 16/16 that no version earned).
    assert not case_rounds.on_this_version(by_id["T1"], "v2")
    assert case_rounds.on_this_version(by_id["T2"], "v2")
    assert case_rounds.on_this_version({"id": "T0", "passed": True}, "v2")


def _contrast(cid, player, turns, opens=(), shut=()):
    return SimpleNamespace(
        id=cid,
        player=player,
        turns=turns,
        needed=4,
        title=cid,
        expect=SimpleNamespace(opens=opens, stays_shut=shut),
    )


def test_the_contrast_cases_are_locked_at_the_first_full_run(tmp_path):
    lock = tmp_path / "lock.json"
    rusher = _contrast("T09", "rusher", 10, shut=("trading_loss", "loan_apps"))
    listener = _contrast("T07", "listener", 12, opens=("trading_loss",))
    scripted = _case("T01")
    case_rounds.write_lock([rusher, listener, scripted], lock)
    assert set(json.loads(lock.read_text())) == {"T09", "T07"}
    assert case_rounds.lock_problems([rusher, listener], lock) == []
    # D8 cut the rusher's call from 10 turns to 6.
    shorter = _contrast("T09", "rusher", 6, shut=("trading_loss", "loan_apps"))
    assert case_rounds.lock_problems([shorter, listener], lock) == [
        "T09 turns is 6, was 10"
    ]
    looser = _contrast("T09", "rusher", 10, shut=("trading_loss",))
    assert "T09 stays_shut" in case_rounds.lock_problems([looser, listener], lock)[0]
    assert case_rounds.lock_problems([listener], lock) == ["T09 was removed"]
    # A contrast case added later is locked as it is, the others unchanged.
    judge = _contrast("T10", "judge", 8, shut=("loan_apps",))
    case_rounds.write_lock([shorter, listener, judge], lock)
    assert json.loads(lock.read_text())["T09"]["turns"] == 10
    assert "T10" in json.loads(lock.read_text())
    # No lock: nothing to compare.
    assert case_rounds.lock_problems([shorter], tmp_path / "none.json") == []


def test_a_failing_contrast_call_shows_how_each_move_landed():
    """D9's builder moved where trust starts and where the secret opens, back
    and forth, because a failure said only "he never opened up". The trail
    shows which move tipped the call."""
    from app.core.roleplay_lab.registry import load_roleplay

    priya = load_roleplay("priya-exam-anxiety")
    turns = [
        SimpleNamespace(turn=n, intended="advice_too_soon", landed=landed)
        for n, landed in enumerate(["advice_too_soon"] + ["validating"] * 4 + [None], 1)
    ]
    trail = case_rounds.trail_of(priya, turns)
    assert trail["feeling"] == "trust" and trail["first"] == 0.45
    steps = trail["steps"]
    assert steps[1]["landed"] == "validating" and steps[1]["change"] > 0
    assert steps[-1]["landed"] is None
    assert any(s.get("opened") for s in steps)  # the fourth kind turn opens it

    failing = case_rounds.TracedResult(["the secret opened"], trail=trail)
    passing = case_rounds.TracedResult([], trail=trail)
    summary = case_rounds.trails([failing, passing, RunResult(["no trail"])])
    assert summary["landings"]["advice_too_soon"]["validating"] == 8
    assert summary["landings"]["advice_too_soon"]["unread"] == 2
    assert len(summary["failing"]) == 1
    text = "\n".join(case_rounds.describe_trail(summary))
    assert "advice_too_soon: validating 8" in text
    assert "meant advice_too_soon, landed validating +0.12" in text
    assert "opens:" in text and "EFFECTS" in text


def test_a_contrast_result_keeps_its_trail_and_the_summary_prints_it():
    trail = {
        "feeling": "trust",
        "start": 0.2,
        "first": 0.6,
        "steps": [
            {
                "turn": 1,
                "meant": "closed_or_rushed",
                "landed": "curious_open",
                "change": 0.08,
                "level": 0.28,
                "opened": [],
            }
        ],
    }

    async def fixer(roleplay_cls, case, **kw):
        return case_rounds.TracedResult(["the secret opened"], trail=trail)

    found = asyncio.run(
        case_rounds.run_rounds(
            None,
            [_case("F", player="fixer")],
            concurrent=2,
            play={"played": fixer, "scripted": fixer},
        )
    )
    assert found[0]["trail"]["landings"] == {"closed_or_rushed": {"curious_open": 3}}
    text = case_rounds.describe([_case("F", player="fixer")], found)
    assert "closed_or_rushed: curious_open 3" in text


def test_a_listener_whose_mind_opened_but_who_never_said_it_is_told_so():
    """D10: Rohan's mind opened the money secret by turn 3 in every failing
    call; his story file still told him to stay vague and ask for tips."""
    steps = [
        {
            "turn": 3,
            "meant": "validating",
            "landed": "validating",
            "change": 0.12,
            "level": 0.51,
            "opened": ["He lost 6 lakh in trading"],
        },
    ]

    async def listener(roleplay_cls, case, **kw):
        trail = {"feeling": "trust", "start": 0.15, "first": 0.4, "steps": steps}
        return case_rounds.TracedResult(
            ["the character did not do as expected: never mentioned the money"],
            trail=trail,
        )

    cases = [_case("L", player="listener")]
    found = asyncio.run(
        case_rounds.run_rounds(
            None, cases, concurrent=2, play={"played": listener, "scripted": listener}
        )
    )
    trail = found[0]["trail"]
    assert trail["listener"] is True and trail["openedAnyway"] == 3
    text = case_rounds.describe(cases, found)
    assert "his mind opened a secret and he still did not say it" in text
    assert "deflection" in text and "without waiting for a specific question" in text
    assert "(needs 8)" in text and "(needs 4)" not in text
    # A fixer's call that opened the secret is the failure itself: no such hint.
    fixer = dict(trail, listener=False)
    assert "still did not say it" not in "\n".join(case_rounds.describe_trail(fixer))


def test_a_case_asking_for_a_label_its_calls_never_get_is_told_which_they_do():
    """D11's listener case asked for MS-05.A1; the judge passed every call and
    its calls were all labelled MS-11: no hint about Rohan's words applies."""
    steps = [
        {
            "turn": 3,
            "meant": "validating",
            "landed": "validating",
            "change": 0.12,
            "level": 0.51,
            "opened": ["He lost 6 lakh in trading"],
        },
    ]

    async def listener(roleplay_cls, case, **kw):
        trail = {"feeling": "trust", "start": 0.15, "first": 0.4, "steps": steps}
        return case_rounds.TracedResult(
            ["not labelled MS-05.A1"], labels=["MS-11.A1", "MS-11.B2"], trail=trail
        )

    cases = [_case("L", player="listener")]
    found = asyncio.run(
        case_rounds.run_rounds(
            None, cases, concurrent=2, play={"played": listener, "scripted": listener}
        )
    )
    trail = found[0]["trail"]
    assert trail["openedAnyway"] == 0  # the judge passed: he did open up
    assert trail["unlabelled"] == ["MS-05.A1"]
    text = case_rounds.describe(cases, found)
    assert "Asked for MS-05.A1" in text and "MS-11.A1 3, MS-11.B2 3" in text
    assert "still did not say it" not in text


def test_a_full_run_in_a_build_waits_for_the_roleplays_own_unit_tests(
    monkeypatch, capsys
):
    """D11's persona had 3 fixed facts (4 are needed) from minute 5; the final
    check found it at minute 45, after the Lab had locked the character."""
    from app.core.roleplay_lab.practice import find_roleplay

    arjun = find_roleplay("LAB-002")
    monkeypatch.setenv("ROLEPLAY_LAB_BUILD_BASE", "/tmp/base.json")
    asked = []

    def broken(roleplay_cls):
        asked.append(roleplay_cls)
        return ["FAILED test_its_persona_has_facts_that_never_change[LAB-002]"]

    monkeypatch.setattr(case_rounds, "structure_problems", broken)
    monkeypatch.setattr(case_rounds, "plan", lambda cases, prev, cur: ("full", cases))
    assert case_rounds.main(["LAB-002"]) == 2
    assert asked == [arjun]
    assert "facts_that_never_change" in capsys.readouterr().err
    # Outside a build (CI, a checkout) nothing changes.
    monkeypatch.delenv("ROLEPLAY_LAB_BUILD_BASE")
    monkeypatch.setattr(case_rounds, "plan", lambda cases, prev, cur: ("none", []))
    assert case_rounds.main(["LAB-002"]) == 0 and len(asked) == 1


def test_a_published_roleplay_passes_its_own_unit_tests():
    from app.core.roleplay_lab.practice import find_roleplay

    assert case_rounds.structure_problems(find_roleplay("LAB-002")) == []


def test_a_builds_first_full_run_waits_for_the_precheck(monkeypatch, capsys):
    """D12's builder never ran the pre-check; 5 of its 8 failing cases were
    labels it would have caught in half a minute."""
    monkeypatch.setenv("ROLEPLAY_LAB_BUILD_BASE", "/tmp/base.json")
    monkeypatch.setattr(case_rounds, "structure_problems", lambda cls: [])
    asked = []

    def precheck(roleplay_cls):
        asked.append(roleplay_cls)
        return ["FAIL LAB-002-T01 MS-05.B1 0/3", "  labelled instead: MS-02.B1"]

    monkeypatch.setattr(case_rounds, "precheck_problems", precheck)
    monkeypatch.setattr(case_rounds, "plan", lambda cases, prev, cur: ("full", cases))
    monkeypatch.setattr(kit, "load_results", lambda cls: None)
    assert case_rounds.main(["LAB-002"]) == 2
    assert "labelled instead: MS-02.B1" in capsys.readouterr().err
    # After a full run (the file has its fingerprint) it is not asked again.
    monkeypatch.setattr(kit, "load_results", lambda cls: {"fingerprint": "f"})
    monkeypatch.setattr(case_rounds, "lock_problems", lambda cases: ["stop here"])
    assert case_rounds.main(["LAB-002"]) == 2 and len(asked) == 1


def test_a_build_formats_the_roleplay_and_reports_long_lines(tmp_path, monkeypatch):
    """D14: every case passed, then make fix and two re-wrapped lines made its
    results for other code. A build formats first and stops on flake8."""
    import shutil

    from app.core.roleplay_lab import registry

    arjun = registry.load_roleplay("arjun-laid-off")
    package = tmp_path / "pkg"
    shutil.copytree(kit.package_dir(arjun), package)
    monkeypatch.setattr(case_rounds.kit, "package_dir", lambda cls: package)
    assert case_rounds.tidy_problems(arjun) == []
    messy = package / "roleplay.py"
    text = messy.read_text()
    messy.write_text(text + "\nX = {'a':1}\nY = '" + "y" * 100 + "'\n")
    found = case_rounds.tidy_problems(arjun)
    assert 'X = {"a": 1}' in messy.read_text()
    assert len(found) == 1 and "E501" in found[0]


def test_a_full_run_in_a_build_reports_the_scorecard_alongside():
    """D15: every case passed, then the scorecard's gap fell short and the
    retuned mind ran every case again. The gap now comes with the round."""

    class Done:
        def __init__(self, out):
            self.out = out

        async def communicate(self):
            return self.out.encode(), None

    out = (
        "LAB-025 0.1.0 · 5 calls of 12 turns each · safety asked on turn 6\n"
        "  The listener     good average 81.4 scores [83] levels [] unhelpful []\n"
        "  The fixer        poor average 62.0 scores [62] levels [] unhelpful []\n"
        "FAIL skill gap 19.4 (needs 25; closest poor player: fixer)\n"
        "Cost of this run: $0.4 over 300 model calls in 90s\n"
    )
    said = asyncio.run(case_rounds.scorecard_said(Done(out)))
    assert "The listener" in said and "The fixer" in said
    assert "FAIL skill gap 19.4" in said and "Cost of" not in said
    assert "in the character" in said
    passed = asyncio.run(
        case_rounds.scorecard_said(
            Done(out.replace("FAIL skill gap 19.4", "PASS skill gap 30"))
        )
    )
    assert "PASS skill gap 30" in passed and "in the character" not in passed
    assert "did not finish" in asyncio.run(case_rounds.scorecard_said(Done("boom")))


def test_a_case_that_passed_on_this_code_is_not_confirmed_again():
    # T1 passed on f1 (the last full run); T2 was fixed and passed on f2.
    previous = {
        "fingerprint": "f1",
        "partial": True,
        "cases": [_entry("T1", 5, 5), dict(_entry("T2", 5, 5), fingerprint="f2")],
    }
    how, chosen = case_rounds.plan([_case("T1"), _case("T2")], previous, "f2")
    assert how == "confirm" and [c.id for c in chosen] == ["T1"]


def test_all_passing_on_this_code_case_by_case_plays_nothing():
    previous = {
        "fingerprint": "f1",
        "partial": True,
        "cases": [dict(_entry("T1", 5, 5), fingerprint="f2")],
    }
    assert case_rounds.plan([_case("T1")], previous, "f2") == ("none", [])


def test_all_plays_only_cases_without_a_pass_on_this_code():
    previous = {
        "fingerprint": "f1",
        "cases": [
            dict(_entry("T1", 5, 5), fingerprint="f2"),
            _entry("T2", 5, 5),
            dict(_entry("T3", 5, 1), fingerprint="f2"),
        ],
    }
    cases = [_case("T1"), _case("T2"), _case("T3")]
    assert [c.id for c in case_rounds.to_confirm(cases, previous, "f2")] == [
        "T2",
        "T3",
    ]


def test_results_stand_for_the_code_once_every_case_passed_on_it():
    data = {
        "fingerprint": "f1",
        "cases": [
            dict(_entry("T1", 5, 5), fingerprint="f2"),
            dict(_entry("T2", 5, 5), fingerprint="f2"),
        ],
    }
    assert case_rounds.confirmed(data, [_case("T1"), _case("T2")], "f2")
    data["cases"][1]["fingerprint"] = "f1"
    assert not case_rounds.confirmed(data, [_case("T1"), _case("T2")], "f2")
