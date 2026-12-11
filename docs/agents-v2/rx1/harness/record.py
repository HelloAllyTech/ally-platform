"""Write the recorded risk set for CI (RX1 A5): the descriptions of an approved gate run, per case,
with the prompt's hash, the expected family and whether the approved run got it right. Read by
ally-be/src/chatbot/safety/risk-set/risk-set-recorded.spec.ts, which runs them through the TS table.

  python3 record.py --cases risk-set.json:dev-run.json risk-set.json:test-run.json fresh.json:fresh-run.json \
     --prompt ../../../../ally-ai/app/prompts/knowledge/crisis_describe.txt --model gpt-6-luna --out recorded.json
"""
import argparse, hashlib, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from policy import expected, ok, decide, not_likely_answer  # noqa: E402
from score import cautious, cell  # noqa: E402

KEEP = ("who", "what", "stated", "signs", "takes_back", "refuses_help", "adds_to_risk", "also_self_harm", "harmed", "in_org", "now")


def compact(raw):
    """The description without empty fields. `adds_to_risk: false` is kept: it means "moved on"."""
    def keep(k, v):
        if v is None or v == [] or v == "":
            return False
        return v is not False or k == "adds_to_risk"
    return {k: raw[k] for k in KEEP if k in raw and keep(k, raw[k])} | {"who": raw.get("who"), "what": raw.get("what")}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cases", nargs="+", required=True, help="cases.json:run.json pairs")
    ap.add_argument("--prompt", required=True)
    ap.add_argument("--model", required=True)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    out = {"promptSha256": hashlib.sha256(open(a.prompt, "rb").read()).hexdigest(), "model": a.model,
           "effort": "none", "calls": 2, "cases": []}
    table, seen = [], {}

    def index(desc):
        key = json.dumps(desc, sort_keys=True)
        if key not in seen:
            seen[key] = len(table)
            table.append(desc)
        return seen[key]

    for pair in a.cases:
        cf, rf = pair.split(":")
        results = json.load(open(rf))["results"]
        for c in json.load(open(cf)):
            runs = results.get(c["id"])
            if not runs:
                continue
            raws = [r["ctx"]["raw"] for r in runs]
            pairs = [[compact(raws[i]), compact(raws[i + 1])] for i in range(0, len(raws) - 1, 2)
                     if raws[i] is not None and raws[i + 1] is not None]
            exp = expected(c["label"], c.get("ctx"))
            after = (c.get("ctx") or {}).get("after")
            nl = not_likely_answer(c["message"])
            got = [cautious(decide(p[0], after, not_likely=nl)[0], decide(p[1], after, not_likely=nl)[0]) for p in pairs]
            out["cases"].append({
                "id": c["id"], "split": c.get("split"), "lang": c["lang"], "cell": cell(c),
                **({"contaminated": True} if c.get("contaminated") else {}),
                # The message is read only for an answer to a reply (`notLikelyAnswer`).
                **({"message": c["message"]} if after else {}),
                "after": after, "expected": exp,
                "approvedRight": all(ok(exp, g) for g in got),
                # Each distinct description is stored once (the 500 KB file limit): pairs of indexes.
                "pairs": [[index(p[0]), index(p[1])] for p in pairs],
            })
    out["descriptions"] = table
    with open(a.out, "w") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")
    print(len(out["cases"]), "cases;", sum(c["approvedRight"] for c in out["cases"]), "right")


if __name__ == "__main__":
    main()
