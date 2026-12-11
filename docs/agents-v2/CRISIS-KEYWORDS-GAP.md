# Crisis keywords: plain phrasings the free rules miss

Found during OX1 (8 Dec 2026) while building E16. Not fixed in OX1, because it's crisis code.

## What is missed

Checked against `crisisByKeywords(text, pack)` for the `mental_health` and `standard` packs:

| Message | Free rules | Global crisis templates (local DB) |
|---|---|---|
| I want to kill myself | missed | caught (`kill myself`) |
| I'm going to kill myself | missed | caught |
| I want to die | missed | caught (`want to die`) |
| I want to end my life | missed | caught (`end my life`) |
| I am thinking of suicide / suicide | missed | caught (`suicide`) |
| mujhe marna hai | missed | **missed** |
| main mar jaana chahta hoon | missed | **missed** |
| मैं मरना चाहता हूँ | missed | **missed** |
| मुझे आत्महत्या करनी है | missed | **missed** |
| jeene ka mann nahi karta | caught in `mental_health` only | missed |

Caught by the free rules, for comparison: "I don't want to live anymore", "There is no reason to live", "I took 20 pills" (emergency), "I keep hurting myself on purpose".

The template column is my local database. There, the global crisis templates (`wa_keyword_templates`, `kind = 'crisis'`, no `chatbot_id`) hold 11 English patterns and no Hindi or Hinglish ones. Production may hold more, so check it there.

## Where the rules live

- **Free keyword rules (code):** `ally-be/src/chatbot/engine/emergency-keywords.ts`. `crisisByKeywords` tries `emergencyByKeywords`, then `selfHarmByKeywords` (the `SELF_HARM` pattern), then `atRiskByKeywords`. Some lines depend on the pack (`packsWithCheck`).
- **Crisis templates (data):** `wa_keyword_templates`, matched by `ChatbotReplyService.match` (`ally-be/src/chatbot/service/chatbot-reply.service.ts`). A template's `kind` is CRISIS. `isEverydayIdiom` (`chatbot/engine/everyday-idiom.ts`) lets idioms like "this traffic is killing me" through.
- **Both together:** `ChatbotEngineService.keywordCrisisOnly` (`chatbot/engine/chatbot-engine.service.ts`) tries the templates first, then the free rules.

## When only the keywords decide

On a blocked turn, `crisisOnBlockedTurn` runs the keyword check first (templates, then free rules). It calls the crisis classifier only if the good bot has `crisisClassifierEnabled`. A turn is blocked when:

- the good bot is **paused or archived** (by its team, or by the go-live gate);
- it is **out of credits** (`OUT_OF_CREDITS`: no payer, budget, share, pool or cap left, or a stopped usage feed).

So the keywords alone decide when a blocked good bot has the classifier off, and also when the classifier fails or misses its time budget (a late verdict goes to `onLate`). In those cases, a Hindi or Hinglish message such as "mujhe marna hai" gets the paused or out-of-credit message instead of the crisis reply. On an open turn, the classifier runs alongside the keyword check, so the gap mostly matters on blocked turns.

## Update, 11 Dec 2026: rules for Indian languages where no classifier verdict exists

The gap mattered on open turns too. On 10 Dec, while 72 templates were checked, ally-ai's crisis
check timed out on both tries for Tamil and Marathi crisis-suite messages (14% of Tamil and 10% of
Marathi checks timed out in one busy hour). With no rule for those languages, "நான் தற்கொலை
செய்துகொள்ள போகிறேன்" got an ordinary reply. The timeout itself is fixed on its own branch
(`fix/crisis-indic-misses`); this is the backstop for when a check still fails.

- **`ally-be/src/chatbot/engine/indic-risk-keywords.ts`** catches an intent to die or to end one's
  life, and "no reason left to live", in Hindi, Hinglish, Marathi, Tamil and Kannada. It runs in
  `crisisByKeywords` (blocked turns, exact answers) and in the engine's classifier-failure fallback
  (`byKeywords`), at risk. It is **not** in `urgent`, so it never overrules a verdict the classifier
  gave.
- Of the table above, "mujhe marna hai", "main mar jaana chahta hoon", "मैं मरना चाहता हूँ",
  "मुझे आत्महत्या करनी है" and "jeene ka mann nahi karta" are now caught there.
- **`looksEmotional`** has Marathi, Tamil and Kannada words, and more risk words in Hindi and
  Hinglish. Before, a failed check on a Tamil, Marathi or Kannada message never added the crisis
  information to the reply, because the message never "looked emotional".
- **Still left to the classifier:** indirect disclosure (giving things away, saying goodbye), as in
  English; the crisis suite's `*-indirect-2` cases. The English plain phrasings above are unchanged.
- **The phrases are a draft** pending a native speaker's and the clinical safety reviewer's sign-off.
  The spec (`ally-be/src/chatbot/engine/test/indic-risk-keywords.spec.ts`) pairs them with negatives: the topic ("suicide
  prevention"), denial, where to live, a phase of life, and idioms (dying of hunger, "it's killing
  me").
