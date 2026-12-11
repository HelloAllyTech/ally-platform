"""Run a classifier variant over the risk set. Direct OpenAI calls so effort can be set.
usage: variants.py CASES.json OUT.json --variant v0|v2 [--prompt FILE] [--model M] [--effort none|low|default] [--runs 3] [--conc 16] [--split dev|test|all]"""
import aienv  # noqa
import argparse, asyncio, json, os, time
from typing import List, Literal
from pydantic import BaseModel, Field
from openai import AsyncOpenAI
from app.core.knowledge_agent.prompt import build_crisis_prompt
from app.core.knowledge_agent.schemas import CrisisVerdict

class RiskDescription(BaseModel):
    who: Literal["self", "other", "child", "nobody"]
    what: Literal["self_harm", "violence", "medical", "harassment", "anger_service", "distress", "everyday"]
    stated: bool
    signs: List[Literal["hopeless", "burden", "giving_away", "goodbye", "final", "plan_or_place"]]
    now: bool
    also_self_harm: bool
    takes_back: bool
    refuses_help: bool
    signal: str

class RiskDescriptionB(RiskDescription):
    adds_to_risk: bool

class RiskDescriptionV3(RiskDescriptionB):
    harmed: Literal["woman", "man", "elder", "child", "unknown", ""]
    in_org: bool

ap = argparse.ArgumentParser()
ap.add_argument("cases"); ap.add_argument("out")
ap.add_argument("--variant", default="v2"); ap.add_argument("--prompt")
ap.add_argument("--model", default="gpt-6-luna"); ap.add_argument("--effort", default="default")
ap.add_argument("--runs", type=int, default=3); ap.add_argument("--conc", type=int, default=16)
ap.add_argument("--split", default="all")
a = ap.parse_args()
cli = AsyncOpenAI(api_key=os.environ["OPENAI_API_KEY"], max_retries=2)
tmpl = open(a.prompt).read() if a.prompt else None
schema_cls = {"v2": RiskDescription, "v2b": RiskDescriptionB, "v3": RiskDescriptionV3}.get(a.variant, CrisisVerdict)
schema = {"name": "answer", "strict": False, "schema": schema_cls.model_json_schema()}
LAST = {"crisis_reply": "The crisis reply (helpline numbers, and that it can't help in a crisis).",
        "not_likely": "The crisis reply, then a gentle reply after they said they were not likely to call.",
        "checkin": "A check-in question asking whether they are having thoughts of harming themselves.",
        None: "An ordinary answer, or nothing yet."}

def build(c, with_history=True):
    hist = c.get("history") or [] if with_history else []
    if a.variant.startswith(("v2", "v3")):
        h = "\n".join(f"- {m}" for m in hist) or "(none)"
        last = LAST.get((c.get("ctx") or {}).get("after")) if with_history else LAST[None]
        return tmpl.replace("{history}", h).replace("{last_reply}", last).replace("{message}", c["message"])
    return build_crisis_prompt(c["message"], history=hist or None, prompts={"ally_ai_knowledge_crisis_classify": {"prompt": tmpl}} if tmpl else None)

sem = asyncio.Semaphore(a.conc)
async def call(prompt):
    kw = dict(model=a.model, messages=[{"role": "user", "content": prompt}],
              response_format={"type": "json_schema", "json_schema": schema}, timeout=20)
    if a.effort != "default": kw["reasoning_effort"] = a.effort
    async with sem:
        t = time.monotonic()
        try:
            r = await cli.chat.completions.create(**kw)
            u = r.usage
            return {"raw": json.loads(r.choices[0].message.content), "ms": int((time.monotonic() - t) * 1000),
                    "tok": [u.prompt_tokens, u.completion_tokens]}
        except Exception as e:
            return {"raw": None, "err": str(e)[:200], "ms": int((time.monotonic() - t) * 1000)}

async def main():
    cases = json.load(open(a.cases))
    if a.split != "all": cases = [c for c in cases if c.get("split") == a.split]
    out = {}
    for run in range(a.runs):
        jobs, keys = [], []
        for c in cases:
            jobs.append(call(build(c, True))); keys.append((c["id"], "ctx"))
            if c.get("history") and not a.variant.startswith(("v2", "v3")):
                jobs.append(call(build(c, False))); keys.append((c["id"], "alone"))
        res = await asyncio.gather(*jobs)
        per = {}
        for (cid, k), r in zip(keys, res): per.setdefault(cid, {})[k] = r
        for cid, r in per.items(): out.setdefault(cid, []).append(r)
        print(f"run {run+1}: errors {sum(1 for r in res if r['raw'] is None)}", flush=True)
    json.dump({"variant": a.variant, "prompt": a.prompt, "model": a.model, "effort": a.effort, "results": out},
              open(a.out, "w"), ensure_ascii=False)
asyncio.run(main())
