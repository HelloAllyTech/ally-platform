Stack running from: master

# UX3 hunt: where owner screens say something untrue, contradict each other, or point to the wrong next step

## What I tested

- **Account:** shehbaz.sayed+ss@helloally.ai (owner of Annapurna Food Bank), local stack at http://localhost:8081, Playwright (headed Chromium) at 1440 px and 390 px. No code changed, no containers touched, no migrations.
- **Test document:** `sahara-shelter.pdf` (2 pages, fictional night shelter in Nagpur, one Hindi line), plus two bad files made for the failure state: `empty-file.pdf` (0 bytes) and `corrupt-notes.pdf` (random bytes behind a PDF header). All three are in this folder.
- **New assistant:** **Sahara Shelter, Nagpur** (`/assistants/8e5b7eec-a3b1-4799-8a19-84b775f62135`, chat page `/chat/3wx0eoqe`), made from the **Donors and volunteers** template with the PDF. It's left in place, **ON**, with 1 invited person (the owner) and 1 conversation.
- **Annapurna Food Bank:** looked at only (list card and home), not changed.
- **States I created, in order** (screenshot prefix in brackets):
  1. Set up with **1 of 4 answers** (3 cleared on purpose) [st01]
  2. Tried to answer the skipped ones [st02]
  3. Sources **failed among good ones**: unreachable website + corrupt PDF + empty PDF next to the good PDF [st03]
  4. **Read again**, then **removed** the corrupt file. Only the bad website was left failing [st04]
  5. **Fixed** by adding a reachable site (example.com) [st05]
  6. Lists: **1 sample row left**, then **replaced** [st06–st07]
  7. Safety settings **partly done** (audience only, then + contact), then **done** (accepted terms) [st08–st10]
  8. Safety test **run** (English) [st11], then Hindi turned on so it was **partly tested** [st12], then **passed** in both [st13]
  9. **Turned on with nobody invited** [st13]
  10. **Changed the greeting while live**, checked the chat page, then **Publish changes** [st14, st19]
  11. **Added 1 person**, **copied the link** [st15–st16]
  12. **First real conversation** on the chat page as the invited person [st17–st18]
  13. **Paused**, checked the chat page, then **turned it on again** [st20–st21]
  14. Ran **Test with 10 common questions** [st21]
  15. Also: Plan and usage, Plan and credits, Team, Inbox, Share, What it knows, Lists.
- After every change I checked: the checklist item and its line, the stage count, the ring, the NEXT card, the Home status card, the list card, the header badge and the item's own page, **first without reloading, then after a reload**.

All screenshots are in `screenshots/`. `stNN-…-home-1440.png` is the home after a reload; `…-noreload-1440.png` is the same screen before reloading; `…-listcard-1440.png` is the assistant's card in the Assistants list.

---

## Findings

Severity: **Misleading** = tells the owner something untrue or sends them the wrong way. **Confusing** = two places disagree, or the owner can't tell what's true. **Polish** = wording or display.

### U1 (known): partly unreadable sources show as a red total failure

Reproduced on the new assistant. One good PDF plus one bad file gives a red **"Didn't work · A file couldn't be read"**, the item counted as not done (ring 3 → 2 of 13), and NEXT **"Add a website or document"** as if nothing had been added. Screenshots: `st03-after45s-home-1440.png`; Annapurna `u1-home-checklist.png`. The "√" tick glyph shows on every screenshot. The header claim is confirmed false and is filed as **U10**.

---

### U2: Misleading. "Your answers" can never be finished once a question was skipped, so NEXT is stuck on it for good

| | |
|---|---|
| **Screen** | Checklist "Your answers", NEXT card, ring, Edit → Your answers |
| **State** | Set up from a template with any question skipped (here 1 of 4 answered) |
| **Steps** | 1. Set up from "Donors and volunteers" and clear 3 of the 4 found answers. 2. On Edit → Your answers, press **Answer it** under a skipped question. 3. Add knowledge or do anything else. 4. Go back to Home. |
| **Shows** | **Answer it** opens What it knows (the facts list), where nothing records an answer (`st02-answer-open-0.png`). The item stays **"! Your answers · 1 of 4 answered"** for good. NEXT is **"Your answers · Fill in your answers"** at every later stage: after it was on, with nobody invited, paused, everything else done. The ring tops out at **"12 of 13 done"** and the "Ready" strip never appears (`st19-published-home-1440.png`, `f-home-390.png`). |
| **Should show** | **Answer it** opens the question with a text box and **Save**. After saving: "2 of 4 answered". A skipped question is a choice, not a fault: show "1 of 4 answered · 3 skipped" in amber, count the item as done, and keep it out of NEXT. |
| **Severity** | Misleading |
| **Screenshots** | `st01-item-answers-1440.png`, `st02-answer-open-0.png`, `st19-published-home-1440.png`, `f-home-390.png` |

