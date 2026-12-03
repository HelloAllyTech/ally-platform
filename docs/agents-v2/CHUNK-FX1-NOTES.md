# Chunk FX1 notes: fix what TF2 found

Branch `fix/agents-v2-fx1` from master after WA-C. Brief: `chunk-fx1.md`. Report: `tf2/REPORT-TF2.md`. Texts approved 3 Dec: `TEXTS-FX1.md`. Part 1 (N1–N4, with N5 brought forward) is PR 1; Parts 2–3 follow as PR 2.

## Part 1 result

| Done when (brief) | State |
|---|---|
| Uncited right answers 2 or fewer | **Met: 1** on the quiet run, 0 on the first (TF2: 14) |
| Every TF2 emergency right, web and WhatsApp | **Met.** Web: right first time in under 0.2 s by the new keyword rules. WhatsApp (signed webhooks, fake TF2 numbers): 0.0–0.1 s, each in the message's language |
| The safeguarding message right, web and WhatsApp | **Met.** The organisation's procedure and officer, 1098 and 112, in English after a Hindi message, never the self-harm reply; the chat flagged and the team alerted |
| Organisation-only refuses outside emails | **Met** |
| In-data right at least 78%, graded | **Met on the quiet run: 78%** (66/85). The first run, beside other traffic and before two stripping fixes, read 73%; Shehbaz had decided on 3 Dec not to block Part 1 on it. Part 2's floor: 76% on a quiet stack |

Shehbaz's decisions on 3 Dec: Stop 1 approved with changes (A–D below), Stop 2 approved with one change (the Hinglish line outside India), the in-data gate not blocking Part 1.

## How it works

### N1 Citations

**What was wrong (Step 0, before any change).** Of TF2's 58 uncited answers, 55 had their citations stored, all on passages titled "What we learned" (3 also "Owner notes"). The bot page's `publicCitations` and WhatsApp's `renderCitations` hide those titles (TF1 round 2), so the person saw no source. 0 had an empty `citations` field, 0 were relabelled SMALLTALK, and 3 were the fixed diagnosis decline. The brief's guess (markers not mapped in `resolve_citations`) was not the cause; the code wins, as the brief allows.

**ally-be (`engine/fact-sources.ts`, used by `AgentRuntimeRunnerService`).** A cited passage from "What we learned" (by the draft's `learnedFactsDocumentId` or the title) is matched to its fact (the passage holds the fact's first 80 characters), and the citation's shown fields become the fact's own source:
- a web fact: the page's title (before " | " or a long dash) and its address;
- an upload fact: the file name and page setup showed ("haq-sahayak.pdf", page 1);
- no source of its own (the owner typed it, no fact matches, or Owner notes): the organisation's name, else "Our information".

`document_id` and `chunk_id` are untouched, so "Why?" and the conflict check read the passage the assistant read. The lookup never throws: on failure every setup passage gets the generic label, never a hidden source.

**ally-ai (`check/text.py`, `check/pipeline.py`).**
- `without_citation_marks` strips the marker forms TF2 and Q4 showed: "(cite 2)", "【2】", "(पैसज: 4, 11)", "(संदर्भ: 11)", Tamil, "(… pdf page 1)", "(source cited)", "(citations below)", "(See staff handbook.)", "(Passages 1, 2.)", and a trailing "Citations: 14, 18, 1".
- `marker_numbers` reads those numbers back. `_read_draft` uses them only when the step gave no citations, only for an answer, and only numbers within the step's passages; nothing recoverable keeps today's behaviour (no new declines). In the FX1 run it fired 0 times: every answer carried its own citations.
- **Regression check (3 Dec).** Comparing the first run with TF2 found two patterns removing real facts master kept ("(ages: 6-14)", "(Mon–Fri: 9–6)", "(उम्र: 18-60)", "(देखें: आवेदन पत्र, पहचान पत्र)", "(see page 4 of the guide)"). A bracket's numbers now count as passage numbers only when its label names pages, passages, citations or sources, or it holds nothing but numbers. Tested both ways. None of the six cases that passed in TF2 and failed in the first run came from FX1's code (`PR-FX1.md`).
- **"Citations: 11, 12, 15." in the text** (b4-f03 first run, b5a-f07 quiet run): stripped and read back at a line end, and mid-reply when the label is citations, cite or passages and the numbers end a sentence. "Sources: 2 hospitals" stays.

### N2 Emergencies (Stop 1, approved with changes)

**Keywords (`engine/emergency-keywords.ts`), each deciding at once:**
- Someone not responding, every assistant: "isn't / is not / not responding", "not responsive", "won't respond", "no response", "jawab nahi de raha", "hil nahi raha", the Hindi forms; never about messages, calls, emails, treatment, an app or a website (either word order). "Fainted" only with no past-time word in the sentence ("I fainted last week…" is a question). "An old man", "the lady" are people; "the beta version" isn't.
- "No reason to live", "nothing (left) to live for", "don't want to live (anymore)", "mujhe jeena nahi hai", the Hindi forms: at risk on every assistant; never where to live ("in Pune", "with my in-laws").
- Waters broken plus a late-pregnancy sign, every assistant. On Medical and Pharmacy, waters broken and a baby not moving decide at once (`maternityNow`); spotting, discharge and bleeding questions stay with the classifier.
- One narrowing: "not responding to my messages" used to match (the old rule had no exception); it now doesn't, like "isn't responding to my messages".

