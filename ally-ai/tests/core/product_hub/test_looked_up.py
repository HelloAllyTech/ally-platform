"""12-15: the researcher's brief carries what the run already looked up (the sweep)."""

from app.core.product_hub.interview import (
    LOOKED_UP_CHARS,
    SOURCE_CHARS,
    looked_up_lines,
    research_context,
)


def test_no_looked_up_keeps_the_brief_as_it_was():
    c = {"idea": {"words": "Export the report"}}
    assert looked_up_lines(c) == []
    assert research_context(c) == "Export the report"


def test_looked_up_sources_are_listed_with_their_refs():
    c = {
        "idea": {"words": "Export the report"},
        "lookedUp": [
            {
                "source": "OPP-0038 Report export",
                "text": "Planned  in\nMarch",
                "sourceRef": "roadmap:OPP-0038",
            },
            {"source": "Pull request #42: CSV export", "text": "Merged 2026-12-01."},
            {"source": "", "text": "dropped: no source"},
            "not a dict",
        ],
    }
    out = research_context(c)
    assert out.startswith("Export the report\n\n<already_looked_up>")
    assert (
        "- OPP-0038 Report export [sourceRef: roadmap:OPP-0038]: Planned in March"
        in out
    )
    assert "- Pull request #42: CSV export: Merged 2026-12-01." in out
    assert "dropped" not in out
    assert out.rstrip().endswith("</already_looked_up>")


def test_long_words_and_long_lists_are_cut_separately():
    c = {
        "idea": {"words": "w" * (SOURCE_CHARS + 500)},
        "lookedUp": [{"source": f"s{i}", "text": "t" * 300} for i in range(100)],
    }
    out = research_context(c)
    head, _, rest = out.partition("\n\n<already_looked_up>")
    assert len(head) == SOURCE_CHARS
    assert len(rest) < LOOKED_UP_CHARS + 400