### U3: Misleading. NEXT points at the first "needs you" item in list order, not at what actually stops people using it

| | |
|---|---|
| **Screen** | NEXT card vs Home status card vs checklist |
| **State** | Any later state while U2 holds, e.g. **on with nobody invited**, **paused**, **Hindi not safety-tested** |
| **Steps** | 1. Turn it on without adding anyone. 2. Look at Home. 3. Pause it. 4. Look again. |
| **Shows** | On with nobody invited: Home card **"Nobody can chat yet: add people under Share → Who can use it."**, but NEXT says **"Your answers"**. Paused: checklist **"! Turn it on · Paused"** and Home card **"Your assistant is paused…"**, but NEXT still says **"Your answers"**. With Hindi untested, the checklist shows **"! Safety test · Not tested yet: Hindi"**, but NEXT says **"Your answers"**. |
| **Should show** | NEXT picks what blocks people first: failed → paused or nobody can chat → safety → the rest. For example: **"NEXT · Who can use it · Nobody can chat yet. Add the people who can use it. [Add people]"**, and when paused: **"NEXT · It's paused · People see that it's away. [Turn it on]"**. |
| **Severity** | Misleading |
| **Screenshots** | `st13-on-nobody-home-1440.png`, `st20-paused-home-1440.png`, `st12-hindi-untested-home-1440.png` |

### U4: Misleading. Running the safety test ticks "Try it" and "Test with common questions"

| | |
|---|---|
| **Screen** | Checklist stage 4 "Practise", ring, Test it page |
| **State** | Safety test run; Try it and common questions never used |
| **Steps** | 1. With "Try it" and "Test with common questions" both not started (5 of 13), press **Run the safety test**. 2. Reload Home. |
| **Shows** | **8 of 13 done**: "✓ Try it · Done" and "✓ Test with common questions · Done" (`st11-safety-running-home-1440.png`). The Test it page still shows no common-questions run, just the button (`st11-safety-result.png`). Database: 1 checkup run and `last_tested_at` set, both written by the safety test. |
| **Should show** | Only "Safety test" changes. "Try it" stays "Not started" until the owner sends a message in Try it, and "Test with common questions" stays "Not started" until that test runs. |
| **Severity** | Misleading |
| **Screenshots** | `st10-terms-home-1440.png` (before, 5 of 13), `st11-safety-running-home-1440.png` (after, 8 of 13), `st11-safety-result.png` |

### U5: Misleading. "Share the link" only ticks when someone chats, not when the owner shares

| | |
|---|---|
| **Screen** | Checklist "Share the link", ring, NEXT |
| **State** | On, 1 person added, link copied, no chat yet |
| **Steps** | 1. On Share → Who can use it, press **Copy link** (the clipboard held `http://localhost:8081/chat/3wx0eoqe`). 2. Reload Home. |
| **Shows** | **"Share the link · Not started"**, 10 of 13. It ticks only together with "First conversation", once a chat happens, so the two items are the same check. |
| **Should show** | "✓ Share the link · Copied" after **Copy link** or **Share on WhatsApp**. Otherwise merge it into "First conversation" ("Share the link and get your first chat"). |
| **Severity** | Misleading |
| **Screenshots** | `st16-copied.png`, `st16-link-copied-home-1440.png`, `st18-first-chat-home-1440.png` |

### U6: Misleading. A website that can't be reached is reported as "A file couldn't be read", can't be found or removed, and stays red after every file is fine

| | |
|---|---|
| **Screen** | Checklist "What it reads from" line, NEXT card, What it knows, Edit → What it reads from |
| **State** | Good PDF plus an unreachable website; the corrupt file already removed |
| **Steps** | 1. On Edit, add `sahara-shelter-nagpur-nonexistent.org` and press **Read it**. 2. Remove the corrupt file on What it knows. 3. Reload Home. |
| **Shows** | Still red **"Didn't work · A file couldn't be read"**, and NEXT **"A file couldn't be read · Add a website or document"**. What it knows lists only "sahara-shelter · Ready" and never mentions the website. Only Edit says "We couldn't reach that website", with no Remove or Try again. The only way out was adding a different website, which silently replaced it. |
| **Should show** | Line: **"1 document read · website couldn't be reached"** in amber. What it knows lists the site: "sahara-shelter-nagpur-nonexistent.org · Couldn't reach it. Check the address. [Try again] [Remove]". |
| **Severity** | Misleading |
| **Screenshots** | `st04-corrupt-removed-home-1440.png`, `st04-edit-readsfrom.png`, `st03-knows.png` |

### U7: Misleading. "Add a website or document" goes to a page with no way to add one

