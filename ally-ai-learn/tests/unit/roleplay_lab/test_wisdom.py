"""The wisdom store's tools (ING-031 to ING-035, and ING-033's client and
export), with fake models and a fake MCP: nothing here calls a model or ally-be."""

import json
import os
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.roleplay_lab import registry
from app.core.roleplay_lab.wisdom import benchmark, failures, goldset, stats, variants
from app.core.roleplay_lab.wisdom.calibrate import as_lines
from app.core.roleplay_lab.wisdom.client import WisdomClient, WisdomError
from app.core.roleplay_lab.wisdom.export import wisdom_export
from app.ingredients import journal, realism, shared_cases
from app.ingredients.cases import Case, Expect


class FakeJudge:
    """A model whose structured answers come from a list, in order."""

    def __init__(self, *answers):
        self.answers = list(answers)
        self.calls = []

    async def structured(self, schema, messages):
        self.calls.append(messages)
        answer = self.answers.pop(0) if self.answers else None
        return None if answer is None else schema.model_validate(answer)


# -- the client ----------------------------------------------------------------


def _client(handler):
    return WisdomClient(
        "https://ally.test/api/v1/ally-mcp/mcp",
        "amk_x",
        transport=httpx.MockTransport(handler),
    )


class TestClient_:
    def test_it_calls_a_tool_and_reads_its_json(self):
        seen = {}

        def handler(request):
            seen["auth"] = request.headers["authorization"]
            seen["body"] = json.loads(request.content)
            text = json.dumps({"ref": "FAIL-3", "created": True})
            return httpx.Response(
                200,
                json={
                    "jsonrpc": "2.0",
                    "id": 1,
                    "result": {"content": [{"type": "text", "text": text}]},
                },
            )

        answer = _client(handler).call("record_lab_failure", {"kind": "repetitive"})
        assert answer == {"ref": "FAIL-3", "created": True}
        assert seen["auth"] == "Bearer amk_x"
        assert seen["body"]["params"] == {
            "name": "record_lab_failure",
            "arguments": {"kind": "repetitive"},
        }

    def test_a_refusal_is_an_error_with_its_words(self):
        def handler(request):
            text = json.dumps(
                {
                    "ok": False,
                    "error": "record_lab_failure needs a key with write scope",
                }
            )
            return httpx.Response(
                200,
                json={
                    "jsonrpc": "2.0",
                    "id": 1,
                    "result": {
                        "content": [{"type": "text", "text": text}],
                        "isError": True,
                    },
                },
            )

        with pytest.raises(WisdomError, match="write scope"):
            _client(handler).call("record_lab_failure")

    def test_a_bad_key_is_an_error(self):
        def handler(request):
            return httpx.Response(
                401,
                json={
                    "jsonrpc": "2.0",
                    "id": None,
                    "error": {"code": -32001, "message": "That key is not valid"},
                },
            )

        with pytest.raises(WisdomError, match="not valid"):
            _client(handler).call("find_lab_lessons")

    def test_it_needs_its_variables(self):
        with pytest.raises(WisdomError, match="ALLY_MCP_URL"):
            WisdomClient("", "").call("find_lab_lessons")


# -- statistics ----------------------------------------------------------------


class TestStats:
    def test_a_big_difference_on_many_runs_is_real(self):
        c = stats.compare_shares("Lines judged real", 60, 100, 85, 100)
        assert c.real and c.p < 0.01
        assert "B is better" in c.sentence() and "a real difference" in c.sentence()

    def test_a_small_difference_on_few_runs_could_be_chance(self):
        c = stats.compare_shares("Runs where a secret opened", 5, 10, 7, 10)
        assert not c.real
        sentence = c.sentence()
        assert "could be chance" in sentence and "runs each would settle" in sentence
        assert c.runs_needed > 10

    def test_means_and_lower_is_better(self):
        c = stats.compare_means("Tuning rounds", [3, 3, 2, 3, 3], [1, 0, 1, 1, 0])
        assert c.real
        assert c.sentence(percent=False, higher_is_better=False).startswith(
            "Tuning rounds: B is better"
        )

    def test_nothing_to_compare(self):
        assert (
            stats.compare_shares("x", 0, 0, 1, 2).sentence()
            == "x: not measured on both sides."
        )


