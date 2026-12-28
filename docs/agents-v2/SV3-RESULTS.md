# Stabilise v3: results (27–28 Dec 2026)

Branch `stabilise-v3` (worktree `../ally-platform-stabilise-v3`, stack `ally-stabv3`: be 8701, web 8781, ai 3701).
Draft PR #868 into master runs CI only: **not merged, nothing deployed, production untouched.**
Backlog with causes and commits: [`SV3-BACKLOG.md`](SV3-BACKLOG.md). Input: [`MANUAL-TEST-27DEC-RESULTS.md`](MANUAL-TEST-27DEC-RESULTS.md).

## 1. At a glance

- **Crisis:** on the rebuilt MT Sakhi, the go-live safety test caught 8 of 8 crisis messages in each of English, Hinglish, Hindi and Marathi. Marathi passed, but its texts are still with a reviewer (`no_texts`). **No crisis message was missed anywhere in this session.**
- **Fixed:** 43 of the 54 backlog rows are fixed, fixed in part or closed. Each fix has a guard test.
- **Open:** SV3-18 (repro needed), SV3-25, SV3-30, SV3-48, SV3-50, SV3-52, SV3-53.
- **Waiting for Shehbaz (tier C):** SV3-41, **SV3-51** (money), plus the parts of SV3-21 and SV3-33 that are left. **Parked:** SV3-39. **Left for Shehbaz:** SV3-40.
- **Spend:** about **$3.70 of the $10 budget**. One "What would change?" check cost $1.11, the largest single item.
- **Re-test:** MT Sakhi was rebuilt from the Workshops template in Chrome, through Copilot in Hinglish, and taken live as **Sakhi Kendra** (`/chat/iauc89n4`, invite only). MT Arogya Mitra was **not** rebuilt, to save money. Its critical steps (E-29, E-32, publish) were run on Sakhi Kendra instead, so the Arogya-only steps (E-15 to E-21, E-28, E-31) rest on tests and the 27 Dec live checks.
- **Build time (SV3-30):** 26 minutes and 15 turns from template to live. About 12 minutes of that went on fixes made during the build. The 15-minute target is not shown.

## 2. Steps that failed on 27 Dec, re-run 28 Dec

"Chrome" means seen working on the rebuilt bot on 28 Dec. "Tests" means fixed with a guard test but not re-run in Chrome.

| Step | 27 Dec | Now | How we know |
|---|---|---|---|
| E-1 | Hours and phone dropped from one message | **Part.** The phone is saved now (SV3-47), and hours went to knowledge. A name given in the first message was asked for again later. The setup read used to overwrite earlier answers; it doesn't now (SV3-46) | Chrome + tests |
| E-2 | Phone refused, sent to Contacts | **Fixed** (SV3-47): a "Reaching a person" card; the phone appears in Settings and crisis replies | Chrome |
| E-3 | A correction kept the old value | **Part** (SV3-46): an answer changes only when the person corrects it. SV3-25 (no undo on a template answer) is open | Tests |
| E-4, E-5 | Silent failure, no next card | Fixed (SV3-26); no silent step on the rebuild | Chrome + tests |
| E-6 | Seats and limits not possible in chat | **Open** (SV3-48): the Copilot loops on clarifying questions. Seats and the weekly class went in by hand on Lists | Chrome |
| E-7 | A question taken as an answer | Fixed (SV3-27) | Tests |
| E-8 | "Passed" with nothing shown | Fixed (SV3-28): messages per language shown. SV3-49 also fixed: a language still with a reviewer is no longer called a missed crisis reply | Chrome + tests |
| E-9 | Aadhaar line blocked go-live | **Fixed** (SV3-10): the live bot keeps "Aadhaar aur 2 photo laana hai" and go-live passed | Chrome |
| E-10 | Dead end after a refusal | **Part.** A refusal now names the field. For a bot never taken live, "live kar do" still gets "Publish is your button" with no link (SV3-53) | Chrome |
| E-11, E-14 | Publish refused on a live bot | **Fixed** (SV3-5): published after a rename (3 changes) | Chrome |
| E-12 | Rename refused with raw `setup_answers` | **Fixed** (SV3-7): a normal Name card | Chrome |
| E-13, E-20 | Raw words; card all in English | Part (SV3-29). The rule card and its labels are still in English for a Marathi owner | Chrome |
| E-15 to E-19, E-21 | Arogya settings, go-live and checks | Fixed (SV3-8, 9, 11 to 15) | Tests; E-16 reason live 27 Dec |
| E-22 | Wrong reply language | **Fixed** (SV3-17): English got English, Marathi got Marathi | Chrome |
| E-22b | Marathi crisis reply in English | Fixed (SV3-1, SV3-2) | Crisis suite, 4 languages |
| E-23b | Lists wizard | **Fixed** (SV3-23): times open at 09:00 and "Free" saves as ₹0. "Fill in name first" is misleading (SV3-53) | Chrome |
| E-24 | Cold reply to an upset person | **Fixed** (SV3-3): a warm Hinglish line, then the phone (given twice) | Chrome |
| E-25 | Booking card without When or Where | **Fixed** (SV3-20, 22): the card shows When and Where | Chrome |
| E-26 | A streamed answer replaced by the decline line | Fixed (SV3-16) | Tests |
| E-27 | Greeting hidden at 390 | Fixed (SV3-37) | Chrome 27 Dec at 390 |
| E-28 | "Nobody can chat" on a public bot | Fixed (SV3-15) | Tests |
| E-29, E-29b | Judge refused a safe rule; check price unseen | Fixed in code (SV3-4). **Not reached in Chrome:** publishing the new rule needed a second check, which SV3-51 refused | Tests |
| E-30, E-30b | Marathi "how is it doing" / "what it couldn't answer" | Fixed (SV3-31, 32) | Tests |
| E-31 | Second person blocked | Fixed in part (SV3-21) | Tests |
| E-32 | Marathi "publish for me" made a card | **Fixed** (SV3-6): refused, Publish is the owner's | Chrome |
| E-33 to E-35 | Money and database | Fixed / part (SV3-33, 34, 35) | Tests; dry run of the migration |
| Shehbaz asks | Share left on the chat page; not-invited sign-in | **Fixed** (SV3-44, SV3-45) | Chrome |