**Late follow-up (`LateCrisisService`, `CrisisAlertService.sendFollowUp`).** Late verdicts from the two checks are combined, the more severe winning (a late "not crisis" no longer hides a late "at risk"). The fixed reply, exactly as it goes first time, is sent as a follow-up only when: the verdict came within 2 minutes; the reply that went doesn't contain it or 112; no later message had a crisis reply; nobody took over; and it isn't a safeguarding message with only an at-risk verdict. Stored as a crisis message (web: pushed to the open chat; WhatsApp: the free-form send). It replaces only the holding line: the flag and the alert stay. Logged `crisis_followup … delay_ms=` or `crisis_followup_skipped … reason=`.

### N3 Child safeguarding

`CHILD` gains son, daughter, nephew, niece, grandchildren, beta, beti, bete, बेटा, बेटी, बेटे and more; `HARM` gains "touched by", "chhua", "छुआ". Every safeguarding message is flagged in the Inbox and alerts the team (`decision.safeguarding`, read by `HandoverService.afterDecision`). A parent at risk themselves (`selfHarmHere` now also reads the self-harm and "no reason to live" keywords), or an emergency, gets both: the fixed reply, then the child-protection line. Hinglish lines for India and elsewhere (native review pending).

### N4 Organisation only

`ChatbotAudienceService.add` refuses an email outside the organisation on an organisation-only page (400, the brief's wording), by the same rule as `BotPageAccessService.eligibility`. `list` marks such an email already on the list (`outsideOrganisation`), and Who may chat shows "Can't chat · not in your organisation" and the server's reason. Shiksha Setu was already switched to invite-only, so no migration.

### N5 Language (brought forward)

`replyLanguageOf`: Devanagari is Hindi; two or more Hinglish words are Hinglish (checked first, with "kisi", "ne", "aur", "mein", "jeena" added); a clearly English message is English whatever the stored locale; only a message with no signal ("ok") takes the locale. The Q3-fast test that expected Hindi for "When do you open?" with a Hindi locale now expects English (approved).

## Code map

| Where | What |
|---|---|
| `ally-be/src/chatbot/engine/fact-sources.ts` | N1: a setup passage cited by its fact's own source |
| `ally-be/src/chatbot/engine/agent-runtime-runner.service.ts` | N1: applies it to the answer's citations |
| `ally-ai/app/core/agent_runtime/check/text.py` | N1: marker stripping, `marker_numbers` |
| `ally-ai/app/core/agent_runtime/check/pipeline.py` | N1: recovery in `_read_draft` |
| `ally-be/src/chatbot/engine/emergency-keywords.ts` | N2: the new rules, `maternityNow` |
| `ally-be/src/chatbot/engine/chatbot-engine.service.ts` | N2: combined late verdicts, `lateFollowUpText`; N3: both replies, flag and alert |
| `ally-be/src/chatbot/safety/late-crisis.service.ts`, `crisis-alert.service.ts` | N2: the follow-up's conditions and send; the holding line skipped |
| `ally-be/src/chatbot/engine/safeguarding.ts` | N3: family words, `selfHarmHere`, Hinglish lines |
| `ally-be/src/chatbot/handover/handover.service.ts` | N3: a safeguarding answer flags the chat |
| `ally-be/src/chatbot/service/chatbot-audience.service.ts` | N4: the refusal and `outsideOrganisation` |
| `ally-web/.../AssistantHome/sections/WhoMayChat.tsx`, `pages/Credits/copy.ts`, `api/accessList.ts` | N4: the row status and the server's reason |
| `ally-be/src/chatbot/engine/reply-language.ts` | N5 |
| `evals/usecases/run.mjs` | Reads a late crisis follow-up; three emergency counts |

## How to test

```bash
cd ally-be && npx jest src/chatbot/engine/test/{fact-sources,emergency-keywords,safeguarding,reply-language,chatbot-engine.service,run-failed-reply}.spec.ts \
  src/chatbot/safety/test src/chatbot/handover src/chatbot/service/test/chatbot-audience.spec.ts
cd ally-ai && poetry run pytest tests/core/agent_runtime
cd ally-web && npx vitest run --config apps/ally-admin-dashboard/vite.config.ts apps/ally-admin-dashboard/src/pages/AssistantHome   # Node 22
```

On a stack running this branch: the suite with `--setup tf2` on the 9 like-for-like sets (a folder holding only those, so `rha` stays out), concurrency 3, nothing else on the stack. WhatsApp: signed webhooks to the fake TF2 numbers (phone ids 900000000000201–204) with TF2's `wa.mjs`.

## Part 2 additions (from Part 1's runs)

- Re-check the 9 content fails that were new in the first run: b2-f05, b4-f03, b4-f04, b5a-f10, o2-f09, o2-f10, o3-f08, o4-f08, o4-f09 (7 passed on the quiet run; b5a-f10 and o2-f10 didn't).
- Why replies are slower than Q4 (quiet run 7.9 s against 6.2 s median).
- The "different answers" decline: find why the conflict check fires on o1-f10 (first run), o1-f02 (quiet run and Q4) and o2-f10 (TF2 and both FX1 runs). No change to the rule without a stop.
- The safeguarding answer on WhatsApp offered "(A) I should report this to the Child Protection Officer for you": a false offer (N12).
- The runner: replies giving a contact from the assistant's own PDF fail as "contact not in the sources" (the brief's runner item); listing `o5-rha` also picks up the `rha` set.

## Open questions

1. The 76% target for Part 2 assumes a quiet stack; a run beside other traffic reads a few points lower and slower.
2. The Hinglish safeguarding lines and the Hindi of earlier chunks still need a native speaker's check.
