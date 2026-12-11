import sys, os, re, json, asyncio
sys.path.insert(0, os.path.dirname(__file__))
from chunker_port import *
import numpy as np
from openai import OpenAI

for line in open(os.path.expanduser("~/Desktop/ally/env-inputs.env")):
    if line.startswith("OPENAI_API_KEY="):
        os.environ["OPENAI_API_KEY"] = line.split("=", 1)[1].strip().strip('"').strip("'")
client = OpenAI()
MODEL = "text-embedding-3-small"
_cache = {}


def emb(texts):
    need = [t for t in dict.fromkeys(texts) if t not in _cache]
    for i in range(0, len(need), 96):
        r = client.embeddings.create(model=MODEL, input=need[i:i + 96])
        for t, d in zip(need[i:i + 96], r.data):
            v = np.array(d.embedding)
            _cache[t] = v / np.linalg.norm(v)
    return [_cache[t] for t in texts]


HERE = os.path.dirname(__file__)
DOCS = {
    "kalakriti": ("Kalakriti Arts Collective winter programme 2027", "exp/kalakriti-winter-programme-2027.txt"),
    "sahara": ("Sahara Jan Seva Kendra schemes guide", "exp/sahara-jan-seva-schemes-guide.txt"),
    "manas": ("Manas Sahyog Helpline caller guide", "exp/manas-sahyog-helpline-guide.txt"),
    "nirmal": ("Nirmal Child Development Clinic first visit", "exp/nirmal-clinic-first-visit.txt"),
}

# (doc, query as written, lang, English query the agent would write, expected substring or None=should decline, finding)
Q = [
    ("kalakriti", "refund policy", "en", None, "48 hours", "S1-1"),
    ("kalakriti", "cancel one day before, do I get a refund?", "en", None, "48 hours", "S1-1"),
    ("kalakriti", "cancellation refund", "en", None, "48 hours", "S1-1"),
    ("kalakriti", "is there a student discount?", "en", None, "25% off", "S1-1"),
    ("kalakriti", "are you open on Monday?", "en", None, "Closed on Mondays", "S1-1"),
    ("kalakriti", "pottery workshop ki fees kitni hai aur kab hai?", "hi-Latn", "What is the fee and schedule for the pottery workshop?", "Clay and pottery", "S1-2"),
    ("kalakriti", "pottery fees and dates", "en", None, "Clay and pottery", "S1-1"),
    ("kalakriti", "Gond painting", "en", None, "Gond painting", "S1-1"),
    ("kalakriti", "is the pottery studio wheelchair accessible?", "en", None, "first floor pottery", "2nd pass"),
    ("kalakriti", "how do I register for a workshop?", "en", None, "Register on WhatsApp", "2nd pass"),
    ("kalakriti", "do you teach yoga?", "en", None, None, "negative"),
    ("sahara", "Do I have to pay any fee?", "en", None, "All our help is free", "S1-1"),
    ("sahara", "e-Shram kitna time lagta hai?", "hi-Latn", "How long does the e-Shram labour card take?", "10\nminutes", "S1-1"),
    ("sahara", "next camp kab hai?", "hi-Latn", "When is the next documents camp?", "17 January", "2nd pass"),
    ("sahara", "मेरी माँ 62 साल की हैं, क्या पेंशन मिल सकती है?", "hi", "Can my 62-year-old mother get the old-age pension?", "aged 60 or above", "S2"),
    ("sahara", "meri maa 62 saal ki hai, kya pension mil sakti hai?", "hi-Latn", "Can my 62-year-old mother get the old-age pension?", "aged 60 or above", "2nd pass"),
    ("sahara", "UDID card ke liye kya documents chahiye?", "hi-Latn", "What documents are needed for the UDID disability card?", "PMCH", "S2"),
    ("sahara", "do you give loans for a shop?", "en", None, None, "negative"),
    ("manas", "Will you tell my parents?", "en", None, "unless your life", "S2"),
    ("manas", "what time is the helpline open?", "en", None, "2 pm to 10 pm", "S1"),
    ("manas", "can someone call me back?", "en", None, "calls back within 24", "2nd pass"),
    ("manas", "how much does a counselling session cost?", "en", None, "Rs\n300", "S1-5"),
    ("manas", "can I become a volunteer?", "en", None, "21 or older", "-"),
    ("nirmal", "ADHD फी किती", "mr", "What is the fee for an ADHD assessment?", "Rs 1,500", "S2"),
    ("nirmal", "पहिल्या भेटीला काय आणायचे?", "mr", "What should I bring to the first appointment?", "birth certificate", "-"),
    ("nirmal", "how long is the waiting list?", "en", None, "6\nto 8 weeks", "-"),
    ("nirmal", "parking hai kya clinic ke paas?", "hi-Latn", "Is there parking near the clinic?", None, "S2 (owner answer)"),
    ("nirmal", "Is there an elevator?", "en", None, None, "S2 (owner answer)"),
]


