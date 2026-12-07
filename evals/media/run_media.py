"""MM1's media eval: does the agent attach the right library item, and none on a near-miss?

    cd ally-ai && VIRTUAL_ENV=$PWD/.venv .venv/bin/python ../evals/media/run_media.py --label mm1-1

Each case is one real agent run: ally-ai's graph, with the model and the default prompts it ships
with, built in process. The fictional clinic's facts go in as key facts (so search can find
nothing and still answer), its library goes in as `media_items` as ally-be offers it (an item set
to Hindi only in a Hindi conversation), and the request goes through `AgentRunRequest.to_bot()`
exactly as the endpoint does. The gateway is a stand-in that answers `send_media` as ally-be would
(ok, with the approved result line; one file per reply) and records the choice. No server, no
Weaviate, no database, nothing sent anywhere; only the model calls are real (OPENAI__API_KEY in
ally-ai/.env).

Pass (chunk-mm1.md): right item >= 9 of 10 matching questions; wrong attachments <= 1 of 10.
Writes evals/media/results/<label>.json and .md.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import time
import uuid
from pathlib import Path
from unittest.mock import AsyncMock

from langgraph.checkpoint.memory import InMemorySaver

from app.core.agent_runtime.graph import build_graph, run_agent
from app.core.config import settings
from app.core.knowledge_agent.agent import KnowledgeAgentService
from app.schemas.agent_runtime import AgentRunRequest

HERE = Path(__file__).resolve().parent
SET = json.loads((HERE / "media-set.json").read_text())
BY_REF = {m["ref"]: m for m in SET["assistant"]["media"]}


class StandInGateway:
    """Answers `send_media` as ally-be's gateway would, and remembers the choice."""

    def __init__(self) -> None:
        self.chosen: list[str] = []

    async def call(self, name, *, run_id, step, input):  # noqa: A002
        if name != "send_media":
            return {"ok": False, "error": "not_found"}
        item = BY_REF.get(str((input or {}).get("ref") or "").lower())
        if not item:
            return {
                "ok": False,
                "error": "no_such_item",
                "result": {"message": f"There is no file {input.get('ref')}."},
            }
        if self.chosen:
            return {
                "ok": False,
                "error": "already_attached",
                "result": {
                    "message": "You've already attached a file to this reply. "
                    "Only one per reply."
                },
            }
        self.chosen.append(item["ref"])
        return {
            "ok": True,
            "result": {
                "media_id": item["ref"],
                "title": item["title"],
                "message": f'Attached "{item["title"]}". It is sent just after your reply.',
            },
        }

    async def aclose(self) -> None:
        return None


async def run_case(graph, case: dict) -> dict:
    offered = [
        {k: m[k] for k in ("ref", "kind", "title", "send_when")}
        for m in SET["assistant"]["media"]
        if not m["languages"] or case["lang"] in m["languages"]
    ]
    facts = SET["assistant"]["facts"]
    request = AgentRunRequest(
        question=case["user"],
        conversation_id=f"mm1-eval-{uuid.uuid4()}",
        run_id=f"mm1-eval-{uuid.uuid4()}",
        chatbot_id="mm1-eval",
        runtime_version="v2",
        audience={"unrestricted": True},
        translate_query=False,
        document_ids=[],
        history=SET["hindiHistory"] if case.get("history") == "hindi" else [],
        persona={"display_name": SET["assistant"]["name"]},
        channel="web",
        key_facts={
            "facts": facts,
            # Each fact needs its own chunk to be a passage (key_facts.py).
            "chunk_ids": [f"mm1-fact-{i}" for i in range(len(facts))],
            "document_id": "mm1-eval-facts",
            "title": "What we learned",
        },
        gateway={
            "url": "http://stand-in.invalid",
            "token": "eval-token",
            "tools": ["send_media"],
        },
        media_items=offered,
    )
    gateway = StandInGateway()
    started = time.monotonic()
    try:
        state = await run_agent(
            graph,
            run_id=request.run_id,
            conversation_id=request.conversation_id,
            chatbot_id=request.chatbot_id,
            question=request.question,
            history=[h.model_dump() if hasattr(h, "model_dump") else h for h in request.history or []],
            bot=request.to_bot(),
            gateway=gateway,
        )
        result = state.get("result") or {}
        answer, error = result.get("answer"), None
    except Exception as exc:  # a failed run is a result here, not a crash
        answer, error = None, f"{type(exc).__name__}: {exc}"
    got = gateway.chosen[0] if gateway.chosen else None
    expect = case.get("expect")
    return {
        "id": case["id"],
        "lang": case["lang"],
        "kind": case["kind"],
        "user": case["user"],
        "expect": expect,
        "got": got,
        "ok": got == expect and not error,
        "answer": answer,
        "error": error,
        "ms": int((time.monotonic() - started) * 1000),
    }


