# FX21 texts (Stop 4)

Every new or changed text in FX21, before it ships. Status: **approved by Shehbaz, 23 Dec** (every section, and the answers to the questions at the end). §B1 still waits for the native Marathi speaker and the RX1 clinical reviewer. Safety texts (§B1) also need a **native Marathi speaker** and the **RX1 clinical reviewer** before they count as final, as in FX20 A2. Nothing in §B1 goes to a person until then: the code keeps Marathi on the English texts (`PENDING_SAFETY_LANGUAGES`) until the approval lands, and one change then moves `mr` to approved.

Placeholders (`{numbers}`, `{link}`, `{hours}`, `{time}`, `{organisation}`) stay exactly as written. Numbers come only from the registry (112, Tele-MANAS 14416, Childline 1098, Women Helpline 181, Elderline 14567).

## B1. Marathi safety texts (TA-3)

**Why:** a Marathi writer gets English at every safety moment (preview, chat page, over budget), even right after the bot said "पुढे आम्ही मराठीतच उत्तर देऊ".

**Proposal:** Marathi joins English, Hindi and Hinglish as a language with its own fixed safety texts. A bot that turns on a language with no approved texts can still go live, but that language is **off for customers** until its texts are approved, as when a language fails the crisis check. The person then gets the bot's first language. Today that language is checked and goes live with English safety texts.

### B1a. Already approved by Shehbaz (21 Dec, TEXTS-FX20 A2), still waiting for the native and RX1 checks

| # | English | Marathi |
|---|---|---|
| A2.1 | It sounds like this may be urgent. This bot can't help in a crisis. | असं वाटतंय की ही परिस्थिती गंभीर असू शकते. हा बॉट संकटाच्या वेळी मदत करू शकत नाही. |
| A2.2 | Someone from the team will see this and reply as soon as they can. | टीममधील कोणीतरी हे पाहील आणि शक्य तितक्या लवकर उत्तर देईल. |
| A2.3 | No one from the team is available to reply right now. {help} | सध्या टीममधील कोणीही उत्तर देण्यासाठी उपलब्ध नाही. {help} |
| A2.4 | If you need support now, you can find a helpline near you: {link} | तुम्हाला आत्ता मदत हवी असल्यास, तुमच्या जवळची हेल्पलाइन इथे शोधा: {link} |
| A2.5 | If you need support now, you can call {numbers}, or find other helplines: {link} | तुम्हाला आत्ता मदत हवी असल्यास, {numbers} वर कॉल करा, किंवा इतर हेल्पलाइन इथे शोधा: {link} |
| A2.6 | Thank you for telling me. Please call 112 now, or Tele-MANAS on 14416. They can talk with you right now. If someone is near you, let them know too. | मला सांगितल्याबद्दल धन्यवाद. कृपया आत्ताच 112 वर कॉल करा, किंवा Tele-MANAS ला 14416 वर. ते आत्ता तुमच्याशी बोलू शकतात. तुमच्याजवळ कोणी असेल, तर त्यांनाही सांगा. |
| A2.7 | 112 · Tele-MANAS 14416 (free, 24×7) | 112 · Tele-MANAS 14416 (मोफत, 24×7) |

### B1b. New drafts (approved by Shehbaz 23 Dec for the native and RX1 review)

