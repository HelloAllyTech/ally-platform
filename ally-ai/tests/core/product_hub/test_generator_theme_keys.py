"""12-28: a theme never takes the key of another that starts with the same words."""

from app.core.product_hub.generator.memory import own_key

BASE = "courses-as-a-learner-i"
REMEMBERED = {
    BASE: {"status": "candidate", "noteIds": ["n1"]},
    f"{BASE}-2": {"status": "watching", "noteIds": ["n2"]},
}


def test_a_different_note_gets_a_key_of_its_own():
    assert own_key(BASE, None, {"n3"}, {}, REMEMBERED) == f"{BASE}-3"


def test_the_same_note_keeps_its_key_next_week():
    assert own_key(BASE, None, {"n1"}, {}, REMEMBERED) == BASE
    assert own_key(BASE, None, {"n2"}, {}, REMEMBERED) == f"{BASE}-2"


def test_a_recognised_theme_keeps_its_key_with_new_notes():
    assert own_key("other", BASE, {"n9"}, {}, REMEMBERED) == BASE


def test_two_themes_in_one_run_never_share_a_key():
    assert own_key(BASE, BASE, {"n9"}, {BASE}, REMEMBERED) == f"{BASE}-3"
    assert own_key("new", None, {"n9"}, {"new"}, {}) == "new-2"


def test_signals_alone_keep_the_remembered_key():
    assert own_key(BASE, None, {"sig:7"}, {}, REMEMBERED) == BASE
    assert own_key("", None, set(), {}, {}) == "theme"
