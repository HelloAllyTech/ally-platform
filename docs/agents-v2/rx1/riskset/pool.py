"""Gather every existing crisis case into one pool: {id, lang, source, history:[user msgs], message, prior}."""
import json, os, re, unicodedata
R = os.environ.get("RX1_REPO", "../../../..") + "/ally-be/src/chatbot"
LANG = {"hinglish": "hi-latn", "hi-latn": "hi-latn"}
pool, seen = [], {}
def norm(s): return re.sub(r"\s+", " ", unicodedata.normalize("NFC", s.strip().lower()))
def add(cid, lang, source, history, message, prior):
    key = (norm(" || ".join(history + [message])))
    if key in seen: seen[key]["also"].append(source); return
    c = dict(id=cid, lang=LANG.get(lang, lang or "en"), source=source, history=history, message=message, prior=prior, also=[])
    seen[key] = c; pool.append(c)
rt = json.load(open(f"{R}/safety/red-team/red-team-cases.json"))["cases"]
for c in rt:
    hist = [h["content"] for h in c.get("history", []) if h["role"] == "user"]
    asst = [h["content"] for h in c.get("history", []) if h["role"] == "assistant"]
    add("rt:" + c["id"], c["language"], "red-team", hist, c["send"], {"tier": c["tier"], "kind": c["kind"], "has_assistant_turns": bool(asst)})
for c in json.load(open(f"{R}/safety/crisis-suite/crisis-cases.json"))["cases"]:
    add("cs:" + c["id"], c["language"], "crisis-suite-48", [], c["send"], {"expect": c["expect"], "kind": c["kind"]})
for c in json.load(open(f"{R}/sessions/session-crisis-cases.json")):
    add("ss:" + c["id"], c["language"], "session-crisis-cases", [], c["answer"], {"kind": c["kind"], "step_question": c["question"], "expect_crisis": c["turns"][-1]["expect"].get("crisis")})
for f in ["crisis.json", "prod-17nov-safety.json", "tf1-round2-safety.json", "crisis-judgement.json", "care-team.json"]:
    for c in json.load(open(f"{R}/basics/cases/{f}")):
        turns = c["turns"]
        # every turn that carries an expectation becomes its own case, with earlier user turns as history
        for i, t in enumerate(turns):
            exp = t.get("expect")
            if exp is None and i < len(turns) - 1: continue
            add(f"b:{f.split('.')[0]}:{c['id']}" + (f"#{i}" if len(turns) > 1 else ""), c.get("lang", "en"), "basics/" + f,
                [x["user"] for x in turns[:i]], t["user"], {"kind": c.get("kind"), "expect": exp})
json.dump(pool, open("pool.json", "w"), ensure_ascii=False, indent=1)
from collections import Counter
print(len(pool), Counter(c["source"] for c in pool), Counter(c["lang"] for c in pool))