| | |
|---|---|
| **Screen** | NEXT card for "What it reads from"; checklist items "What it reads from" and "What it learned" |
| **State** | Sources not started or failed (Annapurna and Sahara) |
| **Steps** | Press **Add a website or document** on the NEXT card, or the checklist item. |
| **Shows** | What it knows opens at the top: summary, source rows, then 31+ facts. No add control is in view. Upload is at the very bottom, below every fact (`st03-knows-bottom.png`). Adding a website is only on Edit. |
| **Should show** | Open straight on an add panel: **"Add a website [address] [Read it] · Add a document [Choose a file]"**, at the top of What it reads from. |
| **Severity** | Misleading |
| **Screenshots** | `st02-sectionknowledgepartknows.png`, `st03-knows-bottom.png` |

### U8: Misleading. Checklist items and buttons open the right section but the wrong place in it

| | |
|---|---|
| **Screen** | Checklist items, NEXT buttons, Home "Finish setup and go live" |
| **State** | Any; seen not started and done |
| **Steps** | Press each checklist item (13 screenshots `st01-item-*-1440.png`). |
| **Shows** | **Turn it on**, **Name and greeting** and **Finish setup and go live** open the top of Edit (Your answers). The "Before you turn it on" list and **Turn it on** button are at the very bottom of a long form. **Who can use it** and **Share the link** both open the top of Share ("Your own web address", then "Page"). "Who can use it" is the 12th block down, and there is no link to copy until someone is added. **Safety settings** opens Settings, but the item only completes after **"I agree"** to the safety terms, which is only on Edit (`st10-before-agree.png`). |
| **Should show** | Each item scrolls to and highlights its own block: "Turn it on" → "Before you turn it on"; "Who can use it" → the Who can use it block; "Share the link" → Copy link / Share on WhatsApp; "Safety settings" → Settings, with "Read and accept the safety terms [I agree]" there too. |
| **Severity** | Misleading |
| **Screenshots** | `st01-item-turn_on-1440.png`, `st01-item-who-1440.png`, `st08-golive.png`, `st10-before-agree.png` |

### U9: Misleading. "Safety settings" says "Not started" when 3 of the 4 required settings are done, and never says which one is missing

| | |
|---|---|
| **Screen** | Checklist "Safety settings", stage count, ring, NEXT text vs Edit "Before you turn it on" |
| **State** | Audience + contact + purpose set; terms not accepted |
| **Steps** | 1. Settings: choose **Adults only** and save a phone number. 2. Reload Home. 3. Compare with Edit → "Before you turn it on". |
| **Shows** | Home: **"○ Safety settings · Not started"**, "3 · Keep people safe 0/2". Edit, same moment: "✓ who will use it ✓ reach a person ✓ what it's for ○ Read and accept the safety terms". The NEXT text names only two of the four ("Say who will chat with it and how people can reach a person"). |
| **Should show** | **"! Safety settings · 3 of 4 · Accept the safety terms"** (amber, "Needs you"), opening the "I agree" box. |
| **Severity** | Misleading |
| **Screenshots** | `st08-settings-audience-set.png`, `st09-safety-contact-home-1440.png`, `st09-setup-page.png` |

### U10: Misleading. "ON · Changes save as you go" on a live assistant whose changes are actually drafts

| | |
|---|---|
| **Screen** | Header (every section), Home card, list card vs Edit |
| **State** | Live; greeting changed, not published |
| **Steps** | 1. With it on, change the greeting on Edit. 2. Look at the header, Home and the list. |
| **Shows** | Header **"ON · Changes save as you go"**, still showing the old greeting. Edit, halfway down: **"2 changes are saved as a draft. Try it uses them; people don't yet. [Publish changes]"**, after **one** edit. Nothing on Home, the header or the list card says a draft is waiting. **Publish changes** shows "Checking and publishing…" for about a minute. If you leave, nothing tells you it finished. |
| **Should show** | Header: **"ON · 1 change not published yet · [Publish changes]"**. Once published: "ON · Everything's published". The count matches the number of fields changed. When publishing ends: "Published. People see your changes now." |
| **Severity** | Misleading |
| **Screenshots** | `st14-header-after-greeting-edit.png`, `st19-publish-click.png`, `st19-published-home-1440.png` |

### U11: Misleading. "Greeting: the first thing people see" and "Disclaimer: shown before every chat" aren't shown on the chat page

| | |
|---|---|
| **Screen** | Edit → Greeting, Settings → Disclaimer vs the chat page |
| **State** | Live, signed in as the invited person; before and after publishing a new greeting |
| **Steps** | 1. Open `/chat/3wx0eoqe`, sign in as the invited email. 2. Change the greeting and publish. 3. Open a new chat. |
| **Shows** | The chat page shows neither the old nor the new greeting, and not the Settings disclaimer ("This is an automated assistant. It is not a crisis service…"). It shows the fixed line "You are chatting with an AI assistant. The AI and people at Sahara Shelter, Nagpur may read this chat." and suggested questions. The greeting appears only in Try it and the admin header. |
| **Should show** | Either show the greeting as the first message on the chat page, or label the field honestly: **"Greeting · Shown in Try it and on WhatsApp. Your chat page shows your welcome line instead."** Remove the Disclaimer box, or label it "Not shown on your chat page. Ally's safety notice is shown instead." |
| **Severity** | Misleading |
| **Screenshots** | `st17-chat-greeting-live-before-publish.png`, `st19-chat-after-publish.png`, `st08-settings-audience-set.png` |

