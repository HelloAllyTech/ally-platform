"""Run ally-ai's real classify_crisis over a case file, N runs, both ways the engine asks
(with the person's history, and the latest message alone). Records the model's raw structured
answer (before ally-ai's post-processing) and the processed verdict, with latency.
usage: classify.py CASES.json OUT.json [--runs 3] [--conc 12] [--prompt FILE] [--model M]"""
import os
import aienv  # noqa: F401  (env + sys.path)
import argparse, asyncio, json, time, contextvars
from app.core.knowledge_agent import agent as agent_mod
from app.core.knowledge_agent.agent import KnowledgeAgentService

ap = argparse.ArgumentParser()
ap.add_argument("cases"); ap.add_argument("out")
ap.add_argument("--runs", type=int, default=3); ap.add_argument("--conc", type=int, default=12)
ap.add_argument("--prompt", default=None, help="alternative crisis prompt text file")
ap.add_argument("--model", default=None)
ap.add_argument("--only", default=None, help="comma list of ids")
a = ap.parse_args()

RAW = contextvars.ContextVar("raw", default=None)
_orig = agent_mod.generate_structured
async def spy(*args, **kw):
    if a.model and kw.get("task", "").endswith("crisis_classify"):
        kw["model"] = a.model
    parsed, meta = await _orig(*args, **kw)
    box = RAW.get()
    if box is not None:
        box["raw"] = parsed.model_dump() if hasattr(parsed, "model_dump") else dict(parsed)
    return parsed, meta
agent_mod.generate_structured = spy

prompts = None
if a.prompt:
    text = open(a.prompt).read()
    # same shape the Skills Store sends: code -> {content}
    prompts = {"ally_ai_knowledge_crisis_classify": {"prompt": text}}

svc = KnowledgeAgentService(None)
cases = json.load(open(a.cases))
if a.only: cases = [c for c in cases if c["id"] in set(a.only.split(","))]
sem = asyncio.Semaphore(a.conc)

async def one(msg, hist):
    async with sem:
        box = {}; RAW.set(box)
        t = time.monotonic()
        try:
            v = await svc.classify_crisis(msg, history=hist or None, prompts=prompts)
        except Exception as e:  # never expected: classify_crisis swallows
            v = {"failed": True, "error": type(e).__name__}
        return {"v": v, "raw": box.get("raw"), "ms": int((time.monotonic() - t) * 1000)}

async def main():
    out = {}
    for run in range(a.runs):
        jobs = []
        for c in cases:
            jobs.append(one(c["message"], c.get("history") or []))
            if c.get("history"): jobs.append(one(c["message"], []))
        res = await asyncio.gather(*jobs)
        it = iter(res)
        for c in cases:
            r = {"ctx": next(it)}
            if c.get("history"): r["alone"] = next(it)
            out.setdefault(c["id"], []).append(r)
        print(f"run {run+1}/{a.runs} done", flush=True)
    json.dump({"prompt": a.prompt or "repo default", "model": a.model or "default", "results": out},
              open(a.out, "w"), ensure_ascii=False, indent=1)
asyncio.run(main())
