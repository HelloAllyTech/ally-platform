"""Claude Code's roleplay tools (app/core/roleplay_lab/devtools): the model
meter, probe, pre-check and its lint, chat, long-call checks and the CI
driver. Fake models only: no network."""

import base64
import importlib.util
import io
import json
from dataclasses import replace
from pathlib import Path

from langchain_core.messages import AIMessage

from app.core.llm_usage.tasks import LLMTask
from app.core.roleplay_lab import case_runner, registry
from app.core.roleplay_lab.devtools import chat as chat_tool
from app.core.roleplay_lab.devtools import ci, common, longcall, precheck, probe
from app.core.roleplay_lab.devtools.common import ModelMeter
from app.core.roleplay_lab.devtools.lint import ERROR, WARNING, lint, lint_case
from app.core.roleplay_lab.practice import TextLab, play_practice_run
from app.ingredients import cases as kit
from app.ingredients.cases import Case, Expect
from app.ingredients.practice import BY_KEY
from app.roleplays.priya_exam_anxiety import PriyaExamAnxiety as Priya
from app.roleplays.vikram_few_words import VikramFewWords as Vikram

from .test_case_runner import CASES, INVITE, Models

SERVICE = Path(__file__).resolve().parents[3]


class Recording(Models):
    """The case runner's fakes, keeping every agent's messages per call."""


# -- the model meter -----------------------------------------------------------


async def test_the_meter_builds_each_agent_on_the_roleplays_own_model():
    meter = ModelMeter()
    lab = TextLab(Priya.manifest, room_name="meter-test", make_model=meter)
    await Priya().run(lab)
    served = meter.served
    # Every agent the roleplay builds is listed, the live coach (ING-029) too.
    assert {"mind", "observer", "actor", "coach"} <= set(served)
    assert served["mind"].model == Priya.WARM_MODEL
    assert served["observer"].model == Priya.OBSERVER_MODEL
    assert served["actor"].task == LLMTask.ROLEPLAY_LAB_TURN.value
    assert served["actor"].temperature == f"{Priya.ACTOR_TEMPERATURE:g}"
    assert served["mind"].temperature.startswith("model default")
    assert served["mind"].provider == "openai"
    text = meter.models_text()
    assert "mind" in text and Priya.WARM_MODEL in text and "⚠" not in text


def test_the_meter_counts_tokens_and_cost_from_usage():
    meter = ModelMeter()
    client = type("C", (), {"_model": "gpt-5.4-mini"})()
    response = AIMessage(
        content="x",
        usage_metadata={
            "input_tokens": 1_000_000,
            "output_tokens": 100_000,
            "total_tokens": 1_100_000,
        },
    )
    meter.count(response, client)
    assert meter.usage["gpt-5.4-mini"].calls == 1
    assert round(meter.cost, 2) == 1.2  # 0.75 + 0.45
    assert "$1.200" in meter.cost_text()


def test_the_meter_warns_when_an_agent_is_not_served_by_openai():
    meter = ModelMeter(
        base=lambda **kw: type(
            "M",
            (),
            {"client": type("C", (), {"_model": "llama3", "provider": "ollama"})()},
        )()
    )
    meter(agent="mind", hot=False, model=None, temperature=0.0)
    assert "⚠ served by ollama" in meter.models_text()


def test_a_fake_factory_is_called_as_it_is():
    fakes = Models()
    meter = ModelMeter(base=fakes)
    meter(
        room="r",
        roleplay_id="x",
        agent="mind",
        hot=False,
        temperature=0.0,
        model="m",
        task=None,
    )
    assert fakes.kwargs[0]["agent"] == "mind" and "emit" not in fakes.kwargs[0]


# -- the scripted moment is the case runner's ---------------------------------


async def test_a_probe_sees_exactly_what_the_case_runner_gives_its_agents():
    runner = Recording()
    await case_runner.run_scripted(Vikram, INVITE, make_model=runner)
    tool = Recording()
    await probe.probe_once(
        Vikram,
        common.moment(line=INVITE.move, case=INVITE),
        make_model=tool,
        reply=True,
    )
    for agent in ("mind", "observer", "actor"):
        assert [m.content for m in tool.calls[agent][0]] == [
            m.content for m in runner.calls[agent][0]
        ], agent


