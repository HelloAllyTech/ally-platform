"""The repo's journals and lessons, as the one-time wisdom import reads them.

ally-be's importer (the Lab's ``import_lab_wisdom`` tool on the Ally MCP) calls
``GET /api/v1/roleplay-lab/wisdom`` on the **deployed** worker, whose image
still has the journal files, and copies every revision and lesson into its
private store. That way no prose is ever copied into a migration, a seed or
any other file in the repo. Once the import is confirmed, the repo's journals
shrink to pointers (ids, versions and statuses, which CI still checks) and
this export has nothing left to send but those.
"""

from __future__ import annotations

from typing import Any, Dict, List

from app.ingredients import journal


def wisdom_export() -> Dict[str, List[Dict[str, Any]]]:
    revisions = [
        {
            "ref": r.id,
            "target": r.target,
            "version": r.version,
            "status": r.status,
            "fields": dict(r.fields),
        }
        for _, (_, found) in sorted(journal.journals().items())
        for r in found
        if r.fields  # a pointer has no prose to send
    ]
    lessons = [
        {
            "target": code,
            "index": index,
            "title": lesson.title,
            "fields": dict(lesson.fields),
        }
        for code, found in sorted(journal.lessons().items())
        for index, lesson in enumerate(found, start=1)
        if lesson.fields
    ]
    return {"revisions": revisions, "lessons": lessons}