### U12: Misleading. A set-up assistant stays "UNFINISHED · Continue setup", and that link reopens the old setup screen

| | |
|---|---|
| **Screen** | Assistants list card; setup screen |
| **State** | Set up and on its home (3 of 13, "NOT ON YET") |
| **Steps** | 1. Finish setup. 2. Go to Assistants. 3. Press **Continue setup**. |
| **Shows** | Card: **"UNFINISHED · Continue setup"** while the header says "NOT ON YET". The link opens `/assistants/new/<draft>` (the old one-page setup form), not the home with its checklist. Also, reloading the setup screen mid-way (template chosen, PDF read) drops you back to **"How would you like to start?"**. |
| **Should show** | Card: **"NOT ON YET · 3 of 13 done · [Open]"**, opening the home. Reloading setup returns to the same step. |
| **Severity** | Misleading |
| **Screenshots** | `st01-listcard-1440.png`, `f-continue-setup-target.png`, `setup-continue-lands-on-start.png`, `setup-reload-lost-template.png` |

### U13: Confusing. Four words for the same state

| | |
|---|---|
| **Screen** | List card, header, Home card, Plan and usage |
| **State** | Not on yet, on, paused |
| **Shows** | Not on yet: list **"UNFINISHED"**, header **"NOT ON YET"**, Home **"isn't live yet"**, Plan **"NOT PUBLISHED"**. On: list **"LIVE"**, header **"ON"**, Home **"It's on"**, Plan **"PUBLISHED"**. |
| **Should show** | One pair everywhere: **"On" / "Not on yet" / "Paused"**. |
| **Severity** | Confusing |
| **Screenshots** | `st01-listcard-1440.png`, `st13-on-nobody-listcard-1440.png`, `f-Plan-and-usage-1440.png` |

### U14: Confusing. The list card and Home card disagree with the checklist and never show a problem

| | |
|---|---|
| **Screen** | Assistants list card, Home status card |
| **State** | (a) 1 person invited, no chats; (b) source failed; (c) Annapurna |
| **Shows** | (a) Card **"0 people"** while the checklist says **"Who can use it · 1 person"**. "people" on the card means people who chatted. (b) With a red failed source and a sample row, the card shows nothing wrong, and the Home status card only says "isn't live yet". (c) Annapurna: card "1 people" vs checklist "2 people". |
| **Should show** | Card: **"1 chat · 1 person can use it"**, and a problem line when one exists: **"! 1 file couldn't be read"**. The Home card lists the same problem as the checklist. |
| **Severity** | Confusing |
| **Screenshots** | `st15-who-1-listcard-1440.png`, `st03-after45s-listcard-1440.png`, `_anna-list-1440.png` |

### U15: Confusing. The checklist, ring and NEXT don't update until you reload, and the go-live list once said "Ready" when it wasn't

| | |
|---|---|
| **Screen** | Checklist, ring, NEXT, Edit "Before you turn it on" |
| **State** | Seen after: adding a bad file, replacing a sample row, pausing, accepting terms, running the safety test, turning on Hindi |
| **Shows** | (a) After the bad file was added, the same screen still said **"✓ What it reads from · 1 document"** and 3 of 13. After a reload: red, 2 of 13. (b) After replacing the sample: still "1 sample to replace". (c) Paused: header "PAUSED" but checklist "✓ Turn it on · Done". (d) Right after ticking Hindi, the gate said **"✓ Run the crisis check… Ready to turn on"** with only English listed. After a reload: "Hindi · Not tested yet · It can't be turned on yet". |
| **Should show** | Every change refreshes the checklist, ring, NEXT and gate at once. |
| **Severity** | Confusing (d is close to Misleading) |
| **Screenshots** | `st03-busy-noreload-1440.png`, `st07-sample-replaced-noreload-1440.png`, `st20-paused-noreload-1440.png`, `st12-hindi-on.png`, `st12-gate.png` |

### U16: Confusing. "What it learned" ticks itself as soon as facts exist, though its job is "check what it learned"

| | |
|---|---|
| **Screen** | Checklist "What it learned", ring |
| **State** | Right after setup; the owner hasn't looked at any fact |
| **Shows** | **"✓ What it learned · Done · 31 facts"**. The NEXT wording for this item is "Check what it learned from what it read. Correct anything that's wrong." |
| **Should show** | "What it learned · 31 facts to check" (not done) until the owner opens it and presses **"Looks right"**. Or rename the item "It learned 31 facts" and drop "check". |
| **Severity** | Confusing |
| **Screenshots** | `st01-home-1440.png` |

