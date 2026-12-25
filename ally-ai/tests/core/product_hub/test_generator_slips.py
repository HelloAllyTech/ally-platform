"""12-25: what drops a write-up and what only gets put right or remarked on."""

from types import SimpleNamespace

import pytest

from app.core.product_hub.generator.reviewer import code_checks, overlap
from app.core.product_hub.generator.schemas import EvidenceBar
from app.core.product_hub.generator.slips import tidy, two_sentences
from app.core.product_hub.generator.submit import note_topics


def signal(ref="n1", **over):
    return {
        "ref": ref,
        "source": "notes",
        "sourceRef": f"note:{ref}",
        "noteId": ref,
        "seenAt": "2026-12-20T00:00:00Z",
        "quote": "q",
        **over,
    }


def draft(**over):
    return {
        "title": "Show the checks a bot failed",
        "summary": "Trainers can't see it. This shows it.",
        "prd": {"problem": "p", "users": "u"},
        "signals": [signal()],
        "claims": [{"section": "problem", "text": "p", "signalRefs": ["n1"]}],
        "questions": [],
        **over,
    }


def opp(code, stage="active", same=0.9, **over):
    return {
        "code": code,
        "title": f"title of {code}",
        "stage": stage,
        "sameChange": same,
        **over,
    }


def test_the_summary_is_cut_to_two_sentences_and_a_dot_inside_one_is_not_an_end():
    assert two_sentences("One. Two! Three? Four.") == "One. Two!"
    assert two_sentences("Tools, e.g. Zoom, help. Two.") == (
        "Tools, for example Zoom, help. Two."
    )


def test_a_question_keeps_four_answers_and_stays_without_a_name():
    out = tidy(
        draft(
            questions=[
                {
                    "text": "Which?",
                    "proposedAnswers": ["a", "a", "b", "c", "d", "e"],
                    "recipients": [],
                }
            ]
        ),
        set(),
    )
    assert out["questions"][0]["proposedAnswers"] == ["a", "b", "c", "d"]
    assert out["questions"][0]["recipients"] == []


def test_a_question_with_nothing_to_choose_becomes_an_open_point():
    q = {"text": "Which team?", "proposedAnswers": ["a"], "criterionKey": "users"}
    out = tidy(draft(questions=[q]), set())
    assert out["questions"] == []
    assert out["prd"]["users"] == "u\n\nStill open: Which team?"


def test_only_an_empty_optional_answer_is_taken_out():
    out = tidy(draft(prd={"problem": "", "extra": ""}), {"extra"})
    assert out["prd"] == {"problem": ""}


def req(**over):
    return SimpleNamespace(
        evidence_bar=EvidenceBar(),
        case_criteria=[],
        prd_sections=["problem", "users"],
        opportunities=[],
        **over,
    )


def test_the_bar_is_skipped_only_for_what_a_person_picked():
    run = SimpleNamespace(
        request=req(
            notes=[SimpleNamespace(id="n1")], signals=[], candidates=[], people=[]
        ),
        returned_refs=set(),
        packed_refs=set(),
        plan_quotes={},
    )

    def check(**kw):
        return code_checks(run, draft(), set(), None, **kw)

    assert (check() or "").startswith("below the evidence bar")
    assert check(picked=True) is None


NAMED = "It asks for the same change as OPP-7."


@pytest.mark.parametrize(
    "duplicates,reviewer_says,dropped,remark",
    [
        ([opp("OPP-7")], True, "duplicate of OPP-7", None),
        ([opp("OPP-7")], False, None, "overlap with OPP-7"),
        ([opp("OPP-7", same=0.3)], True, None, "overlap with OPP-7"),
        ([], True, None, "other work on the Roadmap"),
        ([opp("OPP-7", same=0.3)], False, None, None),
        (
            [opp("OPP-7", "released", releasedAt="2026-12-22T00:00:00Z")],
            True,
            "already released as OPP-7",
            None,
        ),
        # Written about again after its release: the product owner decides.
        (
            [opp("OPP-7", "released", releasedAt="2026-12-01T00:00:00Z")],
            True,
            None,
            "already released",
        ),
        ([opp("OPP-7", "released")], False, None, "already released"),
    ],
)
def test_a_duplicate_needs_both_models(duplicates, reviewer_says, dropped, remark):
    why, says = overlap(draft(duplicates=duplicates), reviewer_says, NAMED)
    assert (dropped is None and why is None) or dropped in why
    assert (remark is None and says is None) or remark in says


def topic_of(left):
    run = SimpleNamespace(
        request=req(), notes={"n1": SimpleNamespace(person=True, source="person")}
    )
    themes = {"k": {"title": "Logo", "signals": {"n1": signal()}, "meetsBar": False}}
    [topic] = note_topics(run, themes, set(), left)
    return topic.outcome


def test_a_topic_left_out_for_another_reason_is_not_short_of_evidence():
    assert topic_of({}) == "evidence"
    assert topic_of({"k": "below the evidence bar: 1 more"}) == "evidence"
    assert topic_of({"k": "matches a non-goal (nongoal-3)"}) == "other"
