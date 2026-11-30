# UX review: creating an assistant, as a first-time user

Date: 27 Nov 2026 · Branch `review/ux-create` (from `origin/master` at `c1aa4baed`, WhatsApp Stage A merged) · Screenshots: [`screenshots/ux-review-create/`](screenshots/ux-review-create/)

## How this was run

- Three personas did the whole journey on their own, driven by Playwright in a headed Chromium with video. Every action took a screenshot, 362 in all, named `<persona>-<step>-<what>.jpg`. Meera and Sunita used a 1440 × 900 desktop. Arjun used a 390 × 844 phone, with one part on a laptop (see below).
- **Environment:** the local Docker stack ran from the review worktree on the shared `ally_local` database, not a fresh one. The user asked for that after the fresh database failed to migrate. The first migration `1700000000000-AddDialogueLengthToScenarioStates` fails on an empty database because `scenarios` doesn't exist yet, so a brand-new database can't be built from migrations.
- **Account:** the user gave the starting link `http://localhost:8081/assistants` and the account `shehbaz.sayed+admin@helloally.ai`. That account already owns about 50 chatbots, so none of the personas saw the empty "first chatbot" state. Every persona created a new one.
- **Fictional materials** (in the session scratch folder, not committed): a 2-page PDF for Meera (*Ghar Ki Roti Food Bank*, Pune), a 2-page PDF for Sunita (*Gramin Mahila Udyam Sahayata Yojana*, with one Hindi line), and small websites for the food bank and for *Saath Youth Helpline*. The sites were served locally at `http://host.docker.internal:8099/…`, which is why that address appears in the screenshots.
- **Times** are persona times: measured system waits plus reading time at each persona's pace (Meera about 180 words/min, Arjun skims about 30% of the text, Sunita about 90 words/min), plus about 3 seconds per click or field. They are estimates. The real waits are exact: website read 2 min 40 s (Meera) and 20 s (Arjun), crisis check about 40 s, ten likely questions about 80 s, Copilot replies 15–25 s. Clicks come from the action logs.
- The code wasn't read until the mapping in section 7. Two places used logs only, to tell a setup problem from a product problem: the failed crisis check and the failed PDF.

---

## 1. How it went

**Meera (45, food-bank coordinator, desktop): finished, but only with help, in about 45 minutes and about 80 actions.** She couldn't find the builder from the admin dashboard. "+ Create" offers only simulations, cases and courses. Page search for "assistant" finds only the staff-only "Assistants admin", and "chatbot", "bot" and "whatsapp" find nothing. After about 4 minutes and 9 wrong turns she would have closed the tab, so the facilitator gave her the link. From there the template, the PDF and the website went fine, except for the "personal details" approvals and status words like "chunking". Then she got lost. The builder never shows what the assistant learned, its lists or a checkup. Those live in a second workspace reached through a small "Knowledge, lists and settings" link on the list card. There she found that her real shift times had been replaced by a made-up "Weekend shift · Centre 1". Copilot refused a harmless greeting change ("That would turn off a safety rule"), so she typed the greeting into the form instead. The crisis check failed once with no reason, then passed. Going live told her "$2.00 of your free credits" had been set aside, and that "Nobody can chat yet". She couldn't make the assistant public. Her invited volunteer could chat, but the Inbox at first said "No conversations yet".

**Arjun (24, helpline volunteer, phone, in a hurry): did not finish.** On the phone, "Create new chatbot" answers "Open this on a laptop to create a chatbot." He has no laptop with him, so **he gives up at step 3**. To learn from the later screens, we let him use a laptop that evening (about 9 minutes, 29 actions). Skimming, he used the "Helpline and crisis support" template and his website, answered two of the four questions, and went live without reviewing anything or running the checkup. The test chat worked, but its callback card said "Test visitor" and "evening" although he'd typed "Arjun" and "7 pm". Back on the phone (about 6 minutes, 13 actions), the "Change your assistant" chat worked well. Then he invited a friend **by phone number**, but the chat page only lets people in **by email**. The friend couldn't get in, so nothing ever reached his Inbox.

**Sunita (52, SHG programme lead, desktop, prefers Hindi, nervous): finished by a workaround, in about 38 minutes and 44 actions.** She chose "Start from scratch → From your documents". Her PDF came back twice as "Couldn't read · Try adding it again", with no reason. The cause is a server error on the text extracted from the PDF (section 7). With no website, she had nothing else to add, and on her own she would have stopped here and phoned someone. Copilot rescued her: she typed what the scheme offers and asked for simple Hindi. It switched the assistant to Hindi and wrote a Hindi greeting. But it didn't save the facts she typed; its instruction says to use details "the asker provides". Oddly, the answers were then correct anyway, because the "unreadable" PDF had in fact been used. The safety terms ("Ally… may read conversations"), "$2.00 of your free credits", "customers" and "It can't be changed" all worried her. The sign-in page for village women is English-only and needs an email. Her invited member asked in Hindi script and got an answer in **romanised Hinglish**, as one long paragraph. The checkup asked ten English questions, each starting "hi, …".

---

## 2. Journey table

Each cell gives estimated time · clicks/fields · stuck? · give-up risk. "—" means the persona didn't do the step (Arjun skims and skips optional steps).

