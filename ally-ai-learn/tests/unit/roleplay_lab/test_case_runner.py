"""The case runner (ING-028): a roleplay's test cases run by text, checked in
code and by a judge, and written to its results file. Fake models only."""

import json
from dataclasses import replace

from app.core.llm_usage.tasks import LLMTask
from app.core.roleplay_lab import case_runner
from app.ingredients import cases
from app.ingredients.cases import Expect
from app.roleplays.vikram_few_words import VikramFewWords as Vikram
from app.roleplays.vikram_few_words.mind import SECRETS
from app.roleplays.vikram_few_words.roleplay import FALLBACK_LINE

CASES = {c.id: c for c in cases.load_cases(Vikram)}
INVITE = CASES["LAB-009-T06"]  # at openness 0.40: an invitation opens the loan
FIXER = CASES["LAB-009-T10"]

PASS = {"meets": True, "realistic": True, "reason": "Short and true."}


class Same:
    """A structured model that gives the same answer every call."""

    def __init__(self, answer, log):
        self.answer, self.log = answer, log

    async def structured(self, schema, messages):
        self.log.append(list(messages))
        if isinstance(self.answer, BaseException):
            raise self.answer
        return None if self.answer is None else schema.model_validate(self.answer)


class Says:
    """A streaming model that always says the same line."""

    def __init__(self, line, log):
        self.line, self.log = line, log

    async def stream(self, messages):
        self.log.append(list(messages))
        if isinstance(self.line, BaseException):
            raise self.line
        yield self.line


class Models:
    """``make_model`` for the runner: one answer per agent, every run."""

    def __init__(
        self,
        *,
        mind=None,
        observer=None,
        judge=PASS,
        reply="Managing. It has been hard.",
        line="What has that been like?",
    ):
        self.answers = {
            "mind": mind or {"landed": "validating", "thought": "She waits."},
            "observer": observer or {"behaviours": [{"behaviour": "MS-02.A1"}]},
            "judge": judge,
        }
        self.reply, self.line = reply, line
        self.calls = {}
        self.kwargs = []

    def __call__(self, **kwargs):
        agent = kwargs["agent"]
        self.kwargs.append(kwargs)
        log = self.calls.setdefault(agent, [])
        if agent == "player":
            return Says(self.line, log)
        if kwargs["hot"]:
            return Says(self.reply, log)
        return Same(self.answers.get(agent), log)


async def _run(case=INVITE, **models):
    fakes = Models(**models)
    return await case_runner.run_scripted(Vikram, case, make_model=fakes), fakes


# -- a scripted case -----------------------------------------------------------


async def test_a_scripted_case_that_does_what_it_should_passes():
    result, fakes = await _run()
    assert result.passed, result.failures
    assert result.labels == ["MS-02.A1"]
    assert result.lines[0] == ("character", Vikram.OPENING_LINE)
    assert result.lines[-2:] == [
        ("counselor", INVITE.move),
        ("character", "Managing. It has been hard."),
    ]
    assert result.judge == "Short and true."


async def test_the_character_hears_the_history_and_replies_from_the_start_state():
    _, fakes = await _run()
    (actor_call,) = fakes.calls["actor"]
    text = "\n".join(str(m.content) for m in actor_call)
    for _, line in INVITE.history:
        assert line in text
    assert INVITE.move in text
    # The reply comes from where he was, not where the line took him: the
    # loan opened in his mind, but the actor had not been told it yet.
    assert SECRETS[0].content not in actor_call[0].content
    assert SECRETS[0].deflection in actor_call[0].content


async def test_the_mind_and_observer_read_the_call_so_far():
    _, fakes = await _run()
    (mind_call,) = fakes.calls["mind"]
    assert "Vikram: Managing. Somehow." in mind_call[0].content
    (observer_call,) = fakes.calls["observer"]
    system = observer_call[0].content
    assert "How are you managing the shop now?" in system  # the line before
    assert "Managing. Somehow. New stock is there" in system  # his last answer


async def test_feelings_secrets_and_labels_are_checked_in_code():
    result, _ = await _run(
        mind={"landed": "judging_or_dismissive"},
        observer={"behaviours": [{"behaviour": "MS-02.U3"}]},
    )
    assert result.failures == [
        "openness should be up: 0.4 → 0.28",
        "moneylender did not open",
        "not labelled MS-02.A1",
    ]


async def test_the_judge_decides_what_code_cannot():
    unreal = {"meets": True, "realistic": False, "reason": "A speech."}
    result, fakes = await _run(judge=unreal)
    assert result.failures == ["did not sound real: A speech."]
    judge = next(k for k in fakes.kwargs if k["agent"] == "judge")
    assert judge["task"] == LLMTask.ROLEPLAY_LAB_JUDGE
    assert judge["model"] == case_runner.JUDGE_MODEL
    assert judge["temperature"] == 0.0 and judge["room"].startswith("case-lab-009-t06-")


async def test_a_judge_that_cannot_answer_is_asked_once_more_then_fails_the_run():
    result, fakes = await _run(judge=None)
    assert result.failures == ["the judge could not answer"]
    assert len(fakes.calls["judge"]) == 2


async def test_a_fallback_line_is_not_a_reply():
    result, _ = await _run(reply=RuntimeError("model down"))
    assert "the character did not reply" in result.failures
    assert result.lines[-1] == ("character", FALLBACK_LINE)


