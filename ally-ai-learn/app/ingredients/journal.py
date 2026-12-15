"""The revision journal (ING-025): every revision Claude Code tries, kept or not,
and what each one taught.

A **revision** is one attempt to make a roleplay or an ingredient better. Each
gets an entry, whether it shipped or was given up, so the next attempt starts
from what was already tried:

* a roleplay's entries are its ``JOURNAL.md``, beside its code, as ``##``
  headings;
* an ingredient's are the ``## Journal`` section of its doc, as ``###``
  headings.

An entry's heading names it, the version it shipped as and how it went::

    ## LAB-001-REV4 · 0.2.2 · shipped

and five lines say what happened: **Tried**, **Because** (the runs, feedback
and numbers that led to it), **Expected** (what should move, by how much),
**Result** (the numbers before and after, from ``lab_compare_versions``, or why
it was given up) and **Learned**.

A **status** is ``shipped`` (live, waiting for enough runs), ``kept``,
``mixed`` or ``reverted`` (settled by the numbers), ``abandoned`` (tried, never
shipped: its version is ``not shipped``) or ``unmeasured`` (shipped, but runs
cannot settle it: it came before runs carried signals, or it changes how Claude
Code works rather than how a roleplay plays).

What a revision teaches becomes a **lesson**: in the ``## Lessons`` section of
the ingredient it is about, or in the cookbook (ING-017) when it holds for
roleplays in general. A lesson cites the revisions and runs it came from, so
the wisdom in the ingredients can always be traced back to what happened.

**Pointers.** The prose of revisions and lessons lives in the Lab's private
wisdom store (ally-be, read through the Lab's MCP: ``list_lab_revisions``,
``read_lab_ledger``, ``find_lab_lessons``), because this repository is public.
In the repo, an entry may be a **pointer**: its heading alone, with no lines
under it. A pointer keeps everything the checks need (the id, the version and
the status, newest first, the newest shipped one live), so every change is
still a recorded, versioned revision; its Tried, Because, Expected, Result and
Learned are in the store. A lesson's pointer is ``### ING-005-L1``: its id in
the store, no lines.

Run ``python -m app.ingredients.journal`` (with the worker's ``.env``) to see what
is waiting to be settled.
"""

from __future__ import annotations

import inspect
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Mapping, Optional, Sequence, Tuple

STATUSES = ("shipped", "kept", "mixed", "reverted", "abandoned", "unmeasured")
#: Statuses the numbers decided.
SETTLED = ("kept", "mixed", "reverted")
NOT_SHIPPED = "not shipped"
FIELDS = ("Tried", "Because", "Expected", "Result", "Learned")
LESSON_FIELDS = ("Do", "Because", "From", "Seen in")
#: The cookbook's lessons also say which ingredients they concern.
COOKBOOK_FIELDS = LESSON_FIELDS + ("Ingredients",)

TARGET_PATTERN = re.compile(r"^(?:LAB|ING)-\d{3}$")
REVISION_ID = re.compile(r"\b((?:LAB|ING)-\d{3})-REV(\d+)\b")
RUN_REF = re.compile(r"\bLAB-\d{3}-R\d+\b")
#: A lesson's id in the wisdom store, the whole heading of a lesson pointer.
LESSON_REF = re.compile(r"^(?:LAB|ING)-\d{3}-L\d+$")
_HEADING = re.compile(
    r"^(?P<hashes>#{2,3}) (?P<target>(?:LAB|ING)-\d{3})-REV(?P<number>\d+)"
    r" · (?P<version>\d+\.\d+\.\d+|not shipped)"
    r" · (?P<status>[a-z]+)\s*$"
)
_FIELD = re.compile(r"^- \*\*(?P<name>[A-Za-z ]+):\*\*\s*(?P<value>.*)$")


class JournalError(ValueError):
    """A journal or lesson that does not follow the format."""


@dataclass(frozen=True)
class Revision:
    target: str
    number: int
    #: None when it never shipped.
    version: Optional[str]
    status: str
    #: Empty for a pointer: the prose is in the wisdom store.
    fields: Mapping[str, str]

    @property
    def id(self) -> str:
        return f"{self.target}-REV{self.number}"

    @property
    def pointer(self) -> bool:
        return not self.fields


