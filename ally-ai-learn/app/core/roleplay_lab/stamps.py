"""Whether a roleplay's saved results are for the roleplay as it runs.

Results (``TESTS.json``, ``SCORECARD.json``) carry a stamp of the code they
ran on: the roleplay's own files and the shared code that plays and judges
it (``cases.fingerprint``). A roleplay built into this repository is held to
the code as it is now, so a change to it or to the shared code asks for the
results again.

A roleplay published from the Build tab is different. Its files never
change: the builder's check passed on exactly them before it was reviewed and
published, and it cannot be re-run without a new build. Its stamp names the
shared code it was built with, so a later change to that code must not make
its results look out of date and stop its release. For it, the stamp it was
published with counts.

This lives outside ``app/ingredients/cases.py`` on purpose: that file is part
of every roleplay's stamp, so changing it would make every roleplay's results
out of date.
"""

from __future__ import annotations

from typing import Any, Optional, Type

from app.ingredients import cases as kit


def published(roleplay_cls: Type[Any]) -> bool:
    """Loaded from a roleplay published in the Build tab: its package is
    unpacked outside this service, never edited in it."""
    try:
        kit.package_dir(roleplay_cls).relative_to(kit.SERVICE)
    except ValueError:
        return True
    return False


def stamp_current(roleplay_cls: Type[Any], stamp: Optional[str]) -> bool:
    """Whether results stamped ``stamp`` count as for the roleplay as it runs."""
    if published(roleplay_cls):
        return bool(stamp)
    return stamp == kit.fingerprint(roleplay_cls)