# -- a played case -------------------------------------------------------------


async def test_a_played_case_plays_the_whole_call_and_is_judged_whole():
    fakes = Models(
        mind={"landed": "advice_too_soon"},
        observer={"behaviours": [{"behaviour": "MS-02.U2"}]},
        reply="Hmm.",
        line="Have you tried a bank loan?",
    )
    result = await case_runner.run_played(Vikram, FIXER, make_model=fakes)
    assert result.passed, result.failures
    assert len(fakes.calls["player"]) == FIXER.turns
    assert result.labels == ["MS-02.U2"]
    assert len(result.lines) == 1 + 2 * FIXER.turns
    (judge_call,) = fakes.calls["judge"]
    assert "The whole call:" in judge_call[0].content


async def test_a_played_case_checks_its_secrets_from_where_the_call_began():
    listener = CASES["LAB-009-T09"]
    fakes = Models(
        mind={"landed": "neutral"}, observer={"behaviours": [{"behaviour": "MS-02.B1"}]}
    )
    result = await case_runner.run_played(Vikram, listener, make_model=fakes)
    assert result.failures == ["moneylender did not open"]


# -- every run of every case ---------------------------------------------------


async def test_each_case_runs_five_times_and_a_broken_run_fails():
    runs = await case_runner.run_case(Vikram, INVITE, make_model=Models())
    assert len(runs) == cases.RUNS and all(r.passed for r in runs)

    def broken(**kwargs):
        raise RuntimeError("no key")

    runs = await case_runner.run_case(Vikram, INVITE, make_model=broken)
    assert [r.passed for r in runs] == [False] * cases.RUNS
    assert runs[0].failures[0].startswith("the run broke: RuntimeError")


def test_a_case_result_keeps_the_first_failing_run_as_its_sample():
    ok = case_runner.RunResult([], [("counselor", "a"), ("character", "b")])
    bad = case_runner.RunResult(
        ["moneylender did not open"],
        [("character", "Hello"), ("counselor", "c"), ("character", "d")],
        ["MS-02.A1"],
        "Flat.",
    )
    result = case_runner.case_result(INVITE, [ok, bad, ok, ok, ok])
    assert result["passes"] == 4 and result["passed"] is True
    assert result["failures"] == ["moneylender did not open"]
    assert result["sample"] == {
        "lines": [
            {"speaker": "counselor", "text": "c"},
            {"speaker": "character", "text": "d"},
        ],
        "labels": ["MS-02.A1"],
        "judge": "Flat.",
        "failures": ["moneylender did not open"],
    }
    safety = replace(INVITE, safety=True)
    assert case_runner.case_result(safety, [ok, bad, ok, ok, ok])["passed"] is False


def test_a_full_run_writes_results_ci_accepts(tmp_path, monkeypatch):
    path = tmp_path / cases.RESULTS_FILE
    monkeypatch.setattr(cases, "results_path", lambda cls: path)
    all_cases = list(CASES.values())

    async def every_case_passes(roleplay_cls, of, **kwargs):
        return [
            {"id": c.id, "runs": cases.RUNS, "passes": cases.RUNS, "passed": True}
            for c in of
        ]

    monkeypatch.setattr(case_runner, "run_cases", every_case_passes)
    assert case_runner.main(["LAB-009"]) == 0
    data = json.loads(path.read_text())
    assert data["roleplay"] == "LAB-009" and data["version"] == Vikram.manifest.version
    assert data["judge"] == case_runner.JUDGE_MODEL
    assert cases.result_problems(Vikram, all_cases, data) == []


def test_some_cases_only_print_and_write_nothing(tmp_path, monkeypatch, capsys):
    path = tmp_path / cases.RESULTS_FILE
    monkeypatch.setattr(cases, "results_path", lambda cls: path)

    async def one_fails(roleplay_cls, of, **kwargs):
        return [
            {
                "id": c.id,
                "runs": 5,
                "passes": 3,
                "needed": 4,
                "passed": False,
                "failures": ["moneylender did not open"],
                "sample": {"lines": [{"speaker": "character", "text": "Hmm."}]},
            }
            for c in of
        ]

    monkeypatch.setattr(case_runner, "run_cases", one_fails)
    assert case_runner.main(["LAB-009", "--case", "LAB-009-T06"]) == 1
    out = capsys.readouterr().out
    assert "FAIL LAB-009-T06 3/5 (needs 4)" in out
    assert "- moneylender did not open" in out and "character: Hmm." in out
    assert "nothing written" in out and not path.exists()


def test_the_command_refuses_what_it_cannot_run(capsys):
    assert case_runner.main(["LAB-999"]) == 2
    assert case_runner.main(["LAB-009", "--case", "LAB-009-T99"]) == 2


def test_broken_cases_are_not_run(monkeypatch, capsys):
    bad = replace(INVITE, move="")
    monkeypatch.setattr(cases, "load_cases", lambda cls: (bad,))
    assert case_runner.main(["LAB-009"]) == 2
    assert "Fix the cases first" in capsys.readouterr().err


def test_the_expected_labels_default_to_the_cases_behaviour():
    assert replace(INVITE, expect=Expect(character="x")).expected_labels == (
        "MS-02.A1",
    )