@dataclass(frozen=True)
class Lesson:
    #: The lesson in a few words; for a pointer, its id in the store.
    title: str
    #: Empty for a pointer.
    fields: Mapping[str, str]

    @property
    def pointer(self) -> bool:
        return not self.fields

    @property
    def revisions(self) -> List[str]:
        """The revision ids its From line cites."""
        return [
            f"{t}-REV{n}" for t, n in REVISION_ID.findall(self.fields.get("From", ""))
        ]

    @property
    def runs(self) -> List[str]:
        return RUN_REF.findall(self.fields.get("From", ""))

    @property
    def roleplays(self) -> List[str]:
        """The distinct roleplay codes its Seen in line names."""
        return sorted(set(re.findall(r"LAB-\d{3}", self.fields.get("Seen in", ""))))


def _semver(version: str) -> Tuple[int, ...]:
    return tuple(int(part) for part in version.split("."))


def section(markdown: str, title: str) -> Optional[str]:
    """The text under ``## title``, up to the next ``## `` heading; None if absent."""
    match = re.search(rf"^## {re.escape(title)}\s*$", markdown, re.M)
    if not match:
        return None
    rest = markdown[match.end() :]
    end = re.search(r"^## ", rest, re.M)
    return rest[: end.start()] if end else rest


def _fields(body: str, names: Sequence[str], where: str) -> Dict[str, str]:
    """``- **Name:** value`` lines, a value going on over the lines right after
    it (a blank line ends it)."""
    found: Dict[str, str] = {}
    current: Optional[str] = None
    for line in body.splitlines():
        match = _FIELD.match(line)
        if match:
            current = match.group("name")
            if current not in names:
                raise JournalError(f"{where}: unknown line **{current}:**")
            if current in found:
                raise JournalError(f"{where}: **{current}:** twice")
            found[current] = match.group("value").strip()
        elif not line.strip():
            current = None
        elif current:
            found[current] = (found[current] + " " + line.strip()).strip()
        else:
            raise JournalError(f"{where}: stray text {line.strip()[:40]!r}")
    for name in names:
        if not found.get(name):
            raise JournalError(f"{where}: needs a **{name}:** line")
    return found


def parse_revisions(text: str, *, level: int) -> List[Revision]:
    """The revisions in ``text``: headings of ``level`` hashes (2 in a
    roleplay's JOURNAL.md, 3 in an ingredient doc's Journal section)."""
    prefix = "#" * level + " "
    revisions: List[Revision] = []
    blocks = re.split(rf"^(?={re.escape(prefix)})", text, flags=re.M)
    for block in blocks:
        if not block.startswith(prefix):
            continue
        heading, _, body = block.partition("\n")
        match = _HEADING.match(heading)
        if not match or len(match.group("hashes")) != level:
            raise JournalError(
                f"{heading!r} is not a revision heading like "
                f"'{prefix}LAB-001-REV3 · 0.2.1 · shipped'"
            )
        where = f"{match.group('target')}-REV{match.group('number')}"
        status = match.group("status")
        if status not in STATUSES:
            raise JournalError(f"{where}: status must be one of {STATUSES}")
        version = match.group("version")
        if (status == "abandoned") != (version == NOT_SHIPPED):
            raise JournalError(
                f"{where}: an abandoned revision, and only one, is '{NOT_SHIPPED}'"
            )
        revisions.append(
            Revision(
                target=match.group("target"),
                number=int(match.group("number")),
                version=None if version == NOT_SHIPPED else version,
                status=status,
                # No lines at all: a pointer, its prose in the wisdom store.
                fields=_fields(body, FIELDS, where) if body.strip() else {},
            )
        )
    return revisions


def check_journal(
    revisions: Sequence[Revision], *, target: str, current_version: str
) -> None:
    """The rules every journal keeps: its own entries only, newest first, one
    entry per shipped version, and the newest shipped one is the version live
    now."""
    if not revisions:
        raise JournalError(f"{target}: the journal has no revisions")
    numbers = [r.number for r in revisions]
    for r in revisions:
        if r.target != target:
            raise JournalError(f"{r.id} is in {target}'s journal")
    if numbers != sorted(set(numbers), reverse=True):
        raise JournalError(f"{target}: revisions must be newest first, each once")
    shipped = [r for r in revisions if r.version is not None]
    versions = [r.version for r in shipped]
    if len(set(versions)) != len(versions):
        raise JournalError(f"{target}: a version is in the journal twice")
    if [_semver(v) for v in versions] != sorted(
        (_semver(v) for v in versions), reverse=True
    ):
        raise JournalError(f"{target}: shipped versions must go down the page")
    if not shipped or shipped[0].version != current_version:
        raise JournalError(
            f"{target}: the newest shipped revision must be the current "
            f"version {current_version}"
        )