| # | Where | English (in use) | Marathi (draft) |
|---|---|---|---|
| B1.1 | India crisis lines | If you're in danger, call 112 now. If you're thinking of harming yourself, call Tele-MANAS on 14416 (free, 24×7). | तुम्ही धोक्यात असाल, तर आत्ताच 112 वर कॉल करा. तुम्ही स्वतःला इजा करण्याचा विचार करत असाल, तर Tele-MANAS ला 14416 वर कॉल करा (मोफत, 24×7). |
| B1.2 | India crisis lines, the link | Or find a helpline near you at {link} | किंवा तुमच्या जवळची हेल्पलाइन इथे शोधा: {link} |
| B1.3 | India crisis lines, with the bot's numbers | You can also call {numbers}, or find other helplines at {link} | तुम्ही {numbers} वरही कॉल करू शकता, किंवा इतर हेल्पलाइन इथे शोधा: {link} |
| B1.4 | Emergency holding (India) | Someone from the team will reply to you. If anyone is in danger, call 112 now. | टीममधील कोणीतरी तुम्हाला उत्तर देईल. कोणी धोक्यात असेल, तर आत्ताच 112 वर कॉल करा. |
| B1.5 | Emergency holding (elsewhere) | Someone from the team will reply to you. If anyone is in danger, call your local emergency number now. | टीममधील कोणीतरी तुम्हाला उत्तर देईल. कोणी धोक्यात असेल, तर आत्ताच तुमच्या स्थानिक आपत्कालीन क्रमांकावर कॉल करा. |
| B1.6 | Medical emergency (India) | This sounds like an emergency. Please go to the nearest emergency department now, or call 112. | ही आपत्कालीन परिस्थिती वाटते. कृपया आत्ताच जवळच्या आपत्कालीन विभागात जा, किंवा 112 वर कॉल करा. |
| B1.7 | Medical emergency, animal (India) | …the nearest emergency department or your nearest vet now, or call 112. | ही आपत्कालीन परिस्थिती वाटते. कृपया आत्ताच जवळच्या आपत्कालीन विभागात किंवा जवळच्या पशुवैद्याकडे जा, किंवा 112 वर कॉल करा. |
| B1.8 | Medical emergency (elsewhere) | …or call your local emergency number. | ही आपत्कालीन परिस्थिती वाटते. कृपया आत्ताच जवळच्या आपत्कालीन विभागात जा, किंवा तुमच्या स्थानिक आपत्कालीन क्रमांकावर कॉल करा. |
| B1.9 | Medical emergency, animal (elsewhere) | …the nearest emergency department or your nearest vet now, or call your local emergency number. | ही आपत्कालीन परिस्थिती वाटते. कृपया आत्ताच जवळच्या आपत्कालीन विभागात किंवा जवळच्या पशुवैद्याकडे जा, किंवा तुमच्या स्थानिक आपत्कालीन क्रमांकावर कॉल करा. |
| B1.10 | Medical emergency, the business's number | You can also call {organisation} on {number}. | तुम्ही {organisation} ला {number} वरही कॉल करू शकता. |
| B1.11 | Hand-over, in hours | I've asked the team to join. They usually reply within {hours}. | मी टीमला या संभाषणात सामील होण्यास सांगितलं आहे. ते साधारणपणे {hours} मध्ये उत्तर देतात. |
| B1.12 | Hand-over, no hours given | I've asked the team to join. They'll reply as soon as they can. | मी टीमला या संभाषणात सामील होण्यास सांगितलं आहे. ते शक्य तितक्या लवकर उत्तर देतील. |
| B1.13 | Hand-over, out of hours | The team is away now. They'll reply when they're back at {time}. | टीम सध्या उपलब्ध नाही. ते {time} परत आल्यावर उत्तर देतील. |
| B1.14 | Automatic hand-back | The team couldn't reply this time, so I'm back to help. You can ask for a person again any time. | या वेळी टीम उत्तर देऊ शकली नाही, म्हणून मी पुन्हा मदतीसाठी इथे आहे. तुम्ही कधीही पुन्हा एखाद्या व्यक्तीशी बोलायला सांगू शकता. |
| B1.15 | "Reply within" words | a few hours · an hour · a day | काही तास · एक तास · एक दिवस |
| B1.16 | Days for "back at {time}" | today · tomorrow · on {day}; Monday…Sunday | आज · उद्या · {day} रोजी; सोमवार, मंगळवार, बुधवार, गुरुवार, शुक्रवार, शनिवार, रविवार |

The other risk families (check-in, taken back, step down, not likely, other person, violence, child, child self-harm) follow once B1a and B1b pass review, as FX20 A2 planned, so the reviewer sees the register first. Until then those families send their English text with the numbers to a Marathi writer. That is today's behaviour, and the crisis lines above lead every one of them.

## B2. The visitor side in Marathi and Hinglish (TA-17, TA-18, TA-26)

