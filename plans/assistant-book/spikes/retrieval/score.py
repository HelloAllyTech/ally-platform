"""Score baseline.raw.json into a markdown table. Usage: python3 score.py baseline.raw.json"""

import json
import sys
from statistics import mean, median

DECLINE = 0.42
CONDS = ["bare_vector", "titled_vector", "bare_hybrid", "titled_hybrid"]


def top(hits):
    return hits[0]["sim"] if hits else 0.0


def gate_declines(hits):
    return not hits or top(hits) < DECLINE


def doc_ok(hits, wanted, k):
    return any(any(w.lower() in h["doc"].lower() for w in wanted) for h in hits[:k])


def summarise(rows):
    ans = [r for r in rows if r["expect"] == "answer"]
    dec = [r for r in rows if r["expect"] == "decline"]
    out = {}
    for c in CONDS:
        out[c] = {
            "false_decline": sum(gate_declines(r[c]) for r in ans),
            "correct_decline": sum(gate_declines(r[c]) for r in dec),
            "top1": sum(doc_ok(r[c], r["docs"], 1) for r in ans),
            "hit5": sum(doc_ok(r[c], r["docs"], 5) for r in ans),
            "top_sim_ans": median([top(r[c]) for r in ans]) if ans else 0,
            "top_sim_dec": median([top(r[c]) for r in dec]) if dec else 0,
        }
    overlap = {}
    for mode in ("vector", "hybrid"):
        js = []
        for r in rows:
            a = {h["id"] for h in r[f"bare_{mode}"][:5]}
            b = {h["id"] for h in r[f"titled_{mode}"][:5]}
            if a or b:
                js.append(len(a & b) / len(a | b))
        same1 = sum(
            1 for r in rows
            if r[f"bare_{mode}"] and r[f"titled_{mode}"]
            and r[f"bare_{mode}"][0]["id"] == r[f"titled_{mode}"][0]["id"]
        )
        overlap[mode] = (mean(js) if js else 0.0, same1)
    shift = [top(r["titled_vector"]) - top(r["bare_vector"]) for r in rows]
    return len(ans), len(dec), out, overlap, shift


def pct(n, d):
    return f"{n}/{d} ({100 * n / d:.0f}%)" if d else "n/a"


def main():
    data = json.load(open(sys.argv[1]))
    print("# Retrieval baseline: bare vs chapter-title-prefixed embeddings\n")
    print(f"Chunks per assistant: {data['chunk_counts']}\n")
    allrows = []
    for key, a in data["results"].items():
        allrows += a["rows"]
        sections = [(a["label"], a["rows"])]
        for label, rows in sections:
            na, nd, s, ov, shift = summarise(rows)
            print(f"## {label}\n")
            print(f"{na} answerable questions, {nd} out-of-scope questions.\n")
            print("| Condition | False declines (answerable) | Correct declines (out of scope) | Top-1 right doc | Right doc in top 5 | Median top sim, answerable | Median top sim, out of scope |")
            print("|---|---|---|---|---|---|---|")
            for c in CONDS:
                x = s[c]
                print(f"| {c} | {pct(x['false_decline'], na)} | {pct(x['correct_decline'], nd)} | {pct(x['top1'], na)} | {pct(x['hit5'], na)} | {x['top_sim_ans']:.3f} | {x['top_sim_dec']:.3f} |")
            print()
            for mode in ("vector", "hybrid"):
                j, s1 = ov[mode]
                print(f"- {mode}: mean top-5 overlap (Jaccard) bare vs titled {j:.2f}; same top-1 chunk {s1}/{len(rows)}")
            print(f"- vector top-similarity shift titled minus bare: median {median(shift):+.3f}, min {min(shift):+.3f}, max {max(shift):+.3f}\n")
            flips = []
            for r in rows:
                for mode in ("vector", "hybrid"):
                    b, t = gate_declines(r[f"bare_{mode}"]), gate_declines(r[f"titled_{mode}"])
                    if b != t:
                        flips.append(f"  - [{mode}] expect {r['expect']}: \"{r['q']}\" bare {'DECLINE' if b else 'pass'} ({top(r[f'bare_{mode}']):.3f}) -> titled {'DECLINE' if t else 'pass'} ({top(r[f'titled_{mode}']):.3f})")
            if flips:
                print("Gate decisions that changed:\n")
                print("\n".join(flips) + "\n")
            else:
                print("No retrieval-gate decision changed.\n")
    na, nd, s, ov, shift = summarise(allrows)
    print("## All assistants pooled\n")
    print("| Condition | False declines | Correct declines | Top-1 right doc | Right doc in top 5 | Median top sim, answerable | Median top sim, out of scope |")
    print("|---|---|---|---|---|---|---|")
    for c in CONDS:
        x = s[c]
        print(f"| {c} | {pct(x['false_decline'], na)} | {pct(x['correct_decline'], nd)} | {pct(x['top1'], na)} | {pct(x['hit5'], na)} | {x['top_sim_ans']:.3f} | {x['top_sim_dec']:.3f} |")
    print()
    for mode in ("vector", "hybrid"):
        j, s1 = ov[mode]
        print(f"- {mode}: mean top-5 overlap {j:.2f}; same top-1 chunk {s1}/{len(allrows)}")
    print(f"- vector top-similarity shift titled minus bare: median {median(shift):+.3f}\n")


main()