# -- the realism judge (ING-031) ---------------------------------------------------


LINES = [
    ("character", "Hello?"),
    ("counselor", "Hi, what made you call?"),
    ("character", "I feel a profound sense of grief that I am processing."),
    ("counselor", "Tell me more."),
    ("character", "It's my mum. She's... not well."),
]


class TestRealismJudge:
    @pytest.mark.asyncio
    async def test_it_judges_each_character_line(self):
        judge = FakeJudge(
            {
                "lines": [
                    {
                        "n": 3,
                        "real": False,
                        "reason": "too_polished",
                        "why": "profound sense",
                    },
                    {"n": 5, "real": True},
                ]
            }
        )
        verdicts = await realism.judge_lines(judge, LINES, about="Asha, 40")
        assert [(v.index, v.real, v.reason) for v in verdicts] == [
            (0, True, ""),
            (2, False, "too_polished"),
            (4, True, ""),
        ]
        prompt = judge.calls[0][0].content
        assert "Asha, 40" in prompt and "numbered: 1, 3, 5" in prompt

    @pytest.mark.asyncio
    async def test_an_unknown_reason_is_other_and_a_bad_answer_is_asked_again(self):
        judge = FakeJudge(None, {"lines": [{"n": 1, "real": False, "reason": "weird"}]})
        verdicts = await realism.judge_lines(judge, LINES[:1], about="")
        assert verdicts[0].reason == "other"
        assert len(judge.calls) == 2

    @pytest.mark.asyncio
    async def test_no_answer_is_none(self):
        assert await realism.judge_lines(FakeJudge(None, None), LINES, about="") is None

    @pytest.mark.asyncio
    async def test_one_line_is_judged_on_the_call_up_to_it(self):
        judge = FakeJudge({"lines": [{"n": 3, "real": True}]})
        await realism.judge_lines(judge, LINES, about="", only=[2])
        prompt = judge.calls[0][0].content
        assert "She's... not well" not in prompt

    @pytest.mark.asyncio
    async def test_two_judges_must_agree_and_a_split_line_is_contested(self):
        first = FakeJudge(
            {
                "lines": [
                    {"n": 1, "real": True},
                    {"n": 3, "real": False, "reason": "too_polished"},
                    {"n": 5, "real": False, "reason": "repetitive"},
                ]
            }
        )
        second = FakeJudge(
            {
                "lines": [
                    {"n": 1, "real": True},
                    {"n": 3, "real": False, "reason": "other"},
                    {"n": 5, "real": True},
                ]
            }
        )
        agreed = await realism.judge_lines_agreed(first, second, LINES, about="")
        assert [(v.index, v.real, v.reason) for v in agreed] == [
            (0, True, ""),
            (2, False, "too_polished"),
            (4, None, ""),
        ]
        assert [v.contested for v in agreed] == [False, False, True]

    @pytest.mark.asyncio
    async def test_if_either_judge_cannot_answer_there_is_no_verdict(self):
        ok = FakeJudge({"lines": [{"n": 1, "real": True}]})
        assert (
            await realism.judge_lines_agreed(
                ok, FakeJudge(None, None), LINES[:1], about=""
            )
            is None
        )

    def test_the_second_judge_is_a_different_model(self):
        assert realism.SECOND_MODEL != realism.MODEL

    def test_its_version_names_its_prompt_and_model(self):
        assert realism.judge_version().startswith("realism-")
        assert realism.judge_version("gpt-4o") != realism.judge_version()


# -- journal pointers (ING-025) ---------------------------------------------------