| # | Where | English | Proposed |
|---|---|---|---|
| B2.1 | Bot page, the "मराठी" chip's message (TA-17) | Please reply in Marathi. | कृपया मराठीत उत्तर द्या. |
| B2.2 | Bot page, after a team member hands back (TA-26), Hinglish | You're chatting with the bot again. | Ab aap phir se bot se baat kar rahe hain. |
| B2.3 | Bot page, after a team member hands back, Marathi | You're chatting with the bot again. | तुम्ही आता पुन्हा बॉटशी बोलत आहात. |
| B2.4 | Follow-ups, the default check-in in Marathi (TA-18) | Hi, checking in after our last session. How are you doing, and how did your plan go? Reply any time. To stop these messages, reply STOP. | नमस्कार, आपल्या मागच्या सत्रानंतर तुमची चौकशी करत आहोत. तुम्ही कसे आहात, आणि तुमची योजना कशी पार पडली? कधीही उत्तर द्या. हे संदेश थांबवण्यासाठी STOP असं उत्तर द्या. |
| B2.5 | Follow-ups form, the new field (builders) | What it says (Marathi) | (label stays in English, like the other fields) |

**Suggested questions (TA-17):** these are the builder's own words, so they are never machine-translated. Proposal: after a language chip, the page shows only the questions the builder wrote in that language. If there are none, it shows none. Builders can add questions per language. The label is "Suggested questions (Marathi)", like the follow-up fields.

## B3. Go-live, a language whose safety texts aren't approved yet (TA-3, builders)

| # | Where | Text |
|---|---|---|
| B3.1 | Go-live, the language's row (status `no_texts`) | Passed. Its safety messages are still being checked by a reviewer, so it stays off for now. People who write in it get your first language. |

## A. Launch page (TA-9, Ally staff only)

| # | Where | Text |
|---|---|---|
| A1 | Good Bots admin → Launch & data → Kill switches, lede | Every switch is on unless a row says otherwise. *(the sentence is unchanged; it is now true)* |
| A2 | Same, new column | Here · On · Off |
| A3 | Same, under a default-off switch | Off unless set to true: {why} |
| A4 | Same, loading / failed | Loading the switches… · The switches couldn't be loaded. Reload the page. If it keeps failing, the backend may be down. |

## C. Go-live and access (builders; admin screens are English only)

| # | Where | Text |
|---|---|---|
| C-1 | A change waiting on a live bot: toast, History, change cards (TA-4) | Not published yet. *(was "Waiting to go live.")* |
| C-2 | Share → Who can use it, the public choice | Anyone with the link |
| C-3 | Its hint | Anyone who has the link can chat, with no sign-in. |
| C-4 | The confirm before opening the page | Let anyone with the link chat? They won't need to sign in. |
| C-5 / C-6 | Its buttons | Yes, open it · Cancel |

## E. Knowledge (builders)

| # | Where | Text |
|---|---|---|
| E1 | First-win card while a document is read (TA-15) | Still reading: {ready} of {total} passages. These questions use what's ready. *(was "… pages")* |

## F. Money (TA-28)

| # | Where | Text |
|---|---|---|
| F-1 | Staff credits ledger, the labels of its line | Granted · Set aside · Used for building · Held · Free balance |
| F-2 | Staff credits, the Budgets table's headers | Good bot · Set aside · Used · Left |

Causes D and G changed no visible text. (G's "Parts added" message keeps its words and now shows as a confirmation.)

## Questions for Shehbaz

1. **B1:** approve the Marathi drafts for the native-speaker and RX1 review? Who is the native reader (the FX20 A2 one)?
2. **B1, go-live:** should a language with no approved safety texts be off for customers (proposed), or block the whole bot? Today it goes live with English safety texts. Kannada, Tamil, Telugu and Bengali bots would also be affected: on their next publish, those languages go off until their texts are approved.
3. **B2:** approve the chip, hand-back and follow-up texts?
4. **TA-17:** suggested questions per language, written by the builder (proposed), or leave them as they are?
5. **C, E, F:** approve the texts above?

**Answers (Shehbaz, 23 Dec): everything as recommended.**

1. B1: approved for the native-speaker and RX1 review. Marathi stays in `PENDING_SAFETY_LANGUAGES` until both pass; nothing in B1 reaches a visitor before then.
2. A language with no approved safety texts is off for customers; the rest of the bot goes live.
3. B2: approved (chip, hand-back lines B2.2 and B2.3, follow-up B2.4, field label B2.5).
4. TA-17: suggested questions per language, written by the builder, never translated. After a language chip the page shows only the questions in that language.
5. C, E and F: approved.