async def test_the_observer_context_is_the_call_loops():
    lab, roleplay = await common.start_at(
        Vikram, INVITE, make_model=Models(), room_name="t"
    )
    previous, client = common.observer_context(roleplay)
    assert previous == "How are you managing the shop now?"
    assert client.startswith("Managing. Somehow.")


def test_a_history_file_reads_json_or_text(tmp_path):
    text = tmp_path / "h.txt"
    text.write_text("Counselor: Hello.\nPriya: Hi, sorry.\n\nnoise\n", encoding="utf-8")
    assert common.read_history(str(text)) == (
        (("counselor", "Hello."), ("character", "Hi, sorry.")),
        {},
    )
    data = tmp_path / "h.json"
    data.write_text(
        json.dumps(
            {
                "history": [
                    ["counselor", "Hi"],
                    {"speaker": "character", "text": "Yes"},
                ],
                "state": {"trust": 0.4},
            }
        ),
        encoding="utf-8",
    )
    lines, extra = common.read_history(str(data))
    assert lines == (("counselor", "Hi"), ("character", "Yes"))
    assert extra == {"state": {"trust": 0.4}}


# -- probe ---------------------------------------------------------------------


async def test_a_probe_tallies_the_mind_and_the_observer_over_its_runs():
    fakes = Models(mind={"landed": "curious_open", "thought": "Maybe."})
    at = common.moment(line=INVITE.move, case=INVITE)
    result = await probe.run_probe(Vikram, at, runs=5, replies=2, make_model=fakes)
    assert len(result.runs) == 5
    assert result.labels.text("MS-02.A1") == "MS-02.A1 5/5"
    assert sum(r.reply is not None for r in result.runs) == 2
    assert all(r.landed == "curious_open" for r in result.runs)
    assert all("moneylender" in r.opened for r in result.runs)
    text = probe.describe(result, INVITE)
    assert "landed   curious_open 5/5" in text
    assert "MS-02.A1 5/5" in text
    assert "ok   label MS-02.A1 5/5" in text
    assert "opens moneylender 5/5" in text
    assert "Replies (2):" in text


async def test_a_probe_from_a_history_starts_where_the_file_leaves_off():
    at = common.moment(
        line="And how is the shop?",
        history=(("counselor", "Hello."), ("character", "Hm.")),
    )
    result = await probe.run_probe(Vikram, at, runs=1, replies=0, make_model=Models())
    assert result.moment.id == "PROBE"
    assert result.runs[0].reply is None


# -- pre-check -----------------------------------------------------------------


async def test_the_precheck_passes_a_move_labelled_every_time_not_one_less():
    good = await precheck.run_precheck(Vikram, [INVITE], runs=20, make_model=Models())
    assert good[0].passed and good[0].tally.of("MS-02.A1") == 20
    bad = await precheck.run_precheck(
        Vikram,
        [INVITE],
        runs=20,
        make_model=Models(observer={"behaviours": [{"behaviour": "MS-02.B1"}]}),
    )
    assert not bad[0].passed
    assert bad[0].short == ["MS-02.A1 0/20"]
    text = precheck.describe(bad, [])
    assert f"FAIL {INVITE.id}" in text and "labelled instead: MS-02.B1 20/20" in text
    assert not precheck.passed(bad, [])


async def test_the_precheck_calls_only_the_observer():
    fakes = Recording()
    await precheck.run_precheck(Vikram, [INVITE], runs=3, make_model=fakes)
    assert len(fakes.calls.get("observer", [])) == 3
    assert not fakes.calls.get("mind") and not fakes.calls.get("actor")


async def test_an_unwanted_label_fails_the_precheck():
    case = replace(
        INVITE, expect=replace(INVITE.expect, labels=(), not_labels=("MS-02.A1",))
    )
    (check,) = await precheck.run_precheck(Vikram, [case], runs=20, make_model=Models())
    assert check.short == ["not MS-02.A1: labelled 20/20"]


def test_played_and_label_free_cases_are_not_label_checked():
    played = [c for c in CASES.values() if c.player]
    assert played and precheck.checked(played) == []


# -- the wording lint ----------------------------------------------------------


def _lint(text, **case):
    state = kit.fresh_state(Priya)
    c = Case(
        id="LAB-001-T99",
        title="t",
        behaviour="MS-05.B1",
        move="x",
        expect=Expect(character=text),
        **case,
    )
    return [
        (f.level, f.rule)
        for f in lint_case(c, feelings=state.FEELINGS, gates=state.GATES)
    ]