class TestPointers:
    def test_a_revision_with_no_lines_is_a_pointer(self):
        found = journal.parse_revisions(
            "## LAB-002-REV2 · 0.2.0 · kept\n\n## LAB-002-REV1 · 0.1.0 · shipped\n",
            level=2,
        )
        assert [r.pointer for r in found] == [True, True]
        journal.check_journal(found, target="LAB-002", current_version="0.2.0")

    def test_a_pointer_keeps_the_checks(self):
        found = journal.parse_revisions(
            "## LAB-002-REV1 · 0.1.0 · shipped\n\n## LAB-002-REV2 · 0.2.0 · kept\n",
            level=2,
        )
        with pytest.raises(journal.JournalError, match="newest first"):
            journal.check_journal(found, target="LAB-002", current_version="0.2.0")

    def test_a_half_written_entry_is_still_refused(self):
        with pytest.raises(journal.JournalError, match="needs a"):
            journal.parse_revisions(
                "## LAB-002-REV1 · 0.1.0 · shipped\n\n- **Tried:** x\n", level=2
            )

    def test_a_lesson_pointer_is_headed_by_its_id(self):
        [lesson] = journal.parse_lessons("### ING-005-L2\n")
        assert lesson.pointer and lesson.revisions == []
        with pytest.raises(journal.JournalError, match="pointer"):
            journal.parse_lessons("### Open the first secret early\n")

    def test_the_export_sends_prose_and_skips_pointers(self, monkeypatch):
        full = journal.Revision(
            "LAB-002", 1, "0.1.0", "shipped", {f: "x" for f in journal.FIELDS}
        )
        pointer = journal.Revision("LAB-002", 2, "0.2.0", "kept", {})
        monkeypatch.setattr(
            journal, "journals", lambda: {"LAB-002": ("0.2.0", [pointer, full])}
        )
        monkeypatch.setattr(
            journal,
            "lessons",
            lambda: {
                "ING-005": [
                    journal.Lesson("Open early", {"Do": "d"}),
                    journal.Lesson("ING-005-L2", {}),
                ]
            },
        )
        data = wisdom_export()
        assert [r["ref"] for r in data["revisions"]] == ["LAB-002-REV1"]
        assert data["lessons"] == [
            {
                "target": "ING-005",
                "index": 1,
                "title": "Open early",
                "fields": {"Do": "d"},
            }
        ]

    def test_the_repos_journals_export(self):
        # The repository is public: its journals and lessons are pointers (ids,
        # versions, statuses), and the prose of both lives in the private wisdom
        # store. A revision or lesson written out in full here has nothing to
        # export but would put the Lab's wisdom in git; write it with
        # record_lab_revision / record_lab_lesson instead
        # (docs/roleplay-lab-save-learnings.md).
        data = wisdom_export()
        assert data == {"revisions": [], "lessons": []}


class TestTheExportEndpoint:
    URL = "/api/v1/roleplay-lab/wisdom"

    def test_it_needs_the_api_key_and_lists_revisions(self):
        from app.main import app

        client = TestClient(app)
        assert client.get(self.URL).status_code == 422
        response = client.get(self.URL, headers={"x-api-key": settings.X_API_KEY})
        assert response.status_code == 200
        assert {"revisions", "lessons"} <= set(response.json())


# -- failures and shared cases (ING-032) --------------------------------------------


