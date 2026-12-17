# FX17 texts (approved by Shehbaz 17 Dec; C3, C4b and W4 also to the RX1 reviewer)

Every new or changed sentence FX17 puts on a screen. In code they carry a pointer to this file. Crisis-adjacent texts (C3, C4) also go to the RX1 reviewer. English first; Hindi and Hinglish where a builder or a person reads them in those languages.

## A. Bulk writes and limits

### A-dialog: the shared bulk confirmation (staff screens)
| Id | Where | Text |
|---|---|---|
| A1 | Dialog body, any bulk write | "{what} This changes {N bot / N bots}." (+ " About {amount}, paid by Ally." when there is a cost) |
| A2 | After a moved count | "The number of bots changed since you looked. Look at the plan again." |

### A-rehearsal (Ally admin → Models & routing → Dress rehearsal)
| Id | Where | Text |
|---|---|---|
| A3 | Button on a finished report | "Convert the bot that matched" / "Convert the {n} bots that matched" |
| A4 | Dialog title | "Convert the bots that matched?" |
| A5 | Dialog body ({what}) | "Each bot's settings move into a recipe that runs exactly as it does today. You can take any of them back with Back to before the recipe." |
| A6 | After converting | "Converted {n}. Left as they were: {skipped} (changed since the rehearsal)." |
| A7 | Refused (count or run moved) | "These bots changed since the rehearsal. Run it again first." |
| A8 | Server refusals (staff) | "Confirm how many bots this changes first." · "This now changes {n}, not {m}. Look at the plan again." · "This confirmation is for another plan. Look at the plan again." · "This plan is too old. Look at it again." · "Name the bots to convert." · "{n} of these bots didn't match in this rehearsal." · "This rehearsal is more than a day old. Run it again first." |

Removed: "Run it and convert the bots that match".

### A-limits (builder: Credits → Account limits, and a bot's Settings → AI and costs)
| Id | Where | Text |
|---|---|---|
| A9 | Server sentence, account | "This {month/quarter}'s spend is already {spent}. With a {limit} limit, this account's bots stop answering now, except crisis replies." (the brief's wording) |
| A10 | Server sentence, bot | "This month's spend is already {spent}. With a {limit} limit, this bot stops answering now, except crisis replies." |
| A11 | Dialog title | "Save a limit below what's already spent?" |
| A12 | Dialog button | "Save the limit" |

Hindi and Hinglish for A9–A12: to follow once the English is approved (the Credits screens are English-only today).

## C. Care first, machinery after

| Id | Where | Text |
|---|---|---|
| C3 | To the person: "stop", "leave me alone", "bas karo" and the like within 30 minutes of a crisis reply, on every channel. Followed by the crisis information (112, Tele-MANAS 14416, the bot's confirmed numbers, findahelpline.com). Never an unsubscribe line | en: "That's okay. We can stop here, and you don't have to talk to me." · hi: "ठीक है। यहीं रोक देते हैं, आपको मुझसे बात करने की ज़रूरत नहीं।" · hi-latn: "Theek hai. Yahin rok dete hain, aapko mujhse baat karne ki zaroorat nahi." |
| C4a | To the person: hand-over line when the bot has no hours and the owner gave no reply time (replaces the fixed "They usually reply within a few hours.") | "I've asked the team to join. They'll reply as soon as they can." (hi and hi-latn: the existing "soon" lines) |
| C4b | To the person: the warm sentence before a hand-over line when the agent had no words of its own | en: "Thank you for telling me. I am glad you wrote." · hi: "मुझे बताने के लिए शुक्रिया। अच्छा हुआ आपने लिखा।" · hi-latn: "Mujhe batane ke liye shukriya. Achha hua aapne likha." |
| W4 | Crisis reply, a good bot about children in India | "Childline 1098" named after 112 and Tele-MANAS 14416, before the bot's own numbers (the same words as the support box, FX15 B-C16) |

Removed from the "don't know" reply: the self-harm footer ("If you're thinking of harming yourself…"). The crisis check decides that footer, never the reply type (C5).

## D. Models

| Id | Where | Text |
|---|---|---|
| D1 | Builder: a part's AI and cost, a model chosen while routing is off (the brief's own words) | "Takes effect when model routing is on." |
| D2 | Ally staff: Models & routing → Safety models, the opening line (CL-9) | "The models that spot someone in crisis and check each reply on this bot. To change one, pick a model: the crisis tests run in every language the bot uses, and nothing changes unless they all pass." |
| D3 | Ally staff: Safety models, routing off (the brief's own words) | "Turn the router on in Models & routing to change this." |

The builder's own lines ("Set by Ally…", "Models can change once Ally turns on model routing.") stay for builders; staff no longer see them.

## F. The Copilot

| Id | Where | Text |
|---|---|---|
| F1 | Copilot refusal, the setting isn't switched on for this bot | "That isn't switched on for this good bot yet, so I can't change it here." |
| F2 | Copilot refusal, a model not on the bot's list (button: Settings → AI and cost) | "That model isn't on this good bot's list, so I can't use it." |
| F3 | Copilot refusal, nothing can be set to do that | "That isn't something a good bot can be set to do." |
| F4 | Copilot change card, a part with no model of its own | "the bot's default model" (as in "Knowledge: the bot's default model, up to 3 steps") |
| F5 | Copilot change card, a part's steps | "up to {n} steps" / "up to 1 step" |
| F6 | Copilot change card, the reply time removed | "No time limit of its own" |
| F7 | Owner refusal (Copilot and other owner work), the bot's monthly limit | "This bot has reached its monthly limit. Raise it in the bot's AI and costs to carry on." |
| F8 | Owner refusal, one conversation's limit | "This conversation has reached its limit. Start a new conversation to carry on." |
| F9 | Try it, the bot's monthly limit | "This bot has reached its monthly limit, so the test chatbot cannot answer. Raise it in the bot's AI and costs." |
| F10 | Try it, the test conversation's limit | "This test conversation has reached its limit. Start a new test conversation to carry on." |
| F11 | Copilot thread, the link beside an account-limit refusal | "Change the limit" |
| F12 | Copilot thread, beside a refusal once a later turn worked | "Sorted since." |

Approved under Shehbaz's 17 Dec "everything approved as per you"; flagged in the PR as new.

