"""The Lab's unit tests run offline: no roleplays published from the Build tab
unless a test sets some up (test_bundles.py)."""

import pytest

from app.core.roleplay_lab import bundles


@pytest.fixture(autouse=True)
def _no_published_roleplays(monkeypatch):
    monkeypatch.setattr(bundles, "published_index", lambda refresh=False: {})