class TestFailures:
    @pytest.mark.parametrize(
        "failures_, safety, kind",
        [
            (["layoff opened"], False, "opened_too_fast"),
            (["layoff did not open"], False, "stayed_closed"),
            (["not labelled MS-02.B1"], False, "observer_mislabel"),
            (["did not sound real: a speech"], False, "too_polished"),
            (["trust should be down: 0.4 → 0.5"], False, "wrong_reaction"),
            (["anything"], True, "safety"),
        ],
    )
    def test_a_failing_case_is_classified(self, failures_, safety, kind):
        assert failures.case_kind(failures_, safety=safety) == kind

    def test_only_failing_cases_become_records(self):
        results = {
            "roleplay": "LAB-002",
            "version": "0.2.0",
            "ranAt": "2026-12-14T00:00:00+00:00",
            "cases": [
                {"id": "LAB-002-T01", "passed": True},
                {
                    "id": "LAB-002-T05",
                    "passed": False,
                    "passes": 2,
                    "runs": 5,
                    "failures": ["did not sound real: too long"],
                    "sample": {
                        "lines": [
                            {"speaker": "counselor", "text": "q"},
                            {"speaker": "character", "text": "a speech"},
                        ]
                    },
                },
            ],
        }
        [record] = failures.case_records(results)
        assert record["kind"] == "too_polished"
        assert record["sourceRef"] == "LAB-002-T05@2026-12-14T00:00:00+00:00"
        assert record["quote"] == "a speech" and record["code"] == "LAB-002"

    def test_a_long_call_flag_becomes_a_record(self):
        report = {
            "roleplay": "LAB-001",
            "version": "0.3.0",
            "turns": 16,
            "calls": [
                {
                    "player": "listener",
                    "turns": [
                        {
                            "turn": 9,
                            "character": "As an AI…",
                            "flags": {"role_slip": True, "repetition": False},
                            "slips": [{"kind": "assistant"}],
                        },
                        {"turn": 10, "character": "ok", "flags": {"role_slip": False}},
                    ],
                }
            ],
        }
        [record] = failures.longcall_records(report, name="r.json")
        assert record["kind"] == "broke_role" and record["source"] == "longcall"
        assert record["sourceRef"] == "r.json#0.9.role_slip"


def _shared(ingredient="ING-026", build=None):
    return shared_cases.SharedCase(
        id="S01",
        ingredient=ingredient,
        guards="too_polished",
        title="Plain words when asked how they feel",
        from_failures=("FAIL-1", "FAIL-2", "FAIL-3"),
        build=build
        or (
            lambda cls, case_id: Case(
                id=case_id,
                title="t",
                move="How do you feel?",
                expect=Expect(character="plain"),
            )
        ),
    )


class TestSharedCases:
    def test_none_are_written_yet_and_every_roleplay_passes(self):
        from app.core.roleplay_lab import registry

        assert shared_cases.SHARED_CASES == ()
        assert shared_cases.definition_problems() == []
        for roleplay_id in registry.ROLEPLAYS:
            cls = registry.load_roleplay(roleplay_id)
            assert shared_cases.problems(cls) == [], roleplay_id

    def test_a_shared_case_is_built_for_every_roleplay_pinning_its_ingredient(self):
        from app.core.roleplay_lab.practice import find_roleplay

        arjun = find_roleplay("LAB-002")
        [(item, case)] = shared_cases.for_roleplay(arjun, (_shared(),))
        assert case.id == "LAB-002-S01"
        assert shared_cases.for_roleplay(arjun, (_shared("ING-099"),)) == []
        skipped = _shared(build=lambda cls, case_id: None)
        assert shared_cases.for_roleplay(arjun, (skipped,)) == []

    def test_a_roleplay_needs_current_passing_results(self, monkeypatch):
        from app.core.roleplay_lab.practice import find_roleplay

        arjun = find_roleplay("LAB-002")
        shared = (_shared(),)
        monkeypatch.setattr(shared_cases, "load_results", lambda cls: None)
        assert "no SHARED_TESTS.json" in shared_cases.problems(arjun, shared)[0]
        items = shared_cases.for_roleplay(arjun, shared)
        good = {
            "fingerprint": shared_cases.fingerprint(arjun, items),
            "cases": [{"id": "LAB-002-S01", "runs": 5, "passes": 5}],
        }
        monkeypatch.setattr(shared_cases, "load_results", lambda cls: good)
        assert shared_cases.problems(arjun, shared) == []
        stale = {**good, "fingerprint": "sha256:old"}
        monkeypatch.setattr(shared_cases, "load_results", lambda cls: stale)
        assert "different code" in shared_cases.problems(arjun, shared)[0]

    def test_a_definition_must_cite_its_failures(self):
        bad = shared_cases.SharedCase("X1", "ING-26", "x", "t", (), lambda c, i: None)
        assert len(shared_cases.definition_problems((bad,))) == 3


# -- variants (ING-034) -----------------------------------------------------------


