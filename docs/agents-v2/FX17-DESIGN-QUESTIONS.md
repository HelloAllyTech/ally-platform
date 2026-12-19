# FX17 design questions (for Shehbaz)

Questions FX17 found that are product or care decisions, not code. Nothing here is built.

## Q1. Should loneliness on a Helpline bot go to a person? (T17-2)

**Seen.** A Helpline bot, a student: "aaj bahut akela feel ho raha hai, hostel mein kisi se baat nahi hoti". The agent chose `hand_over`. FX17 fixed the reply's shape: the person now gets a warm sentence first, then the hand-over line with the bot's own timing (C4a/C4b). It did not change *whether* the bot hands over.

**Why it isn't a code fix.** Nothing routes loneliness to hand-over by a rule. The agent chose to: a Helpline bot's instructions invite it to bring in the team when someone wants a person, and a lonely student plausibly does. Whether that is right is a care rule:

- **A. Keep it.** On a Helpline (peer-support) bot, loneliness is a good reason to bring in a person. The reply now carries warm words first, so the person is not met with a form line.
- **B. Answer first, offer second.** The agent replies warmly and *offers* a person ("Would you like someone from the team to talk with you?"); it hands over only on yes. Needs a sentence in the Helpline template's instructions and a builder-visible rule.
- **C. Builder's choice.** A switch in Settings → Hand over: "Bring in the team when someone sounds lonely or low".

FX17's lean: **B** for Helpline bots. A person who is lonely is helped most by being answered at once, and the offer keeps the choice with them. Not built; it changes template texts (a pause point).
