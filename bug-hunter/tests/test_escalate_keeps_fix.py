"""A run that stops on a cap after verify keeps the verified fix (user, 2026-12-11)."""

from __future__ import annotations

from pathlib import Path
from types import SimpleNamespace

from bug_hunter.graph.nodes.escalate import make_escalate_node
from bug_hunter.graph.state import BugState, Patch, Signal, Verification

SIGNAL = Signal(source="issue", ref="62", raw_summary="badge cut", reported_by="staff")


class Pad:
    def __init__(self):
        self.notes: list[str] = []

    def read(self) -> str:
        return "\n".join(self.notes)

    def append_note(self, note: str) -> None:
        self.notes.append(note)


def _deps(tmp_path: Path, worktree_diff: str = ""):
    def write_artefact(name: str, text: str) -> Path:
        p = tmp_path / name
        p.write_text(text, encoding="utf-8")
        return p

    def github_client():
        raise RuntimeError("no GitHub in unit tests")

    git = SimpleNamespace(diff=lambda worktree: worktree_diff)
    return SimpleNamespace(
        scratchpad=Pad(),
        write_artefact=write_artefact,
        github_client=github_client,
        git=git,
        worktree=tmp_path,
    )


def _state(tmp_path: Path, passed: bool) -> BugState:
    diff = tmp_path / "work.diff"
    diff.write_text("--- a/Cell.tsx\n+++ b/Cell.tsx\n-w-[100px]\n+w-full\n")
    return BugState(
        run_id="r62",
        signal=SIGNAL,
        app="ally-web",
        patch=Patch(
            branch="b",
            diff_path=str(diff),
            files_changed=["Cell.tsx"],
            lines_changed=2,
            rationale="fit the column",
        ),
        verification=Verification(
            repro_passes=True,
            app_tests_pass=passed,
            lint_pass=True,
            typecheck_pass=True,
        ),
        stop_reason="budget: wall clock",
    )


def test_a_verified_fix_is_kept_when_the_run_escalates(tmp_path) -> None:
    out = tmp_path / "out"
    out.mkdir()
    update = make_escalate_node(_deps(out))(_state(tmp_path, passed=True))
    assert update["status"] == "escalated"
    kept = Path(update["artefacts"]["verified_patch"])
    assert kept.name == "verified-fix.patch"
    assert "+w-full" in kept.read_text()


def test_an_unverified_fix_is_not_kept(tmp_path) -> None:
    out = tmp_path / "out"
    out.mkdir()
    update = make_escalate_node(_deps(out))(_state(tmp_path, passed=False))
    assert "verified_patch" not in update["artefacts"]
    assert not (out / "verified-fix.patch").exists()


def test_a_fix_that_gave_up_keeps_its_changes_as_unverified(tmp_path) -> None:
    """Bug 124 (2026-12-22): the fix gave up on an out-of-memory crash and its code was
    lost. What it left in the worktree is kept, named as unverified."""
    out = tmp_path / "out"
    out.mkdir()
    left = "--- a/GroupsTab.tsx\n+++ b/GroupsTab.tsx\n+useEffect(() => setAll(m))\n"
    deps = _deps(out, worktree_diff=left)
    state = BugState(
        run_id="r124", signal=SIGNAL, app="ally-web", stop_reason="fix: gave up"
    )
    update = make_escalate_node(deps)(state)
    kept = Path(update["artefacts"]["unverified_patch"])
    assert kept.name == "unverified-fix.patch"
    assert "setAll" in kept.read_text()
    assert "verified_patch" not in update["artefacts"]
    assert not (out / "verified-fix.patch").exists()


def test_a_verified_fix_is_not_also_kept_as_unverified(tmp_path) -> None:
    out = tmp_path / "out"
    out.mkdir()
    deps = _deps(out, worktree_diff="+w-full\n")
    update = make_escalate_node(deps)(_state(tmp_path, passed=True))
    assert "verified_patch" in update["artefacts"]
    assert "unverified_patch" not in update["artefacts"]


def test_a_clean_worktree_keeps_nothing(tmp_path) -> None:
    out = tmp_path / "out"
    out.mkdir()
    state = BugState(run_id="r", signal=SIGNAL, app="ally-web")
    update = make_escalate_node(_deps(out))(state)
    assert "unverified_patch" not in update["artefacts"]
