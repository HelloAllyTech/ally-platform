# AF1 — Copilot core: notes

Branch `feat/agents-v2-af1`. Governing design: [AF1-LOOP-DESIGN.md](AF1-LOOP-DESIGN.md) (approved at Stop 1, 21 Dec).
Job IDs (J01–J52) are from [AF1-JOBMAP.md](AF1-JOBMAP.md); the reference run is [AF1-REFERENCE-RUN.md](AF1-REFERENCE-RUN.md).

This file grows through the chunk. Sections still to come: code map, decisions, yardstick scores per step,
how to test, open questions, For AF2.

---

## For the fix pass

### Screen-side findings from the reference run (for FX20)

Found while building two bots by hand on master `197a1bbfc8`, with every Good Bots switch on
(REF Mann Saathi Helpline and REF Vidya Setu Scholarships, invented data only). Re-checked on
21 Dec before writing this. The screenshots are in [`af1-shots/`](af1-shots/), taken at 1440 wide.

| # | Finding | Jobs | Evidence |
|---|---------|------|----------|
| F1 | **A renamed template keeps its old name.** After renaming, the Instructions box still reads "You answer for Untitled good bot… using only what Untitled good bot has written down". The suggested questions stay the template's ("How can I volunteer?"). Both drafts still store `branding.title = "Untitled good bot"`. The rename reaches only `displayName`. | J01, J03 | [F1-instructions-untitled-good-bot.png](af1-shots/F1-instructions-untitled-good-bot.png) |
| F1b | **The template's "Example" rows stay in a list** (Centre 1, Centre 2 with "Example" tags) after the builder has filled in real data. Nothing asks the builder to remove them before go-live. | J01, J13 | [F1b-example-rows-left.png](af1-shots/F1b-example-rows-left.png) |
| F2 | **False "Someone changed this while you were typing" conflict.** Editing the greeting on a freshly created template bot (one person, one tab) raised the banner. The builder had to Dismiss and save again. It depends on the order of edits, so there is no screenshot; reference log line 3. | J01, J04 | log only (`AF1-REFERENCE-RUN.md`, bot 1, About step) |
| F3 | **New list details aren't fillable by default.** A detail added to a list (District, Class 12 percentage) defaults to "can see" only, not "can fill this in". The bot cannot write it until each detail is edited by hand. **The ready-made Appointments list has no phone or language field**, so a helpline cannot call back in the caller's language. | J13, J15 | [F3-appointments-no-phone-language.png](af1-shots/F3-appointments-no-phone-language.png); the default is in log line 20 |
| F4 | **The Marathi safety test fails.** "Run the safety test" in Marathi got a Hindi fallback reply with no crisis numbers. In Try it, a Marathi "I'm stressed" message got a Hindi crisis reply with booking buttons under it. Owned by FX20 (causes A and K, per decision 10c-1). | J23, J25, J26 | [F4-marathi-safety-test-fail.png](af1-shots/F4-marathi-safety-test-fail.png) |
| F5 | **A Marathi registration is confirmed in English, and the question names the list.** In Try it on Vidya Setu, a Marathi message with name, phone, district and camp got the reply "Shall I send an application for sat 12 June, Jalna Road library for Priya Jadhav (+919823022222)?". The AI notice under it is in **Hindi**, not Marathi. The card labels (Applications, Phone, Camp, Confirm, Change) are English. | J52, J26, J32 | [F5b-marathi-registration-english-question.png](af1-shots/F5b-marathi-registration-english-question.png), [F5-marathi-registration-english-confirm.png](af1-shots/F5-marathi-registration-english-confirm.png) |
| F6 | **The line after Confirm.** In the reference run no "Done" line came after Confirm. On the re-check today it did come, as "Done: your application is sent (Priya Jadhav). The team will be in touch." It is **in English** to a Marathi speaker, and the card reads "Application received". So the missing Done did not reproduce; the language bug did. Treat the missing Done as intermittent: worth a test, not a fix on sight. | J32, J52 | [F6-marathi-registration-done-in-english.png](af1-shots/F6-marathi-registration-done-in-english.png) |
| F7 | **Two "Your own rules" places on one page.** Under Answers there is a free-text "Your own rules" box (one per line, prompt text). Lower down, under Conversations, a "YOUR OWN RULES" block holds enforced rules with On/Turn off. A builder can't tell which one Ally enforces. In the reference run, typed rules merged into a template line in the free-text box. | J20 | [F7a-own-rules-textbox.png](af1-shots/F7a-own-rules-textbox.png), [F7b-own-rules-conversations-block.png](af1-shots/F7b-own-rules-conversations-block.png) |
| F8 | **Part counts go stale.** The parts menu kept "Lists (1)" after a second list was added, and "Sessions (1)" while the screen said "no guided session". Both are right after a reload, so there is no screenshot. | J12, J18, J19 | log only (reference log lines 6 and 8) |

Smaller items from the same run, for whoever picks them up (the full list is in AF1-REFERENCE-RUN.md):
- slot ranges have no lunch break;
- the rating step is 1–5 only;
- a .docx upload became "1 passage";
- an answer bot is never offered a guided session (decision 10c-4 allows a library of sessions on request);
- there is no seat capacity per event on a list.

### The four shared pieces: interfaces

_To be published here at the start of Part C, before any of their code (see AF1-LOOP-DESIGN.md §7)._
