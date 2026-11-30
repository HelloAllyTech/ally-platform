"""Score book_rerun.raw.json (bare, titled proxy, real book chapters). Usage: python3 book_rerun_score.py book_rerun.raw.json"""

import json
import sys
from statistics import median

DECLINE = 0.42
CONDS = ["bare_hybrid", "titled_hybrid", "book_hybrid", "bare_vector", "titled_vector", "book_vector"]


def top(h):
    return h[0]["sim"] if h else 0.0


def declines(h):
    return not h or top(h) < DECLINE


def doc_ok(h, wanted, k):
    return any(any(w.lower() in x["doc"].lower() for w in wanted) for x in h[:k])


def main():
    raw = json.load(open(sys.argv[1]))
    rows = [r for a in raw["results"].values() for r in a["rows"]]
    ans = [r for r in rows if r["expect"] == "answer"]
    dec = [r for r in rows if r["expect"] == "decline"]
    print(f"Chunks: {raw['chunk_counts']}\n")
    print(f"Pooled: {len(ans)} answerable, {len(dec)} out of scope\n")
    print("| Condition | False declines | Correct declines | Right doc top 1 | Right doc top 5 | Median top sim (answerable) |")
    print("|---|---|---|---|---|---|")
    for c in CONDS:
        print(f"| {c} | {sum(declines(r[c]) for r in ans)} of {len(ans)} | {sum(declines(r[c]) for r in dec)} of {len(dec)} "
              f"| {sum(doc_ok(r[c], r['docs'], 1) for r in ans)} | {sum(doc_ok(r[c], r['docs'], 5) for r in ans)} "
              f"| {median([top(r[c]) for r in ans]):.3f} |")
    print("\nPer assistant (hybrid): false declines bare / titled / book; right doc top 1 bare / titled / book\n")
    for key, a in raw["results"].items():
        aa = [r for r in a["rows"] if r["expect"] == "answer"]
        fd = [sum(declines(r[f"{c}_hybrid"]) for r in aa) for c in ("bare", "titled", "book")]
        t1 = [sum(doc_ok(r[f"{c}_hybrid"], r["docs"], 1) for r in aa) for c in ("bare", "titled", "book")]
        print(f"- {a['label']} ({len(aa)} answerable): false declines {fd[0]} / {fd[1]} / {fd[2]}; top 1 {t1[0]} / {t1[1]} / {t1[2]}")
    print("\nGate decisions that flip from bare to book (hybrid):\n")
    for r in rows:
        b, k = declines(r["bare_hybrid"]), declines(r["book_hybrid"])
        if b != k:
            kind = "fixed" if (r["expect"] == "answer" and not k) or (r["expect"] == "decline" and k) else "broken"
            print(f"- {kind}: \"{r['q']}\" {top(r['bare_hybrid']):.3f} -> {top(r['book_hybrid']):.3f}")


main()