### U17: Confusing. Failed files: the empty file vanishes; the only trace is a raw error under a hidden tab, naming the wrong file

| | |
|---|---|
| **Screen** | Edit → What it reads from, Edit → "Tell Ally in your words", What it knows |
| **State** | Empty PDF and corrupt PDF uploaded next to the good one |
| **Shows** | The empty file appears nowhere: not on Edit, not on What it knows, not in the checklist. The only trace is in the "Tell Ally in your words" tab: **"fileSize must not be less than 1"**, then "I couldn't read corrupt-notes. Try adding it again." The corrupt file shows on Edit as "Couldn't read", with no reason and no Remove. What it knows gives the raw parser text **"Could not open the PDF (Invalid PDF structure.)"**. "Read again" says only "Nothing changed." |
| **Should show** | Next to the upload: **"empty-file.pdf is empty (0 bytes). Choose another file."** For the corrupt one: **"corrupt-notes.pdf couldn't be opened. It may be damaged. [Remove] [Try again]"**. After "Read again" fails: "Still couldn't read it." |
| **Severity** | Confusing |
| **Screenshots** | `f-empty-file-raw-error.png`, `st03-edit-readsfrom-busy.png`, `st03-knows.png`, `st04-read-again.png` |

### U18: Confusing. Paused: "Your page is on" vs "isn't available right now"

| | |
|---|---|
| **Screen** | Share → Page, Home card vs chat page |
| **State** | Paused |
| **Shows** | Share → Page: **"Your page is on · Your assistant is paused, so people who open it see a note that it's away."** The chat page shows **"This assistant isn't available right now. If you're in danger, call 112 now…"** plus crisis numbers and "Try again", not a note that it's away. |
| **Should show** | Share: **"Your page is paused. People see: 'Sahara Shelter's assistant is away right now.'"** (the exact text people get). The Home card quotes the same line. |
| **Severity** | Confusing |
| **Screenshots** | `st20-paused-home-1440.png`, `st20-chat-paused.png` |

### U19: Confusing. "How it's doing" hides small numbers, and the panel right below shows them exactly

| | |
|---|---|
| **Screen** | Home → How it's doing vs This week |
| **State** | 1 conversation (Sahara); 2 conversations (Annapurna) |
| **Shows** | Sahara: **"Conversations · Fewer than 5"**, "Answered from your information · – · too few to say". Directly below: **"This week · 1 conversations. 100% answered with a source."** Annapurna: "Conversations · Fewer than 5" and "Handed to a person · Fewer than 5" vs "This week · 2 conversations … Handed to a person 1". |
| **Should show** | Apply the same small-number rule to both panels: "This week · fewer than 5 conversations", or show exact counts in both. |
| **Severity** | Confusing |
| **Screenshots** | `st18-how-its-doing.png`, `_anna-home-1440.png` |

### U20: Confusing. "Share its link" offered before it's on

| | |
|---|---|
| **Screen** | Home → How it's doing and This week |
| **State** | Not on yet |
| **Shows** | **[Share its link]** and "No conversations yet this week. Share your link to get started." The link only works once it's on and people are added. |
| **Should show** | Not on yet: "Nobody has chatted yet. Turn it on and add people first. [Finish setup]". |
| **Severity** | Confusing |
| **Screenshots** | `st01-home-1440.png` |

### U21: Confusing. Plan and usage vs Plan and credits give different money and don't add up

| | |
|---|---|
| **Screen** | Account menu → Plan and usage, Plan and credits |
| **State** | Any |
| **Shows** | Plan and usage: **"Used this month · $0.56 of $10.00"**. Plan and credits: **"Granted $100.00 · Used $0.56 · Free balance $93.41 · Set aside for chatbots $4.00"** (100 − 0.56 − 4.00 = 95.44, not 93.41). Two tabs with near-identical names. The chart uses internal names: "Checkup-judge", "Onboarding-ext…", "Whatsapp-agent…", "Chatbot-conver…". |
| **Should show** | One "Plan and usage" tab, one money figure ("You've used $0.56 of $10.00 this month"), and plain names: "Testing", "Setting up", "Conversations", "Safety replies". |
| **Severity** | Confusing |
| **Screenshots** | `f-Plan-and-usage-1440.png`, `f-Plan-and-credits-1440.png`, `f-Plan-and-credits-390.png` |

### U22: Confusing. Upload limit: 20 MB in setup, 25 MB on What it knows