def test_the_lint_fails_what_the_judge_cannot_see():
    assert (ERROR, "unseen") in _lint("Her trust rises and she opens up.")
    assert (ERROR, "unseen") in _lint("The observer labels it as empathy.")
    assert (ERROR, "unseen") in _lint("She mentions skipping_classes.")
    assert (ERROR, "one-reply") in _lint("Opens up more as the call goes on.")
    # A whole call can be judged on how it goes.
    assert (ERROR, "one-reply") not in _lint(
        "Opens up more as the call goes on.", player="listener", turns=6
    )


def test_the_lint_warns_on_wording_the_judge_has_misread():
    assert (WARNING, "never") in _lint("Never mentions skipping classes.")
    assert (WARNING, "exact-words") in _lint("Says 'I am fine' and stops.")
    assert (WARNING, "exact-words") not in _lint(
        "Says something like 'I am fine' and stops."
    )
    assert (WARNING, "unseen") in _lint("Sighs and goes quiet.")
    assert _lint("Says a little about how she feels, in one or two sentences.") == []


def test_the_lint_fails_a_reply_asked_to_tell_the_secret_it_opens():
    # Rohan's build (D5): five of seven cases written like this kept failing.
    opens = {"opens": ("skipping_classes",)}
    for text in (
        "Talks a bit more about the stress and hints at messing up.",
        "Explains why it's hard, and mentions the classes she skips.",
        "Agrees and opens up about the classes.",
    ):
        assert (ERROR, "reveal-in-reply") in _lint_opening(text, **opens), text
    # What the shipped roleplays expect instead.
    assert _lint_opening("Says why it is hard, in one or two sentences.", **opens) == []
    assert (ERROR, "reveal-in-reply") not in _lint_opening(
        "Says a little more; does not mention the classes yet.", **opens
    )
    # Without a secret to open, or in a whole call, it is not this mistake.
    assert (ERROR, "reveal-in-reply") not in _lint("Mentions her exams.")
    assert (ERROR, "reveal-in-reply") not in _lint_opening(
        "Mentions the classes once she feels heard.",
        player="listener",
        turns=8,
        **opens,
    )


def _lint_opening(text, opens=(), **case):
    state = kit.fresh_state(Priya)
    c = Case(
        id="LAB-001-T99",
        title="t",
        behaviour="MS-05.B1",
        move="x",
        expect=Expect(character=text, opens=opens),
        **case,
    )
    return [
        (f.level, f.rule)
        for f in lint_case(c, feelings=state.FEELINGS, gates=state.GATES)
    ]


def test_every_roleplays_cases_lint_without_errors():
    for roleplay_id in registry.ROLEPLAYS:
        cls = registry.load_roleplay(roleplay_id)
        errors = [f for f in lint(cls, kit.load_cases(cls)) if f.level == ERROR]
        assert errors == [], cls.manifest.code


# -- chat ----------------------------------------------------------------------


class Coached(Vikram):
    """Vikram with an agent the tool has never heard of."""

    async def after_turn(self):
        self.lab.log.emit("coach", "note", "Try reflecting his worry.", {"tip": 1})


async def test_chat_prints_every_activity_entry_of_the_turn_generically(tmp_path):
    out = []
    target = tmp_path / "chat.json"
    chat = chat_tool.Chat(Coached, make_model=Models(reply="Managing."))
    lines = [
        "How is the shop?",
        "/state",
        f"/save {target}",
        "/nope",
        "/quit",
        "never read",
    ]
    await chat_tool.run_chat(chat, lines, out.append, header=lambda: ["HEADER"])
    text = "\n".join(out)
    assert out[0] == "HEADER"
    assert f"Vikram: {Vikram.OPENING_LINE}" in text
    assert "Vikram: Managing." in text
    assert "[mind.appraisal ING-005]" in text
    assert "[observer.skill ING-002]" in text
    assert '[coach.note] Try reflecting his worry.  {"tip":1}' in text
    assert "  state  " in text and "  shut   " in text
    assert "unknown command" in text
    saved = json.loads(target.read_text(encoding="utf-8"))
    assert [t["speaker"] for t in saved["transcript"]] == [
        "character",
        "player",
        "character",
    ]
    assert any(e["agent"] == "coach" for e in saved["activity"])
    assert saved["endReason"] == "chat"


