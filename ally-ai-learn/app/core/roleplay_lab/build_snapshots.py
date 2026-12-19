"""The Build tab's reads, answered at once from a snapshot of each build.

Reading a build asks its agent for the chat, which took 1 to 5 seconds while
the agent was busy (2026-12-18, a long build on the production builder), and
walks and hashes the build's copy several times. The page asks every 2.5
seconds, so reads piled up behind each other and a slow one showed the person
"the builder can't be reached" while it was working.

Now a read returns the build's last snapshot straight away, and if that is
older than :data:`FRESH_S` it starts one refresh in the background (never two
for one build). The page is at most a refresh behind, and never waits on the
agent. A snapshot older than :data:`MAX_AGE_S` (refreshes keep failing) is not
served: the read is done in full, so a real failure still shows. Anything the
person does (a message, Stop, a check) marks the build's snapshot stale.
"""

from __future__ import annotations

import threading
import time
from typing import Any, Callable, Dict, Optional, Tuple

from app.core.logger import get_logger

logger = get_logger(__name__)

#: A snapshot younger than this is served without refreshing it.
FRESH_S = 1.5
#: A snapshot older than this is not served: refreshes are failing.
MAX_AGE_S = 60.0

_lock = threading.Lock()
#: Each build's last snapshot and when it was taken (time.monotonic()).
_snapshots: Dict[str, Tuple[float, Dict[str, Any]]] = {}
_refreshing: set = set()


def _store(build_id: str, data: Dict[str, Any]) -> None:
    with _lock:
        _snapshots[build_id] = (time.monotonic(), data)


def _refresh(build_id: str, compute: Callable[[], Dict[str, Any]]) -> None:
    try:
        _store(build_id, compute())
    except Exception as error:  # noqa: BLE001 - the last snapshot stands
        logger.warning(
            "[ROLEPLAY_LAB] build %s: snapshot not refreshed: %r", build_id, error
        )
    finally:
        with _lock:
            _refreshing.discard(build_id)


def read(
    build_id: str,
    compute: Callable[[], Dict[str, Any]],
    *,
    now: Optional[float] = None,
    background: Optional[Callable[[Callable[[], None]], None]] = None,
) -> Dict[str, Any]:
    """The build as the Build tab shows it: its snapshot now, refreshed in the
    background when old; read in full when there is none or it is too old."""
    now = time.monotonic() if now is None else now
    with _lock:
        kept = _snapshots.get(build_id)
        age = now - kept[0] if kept else None
        usable = kept is not None and age <= MAX_AGE_S
        start = usable and age > FRESH_S and build_id not in _refreshing
        if start:
            _refreshing.add(build_id)
    if not usable:
        data = compute()
        _store(build_id, data)
        return data
    if start:
        job = lambda: _refresh(build_id, compute)  # noqa: E731
        (background or _thread)(job)
    return kept[1]


def _thread(job: Callable[[], None]) -> None:
    threading.Thread(target=job, daemon=True, name="lab-build-snapshot").start()


def stale(
    build_id: str,
    compute: Optional[Callable[[], Dict[str, Any]]] = None,
    *,
    background: Optional[Callable[[Callable[[], None]], None]] = None,
) -> None:
    """Something changed the build (a message, Stop, a check): refresh its
    snapshot now in the background (with ``compute``), so the next read
    shows it; until then reads still answer at once with what it had."""
    with _lock:
        kept = _snapshots.get(build_id)
        if kept:
            _snapshots[build_id] = (kept[0] - FRESH_S - 1, kept[1])
        start = compute is not None and kept and build_id not in _refreshing
        if start:
            _refreshing.add(build_id)
    if start:
        job = lambda: _refresh(build_id, compute)  # noqa: E731
        (background or _thread)(job)


def forget(build_id: Optional[str] = None) -> None:
    with _lock:
        if build_id is None:
            _snapshots.clear()
            _refreshing.clear()
        else:
            _snapshots.pop(build_id, None)
