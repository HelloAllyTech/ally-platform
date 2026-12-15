"""MESH1 guard: every Good Bots model call goes through the router.

A Good Bots module that builds an SDK client itself, or labels a call with a task
the router table does not know, would bypass the router (and its privacy level,
call log and switches) without anyone noticing. This fails CI instead.
"""

import re
from pathlib import Path

from app.core.llm import router as model_router

APP = Path(__file__).resolve().parents[3] / "app"

#: The Good Bots modules: the WhatsApp assistant, its agent runtime, the builder,
#: the checkup and the memory lines.
GOOD_BOTS = [
    "core/knowledge_agent",
    "core/agent_runtime",
    "core/builder",
    "core/checkup",
    "core/memory_lines",
]

SDK_CLIENT = re.compile(
    r"\b(AsyncOpenAI|OpenAI|AsyncAnthropic|Anthropic|ChatOpenAI|ChatAnthropic)\("
    r"|genai\.Client\("
)
TASK = re.compile(r"LLMTask\.([A-Z_]+)")


def _files():
    for module in GOOD_BOTS:
        yield from sorted((APP / module).rglob("*.py"))


def test_good_bots_modules_build_no_sdk_client():
    offenders = [
        str(path.relative_to(APP))
        for path in _files()
        if SDK_CLIENT.search(path.read_text(encoding="utf-8"))
    ]
    assert offenders == [], (
        "Good Bots model calls go through app.core.llm.dispatch.generate_structured "
        f"(the router); these build their own client: {offenders}"
    )


def test_every_good_bots_task_label_is_a_router_job():
    from app.core.llm_usage.tasks import LLMTask

    known = set(model_router._jobs_by_task())
    missing = set()
    for path in _files():
        for name in TASK.findall(path.read_text(encoding="utf-8")):
            label = getattr(LLMTask, name).value
            if label not in known:
                missing.add(f"{path.relative_to(APP)}: {label}")
    assert missing == set(), (
        "Add a router-table row in ally-be (src/llm/router/router-table.constants.ts) "
        f"and run `npm run router:table`: {sorted(missing)}"
    )
