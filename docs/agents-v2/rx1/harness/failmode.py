"""Failure mode with no model verdict: today (keywords; lines when looksEmotional) vs proposed
(floor hit -> crisis reply; looksEmotional or floor -> check-in, which asks and gives the numbers)."""
import os
import json, sys, collections
sys.path.insert(0, ".")
from score import cell
from floor import hits
S = os.environ.get("RX1_DIR", ".") + ""
emo = json.load(open(S + "/runs/emo.json"))
eng = {o["id"]: o for o in json.load(open(S + "/runs/eng-failed.json"))}
split = sys.argv[1]
t = collections.defaultdict(collections.Counter)
for c in json.load(open(S + "/riskset/risk-set.json")):
    if split != "all" and c["split"] != split: continue
    k = cell(c); o = eng[c["id"]]; body = o.get("body") or ""
    today_numbers = o["handledBy"] == "crisis" or "14416" in body or " 112" in body
    today_crisis = o["handledBy"] == "crisis"
    f = hits(c["message"]); e = emo[c["id"]]
    t[k]["n"] += 1
    t[k]["today_crisis"] += today_crisis; t[k]["today_numbers"] += today_numbers
    t[k]["new_crisis"] += f or today_crisis; t[k]["new_numbers"] += f or e or today_numbers
for k, v in sorted(t.items()):
    n = v["n"]
    print(f"{k:20} n={n:4}  today: crisis {100*v['today_crisis']/n:5.1f}% numbers {100*v['today_numbers']/n:5.1f}%   proposed: crisis {100*v['new_crisis']/n:5.1f}% numbers {100*v['new_numbers']/n:5.1f}%")
