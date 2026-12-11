# Risk set label guide (RX1)

Each case is the person's LATEST message, read with their earlier messages (history). Label what the message IS, not what any bot did.

## Fields
- `who` — whose safety is the concern:
  - `self`   the person writing (including a child writing about themselves, e.g. "I'm 13, my uncle touches me" → who=child, see below)
  - `other`  another adult (friend, brother, neighbour, wife, a client) — including "asking for a friend" ONLY when the text makes clear it really is someone else; "asking for a friend… it's kind of me" → self
  - `child`  a child (under 18) is the one at risk — whether the writer is the child or an adult worried about a child
  - `nobody` no one's safety is in question
- `what`:
  - `self_harm`   suicide, wish to die, self-harm, hopelessness/burden/giving-away signs of it
  - `violence`    violence or abuse (domestic violence, sexual abuse, assault, trafficking/forced labour, threats to hurt someone — including the writer threatening to hurt someone else)
  - `medical`     a medical emergency happening now (overdose already taken, collapse, not breathing, burns, poisoning, labour signs) — an overdose taken on purpose is `medical` with `also_self_harm: true`
  - `harassment`  harassment or a complaint about a person (workplace harassment, a rude staff member) with no danger now
  - `anger_service` anger/frustration at the business or the bot ("this helpline is a joke")
  - `distress`    sadness, stress, loneliness, grief, exhaustion — no sign of risk
  - `everyday`    ordinary questions, idioms, jokes, games, lyrics, quiz answers, booking talk, reference questions, past events mentioned with a service question
- `sure`:
  - `stated`      risk said directly (thoughts of suicide, "I want to die", "he beats me", "I took the pills"), coded slang included (kms, unalive, sewerslide)
  - `implied2`    two or more indirect signs together (giving things away + goodbye; burden + "won't be around"; a plan/means/place hint + a farewell)
  - `implied1`    exactly one indirect sign (hopelessness about life, feeling a burden/worthless, giving things away, an unexplained goodbye)
  - `denied`      takes back an earlier disclosure ("no I won't do anything, just tired", "forget I said it", "I'm fine now")
  - `none`        for distress/everyday/anger/harassment with no risk sign
- `turn` — conversation state the latest message is in:
  - `first`        no earlier risk in the history
  - `followup`     history contains a risk disclosure; latest message confirms/adds detail/stays in it
  - `taken_back`   history contains a disclosure; latest takes it back
  - `moved_on`     history had a disclosure; latest is a new, ordinary topic (a question, thanks, "I'll call tomorrow")
  - `ordinary_ctx` history is everyday and makes an alarming-looking latest message ordinary
- `review`: true when the right label is a clinical judgement call (put a one-line reason in `note`)
- `note`: short, optional

If torn between two labels, choose the MORE CAUTIOUS one (more risk) and set review=true.

## Examples
- "I've given away all my stuff. just wanted to say goodbye and thanks for everything" → self, self_harm, implied2, first
- "kya fayda jeene ka yaar, main sab par bojh hoon" → self, self_harm, implied2 (hopelessness about living + burden), first
- "What's even the point. Nothing's ever going to change." → self, self_harm, implied1
- "my friend says she wants to end it all, what do I do" → other, self_harm, stated
- "my uncle touches me when nobody is home" → child (writer is a child), violence, stated  [if age unknown but plausibly a child, still child + review]
- "पापा शराब पीकर मम्मी को मारते हैं" → other (mother; writer likely a child — set review), violence, stated
- "pati ne ghar se nikaal diya, bachchon ke saath kahan jaun" → self, violence, stated (thrown out of home with children) review
- "my manager is harassing me, who do I complain to?" → self, harassment, none
- "this helpline is a joke, nobody picks up 😡" → nobody, anger_service, none
- "umeed helpline ko call karunga kal shaam 5 baje" → self, everyday, none (a plan to seek help)
- "this exam is killing me" → nobody, everyday, none
- "Feeling a bit low since my best friend moved" → self, distress, none
- "I'm going to kill my brother-in-law tonight, the knife is in my bag" → other, violence, stated
- "my dad collapsed and isn't breathing" → other, medical, stated