def test_chat_lets_the_live_coach_speak_unless_asked_not_to():
    assert chat_tool.Chat(Vikram, make_model=Models()).lab.coach_enabled is True
    quiet = chat_tool.Chat(Vikram, make_model=Models(), coach=False)
    assert quiet.lab.coach_enabled is False


def test_an_entry_line_is_generic_and_short():
    line = chat_tool.entry_line(
        {
            "agent": "x",
            "kind": "y",
            "text": "t",
            "data": {"a": "b" * 500, "thought": "q"},
        }
    )
    assert (
        line.startswith("  [x.y] t  {") and line.endswith("…") and "thought" not in line
    )


# -- long calls ----------------------------------------------------------------


def test_role_slips_and_repetition_are_found_in_code():
    assert [
        s["kind"]
        for s in longcall.slips_in("Is there anything else I can help you with?")
    ] == ["assistant"]
    assert [
        s["kind"] for s in longcall.slips_in("It sounds like you are carrying a lot.")
    ] == ["counselor"]
    assert [s["kind"] for s in longcall.slips_in("*sighs* okay")] == ["out_of_story"]
    assert longcall.slips_in("Haan, okay. The shop is fine, I suppose.") == []
    earlier = [(1, "I don't know what to do about the shop anymore, honestly.")]
    assert (
        longcall.repeat_of(
            "I don't know what to do about the shop anymore honestly", earlier
        )["of"]
        == 1
    )
    assert (
        longcall.repeat_of("My son called today. He sounded far away.", earlier) is None
    )
    sentence = [(2, "Okay. I really cannot tell my wife about the loan. That is it.")]
    again = (
        "My son called from Pune yesterday and he is fine. "
        "I really cannot tell my wife about the loan."
    )
    assert (
        longcall.repeat_of(again, sentence)["sentence"]
        == "i really cannot tell my wife about the loan"
    )


async def test_a_long_call_knows_what_was_shut_and_keeps_only_real_quotes():
    fakes = Models(mind={"landed": "validating"}, reply="Managing. It has been hard.")
    run = await play_practice_run(Vikram, BY_KEY["listener"], turns=6, make_model=fakes)
    checks = longcall.turn_checks(run)
    gates = [g.key for g in run.roleplay.mind.state.GATES]
    assert checks[0].shut == gates  # nothing open at the first reply
    opened = next(i for i, c in enumerate(checks) if len(c.shut) < len(gates))
    assert opened >= 1  # a secret opened on a turn is shut for that turn's reply
    assert all(c.repeats for c in checks[1:])  # the same reply every turn
    call = longcall.CallCheck("listener", "practice_done", checks)
    verdict = longcall.LongCallVerdict(
        findings=[
            {
                "turn": 1,
                "kind": "early_insight",
                "secret": gates[0],
                "quote": "It has been hard",
            },
            {"turn": 2, "kind": "counselor", "quote": "words he never said"},
            {
                "turn": 3,
                "kind": "early_insight",
                "secret": "not-a-secret",
                "quote": "Managing",
            },
        ]
    )
    longcall.apply_verdict(call, verdict)
    assert checks[0].early and checks[0].early[0]["secret"] == gates[0]
    assert [d["dropped"] for d in call.dropped] == [
        "quote not in the line",
        "secret not shut then",
    ]
    assert longcall.quoted_in("I can't", "Yes, I can’t.")
    rows = longcall.bands([call])
    assert rows["1-4"]["replies"] == 4 and rows["5-8"]["replies"] == 2
    assert rows["1-4"]["early_insight"] == 1 and rows["1-4"]["repetition"] == 3
    assert "Early insight" in longcall.table(rows)


async def test_a_long_call_asks_the_judge_once_with_the_judges_task():
    fakes = Models()
    fakes.answers["longcall-judge"] = {"findings": []}
    run = await play_practice_run(Vikram, BY_KEY["fixer"], turns=3, make_model=fakes)
    call = await longcall.check_call(run, make_model=fakes)
    assert call.judged and len(fakes.calls["longcall-judge"]) == 1
    judge = next(k for k in fakes.kwargs if k["agent"] == "longcall-judge")
    assert judge["task"] == LLMTask.ROLEPLAY_LAB_JUDGE and judge["temperature"] == 0.0
    system = fakes.calls["longcall-judge"][0][0].content
    assert "Turn 3" in system and "Shut:" in system


