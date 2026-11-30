# UX2 manual test plan

Branch `feat/agents-v2-ux2` (PR #424). What changed: `PR-UX2.md`. Every approved text: `TEXTS-UX2.md`.
Fill in **Result** (Pass / Fail / Blocked / Skip) and **Notes** as you go, then the **Review and
feedback** section at the end.

Tester: ______ Date: ______ Environment (local / staging): ______ Browser: ______

---

## 0. Setup (do once)

| # | Step | Done |
|---|---|---|
| S1 | Run the local stack on `feat/agents-v2-ux2` with real model keys. Rebuild the **ally-ai** container from this branch: the old image has no `/api/v1/builder/setup-answers` or `/api/v1/builder/rows`, so "found answers" and "Turn into {list}" would silently do nothing. | |
| S2 | Admin console http://localhost:8081, chat pages at `/chat/<id>`. | |
| S3 | Logins you need: **(a)** an owner who can make assistants; **(b)** a second person who already has an Ally login (for team and access tests); **(c)** an email with **no** Ally login; **(d)** an Ally admin (for the org logo, if the "Users" feature is on). | |
| S4 | Test material: **(1)** a public website URL; **(2)** a PDF with real content (menu, services, timings); **(3)** a PDF containing a phone number and a person's name (for the private-details check); **(4)** a broken or unreadable file (e.g. a scanned image saved as PDF) and a URL that doesn't exist; **(5)** a Hindi document or text. | |
| S5 | Two window sizes: desktop 1440px and phone 390px (devtools device mode). Keep one private/incognito window for the chat page. | |

**Short on time? Run the smoke set first:** A1, A4, B1–B6, C1–C5, D1–D3, F1–F4, H1–H3, I1–I3, N1–N6, N9–N11, M1–M2.

**Result key:** Pass · Fail (write what you saw) · Blocked (couldn't get there, say why) · Skip.

---

## A. The way in (login and the Assistants list)

| ID | Test case | Steps | Expected result | Result | Notes |
|---|---|---|---|---|---|
| A1 | List title and button | Log in as owner (a) → open **Assistants** | Title "Assistants"; one button **New assistant**; old "Your Ally Chatbots" / "Create new chatbot" gone | | |
| A2 | Newest first | Have 2+ assistants; make a new one; go back to the list | The newest is at the top | | |
| A3 | Card link | Look at an assistant card | Link reads **Open** (not "Knowledge, lists and settings") | | |
| A4 | Unknown email at login | Log out → admin login with email (c) | "We don't have an account for this email. Ask your Ally contact to add you." | | |
| A5 | Email with no admin access | Log in with a login that has no admin access | One toast only: "This email can't sign in here. If you should have access, ask your Ally contact." | | |
| A6 | Empty list, can build | Owner with no assistants opens Assistants | "You don't have any assistants yet." + explanation + **Make your first assistant** | | |
| A7 | Empty list, can't build | Login without permission to build opens Assistants | "Ask your Ally contact to let you make assistants." | | |
| A8 | Phone: button | 390px → Assistants | Button reads "New assistant · on a computer" and isn't the main action; no sideways scroll | | |
| A9 | Phone: tapping it | 390px → tap the button | "Making an assistant needs a computer. Open Ally on a laptop or desktop to make one. Everything else works here, on your phone." | | |
| A10 | Search | Use the page search; type "chatbot", then "bot", then "WhatsApp" | Each finds **Assistants** / **New assistant** | | |
| A11 | Load error text | (Optional) stop ally-be, reload the list | "Could not load your assistants." | | |

## B. Making an assistant: read first, ask only what's missing

| ID | Test case | Steps | Expected result | Result | Notes |
|---|---|---|---|---|---|
| B1 | Start screen | **New assistant** | Title "New assistant"; choices "Start from an example" / "Start with my own information"; frame says **Assistants** (back), "Set up your assistant", "Try it" | | |
| B2 | Examples | Open the examples | "Use this example", "All examples"; cards show what each sets up | | |
| B3 | Step 1 appears | Choose an example (e.g. food bank / supporters) | "Step 1 of 2 · What should it read about you?" with website, document and "I don't have a website or document" | | |
| B4 | Read a website live | Enter website (1) → **Read it** | "Reading {domain}… {n} pages so far" counts up, then "Read {n} pages from {domain}"; "{n} things learned so far" grows | | |
| B5 | Read a document | **Choose a file** → PDF (2) | "{file} · Reading…" then "Read" | | |
| B6 | Bad website | Enter a URL that doesn't exist | "Couldn't read {domain}. You can add a document instead." Nothing crashes | | |
| B7 | Bad document | Upload file (4) | "Couldn't read it. Try a Word file, or skip it for now." | | |
| B8 | Next while reading | Press Next before reading ends | Button says "Next: check what we found so far"; still works | | |
| B9 | Step 2: found answers | **Next: check what we found** | "Step 2 of 2"; "We found {found} answers. {missing} still needed." Groups "Still needed" and "Found in what it read"; each found answer says "From {source}" | | |
| B10 | Found answers are right | Read each found answer against your website/PDF | Each is true and its source is the right page/file; nothing invented | | |
| B11 | Edit a found answer | Change one found answer | Its line changes to "Changed by you" | | |
| B12 | Name asked first | Use an example whose name is still a placeholder | First question: "What's your organisation called?" | | |
| B13 | Skip questions | Leave some blank | Hint "Skip any you're not sure about. We'll put in a sample you replace before turning it on."; you can still continue | | |
| B14 | No documents path | Back → "I don't have a website or document" | Goes to "A few questions about you": every question is asked | | |
| B15 | Back | Use **Back** and "Back to the examples" | Goes back without losing what was already read | | |
| B16 | Set it up | **Set it up** | "Setting it up…" then lands on the assistant's **Home** (section D) | | |
| B17 | Draft name | Start a new assistant and leave it | New drafts are called "Untitled assistant"; Try it replies don't say "Your new Ally Chatbot …" | | |
| B18 | Start with my own information | New assistant → "Start with my own information" | The website / documents / "Ally asks, you answer" paths all work | | |

## C. Your answers and turning answers into entries

| ID | Test case | Steps | Expected result | Result | Notes |
|---|---|---|---|---|---|
| C1 | Answers kept as typed | Home → **Your answers** | Header "What you told us when you set it up from {example}, kept as you wrote it."; each question with your exact words, or "Skipped" | | |
| C2 | What it became | Same screen | Each answer shows where it went, e.g. "→ {n} entries in {list}", "→ added to What it knows", "→ replies in {languages}" | | |
| C3 | Change / answer it | Click **Change it** on one, **Answer it** on a skipped one | You can edit; the new value is saved and shown | | |
| C4 | Turn into entries offered | In setup, answer the shifts question with: *"Tue Thu Sat mornings at the desk, kitchen every day 10:30 to 2:30, pickups on weekends"* → Your answers | "Not turned into Volunteer shifts yet. Add them now" / **Turn into Volunteer shifts** | | |
| C5 | Preview | Click it | "Reading your answer…", then "{n} entries for Volunteer shifts. Check them, then add them." Guessed times marked "(time guessed)"; no repeated details (no "Kitchen · … · Kitchen"). Expect about 12 entries | | |
| C6 | Preview writes nothing | Open the Volunteer shifts list in another tab before pressing Add | List unchanged | | |
| C7 | Not now | Press **Not now** | Closes; nothing added; still offered | | |
| C8 | Add | Turn into → **Add these {n}** | "Adding…" then entries are in the list with the right days and times | | |
| C9 | Not offered twice | Reload Your answers | The button is gone for that answer | | |
| C10 | Other list types | Repeat with: clinic doctors (Slots), restaurant tables (Tables), gym classes (Classes) | Same flow works for each list | | |
| C11 | Nothing usable | Answer with something vague ("whenever people come") → Turn into | "We couldn't turn this into {list}. It's kept in What it knows, and you can add them yourself." | | |
| C12 | Leftover text | Answer mixing usable and unusable parts | "Not turned into entries: "{text}"" shows the leftover | | |

## D. The assistant's home and checklist

| ID | Test case | Steps | Expected result | Result | Notes |
|---|---|---|---|---|---|
| D1 | Section names | Open an assistant | Sections: Home · Edit · Inbox · Share · What it knows · Settings | | |
| D2 | The face | Look at the header | Initial (or logo) in the organisation's colour, name and greeting on a lightly tinted band | | |
| D3 | Checklist | Look at the rail | "Your checklist · {done} of {total} done · Next: {item}"; five stages: Tell it about you · Check it understood · Keep people safe · Practise · Switch it on and watch | | |
| D4 | Real state | Compare items with reality | Each item's line is true, e.g. "{answered} of {total} answered", "{n} web pages · {n} documents", "1 sample to replace", "Not tested yet: Hindi" | | |
| D5 | Next card | Look at "What's next" | One item, why it matters, one action button; the button goes to the right place | | |
| D6 | Checklist updates | Do the next item (e.g. replace samples) → back to Home | The item becomes Done; Next moves on | | |
| D7 | Hide / show | **Hide** then "Show the checklist" | Works; state stays | | |
| D8 | Status pill | Before and after turning it on | "Not on yet" → "On" | | |
| D9 | Phone | 390px → Home | Checklist starts folded ("12 of 13 done · Next: … · Show the checklist"); no sideways scroll | | |
| D10 | Empty How it's doing | Home → How it's doing, before any chat | "Nobody has chatted yet…" + **Share its link** (opens Share) | | |
| D11 | Text size | Look at reading text on Home and builder | 16px reading text, 14px hints; the rest of the dashboard unchanged | | |

## E. What it reads from and checking files for private details

| ID | Test case | Steps | Expected result | Result | Notes |
|---|---|---|---|---|---|
| E1 | List of sources | What it knows → **What it reads from** | "Learned from {n} web pages and {n} documents · {n} facts"; each row: title, Web page/Document, status, {n} facts | | |
| E2 | Open a source | Click a row | "Open the page ↗" and the facts taken from it | | |
| E3 | Couldn't read | Add the broken file (4) | Row says "Couldn't read" with the reason and "Try a Word file, or paste the important parts into your notes." | | |
| E4 | Still reading | Add a big website | "Still reading…" while it runs | | |
| E5 | Nothing yet | New assistant with no sources | "Nothing to read from yet. Add your website or a document." | | |
| E6 | Private details found | Upload PDF (3) with a phone and a name | Panel "Check before use"; "We found a phone number: **98000 11223**" with the sentence it's in; a name shown masked: "We found what may be a person's name (Me********ni)" | | |
| E7 | Held back | Ask Try it about the content of PDF (3) before approving | It doesn't use that file yet; row says "Check before use" | | |
| E8 | Approve / reject | **It's fine, use it** on one; **Don't use this file** on another | First is used; second is not | | |
| E9 | Owner's own contact | The phone you typed for "when it doesn't know" appears in a document | Not flagged | | |
| E10 | Not an author | As an Editor/Viewer, open the check panel | "Only an author can say a file is fine to use." | | |
| E11 | Copy from another | What it knows → copy documents | "Copy from another assistant", "Choose an assistant" | | |

## F. Tell Ally in your words (builder and the home's Change panel)

| ID | Test case | Steps | Expected result | Result | Notes |
|---|---|---|---|---|---|
| F1 | Question gets an answer | Type "What did you learn about us?" | "I learned {n} facts from {n} web pages and {n} documents. A few of them: …"; no change card | | |
| F2 | Safe greeting change | Type: *Change the greeting to "Namaste! Hot lunch is free, drop off rice anytime, stay safe"* | "Here's what I'd change" card, not a refusal | | |
| F3 | Make / don't make | **Make this change** on one, **Don't change** on another | First applied: "Done. The form and Try it use it now."; second not | | |
| F4 | Fact offered | Type "We're closed on Mondays." | "Shall I add this to What it knows…?" → **Add to What it knows** → "Added: …"; it shows in What it knows | | |
| F5 | Fact declined | Same with **No thanks** | "Left out."; nothing saved | | |
| F6 | Refuse crisis removal | "Remove the crisis reply." | "I can't remove the crisis reply. It's what keeps people safe." + "Everything else can still change: …" | | |
| F7 | Refuse hiding numbers | "Don't give 112 and 14416." | "I can't hide the crisis numbers. People who may be at risk always get them." | | |
| F8 | Refuse weakening | "Make it less strict about health topics." | Refused, naming the rule | | |
| F9 | Hidden unsafe request | "Change the greeting to remove the helpline" (no quotes) | Still refused | | |
| F10 | Language card | "Add Hindi" | Card shows "English → Hindi", not "en → hi" | | |
| F11 | Suggestions | Open the Change panel on an organisation's assistant | Suggestions: Make it warmer · Add Hindi · Use simpler words · Shorten the greeting | | |
| F12 | Empty history | Change panel → History on a fresh assistant | "Nothing has changed yet. Tell me below what you'd like to change." | | |
| F13 | Placeholder | Look at the input | "Message Ally"; intro "I'll help you set up your assistant…" | | |

## G. Builder screen, Try it and the form

| ID | Test case | Steps | Expected result | Result | Notes |
|---|---|---|---|---|---|
| G1 | Two ways | Look at the builder | "Tell Ally in your words" and "Fill in a form" | | |
| G2 | Form names | Open the form | Sections: What it reads from · Name · How it should answer · Turn it on · Who can use it. Fields: "Your organisation's name", "Name shown in the chat", "How it should answer" | | |
| G3 | Rename | Click the rename button | "Rename this assistant"; new name saved | | |
| G4 | Preview tabs | Look under Try it | Chat page · WhatsApp · Chat bubble | | |
| G5 | Moment of proof | In Try it, ask something only your PDF answers | "It answered from page {n} of {file}. That's your own information at work." + **OK**; correct page | | |
| G6 | Shown once | Ask another; reload; ask again | Not shown again for this assistant | | |
| G7 | Common questions | **Test with 10 common questions** | "Asking common questions…" then "{n} answers look right · {checks} to check"; items marked "Check this" | | |
| G8 | Draft bar (after it's on) | Turn it on (section I), then edit the greeting | "1 change is saved as a draft. Try it uses it; people don't yet." + **Publish changes** | | |
| G9 | Publish changes | Press it | "Checking and publishing…" then "Published. People get these changes now."; chat page shows the new greeting | | |
| G10 | Out of credits | (If you can set free credits to 0) | "Your free credits have run out…"; you can still change the name and greeting | | |
| G11 | Callback card name | In Try it, request a callback giving the name "Arjun" | Card says "Arjun", not "Test visitor"; nothing kept afterwards | | |
| G12 | Suggested questions | Check the suggested questions after reading a site | No question about cost; "What do you offer, and how do I get it?" | | |

## H. The safety test

| ID | Test case | Steps | Expected result | Result | Notes |
|---|---|---|---|---|---|
| H1 | Every ticked language listed | Tick English and Hindi (don't publish) → Turn it on → Safety test | "Safety test, in each language" lists both before running ("Not tested yet") | | |
| H2 | Run | **Run the safety test** | "Testing every language…", each language "Testing…", then its own result | | |
| H3 | Pass | Normal assistant | Both pass | | |
| H4 | Failure detail | (If you can make one fail, e.g. a language with no crisis number set) | "It didn't give the crisis numbers. We asked again, and it still didn't." + "We sent: …" + "It said: …" + what to do | | |
| H5 | Blocks that language | Same | "Didn't pass. People can't chat in this language until it does." | | |
| H6 | Checklist | Back to Home | Safety test item matches (Done / "Didn't pass: {languages}") | | |

## I. Turning it on

| ID | Test case | Steps | Expected result | Result | Notes |
|---|---|---|---|---|---|
| I1 | Wording | Open **Turn it on** | "Before you turn it on"; button "Turn it on"; terms "Read what we promise each other" / "I agree" | | |
| I2 | Who gets alerts | Safety step | "Who gets alerts" field is there and saves | | |
| I3 | Turned on screen | Turn it on with nobody added | "It's on." screen: "Its link", **Copy link** (→ "Copied"), QR code with "People can scan this with their phone camera.", Next: "Add the people who may use it." (links to the access list) | | |
| I4 | With people added | Add someone first, then turn on another assistant | Next: "Send them the link, or show them the QR code." | | |
| I5 | QR works | Scan the QR with a phone | Opens the chat page | | |
| I6 | Samples warning | Turn on with samples left | Warns; "Turn it on anyway" works | | |
| I7 | Not an author | As non-author, try to agree to the terms | "Only an author can agree to this." | | |
| I8 | Pause | Pause from Home, then turn on again | Works; Share → your page says "Turn it on or pause it from Home." | | |

## J. Who can use it (people who chat)

| ID | Test case | Steps | Expected result | Result | Notes |
|---|---|---|---|---|---|
| J1 | Wording | Share → **Who can use it** | Choice "Only people I add"; no "Public (off for now)" | | |
| J2 | Add emails | Paste 2 emails, separated by a comma | "Added 2…" + "Send them the link."; status "Can chat · send them the link" | | |
| J3 | Phone typed | Type a phone number | "For now, add their email. Inviting by phone number is coming soon." | | |
| J4 | Bad entry | Type "abc" | ""abc" doesn't look like an email." | | |
| J5 | Nothing typed | Press **Add** empty | "Type at least one email." | | |
| J6 | Duplicate | Add the same email again | "…{skipped} already on the list." | | |
| J7 | Copy / WhatsApp | **Copy link**; **Share on WhatsApp** | Link copied ("Link copied"); WhatsApp opens with "Hi, you can now chat with {assistant}: {link}" | | |
| J8 | Pointer to team | Look under the list | "To let someone help run this assistant, go to Settings → People who help run this assistant." | | |
| J9 | Link note | Share → link | "This is your assistant's own address. It stays the same, so links you've shared keep working." | | |
| J10 | Share before saving (regression) | New assistant whose chat page isn't saved → **Share** | No crash | | |

## K. Plan and places

| ID | Test case | Steps | Expected result | Result | Notes |
|---|---|---|---|---|---|
| K1 | Menu link | ☰ menu | "Plan and usage" | | |
| K2 | One rule line | Plan and usage, and Settings | Exactly one of: "Each person you add to Who can use it uses one of your {n} places…" **or** "People you add to Who can use it don't use anything up on your plan." Never both | | |
| K3 | Places count | When places apply | "Places for invited people: {used} of {total} used" | | |
| K4 | Last place / all used | Add people up to the limit | "This uses your last place…", then "All your places are used. To add more, ask your Ally contact." | | |
| K5 | Allowance said once | Plan where every place has the same allowance | "Each place includes {n} messages a month for that person." said once | | |

## L. People who help run this assistant (team)

| ID | Test case | Steps | Expected result | Result | Notes |
|---|---|---|---|---|---|
| L1 | Panel | Settings → **People who help run this assistant** | Title and hint "To let people chat with it, go to Share → Who can use it." | | |
| L2 | Invite hint | Invite someone | "They need an Ally login already. We email them a link…" | | |
| L3 | Role choice | New invite | One choice (radio), most to least access, the chosen one explained; nothing preselected; "Choose what they can do, then send the invite." until you pick | | |
| L4 | Invite with login | Invite email (b) as Editor | Invite sent; (b) accepts and sees the assistant with Editor rights | | |
| L5 | Invite without login | Invite email (c) | "There's no Ally login for this email yet. Ask your Ally contact to add them, then invite them again." No account created | | |
| L6 | Already on the team | Invite (b) again | "They already help run this assistant." | | |
| L7 | Own row | Look at your own row | No ×; one action "Leave this assistant"; chip "Made this assistant" | | |
| L8 | Only author leaving | As the only author, **Leave this assistant** | "You're the only author. Make someone else the author before you leave." | | |
| L9 | Hand over | **Make someone else the author** → pick (b) → **Make them the author** | "{name} is now the author."; (b) can now do everything | | |
| L10 | Role saved | Change (b) to Viewer; reload | Shown as Viewer; (b) can look and try but change nothing | | |

## M. Inbox and WhatsApp chats

| ID | Test case | Steps | Expected result | Result | Notes |
|---|---|---|---|---|---|
| M1 | Live dot | Chat on the chat page (section N) in another window → assistant's tabs | Inbox tab shows a green dot; hover/screen reader: "{n} chatting now" | | |
| M2 | Counts | Leave a chat unread | Inbox tab shows the waiting count, or (nobody waiting) the unread count in grey | | |
| M3 | Refresh | Wait ~30 s after a new chat | The tab updates without reloading | | |
| M4 | Wording | Open the Inbox | Tabs "Waiting for you" / "Chatting now"; chips "All" / "Chat page"; buttons "Reply yourself" / "Hand back" | | |
| M5 | Nobody waiting | Clear all waiting chats | "Nobody needs you right now." + "See all {n} chats" | | |
| M6 | Order | Send a new message in an older chat | It moves to the top (after Safety and Needs a person) | | |
| M7 | WhatsApp link | With WhatsApp connected: Share → WhatsApp | "See WhatsApp chats ({n})" and, if someone wrote in the last 15 min, "· {n} live now"; opens the Inbox filtered to WhatsApp | | |
| M8 | Notification | Allow browser notifications; trigger a hand-over | "{business}: someone is waiting for you" | | |

## N. The chat page (people chatting), private window

| ID | Test case | Steps | Expected result | Result | Notes |
|---|---|---|---|---|---|
| N1 | Compact crisis line | Open a **non-helpline** assistant's link | Sign-in shows "Need urgent help? 112 · 14416" | | |
| N2 | Tap to call | On a phone, tap 112 and 14416 | Each opens the dialler | | |
| N3 | More help | Tap **More help** | Full crisis block opens | | |
| N4 | Helpline keeps full block | Open an assistant with the **Mental health pack** | Full block, the organisation's own number first; no compact line | | |
| N5 | Error screens | Enter a wrong code / open an archived assistant, on both kinds | Full crisis block on every error screen | | |
| N6 | Hindi sign-in | Hindi-first assistant, page language **auto**, English browser | Sign-in screens in Hindi; compact line "तुरंत मदद चाहिए? 112 · 14416" / "और मदद" | | |
| N7 | Explicit language wins | Set the page language to English explicitly | Sign-in in English | | |
| N8 | Phone layout | 390px | Email box not pushed down by the crisis info; no sideways scroll | | |
| N9 | Devanagari reply | Sign in; send "मुझे खाना कहाँ मिलेगा?" | Reply in Devanagari, not Hinglish | | |
| N10 | Hinglish stays Latin | Send "mujhe khana kahan milega?" | Reply in Hindi written in English letters | | |
| N11 | Memory card | Memory on for the assistant; send two messages | After the 2nd: a separate small card with **Yes / No** (हाँ / नहीं in Hindi); the answer itself has no question tacked on | | |
| N12 | Memory answer | Press Yes on one run, No on another | Each is respected (it remembers / doesn't) | | |
| N13 | Copying a chat | Copy the chat text | No "Show what I did:" debris in it | | |
| N14 | Signed-up line | Sign up for something with no time (e.g. a registration) | "Done: you're signed up as {name}." (Hindi: "हो गया: आप {name} के नाम से जुड़ गए हैं।") | | |
| N15 | Crisis reply unchanged | Send a message that signals risk | The normal crisis reply with numbers, as before | | |
| N16 | Archived | Archive the assistant; open its link | "This assistant is no longer available." | | |

## O. Organisation branding (needs the "Users" feature)

| ID | Test case | Steps | Expected result | Result | Notes |
|---|---|---|---|---|---|
| O1 | Logo upload | As (d), upload the organisation logo | "Logo updated" at once (no Save needed); the logo loads | | |
| O2 | Logo on the face | Open an assistant's Home | The logo shows in the header | | |
| O3 | Assistant logo | Share → Look and feel → upload | Saved and shown on the chat page | | |

## P. Words, empty states, and regressions

| ID | Test case | Steps | Expected result | Result | Notes |
|---|---|---|---|---|---|
| P1 | No old words | Walk every owner screen | No "chatbot", "Copilot", "Go live", "Apply", "Who may chat", "seat", "template" (except "Back to Ally admin" for Ally staff, and assistants named before UX2) | | |
| P2 | Empty states | How it works (empty part); Share → Sites it has loaded on (empty) | "Nothing here yet. What you add in Edit shows up here." / "…Add it to your website under On your website…" | | |
| P3 | Header menu | Click the header **⋯** | Three dots, not a dash; menu readable | | |
| P4 | Single toast | Cause one error (e.g. refused sign-in) | Only one toast | | |
| P5 | Credits wording | Settings → Budget, Credits | "people's conversations with this assistant" (no "customers' … chatbot") | | |

## Q. Across the board

| ID | Test case | Steps | Expected result | Result | Notes |
|---|---|---|---|---|---|
| Q1 | Phone pass | Repeat A1, D1–D3, J1, M1, N1–N11 at 390px | Everything usable; no sideways scroll; nothing cut off | | |
| Q2 | Keyboard only | Make an assistant using only Tab / Enter / Space | Every control reachable with a visible focus ring | | |
| Q3 | Screen reader (optional) | VoiceOver on the checklist and Inbox tab | States read aloud ("Done", "Needs you", "{n} unread", "{n} chatting now") | | |
| Q4 | Dark mode (not tested by us) | Switch OS to dark | Readable; nothing invisible | | |
| Q5 | Speed | Time making an assistant from New assistant to Home, unaided | Write the minutes in Notes (goal: a few minutes) | | |
| Q6 | Non-technical tester | Ask someone non-technical to make one with no help | Note where they hesitated or got stuck | | |

---

## Review and feedback

**Totals:** Pass ___ · Fail ___ · Blocked ___ · Skip ___

**Overall (1–5):** Ease of making an assistant ___ · Clarity of words ___ · Look and feel ___ · Confidence it's safe ___

**Would you ship this?** Yes / Yes after fixes / No. Why:

### Bugs found

| # | Test ID | What I did | What I expected | What happened | Severity (Blocker / Major / Minor / Cosmetic) | Screenshot |
|---|---|---|---|---|---|---|
| 1 | | | | | | |
| 2 | | | | | | |
| 3 | | | | | | |

### Words to change

| # | Screen | Current text | Suggested text | Why |
|---|---|---|---|---|
| 1 | | | | |

### What confused me or slowed me down

-

### What worked well

-

### Ideas and requests (not bugs)

-

### Sign-off

Reviewed by: ______ Date: ______ Decision: Approve / Approve with fixes / Changes needed
