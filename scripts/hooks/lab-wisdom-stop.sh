#!/usr/bin/env bash
# Stop hook: a session that changed a Roleplay Lab roleplay or ingredient must also have saved
# what it learned to the Lab's wisdom store (ally-ai-learn/docs/roleplay-lab-save-learnings.md).
#
# Reads the hook's JSON on stdin, looks through the session transcript, and, when the session
# edited files under ally-ai-learn/app/roleplays/ or ally-ai-learn/app/ingredients/ but never
# called record_lab_revision (or record_lab_lesson, when only ingredient docs changed), prints a
# {"decision": "block"} answer once. It never blocks twice in a row (stop_hook_active), so a
# session can still end when the store is unreachable.
#
# Off switch: ALLY_LAB_WISDOM_HOOK=off. Any failure to read the transcript allows the stop.

[ "${ALLY_LAB_WISDOM_HOOK:-on}" = "off" ] && exit 0
command -v python3 >/dev/null 2>&1 || exit 0

python3 -I -c '
import json
import re
import sys

try:
    hook = json.load(sys.stdin)
except Exception:
    sys.exit(0)

if hook.get("stop_hook_active"):
    sys.exit(0)

path = hook.get("transcript_path") or ""
try:
    lines = open(path, encoding="utf-8").read().splitlines()
except Exception:
    sys.exit(0)

# A benchmark build (package bench_*, started by the builder-benchmark skill) is
# throwaway and private: nothing about it is saved to the store.
LAB_PATH = re.compile(r"ally-ai-learn/app/(roleplays/(?!bench_)|ingredients/)")
DOCS_PATH = re.compile(r"ally-ai-learn/app/ingredients/docs/")
EDIT_TOOLS = {"Edit", "Write", "NotebookEdit"}
RECORD_REVISION = "record_lab_revision"
RECORD_LESSON = "record_lab_lesson"

code_edits = set()
doc_edits = set()
tools_called = set()


def tool_uses(node):
    """Every tool_use block in a transcript line, however deeply it is nested."""
    if isinstance(node, dict):
        if node.get("type") == "tool_use":
            yield node
        for value in node.values():
            yield from tool_uses(value)
    elif isinstance(node, list):
        for value in node:
            yield from tool_uses(value)


for raw in lines:
    try:
        entry = json.loads(raw)
    except Exception:
        continue
    for use in tool_uses(entry):
        name = use.get("name") or ""
        tools_called.add(name.rsplit("__", 1)[-1])
        if name in EDIT_TOOLS:
            target = (use.get("input") or {}).get("file_path") or ""
            if LAB_PATH.search(target):
                (doc_edits if DOCS_PATH.search(target) else code_edits).add(target)

if not (code_edits or doc_edits):
    sys.exit(0)

recorded_revision = RECORD_REVISION in tools_called
recorded_lesson = RECORD_LESSON in tools_called
if code_edits and recorded_revision:
    sys.exit(0)
if not code_edits and (recorded_revision or recorded_lesson):
    sys.exit(0)

edited = sorted(code_edits | doc_edits)
shown = ", ".join(p.split("ally-ai-learn/")[-1] for p in edited[:5])
more = "" if len(edited) <= 5 else " and %d more" % (len(edited) - 5)
need = "record_lab_revision" if code_edits else "record_lab_lesson (or record_lab_revision)"
reason = (
    "You changed Roleplay Lab files (" + shown + more + ") but have not saved what you learned "
    "to the Lab wisdom store. Follow ally-ai-learn/docs/roleplay-lab-save-learnings.md "
    "section 2 now: call " + need + " for every revision, record_lab_lesson for anything that "
    "generalises (text to the store only; the repo gets just the pointer heading), "
    "add_lab_evidence for lessons the runs supported or contradicted, and record_lab_failure "
    "for failures you classified. If the tools are unavailable or fail, say so to the user "
    "instead of finishing silently."
)
print(json.dumps({"decision": "block", "reason": reason}))
'
exit 0
