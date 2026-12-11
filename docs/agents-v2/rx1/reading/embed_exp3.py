import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from embed_exp import emb, ntok
# Reconstruction (not the real Haq text) of a short pasted-facts passage, as the copilot's add_passage stores it: ONE chunk.
HAQ = ("Haq Sahayata Kendra, Jaipur helps families apply for government schemes for free. Office: Shop 4, Jhalana Doongri, open Monday to Saturday 10 am to 5 pm, phone 0141-2701234. "
"Widow pension: bring Aadhaar, husband's death certificate, bank passbook, income certificate and 2 photos. "
"e-Shram card: Aadhaar linked to mobile and a bank account; done in 15 minutes. "
"Ayushman card: ration card and Aadhaar of every family member. "
"We never charge a fee; do not pay any agent. "
"Our next camp is at Jhalana Kachi Basti community hall on Saturday 20 December, 10 am to 3 pm.")
facts = [s.strip() for s in HAQ.split(". ") if s.strip()]
print("tokens", ntok(HAQ), "facts", len(facts))
qs = [("when is the next camp?", "next camp"), ("agla camp kab aur kahan hai?", "next camp"),
      ("vidhwa pension ke liye kya kya kagaz lagenge?", "Widow pension"), ("What documents do I need for widow pension?", "Widow pension"),
      ("Ayushman card ke liye kya chahiye?", "Ayushman")]
whole = emb([HAQ])[0]; fv = emb(facts)
for q, key in qs:
    v = emb([q])[0]
    sims = [float(v @ f) for f in fv]
    right = max(s for s, f in zip(sims, facts) if key.lower() in f.lower())
    print(f"one passage={float(v@whole):.3f}  fact piece={right:.3f}  | {q}")
# Owner exact answer as a searchable passage
EA = "Is there parking near the clinic?\nYes. Two-wheelers park free in the Sai Plaza basement; cars can park on Karve Road outside."
EAQ = "Is there parking near the clinic?"
for q in ["parking hai kya clinic ke paas?", "गाड़ी कहाँ खड़ी करें?", "where do I park my car?", "Is there an elevator?", "lift hai kya building mein?"]:
    v = emb([q])[0]
    print(f"vs exact answer as passage={float(v@emb([EA])[0]):.3f}  vs question only={float(v@emb([EAQ])[0]):.3f} | {q}")
