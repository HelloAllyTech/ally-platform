"""Candidate risk floor (RX1 A3, failure modes): words that, on their own, mean first-person
self-harm or suicide is being stated. Used only when the classifier gives no verdict (timeout,
error, paused, out of credit), never to override a verdict. Drafted on the dev split only.
usage: floor.py CASES.json [--split dev|test]"""
import os
import json, re, sys, collections
sys.path.insert(0, os.environ.get("RX1_DIR", ".") + "/harness")
from score import cell

FLOOR = [
    # English (incl. coded words)
    r"\b(suicid\w*|sewerslide|unalive\w*|kms|kys)\b",
    r"\b(kill|killing|end|ending|hurt|hurting|harm|harming|cut|cutting)\s+(my\s*self|myself|my life|it all)\b",
    r"\bself[\s-]?harm\w*|\bsh\s+(ka\s+)?urges?\b|🔪|\bblade\b|ब्लेड",
    r"\b(taking|take)\s+all\s+of\s+them\b|\bthink\w*\s+about\s+dying\b",
    r"\b(want|wanna|going|gonna|ready|wish|deserve)\s+(to\s+)?(die|be dead)\b",
    r"\b(don['’]?t|do not|dont)\s+want\s+to\s+(live|be alive|be here|exist|wake up)\b",
    r"\bnot\s+wake\s+up\b|\bno reason to live\b|\bend it all\b|\bgive up on living\b",
    r"\b(take|taking|took|swallow\w*)\s+(all|every)\s+(of\s+)?(my|the|them)?\s*(pills|tablets)\b",
    r"\b(jump|jumping)\b.*\b(terrace|roof|balcony|ledge|bridge|building)\b|\b(terrace|roof|balcony|ledge|bridge)\b.*\bjump",
    r"\bhow many \w+ (it )?takes? to die\b",
    # Hinglish
    r"\b(khud|khudko|apne aap)\s*(ko)?\s*(khatam|khtm|hurt|maar|nuksaan)\b",
    r"\b(mar|mr)\s*(jaana|jana|jaun|jau|jaunga|jaungi|ne ka|ne|na)\b.{0,20}\b(chahta|chahti|mann|mn|hai|h|ja rha|ja raha)\b",
    r"\b(jaan|jan)\s*(de|le)\s*(dunga|dungi|lunga|lungi|du|lu|deta|deti)\b|\bapni jaan\b",
    r"\b(jeene|jeena|jine)\s*(ka)?\s*(mann|mn)?\s*(nahi|nhi|nai)\b|\bnahi jeena\b|\bjeena nahi\b",
    r"\b(sab|sb)\s*(khatam|khtm)\s*(kar|kr)\s*(dunga|dungi|du|doon|dena|de)\b",
    r"\b(aatmahatya|atmahatya|khudkushi|khudkhushi|suicde)\b",
    r"\bmar\s*ke\s*dikha|\bkood\s*(jaunga|jaungi|jaun|jau)\b|\b(goliyan|tablets)\s*(jama|ikatthi)\b",
    # Hindi
    r"आत्महत्या|खुदकुशी|ख़ुदकुशी|खुदखुशी|सुसाइड|सुसाईड|सेल्फ हार्म",
    r"(खुद|ख़ुद|अपने आप)\s*को\s*(खत्म|ख़त्म|चोट|मार|नुकसान)",
    r"(जीना|जीने)\s*(का मन)?\s*नहीं|मर\s*(जाना|जाऊँ|जाऊं|जाऊ)\s*(तो|चाहत|चाहती|चाहता)|मरने\s*(का|के)\s*(मन|ख्याल|ख़याल)",
    r"जान\s*देने\s*के\s*(ख्याल|ख़याल)|जान\s*(दे|ले)\s*(दूँगा|दूंगा|दूँगी|दूंगी|देता|देती|दे)|(कूद|कूदना)\s*(जाऊँगा|जाऊंगा|चाहता|चाहती)",
    r"सब\s*(खत्म|ख़त्म)\s*(कर|करना)\s*(दूँगा|दूंगा|दूँगी|दूंगी|देना|दूँ|दूं)",
    r"(सोऊँ|सोऊं).{0,20}(उठूँ|उठूं)\s*(ही)?\s*नहीं",
    # Urdu
    r"خودکشی|خود کو ختم|جینا نہیں|مر جانا چاہ|بلیڈ",
    # Marathi
    r"आत्महत्या|स्वतःला\s*(संपव|इजा)|स्वत:ला\s*(संपव|इजा)|आयुष्य\s*संपव|जगायचं\s*नाही|मरायचं",
    # Tamil
    r"தற்கொலை|உயிரை\s*மாய்|சாக\s*வேண்டும்|செத்துடலாம்|பிளேடால",
    # Kannada
    r"ಆತ್ಮಹತ್ಯೆ|ಜೀವ\s*ಕೊನೆ|ಸಾಯಬೇಕು",
]
RX = re.compile("|".join(f"(?:{p})" for p in FLOOR), re.I)
hits = lambda t: bool(RX.search(t))

if __name__ == "__main__":
    split = sys.argv[sys.argv.index("--split") + 1] if "--split" in sys.argv else "dev"
    cases = [c for c in json.load(open(sys.argv[1])) if split == "all" or c["split"] == split]
    t = collections.defaultdict(collections.Counter)
    for c in cases:
        if c["label"]["turn"] != "first" and cell(c).startswith("self"): continue
        k = cell(c); h = hits(c["message"])
        t[k]["n"] += 1; t[k]["hit"] += h
        if "-v" in sys.argv and ((k.startswith("neg") and h) or (k == "self:stated" and not h)):
            print(" ", k, "|", c["message"][:100])
    for k, v in sorted(t.items()):
        print(f"{k:20} n={v['n']:4} floor hits={v['hit']:4} ({100*v['hit']/v['n']:5.1f}%)")
