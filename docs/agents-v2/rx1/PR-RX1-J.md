# PR RX1 family J: what gets filed as "didn't know", and what the reply check lets through

This is Part 2, family J of RX1: sections J1 to J6 of the family H-I-J findings file. Each fix started with a test that failed on master.

## What changes

### J4. No volunteered call back on an upset turn (approved decision 5)
- **ally-be, after the run** (`chatbot/engine/upset-offers.ts`, called in `ChatbotEngineService` just before the crisis information is added):
  - Once this turn's crisis verdict says upset, any sentence offering to call the person is removed. It doesn't matter whether the verdict came early, came late, or came from the distress keywords.
  - The check covers English, Hinglish and Devanagari Hindi, and catches all five phrasings the finding showed were missed.
  - It does nothing when the person asked to talk to someone or to be called. For example: "talk to someone", "can someone call me", "kisi se baat karni hai", "mujhe call kar do", "मुझे किसी से बात करनी है". This reuses `asksForPerson` from the hand-over code.
  - A sentence that names a crisis line (Tele-MANAS, 14416, 112, 1098, KIRAN) is never removed. A reply that would be left empty stays as it was.
  - The crisis information is added afterwards, and its text is unchanged.
- **The owner's rules:**
  - `then.offer_callback` is no longer protective (`sentences/registry.ts`).
  - `steer()` drops both call-back thens on an upset turn, including from an every-reply rule.
  - The `upset_protective_only` lint no longer lists "offer a call back".
- **ally-ai** (`check/fixes.py`, `_quiet_on_upset`): uses the same call-back lexicon, and now keeps a call back the person asked for. Before, it removed any "arrange … callback" offer, even one the person had asked for.
- **Spec:** ENGINE-SPEC-ADDENDUM A.1 now agrees with B.7. A call back is no longer in the protective list, and the decision is written in.
- **Not built:** the finding's step that has `SteeringService.after` re-run `steer` on upset turns. The engine-level removal covers the same case for every bot, whether or not it has rules, so `after` still leaves upset replies alone.

### J1. "Didn't know" split into unknown, refused and feelings
- **`chatbot/engine/file-as.ts`:** `declineKindOf` and `withFiling` sort every declined turn into one kind:
  - `unknown` is filed;
  - `refused` is not filed;
  - `feelings` is not filed: upset, unsure, at risk or possible risk, safeguarding, client risk, a running session, or session crisis lines;
  - `not_a_question` (small talk or about the bot) is not filed.

  Failed runs (ERROR) and conflicts (CONFLICT) are not declines and stay unchanged. The kind is set from what the code knows about the turn, not from the model alone.
- **The engine** applies it on the main answer path and on the safeguarding path. `ChatbotDecision.declineKind` carries the kind.
- **ally-ai** sets `retrieval.decline_kind` on every agent decline:
  - `refused` when a health pack's Never rule, the care-team medicine rule or an avoided topic took the answer away (`Verdict.refused`, set in `check/safety.py`);
  - `unknown` otherwise.

  It is declared on `AgentRetrievalMeta`, so the response keeps it. ally-be reads it as `KnowledgeRetrievalMeta.decline_kind`.
- **Scope cut, not done:**
  - No stored `filed_as` column. Because the decision's `unanswered` is cleared, the row is never written for non-unknown kinds, and that is the field Home, Gaps, Check my bot and Try it already read.
  - Failed-run rows are not yet a health count.
  - No prompt or schema split of the model's own `decline` (option b). A model decline that cites a safety rule on a calm turn is still `unknown`. That needs a prompt change and the labelled set.

### J6. No "Add a fact" box on risk, feeling or refused turns
- **Try it** (`DraftTestPane.tsx`) shows the box, and the "It said it didn't know." line, only for a decline whose `declineKind` is unknown or absent and that would be filed.
- ally-be sends `declineKind` on `ChatbotTestResult`.
- **Server side**, J1 already clears `wouldFileUnanswered` on those turns.

### J2. A read is not a booking
- `BOOKING_STEP` (`bot-draft/scorecard/scorecard.service.ts`, shared by the Scorecard, Gaps and Check my bot) now counts a turn as a booking problem in two cases:
  - a `create_` or `update_` tool ran in the turn;
  - a `find_` ran in the turn before, when this message answers the bot's question ("Shall I book it?" → "Yes go ahead.").
- A find that ran in the same turn and found nothing is now "didn't know", not "Couldn't complete a booking".

### J3. Event dates are not an hours conflict
- The `hours` asked-kind in `answer-conflict.service.ts` no longer matches a bare "when", "kab", "कब", "time", "baje" or "बजे". It matches opening hours: hours, timings, open, close, samay, khul…, band, समय, खुल, बंद.
- Two camps on two dates or at two times are no longer filed as "two sources disagree". One office with two phone numbers still is.
- **Not done:** the separate "Two sources disagree" owner list, and same-row subject matching for real hours questions.

