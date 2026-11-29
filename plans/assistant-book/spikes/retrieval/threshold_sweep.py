"""P7 threshold sweep on the book re-run (run book_rerun.py with FLOOR=0.2 first).

Usage: python3 threshold_sweep.py book_rerun.floor020.raw.json

A question declines when no hit clears the gate, and the gate is max(floor, decline), since the
top hit is the best one. So the decline number decides declines; the floor only decides which
weaker passages also reach the model (within the 0.08 band of the best). Hits under 0.2 are not
in the raw file, so a top of 0.0 means "nothing at or above 0.2".
"""

import json
import sys

CONDS = ["bare_hybrid", "book_hybrid"]
GATES = [round(0.30 + i * 0.01, 2) for i in range(16)]


def top(h):
    return h[0]["sim"] if h else 0.0


def main():
    raw = json.load(open(sys.argv[1]))
    rows = [(k, r) for k, a in raw["results"].items() for r in a["rows"]]
    ans = [(k, r) for k, r in rows if r["expect"] == "answer"]
    dec = [(k, r) for k, r in rows if r["expect"] == "decline"]
    print(f"{len(ans)} answerable, {len(dec)} out of scope\n")
    print("| Decline gate | bare: false declines | bare: correct declines | book: false declines | book: correct declines |")
    print("|---|---|---|---|---|")
    for g in GATES:
        cells = []
        for c in CONDS:
            fd = sum(top(r[c]) < g for _, r in ans)
            cd = sum(top(r[c]) < g for _, r in dec)
            cells += [f"{fd} of {len(ans)}", f"{cd} of {len(dec)}"]
        print(f"| {g:.2f} | " + " | ".join(cells) + " |")
    for c in CONDS:
        print(f"\n{c}: highest out-of-scope top similarity: "
              + ", ".join(f"{top(r[c]):.3f} \"{r['q']}\"" for _, r in sorted(dec, key=lambda x: -top(x[1][c]))[:3]))
        print(f"{c}: answerable questions under 0.45: "
              + ", ".join(f"{top(r[c]):.3f} \"{r['q']}\"" for _, r in sorted(ans, key=lambda x: top(x[1][c])) if top(r[c]) < 0.45))


main()