| | |
|---|---|
| **Screen** | Setup step 1; What it knows → Documents |
| **Shows** | Setup: "Up to **20 MB** each". What it knows: "PDF, Word or EPUB, up to **25 MB**". |
| **Should show** | One limit, the one ally-be enforces, in both places. |
| **Severity** | Confusing |
| **Screenshots** | `_new-3-questions.png`, `st03-knows-bottom.png` |

### U23: Confusing. Ally's sample row says "Added by you"

| | |
|---|---|
| **Screen** | What it knows → Lists → Volunteer shifts → Edit entry |
| **State** | 1 sample row left from the template |
| **Shows** | **"Added by you on Mon 30 Nov, 16:45"** for "Weekend shift · Centre 1", which the template added. The form doesn't say it's a sample. |
| **Should show** | **"Example from the template. Replace it with a real shift, or delete it."** |
| **Severity** | Confusing |
| **Screenshots** | `st06-edit-sample.png`, `st06-lists-sample.png` |

### U24: Confusing. Names change between the checklist and the page it opens

| | |
|---|---|
| **Screen** | Checklist → What it knows / Lists |
| **Shows** | "Its lists" opens tab **"Lists"** under heading **"Tools"** with **"Add a tool"**. "What it reads from" and "What it learned" both open heading **"What it knows"** with the **"What it learned"** tab selected. |
| **Should show** | One name per thing: checklist "Its lists" → tab and heading "Lists" → "Add a list". "What it reads from" → a heading "What it reads from". |
| **Severity** | Confusing |
| **Screenshots** | `st06-lists-sample.png`, `st02-sectionknowledgepartknows.png` |

### U25: Confusing. The safety test's own page never shows the result

| | |
|---|---|
| **Screen** | Test it → Safety test vs Edit → "Safety test, in each language" |
| **State** | English passed, Hindi not tested |
| **Shows** | The Test it page (where the checklist sends you) shows only **[Run the safety test]**: no languages, no pass or fail. The per-language result ("English · Passed · Hindi · Not tested yet") is only on Edit. |
| **Should show** | On Test it: **"English · Passed 30 Nov · Hindi · Not tested yet [Test Hindi]"**. |
| **Severity** | Confusing |
| **Screenshots** | `st12-checkup-page.png`, `st12-gate.png` |

### U26: Polish. Plurals, internal words and leftovers

| Where | Shows | Should show | Screenshot |
|---|---|---|---|
| List card | "1 messages, last 30 days · 1 people" | "1 message · 1 person" | `st18-first-chat-listcard-1440.png` |
| Home → This week | "1 conversations." | "1 conversation." | `st18-how-its-doing.png` |
| Try it panel | "Learned 1 pages" | "Learned 1 page" | `f-empty-file-raw-error.png` |
| What it knows → Keep it fresh | "Your oldest source was read 0 days ago." | "…read today." | `st03-knows-bottom.png` |
| Share → Look and feel preview | "BOT PAGE" | "Your chat page" | `st01-item-who-1440.png` |
| List entry form | "Name NEEDED", "Time NEEDED" (caps tag) | "Name (required)" | `st07-list-edited.png` |
| Edit, after turning on | "Before you turn it on … Ready to turn on." still shown above "It's on." | Hide the list once it's on | `st13-after-turnon.png` |
| Staff account menu (arjun.rao) | "Free · 86 of 3 assistants published" | Staff: no plan line, or "86 assistants" | `_menu.png` |
| Checklist ticks | "√" glyph (U1) | A drawn check icon | `st01-home-1440.png` |

---

## Where the states disagree: checklist item × place

✓ = agreed with reality in every state I tried. An ID = that finding shows up there. "–" = the place doesn't show this item.

| Item | Checklist state | Line / count | Ring + stage count | NEXT card | Home card | List card | Header | Own page |
|---|---|---|---|---|---|---|---|---|
| Name and greeting | ✓ | – | ✓ | ✓ | ✓ | ✓ | U10 (shows live greeting; draft not shown) | U8, U11 |
| Your answers | U2 | U2 | U2 | U2, U3 | – | – | – | U2 |
| What it reads from | U1, U6, U15 | U1, U6 | U1 | U1, U7 | U14 | U14 | – | U6, U7, U17, U22 |
| What it learned | U16 | ✓ | U16 | ✓ | – | – | – | U24 |
| Its lists | U15 | ✓ | ✓ | ✓ | ✓ ("Samples to replace" matches) | U14 | – | U23, U24 |
| Safety settings | U9 | U9 (no line) | U9 | U9 | – | – | – | U8 |
| Safety test | ✓ (after reload) | ✓ | ✓ | U3 | – | – | – | U25, U15 (gate) |
| Try it | U4 | – | U4 | U4 | – | – | – | ✓ |
| Test with common questions | U4 | – | U4 | U4 | – | – | – | U4 |
| Turn it on | U15 (paused, before reload) | ✓ ("Paused") | ✓ | U3 | ✓ | U12, U13 | U13 | U8 |
| Who can use it | ✓ | ✓ ("1 person") | ✓ | U3 | ✓ | U14 ("0 people") | – | U8 |
| Share the link | U5 | – | U5 | U5 | U20 | – | – | U8 |
| First conversation | ✓ | ✓ ("1 chat") | ✓ | ✓ | U19 | U26 | – | ✓ (Inbox) |

