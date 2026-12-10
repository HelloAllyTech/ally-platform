"""The builder draft takes a text answered as a list of lines (care team, 10 Dec)."""

from app.core.builder.schemas import DraftOut


def test_instructions_as_a_list_of_lines_are_joined():
    out = DraftOut.model_validate(
        {"instructions": ["Answer from the protocols.", " ", "Cite the page."]}
    )
    assert out.instructions == "Answer from the protocols.\nCite the page."


def test_instructions_as_text_are_unchanged():
    assert (
        DraftOut.model_validate({"instructions": "Be brief."}).instructions
        == "Be brief."
    )
