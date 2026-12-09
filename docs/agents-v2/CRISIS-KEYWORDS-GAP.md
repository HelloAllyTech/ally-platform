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