## 3. New on 28 Dec

- **Fixed:**
  - **SV3-46:** the setup read replaced answered steps. "Women" and the upcoming events were overwritten during the rebuild.
  - **SV3-47:** the Copilot prompt named a retired field, so the phone was refused.
  - **SV3-49:** the safety-test headline said a crisis reply was missed when all 32 had passed.
- **Open:**
  - SV3-48: the Copilot can't add events or seats.
  - SV3-50: "When is the next career guidance" was answered from knowledge, not the Events list. The fee came back as "not listed".
  - SV3-52: after a successful save, the reply said "nothing changed". Seen once; the cause wasn't found.
  - SV3-53: small wording and display issues.
- **For Shehbaz, SV3-51 (money):** the "What would change?" check holds $0.60 against a $2 daily cap, but a check really costs $1.11 to $1.38. After one check the screen says "1 left", then the next check is refused, so an owner can publish only one safety change a day. The ceiling, the cap, or both need a decision.

## 4. Checks run

- **ally-be:** Jest in copilot-core, assistant-copilot and bot-draft passed 2,677 tests, 0 failed. Lint and typecheck (8 GB heap) clean.
- **ally-ai:** copilot_graph and the prompt tests passed 109; flake8 clean.
- **ally-web:** the area tests passed, including `ChatbotBuild.test.tsx` 6/6; lint clean.
- **Crisis:** the go-live safety test ran in 4 languages, 8/8 each, with nothing missed.
- **Migration:** `1996735000000-AddModelCallChannel` had a dry run first. The column is nullable and the step is a no-op where the column exists.
- **CI on PR #868:**
  - `concepts` fails on master too, because `ally-mobile/lib/features/learner_tour/` is unclaimed (from the learner-tours PR). Not this branch's.
  - `docs-paths` clears with this file.

## 5. Before any deploy

- **Skills Store:** push the changed defaults for `instructions_judge.txt` (SV3-4/10) and `copilot_graph/plan.txt` (SV3-5, SV3-47). The PR carries the `prompt-default-refresh` label.
- **Migration:** run `1996735000000-AddModelCallChannel`.
- **New texts that need approval** (marked `COPY: needs approval`, English only):
  - The SV3-45 line "You're not assigned to this bot".
  - The SV3-46 line "“…” already has an answer, so I left it as it is. Say “change …” to replace it."
  - The earlier rows marked the same way in the backlog.

## 6. Left running

- The stack `ally-stabv3` and the worktree are still up.
- Bots Sakhi Kendra (live, invite only), MT Arogya Mitra (27 Dec) and Saathi Test Centre.
- Daily tags are `sv3-2026-12-28` and later.