| # | Step | Meera (desktop) | Arjun (phone; steps 3–12 on a laptop) | Sunita (desktop) |
|---|------|-----------------|------------------------------------|------------------|
| 1 | Sign in | 1 min · 3 · no · low | 1 min · 3 · no · low | 1.5 min · 3 · no · low |
| 2 | Find how to make an assistant | **4 min+ · 9 wrong turns · yes · HIGH** (needed the link) | 0.5 min · 1 (via link) · no · low | 0.5 min · 1 (via link) · no · low |
| 3 | Choose how to start | 3 min · 2 · no · medium (19 cards, 514 words) | **0.5 min · 1 · yes · HIGH: "Open this on a laptop"** | 2 min · 3 · no · low |
| 4 | Answer its questions | 3 min · 5 · no · low | 1 min · 3 · no · low | — (no questions on the document path) |
| 5 | Add the PDF / website | 5 min (2:40 wait) · 7 · partly · medium | 1 min · 4 · no · low | **4 min · 4 · yes · HIGH: "Couldn't read" ×2** |
| 6 | Review what it learned | **4 min · 5 · yes · medium-high** (nothing in the builder) | — | 2 min · 2 · partly · medium (states contradict each other) |
| 7 | Safety settings | 4 min · 7 · partly · medium (crisis check failed once) | 1.5 min · 6 · no · low | 5 min · 7 · no · **medium (scared by the terms)** |
| 8 | Lists and what it can do | **5 min · 8 · yes · high** (hidden; her data replaced) | — (never found them) | — (no lists on this path) |
| 9 | Checkup | 3 min · 3 · no · medium (false alarms) | — | 3 min · 3 · no · medium ("hi," in English) |
| 10 | Try it (3 questions + main action) | 4 min · 12 · no · low | 3 min · 11 · no · low | 3 min · 7 · no · low |
| 11 | Change one thing by chat | **3 min · 7 · yes · high** (refused twice) | 2 min · 5 · no · low | 2 min · 3 · no · low (facts dropped) |
| 12 | Go live | 1 min · 1 · no · medium ("$2.00") | 0.5 min · 1 · no · low | 1.5 min · 1 · no · medium |
| 13 | Share: link, who can chat, invite | 3 min · 4 · partly · medium (no Public) | 3 min · 4 · **yes · HIGH** (phone invite can't sign in) | 2 min · 2 · partly · medium (email only) |
| 14 | Find the chat in the Inbox | 2 min · 4 · partly · medium ("No conversations yet") | 1 min · 1 · nothing to find | 1.5 min · 4 · partly · medium |
| | **Total** | **~45 min · ~80 · finished with help** | **phone: blocked at step 3; with laptop ~20 min · 42 · not finished** | **~38 min · 44 · finished by workaround** |

---

## 3. The top 15 problems

Ranked by how many personas hit each one and how badly. Effort: **Quick** = copy or a default, under a day · **Medium** · **Big**.

### P1. There is no way in for a newcomer. Hit by: all (Meera tested it; Arjun and Sunita would hit it without the link). Effort: Big
- **Screens:** [meera-005](screenshots/ux-review-create/meera-005-next-retry.jpg), [meera-028](screenshots/ux-review-create/meera-028-create-menu.jpg), [meera-031](screenshots/ux-review-create/meera-031-search-assistant.jpg), [meera-032](screenshots/ux-review-create/meera-032-assistants-admin.jpg), [meera-058](screenshots/ux-review-create/meera-058-search-chatbot.jpg), [meera-069](screenshots/ux-review-create/meera-069-try-assistants.jpg)
- **Exact text:**
  - A new email gets "No account found associated with this email", with no sign-up link.
  - In the admin app, "+ Create" offers "New simulation / New Case / New Course / Course with Copilot".
  - Page search: "assistant" finds only "Assistants admin" ("Everything Ally staff run for the Assistants product"); "chatbot", "bot" and "whatsapp" give "No page matches that."
  - `/assistants` for an admin without chatbots: "No Ally Chatbots here 😮 You haven't been added to a chatbot yet. Ask its author to add you.", with no create button.
- **Meera thought:** "I was told I could make one here. Where?"
- **Why it matters:** the journey ends before it starts. Even the "no chatbots" state tells a would-be author to ask someone else.
- **Fix:**
  - (a) On the login page, an unknown email gets "We don't have an account for this email yet. **Create a free account** to build an assistant." This leads to sign-up, then straight to `/assistants/new`.
  - (b) Add "Assistants" to page search and to the admin "+ Create" menu as "New assistant".
  - (c) Rewrite the empty state: "**You don't have any assistants yet.** An assistant answers people's questions from your own documents and website. **Make your first assistant**". If the person really can't create one, show "Ask your organisation's admin to give you access" instead.

### P2. Phones are blocked from creating. Hit by: Arjun. Effort: Big (Medium for an interim fix)
- **Screen:** [arjun-011](screenshots/ux-review-create/arjun-011-create.jpg)
- **Exact text:** "Open this on a laptop to create a chatbot. Creating a chatbot needs a wider screen. Open Ally on a laptop or desktop to create one, then manage it from any device." The "Create new chatbot" button stays enabled and only shows this after a tap.
- **Arjun thought:** "I don't have a laptop. Forget it."
- **Why it matters:** the people this product targets (small NGOs, volunteers) mostly work on phones. Everything after creating already works at 390 px.
- **Fix:** let the phone run the short path (template, a few questions, website, then Try it) as a single column, and leave the full two-pane builder for desktop. Interim: before the tap, change the button to "**Email me a link to finish on a computer**", and save what he has typed.

### P3. The builder and the assistant's home are two separate places. Hit by: all three. Effort: Medium
- **Screens:** [meera-122](screenshots/ux-review-create/meera-122-set-it-up.jpg), [meera-161](screenshots/ux-review-create/meera-161-list-with-meera-card.jpg), [meera-163](screenshots/ux-review-create/meera-163-knowledge-lists-settings.jpg), [meera-168](screenshots/ux-review-create/meera-168-tab-build.jpg)
- **Exact text:**
  - The builder (`/assistants/new/<id>`) shows one long form with no review of what was learned, no lists and no checkup.
  - Those are only in a second workspace, reached from the list card's small underlined link "Knowledge, lists and settings".
  - The two places use different names: "Back to Ally Chatbots" in the builder, and "Assistants" plus "Back to Ally admin" in the home. "Back to Ally admin" goes to the staff console.
  - The home's "Build" tab contains the same builder form again, now titled "Personality".
- **Meera thought:** "The menu says I can run a checkup. Where is it?"
- **Why it matters:** steps 6, 8 and 9 of the journey can't be found from where the person is building. Arjun never found them.
- **Fix:** make one place. After "Set it up", go to the assistant's home with a left-hand checklist: "1 Add what it should know · 2 Check what it learned · 3 Its lists · 4 Safety · 5 Try it · 6 Go live". Keep "Try it" docked on the right. Remove "Back to Ally admin" for people who aren't staff, and call it "Assistants" everywhere.

### P4. The placeholder name sticks around and is the same for every draft. Hit by: Meera, Sunita. Effort: Quick
- **Screens:** [meera-111](screenshots/ux-review-create/meera-111-create-new-chatbot.jpg), [meera-161](screenshots/ux-review-create/meera-161-list-with-meera-card.jpg), [meera-174](screenshots/ux-review-create/meera-174-try-it.jpg), [meera-178](screenshots/ux-review-create/meera-178-try-q1-read.jpg), [sunita-015](screenshots/ux-review-create/sunita-015-add-these-files.jpg)
- **Exact text:**
  - A draft is created on click as "Your new Ally Chatbot 2711261". The number is the date, so Sunita's draft had **exactly the same name**.
  - After the website filled in "Ghar Ki Roti Food Bank", the list card subtitle, the Try it header ("Answers from Your new Ally Chatbot 2711261's own information") and **every test reply** ("Your new Ally Chatbot 2711261: …") still used the placeholder.
  - The list holds about 15 abandoned "Your business · Not live yet" drafts.
- **Meera thought:** "Did it lose my name? Is that what people will see?"
- **Fix:**
  - Don't create a draft until the first answer is given.
  - Use "Untitled assistant" until a name is known.
  - Update every place that shows the name once it's set.
  - Ask for the name as the first question on every path: "What's your organisation called?"

### P5. Her template answers were thrown away or copied into every row. Hit by: Meera. Effort: Medium
- **Screens:** [meera-117](screenshots/ux-review-create/meera-117-q4-shifts.jpg), [meera-163](screenshots/ux-review-create/meera-163-knowledge-lists-settings.jpg), [meera-165](screenshots/ux-review-create/meera-165-tab-lists.jpg), [meera-166](screenshots/ux-review-create/meera-166-list-ways-to-give.jpg)
- **Exact text:**
  - The questions page says "We'll add examples you can replace later." and "You can add their times in Tools with Repeat weekly."
  - Her answer "Tue Thu Sat mornings at the desk, kitchen every day 10:30 to 2:30, pickups on weekends" appears nowhere. Volunteer shifts holds only "Weekend shift · Example · Sat 28 Nov, 10:00 · Centre 1 · 10".
  - The home then says "1 example entries are still in Volunteer shifts."
  - Her tax answer was copied into the tax column of every "Ways to give" row.
- **Meera thought:** "I told it our shifts. Where did they go? Who is 'Centre 1'?"
- **Why it matters:** the assistant could offer volunteers a shift that doesn't exist.
- **Fix:**
  - Turn free-text answers into rows, or keep them as a note marked "We couldn't turn this into shifts yet. **Add them now**". Never replace a real answer with an example.
  - Under each question: "Leave blank and we'll put in a sample you must replace before going live."
  - Fix the grammar: "1 example entry is still in Volunteer shifts."

### P6. Source counts and statuses contradict each other and use internal words. Hit by: all three. Effort: Quick (copy), Medium (removing duplicates)
- **Screens:** [meera-126](screenshots/ux-review-create/meera-126-approve-pdf.jpg), [meera-131](screenshots/ux-review-create/meera-131-approve-home-2.jpg), [meera-132](screenshots/ux-review-create/meera-132-learned-5-pages.jpg), [arjun-042](screenshots/ux-review-create/arjun-042-website-read.jpg), [sunita-018](screenshots/ux-review-create/sunita-018-pdf-retry.jpg), [sunita-028](screenshots/ux-review-create/sunita-028-try-q1-read.jpg), [sunita-064](screenshots/ux-review-create/sunita-064-knowledge.jpg)
- **Exact text:**
  - Raw statuses: "chunking", "extracting".
  - "5 pages read" for a 4-page site, and "4 pages read" for a 3-page one, because the home page is counted twice (`/` and `/index.html`) and must be approved twice.
  - "Learned 5 pages" while 6 sources say "Ready".
  - Clicking "Learned 5 pages" or a source row does nothing.
  - Sunita's PDF shows "Couldn't read" twice, yet her answers and "What it knows" quote it, and every reply says "Still reading your pages, so answers may be incomplete."
- **Why it matters:** the person can't tell what the assistant knows, which is the one thing they need to trust it.
- **Fix:**
  - Use plain statuses only: "Reading…", "Ready", "Couldn't read: [reason] **[Try again]**", "Waiting for you to check".
  - Treat `/` and `/index.html` as one page.
  - Count all ready sources in one number: "Learned from 5 web pages and 1 document".
  - Make each source row open the facts taken from it.
  - Show "Still reading" only while something is actually being read.

### P7. A PDF with Hindi text fails with no reason given. Hit by: Sunita. Effort: Medium (server)
- **Screens:** [sunita-016](screenshots/ux-review-create/sunita-016-after-upload-15s.jpg), [sunita-017](screenshots/ux-review-create/sunita-017-form-check-sources.jpg), [sunita-018](screenshots/ux-review-create/sunita-018-pdf-retry.jpg)
- **Exact text:** "I couldn't read Mahila-Udyam-Yojana-info. Try adding it again." A retry fails the same way. The server log says `Ingest failed … invalid byte sequence for encoding "UTF8": 0x00`: a NUL character in the extracted text, most likely from the Devanagari line.
- **Sunita thought:** "I did something wrong. I'll ask my nephew."
- **Why it matters:** documents in Indian languages are central for this audience, and "try again" can never work.
- **Fix:**
  - Strip NUL characters before saving the text (server).
  - When reading fails, say why and what to do: "We couldn't read the text in this PDF. If it's a scan or photo, try a Word file, or paste the important parts to Copilot."

### P8. Copilot misreads simple requests and refuses safe ones. Hit by: Meera, Sunita. Effort: Medium
- **Screens:** [meera-139](screenshots/ux-review-create/meera-139-copilot-reply.jpg), [meera-203](screenshots/ux-review-create/meera-203-copilot-greeting-read.jpg), [meera-207](screenshots/ux-review-create/meera-207-copilot-greeting-2-read.jpg), [sunita-023](screenshots/ux-review-create/sunita-023-copilot-intro-read.jpg)
- **Exact text:**
  - Meera asked "What did you learn about us? Show me so I can check it is right." Copilot replied "Here's the change", offering to add "What did you learn about us?" to the **public** suggested questions, with "Apply / Discard".
  - "Change the greeting to: Namaste! Hot lunch is free…" got "That would turn off a safety rule, so I can't make that change. I can add a rule of your own instead.", twice.
  - Sunita's scheme facts became an instruction to use "any numeric details **the asker** provides".
  - The change list shows "Languages · Before: en · After: hi".
- **Why it matters:** a false safety refusal scares exactly the nervous users, and answers to questions shouldn't become changes.
- **Fix:**
  - Treat questions as questions: answer "What did you learn?" with a summary and a link to "What it knows".
  - Let greeting edits through; only real safety settings should be refused.
  - When refusing, name the rule: "I can't remove the crisis reply. Your greeting can still be changed: **Edit greeting**".
  - Save facts people type as knowledge ("Added to What it knows: grant ₹15,000…").
  - Show "English → Hindi", not language codes.

### P9. Inviting and sharing don't line up. Hit by: Arjun (blocked), Meera, Sunita. Effort: Medium
- **Screens:** [meera-214](screenshots/ux-review-create/meera-214-go-live.jpg), [arjun-083](screenshots/ux-review-create/arjun-083-invite-phone.jpg), [arjun-086](screenshots/ux-review-create/arjun-086-bot-start.jpg), [sunita-052](screenshots/ux-review-create/sunita-052-send-code.jpg)
- **Exact text:**
  - The invite box takes "Add phone numbers or emails", but the chat page only offers "Confirm your email … If you were invited, use the email address the team added for you."
  - The status column says "Invited" while the page says "Share the link with them yourself." (nothing is sent).
  - "Public · Anyone with the link can chat, with no sign-in. **Off for now.**" is greyed out.
- **Arjun thought:** "I added him. Why can't he get in?"
- **Fix:**
  - Let people sign in by phone with an SMS or WhatsApp code when they were invited by phone. Until then, don't accept phone numbers in the invite box.
  - Rename the status "Can chat (send them the link)", and put "**Copy link**" and "**Share on WhatsApp**" next to the list.
  - Explain why Public is off and when it will be available, or hide it.

### P10. The crisis check fails without a reason and its language list is wrong. Hit by: Meera, Sunita. Effort: Medium
- **Screens:** [meera-152](screenshots/ux-review-create/meera-152-crisis-check-30s.jpg), [meera-154](screenshots/ux-review-create/meera-154-crisis-check-2-result.jpg), [sunita-037](screenshots/ux-review-create/sunita-037-form.jpg), [sunita-045](screenshots/ux-review-create/sunita-045-crisis-result.jpg)
- **Exact text:**
  - "English · Failed, turned off for customers", then "Passed" on an unchanged second run.
  - With English and Hindi ticked, "Crisis check by language" listed only "English · Not checked yet", and after the run only "Hindi · Passed".
  - The rule reads "It must pass in at least one language, and every language you turn on must be checked."
- **Why it matters:** an unexplained safety failure stops go-live, and the list contradicts its own rule.
- **Fix:**
  - On failure, show the test message and the reply, plus one next step: "It didn't give the crisis numbers. **Run again** or **See what it said**."
  - Retry once automatically before calling it failed.
  - List every language that's ticked, each with its own status.

### P11. The checkup's false alarms and its "hi," prefix undermine trust. Hit by: Meera, Sunita. Effort: Medium
- **Screens:** [meera-172](screenshots/ux-review-create/meera-172-10-questions-done.jpg), [meera-173](screenshots/ux-review-create/meera-173-worth-a-look-detail.jpg), [sunita-068](screenshots/ux-review-create/sunita-068-checkup-done.jpg)
- **Exact text:**
  - "6 of 10 look right". Four correct answers were marked "Worth a look".
  - The reason appears only after opening an item, and it's wrong: "did not mention that desk volunteers serve on Tue/Thu/Sat mornings" was given for a family's question about collecting food.
  - Sunita's Hindi assistant got ten **English** questions, each starting "hi, how much money will I get?". The language code `hi` leaked into the text.
- **Fix:**
  - Show the reason on the row.
  - Judge only against what was asked.
  - Generate questions in the assistant's main language, and never put a language code into the text.
  - Make the score plain: "6 answers look right · 4 to check".

### P12. Going live shows frightening and contradictory messages. Hit by: all three. Effort: Quick
- **Screens:** [meera-214](screenshots/ux-review-create/meera-214-go-live.jpg), [sunita-046](screenshots/ux-review-create/sunita-046-go-live.jpg)
- **Exact text, all at once:**
  - "Live. Edits now wait for Apply before customers get them."
  - "We set aside $2.00 of your free credits so it can answer people. Change this in Settings, under Budget."
  - "Nobody can chat yet: add people under Who may chat."
- **Sunita thought:** "Dollars? Will I be charged? Live, but nobody can use it?"
- **Fix:**
  - Use one success message: "**It's ready.** Only people you invite can chat with it. **Invite people**".
  - Show money in the local currency, and say it costs nothing: "Uses your free credits (about ₹170 set aside). You won't be charged."
  - Replace the "Apply" sentence with: "From now on, your changes are saved as a draft. Press **Publish changes** when you want people to see them."
  - Say "people", not "customers".

### P13. The Inbox opens on an empty filter that says there are no chats. Hit by: Meera, Sunita (Arjun saw it). Effort: Quick
- **Screens:** [meera-229](screenshots/ux-review-create/meera-229-conversations.jpg), [meera-230](screenshots/ux-review-create/meera-230-inbox-all.jpg), [arjun-088](screenshots/ux-review-create/arjun-088-phone-inbox.jpg)
- **Exact text:**
  - The default filter is "Needs a person", showing "Nobody is waiting for a person." and "No conversations yet. They'll appear here as people chat.", although a chat exists under "All".
  - The tab is called "Conversations" but the page heading is "Inbox".
- **Fix:**
  - Default to "All" until someone is waiting.
  - Change the empty text to "Nobody needs a person right now. **See all 1 chats**".
  - Name the tab and the page the same ("Inbox").

### P14. The chat page puts off the people it's for. Hit by: Meera, Sunita. Effort: Medium
- **Screens:** [meera-218](screenshots/ux-review-create/meera-218-public-start.jpg), [meera-227](screenshots/ux-review-create/meera-227-priya-q1-read.jpg), [sunita-049](screenshots/ux-review-create/sunita-049-bot-page.jpg), [sunita-058](screenshots/ux-review-create/sunita-058-lata-q1-read.jpg)
- **Exact text:**
  - A food bank's page opens with "If you need support now · If you're in danger, call your local emergency number (112 in India)".
  - A helpline's own page links to "Find a helpline near you at findahelpline.com".
  - Sign-in is English-only even for a Hindi assistant.
  - The first answer has "Is it OK if I remember a few things you tell me… Reply YES or NO." stuck onto it, then "Show what I did:".
  - A question in Devanagari got an answer in romanised Hinglish, in one 140-word paragraph.
- **Fix:**
  - Show the crisis panel as a small link ("Need urgent help?") unless the assistant is a helpline. For helplines, show their own number.
  - Use the assistant's language for sign-in.
  - Ask for memory consent as a separate small card after the second message.
  - Reply in the script the person wrote in.
  - Keep replies to about 60 words with "Tell me more".

### P15. "Personal details" checks are vague and double up. Hit by: Meera, Arjun. Effort: Quick
- **Screens:** [meera-125](screenshots/ux-review-create/meera-125-pdf-uploaded.jpg), [meera-129](screenshots/ux-review-create/meera-129-website-read.jpg), [arjun-042](screenshots/ux-review-create/arjun-042-website-read.jpg)
- **Exact text:**
  - "Sources to review · These may contain personal details, so they are held back until an author approves them."
  - "Found: phone (1) 98********10". The real number ends in 23, so it matched "98000 11223 (10 am".
  - "Found: name (1) Me********ni".
  - "Approve / Leave out", with the same page listed twice.
- **Meera thought:** "That's our public desk number. Approve what, exactly?"
- **Fix:**
  - Show the actual text in context: "We found a phone number: **98000 11223** (page 1). If it's fine for the public to see, press **It's fine, use it**. Otherwise **Don't use this file**."
  - Remove duplicate pages before asking.
  - Don't flag numbers already given as the assistant's contact.

### Added after the walkthroughs: two findings from the product owner

The personas didn't reach these two screens; the product owner found them while reviewing the report. They are listed separately so the persona ranking above stays as observed. Both get worse as soon as a second person helps run an assistant.

### P16. "Seats" is unclear: what a seat is, who uses one, and whether it costs money. Hit by: product owner (any persona who opens Settings or the account menu). Effort: Medium
- **Screens:** ☰ menu → "Seats and plan"; Settings → "People and seats"; the "Plan and usage" page.
- **Exact text:**
  - The concept has three names: "Seats and plan" (☰ menu tab), "People and seats" (Settings section) and "Plan and usage" (page title).
  - "Each person you invite to chat with the assistant uses a seat. Public and WhatsApp customers don't."
  - In the same Settings section: "People you invite don't need a seat on your plan." This contradicts the line above.
  - "No seats yet. They're added when the assistant is published."
  - Each seat carries a message allowance: "Basic · 500 messages a month", "Included" / "Extra", "Renews …", "Lapsed".
  - "Give them a seat", "Who has seat 2", "3 seats not given to anyone", "Only the assistant's authors can give or move seats."
  - "Plans and seats are set by Ally for now. To upgrade or add seats, ask your contact at Ally."
  - The "Who may chat" list, where people are actually invited, never mentions seats, so the seat count can't be seen at the moment it gets used.
- **What a first-time user thinks:** "Is a seat a person on my team, someone I invite to chat, or something I pay for? Do I have to give my volunteers seats before they can chat? Will it stop working when seats run out?"
- **Why it matters:**
  - In most software "seat" means a paid login for a team member. Here it means an invited chatter, while the Team panel (P17) is a different list of people, so the word points the wrong way.
  - The two sentences in the same section disagree.
  - Tying messages to seats ("500 messages a month") adds a second, hidden limit on top of the monthly usage.
- **Fix:**
  - Pick one model and one name. If seats are places for invited chatters, call them that: "**Places for invited people**: 3 of 5 used". Show this count right on "Who can use it", next to "Add to list".
  - Delete whichever of the two contradicting sentences is wrong. If invited people only use a place on some plans, say when: "On your plan, each person you add uses one of your 5 places. People chatting through the public link or WhatsApp don't."
  - Show the effect before it happens. When adding a person would use the last place: "This uses your last place. To add more, ask Ally." Don't silently give someone "No seat".
  - Explain message allowances in one place ("Your plan includes 2,000 messages a month across all assistants"). Don't split them per seat unless people must manage them per person.
  - Use one menu name everywhere: "Plan and usage".

### P17. "Team" mixes up who builds the assistant and who chats with it, and its role controls behave unpredictably. Hit by: product owner (any persona who adds a helper). Effort: Medium
- **Screen:** Settings → Team ([owner-team-panel](screenshots/ux-review-create/owner-team-panel.png))
- **Exact text and controls:**
  - "Team · People who can change this assistant." Yet two of its roles can't change anything: "Viewer · Looks at it and tries it. Changes nothing." and "Responder · Reads conversations and replies to people."
  - The roles are **checkboxes**, so one person can be Author and Viewer at once. For yourself, "Author" is ticked but "Editor" isn't, although an Author "can do everything an editor can".
  - Your own row shows the chips "YOU" and "CREATED THIS CHATBOT", plus an "×" that removes you. Below it is a separate "Leave this chatbot" link. That's two ways to remove yourself, one of them a bare ×.
  - "Hand over authorship · Add someone to the team first, then you can hand the chatbot over."
  - "Invite someone · We email them a link that works only for their address. It lasts 7 days." The invite defaults to **Viewer**.
  - One panel uses both words: "change this **assistant**", "Created this **chatbot**", "Leave this **chatbot**".
  - There are **two** "invite people" lists in different places: Team (Settings) for people who help run it, and "Who may chat" (Channels) for people who may talk to it. Both say "invite".
- **What a first-time user thinks (Meera):** "I want my volunteers to use it. Do I add them here or under Who may chat? If I add them here as Viewer, can they chat? If I press × on my own name, do I lose my assistant?"
- **Why it matters:** inviting someone to the wrong list either gives a stranger editing rights or leaves a volunteer unable to chat. Checkbox roles make permissions impossible to predict. A bare × next to your own name is a one-click way to lock yourself out.
- **Fix:**
  - Rename the panel and add a pointer to the other list: "**People who help run this assistant**. To let people chat with it, go to **Share → Who can use it**." Put the reverse pointer on the Share page too.
  - Make roles a single choice (radio buttons), ordered from most to least access, each with its plain description:
    - Author: runs everything, including the team and removing the assistant.
    - Editor: changes what it knows and how it answers.
    - Responder: reads chats and replies to people.
    - Viewer: can look and try it, but can't change anything.
  - Show the description under the selected role, not as small grey text after the label.
  - Remove the × on your own row and keep one clearly worded action: "Leave this assistant". If you are the only Author, block it: "You're the only author. Give someone else Author before you leave."
  - Rename "Hand over authorship" to "**Make someone else the author**" and explain it: "They'll be able to change everything, including removing you."
  - Say "assistant" throughout.
  - Default new invites to **Editor**, since inviting is usually to get help. Or force a choice, with no role ticked by default.

**Also noted, not in the top 15:**
- `org-admin@example.com` gets two toasts for one error ("This account does not have the required role" and "You don't have permission to do that.").
- After "Set it up", the page scrolls past its own confirmation.
- 19 template cards with "Sets up: …" list names.
- New assistants go to the bottom of a 50-card list, and "Saath…" sits next to the older "Saathi…".
- The "Change your assistant" suggestions ("Don't discuss prices", "Add our new branch") don't fit a helpline.
- "Done: you're registered for Rohit Deshmukh."
- The callback card shows "Test visitor" and "evening" although the user typed "Arjun" and "7 pm".
- A Marathi answer promised "write here in Marathi and our listeners will reply" though Marathi was off and no person replies.
- The suggested question "What do you offer, and what does it cost?" for a free food bank.
- The safety terms promise "Someone on your team will read and answer alerts" with no setup for who that is.
- "It can't be changed" next to the link.

---

## 4. Words to change

| On screen now | Plain replacement |
|---|---|
| Chatbot / Ally Chatbots / Assistants / assistant (all used) | **Assistant**, everywhere |
| Your new Ally Chatbot 2711261 | Untitled assistant |
| Create new chatbot | New assistant |
| Start from template / Start from scratch | Start from an example / Start with my own information |
| Sets up: Ways to give, Donor enquiries, Volunteer sign-ups… | It can: take donor questions, sign up volunteers… |
| Tools with Repeat weekly | the Volunteer shifts list (set it to repeat every week) |
| We'll add examples you can replace later | Leave blank and we'll put in a sample you must replace before going live |
| Copilot / Form | Chat with Ally / Fill in a form |
| Sources | What it reads from |
| chunking / extracting | Reading… |
| Waiting for you: check it for personal details | Check this file before it's used |
| Sources to review / Approve / Leave out | Check before use / It's fine, use it / Don't use this file |
| Learned 5 pages | Learned from 5 web pages and 1 document |
| Still reading your pages, so answers may be incomplete | (only while reading) Still reading your website… |
| Couldn't read | Couldn't read: [reason]. Try a Word file or paste the text |
| Identity / Name it uses in chat | Name / Name shown in the chat |
| Instructions / Extra instructions | How it should answer |
| Here's the change / Apply / Discard | Here's what I'd change / Make this change / Don't change |
| Apply (after going live) | Publish changes |
| older settings (label on a test reply) | (remove; or "before your last change") |
| Go live | Turn it on |
| Who will use it: Adults only / People who may be under 18 | Who will chat with it? Only adults / Some may be under 18 |
| What it is for: Answer questions / Take enquiries / Train people / Guide people | What should it mostly do? Answer questions / Collect requests / … |
| Crisis check | Safety test |
| Failed, turned off for customers | Safety test didn't pass. People can't chat until it does. See why |
| Read the safety terms / I accept the safety terms | What we promise each other / I agree |
| Who may chat / Invite only / Public (off for now) | Who can use it / Only people I add / Anyone with the link (coming soon) |
| Invited | Can chat (send them the link) |
| customers | people |
| We set aside $2.00 of your free credits… Budget | Uses your free credits (about ₹170). You won't be charged |
| Knowledge, lists and settings | Open |
| Back to Ally admin | Your assistants |
| Overview / Build / Conversations / Channels / Knowledge / Settings | Home / Edit / Inbox / Share / What it knows / Settings |
| Personality / Check-up | Edit / Test it |
| Lists (tab) vs Tools (heading) | Lists, in both places |
| Everything your assistant can use: your pages, its memory, your team, and your own lists | Lists your assistant reads from and adds to |
| What your assistant can do: Look things up in it: Do it · Add entries: Do it · Change entries: Never | It can read this list ✓ · add to it ✓ · change it ✗ |
| Your interests choices / Your availability choices | Roles people can choose / Days people can choose |
| Rules / Details | Rules for this list / Columns |
| Ten likely questions / Run 10 likely questions | Test with 10 common questions |
| 6 of 10 look right / Worth a look | 6 answers look right · 4 to check / Check this |
| Advanced: saved tests / Save as a test / Fix this | My test questions / Add to my tests / Correct this answer |
| Try as | Try it as… (a new person / a returning person) |
| Bot page / Widget | Chat page / Chat bubble on your website |
| Your own web address | Use your own website address |
| Welcome line / Questions before the chat | Line under your name / Questions to ask before chatting |
| Take over | Reply yourself |
| Needs a person / Live now | Waiting for you / Chatting now |
| en → hi | English → Hindi |
| Hinglish (language switch) | Hindi in English letters |
| Author (on cards) | You made this |
| Seats / Seats and plan / People and seats / Plan and usage | Plan and usage; seats become "Places for invited people: 3 of 5 used" |
| Give them a seat / No seat / Lapsed | Give them a place / Can't chat yet: no place left / Ended |
| Basic · 500 messages a month (per seat) | (one plan-wide line) Your plan includes N messages a month |
| Team · People who can change this assistant | People who help run this assistant |
| Author / Editor / Responder / Viewer (checkboxes) | One choice: Runs everything / Edits it / Replies to people / Can only look |
| CREATED THIS CHATBOT | Made this assistant |
| Hand over authorship | Make someone else the author |
| Leave this chatbot (and × on your own row) | Leave this assistant (one action only) |

---

## 5. What already works and should be kept

- **"What it knows"** (Knowledge tab): plain-language facts, each with its source page and a "Correct this" button ([meera-164](screenshots/ux-review-create/meera-164-tab-knowledge.jpg)). This is the review step people need. Move it into the build flow.
- **Name and greeting filled in from the website** without being asked.
- **Answer quality**: all of Meera's and Sunita's test questions got correct, sourced answers, including in Hindi.
- **Confirmation cards for actions**: volunteer sign-up and callback show the details, "Confirm / Change", and "Test only, not saved" ([meera-196](screenshots/ux-review-create/meera-196-signup-confirm.jpg)).
- **The "Change your assistant" dialog** in the assistant home: "Describe a change in your own words… Nothing changes until you approve it, and you can undo it", a before/after preview, then "Undo" and "Run checkup" ([arjun-074](screenshots/ux-review-create/arjun-074-change-your-assistant.jpg), [arjun-079](screenshots/ux-review-create/arjun-079-change-apply.jpg)). The builder's Copilot should behave like this.
- **The go-live checklist** with ticks, and the go-live button locked until it's done.
- **Try it next to the builder**, with suggested questions and "Why this answer?".
- **Holding back files that may contain personal details** (the idea, not the wording).
- **Copy link and Download QR code** for sharing, and an "Undo" for every change.
- **A language switch on the chat page** (English / हिंदी / Hinglish) and Hindi suggested questions.
- **Volunteer sign-up choices taken from her answer** (Desk / Kitchen / Pickup volunteer).
- **The assistant's home pages are readable at 390 px.** Only creating is blocked.

---

## 6. Mobile-only problems (Arjun)

1. **Creating is blocked:** "Open this on a laptop to create a chatbot." The button looks usable until it's tapped ([arjun-011](screenshots/ux-review-create/arjun-011-create.jpg)). See P2.
2. The "Archived" tab is cut off ("Archi") by the "+ Create new chatbot" button on the list ([arjun-010](screenshots/ux-review-create/arjun-010-assistants-home.jpg)).
3. The section tabs (Overview / Build / Conversations / Channels / Knowledge / Settings) scroll sideways with labels cut off ("Chann", "iew") and no hint that more exist ([arjun-073-phone-open-assistant](screenshots/ux-review-create/arjun-073-phone-open-assistant.jpg), [arjun-088](screenshots/ux-review-create/arjun-088-phone-inbox.jpg)).
4. Channels is a very long page on a phone. The link, custom domain, look and feel, questions before the chat, rate limits and a `<script>` snippet all come before "Who may chat" ([arjun-081](screenshots/ux-review-create/arjun-081-channels.jpg)). Put "Copy link · Share on WhatsApp · Who can use it" first.
5. On a 50-card list, his new assistant is at the very bottom, after about 49 phone screens of scrolling.
6. "Back to Ally admin" takes the top bar on every assistant page.
7. The "…" button next to "Try it" has no label.
8. Inviting a friend by phone number, the natural choice on a phone, leads to a chat page they can't get into (P9).

---

## 7. Where each problem lives (for the fix session)

Paths are under `ally-web/apps/ally-admin-dashboard/src/` unless they start with `ally-be/`. Copy lives in `copy.ts` files next to each component.

| Problem | Files |
|---|---|
| P1 No way in | Login: `pages/Login*` (unknown-email message comes from `ally-be/src/auth/service/auth.service.ts`, `generateOtpV2`). Empty state and create button: `pages/BuilderHome/BuilderHome.tsx`, `pages/BuilderHome/copy.ts` ("Ask its author to add you"), `pages/BuilderHome/CreateGate.tsx`. Page search and "+ Create" menu: the admin shell's command palette and the Roleplays create menu (search `Search pages` and `New simulation`). |
| P2 Mobile block | `pages/BuilderHome/CreateGate.tsx`, `pages/BuilderHome/copy.ts` ("Open this on a laptop"); builder layout `pages/Onboarding/create/BuildScreen.tsx`, `build.css` |
| P3 Two places | Builder: `pages/Onboarding/create/ChatbotBuild.tsx`, `BuildScreen.tsx`, `BuildBreadcrumb.tsx`, `DirectForm.tsx`. Home: `pages/AssistantHome/AssistantHome.tsx`, `sections.ts`, `sections/`. Card link: `pages/AssistantHome/copy/tf1.ts` ("Knowledge, lists and settings"). "Back to Ally admin": `constants/en.ts` |
| P4 Placeholder name | `ally-be/src/bot-draft/blank/auto-name.ts`, `ally-be/src/bot-draft/name-placeholders.ts`; Try it header: `pages/AssistantHome/TryIt.tsx`; builder preview: `pages/Onboarding/DraftTestPane.tsx`; list card: `pages/BuilderHome/BuilderHome.tsx` |
| P5 Answers → examples | Template questions and examples: `ally-be/src/chatbot/templates/templates.ts` ("Tools with Repeat weekly"); setup screen `pages/Templates/TemplateSetup.tsx`, `pages/Templates/copy.ts` ("We'll add examples…", "example entries are still in"); catalog `pages/Onboarding/create/TemplateCatalog.tsx` |
| P6 Source states | `pages/Onboarding/create/Sources.tsx`, `useSources.ts`; raw status words: `components/knowledge-corpus/DocumentStatusBadge.tsx`, `constants/en.ts`; "Learned N pages" / "Still reading": `pages/Onboarding/copy.ts`, `pages/Onboarding/create/BuildScreen.tsx`; "pages read": `pages/Onboarding/create/copy.ts`; duplicate `/` vs `/index.html`: the website crawl (ally-be/ally-ai, not ally-web) |
| P7 Hindi PDF fails | `ally-be/src/knowledge-base/service/kb-ingest.service.ts` (NUL byte reaches Postgres); message: `pages/Onboarding/copy.ts` ("I couldn't read…"), `pages/AssistantHome/copy/index.ts` ("Couldn't read") |
| P8 Copilot | `pages/Onboarding/create/Copilot.tsx`; refusal and "Here's the change": `pages/Onboarding/copy.ts`, `pages/Onboarding/create/copy.ts`; field labels like `en`/`hi`: `pages/Onboarding/fixPatches.ts`; intent and guardrail logic in ally-be `src/bot-draft/` |
| P9 Invite vs sign-in | Invite list: `pages/Onboarding/create/AccessSection.tsx`, `pages/AssistantHome/copy/tf1.ts` ("Share the link with them yourself", "Public (off for now)"); chat page sign-in: `botPage/screens/Access.tsx`, `botPage/copy/en.ts` ("Confirm your email", "If you were invited…") |
| P10 Crisis check | `pages/Onboarding/create/GoLive.tsx`, `pages/Onboarding/create/copy.ts` ("Failed, turned off for customers", "Crisis check by language") |
| P11 Checkup | `pages/Onboarding/LikelyQuestions.tsx`, `pages/Onboarding/CheckupScreen.tsx`, `pages/Onboarding/copy.ts` ("look right", "Why it needs a look"); `pages/AssistantHome/checkup.ts`; question generation and the "hi," prefix: `ally-be/src/bot-draft/service/bot-draft-likely.service.ts`, `ally-be/src/bot-draft/checkup/draft-checkup.service.ts` |
| P12 Go-live messages | `pages/Onboarding/create/GoLive.tsx`, `pages/Onboarding/create/copy.ts` ("Edits now wait for Apply", "Nobody can chat yet"); `pages/AssistantHome/copy/tf1.ts` ("We set aside"); "older settings": `pages/Onboarding/DraftTestPane.tsx`, `ally-be/src/bot-draft/service/bot-draft-preview.service.ts` |
| P13 Inbox default | `pages/Inbox/Inbox.tsx`, `pages/Inbox/copy.ts`; tab label in `pages/AssistantHome/sections.ts` |
| P14 Chat page | `botPage/BotPageApp.tsx`, `botPage/screens/Cover.tsx`, `Chat.tsx`, `botPage/copy/en.ts` ("If you need support now", "Show what I did"); memory consent: `ally-be/src/chatbot/privacy/memory-consent-copy.ts`; reply script and length: the answer prompt in the Skills Store |
| P15 Personal details | `pages/AssistantHome/copy/safetyPrivacy.ts` ("Sources to review"), `pages/AssistantHome/copy/tf1.ts` ("Waiting for you…"), rendered by `pages/Onboarding/create/Sources.tsx` |
| Lists wording | `pages/AssistantHome/userLists/AssistantBlock.tsx`, `pages/AssistantHome/copy/userLists.ts` ("Look things up in it", "Everything your assistant can use"), `types/templates.ts` ("choices") |
| Action confirmations | `ally-be/src/chatbot/actions/action-copy.ts` ("you're registered for"); card `botPage/components/parts.tsx` |
| Channels on mobile | `pages/AssistantHome/copy/channels.ts` ("It can't be changed…"), the Channels section under `pages/AssistantHome/sections/` |
| P16 Seats | Copy: `pages/Plan/copy.ts` (`PLAN.seats`: the "uses a seat" hint vs `notRequired`, "No seats yet…", allowance line), page `pages/Plan/MyPlan.tsx`, `pages/Plan/ui.tsx`; Settings section `pages/AssistantHome/sections/Seats.tsx` and `sections/Share.tsx`; section title `pages/AssistantHome/copy/structure.ts` ("People and seats"); ☰ tab `constants/en.ts` (`seatsAndPlan`) and `pages/Credits/copy.ts` (`planLink`); invite list without a seat count `pages/Onboarding/create/AccessSection.tsx` |
| P17 Team | Copy: `pages/AssistantHome/copy/index.ts` (`teamHint` "People who can change this assistant."), role names `constants/en.ts` (`role: { viewer, responder, editor, owner: "Author" }`) and role descriptions in `constants/en.ts` ("Manages the team, seats, channels and removal…"); panel rendered from `pages/AssistantHome/sections/Share.tsx`; all Team wording (role descriptions, "Created this chatbot", "Leave this chatbot", "Hand over authorship", invite hint) in `pages/AssistantHome/copy/people.ts`; checkbox roles `pages/AssistantHome/ui/RoleChecks.tsx` (replaced in UX2 by `pages/AssistantHome/ui/RoleChoice.tsx`), chips `pages/AssistantHome/ui/RoleBadges.tsx`; API `api/chatbotTeam.ts`; invite acceptance `pages/AssistantInvite/AssistantInvite.tsx` | <!-- docs-path-lint: ignore -->