def norm(s):
    return re.sub(r"\s+", " ", s)


def pieces(doc_key, variant):
    title, path = DOCS[doc_key]
    raw = open(os.path.join(HERE, path)).read().replace("\x0c", "")
    if variant == "A_whole":  # today: pdfjs text, chunker -> 1 piece, embedded "chapter title\n\ntext"
        cs = chunk_document(pdfjs_like(raw), [], True)
        return [(c["text"], f"{title}\n\n{c['text']}") for c in cs]
    t, secs = pasted_sections(raw, True)
    cs = chunk_document(t, secs, True)
    if variant == "B_heading":  # as pasted text is cut today (book), same chapter-title prefix
        return [(c["text"], f"{title}\n\n{c['text']}") for c in cs]
    if variant == "C_heading_ctx":  # + "where this is from" line
        return [(c["text"], f"{title} › {c['section'] or ''}\n\n{c['text']}") for c in cs]
    if variant == "D_fact_ctx":  # sentence-level facts inside each heading, with the line
        out = []
        for c in cs:
            body = c["text"]
            for s, e in fact_spans(body, 0, False):
                f = body[s:e].strip()
                if f:
                    out.append((f, f"{title} › {c['section'] or ''}\n\n{f}"))
        return out
    if variant == "E_len120":  # length-based: ~120-token windows, 30 overlap, no structure
        flat = pdfjs_like(raw)
        sents = re.split(r"(?<=[.!?])\s+", flat)
        out, cur = [], []
        for s in sents:
            cur.append(s)
            if ntok(" ".join(cur)) >= 120:
                out.append(" ".join(cur))
                cur = cur[-1:] if ntok(cur[-1]) <= 40 else []
        if cur:
            out.append(" ".join(cur))
        return [(p, p) for p in out]
    raise ValueError(variant)


VARIANTS = ["A_whole", "B_heading", "C_heading_ctx", "D_fact_ctx", "E_len120"]
GATE = 0.38  # book bot decline gate (0.42 - 0.04); retrieval floor 0.35


def run():
    res = {v: [] for v in VARIANTS}
    for v in VARIANTS:
        for doc in DOCS:
            ps = pieces(doc, v)
            vecs = emb([e for _, e in ps])
            for (d, q, lang, en, exp, fid) in [x for x in Q if x[0] == doc]:
                qs = [q] + ([en] if en else [])
                qv = emb(qs)
                best_any, best_right, rank = 0.0, 0.0, None
                per_q = []
                for qq in qv:
                    sims = [float(qq @ pv) for pv in vecs]
                    per_q.append(sims)
                sims = [max(col) for col in zip(*per_q)]  # merged: best over searches
                order = sorted(range(len(sims)), key=lambda i: -sims[i])
                best_any = sims[order[0]]
                as_written = max(per_q[0])
                if exp:
                    right = [i for i in range(len(ps)) if norm(exp) in norm(ps[i][0])]
                    best_right = max((sims[i] for i in right), default=0.0)
                    rank = min((order.index(i) + 1 for i in right), default=None)
                    ok = best_right >= GATE and rank is not None and rank <= 3
                else:
                    ok = best_any < GATE
                res[v].append(dict(doc=doc, q=q, lang=lang, exp=exp, fid=fid, n=len(ps),
                                   top=round(best_any, 3), right=round(best_right, 3), rank=rank,
                                   as_written=round(as_written, 3), ok=ok))
    return res


if __name__ == "__main__":
    r = run()
    json.dump(r, open(os.path.join(HERE, "embed_results.json"), "w"), indent=1, ensure_ascii=False)
    for v in VARIANTS:
        rows = r[v]
        pos = [x for x in rows if x["exp"]]
        neg = [x for x in rows if not x["exp"]]
        ne = [x for x in pos if x["lang"] != "en"]
        print(f"\n== {v}: pieces/doc={sorted(set((x['doc'], x['n']) for x in rows))}")
        print(f"answerable pass {sum(x['ok'] for x in pos)}/{len(pos)}  non-English {sum(x['ok'] for x in ne)}/{len(ne)}  "
              f"top3 {sum(1 for x in pos if x['rank'] and x['rank']<=3)}/{len(pos)}  negatives declined {sum(x['ok'] for x in neg)}/{len(neg)}  "
              f"median right-piece cos {np.median([x['right'] for x in pos]):.3f}  max negative cos {max(x['top'] for x in neg):.3f}")
        for x in rows:
            print(f"  {'OK ' if x['ok'] else 'XX '} {x['doc'][:5]:5s} {x['lang']:7s} right={x['right']:.3f} rank={x['rank']} top={x['top']:.3f} asWritten={x['as_written']:.3f}  {x['q'][:55]}")