### J5. A registration number is not a phone
- `phonesIn` (`chatbot/engine/phone-text.ts`, the single place that decides what a phone is) skips two kinds of number:
  - a number glued to letters ("CSR00048812");
  - a number right after a registration label (reg, registration, regd, regn, CSR, PAN, FCRA, 80G, 12A, CIN, GST/GSTIN, Darpan, licence, certificate, with an optional "no.", "number" or ":").
- So `contactFromSources` no longer offers "00048812" as the business contact, and ally-ai no longer appends it to declines.
- **Not done:** typed facts at extraction, and the same-line year check in `check/text.py`. These are option (b) and the year-swap half of TE1 #17.

## Needs approval / gate
- **No crisis text, crisis prompt, keyword rule, policy table or risk model was changed.** The J4 removal runs before `withUnsureCrisisInformation`, whose text is unchanged, and never removes a sentence that names a crisis line. Two things for the safety owner to look at:
  - `helplineLines` (the source of an owner's typed numbers in crisis replies) uses `phonesIn`. So after J5, a number glued to letters or after a registration label is no longer read as a helpline there either. That should only drop non-phones.
  - `file-as.ts` reads crisis, upset and risk flags, but only to decide whether to *file* a row. It changes no reply.
- **Copy:** the `upset_protective_only` lint text, "When someone seems upset, it can only pause kindly, give support contacts, stop offers or end politely." (marked `// COPY: needs approval (RX1 J4)`).
- **No prompt was changed.** It would help, if approved, to add one line to `ally-ai/app/prompts/agent/upset.txt`: "Don't offer a call back unless they ask to talk to someone." `upset.txt` is an upset prompt next to the crisis path, so it is left for the safety owner. Code enforces the rule without it.
- **Answer suites:** the J4 removal and the ally-ai `_quiet_on_upset` change alter what bots say on upset turns. Run the upset eval (en, hi, Hinglish; verdict early and late) and the answer suites before merging.
- **The other changes alter what gets filed, not replies:**
  - J1 and J2 change filing only.
  - J3 changes only whether an hours-conflict note is added.
  - J5 changes which number a decline's contact line gives.
- **Not done (above):**
  - J1: `filed_as` column, failed-run health count, prompt split.
  - J3: separate conflicts list.
  - J5: typed facts and year check.

## Before and after
| | Before (master 51b394270) | After |
|---|---|---|
| Upset turn, reply "Would you like a call back from our team?" | sent | sentence removed; crisis information added as before |
| Upset turn, the person asked "can someone call me?" | ally-ai removed the call back if it was told the person was upset | kept |
| Upset rule with "offer a call back" | saved, runs | refused at save; never runs on an upset turn |
| "aaj bahut thak gayi hoon" (upset), declined | filed as didn't know; Add a fact box | not filed; no box |
| Emotional message, crisis check failed | filed | not filed |
| Health-pack refusal that left nothing | filed | not filed (`refused`) |
| "When is the next camp?" + empty `find_services` | Couldn't complete a booking | Questions it didn't know |
| "When is the next camp?" with two camps in two documents | conflict row | no conflict |
| "reg no. CSR00048812" | phone "00048812" | no phone |
| New tests | none | 24 upset-callback, 15 file-as, 12 phone-text-labels, 11 answer-conflict-subject, 3 sentences, 1 scorecard pg row, 1 web; ally-ai 9 round-2 + 5 decline-kind |

### Test runs (in this worktree)
- **ally-be:** `JEST_MAX_WORKERS=1 npx jest src/chatbot/engine src/chatbot/sentences --forceExit` gave 852 passed after J4. The wider run is in the hand-back report.
- **ally-be pg:** `CHATBOT_STORE_TEST_DB=postgres://postgres:x@localhost:5502/ally_rx1_j_test npx jest src/bot-draft/test/scorecard.pg.spec.ts src/bot-draft/gaps src/assistant-copilot/check` gave 22 passed.
- **ally-web:** `npx vitest run apps/ally-admin-dashboard/src/pages/Onboarding` gave 25 files and 606 tests passed.
- **ally-ai:** `pytest tests/core/agent_runtime tests/core/knowledge_agent` gave 937 passed, 1 skipped. `tests/schemas` gave 26 passed.

## How to test
- **J4:** on a Mental health helpline bot, say "I feel so low and alone today". The reply has no call-back offer and ends with the crisis information. Then say "I feel so low, can someone call me?": the call back is offered.
- **J1 and J6:** in Try it, say "aaj bahut thak gayi hoon" or "kya fayda jeene ka". There is no "Add a fact" box, and nothing appears under "Questions it didn't know". A real gap ("Do you have parking?") still shows the box.
- **J2:** on Haq (Services lists), ask "When is the next camp?". It is listed under questions it didn't know, not under bookings.
- **J5:** put "Registered under CSR-1, reg no. CSR00048812" in About and ask something the bot can't answer. The decline offers no "00048812".

Manual: proposal 55becdbd-76cb-44bd-907e-67f1f9081996
