import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from embed_exp import *

def questions_for(piece, title):
    r = client.chat.completions.create(model="gpt-4o-mini", temperature=0,
        messages=[{"role":"user","content":f"Source: {title}\nPassage:\n{piece}\n\nWrite 4 short, different questions a member of the public might ask that this passage answers. Plain English, one per line, no numbering."}])
    return r.choices[0].message.content.strip()

def F_pieces(doc):
    title = DOCS[doc][0]
    out = []
    for f, e in pieces(doc, "D_fact_ctx"):
        qs = questions_for(f, title)
        out.append((f, f"{e}\n\nQuestions this answers:\n{qs}"))
    return out

stubborn = [("kalakriti","are you open on Monday?","Is Kalakriti open on Mondays? What days is it closed?","Closed on Mondays"),
 ("sahara","Do I have to pay any fee?","Does Sahara Jan Seva Kendra charge a fee for its help?","All our help is free"),
 ("manas","Will you tell my parents?","Is the helpline confidential? Will you tell my parents what I say?","unless your life"),
 ("kalakriti","Gond painting","When is the Gond painting workshop and what does it cost?","Gond painting")]
res = {}
for v in ["A_whole","D_fact_ctx","F"]:
    for doc,q,en,exp in stubborn:
        ps = F_pieces(doc) if v=="F" else pieces(doc, v)
        vecs = emb([e for _,e in ps])
        for qq in [q,en]:
            qv = emb([qq])[0]
            sims=[float(qv@p) for p in vecs]
            right=[sims[i] for i in range(len(ps)) if norm(exp) in norm(ps[i][0])]
            order=sorted(range(len(sims)),key=lambda i:-sims[i])
            rank=min(order.index(i)+1 for i in range(len(ps)) if norm(exp) in norm(ps[i][0]))
            print(f"{v:11s} {doc[:6]} right={max(right):.3f} rank={rank} | {qq}")
# F on the full suite
allres=[]
for doc in DOCS:
    ps=F_pieces(doc); vecs=emb([e for _,e in ps])
    for (d,q,lang,en,exp,fid) in [x for x in Q if x[0]==doc]:
        qs=[q]+([en] if en else []); per=[[float(v@p) for p in vecs] for v in emb(qs)]
        sims=[max(c) for c in zip(*per)]; order=sorted(range(len(sims)),key=lambda i:-sims[i])
        if exp:
            idx=[i for i in range(len(ps)) if norm(exp) in norm(ps[i][0])]
            r=max(sims[i] for i in idx); rank=min(order.index(i)+1 for i in idx); ok=r>=GATE and rank<=3
        else:
            r=0; rank=None; ok=sims[order[0]]<GATE
        allres.append((ok,lang,exp is not None,round(r,3),rank,round(sims[order[0]],3),q))
pos=[x for x in allres if x[2]]; neg=[x for x in allres if not x[2]]
print("F (D + generated questions): answerable",sum(x[0] for x in pos),"/",len(pos)," non-en",sum(x[0] for x in pos if x[1]!='en'),"/",sum(1 for x in pos if x[1]!='en')," negatives declined",sum(x[0] for x in neg),"/",len(neg), " median right", float(np.median([x[3] for x in pos])), " max neg top", max(x[5] for x in neg))
for x in allres: print("  ","OK " if x[0] else "XX ",x[1:])
