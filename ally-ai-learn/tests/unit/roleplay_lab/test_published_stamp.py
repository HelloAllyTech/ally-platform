"""A roleplay published from the Build tab keeps its results current when the
shared code changes later: its files never change, and it cannot be re-run
without a new build, so a stale-looking stamp would only stop its release. A
built-in roleplay is still held to the code as it is now."""

from app.core.roleplay_lab import scorecard, stamps
from app.core.roleplay_lab.devtools import ci
from app.core.roleplay_lab.registry import load_roleplay
from app.ingredients import cases as kit

ROLEPLAY = "sunita-many-threads"


def _as_published(monkeypatch, tmp_path):
    """Pretend the roleplay was unpacked from a bundle, outside the service."""
    monkeypatch.setattr(kit, "package_dir", lambda roleplay_cls: tmp_path / "pkg")


def test_a_built_in_roleplay_is_held_to_the_code_as_it_is():
    cls = load_roleplay(ROLEPLAY)
    assert not stamps.published(cls)
    assert stamps.stamp_current(cls, kit.fingerprint(cls))
    assert not stamps.stamp_current(cls, "sha256:older-shared-code")
    assert not stamps.stamp_current(cls, None)


def test_a_published_roleplay_keeps_the_stamp_it_was_published_with(
    monkeypatch, tmp_path
):
    cls = load_roleplay(ROLEPLAY)
    _as_published(monkeypatch, tmp_path)
    assert stamps.published(cls)
    assert stamps.stamp_current(cls, "sha256:older-shared-code")
    assert not stamps.stamp_current(cls, None)
    assert not stamps.stamp_current(cls, "")


def test_its_tests_and_scorecard_stay_current_and_releasable(monkeypatch, tmp_path):
    cls = load_roleplay(ROLEPLAY)
    results = kit.load_results(cls)
    card = scorecard.load_scorecard(cls)
    older = dict(results, fingerprint="sha256:older-shared-code")
    older_card = dict(card, fingerprint="sha256:older-shared-code")
    monkeypatch.setattr(kit, "load_results", lambda roleplay_cls: older)
    monkeypatch.setattr(scorecard, "load_scorecard", lambda roleplay_cls: older_card)
    # Built in: the older stamp is out of date.
    assert stamps.stamp_current(cls, older["fingerprint"]) is False
    assert scorecard.summary(cls)["current"] is False
    assert "the code changed since its results" in ci.stale_reasons(cls)
    # Published: the same stamp counts.
    _as_published(monkeypatch, tmp_path)
    assert stamps.stamp_current(cls, older["fingerprint"]) is True
    assert scorecard.summary(cls)["current"] is True
    assert "the code changed since its results" not in ci.stale_reasons(cls)