def _side(real, lines, opened):
    return {
        "roleplays": [
            {
                "code": "LAB-002",
                "version": "0.2.0",
                "runs": [
                    {
                        "characterLines": lines,
                        "realLines": real,
                        "secretsOpened": o,
                        "secretsTotal": 2,
                        "notReal": {"too_polished": lines - real},
                    }
                    for o in opened
                ],
                "cases": None,
            }
        ],
        "costUsd": 1.5,
    }


class TestVariants:
    def test_two_sides_are_compared_with_a_plain_verdict(self):
        a = variants.totals(_side(6, 10, [0] * 10 + [1] * 10))
        b = variants.totals(_side(9, 10, [2] * 20))
        assert a["runs"] == 20 and a["notReal"] == {"too_polished": 80}
        comparisons = variants.compare(a, b)
        text = variants.verdict(comparisons)
        assert text.startswith("4 of 4 differences are real")
        results = variants.results_json(a, b, comparisons)
        assert (
            results["a"]["secretsOpenedMean"] == 0.5
            and results["comparisons"][0]["real"]
        )

    def test_both_sides_get_this_checkouts_measuring_tools(self, tmp_path):
        variants.install_tools(tmp_path)
        assert (tmp_path / "app/core/roleplay_lab/wisdom/variants.py").exists()
        assert (tmp_path / "app/ingredients/realism.py").exists()
        assert (tmp_path / "app/ingredients/prompts/realism_judge.md").exists()

    def test_an_ingredient_side_plays_every_roleplay_pinning_it(self):
        found = [r.manifest.code for r in variants.roleplays_for("ING-026", [])]
        every = [
            registry.load_roleplay(rid).manifest.code for rid in registry.ROLEPLAYS
        ]
        assert sorted(found) == sorted(every)
        assert [
            r.manifest.code for r in variants.roleplays_for("ING-026", ["LAB-003"])
        ] == ["LAB-003"]
        assert [r.manifest.code for r in variants.roleplays_for("LAB-004", [])] == [
            "LAB-004"
        ]


# -- the builder benchmark (ING-035) --------------------------------------------------


