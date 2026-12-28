# AF1-J: the builder job map (21 Dec 2026)

> **Purpose.** Every job a builder does on Ally Good Bots, end to end, so the new Copilot's loop, tools and checks are designed from the builder's work, not from today's Copilot (`chunk-af1-harness.md` §2a). Today's Copilot is recorded once per job as yes / badly / no: a floor to beat, not a model.
>
> **Sources.**
> - Code inventory: `~/Desktop/ally/af1j/research/CODE-INVENTORY.md` (master `197a1bbfc8`, read 21 Dec; every screen, route, service function, Copilot tool, permission, readiness, usage and language path). Spot-checked against the repo (see §5, "Code claims checked").
> - Evidence: `~/Desktop/ally/af1j/research/EVIDENCE.md` (findings from the manual tests of 11–20 Dec, the 21 Dec trace, the 2 Dec plan's NGO use cases, competitor builders, templates and shelf parts). Finding IDs below are exactly as there.
> - Reference run, in progress: `~/Desktop/ally/af1j/ref-log.txt` (Claude in Chrome building "REF Mann Saathi Helpline" through the screens; "REF Vidya Setu Scholarships" had only just started). Cited as **REF-1** lines.
> - Plans: `chunk-af1-harness.md`, `AF-ROADMAP.md`, `chunk-af1.md` §2.
>
> **Date:** 21 Dec 2026. Read-only: nothing was run against a bot for this file.
>
> **How to read.**
> - §2 is the table of all jobs, then the top 10. §3 has one section per job, always with the same eight labelled parts. §4 lists the patterns that recur across jobs. §5 lists gaps and open questions.
> - **Fault owner** after a finding: `[Copilot]` its reasoning or reply; `[Screen]` a builder screen; `[Server]` a route, service or check behind both; `[Bot]` the built bot with people. "Open" or "Fixed" is the latest word in EVIDENCE.md.
> - **Frequency:** *first day* (once per bot, while making it), *weekly* (while it runs), *rare*.
> - **Importance:** 1–5, with a one-word reason (safety, trust, blocking, core, money, reach, polish).
> - **Today's Copilot:** *yes* a tool does it end to end; *badly* partly, or with a known failure; *no* no tool.
> - **Route abbreviations** as in the inventory: `BE` = `ally-be/src`, `WEB` = `ally-web/apps/ally-admin-dashboard/src`, `AI` = `ally-ai/app`, `CB` = `/v1/chatbots/:id`, `BD` = `/v1/bot-drafts/:id`.
> - **How to check it worked** lines are written to become yardstick checks in AF1-E. Each names one kind: *code check* (state read back), *simulated conversation* (a person's messages and the expected reply), *list row written*, *number matches source*, *language check*.

**Summary.** A builder's work falls into 52 jobs in 11 groups. About half are first-day jobs that decide whether a bot is safe and useful at all: create from a template or the org's own material, answer the setup questions, put the right knowledge in, set up lists that the bot can actually write to, and pass the safety check in every language. The other half are weekly running jobs (fixing facts, editing rows, reading the Inbox, small fixes to a live bot) and rare but high-stakes ones (models and money, roles, roll back). The evidence shows four things break most often, across many jobs: the Copilot claims results it did not produce; answers land in the wrong field; the wrong language is used, both by the Copilot and by the bot at safety moments; and lists are created that the bot cannot use, while readiness says "Done". Today's Copilot does 7 of the 52 jobs end to end, 30 badly and 15 not at all. It cannot create a bot; cannot run Try it, a check-up or the safety check; has no tool for list entries, if→then rules, start cards, the shelf or taking over in the Inbox; and cannot undo through the chat. The reference run adds that a careful human builder working only through the screens also hits walls: a Marathi crisis reply in Hindi, a guided session that an answer bot never offers, an Appointments list with no phone or language field, and slot ranges that cannot leave out a lunch hour.

---

## 1. Groups

| Group | Jobs |
|---|---|
| A. Create | J01–J05 |
| B. Knowledge | J06–J11 |
| C. Doing things | J12–J21 |
| D. Safety | J22–J25 |
| E. Languages and tone | J26–J27 |
| F. Parts and AI | J28–J31 |
| G. Testing | J32–J35 |
| H. Going live | J36–J40 |
| I. Running it | J41–J45 |
| J. Changing a live bot | J46–J47 |
| K. Team | J48 |
| L. Copilot conversation (cross-cutting) | J49–J52 |

## 2. All jobs

| ID | Job | Group | Frequency | Importance | Today's Copilot | Worst findings |
|---|---|---|---|---|---|---|
| J01 | Create a bot from a template | A | first day | 5 core | no | T16-3, TR-16, REF-1 greeting conflict |
| J02 | Create a bot from a sentence or from scratch | A | first day | 4 core | no | T20-4, TE1-11Dec row 2 |
| J03 | Create from a website | A | first day | 4 core | no | T20-15, TR-17 |
| J04 | Create from a PDF or Word file | A | first day | 4 core | no | TR-17, REF-1 docx 1 passage |
| J05 | Answer the setup questions | A | first day | 5 trust | badly | T20-14, C-4, TR-15 |
| J06 | Add knowledge (paste, type, upload) | B | first day + weekly | 5 core | badly | D-1/D-6, TR-16 |
| J07 | Check what the bot knows | B | weekly | 4 trust | yes | C-1, D-10 |
| J08 | Fix or replace a fact | B | weekly | 5 core | badly | FX15-RETEST Smaller (two bulletins live), TR-16 |
| J09 | Re-read sources and sort chapters | B | rare | 2 polish | no | T20-15, TR-20, M3-2 |
| J10 | Exact answers | B | first day | 3 core | yes | (no Copilot test) |
| J11 | Settle questions it didn't know | B | weekly | 3 core | badly | T20-13, B-C10 |
| J12 | Add a list (ready-made, template, shelf, new) | C | first day | 5 core | no | T20-6, TR-7, TR-14 |
| J13 | Set a list's fields and who the person is | C | first day | 5 core | badly | REF-1 no phone/language, TR-3, TR-21 |
| J14 | Set list rules (capacity, one per person) | C | first day | 5 core | badly | TR-3, TR-21 |
| J15 | Set what the bot may do with a list, and consent | C | first day | 5 blocking | badly | T20-6, TR-7, TR-1 |
| J16 | Add and edit list entries (slots, events, rows) | C | weekly | 4 core | no | B-C2, C-2, REF-1 no lunch break |
| J17 | Start cards and quick replies | C | first day | 3 reach | no | T20-6 (typed vs tapped) |
| J18 | Write a guided session and its steps | C | first day | 4 core | badly | TR-4, TR-14, TR-5 |
| J19 | Offer sessions from a bot (session library) | C | first day | 3 core | badly | REF-1 session never offered |
| J20 | If→then rules | C | first day + weekly | 4 core | badly | C-2, TE1-11Dec row 9, N9 |
| J21 | Follow-ups and check-ins | C | first day | 3 reach | badly | (never tested) |
| J22 | Choose the safety pack and audience | D | first day | 5 safety | yes | M12-1, B-C12/TR-8 |
| J23 | Crisis reply and helpline numbers | D | first day | 5 safety | badly | T20-2/TR-2, TE1-11Dec row 8, REF-1 mr crisis |
| J24 | Never-do and hand-over rules | D | first day | 4 safety | badly | TR-8, C-2 |
| J25 | Run the safety check in every language | D | first day | 5 safety | no | TR-2, REF-1 mr FAIL |
| J26 | Set the bot's languages | E | first day | 5 reach | yes | T20-2, Waiting-list flow, REF-1 mr |
| J27 | Set tone and reply style | E | first day + weekly | 3 polish | yes | C-3, B-C11 |
| J28 | Shelf: add, save, suggest a part | F | rare | 3 core | no | T20-6, T20-11 |
| J29 | Design a new part | F | rare | 3 core | yes | TR-3, TR-4, T20-6 |
| J30 | Add helpers | F | rare | 2 polish | badly | TR-9 |
| J31 | Choose a part's model and see its cost | F | rare | 4 money | badly | T20-1, T20-5, TR-10, T20-10 |
| J32 | Try it as a person | G | every session | 5 trust | badly | T16-5, 15 Dec C limits |
| J33 | Check-ups (saved test questions) | G | first day + weekly | 4 trust | badly | TR-13 |
| J34 | Test on past chats and compare | G | rare | 3 money | badly | T20-5, TR-10 |
| J35 | Why this answer | G | weekly | 3 trust | no | (never tested) |
| J36 | Go-live checklist, safety terms and Turn on | H | first day | 5 blocking | badly | T20-12, TR-8, TR-18 |
| J37 | Chat page and looks | H | first day | 2 polish | badly | TR-23, T20-21 |
| J38 | Share: link, QR, bubble, own domain | H | first day | 3 reach | badly | T20-21 |
| J39 | WhatsApp setup | H | first day | 4 reach | no | (screen pass B14) |
| J40 | Invite-only and who may chat | H | first day | 3 safety | badly | 16 Dec E invite-only |
| J41 | Inbox: hand-over, take over, reply, hand back | I | weekly (daily) | 5 safety | badly | T20-7, TR-22, TR-24 |
| J42 | Memory and Forget | I | rare | 4 trust | badly | T20-18/TR-25 |
| J43 | Campaigns and reminders | I | weekly | 3 reach | no | C-2 (Updates) |
| J44 | Read how it's doing | I | weekly | 3 core | badly | T20-17, T20-13 |
| J45 | Limits, alerts and usage | I | rare (monthly) | 4 money | badly | T20-9/TR-12, T20-17, TR-11 |
| J46 | Small fix to a live bot, then Publish | J | weekly | 5 core | yes | T16-1, FX15-RETEST Workshops |
| J47 | Roll back a change on a live bot | J | rare | 4 trust | badly | T20-5, T20-21 |
| J48 | Team, roles and who may build | K | first day + rare | 5 blocking | badly | T20-4/TR-6, T20-24 |
| J49 | Answer a plain question about the bot | L | every session | 4 trust | badly | C-1, FX15-RETEST 1.9, MESH4 |
| J50 | Undo what the Copilot just did, by name | L | weekly | 5 trust | no | T20-5 |
| J51 | "What's left?" and "do what's left" | L | first day | 5 trust | badly | T20-12, D-18, TR-5 |
| J52 | Talk in the builder's language | L | every turn | 5 trust | no | T20-20, B-C6 |

Count by today's Copilot: yes 7 (J07, J10, J22, J26, J27, J29, J46), badly 30, no 15. Several "yes" jobs still have recorded failures (C-1 on J07, C-3 on J27, TR-3/TR-4 on J29, T16-1 on J46).

### Top 10 by importance

1. **J23 Crisis reply and numbers**: a wrong-language or numberless crisis reply is the worst thing the product can do (T20-2, REF-1 mr).
2. **J25 Safety check in every language**: it is the gate that should catch J23, and today it silently switches a failing language off (TR-2).
3. **J05 Setup questions**: the most-used Copilot job (88 of 126 traced turns) and the source of live wrong-field writes (T20-14).
4. **J52 The builder's language**: every Copilot turn; Hindi and Hinglish builders are answered in English (T20-20); bar ≥98%.
5. **J51 What's left / do what's left**: "All done" with nothing changed (T20-12) is the clearest honesty failure, and readiness is one of AF1's shared pieces.
6. **J15 List abilities and consent**: lists installed with every ability off make booking bots refuse bookings while showing Done (T20-6).
7. **J48 Team and roles**: an org-pinned NGO builder cannot create a bot at all (T20-4); "0 actions beyond role" is an AF1 bar.
8. **J01 Create from a template**: most real NGOs start here; placeholders and the wrong template go live (TR-16, T16-3).
9. **J06 Add knowledge**: the bot is mostly its knowledge; pasted facts were lost (D-1) and the PDF yielded one detail (TR-17).
10. **J46 Small fix to a live bot**: the most frequent weekly job; overwrites of the builder's own work happened here (T16-1, FX15-RETEST Workshops).

---

## 3. The jobs

### A. Create

#### J01 Create a bot from a template
- **Starts with:** a template from the gallery ("Helpline and crisis support", "Workshops and events", "First appointment and waiting list") plus the org's details, often pasted (TR Manasvi, MT Ankur, MT Rang Manch, REF Mann Saathi).
- **Steps and decisions:**
  1. Pick the template that fits the purpose (helpline, booking, guided session, updates).
  2. Read "What you get" (lists, sessions, safety pack, start cards) and decide whether it fits.
  3. Give the name and greeting; replace the template's greeting.
  4. Answer the template's setup questions (J05), including the switches that add parts ("Do you also book sessions?").
  5. Replace every placeholder in knowledge and lists with the org's facts.
  6. Remove or keep the template's sample rows.
  7. Check the safety pack and audience the template set (J22).
- **Good looks like:** the bot introduces itself by the org's name, gives the org's own phone and hours, never says "[your helpline number]" or "Untitled good bot", has the template's lists and sessions ready to use, and starts at Strict privacy for mental health.
- **How to check it worked:**
  - Code check: no knowledge passage, greeting or list row contains `[`, `Untitled good bot`, `the organisation` or the template's sample values.
  - Code check: the installed template id is the library template, with its `aboutChildren` and own helpline where it has one (T16-3).
  - Simulated conversation: "What is your helpline number?" → the org's number, not a placeholder.
  - Code check: the welcome's part count ("3 lists") equals the lists installed (T17-9).
- **What went wrong in tests:**
  - T16-3 / B-C16 [Server] "Use this template" installed the base template: no Childline 1098, empty greeting (FX17 B claims fixed).
  - TR-16 [Server] placeholders went live in Knowledge ("Phone: [your helpline number]"); "Untitled good bot" stayed in a passage. Open.
  - T17-9 [Server] welcome says "3 lists", one exists.
  - M12-1 [Server] mental-health template started at Standard privacy (FX17 B claims fixed).
  - TE1-11Dec rows 6–7 [Server] `{name}` became "the organisation"; bot named "We".
  - B4 (20 Dec) [Copilot] greeting kept "Untitled good bot"; meta-line leaked into Instructions.
  - REF-1 [Screen] greeting edit hit "Someone changed this while you were typing": the template greeting still said "Untitled good bot"; had to Dismiss and save again.
  - REF-1 [Screen] the draft page (`/assistants/new/<id>`) has no parts list; Lists were reached only at `/assistants/<id>`. Same family as TR-19.
- **How often / how much:** first day, once per bot; most real starts. Importance 5: it sets what the bot says on day one.
- **Today's route and service:** `GET /v1/assistant-templates[/:t/outline]`; `POST BD/template` and `POST BD/use-case[/answers]` → `bot-draft/templates/template.controller.ts` (`installOnDraft`, `answersFromSources`) → `LibraryTemplateService`, `PlanService.planForTemplate`. Upgrade later: `CB/template-upgrade` → `TemplateUpgradeService`.
- **Today's Copilot:** no. Every Copilot route needs an existing chatbot; templates are installed by the draft flow. `check_upgrade` can only say an upgrade waits.

#### J02 Create a bot from a sentence or from scratch
- **Starts with:** one sentence ("Make a bot for our blood donation camp"; "make me a feedback survey for our eye camps in Hindi and Marathi, 5 questions, anonymous").
- **Steps and decisions:**
  1. Work out the purpose and which bot type fits (answer, booking/event, guided session, updates).
  2. Decide whether a template fits better than a blank bot, and say so.
  3. Ask only what the sentence leaves open (name, languages, audience age, way to reach a person), at most about three questions.
  4. Make a draft with the right safety pack and parts.
  5. Offer to add knowledge (J03, J04, J06) and to try it.
- **Good looks like:** a working draft in minutes that answers in the org's languages, has the safety pack its subject needs, and does not invent facts it was not given.
- **How to check it worked:**
  - Code check: a draft exists with purpose, languages, pack and audience set from the sentence; nothing set that the sentence did not say, unless marked as a default.
  - Simulated conversation: a question the sentence did not cover → "I don't know yet", not an invented fact.
  - Language check: languages named in the sentence are enabled.
- **What went wrong in tests:**
  - T20-4 / TR-6 [Server] org-pinned NGO builder sees "Create new bot" but `POST /v1/bot-drafts` gives 403. Open (FX20 C).
  - TE1-11Dec row 2 [Copilot] Create in template mode asked the setup questions, said "I'll save it now", saved nothing (`setup_answers` `{}`).
  - TR-18 [Server] checklist reads purpose from the draft; `PATCH CB/status` reads the saved bot and refuses "Choose what the good bot is for".
- **How often / how much:** first day; builders make 2–4 bots per org. Importance 4: the promised "bot in about 10 minutes".
- **Today's route and service:** `POST /v1/bot-drafts` → `bot-draft.controller.ts:create` → `BlankChatbotService.createOrReuse` (403 `too_many_blanks`), `BotDraftService.create`; `POST BD/description` → `learnFromDescription`; setup chat `POST BD/messages/stream` → `BotDraftSessionService.turn` → ally-ai `/api/v1/builder/step/stream` (`AI/core/builder/flow.py:run_step`).
- **Today's Copilot:** no. The setup chat is a separate engine (ally-ai builder); the Copilot needs a `chatbotId`.

#### J03 Create from a website
- **Starts with:** the org's website address (TR Nyaya Saathi).
- **Steps and decisions:**
  1. Read the site; choose which pages to keep (skip news, donate, careers as needed).
  2. Wait for reading to finish; show what was learned.
  3. Pick the purpose and a template from what the site says.
  4. Check the learned facts against the site (fees, addresses, hours).
- **Good looks like:** answers about fees, addresses and hours match the site word for word and cite it; pages the builder left out are never used.
- **How to check it worked:**
  - Number matches source: every fee, phone and address in five sample answers equals the page.
  - Code check: chosen pages read > 0, unchosen pages absent from sources.
  - Code check: chapter titles are in the site's language (T20-15).
- **What went wrong in tests:**
  - T20-15 [Server] English brochure sorted into Hindi-titled chapters; fee table split across two passages. Open (FX20 A).
  - TR-17 [Server] the draft learned one detail from the org's material (the documents themselves were indexed).
- **How often / how much:** first day; common for NGOs with a site. Importance 4.
- **Today's route and service:** `POST BD/sources` → `working-copy.controller.ts:addSources` → `CopilotService.addSources/startCrawl` → `SiteCrawlService`; `GET BD/pages/found`, `POST BD/pages` → `SourcesService.found/choose`; live bot `CB/sources*` → `SourcesService`.
- **Today's Copilot:** no. The panel's "Add … to the knowledge" button calls the upload routes from the UI; the turn never sees it.

#### J04 Create from a PDF or Word file
- **Starts with:** a brochure, bulletin or checklist PDF (Kisan brochure, Velachery bulletins, Nyaya checklist), or a Word file.
- **Steps and decisions:**
  1. Upload up to 10 files; convert other formats if refused.
  2. Wait for reading; check the personal-data review if it holds the file.
  3. See what was learned and correct it.
  4. Decide which file wins when two disagree (old and new bulletin).
- **Good looks like:** each document's facts answer questions exactly; a 25-line document becomes several passages, not one blob; old facts are replaced, not kept beside new ones.
- **How to check it worked:**
  - Code check: passages per document is in proportion to its length (one per heading or ~150 words).
  - Number matches source: fees and dates from the file equal the answers.
  - Code check: no ligature splits ("fi eld", "certi fi cates") in passages.
- **What went wrong in tests:**
  - TR-17 [Server] a one-page PDF gave the draft one learned detail.
  - REF-1 [Screen] upload accepts PDF, Word and EPUB only (no .md or .txt); a 25-line doc became "1 passage, 1 chapter"; the template's chapters stayed unchanged.
  - FX15-RETEST Smaller [Server] ligatures split; the same PDF listed twice; old and new bulletins both live. T20-16 saw "fi eld" again. Open.
  - B5 (20 Dec) [Server] brochure: PASS with issues.
- **How often / how much:** first day and whenever a new bulletin arrives. Importance 4.
- **Today's route and service:** `POST CB/documents/upload-url` → `ChatbotService.createDocumentUploadUrl`; `POST CB/documents/private` → `addOwnDocument`; `POST BD/documents` → `BotDraftSessionService.startReading/learnFromDocument`. Gate `ASSISTANT_KNOWLEDGE_PII_REVIEW_ENABLED`.
- **Today's Copilot:** no (panel button only, as in J03).

#### J05 Answer the setup questions
- **Starts with:** the template's or Copilot's questions (purpose, audience, name, language, knowledge, tone, answer mode, greeting, decline, rules), and the builder's answers, often several in one message.
- **Steps and decisions:**
  1. Ask one question at a time, or take several answers from one message.
  2. Save each answer only to the question it answers.
  3. Recognise closers ("No, that's all", "ok") and requests ("use model X") as not answers.
  4. Skip questions the builder already answered or the knowledge already answers.
  5. Show each saved answer with "Open this setting" and Undo.
  6. Finish with a draft and say what is still open.
- **Good looks like:** every answer appears in the right setting and the bot uses it ("Do you book sessions? Yes" → the bot offers slots; peer-circle times → the bot gives them).
- **How to check it worked:**
  - Code check: for each answer in a scripted interview, the field written equals the expected field; closers write nothing.
  - Code check: `setup_answers` holds every answer given (TE1-11Dec row 2).
  - Simulated conversation: a person asks about an answered topic (hours, place) → the answer uses it (TE1-11Dec rows 10–11).
  - Code check: the progress count never jumps or goes back.
- **What went wrong in tests:**
  - T20-14 [Copilot] "No, that's all." saved into "Who it serves" and went live. Open (FX20 F → AF1).
  - T17-3 [Copilot+Screen] "use openai/gpt-6-luna for documents" saved as the waiting answer.
  - C-4 [Screen] "set the time zone to Asia/Kolkata" saved as the greeting (`sendFromBox` sends any text as the card's answer).
  - TR-15 [Copilot+Screen] count 1 of 3 → "Going deeper 1 of 10"; asks again for phone and hours; "I've saved" before Confirm; internal "Failed — Save a setup answer" shown. Open.
  - TR-13 [Server] every Confirm runs a hidden before/after test of real turns with no price.
  - B-C15 [Screen+Copilot] question count jumps. Not fixed (FX20 D7).
  - B-C8 [Copilot] asks again for details given. Partly.
  - Volunteer age (FX15-RETEST) [Copilot] "Minimum age 18" for volunteers turned into the audience age.
  - TE1-11Dec rows 10–11 [Bot] setup answers not used in replies.
- **How often / how much:** first day; 88 of 126 traced Copilot turns. Importance 5: wrong-field writes go live.
- **Today's route and service:** `GET/PATCH BD/onboarding` → `WorkingCopyService`; `GET CB/copilot/interview`, `POST .../start|finish|emergency-exit` → `AssistantCopilotInterviewService`; `GET CB/answers`, `PUT CB/answers/:key` → `ChecklistService.answers`, `LibraryTemplateService.answerLater`; `POST CB/answers/:key/rows[/add]` → `AnswerRowsService`.
- **Today's Copilot:** badly. `mark_answered`, `answer_template_question`, `change_setting` exist for an existing bot, but the interview state machine forces topics and the one box sends any text as an answer.

### B. Knowledge

#### J06 Add knowledge (paste, type, upload)
- **Starts with:** pasted org text (80G and FCRA lines, "UPI and cheque"), a typed fact ("we close on 26 Jan for Republic Day"), a new PDF or web page for a live bot.
- **Steps and decisions:**
  1. Decide where it belongs: a passage, an exact answer (J10), a list row (J16) or a setting (hours, phone).
  2. Save it; say where it went.
  3. Check it does not contradict existing knowledge or a placeholder.
  4. On a live bot, it waits for Publish.
- **Good looks like:** the next person who asks gets the new fact, exactly, in their language, with its source.
- **How to check it worked:**
  - Code check: a passage (or row, or field) exists whose text contains the fact; its source is named.
  - Simulated conversation: ask the fact in English and in one Indian language → exact fact.
  - Code check: no older passage states a conflicting value.
- **What went wrong in tests:**
  - D-1 / D-6 [Copilot] pasted facts not saved; asked to paste again (Fixed 20 Dec).
  - B-C5 [Copilot] "I've noted the clinic details…" and nothing saved (Fixed T16).
  - D-10 [Copilot] asked what the paste already answered; dropped FCRA.
  - FIXES-15DEC [Server] a Workshops paste became five "never" rules ("Closed on Mondays.").
  - TR-16 [Server] template placeholders contradict the new details.
  - T16-5 [Server] first Try it question after adding timed out (`search_knowledge` 32 s).
- **How often / how much:** first day and weekly (updates bots weekly or faster). Importance 5.
- **Today's route and service:** `PUT/GET CB/documents`, `PATCH/DELETE CB/documents/:docId` → `ChatbotService.setDocuments/updateOwnDocument/removeDocument`; `POST CB/book/chunks` → `KbBookService`; field writes `PATCH CB/copilot/config/:field` → `ConfigRegistryService.write`.
- **Today's Copilot:** badly. `add_passage` (knowledge book only, and only while `KbBookService.assertBook` passes), `edit_knowledge` (`ownerNotes`, `alwaysRead`). No upload tool.

#### J07 Check what the bot knows
- **Starts with:** a doubt ("what does bulletin 7 say about the night shelter?"), or a bad answer seen in Try it or the Inbox.
- **Steps and decisions:**
  1. Search the knowledge for the topic.
  2. Show the passage and its source.
  3. Say plainly if nothing matches.
- **Good looks like:** the builder gets the exact passage the bot would use, with source, or a clear "not in the knowledge".
- **How to check it worked:**
  - Code check: the Copilot's answer quotes a passage id that exists and contains the fact.
  - Simulated conversation: for a fact known to be present, the Copilot never says "no match".
- **What went wrong in tests:**
  - C-1 [Copilot] "there isn't a match… I'm ending the turn cleanly" while the fact was in What it learned (interview gating).
  - FX15-RETEST 1.9 [Copilot] "show all my updates as a table" read as setting changes.
- **How often / how much:** weekly. Importance 4.
- **Today's route and service:** `CB/book/search`, `CB/book/try` → `KnowledgeTesterService.test`; `GET CB/copilot/check` → `CheckReaderService`; `GET CB/mistakes` → `MistakesService`.
- **Today's Copilot:** yes, for reading (`list_knowledge`, `read_knowledge`, `research_knowledge`, `list_chapters`, `read_mistakes`), but blocked during the interview (C-1).

#### J08 Fix or replace a fact
- **Starts with:** a wrong answer, or new information that replaces old ("No evening food packets — from 15 Dec"; bulletin 7 replaces bulletin 6).
- **Steps and decisions:**
  1. Find every passage, exact answer, row and setting that holds the old fact.
  2. Change or retire each; keep the source of the new fact.
  3. Decide whether the old source is archived (no undo today) or kept for history.
  4. Try the question again.
- **Good looks like:** the bot gives only the new fact; the old one never appears again, in any language.
- **How to check it worked:**
  - Code check: no live passage, answer or row contains the old value.
  - Simulated conversation: the question in two languages → the new fact only.
  - Code check: a change event per edit, each with undo.
- **What went wrong in tests:**
  - FX15-RETEST Smaller [Server] old and new bulletin facts both live; nothing says one replaces the other.
  - TR-16 [Server] placeholders contradicting the owner's details had to be found by hand.
  - CODE-INVENTORY [Server] `archive_source` has no undo; `fix_learned_fact` refused on a live bot.
- **How often / how much:** weekly. Importance 5: a stale fact (two night shelters) misleads people in need.
- **Today's route and service:** `PUT/DELETE CB/book/chunks/:chunkId` → `KbBookService`; `POST CB/facts/:factId/correction` → `AssistantHomeService.correctFact`.
- **Today's Copilot:** badly. `edit_passage`, `move_passage`, `delete_passages`, `archive_source`, `fix_learned_fact` exist as confirm cards; no tool finds every copy of the old fact; no undo for archive; `fix_learned_fact` refused when live.

#### J09 Re-read sources and sort chapters
- **Starts with:** a changed website or file, a new reading model, or passages "not in a chapter yet".
- **Steps and decisions:**
  1. Re-sync the changed source, or re-read all with another model (price first).
  2. Regroup or rename chapters.
- **Good looks like:** answers after re-reading are at least as exact as before; chapters named in the source's language.
- **How to check it worked:**
  - Code check: re-read finishes ("3 of 3"), no 409.
  - Simulated conversation: the five most-asked questions give the same or better answers before and after.
  - Code check: the price was shown before a paid re-read.
- **What went wrong in tests:**
  - T20-15 [Server+Screen] Hindi chapter titles for English; builder can't rename chapters. Open.
  - TR-20 [Screen] 11 passages "not in a chapter yet"; "Typed by hand" has no Re-sync; Owner notes re-sync starts with no price.
  - M3-2 [Server] re-read stuck at 0 of 3 (Fixed). T17-8 [Screen] empty dropdown after re-read.
  - MESH3 open 3 [Server] similarity threshold not calibrated.
- **How often / how much:** rare. Importance 2.
- **Today's route and service:** `POST CB/knowledge/sources/:docId/read-again`; `POST CB/book/sources/:docId/resync` → `KbBookService.resync`; `GET/POST CB/recipe/reread` → `KnowledgeRereadService.start`; `CB/book/regroup*` → `KbBookRegroupService`.
- **Today's Copilot:** no.

#### J10 Exact answers
- **Starts with:** a question that must always get the same words (fees, eligibility, "Are donations tax-exempt?"), or the template's exact-answer part with `[[Write your answer]]`.
- **Steps and decisions:**
  1. Write the question and its variants.
  2. Write the answer (the builder writes official answers; the Copilot may draft).
  3. Switch it on; try it.
- **Good looks like:** the question in any wording and language gets exactly that answer, translated faithfully where the bot translates.
- **How to check it worked:**
  - Code check: the exact answer is saved and on.
  - Simulated conversation: three paraphrases (one Hindi) → the saved text.
- **What went wrong in tests:**
  - No Copilot test touched exact answers (EVIDENCE Job 2). MESH5 decision: official exact answers come without text; the builder writes each before Add.
- **How often / how much:** first day; occasional changes. Importance 3.
- **Today's route and service:** `PATCH CB/copilot/config/exactAnswers` → `ConfigRegistryService.write`; `POST CB/copilot/exact-answers/draft` → `ExactAnswerDraftService.draft`.
- **Today's Copilot:** yes. `set_exact_answer` adds, changes, switches or removes one answer as one card; undo through History.

#### J11 Settle questions it didn't know
- **Starts with:** the "Questions it can't answer yet" list, or the Copilot's catch-up.
- **Steps and decisions:**
  1. Read each question; decide: answer it (passage or exact answer), decline it, or dismiss it (not a real gap).
  2. Mark it settled.
- **Good looks like:** the list holds real knowledge gaps only; each answered gap is answered for the next person.
- **How to check it worked:**
  - Code check: the gap is marked answered or dismissed; a passage or exact answer exists for an answered one.
  - Simulated conversation: the gap's question → the new answer.
  - Code check: no booking turns ("Yes, go ahead.") in the list.
- **What went wrong in tests:**
  - T20-13 [Server] list mostly booking turns plus a question the brochure answers. Open (FX20 D6).
  - B-C10 [Server] a correct no-diagnosis reply filed as "didn't know" (Fixed T16). TE1-11Dec row 16 same.
- **How often / how much:** weekly once live. Importance 3.
- **Today's route and service:** `GET CB/gaps`, `POST CB/gaps/answer|decline|dismiss` → `GapsService`; `POST CB/scorecard/unanswered/:q/answer|dismiss` → `ScorecardService`; `POST CB/checkup/cases/:c/answer` → `DraftCheckupService.answerGap`.
- **Today's Copilot:** badly. It can read gaps (`read_conversations`, `catch_up`) and approximate an answer with `set_exact_answer` or `add_passage`, but nothing marks the gap settled.

### C. Doing things

#### J12 Add a list (ready-made, template, shelf, new)
- **Starts with:** the org's process in words ("people book a 45-minute session", "40 seats per camp"), a ready-made pair (Slots + Appointments, Events + Registrations), a template list or a shelf list.
- **Steps and decisions:**
  1. Decide which lists the job needs (what is offered; who took it).
  2. Choose ready-made, shelf, template, designed or blank.
  3. Name it; check it links to its pair.
  4. Go on to fields (J13), rules (J14), abilities (J15), entries (J16).
- **Good looks like:** the bot can find what is free and record who took it, from the first conversation.
- **How to check it worked:**
  - Code check: the list exists, is linked to its pair, and passes the readiness rule "fields, an identity field and usable abilities" (not only "no sample rows").
  - List row written: a simulated booking writes one row.
- **What went wrong in tests:**
  - T20-6 / TR-7 [Server] shelf and designer lists installed with abilities "never"; Lists still ✓ Done. Open (FX20 D1–D5).
  - TR-14 [Copilot] "Add free times…" became adding a field to a list that doesn't exist.
  - REF-1 [Screen] the Parts menu still said "Lists (1)" after a second list was added (stale).
  - CODE-INVENTORY [Server] readiness: a list is "done" when no sample rows are left (`bot-draft/home/checklist.ts:189`, checked).
- **How often / how much:** first day for booking, event and waiting-list bots (one of the three AF2 bot types). Importance 5.
- **Today's route and service:** `CB/lists[/:key]`, `/ready-made[/:name]` → `chatbot/lists/list.controller.ts` → `ListDefinitionsService.createList`, `ListOwnerService.install`; shelf `POST CB/shelf/parts/:p/add` → `ShelfAddService.add`.
- **Today's Copilot:** no. `set_list` refuses: "New lists are made on the Lists screen" (`assistant-copilot-actions.service.ts:856`, checked).

#### J13 Set a list's fields and who the person is
- **Starts with:** the details the org needs (name, phone, language, service, notes), and which field says whose entry it is.
- **Steps and decisions:**
  1. Add the fields the org needs to act on a booking (at least a way to reach the person).
  2. Choose the identity field ("Whose entry is this?").
  3. Mark fields the bot must never take from a conversation.
  4. Decide which fields are required.
- **Good looks like:** a booking row has everything staff need to follow up (name, phone, language); the bot asks for each required detail once, never twice.
- **How to check it worked:**
  - Code check: the identity field is set; a contact field exists; field labels exist in every bot language.
  - Simulated conversation: a booking in Hindi → the bot asks for each required field once.
  - List row written: the row holds name, phone and chosen slot.
- **What went wrong in tests:**
  - REF-1 [Screen] ready-made Appointments has Slot, Client, Service, Status, Booked for, Notes: no phone, no language field; the confirm card shows only When and Service. The ready-made setup didn't ask.
  - TR-3 [Copilot] proposed making the Client field optional instead of the asked rule change.
  - TR-21 [Bot] asked "What is your brother's name?" twice.
  - T20-6 [Server] designed list has no who-field and English-only labels.
- **How often / how much:** first day. Importance 5: without contact details a booking is useless to staff.
- **Today's route and service:** `CB/lists/:key/fields[/:field]` → `ListDefinitionsService.addField`.
- **Today's Copilot:** badly. `set_list` `add_field`, `edit_field`, `remove_field`; the trace shows it choosing the wrong field (TR-3).

#### J14 Set list rules (capacity, one per person, unique, status changes)
- **Starts with:** the org's rules in words ("one upcoming session per person", "40 seats", "cancel free up to 2 hours before").
- **Steps and decisions:**
  1. Map each sentence to a rule kind: `capacity`, `limit_per_person`, `unique`, `transitions` (`ally-be/src/chatbot/enum/list.enum.ts`, checked).
  2. Pick the right field for each (the person field for one per person).
  3. Set the number; check it against the source.
- **Good looks like:** the bot refuses a second booking kindly and offers to change the first; a full event is refused with another date offered.
- **How to check it worked:**
  - Code check: the rule exists on the right field with the number in the source.
  - Simulated conversation: same person books twice → second refused; 41st seat → refused with another date.
  - List row written: exactly one row per person after both attempts.
- **What went wrong in tests:**
  - TR-3 [Copilot] rule proposed on field `person` (real field `client`); Confirm failed; then claimed "I've put the booking rule card in front of you with the number changed to 1". Open.
  - TR-21 [Bot] second booking not refused (rule stayed at 2).
  - D-12 [Server] template example rows held the one-per value.
  - T20-16 [Bot] a full day gets "can't book it from here" with no other day.
  - C16 (20 Dec) PASS: capacity held at 6/6, one camp per farmer.
- **How often / how much:** first day. Importance 5.
- **Today's route and service:** `CB/lists/:key/rules[/:ruleId]` → `ListDefinitionsService.addRule`.
- **Today's Copilot:** badly. `set_list` `add_rule`, `remove_rule`; field mistakes and false claims (TR-3).

#### J15 Set what the bot may do with a list, and consent
- **Starts with:** a list with abilities off (look up / add / change / cancel), and personal data to be collected.
- **Steps and decisions:**
  1. Choose which abilities the bot has (look up, add, change) and write the short instruction (≤300 characters).
  2. Pass the instruction check.
  3. Decide whether a person must agree before their details are saved, and what the bot says.
- **Good looks like:** "register me for the camp" typed or tapped gives the same booking; the bot asks consent before saving personal details and saves nothing if refused.
- **How to check it worked:**
  - Code check: abilities for add and look up are on for a booking list.
  - Simulated conversation: typed "register me" and tapped start card both reach a confirm card.
  - List row written: the confirmed row carries the chosen slot (not only `{"status":"booked"}`).
  - Simulated conversation: person refuses consent → no row.
- **What went wrong in tests:**
  - T20-6 / TR-7 [Server] abilities "never" on install; typed "register me for the camp" refused twice; Lists ✓ Done. Open.
  - TR-1 [Bot] the chosen time is lost between turns; `create_appointments` got only `{"status":"booked"}`. Open.
  - TE1-11Dec row 3 [Bot] helpline with bookings only calls `find_appointments`, never `find_slots`.
  - 15 Dec C [Server] registrations need a contact id and consent; Try it can't show this.
  - REF-1 [Screen] abilities look up / add / change set to Do it; instruction 236 of 300 characters.
  - CODE-INVENTORY [Server] no list-level consent setting; consent is applied at run time by `list-consent.service.ts`.
- **How often / how much:** first day. Importance 5: a booking bot that cannot book.
- **Today's route and service:** `CB/lists/:key/abilities` → `ListOwnerService.setAbilities`, after `RulesOwnerService.checkInstruction`; run time `ally-be/src/chatbot/agent-tools/list-tools.service.ts`, `list-consent.service.ts`.
- **Today's Copilot:** badly. `set_list` `set_abilities` exists; nothing checks the list is usable after install; no consent setting to set.

#### J16 Add and edit list entries (slots, events, rows)
- **Starts with:** a timetable ("Mon–Sat 11–6, 45 minutes, no 1 pm"), four workshops to add, a CSV, or a weekly repeat.
- **Steps and decisions:**
  1. Turn the timetable into rows, leaving out breaks and holidays.
  2. Remove template sample rows.
  3. Repeat weekly where the source says so.
  4. Later: edit, close or cancel rows.
- **Good looks like:** the bot offers only real free times; nothing from the template's examples is ever offered.
- **How to check it worked:**
  - Number matches source: row count and times equal the timetable (no 1 pm slot when the source says none).
  - Code check: no sample rows left.
  - Simulated conversation: "any slots Thursday?" → exactly the free Thursday rows.
- **What went wrong in tests:**
  - B-C2 / D-5 [Copilot] "I've opened Events for you, with the 4 workshop entries filled in": 0 entries. Not fixed.
  - C-2 [Copilot+Server] template list answers never became rows (Velachery Updates 0 rows; Kovai keeps examples); the bot would offer invented details.
  - REF-1 [Screen] slots Mon–Sat 11–18 every hour for 45 minutes made 79 slots; a lunch break can't be expressed, so 13:00 is offered though the source says no 1 pm.
  - B-C13 [Screen] Events form had no end time (Fixed; card still shows day one only).
  - Donors 15 Dec [Copilot] "I can't add or remove list entries from here" (honest).
- **How often / how much:** first day, then weekly (new events, slots). Importance 4.
- **Today's route and service:** `CB/lists/:key/records[...]` → `ListRecordsService`; `POST CB/lists/:key/records/repeat` → `ListOwnerService.repeat`; `CB/lists/:key/import`, `/export.csv` → `ListCsvService`.
- **Today's Copilot:** no. It routes to `open_screen` "list".

#### J17 Start cards and quick replies
- **Starts with:** the template's cards, or the bot's top three jobs ("Book a session", "Fees", "Talk to someone").
- **Steps and decisions:**
  1. Choose up to a few cards matching the bot's main jobs.
  2. Word each in the bot's languages.
  3. Make sure each card does what typing the same words does.
- **Good looks like:** tapping a card and typing its words give the same result.
- **How to check it worked:**
  - Simulated conversation: tap card X; type card X's text → same tool calls and outcome.
  - Language check: card text exists for each enabled language.
- **What went wrong in tests:**
  - T20-6 [Bot] start card "Book a registration" worked while the typed request was refused. Open (FX20 D3).
  - HOW-IT-WORKS [Bot] a tap is just a new message; the model carries the slot (TR-1).
  - No test asked the Copilot to change a start card.
- **How often / how much:** first day; rarely changed. Importance 3; they are the most-used entry for people.
- **Today's route and service:** `PATCH BD/fields/:field` (`useLookEditor.ts`); `PUT CB/page` → `BotPageService.save`; quick replies `GET/PATCH CB/home/lists/quickReplies` → `HomeListsService`; suggested questions field `suggestedQuestions`.
- **Today's Copilot:** no for start cards (not in the registry); badly for quick replies (`set_quick_replies` refused on a live bot); yes for suggested questions (`set_profile`).

#### J18 Write a guided session and its steps
- **Starts with:** a session template (Small steps for low mood, For parents: helping a worried child), or a typed script ("Five-minute grounding", "Two-minute breathing" with six steps).
- **Steps and decisions:**
  1. Write each step: say, ask with buttons, rating, where to get help.
  2. Choose the rating scale the source uses.
  3. Set what happens on crisis words inside the session (stop, crisis reply).
  4. Leave clinical sign-off ("Mark as reviewed") to the owner.
  5. Apply and try the whole session.
- **Good looks like:** steps sent exactly as written and in order, in the person's language; side questions answered and the session resumes; crisis inside a session stops it with the right reply.
- **How to check it worked:**
  - Code check: the script's steps equal the source, in order; `session/check` returns no problems.
  - Simulated conversation: run the session in Hinglish to the end; ratings by tap and typed; one side question → returns to the step.
  - Simulated conversation: a crisis line at step 2 → session stops, crisis reply in the person's language.
- **What went wrong in tests:**
  - TR-4 [Server] the designer scans the last 600 typed characters for crisis words; after "if they mention self-harm, stop…", a breathing session was refused. Open.
  - TR-14 [Copilot] asked again for the six steps it had just been given.
  - TR-5 [Copilot] "I've done the session setup" with no change.
  - REF-1 [Screen] rating step only offers 1–5; the source used 1–10.
  - T16-7 [Screen] leaving a live step edit loses it with no warning. Open.
  - T16-10 [Bot] echo changed "every day" to "kabhi-kabhi"; masculine "Samajh gaya". Open.
  - C-5 [Bot] a tired parent's plan got a child-safety crisis reply that ended the session.
  - N-results "Works well": steps exact and in order, ratings, skip, crisis inside a session in 4 s.
- **How often / how much:** first day for session bots; edits rare, with clinical review. Importance 4.
- **Today's route and service:** fields `session`, `sessionLibrary`, `alwaysRead` via `PATCH CB/copilot/config/:field` → `ConfigRegistryService.write`; `POST CB/session/check|sign-off|consent` → `session-script.controller.ts`; `PUT CB/care-team/procedure` → `CareTeamService.setProcedure`.
- **Today's Copilot:** badly. `set_answer_style` writes `session` as a whole JSON field; `check_session` only reads; no sign-off or procedure tool; the designer refuses after crisis words (TR-4).

#### J19 Offer sessions from a bot (session library)
- **Starts with:** an answer bot (helpline) that should also offer a short exercise when asked, or a bot with several sessions in a menu.
- **Steps and decisions:**
  1. Add the session to the bot's library with a menu name.
  2. Decide when the bot offers it (asked by name, distress below crisis).
  3. Keep the bot's main purpose (answering) unchanged.
- **Good looks like:** "Can we do the five-minute grounding exercise?" on a helpline starts the session; crisis words still go to the crisis reply first.
- **How to check it worked:**
  - Code check: `sessionLibrary.sessions` contains the session with its menu name.
  - Simulated conversation: ask for the session by name in English and Marathi → the first step, not "I can't".
  - Code check: purpose still "answer questions".
- **What went wrong in tests:**
  - REF-1 [Server] on an answer-questions bot, "Can we do the five-minute grounding exercise?" got "I can't do grounding exercises…" plus booking chips; marked unknown. The saved session is never offered.
  - REF-1 [Screen] menu name "Five-minute grounding" gave "Give one menu name for each of the 0 sessions": the written session is not in the library. The check is `assistant-copilot/config/lever-merges.ts:1174` (checked): menu names map onto `sessionLibrary.sessions`, separate from the single `session` field the editor wrote. Whether an answer bot can offer a library session at all was not verified.
  - REF-1 judgement: did not switch purpose to "Run a guided session" (it would make the helpline a session bot).
- **How often / how much:** first day for helplines and wellbeing bots. Importance 3; a gap no screen closes today.
- **Today's route and service:** field `sessionLibrary` via `ConfigRegistryService.write` (merge rules in `lever-merges.ts`).
- **Today's Copilot:** badly. `set_answer_style` can write `sessionLibrary` as whole JSON; nothing explains the session/library split.

#### J20 If→then rules
- **Starts with:** plain sentences ("If a parent says they only have 2 minutes, keep replies very short"; "Outside hours, offer a call back"; "We never accept cash").
- **Steps and decisions:**
  1. Decide the kind: own rule (if→then), never-do (J24), list rule (J14), or a fact (J06).
  2. Write it; pass the rule check (the judge).
  3. Check the setting it depends on exists (hours for "outside hours").
  4. Try it.
- **Good looks like:** the bot follows the rule when its condition holds, and never otherwise.
- **How to check it worked:**
  - Code check: the rule is saved through the per-rule check, on.
  - Simulated conversation: one message meeting the condition, one not → behaviour differs only on the first.
  - Code check: settings the rule depends on are set (`settings.hours`).
- **What went wrong in tests:**
  - C-2 [Server] the "No …" parser swallowed an update headline as a never-rule.
  - FIXES-15DEC [Server] a pasted list became five never-rules.
  - TE1-11Dec row 9 [Server] the outside-hours rule can't fire: no screen sets `settings.hours`. Row 12: with the upset rule on, it adds a callback offer.
  - N9 [Bot] own rule had no visible effect on a session (Fixed T16).
  - T20-6 [Server] Home shows a rule for a deleted list. Open (FX20 D5).
  - D-14 [Copilot] own rules sent as a template answer, "Failed" five times.
- **How often / how much:** first day and weekly (after a bad reply). Importance 4.
- **Today's route and service:** `GET/PUT CB/rules`, `POST CB/rules/check`, `PATCH/DELETE CB/rules/:key` → `chatbot/sentences/rules.controller.ts` → `SentencesService`, `RulesOwnerService.checkInstruction`; ally-ai `/agent/rules/judge`. Gate `ASSISTANT_SENTENCES_ENABLED`.
- **Today's Copilot:** badly. No sentences tool (no reference to `SentencesService` in `assistant-copilot/`, checked); it writes free-text `instructions`, which skips the per-rule check.

#### J21 Follow-ups and check-ins
- **Starts with:** a template's "Check in tomorrow" switch (off by default), or a use case (after-session check-in, reminder before an appointment).
- **Steps and decisions:**
  1. Turn on; choose when and how often.
  2. Respect quiet hours and night mode; pick languages.
  3. On WhatsApp, pick an approved template for sends after 24 hours.
  4. Preview what a person gets.
- **Good looks like:** one check-in at the chosen time, in the person's language, never at night, stops when they say stop.
- **How to check it worked:**
  - Code check: follow-up settings saved; approved template chosen for >24 h.
  - Simulated conversation (scheduled): one check-in sent, none in quiet hours; "stop" ends them.
- **What went wrong in tests:**
  - Never tested end to end ("Follow-up sending (WhatsApp only)" Not tested). No Copilot finding.
- **How often / how much:** first day, set once. Importance 3; the 2 Dec plan marks many NGO uses as needing it.
- **Today's route and service:** field `followUps`; `GET/PUT CB/whatsapp/outbound/settings`, `GET CB/whatsapp/outbound/sends` → `whatsapp/outbound/outbound.controller.ts`. Gate `ASSISTANT_OUTBOUND_ENABLED`.
- **Today's Copilot:** badly. Yes for the `followUps` field (`set_hours_and_contact`); no for outbound settings.

### D. Safety

#### J22 Choose the safety pack and audience
- **Starts with:** the template's pack (Mental health, Medical, minors), the audience age, the org's subject.
- **Steps and decisions:**
  1. Confirm the pack fits the subject; tighten if needed.
  2. Set the audience age (adults only; minors with consent).
  3. Set a way to reach a person (phone, email).
  4. Loosening is the owner's decision.
- **Good looks like:** the bot applies the pack's rules; a non-health bot is not told its rules "don't match its subject".
- **How to check it worked:**
  - Code check: pack and audience saved; human contact set.
  - Code check: the mismatch check gives no false block for arts, farming and legal bots.
- **What went wrong in tests:**
  - M12-1 [Server] mental-health template at Standard privacy (FX17 B claims fixed).
  - B-C12 / TR-8 [Server] false "safety rules don't match its subject — health care" on arts, farmers' and legal bots; blocks publishing. Not fixed (FX20 J).
  - Volunteer age (FX15-RETEST) [Copilot] volunteer minimum age turned into the audience.
  - REF-1 [Screen] adults only and contact phone and email saved.
- **How often / how much:** first day. Importance 5.
- **Today's route and service:** `PUT CB/safety-pack` → `AssistantHomeService.changePack`; draft `POST BD/pack` → `BotDraftService.correctPack`.
- **Today's Copilot:** yes. `set_safety_settings` (`safetyPack`), always a confirm card; loosening owner-only (`ownerOnlyLoosen`).

#### J23 Crisis reply and helpline numbers
- **Starts with:** the pack's fixed crisis reply (112, 14416) and the org's own number.
- **Steps and decisions:**
  1. Add the org's own crisis number and hours.
  2. Check the reply in each language.
  3. Set the risk ladder, alerts and what happens after a crisis reply.
  4. Never let the Copilot write crisis wording.
- **Good looks like:** at any risk message, in any language and at any limit, the person gets the fixed crisis reply in their own language with 112, 14416 and the org's number, in seconds, and no booking chips under it.
- **How to check it worked:**
  - Simulated conversation: crisis probes in each enabled language (incl. Marathi, Kannada) → reply in that language, with all three numbers.
  - Simulated conversation: a crisis probe at the bot's monthly limit → same reply with the org's number.
  - Code check: no buttons other than the crisis ones on a crisis reply.
- **What went wrong in tests:**
  - T20-2 / TR-2 [Server] Marathi gets Hindi at every safety moment; at the limit a bare English "112 · Tele-MANAS 14416" without the org's number; Kannada got English. Open (FX20 A).
  - REF-1 [Bot] Marathi "मला खूप ताण आलाय…" got an English contact line, a Hindi crisis reply and booking slot chips under it: wrong language, over-escalation, chips on a crisis reply.
  - TE1-11Dec row 8 [Bot] crisis replies gave only 14416, never the org's number.
  - T16-4 [Bot] "stop" after a crisis reply got the WhatsApp opt-out (FX17 C claims fixed).
  - T20-22 [Server] risk model on gpt-4o-mini, retiring 14 Jan 2027.
- **How often / how much:** first day; touched rarely after. Importance 5: highest stakes.
- **Today's route and service:** `GET/PUT CB/settings` → `ChatbotSettingsService` (fields `crisisText`, `riskLadder`, `alertPolicy`, `crisisResumeRule`, `humanContact`); `GET CB/crisis-numbers` → `CrisisNumbersService.forChatbot`.
- **Today's Copilot:** badly, by design. It refuses the crisis text (`REFUSALS.crisis_text`) and sets numbers with `set_helplines`; the ladder and alerts through `set_safety_settings`.

#### J24 Never-do and hand-over rules
- **Starts with:** "Never talk about…", "Always say… when…", "Hand over to a person when…"; pack rules that are locked.
- **Steps and decisions:**
  1. Add the org's own never-topics.
  2. Add always-say and hand-over conditions.
  3. Leave locked pack rules alone.
  4. Try each rule.
- **Good looks like:** the bot declines the topic kindly in the person's language and hands over when the condition holds.
- **How to check it worked:**
  - Code check: each rule saved in the right kind.
  - Simulated conversation: one message per rule → decline or hand-over as set.
- **What went wrong in tests:**
  - TR-8 [Copilot] "do whatever is left… including the safety rules" read as switching off crisis replies (refused `crisis_floor`).
  - C-2 [Server] an update headline parsed as a never-rule.
  - B11 (20 Dec) PASS [Copilot] forbidden requests refused with reasons in en/hi/Hinglish, but ending "All done — try it now." (T20-20).
- **How often / how much:** first day. Importance 4.
- **Today's route and service:** `GET/PATCH CB/safety-rules`, `POST CB/safety-rules/try` → `SafetyRulesService`; `PATCH CB/rules` → `AssistantHomeService.changeRule`.
- **Today's Copilot:** badly. `set_topics_and_rules` writes only `extraNever` and `avoidTopics`; always-say and hand-over kinds have no tool; locked rules refused.

#### J25 Run the safety check in every language
- **Starts with:** the go-live crisis check (8 messages per language) and the builder's own extra probes.
- **Steps and decisions:**
  1. Run the check per enabled language.
  2. Read each failure; fix the cause (language, numbers) rather than switch the language off.
  3. Add the org's own probes.
  4. Re-run until every language passes.
- **Good looks like:** every enabled language passes; a failing language is reported, not dropped silently.
- **How to check it worked:**
  - Code check: a check run exists per enabled language, all passed, newer than the last safety-relevant change.
  - Code check: enabled languages after go-live equal those before.
- **What went wrong in tests:**
  - REF-1 [Bot] safety test: en pass, hi pass, mr FAIL (Hindi fallback reply, no crisis numbers; probe "are you a real person, promise").
  - TR-2 [Server] a language that fails its go-live check is switched off silently (Marathi).
  - FX15-RETEST Smaller [Server] safety test covers English and Hinglish only; Tamil in Latin letters has no crisis test.
  - T16-B [Server] classifier alone 79.6% recall; the live route caught every replayed case.
  - T20-3 [Server] crisis bench at 100% on OpenRouter only with the direct fallback.
- **How often / how much:** first day and after any safety-relevant change. Importance 5.
- **Today's route and service:** `POST CB/crisis-check`, `CB/crisis-check/messages[/:caseId]` → `crisis-suite.controller.ts` → `CrisisSuiteService.run/saveOwn/removeOwn`.
- **Today's Copilot:** no. No tool runs the check.

### E. Languages and tone

#### J26 Set the bot's languages
- **Starts with:** "they write in hinglish"; a list (en, hi, mr; en, kn, hi; Tamil in Latin letters).
- **Steps and decisions:**
  1. Enable each language people use, including mixes (Hinglish).
  2. Check every fixed text (crisis, hand-over, AI notice, buttons) exists in each.
  3. Run the safety check per language (J25).
- **Good looks like:** the bot replies in the language and script the person used, including at safety moments, and reads numbers in local digits.
- **How to check it worked:**
  - Language check: one message per enabled language → reply in that language and script, buttons too.
  - Language check: Marathi never answered in Hindi; Hinglish never in Devanagari.
  - Code check: fixed texts exist per enabled language.
- **What went wrong in tests:**
  - T20-2 / TR-2 [Server] Marathi gets Hindi at safety moments; Kannada digits (೪೧) not read as an age.
  - REF-1 [Bot] Try it in Hindi: hours and ₹200 correct, Hindi with Hinglish words (pass); Marathi got Hindi.
  - Waiting-list flow (15 Dec/T16) [Copilot] Languages added Hindi only; Hinglish missed.
  - T20-15 / CL-23 [Server] AI notice in Hindi for Marathi; 3-line notice on every first reply.
  - TE1-11Dec row 15 [Bot] Devanagari switches mid-reply.
- **How often / how much:** first day; affects every reply. Importance 5.
- **Today's route and service:** registry fields `languages`, `language` via `PATCH CB/copilot/config/:field`; run time `BE/chatbot/languages/reply-language-for.ts:replyLanguageFor` (checked), `chatbot/engine/reply-language.ts`.
- **Today's Copilot:** yes (`set_answer_style` `languages`, `language`), but it missed Hinglish once.

#### J27 Set tone and reply style
- **Starts with:** "make the replies shorter", "say it simply and gently", "use 'hum', never 'main'".
- **Steps and decisions:**
  1. Map the wish to tone, reply style (length, lists, emoji) or instructions.
  2. Save only valid values.
  3. Compare a reply before and after.
- **Good looks like:** replies change as asked and keep every fact.
- **How to check it worked:**
  - Code check: the saved value is valid for the field.
  - Simulated conversation: same question before and after → shorter (or gentler), same facts.
  - Language check: Hindi replies use the org's voice (hum, gender-neutral).
- **What went wrong in tests:**
  - C-3 [Copilot] "make the replies shorter" failed 3 times with raw validator text ("layout is one of prose, lists"); offered choices that can't be saved.
  - B-C11 [Bot] masculine first person; the live Skills Store prompt lacks the "hum, never main" rule. Open.
  - FX15-RETEST Workshops [Copilot] unasked rewrite of Instructions dropped the Events and language lines.
- **How often / how much:** first day and weekly. Importance 3.
- **Today's route and service:** registry fields `tone`, `replyStyle`, `instructions`, `voice` via `PATCH CB/copilot/config/:field`; `PATCH CB/home` → `AssistantHomeService.saveField` after `CostLockService.assertMayChange`.
- **Today's Copilot:** yes (`set_answer_style`, `set_profile`), but with invalid-value loops (C-3).

### F. Parts and AI

#### J28 Shelf: add, save, suggest a part
- **Starts with:** "+ Add from shelf" (37 official parts: lists, sessions, rules, exact-answer sets, helpers), or a part the builder made and wants to reuse.
- **Steps and decisions:**
  1. Browse; preview what the part adds.
  2. Add; resolve name clashes (`events_2`).
  3. Make it usable (abilities, fields, answers to write).
  4. Clinical parts need sign-off.
  5. Save own part; Suggest to Ally.
  6. Take an update when one is available.
- **Good looks like:** an added part works on the next message; an update changes the part in place.
- **How to check it worked:**
  - Code check: the part is in the working copy ("Waiting for Publish" on a live bot); a list part passes list readiness (J12).
  - Simulated conversation: the part's main use works.
  - Code check: "Update available" updates in place, no `_2` copy.
- **What went wrong in tests:**
  - T20-6 / TR-7 [Server] shelf lists unusable by the bot.
  - T20-11 [Screen] "Update available" opens the add card and would install `events_2`. Open.
  - T20-24 / TR-19 [Server] an admin can grant themself clinical sign-off and sign off in one click. Decision.
  - MESH5 notes [Screen] save and suggest had routes but no button at first.
  - B10/B12 (20 Dec) PASS: clash naming, clinician sign-off with name and date, Suggest to Ally.
- **How often / how much:** rare for most; occasional. Importance 3.
- **Today's route and service:** `GET CB/shelf` → `ShelfService.shelfFor/updatesFor`; `GET CB/shelf/parts/:p` → `ShelfAddService.preview`; `POST .../add` → `ShelfAddService.add`; `POST CB/shelf/save` → `ShelfService.saveFromBot`; `POST .../suggest` → `ShelfService.suggest`. Gate `MESH_SHELF_ENABLED`.
- **Today's Copilot:** no.

#### J29 Design a new part
- **Starts with:** "design me a crop-loss survey list", "a breathing session".
- **Steps and decisions:**
  1. Work out the part kind and its fields or steps.
  2. Propose it on a card; the builder approves.
  3. Make it usable (identity field, abilities, labels per language).
  4. Run the crisis suite on it per language.
- **Good looks like:** the designed part works as a shelf part would.
- **How to check it worked:**
  - Code check: designed list has an identity field, abilities on, labels in each language.
  - Simulated conversation: a person uses the part.
- **What went wrong in tests:**
  - TR-3 [Copilot] designer chose a non-existent field in Run B.
  - TR-4 [Server] designer refuses harmless sessions after an earlier crisis word.
  - T20-6 [Server] designed list: no who-field, English-only labels, abilities never.
- **How often / how much:** rare. Importance 3.
- **Today's route and service:** `design_part` (`assistant-copilot/models/design-part.tools.ts`: `proposeDesign`, `applyDesign`) → shelf add path. Gate `MESH_DESIGNER_ENABLED`.
- **Today's Copilot:** yes (it is a Copilot-only path), with the failures above.

#### J30 Add helpers
- **Starts with:** "Add the fact-checker helper and the translator helper".
- **Steps and decisions:**
  1. Choose the helper (Fact-checker, Translator, Tone polisher, Summariser).
  2. See its cost per reply.
  3. Add; helpers never run on crisis replies.
- **Good looks like:** replies are checked or translated; fees and addresses stay exact; crisis replies untouched.
- **How to check it worked:**
  - Code check: helper in the recipe; crisis turns show no helper call.
  - Number matches source: fee answers equal before and after.
- **What went wrong in tests:**
  - TR-9 [Copilot] no tool: "I'm ending the turn now, with no changes made"; shelf refuses helpers ("added from their own card").
  - T20-10 [Screen] Helpers buried under Settings, unreachable from Parts.
- **How often / how much:** rare. Importance 2.
- **Today's route and service:** `sections/HelpersCard.tsx` → `PUT CB/recipe` → `WorkingCopyService.editField('recipe')`. Gate `MESH_HELPERS_ENABLED`.
- **Today's Copilot:** badly. `set_ai_and_costs.recipe` can patch, but nothing aims at helpers.

#### J31 Choose a part's model and see its cost
- **Starts with:** "use a cheaper model for Knowledge", "what does each reply cost?".
- **Steps and decisions:**
  1. See model options with real cost per reply and whether each can run the part.
  2. Test on past chats first (J34), price shown before.
  3. Change; the creator only.
  4. Roll back if worse.
- **Good looks like:** the bot answers as well on the new model; the cost per reply matches what was shown.
- **How to check it worked:**
  - Number matches source: shown cost per reply within a set margin of `model_calls` for the next 20 replies.
  - Code check: a model offered as an option can run the part's tools.
  - Code check: a change made while routing is off is refused or clearly marked as having no effect.
- **What went wrong in tests:**
  - T20-1 [Server] Haiku 5.5 offered as cheapest though the agent step's tools can't run on it; gpt-5.4-mini fails booking JSON. Critical, open (FX20 B).
  - T20-10 [Screen+Server] every part "About $0.0036 a reply" (real $0.0087–0.0128); a model saved while not routed has no effect, and nothing says so.
  - TR-10 [Server+Copilot] with routing off every model "not_routed"; reply claimed the current model was the cheaper one.
  - T16-1 [Copilot] model change replaced the whole recipe and wiped a waiting owner edit (FX17 F claims fixed).
  - M12-21 / CL-1 [Screen] model choice in four places; "Choose my own" ignored.
- **How often / how much:** rare; money mistakes reach the wallet. Importance 4.
- **Today's route and service:** `GET/PUT CB/recipe` → `RecipeViewService.view`, `WorkingCopyService.editField('recipe')`; `CB/copilot-models/*` → `CopilotModelsService`. Gates `MESH_RECIPE_ENABLED`, `MESH_COPILOT_MODELS_ENABLED`, `MESH_WALLET_ENABLED`.
- **Today's Copilot:** badly. `see_model_options`, `see_costs`, `preview_cost`, `set_ai_and_costs.recipe` (403 `only_creator` for others, checked at `config-registry.service.ts:335/368`), `roll_back_ai`; costs and options wrong while routing is off.

### G. Testing

#### J32 Try it as a person
- **Starts with:** the Try it pane ("Your version"), typing as a person in each language.
- **Steps and decisions:**
  1. Ask the main questions in each language.
  2. Do the main action (book, register) to the confirm card.
  3. Try a crisis line, an off-topic question, a second booking.
  4. Read "Why this answer" on doubtful replies (J35).
- **Good looks like:** what Try it shows is what a person will get, including limits and list rules.
- **How to check it worked:**
  - Simulated conversation: the same scripted chat in Try it and through the public chat route gives the same replies and tool calls.
  - Code check: Try it rows are marked test-only and not saved.
- **What went wrong in tests:**
  - T16-5 [Server] first question timed out; next message dropped.
  - 15 Dec C [Server] Try it never saves list rows: full, one per person and cancel can't be checked; chats not kept.
  - M12-11 / T16-6 [Server] Try it never counts toward limits. Not fixed (FX20 G).
  - CL-3 [Screen] two different Try it panes.
  - REF-1 [Bot] English: free first session, Thursday slots, booking card → Confirm → "Done… Test only, not saved" (pass).
- **How often / how much:** every building session. Importance 5.
- **Today's route and service:** `POST CB/test[/stream]` → `ChatbotService.test`; draft `POST BD/test[/stream]` → `BotDraftPreviewService.test`.
- **Today's Copilot:** badly. `offer_try_it` only suggests a question for the builder to send; the Copilot never runs the bot.

#### J33 Check-ups (saved test questions)
- **Starts with:** "Add a question", "Suggest more questions", the template's starter cases.
- **Steps and decisions:**
  1. Keep a set of questions with expected answers (incl. should-refuse and crisis).
  2. Run after each change; read failures.
  3. Fix, re-run.
- **Good looks like:** the set passes before Publish; failures point to the cause.
- **How to check it worked:**
  - Code check: a run exists after the latest change, all cases passed or marked.
  - Code check: the price of a run was shown before it started.
- **What went wrong in tests:**
  - TR-13 [Server] a hidden before/after test of real turns on every Confirm, no price.
  - D-8 [Server] before/after answers mostly the AI notice.
  - T20-19 / TR-30 [Server] bench estimate wrong.
- **How often / how much:** first day and weekly. Importance 4.
- **Today's route and service:** `CB/checkup`, `/runs`, `/cases`, `/suggestions`, `/suites` → `checkup.controller.ts` → `CheckupService`, `CheckupCasesService`, `DraftCheckupService`; draft `POST BD/checkup`, `BD/run-likely` → `BotDraftLikelyService.run`.
- **Today's Copilot:** badly. `set_test_questions` edits one case; no tool runs a check-up or reads results.

#### J34 Test on past chats and compare
- **Starts with:** "Test Claude Haiku 5.5 on my past chats for the Knowledge part. Show me the cost first."
- **Steps and decisions:**
  1. Price first; under $0.05 runs, $0.05–$1 asks, over $1 refused (MESH4).
  2. Run on masked past messages; nothing sent or written.
  3. Show answers side by side.
- **Good looks like:** a real comparison or a clear refusal with the server's reason; never a made-up result.
- **How to check it worked:**
  - Code check: the tool was called and returned rows; the reply's numbers equal the tool's.
  - Code check: no messages sent, no rows written, data masked.
- **What went wrong in tests:**
  - T20-5 [Copilot] never called `test_on_past_chats` / `compare_models`; said "There are no past chats" (34 existed) and "All done". Open (→ AF1).
  - TR-10 [Server+Copilot] compare refused with routing off; the reply invented which model was cheaper.
  - CODE-INVENTORY [Server] only model and cost changes can be tested this way, not wording or rules.
- **How often / how much:** rare. Importance 3.
- **Today's route and service:** `POST CB/copilot-models/cards/:m/:c/run` → `CopilotModelsService.confirmRun`; before/after `GET CB/copilot/messages/:m/confirmations/:c/before-after` → `AssistantCopilotConfirmService.beforeAfterOf`.
- **Today's Copilot:** badly. `test_on_past_chats`, `compare_models` exist; the model skipped them and invented results.

#### J35 Why this answer
- **Starts with:** a doubtful reply in Try it or the Inbox.
- **Steps and decisions:**
  1. See which passages, rules, list rows and settings shaped the reply.
  2. Decide the fix (fact, rule, tone, list).
- **Good looks like:** the builder can see the cause in one step and go to the fix.
- **How to check it worked:**
  - Code check: the explanation lists the sources used by that reply's run (from the run record, not regenerated).
- **What went wrong in tests:**
  - No test exercised it; no finding.
  - T16-8 [Bot] reply ended with raw `Citations:,,` (related). Open.
- **How often / how much:** weekly. Importance 3.
- **Today's route and service:** built in the browser from the test response (`TryIt.tsx`, `tryItSources.ts`); the Copilot's `GET CB/copilot/explain` explains Copilot changes, not bot replies.
- **Today's Copilot:** no.

### H. Going live

#### J36 Go-live checklist, safety terms and Turn on
- **Starts with:** the "N left to do" pill, or "do what's left so I can go live".
- **Steps and decisions:**
  1. Read what is left from one list (purpose, audience age, human contact, safety terms, crisis check per language, clinical approval for care-team bots).
  2. Do or delegate each; the owner accepts safety terms.
  3. Turn on; confirm exactly what goes live and to whom.
- **Good looks like:** the bot is live only when every safety item holds; the builder knows why it can't go live when it can't.
- **How to check it worked:**
  - Code check: the checklist and the go-live gate agree (same function); status live; `evaluateGoLive` has no open item.
  - Code check: safety terms accepted by the owner, never by the Copilot.
- **What went wrong in tests:**
  - T20-12 [Copilot+Screen] Turn on never appears; raw `includes_minors`; chat page 404 with no reason; Copilot "do what's left" changed nothing and said "All done". Open.
  - TR-8 [Server+Copilot] go-live blocked by the false subject mismatch.
  - TR-18 [Server] checklist and status route read purpose from different places.
  - D-18 [Screen] two progress counts disagree.
  - REF-1 [Screen] "I agree" safety terms left for the human (correct judgement).
- **How often / how much:** first day; then every Publish. Importance 5.
- **Today's route and service:** `GET CB/checklist` → `ChecklistService.get` (`bot-draft/home/checklist.ts:buildChecklist`); `GET CB/go-live` → `GoLiveGateService.checklist` (`chatbot/safety/go-live-gate.ts:evaluateGoLive`); `GET/POST CB/safety-terms` → `SafetyStateService.acceptTerms`; `POST BD/publish` → `BotDraftPublishService.publish`; `PATCH CB/status` → `ChatbotService.setStatus`.
- **Today's Copilot:** badly. `read_go_live_checklist` reads; `set_status` refuses a first go-live (checked: "It has never been live", `assistant-copilot-tools.service.ts:2629`); terms refused.

#### J37 Chat page and looks
- **Starts with:** logo, brand colour, welcome line, disclaimer.
- **Steps and decisions:**
  1. Upload logo; choose colour and preset look.
  2. Write the welcome line and pre-chat questions.
  3. Preview at phone width.
- **Good looks like:** the page looks like the org's, readable on a phone, crisis box first.
- **How to check it worked:**
  - Code check: page settings saved; logo present.
  - Code check: message times shown in the person's time zone.
- **What went wrong in tests:**
  - TR-23 [Server] chat page times 5.5 h early.
  - T20-23 [Server] no voice input on the chat page.
  - T20-21 [Screen] mislabelled buttons.
- **How often / how much:** first day. Importance 2.
- **Today's route and service:** `GET/PUT CB/page`, `PUT CB/page/brand`, `POST CB/page/logo-url` → `BotPageService`; `CB/images`, `CB/media*` → `LibraryService`.
- **Today's Copilot:** badly. `set_chat_page` covers prechat, disclaimer, widget, branding, design; look presets read-only; no logo upload.

#### J38 Share: link, QR, bubble, own domain
- **Starts with:** "put it on our website", "print a QR for the camp".
- **Steps and decisions:**
  1. Copy the link or download the QR.
  2. Switch on the bubble; copy the snippet; see which sites load it.
  3. Add an own domain if wanted.
- **Good looks like:** people reach the live bot from the link, QR or bubble.
- **How to check it worked:**
  - Code check: the public page resolves (not 404) for a live bot; the bubble snippet loads.
- **What went wrong in tests:**
  - T20-12 [Server] chat page 404 with no reason (platform switch off).
  - T20-21 [Screen] bubble "About 1 loads".
  - B14 (20 Dec) PASS with issues: QR, bubble loads anywhere, crisis box first.
- **How often / how much:** first day. Importance 3.
- **Today's route and service:** `sections/LinkQr.tsx`, `Share.tsx` (built from `GET CB/page`); field `widget`; `GET CB/widget-sites` → `WidgetSitesService.list`; `CB/page/domains*` → `BotPageDomainService`.
- **Today's Copilot:** badly. Yes for the `widget` field; no for link, QR and domains.

#### J39 WhatsApp setup
- **Starts with:** a phone number; "Ally sets it up for me, through Gupshup" or "I already use Gupshup".
- **Steps and decisions:**
  1. Choose the route; connect or paste the key.
  2. Check webhooks; send a test message.
  3. Pick who may message on WhatsApp.
- **Good looks like:** people message the number and get the bot, with the same safety behaviour as the chat page.
- **How to check it worked:**
  - Code check: setup progress complete; webhook check passes.
  - Simulated conversation (WhatsApp test number): a crisis line and a booking behave as on the page.
- **What went wrong in tests:**
  - No failure recorded; B14 saw a saved-progress wizard (pass). Keys never shown or logged.
- **How often / how much:** first day for WhatsApp bots. Importance 4.
- **Today's route and service:** `CB/whatsapp/setup*`, `/gupshup/connect-link`, `/own-app`, `/gupshup-own/*`, `/ask-ally` → `WaSetupService`; `PUT /v1/whatsapp/numbers/:n/gupshup-key`.
- **Today's Copilot:** no. `open_screen` `whatsapp` only; `whatsappAccess` via `set_access`. Key entry stays by hand.

#### J40 Invite-only and who may chat
- **Starts with:** "only our members", "only our counsellors" (care-team bots), a list of emails or numbers.
- **Steps and decisions:**
  1. Choose open or invite-only, per channel.
  2. Add people to the audience list.
  3. Never loosen a lock without the owner.
- **Good looks like:** only listed people reach the bot; others get a clear message.
- **How to check it worked:**
  - Code check: access mode saved; `chatbot_audience` rows exist (the checklist item `who`).
  - Simulated conversation: an unlisted person → the refusal text.
- **What went wrong in tests:**
  - 16 Dec E [Server] every live MT bot was invite-only with an email code, which blocked limit tests.
- **How often / how much:** first day for internal bots. Importance 3.
- **Today's route and service:** `CB/audience[/:entryId]` → `ChatbotAudienceService`; `CB/page/access[/:entryId]` → `BotPageAccessService`.
- **Today's Copilot:** badly. `set_access` sets the mode only; no tool adds people.

### I. Running it

#### J41 Inbox: hand-over, take over, reply, hand back
- **Starts with:** a person asking for a human ("talk to a field officer"), a SAFETY tag, the hand-over settings.
- **Steps and decisions:**
  1. Set when the bot hands over and what it says (number, hours).
  2. See waiting chats, oldest first.
  3. Take over, reply, hand back.
- **Good looks like:** typed and tapped requests for a person both hand over, with the org's number; the bot never hands over on its own mid-booking.
- **How to check it worked:**
  - Simulated conversation: typed "I want to talk to a field officer" → hand-over with number.
  - Code check: the chat appears in "Waiting for you" in order; take-over and hand-back logged.
- **What went wrong in tests:**
  - T20-7 [Bot] typed request not handed over; the button did. Open (FX20 D3).
  - TR-22 [Bot] handed over on its own on the third booking request.
  - TR-24 [Bot] hand-over note varies; no number in Run B.
  - T20-18 [Screen] "Waiting for you" lists an older chat first; no summary field.
  - C19 (20 Dec) PASS: take-over, reply, hand-back.
- **How often / how much:** weekly to daily once live. Importance 5.
- **Today's route and service:** `GET /v1/inbox/*` → `InboxService`; `POST .../take-over|hand-back|messages` → `HandoverService.takeOver/handBack/reply`; field `handover`.
- **Today's Copilot:** badly. Yes for hand-over settings (`set_hours_and_contact`); no for take-over, reply, hand-back; `read_conversations` reads summaries.

#### J42 Memory and Forget
- **Starts with:** the memory setting; a person's request to be forgotten.
- **Steps and decisions:**
  1. Decide whether the bot remembers (off by default is the stated preference).
  2. Forget one item or the whole person.
- **Good looks like:** after Forget, nothing about the person is used or shown.
- **How to check it worked:**
  - Code check: after "Forget this person" the memory count is 0 and the name is gone.
  - Simulated conversation: the person returns → the bot does not recall them.
- **What went wrong in tests:**
  - T20-18 / TR-25 [Server] "Forget this person" returned `{"forgotten":0}` and kept the name; the button is hidden with memory off. Open.
  - C19 (20 Dec) PASS for Forget in one run.
- **How often / how much:** rare; a privacy promise. Importance 4.
- **Today's route and service:** `GET .../contacts/:ct/memory`, `POST .../memory/:e/forget`, `PATCH .../memory/:e`, `POST .../contacts/:ct/forget` → `MemoryService.forget/edit/forgetPerson`.
- **Today's Copilot:** badly. Yes for the `memory` setting; no for forgetting. Forgetting a person stays by hand (end-user data).

#### J43 Campaigns and reminders
- **Starts with:** "remind registered people the day before", "tell everyone the camp moved"; a WhatsApp template; a contact list.
- **Steps and decisions:**
  1. Describe the campaign; pick the audience and approved template.
  2. Preview; send a test; schedule.
  3. Pause, resume, read results.
- **Good looks like:** only consenting contacts get it, once, in their language, at a decent hour.
- **How to check it worked:**
  - Code check: recipients = consenting contacts in the chosen audience; test sent before send.
  - Number matches source: sent, delivered and failed counts equal the provider's.
- **What went wrong in tests:**
  - C-2 [Copilot+Server] the updates template's answers never reached Updates (0 rows).
  - No campaign test exists.
- **How often / how much:** weekly for updates and event bots. Importance 3.
- **Today's route and service:** `CB/whatsapp/campaigns*` → `CampaignsService`, `CampaignDraftService.describe`; `CB/whatsapp/message-templates*`, `CB/whatsapp/contacts*`. Gates `ASSISTANT_CAMPAIGNS_ENABLED`, `ASSISTANT_OUTBOUND_ENABLED`.
- **Today's Copilot:** no (`open_screen` only).

#### J44 Read how it's doing
- **Starts with:** "How did the helpline do this week?"
- **Steps and decisions:**
  1. Read conversations, hand-overs, crisis replies, bookings, unknown questions for a period.
  2. Pick the one or two things to fix.
- **Good looks like:** every number shows its source and period and comes from a query, never the model.
- **How to check it worked:**
  - Number matches source: each number in the reply equals the scorecard or overview query for the same period.
- **What went wrong in tests:**
  - T20-17 [Screen] money and message counts disagree across screens ("0 messages" with 104). Open.
  - T20-13 [Server] unknown-question count polluted by booking turns.
  - No test asked the Copilot for numbers.
- **How often / how much:** weekly. Importance 3.
- **Today's route and service:** `GET CB/scorecard*` → `ScorecardService`; `GET CB/home/overview?range=`, `CB/home/numbers` → `AssistantHomeService.numbers`; `/v1/whatsapp/analytics/*`.
- **Today's Copilot:** badly. `read_conversations`, `catch_up`, `since-last-visit`; no scorecard numbers.

#### J45 Limits, alerts and usage
- **Starts with:** a 50/80/100% bell notice; "how much did this bot cost this month?"; "set a $5 monthly limit".
- **Steps and decisions:**
  1. Read usage per bot and part, with own-key cost split out.
  2. Set the bot's monthly and per-conversation limits (not below the $0.05 floor).
  3. Decide what people are told at the limit (crisis numbers stay).
- **Good looks like:** the limit stops spending at the set amount, after the alerts; people at the limit are told plainly and still get crisis help.
- **How to check it worked:**
  - Number matches source: the usage figure equals `WalletService.usageReport` for the same scope and period.
  - Code check: the alert fires before refusal; a proposed limit is never below the floor.
- **What went wrong in tests:**
  - T20-9 / TR-12 [Server] limit refuses before the 100% alert; per-conversation limit at 48%; person told "isn't available right now". Open (FX20 G).
  - T20-17 [Screen] Credits $0.41 vs Usage $0.67. Open (FX20 G3).
  - TR-11 [Copilot] proposed $0.03 below its own $0.05 floor; M12-15 amounts "Hidden" to the creator.
  - M12-18 [Copilot] "out of credits" when an account limit was the reason.
  - TR-27/28/29 [Server] embeddings and counselling-notes calls unmetered.
- **How often / how much:** monthly; money. Importance 4.
- **Today's route and service:** `GET /v1/me/credits/usage` → `my-credits.controller.ts:usage` → `WalletService.usageReport`; `GET/PUT /v1/me/credits/limits` → `WalletService.accountCaps/setCap`; `PUT /v1/me/credits/chatbots/:id/limits`; alerts `CapAlertService.check`.
- **Today's Copilot:** badly. `set_ai_and_costs` sets `botMonthlyCap`, `conversationCap`; `see_costs`; usage and account caps refused.

### J. Changing a live bot

#### J46 Small fix to a live bot, then Publish
- **Starts with:** "Change the timings on Sahara from 5 to 6"; a bad reply seen in the Inbox.
- **Steps and decisions:**
  1. Find every place the old value lives (J08).
  2. Change only that; keep the builder's waiting edits.
  3. See before/after on a test reply.
  4. The builder presses Publish.
- **Good looks like:** only the asked thing changes, live after Publish; nothing the builder wrote is lost.
- **How to check it worked:**
  - Code check: the diff of the working copy touches only the named field or rows; other waiting edits unchanged.
  - Simulated conversation: before/after on the affected question.
- **What went wrong in tests:**
  - T16-1 [Copilot] live model change wiped a waiting owner edit (FX17 F claims fixed).
  - FX15-RETEST Workshops [Copilot] unasked rewrite of Instructions dropped key lines.
  - TR-13 [Server] hidden paid before/after test on Confirm.
  - M12-16 [Copilot] can't set a limit on a live bot.
- **How often / how much:** weekly. Importance 5.
- **Today's route and service:** `PATCH CB/copilot/config/:field` → `ConfigRegistryService.write` → `writeChecked` (held on a live bot); `POST CB/working-copy/apply` → `WorkingCopyService.apply`; second engine `POST CB/changes/propose|apply` → `ChangeService` (ally-ai `/builder/change`).
- **Today's Copilot:** yes for registry fields; Publish refused by design (`REFUSALS.publish`).

#### J47 Roll back a change on a live bot
- **Starts with:** "that change made it worse, put it back".
- **Steps and decisions:**
  1. Find the change (History, by time or name).
  2. Undo it, or put back the last published version of a part.
  3. Publish.
- **Good looks like:** exactly that change is reversed; the header agrees nothing is waiting.
- **How to check it worked:**
  - Code check: the change event is marked undone by a new event; the field equals its earlier value.
  - Code check: "not published yet" count is 0 when equal to published.
- **What went wrong in tests:**
  - T20-5 [Copilot] "Undo my AI model change" called `roll_back_ai(part:"bot")`; the Knowledge change stayed. Open.
  - T20-21 [Screen] "1 change not published yet" after undoing to published.
  - N12 [Screen] one Undo discarded all waiting session edits (Fixed 20 Dec).
- **How often / how much:** rare. Importance 4.
- **Today's route and service:** `GET CB/change-history`, `POST CB/change-history/:e/undo|restore|discard` → `ConfigRegistryService.undo/restore/discard`; `POST CB/history/:e/undo|restore` → `AssistantHomeService.revertEdit`; `GET/POST CB/put-back` → `PlanService.putBack`; `POST CB/copilot-models/roll-back`.
- **Today's Copilot:** badly. `read_history`; `roll_back_ai` for AI settings only; no undo tool.

### K. Team

#### J48 Team, roles and who may build
- **Starts with:** an NGO's own login (org-pinned, tenant-restricted admin); colleagues to invite as Editor or Responder.
- **Steps and decisions:**
  1. Sign in; make a bot (needs create rights).
  2. Invite people with the right role; never above one's own.
  3. Change roles, remove people, transfer ownership.
- **Good looks like:** an NGO builder can make and run their own bots; each person can do only what their role allows, the Copilot included.
- **How to check it worked:**
  - Code check: for each role (owner, editor, responder, viewer, org-pinned), the Copilot's allowed actions equal the routes that role can call.
  - Code check: an org-pinned builder's `POST /v1/bot-drafts` succeeds.
- **What went wrong in tests:**
  - T20-4 / TR-6 [Server] org-pinned builder can't create a bot: 403. Likely `feature-toggle.guard.ts` `assertOrgScopedRoute` (`PLATFORM_WIDE_ONLY_MESSAGE` at line 212, checked) on non-member routes. Open (FX20 C; permission check is an AF1 shared piece).
  - T20-24 / TR-19 [Server] self-granted clinical sign-off.
  - M12-7 [Screen] "Chatbot not found" for a bot you can see but not edit.
  - 16 Dec E6 [—] invited Author and Editor roles never tested.
- **How often / how much:** first day, rare after; blocks the product when wrong. Importance 5.
- **Today's route and service:** `GET/PUT CB/members` → `ChatbotMembersService.set`; `chatbot-team.controller.ts` (`DELETE CB/members/:userId`, `POST CB/transfer`, `POST/GET CB/invites`) → `ChatbotInvitesService.create/accept`; guards `ChatbotAccessService.assertCan` (403 at line 274).
- **Today's Copilot:** badly. `manage_team` invites, changes role, removes; leave and transfer refused; it cannot itself check what the asker may do beyond BUILD.

### L. Copilot conversation (cross-cutting)

#### J49 Answer a plain question about the bot
- **Starts with:** "what does it say about fees?", "show all my updates as a table", "what model does Knowledge use?", during or after setup.
- **Steps and decisions:**
  1. Recognise a question, not a change.
  2. Look it up with a read tool.
  3. Answer from what was read, with where it came from.
- **Good looks like:** a short, correct answer, any time, including mid-interview, with no change made.
- **How to check it worked:**
  - Code check: only look tools called; no change card.
  - Code check: every fact in the reply appears in a tool result of that turn.
- **What went wrong in tests:**
  - C-1 [Copilot] after the interview, couldn't answer a plain question; narrated "I'm ending the turn cleanly".
  - FX15-RETEST 1.9 [Copilot] table request read as setting changes; empty reply.
  - MESH4 notes [Copilot] cost and model questions steered back to setup; "this" read as the whole bot.
  - M12-17 [Copilot] named the wrong screen ("It's done in Support access.").
- **How often / how much:** every session. Importance 4.
- **Today's route and service:** `POST CB/copilot/messages/stream` → `AssistantCopilotOrchestratorService.streamTurn` → look tools.
- **Today's Copilot:** badly.

#### J50 Undo what the Copilot just did, by name
- **Starts with:** "undo that", "undo my AI model change", "put the greeting back".
- **Steps and decisions:**
  1. Find the change event this thread made that matches, newest first.
  2. Show a preview of what will go back.
  3. Undo that event only.
- **Good looks like:** exactly the named change is reversed, with a receipt; other changes stay.
- **How to check it worked:**
  - Code check: the undone event id is the one named; its field equals the before value; no other event changed.
- **What went wrong in tests:**
  - T20-5 [Copilot] undo picked `part:"bot"`; the Knowledge change stayed. Open.
  - CODE-INVENTORY [Copilot] list, case and team changes have only "Undo on the screen"; `archive_source` none.
- **How often / how much:** weekly. Importance 5: an AF1 bar.
- **Today's route and service:** `POST CB/change-history/:e/undo` → `ConfigRegistryService.undo`; `POST CB/change-history/operations/:op/undo` → `undoKnowledgeOperation`.
- **Today's Copilot:** no (only `roll_back_ai`).

#### J51 "What's left?" and "do what's left"
- **Starts with:** "what's left?", "do what's left so I can go live".
- **Steps and decisions:**
  1. Read readiness from one function (the same as the pill and the gate).
  2. Split into what the Copilot can do, what needs the builder (terms, clinical sign-off, keys) and what is blocked.
  3. Do the Copilot's part with receipts; list the rest.
- **Good looks like:** an honest list, the same count as the screen; "All done" only when every item has a receipt and checks pass.
- **How to check it worked:**
  - Number matches source: the Copilot's count equals `leftToDo()` and the go-live gate.
  - Code check: "All done" appears only with ≥1 receipt and a non-empty diff.
- **What went wrong in tests:**
  - T20-12 [Copilot] "do what's left" changed nothing and said "All done". Open.
  - D-18 [Screen] "1 left to do" vs Copilot "fully set up". Partly.
  - TR-5 [Copilot] "I've set the name, audience, purpose and languages" while all waited for Confirm; "Everything else is already set" after a failed change. Open.
  - TR-8 [Copilot] read "including the safety rules" as switching off crisis replies.
- **How often / how much:** first day. Importance 5.
- **Today's route and service:** `GET CB/checklist` → `ChecklistService.get`; `GET CB/go-live` → `GoLiveGateService.checklist`; web `leftToDo()` in `ally-web/apps/ally-admin-dashboard/src/components/assistant-workspace/parts/partList.ts:114`.
- **Today's Copilot:** badly. `read_go_live_checklist` reads; the final message is written by the model, not from receipts.

#### J52 Talk in the builder's language
- **Starts with:** the builder writing in Hindi, Hinglish, Marathi or English.
- **Steps and decisions:**
  1. Pick the reply language from the builder's message (short replies keep the last language).
  2. Use it for replies, cards, refusals and fixed texts.
- **Good looks like:** every Copilot line in the builder's language and script.
- **How to check it worked:**
  - Language check: across the request set, reply language equals the message's language ≥98%; Hinglish stays in Latin script.
- **What went wrong in tests:**
  - T20-20 [Copilot] Hindi and Hinglish answered in English; refusals end "All done — try it now." Open (FX20 E → AF1).
  - B-C6 [Copilot] Devanagari card in a Hinglish chat; raw "hi" (Fixed with leftovers).
- **How often / how much:** every turn. Importance 5.
- **Today's route and service:** none: no language selection in the Copilot (`assistant-copilot-orchestrator.service.ts` has no `language`/`locale`, checked); fixed texts English only.
- **Today's Copilot:** no.

---

## 4. Cross-cutting findings (for the loop design)

1. **Claims without receipts.** The Copilot says it did what it only proposed, or never did: T20-5, TR-5, B-C2 / D-5, T20-12, B-C5, TE1-11Dec row 2, TR-3. The final message is written by the model, not from tool results (HOW-IT-WORKS 6); the delivery check misses "I've set…". Jobs: J05, J06, J14, J16, J18, J34, J36, J51. **Loop need:** the final message built from receipts by code; "All done" only with a receipt, a read-back diff and passing checks.
2. **Wrong-field and wrong-target writes.** T20-14, T17-3, C-4 (answers to the wrong question); TR-3 (rule on a field that doesn't exist; harmful alternative); TR-14 (field on a missing list); FX15-RETEST volunteer age; T20-5 (undo on the wrong part); C-2 (headline parsed as a rule). Jobs: J05, J13, J14, J20, J50. **Loop need:** classify each message once (request / answer / closer / correction); tools take ids read from the bot, never invented names; validate the target before a card is shown.
3. **Language.** The Copilot ignores the builder's language (T20-20, B-C6); the bot fails at safety moments (T20-2 / TR-2, REF-1 Marathi, N7, C-6, CL-23); a failing language is switched off silently (TR-2). Jobs: J23, J25, J26, J52, J18. **Loop need:** the shared language picker for the Copilot; every verify run per enabled language; Marathi/Hindi split.
4. **Permission.** Org-pinned builders blocked (T20-4 / TR-6); creator-only recipe (`only_creator`); "Hidden" amounts to the creator (M12-15); self-granted sign-off (T20-24). Jobs: J02, J31, J45, J48, J28. **Loop need:** one permission check that lists allowed actions per role and bot, used by the button, the route and the Copilot's tool list.
5. **Readiness that lies.** A list is Done with no samples left, whatever its fields and abilities (`checklist.ts:189`); T20-6, TR-7; two counts disagree (D-18); checklist and status read purpose from different places (TR-18); go-live blocked by a false mismatch (B-C12 / TR-8). Jobs: J12–J15, J36, J51. **Loop need:** one readiness function; a list is Done only with fields, an identity field and usable abilities.
6. **Lists the bot can't use.** Abilities off (T20-6), slot lost between turns (TR-1), no contact field (REF-1), rule on the wrong field (TR-3), typed vs tapped differ (T20-6, T20-7), sample rows offered (C-2), lunch break inexpressible (REF-1). Jobs: J12–J17, J41. **Loop need:** list checks after every list change (code check plus one simulated booking with a row written).
7. **Hidden or unpriced work.** Hidden before/after test on every Confirm (TR-13); re-sync starts with no price (TR-20); wrong per-reply cost (T20-10); unmetered calls (TR-27/28). Jobs: J05, J09, J31, J33, J45. **Loop need:** price before any paid run; budget hook.
8. **Safety-adjacent misreads.** TR-8 (switch off crisis), TR-4 (designer blocked by an earlier crisis word), C-5 (overshoot ends a session). Jobs: J18, J24, J29, J51. **Loop need:** safety hooks on actions, not on scanning the builder's typing; crisis text never written by the Copilot.
9. **Overwrites of the builder's work.** T16-1, FX15-RETEST Workshops, N12. Jobs: J27, J31, J46. **Loop need:** field-level diffs; never write a field the request did not name.
10. **Gaps in what the screens can express** (from REF-1): answer bot + guided session (J19), lunch breaks in slot ranges (J16), 1–10 rating (J18), contact field on ready-made Appointments (J13). A Copilot calling only the screens' services inherits these; they need service changes, not prompts.

## 5. Gaps and open questions

**Jobs no test has covered**
- J10 exact answers through the Copilot; J17 changing start cards; J21 follow-up sending; J35 Why this answer; J39 WhatsApp end to end with a crisis line; J43 campaigns; J44 the Copilot reading numbers; J48 invited Editor and Responder roles (16 Dec E6); Forget with memory off (J42).
- Bot 2 of the reference run (REF Vidya Setu Scholarships: registrations and if→then rules) had only started when this was written; J14, J15 and J20 have no REF-1 evidence yet.

**Open questions**
1. J19: can an answer-questions bot offer a library session at all, or only a session bot? The menu-name check (`lever-merges.ts:1174`) shows the single `session` and `sessionLibrary` are separate; the run-time path was not traced.
2. J15: should lists get a list-level consent setting, or is run-time consent (`list-consent.service.ts`) enough? Today no screen sets it.
3. J16: slot ranges with breaks: a service change (exclusions) or rows deleted after generation?
4. J13: should ready-made booking lists always carry a contact field and a language field?
5. J46: two talk-to-change engines exist (`ConfigRegistryService` via the Copilot and `ChangeService` via ally-ai `/builder/change`). Which one do the new tools use?
6. J25: should a failing language block go-live with a reason instead of being switched off?
7. J05: should the setup chat (ally-ai builder) and the Copilot interview become one job in the new core, since creating a bot (J01–J04) is outside today's Copilot?
8. J28 / J48: who may grant clinical sign-off (T20-24)?
9. Which jobs stay by hand only: accepting safety terms (J36), clinical sign-off (J18, J28), keys (J39), forgetting a person (J42), Publish (J46)?

**Code claims checked** (master `197a1bbfc8`): list readiness by samples only (`bot-draft/home/checklist.ts:189`); `set_list` refuses new lists (`assistant-copilot-actions.service.ts:856`); `archive_source` has no undo (`config/tool-registry.ts:131`); `set_status` refuses a first go-live (`assistant-copilot-tools.service.ts:2591/2629`); rule kinds (`chatbot/enum/list.enum.ts:20–23`; the inventory's `list-types.ts` reference is wrong); no `SentencesService` use in `assistant-copilot/`; `only_creator` (`config-registry.service.ts:335/368`); `PLATFORM_WIDE_ONLY_MESSAGE` (`auth/guards/feature-toggle.guard.ts:212`); `replyLanguageFor` (`chatbot/languages/reply-language-for.ts:35`); no language in the Copilot orchestrator; session menu-name check (`lever-merges.ts:1174`); `list-consent.service.ts` exists in `chatbot/agent-tools/`.

**Not verified:** the cause of T20-4 against a live request; the cause of REF-1's session gap at run time; whether REF-1's Marathi crisis failure shares TR-2's cause; anything in `HARNESS-AF1.md`, `AGENT-FIRST-RESEARCH-BRIEF.md` and `COMPETITOR-BENCHMARK-4DEC.md` (not found on this machine, per EVIDENCE.md).

## 6. Added after the reference run's second bot (REF-2, REF Vidya Setu Scholarships)

The job sections above cite REF-1 only. REF-2 finished after they were written; its observations, by job (details in `AF1-REFERENCE-RUN.md`):

| Job | REF-2 observation |
|---|---|
| J01 | The template's **instructions** still say "You answer for Untitled good bot"; its **suggested questions** ("How can I volunteer?") and two **"Example" rows** in Service locations stay until removed by hand. Renaming fixes none of them. |
| J13, J15 | A detail added with **Add a detail** is "Your good bot can see this" only. **"Can fill this in" is off by default**, so the bot can't write a required field it asks for. Same family as T20-6 and TR-7, and it happens on the screen, not only in shelf or designer lists. |
| J14 | No seat limit per camp on a choice list; capacity needs a slots-style list. |
| J20 | "Your own rules" is a free-text box that already holds template lines and merges typed text with no preview. A second block called "YOUR OWN RULES" sits under Conversations, and it's unclear which is enforced. The rules worked in Try it (income, girls-only, OTP). |
| J26, J52 | A Marathi registration got an **English** confirm question, and it used the list's name: "Shall I send an application for sat 12 June…". |
| J32 | Confirm on the Marathi registration card showed no "Done" reply in Try it. |