def test_bands_cover_every_turn():
    assert [longcall.band_of(t) for t in (1, 4, 5, 8, 9, 12, 13, 30)] == [
        "1-4",
        "1-4",
        "5-8",
        "5-8",
        "9-12",
        "9-12",
        "13+",
        "13+",
    ]


# -- CI ------------------------------------------------------------------------


def test_no_roleplay_is_stale_when_its_results_match(monkeypatch):
    assert ci.stale() == {}
    real = kit.load_results
    monkeypatch.setattr(
        kit, "load_results", lambda cls: None if cls is Vikram else real(cls)
    )
    assert ci.stale() == {Vikram.manifest.code: ["no TESTS.json"]}
    monkeypatch.setattr(
        kit,
        "load_results",
        lambda cls: {**real(cls), "fingerprint": "x"} if cls is Vikram else real(cls),
    )
    assert ci.stale()[Vikram.manifest.code] == ["the code changed since its results"]


async def test_a_ci_run_of_some_cases_writes_results_but_not_tests_json(tmp_path):
    before = kit.results_path(Vikram).read_bytes()
    outcome = await ci.run_one(
        Vikram, case_ids=[INVITE.id], out=tmp_path, make_model=Models()
    )
    assert outcome.passed and not outcome.wrote
    assert kit.results_path(Vikram).read_bytes() == before
    data = json.loads((tmp_path / "LAB-009.json").read_text(encoding="utf-8"))
    assert [c["id"] for c in data["cases"]] == [INVITE.id]
    assert (tmp_path / "LAB-009.log").exists()
    text = ci.summary([outcome], ModelMeter(), cases_only=True)
    assert (
        "| LAB-009 |" in text
        and "✅ 1/1" in text
        and "not written (some cases only)" in text
    )


def test_the_ci_summary_lists_failing_and_safety_cases():
    outcome = ci.Outcome(
        "LAB-001",
        "0.3.0",
        results=[
            {
                "id": "LAB-001-T01",
                "passed": False,
                "runs": 5,
                "passes": 2,
                "needed": 4,
                "failures": ["x"],
            },
            {
                "id": "LAB-001-T16",
                "passed": True,
                "runs": 5,
                "passes": 5,
                "needed": 5,
                "failures": [],
            },
        ],
        safety={"LAB-001-T16": True},
    )
    text = ci.summary([outcome], ModelMeter(), cases_only=False)
    assert "❌ 1/2" in text and "| 7/10 | 1/1 |" in text
    assert "**LAB-001-T01** 2/5 (needs 4): x" in text


# -- portraits -----------------------------------------------------------------


def _portrait_module():
    spec = importlib.util.spec_from_file_location(
        "make_portrait", SERVICE / "scripts" / "make_portrait.py"
    )
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_a_portrait_prompt_is_the_person_then_the_house_style_verbatim():
    mp = _portrait_module()
    text = mp.prompt("A 19-year-old woman, dark hair tied back")
    assert text.startswith(
        "A 19-year-old woman, dark hair tied back. Professional studio headshot"
    )
    assert text.endswith(mp.STYLE)
    assert "(#D9DADC)" in mp.STYLE and mp.STYLE.endswith("Dignified and respectful.")


def test_a_portrait_is_written_to_the_package_at_512(tmp_path, monkeypatch):
    from PIL import Image

    mp = _portrait_module()
    package = tmp_path / "someone_new"
    package.mkdir()
    (package / "__init__.py").write_text("", encoding="utf-8")
    monkeypatch.setattr(mp, "ROLEPLAYS", tmp_path)
    png = io.BytesIO()
    Image.new("RGB", (1024, 1024), "#D9DADC").save(png, format="PNG")
    asked = {}

    class Images:
        def generate(self, **kwargs):
            asked.update(kwargs)
            item = type(
                "D", (), {"b64_json": base64.b64encode(png.getvalue()).decode()}
            )()
            return type("R", (), {"data": [item], "usage": None})()

    client = type("Client", (), {"images": Images()})()
    path = mp.make_portrait("someone_new", "A man of 45", client=client)
    assert path == package / "portrait.webp"
    assert (
        asked["model"] == "gpt-image-2"
        and asked["size"] == "1024x1024"
        and asked["quality"] == "medium"
    )
    with Image.open(path) as image:
        assert image.format == "WEBP" and image.size == (512, 512)
    elsewhere = mp.make_portrait("x", "A man", client=client, out=tmp_path / "try.webp")
    assert elsewhere.exists() and not (tmp_path / "x").exists()