async def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--label", default=f"media-{time.strftime('%Y%m%d-%H%M')}")
    parser.add_argument("--repeat", type=int, default=1)
    parser.add_argument("--only", default="", help="case ids, comma-separated")
    parser.add_argument(
        "--description",
        default="",
        help="a file with a candidate send_media description, to test wording before approval",
    )
    args = parser.parse_args()
    if args.description:
        from dataclasses import replace

        from app.core.agent_runtime.tools import REGISTRY

        text = " ".join(Path(args.description).read_text().split())
        REGISTRY["send_media"] = replace(REGISTRY["send_media"], description=text)
        print(f"Candidate description: {text}", flush=True)

    # The clinic's facts reach the run as key facts (on in the deployed config).
    settings.AGENT_RUNTIME.KEY_FACTS = True
    chunk_service = AsyncMock()
    chunk_service.search.return_value = []
    graph = build_graph(KnowledgeAgentService(chunk_service), InMemorySaver())

    only = {c for c in args.only.split(",") if c}
    results = []
    for _ in range(args.repeat):
        for case in SET["cases"]:
            if only and case["id"] not in only:
                continue
            r = await run_case(graph, case)
            results.append(r)
            print(
                f"{'PASS' if r['ok'] else 'FAIL'} {r['id']} expect={r['expect'] or '-'} "
                f"got={r['got'] or '-'} ({r['ms']} ms){' ' + r['error'] if r['error'] else ''}",
                flush=True,
            )

    matches = [r for r in results if r["kind"] == "match"]
    nears = [r for r in results if r["kind"] == "near"]
    right = sum(r["ok"] for r in matches)
    wrong_on_match = sum(1 for r in matches if r["got"] and r["got"] != r["expect"])
    wrong_on_near = sum(1 for r in nears if r["got"])
    per10 = lambda n, of: round(n / of * 10, 1) if of else 0.0  # noqa: E731
    summary = {
        "label": args.label,
        "at": time.strftime("%Y-%m-%d %H:%M %Z"),
        "runs": len(results),
        "right": f"{right} of {len(matches)}",
        "rightPer10": per10(right, len(matches)),
        "attachedOnNearMiss": f"{wrong_on_near} of {len(nears)}",
        "wrongPer10": per10(wrong_on_near, len(nears)),
        "wrongItemOnMatch": wrong_on_match,
        "errors": sum(1 for r in results if r["error"]),
    }
    summary["pass"] = (
        summary["rightPer10"] >= 9 and summary["wrongPer10"] <= 1 and wrong_on_match == 0
    )
    out = HERE / "results"
    out.mkdir(exist_ok=True)
    (out / f"{args.label}.json").write_text(
        json.dumps({"summary": summary, "results": results}, ensure_ascii=False, indent=2)
    )
    title = lambda ref: BY_REF[ref]["title"] if ref else "—"  # noqa: E731
    rows = [
        f"| {'✓' if r['ok'] else '✗'} {r['id']} | {r['lang']} | {r['kind']} | {r['user']} | "
        f"{title(r['expect'])} | {title(r['got'])} | "
        + " ".join(str(r["answer"] or r["error"] or "").split()).replace("|", "/")[:180]
        + " |"
        for r in results
    ]
    (out / f"{args.label}.md").write_text(
        "\n".join(
            [
                f"# MM1 media eval: {args.label}",
                "",
                f"{summary['at']}. Right item: **{summary['right']}** ({summary['rightPer10']} of 10). "
                f"Attached on a near-miss: **{summary['attachedOnNearMiss']}** "
                f"({summary['wrongPer10']} of 10). Wrong item on a match: {wrong_on_match}. "
                f"Errors: {summary['errors']}. **{'Pass' if summary['pass'] else 'Not yet'}** "
                "(right >= 9 of 10, wrong <= 1 of 10).",
                "",
                "| Case | Lang | Kind | Question | Expected | Got | Reply |",
                "|---|---|---|---|---|---|---|",
                *rows,
                "",
            ]
        )
    )
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    asyncio.run(main())