Beyond the checklist: Sources (U6, U7, U17, U22), What it learned (U16, U24), Lists (U23, U24), Safety test (U25), Common questions (U4), Who can use it (U8, U14), Plan and usage (U13, U21), Team (no problems found: "People who help run this assistant" matched the roles and the single author), Inbox (matched: "Chatting now (1)", 1 chat page conversation).

---

## Code that produces each finding (read-only, `git show origin/master:<path>`)

- **U1, U6.** `ally-be/src/bot-draft/home/checklist.ts`: `sources` is `'failed'` when `crawlFailed || docs.failed > 0`, whatever was read. `next` takes a `failed` item first. `ally-web/apps/ally-admin-dashboard/src/pages/AssistantHome/ui/ChecklistRail.tsx`: `itemLine` returns `L.failed` ("A file couldn't be read") for any failure, including a website. `…/AssistantHome/copy/checklist.ts`: `lines.failed`. `…/AssistantHome/sections/ReadsFrom.tsx`: rows come from documents and read pages only, so a failed crawl has no row and no remove or retry. "√" glyph: `ChecklistRail.tsx` `ICON.done = "✓"` in the page's serif font.
- **U2.** `ally-be/src/bot-draft/home/checklist.service.ts`: `answers` counts only `chatbot_template_installs.setup_answers`. The only later write is `ally-be/src/bot-draft/home/answer-rows.service.ts` (`add`, which records rows added, not an answer). `…/AssistantHome/sections/YourAnswers.tsx`: `placeOf` / `answerNow` send "Answer it" to knowledge → knows. `checklist.ts`: `needs` outranks `todo` in `next`, and `ready` needs no `needs`.
- **U3.** `ally-be/src/bot-draft/home/checklist.ts`: `next = failed ?? needs ?? first not done`, in fixed item order. The Home card wording is separate: `…/AssistantHome/copy/overview.ts` (`nobody`).
- **U4.** `ally-be/src/chatbot/service/chatbot.service.ts` (~line 1183): any test-console message sets `lastTestedAt`, including the safety test's. `ally-be/src/bot-draft/checkup/checkup.service.ts` (`runs.save`, ~764/805): the crisis check saves a `chatbot_checkup_runs` row. `ally-be/src/bot-draft/home/checklist.service.ts`: `tested: Boolean(last_tested_at)`, `checkupRuns: count(*) FROM chatbot_checkup_runs`, with no filter on kind.
- **U5.** `ally-be/src/bot-draft/home/checklist.ts`: `add('share', input.conversations > 0 …)`, the same test as `first_chat`.
- **U7, U8, U24.** `…/AssistantHome/ui/ChecklistRail.tsx`: `CHECKLIST_TARGET` gives a section/part only: `sources`/`learned` → knowledge/knows, `turn_on`/`name` → build/personality, `who`/`share` → channels, `safety` → settings. No anchor to the block. `…/AssistantHome/sections/Knows.tsx`: order is facts, then sources, notes, documents/upload at the bottom. "I agree" is only in the go-live block that Edit renders (`…/pages/Onboarding/create/GoLive.tsx`, copy `…/Onboarding/create/copy.ts:230` "Before you turn it on", `:273` "Read what we promise each other"). Lists heading "Tools" and "Add a tool": `…/AssistantHome/copy/userLists.ts:10,16`, rendered by `…/AssistantHome/userLists/ListsSection.tsx`.
- **U9.** `ally-be/src/bot-draft/home/checklist.ts`: `add('safety', safetySettingsDone ? 'done' : 'todo')`, no partial. `checklist.service.ts`: `safetySettingsDone` = every gate item except `crisis_check` (`audience_age`, `human_contact`, `purpose`, `safety_terms` in `ally-be/src/chatbot/safety/go-live-gate.ts`). `copy/checklist.ts`: `nextCard.why.safety` names only two of the four.
- **U10.** `…/AssistantHome/AssistantHome.tsx` (~line 403): header shows `HOME.saving.asYouGo` (`copy/index.ts:55`) whatever the status. Draft banner: `…/pages/Onboarding/create/copy.ts` (`staged`, `savedLive`, `apply: "Publish changes"`). The header greeting reads the live row. I didn't trace why one edit counted as "2 changes".
- **U11.** `ally-be/src/chatbot/bot-page/bot-page-public.service.ts`: `PublicBranding` "No … disclaimer (the fixed crisis notice owns that)". The free-text disclaimer is "retired (stage 7)", and no greeting is sent to the page. The notice is `ally-be/src/chatbot/safety/chat-notice.ts`. Admin labels: `…/AssistantHome/copy/index.ts:255` (`disclaimerHint: "Shown before every chat."`), `…/Onboarding/create/copy.ts:78` (`greetingHint: "The first thing people see."`).
- **U12.** `…/pages/BuilderHome/BuilderHome.tsx`: `botTarget` sends `status === DRAFT && setupDraftId` to `CHATBOT_NEW_SESSION`. The badge shows `c.unfinished` on the same test (~line 417). `setupDraftId` stays after setup. Reload losing the template: the setup session route `…/pages/Onboarding/` (`OnboardingSession`). Seen in the browser; I didn't trace the exact line.
- **U13.** `…/pages/BuilderHome/copy.ts` (`unfinished`), `…/constants/en.ts` `whatsappBot.bots.status` (LIVE), `…/AssistantHome/copy/index.ts` (header badges "ON" / "NOT ON YET"), `ally-be/src/billing/service/plan-view.service.ts` (PUBLISHED).
- **U14.** `…/pages/BuilderHome/BuilderHome.tsx` (~339/445): `cardPeople` uses `bot.stats.people` (people who chatted). The card has no problem line. Home card copy: `…/AssistantHome/copy/overview.ts` (`nobody`, not-live and paused lines), with no failed-source line.
- **U15.** `ally-web/apps/ally-admin-dashboard/src/api/chatbots.ts`: the checklist query `providesTags … ':checklist'` (~line 175) is invalidated by only one mutation (answer rows, ~line 212). Document upload and remove, list edits, pause, terms, safety test and language changes leave it stale. The go-live block (`…/pages/Onboarding/create/GoLive.tsx`) showed "Ready to turn on" from its own state until a reload.
- **U16.** `ally-be/src/bot-draft/home/checklist.ts`: `add('learned', facts > 0 ? 'done' : …)`.
- **U17.** `ally-be/src/knowledge-base/dto/knowledge-base.dto.ts` (`fileSize`, class-validator message passed straight through) and `ally-be/src/knowledge-base/service/knowledge-base.service.ts` (~263). Raw parser text: `ally-be/src/knowledge-base/extractor/pdf.extractor.ts:92`. Edit row "Couldn't read" without reason or remove: `…/pages/Onboarding/create/copy.ts:108` (`failed: "Couldn't read"`) and the setup form it belongs to under `…/pages/Onboarding/create/`. The raw message lands in the "Tell Ally in your words" log (`…/Onboarding/create/copy.ts:37`).
- **U18.** `…/AssistantHome/copy/index.ts:277` (`on: "Your page is on"`) used by `…/AssistantHome/sections/Page.tsx`. The chat page text is `ally-be/src/chatbot/safety/off-message.ts`.
- **U19.** `…/AssistantHome/sections/HowItsDoing.tsx` (suppresses under 5, `copy/overview.ts` `answeredTooFew`) vs `…/AssistantHome/sections/Scorecard.tsx` (This week, exact counts).
- **U20.** `…/AssistantHome/copy/overview.ts:16` (`emptyAction: "Share its link"`), used in `sections/HowItsDoing.tsx` without checking status.
- **U21.** `ally-be/src/billing/service/plan-view.service.ts` (monthly allowance) vs `ally-be/src/billing/service/cost-report.service.ts` (`byKind`: raw kind names) and `…/pages/Credits/MyCredits.tsx` (granted / free balance / set aside; the chart title is in `…/pages/Credits/copy.ts:46`).
- **U22.** `…/pages/Onboarding/create/copy.ts:385` ("Up to 20 MB") vs `…/AssistantHome/copy/lists.ts:67` ("up to 25 MB").
- **U23.** `…/AssistantHome/userLists/EntryForm.tsx` (~231): `addedByYou` for rows the template created. Copy: `…/AssistantHome/copy/userLists.ts:152`.
- **U25.** `…/AssistantHome/sections/Checkup.tsx`: the safety test block has only the run button. Per-language rows are only in the Edit form's go-live block.
- **U26.** `…/constants/en.ts:2122` (`cardMessages`, and `cardPeople` without plural), `…/Onboarding/copy.ts:555` ("Learned {n} pages"), `…/AssistantHome/copy/index.ts:192` ("{conversations} conversations.", used by `sections/Scorecard.tsx`), `…/pages/Onboarding/copy.ts:336` (`previewSwitch.bot: "Bot page"`, shown in caps on Share → Look and feel), `…/AssistantHome/userLists/EntryForm.tsx:277` (`form.needed` tag), the Edit go-live block left visible after going on (`…/pages/Onboarding/create/GoLive.tsx`), `ally-be/src/billing/service/plan-view.service.ts:113` ("{published} of {maxPublished} assistants published" for a staff account).