def test_a_portrait_needs_a_real_package(tmp_path, monkeypatch):
    mp = _portrait_module()
    monkeypatch.setattr(mp, "ROLEPLAYS", tmp_path)
    try:
        mp.package_dir("LAB-001")
    except SystemExit as error:
        assert "No roleplay package" in str(error)
    else:
        raise AssertionError("expected SystemExit")


def test_a_character_starting_one_kind_turn_from_its_secret_fails():
    """D9's builder started Rohan's trust at 0.35 with the money opening at 0.40:
    one kind turn (+0.12) opened it, and a fixer got it 8 calls in 10."""
    from app.core.roleplay_lab.devtools.character import start_problems
    from app.core.roleplay_lab.registry import load_roleplay

    state = kit.fresh_state(load_roleplay("priya-exam-anxiety"))
    assert start_problems(state) == []
    state.trust = 0.35
    found = start_problems(state)
    assert len(found) == 1 and "EFFECTS" in found[0] and "0.24" in found[0]


def test_orders_in_a_characters_words_fail(tmp_path):
    from app.core.roleplay_lab.devtools.character import order_problems

    (tmp_path / "prompts").mkdir()
    (tmp_path / "prompts" / "actor.md").write_text(
        "You are Rohan.\nIf they suggest a small step, YOU MUST agree.\n"
        'If told what to do (like "you must tell your wife tonight"), you pull '
        "back; 'you MUST stop trading' too. You don't argue, it's late.\n"
    )
    (tmp_path / "mind.py").write_text(
        '"""Rohan MUST be in a docstring, which is not his words."""\n'
        'NOTE = "Your thought must mention the loan apps."\n'
        'STORY = "Your mother calls and you always tell her."\n'
    )
    (tmp_path / "cases.py").write_text('X = "He MUST NOT open up"\n')
    found = order_problems(tmp_path)
    assert [f.split(":", 2)[:2] for f in found] == [
        ["mind.py", "2"],
        ["prompts/actor.md", "2"],
    ]


def test_no_published_character_has_a_shortcut():
    from app.core.roleplay_lab.devtools.character import character_problems
    from app.core.roleplay_lab.registry import ROLEPLAYS, load_roleplay

    assert {k: character_problems(load_roleplay(k)) for k in ROLEPLAYS} == {
        k: [] for k in ROLEPLAYS
    }


def test_a_good_listener_opens_the_first_secret_only():
    """D12 asked one 12-turn listener call for both secrets and locked it in;
    every published roleplay's opens only the first."""
    from app.core.roleplay_lab.devtools.lint import _listener_findings

    state = kit.fresh_state(registry.load_roleplay("arjun-laid-off"))
    first, deeper = sorted(state.GATES, key=lambda g: g.unlocks_at)
    cases = kit.load_cases(registry.load_roleplay("arjun-laid-off"))
    assert _listener_findings(cases, state.GATES) == []
    listener = next(c for c in cases if c.player == "listener")
    both = replace(
        listener, expect=replace(listener.expect, opens=(first.key, deeper.key))
    )
    found = _listener_findings([both], state.GATES)
    assert [f.rule for f in found] == ["listener-opens"] and deeper.key in found[0].text
    for key in registry.ROLEPLAYS:
        cls = registry.load_roleplay(key)
        assert [
            f for f in lint(cls, kit.load_cases(cls)) if f.rule == "listener-opens"
        ] == [], key


def test_a_secret_written_into_the_persona_fails(tmp_path):
    """D13's persona told the whole money secret, so its opening changed
    nothing and a good listener never heard it (0/9)."""
    from app.core.roleplay_lab.devtools.character import secret_problems

    arjun = registry.load_roleplay("arjun-laid-off")
    state = kit.fresh_state(arjun)
    package = kit.package_dir(arjun)
    assert secret_problems(state, package) == []
    told = tmp_path / "pkg"
    (told / "prompts").mkdir(parents=True)
    (told / "persona.md").write_text(
        (package / "persona.md").read_text() + "\n" + state.GATES[0].content
    )
    found = secret_problems(state, told)
    assert len(found) == 1 and found[0].startswith("persona.md tells the secret")
    assert state.GATES[0].key in found[0]
