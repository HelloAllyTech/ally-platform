"""FX20 J (T20-16): removing citation talk from a reply never joins the sentences
either side of it, and a "See:" aside naming a section goes whole.

The 20 Dec test saw "…laana hoga.crop insurance claims section.": the model wrote
"…laana hoga.(See: crop insurance claims section.)", the cleaner took "(See:" and the
stray ")", and the label stayed glued to the sentence before it.
"""

import re

import pytest

from app.core.agent_runtime.check.text import without_citation_marks

GLUED = re.compile(r"[.!?।][^\W\d_]")


def test_a_see_aside_naming_a_section_goes_whole():
    said = "Claim form ke saath documents laana hoga."
    for aside in (
        "(See: crop insurance claims section.)",
        " (See: crop insurance claims section.)",
        "\nSee: crop insurance claims section.",
        " (Cited: crop insurance claims.)",
    ):
        assert without_citation_marks(said + aside) == said


def test_a_see_aside_listing_facts_stays():
    assert "application form" in without_citation_marks(
        "Bring your papers (see: application form, ID card)."
    )


# Every citation form the cleaner removes, between two sentences with no space.
MARKS = [
    "[2]",
    "[1, 4]",
    "(cite 2)",
    "(Source: [1])",
    "(Sources: our list)",
    "(See: the fees section.)",
    "(Cited: the guide.)",
    "【3】",
    "(passages 1, 2.)",
    "(सूत्र: सेवा सूची)",
]


@pytest.mark.parametrize("mark", MARKS)
def test_a_removed_mark_never_joins_two_sentences(mark):
    reply = without_citation_marks(f"The camp is free.{mark}Bring a soil sample.")
    assert not GLUED.search(reply), reply
    assert reply.startswith("The camp is free.")
    assert reply.endswith("Bring a soil sample.")


@pytest.mark.parametrize("mark", MARKS)
def test_a_removed_mark_never_leaves_a_space_before_a_stop(mark):
    assert without_citation_marks(f"The camp is free {mark}.") == "The camp is free."
    assert without_citation_marks(f"शिविर मुफ़्त है {mark}।") == "शिविर मुफ़्त है।"