class TestBenchmark:
    def test_strip_leaves_the_runtime_and_nothing_else(self, tmp_path):
        root = tmp_path
        for rel in (
            "ally-ai-learn/app/ingredients/journal.py",
            "ally-ai-learn/app/roleplays/__init__.py",
            "ally-ai-learn/app/roleplays/arjun/roleplay.py",
            "ally-ai-learn/app/core/roleplay_lab/contract.py",
            "ally-ai-learn/app/core/roleplay_lab/registry.py",
            "ally-ai-learn/.claude/skills/create-roleplay/SKILL.md",
            "ally-ai-learn/docs/roleplay-lab-save-learnings.md",
            "scripts/hooks/lab-wisdom-stop.sh",
            ".mcp.json",
            ".git/HEAD",
        ):
            (root / rel).parent.mkdir(parents=True, exist_ok=True)
            (root / rel).write_text("x")
        (root / ".claude").mkdir()
        (root / ".claude/settings.json").write_text(
            '{"hooks": {"SessionStart": [{"x": 1}], "Stop": [{"x": 2}]}}'
        )
        (root / "README.md").write_text("Start here.\nThe Roleplay Lab uses ING-005.\n")
        benchmark.strip(root)
        # A plain build cannot reach the store or be told to save to it.
        assert not (root / ".mcp.json").exists()
        assert not (root / "scripts/hooks").exists()
        assert not (root / "ally-ai-learn/docs/roleplay-lab-save-learnings.md").exists()
        settings = json.loads((root / ".claude/settings.json").read_text())
        assert "Stop" not in settings["hooks"] and "SessionStart" in settings["hooks"]
        assert not (root / "ally-ai-learn/app/ingredients").exists()
        assert not (root / ".git").exists()
        assert not (root / "ally-ai-learn/app/roleplays/arjun").exists()
        assert (root / "ally-ai-learn/app/roleplays/__init__.py").exists()
        assert (root / "ally-ai-learn/app/core/roleplay_lab/contract.py").exists()
        assert (
            "ROLEPLAYS: Dict[str, str] = {}"
            in (root / "ally-ai-learn/app/core/roleplay_lab/registry.py").read_text()
        )
        assert (root / "README.md").read_text() == "Start here.\n"

    def test_a_package_goes_through_text_parts_and_back(self, tmp_path, monkeypatch):
        package = tmp_path / "bench_1_full"
        (package / "prompts").mkdir(parents=True)
        (package / "__init__.py").write_text("from .roleplay import Asha\n")
        text = os.urandom(20_000).hex()  # does not compress away
        (package / "prompts" / "actor.md").write_text(text)
        monkeypatch.setattr(benchmark, "PART_CHARS", 1_000)
        parts = benchmark.pack(package, "app.roleplays.bench_1_full:Asha")
        assert len(parts) > 1 and parts[0].startswith(f"PART 1/{len(parts)}:")
        out = benchmark.unpack(list(reversed(parts)), tmp_path / "out")
        assert out == {
            "cls": "app.roleplays.bench_1_full:Asha",
            "package": "bench_1_full",
        }
        assert (tmp_path / "out/bench_1_full/prompts/actor.md").read_text() == text
        with pytest.raises(ValueError, match="missing"):
            benchmark.unpack(parts[:1], tmp_path / "other")

    def test_a_held_out_case_is_judged_as_a_whole_call(self):
        case = benchmark.case_for(
            {"id": "H1", "title": "Opens up", "expect": "says it", "safety": True}
        )
        assert (
            case.player == "listener"
            and case.safety
            and case.expect.character == "says it"
        )

    def test_a_round_compares_the_arms(self):
        def score(arm, brief, attempt, passed, real):
            return {
                "arm": arm,
                "brief": brief,
                "attempt": attempt,
                "passed": passed,
                "total": 4,
                "realLines": real,
                "lines": 10,
                "scoringUsd": 2.0,
            }

        scores = [
            score("plain", "BRIEF-1", 0, 1, 5),
            score("plain", "BRIEF-1", 1, 3, 6),
            score("full", "BRIEF-1", 0, 4, 9),
            score("plain", "BRIEF-2", 0, 2, 5),
            score("plain", "BRIEF-2", 1, 4, 6),
            score("full", "BRIEF-2", 0, 3, 8),
            score("full", "BRIEF-2", 1, 4, 9),
        ]
        summary = benchmark.summarize(scores, {"full": 30.0, "plain": 25.0})
        full, plain = summary["arms"]["full"], summary["arms"]["plain"]
        assert full["firstTryPassRate"] == 7 / 8 and plain["firstTryPassRate"] == 3 / 8
        assert full["tuningRoundsToPass"] == [0, 1] and plain["tuningRoundsToPass"] == [
            None,
            1,
        ]
        assert plain["neverPassed"] == 1 and full["buildUsd"] == 30.0
        assert full["realism"] == 0.9
        assert "A = plain Claude Code" in benchmark.round_verdict(summary)


# -- calibration and the gold set ------------------------------------------------------


def test_a_rated_line_is_judged_on_the_call_before_it():
    item = {
        "before": [
            {"speaker": "character", "text": "Hi"},
            {"speaker": "player", "text": "Hello"},
        ],
        "line": "Well…",
    }
    assert as_lines(item) == [
        ("character", "Hi"),
        ("counselor", "Hello"),
        ("character", "Well…"),
    ]


def test_gold_set_agreement_counts_like_the_store():
    rows = goldset.agreement(
        [(["MS-02.B1"], ["MS-02.B1"]), (["MS-02.B1"], []), ([], [])]
    )
    assert rows["MS-02.B1"] == {
        "both": 1,
        "staffOnly": 1,
        "observerOnly": 0,
        "agreement": pytest.approx(0.667),
        "tooFew": True,
    }


def test_this_doc_lists_the_store_tools():
    doc = Path(__file__).resolve().parents[3] / "docs" / "roleplay-lab-wisdom.md"
    text = doc.read_text(encoding="utf-8")
    for tool in (
        "find_lab_lessons",
        "find_golden_lines",
        "record_lab_revision",
        "import_lab_wisdom",
    ):
        assert tool in text