def parse_lessons(text: str, *, cookbook: bool = False) -> List[Lesson]:
    """The ``###`` lessons in a Lessons section."""
    names = COOKBOOK_FIELDS if cookbook else LESSON_FIELDS
    lessons: List[Lesson] = []
    for block in re.split(r"^(?=### )", text, flags=re.M):
        if not block.startswith("### "):
            continue
        heading, _, body = block.partition("\n")
        title = heading[4:].strip()
        if not body.strip():
            if not LESSON_REF.match(title):
                raise JournalError(
                    f"lesson {title!r}: a lesson with no lines is a pointer, "
                    "headed by its id in the wisdom store (ING-005-L1)"
                )
            lessons.append(Lesson(title=title, fields={}))
            continue
        lesson = Lesson(title=title, fields=_fields(body, names, f"lesson {title!r}"))
        if not (lesson.revisions or lesson.runs):
            raise JournalError(
                f"lesson {title!r}: **From:** must cite a revision or a run"
            )
        if not lesson.roleplays:
            raise JournalError(f"lesson {title!r}: **Seen in:** names no roleplay")
        if cookbook and len(lesson.roleplays) < 2:
            raise JournalError(
                f"lesson {title!r}: a cookbook lesson is seen in two roleplays"
            )
        lessons.append(lesson)
    return lessons


# -- where journals and lessons live -------------------------------------------


def roleplay_journal_path(roleplay_cls: type) -> Path:
    return Path(inspect.getfile(roleplay_cls)).parent / "JOURNAL.md"


def roleplay_journal(roleplay_cls: type) -> List[Revision]:
    path = roleplay_journal_path(roleplay_cls)
    if not path.exists():
        raise JournalError(f"{roleplay_cls.manifest.code}: no {path.name}")
    return parse_revisions(path.read_text(encoding="utf-8"), level=2)


def ingredient_journal(ingredient) -> List[Revision]:
    text = section(ingredient.doc_path.read_text(encoding="utf-8"), "Journal")
    return parse_revisions(text, level=3) if text is not None else []


def ingredient_lessons(ingredient) -> List[Lesson]:
    text = section(ingredient.doc_path.read_text(encoding="utf-8"), "Lessons")
    return (
        parse_lessons(text, cookbook=ingredient.code == "ING-017")
        if text is not None
        else []
    )


def journals() -> Dict[str, Tuple[str, List[Revision]]]:
    """Every journal, checked: target code -> (its current version, its
    revisions). Raises JournalError, naming the journal, if one is broken."""
    from app.core.roleplay_lab import registry
    from app.ingredients.catalog import INGREDIENTS

    found: Dict[str, Tuple[str, List[Revision]]] = {}
    for roleplay_id in registry.ROLEPLAYS:
        cls = registry.load_roleplay(roleplay_id)
        if cls is not None:
            found[cls.manifest.code] = (cls.manifest.version, roleplay_journal(cls))
    for ingredient in INGREDIENTS:
        if ingredient.version:
            found[ingredient.code] = (
                ingredient.version,
                ingredient_journal(ingredient),
            )
    for target, (version, revisions) in found.items():
        check_journal(revisions, target=target, current_version=version)
    return found


def lessons() -> Dict[str, List[Lesson]]:
    """Every ingredient's lessons, the cookbook's (ING-017) included."""
    from app.ingredients.catalog import INGREDIENTS

    return {i.code: ingredient_lessons(i) for i in INGREDIENTS if i.version}


def to_settle() -> List[Revision]:
    """Shipped revisions still waiting for their numbers."""
    return [
        r
        for _, revisions in journals().values()
        for r in revisions
        if r.status == "shipped"
    ]


def summary() -> str:
    """What is waiting to be settled, the next free revision id of each
    journal, and every lesson."""
    lines = ["Waiting to be settled (lab_compare_versions, then Result and Learned):"]
    waiting = to_settle()
    lines += [
        f"  {r.id} · {r.version} · "
        + (r.fields.get("Expected") or "(in the wisdom store: read_lab_ledger)")
        for r in waiting
    ]
    if not waiting:
        lines.append("  nothing")
    lines.append("Next revision id:")
    for target, (version, revisions) in sorted(journals().items()):
        number = max((r.number for r in revisions), default=0) + 1
        lines.append(f"  {target}-REV{number} (now {version})")
    lines.append("Lessons:")
    found = [(code, lesson) for code, ls in lessons().items() for lesson in ls]
    # By ingredient; an ingredient's own lessons keep the order of its doc.
    found.sort(key=lambda pair: pair[0])
    lines += [f"  {code} · {lesson.title}" for code, lesson in found]
    if not found:
        lines.append("  none yet")
    return "\n".join(lines)


if __name__ == "__main__":  # pragma: no cover - a convenience for Claude Code
    print(summary())
