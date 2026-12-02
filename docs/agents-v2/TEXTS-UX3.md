# UX3 texts (stop 2: approved 2 Dec, with the changes below built)

Every new or changed fixed text in UX3 Part 1, by where it shows. "Was" is the text it replaces;
blank when the text is new. Wording follows each finding's "Should show" in `ux3/FINDINGS.md`.
In code these are marked `// COPY: needs approval` (or sit in a file marked so).

## 1. The checklist (home, left rail and NEXT card)

File: `ally-web/.../AssistantHome/copy/checklist.ts`

| Where | Text | Was | Finding |
|---|---|---|---|
| State, screen readers | Done, with a note | | U1 |
| Your answers line | {answered} of {total} answered · {n} skipped / 1 skipped | {answered} of {total} answered | U2 |
| What it reads from, nothing read, by cause | The website couldn't be reached · {n} files couldn't be read · Nothing could be read yet | A file couldn't be read | U6 |
| What it reads from, read with a website that failed | {read} · website couldn't be reached | | U6 |
| What it learned, before "Looks right" | {n} facts to check / 1 fact to check | {n} facts | U16 |
| Safety settings, part done | {done} of {total} · {first missing} | (none: "Not started") | U9 |
| The first missing safety setting | Say who will chat with it · Add a way to reach a person · Say what it's for · Accept the safety terms | | U9 |
| NEXT why, safety settings | Say who will chat with it, how people can reach a person and what it's for, and accept the safety terms. | Say who will chat with it and how people can reach a person. | U9 |
| NEXT why, who can use it | Nobody can chat yet. Add the people who can use it. | Add the emails of the people who can chat with it. | U3 |
| NEXT why, paused | It's paused. People see that it's away. | (the turn-on line) | U3 |

## 2. Your answers (Edit → How it answers)

File: `ally-web/.../AssistantHome/copy/answers.ts`

| Where | Text | Finding |
|---|---|---|
| Answering a skipped question | Write your answer · Save · Saving… · Cancel | U2 |
| Problems | Write an answer first. · That didn't save. Try again. | U2 |
| Server refusals (ally-be `template.service.ts`) | This assistant wasn't set up from an example. · That question isn't in this example. · Change this one where it's used. · Write an answer first. | U2 |

## 3. What it knows → What it reads from and What it learned

File: `ally-web/.../AssistantHome/copy/readsFrom.ts`

| Where | Text | Finding |
|---|---|---|
| Add panel | Add a website · yourwebsite.org · Read it · Add a document · Choose a file · PDF or Word, up to 50 MB. | U7 |
| Add panel, progress | Reading {address}… · Adding {name}… · Added {name}. It's being read now. | U7 |
| Add panel, problems | That doesn't look like a web address. Try something like yourwebsite.org. · {name} is empty (0 bytes). Choose another file. · {name} is over 50 MB. Choose a smaller file. · {name} isn't a PDF or Word file. · That didn't work. Try again. | U7, U17 |
| A website that couldn't be reached | Website · Couldn't reach it · Try again · Remove (the reason is the existing crawl message, e.g. "We couldn't reach that website. Check the address is right and the site is online.") | U6 |
| A file that couldn't be opened | It couldn't be opened. It may be damaged. · Remove | U17 |
| Under the facts, before | Read them through. If something's wrong, correct it. When they're right, say so. · Looks right | U16 |
| Under the facts, after | You said these look right. Correct any of them whenever you like. | U16 |

## 4. Settings

File: `ally-web/.../AssistantHome/copy/safetyPrivacy.ts`

| Where | Text | Finding |
|---|---|---|
| Safety terms block | Safety terms · Read and accept the safety terms. It can't be turned on until you do. · You've agreed to the safety terms. (Read what we promise each other · I agree: existing) | U8 |

## 5. Names and limits

| Where | Text | Was | Finding |
|---|---|---|---|
| Lists heading and section name | Lists | Tools | U24 |
| Lists, add button | Add a list | Add a tool | U24 |
| Upload limit (setup, home, deck §13 and the Documents list) | 50 MB | 20 MB (setup), 25 MB (home) | U22 |

## 6. Live vs draft, and where texts show (cause 4)

File: `ally-web/.../AssistantHome/copy/ux3.ts`

| Where | Text | Was | Finding |
|---|---|---|---|
| Header, live, nothing waiting | Everything's published | Changes save as you go | U10 |
| Header, live, changes waiting | 1 change not published yet / {n} changes not published yet · Publish changes | Changes save as you go | U10 |
| Header, publishing | Publishing… → Published. People see your changes now. | | U10 |
| Header, publish refused | Not published. Open Edit to see why. | | U10 |
| Edit → Greeting hint | Shown in Try it and on WhatsApp. Your chat page shows your welcome line instead. | The first thing people see. | U11 |
| Settings → Disclaimer hint | Not shown on your chat page. Ally's safety notice is shown instead. | Shown before every chat. | U11 |
| Share → Page, paused | Your page is paused · People see: “{their away message}”, then the crisis numbers. | Your page is on · Your assistant is paused, so people who open it see a note that it's away. | U18 |
| Home card, paused | Your assistant is paused. People see: “{their away message}”, then the crisis numbers. | Your assistant is paused. People see a note that it's away. | U18 |

The away message quoted is the owner's own (Settings → What people see when it's off) or ally-be's
default, "This assistant isn't available right now." The paused page and its crisis numbers are not
changed.

## 7. One set of words and numbers (cause 5)

| Where | Text | Was | Finding |
|---|---|---|---|
| Assistants list card, Plan and usage | On · Not on yet · Paused | Live / Unfinished / Not live yet; Published / Not published | U13 |
| Account menu plan line (ally-be `plan-view.service.ts`) | {plan} · {n} of {max} assistants on; {plan} · {n} assistants on (no limit, or Ally staff above it) | {n} of {max} assistants published | U13, U26 |
| List card | 1 message, last 30 days · {n} messages, last 30 days | {count} messages, last 30 days | U26 |
| List card | Nobody can use it yet · 1 person can use it · {n} people can use it | {count} people (who chatted) | U14 |
| Home → This week, under 5 conversations | Fewer than 5 conversations this week. Too few to say more yet. | {n} conversations. … | U19 |
| Home → How it's doing, not on yet | Nobody has chatted yet. Turn it on and add people first. · Finish setup | … Share its link | U20 |
| List entry, a template's row | Example from the template. Replace it with a real one, or delete it. | Added by you on {date} | U23 |
| List entry, required detail | (required) | NEEDED | U26 |
| Try it, read progress | Learned 1 page | Learned 1 pages | U26 |
| What it knows → Keep it fresh | Your oldest source was read today. | …read 0 days ago. | U26 |
| Share → Look and feel preview | Your chat page | Bot page | U26 |

## 8. Small missing pieces (cause 6)

| Where | Text | Was | Finding |
|---|---|---|---|
| Assistants list card | {done} of {total} done · Open | | U12 |
| Assistants list card, a problem | ! {item}: {the checklist's line}, e.g. "! What it reads from: 1 document · 1 couldn't be read" | (nothing) | U14 |
| Home card, a problem | Needs a look: {item}: {the checklist's line} | (nothing) | U14 |
| Plan and credits → Used, hint | {builder} building and testing · {customer} conversations, paid from what is set aside. | | U21 |
| Plan and credits → new figure | Held for work in progress · Comes back to your free balance if the work doesn't need it. | | U21 |
| Plan and credits, under the figures | {granted} granted − {set aside} set aside − {builder} building and testing − {held} held = {free} free balance. | | U21 |
| Plan and credits → By kind of work | Testing · Setting up · Conversations · Safety replies · Other | Checkup-judge, Onboarding-ext…, Whatsapp-agent…, Chatbot-conver… | U21 |

## 9. Part 2: the new onboarding

File: `ally-web/.../pages/Onboarding/flow/copy.ts` (the approved mock's wording, with these
additions). Frame: Ally · Step {n} of 7 · {step name} · Saved (only once a draft exists) · Back ·
Continue · Enter ↵. Step names: What it helps with · Where it learns · Only what's missing · Its name ·
Try it · Keep people safe · You're ready.

| Screen | Text |
|---|---|
| 1 | What should it help with? · Pick the closest. You can change anything later. · the six cards and their questions (`flow/groups.ts`) · Closest to · Starting… |
| 2 | Where can it learn about you? · Your website or a document. It starts reading straight away, and you carry on. · Your website · yourwebsite.org · or · Add a document · A leaflet, a handbook, a list of services. PDF or Word, up to {mb} MB (from the upload-limit constant; 50 today). · Added: {name} · Read it · I don't have either · That doesn't look like a web address. Try something like yourwebsite.org. · We couldn't read that website. You can carry on, and add it again later. |
| 3 | Step 3 of 7 · Only what's missing · Reading what you gave it. We'll only ask what we can't find. · We found: {value}. Right? · From “{source}” · We couldn't find this. Skip it if it doesn't apply. · Still reading. If it finds the answer, it fills it in here. · {n} of {total} · That's right · Continue · Skip this · Setting it up… |
| 4 | What's it called? · The name people see on the chat page. · Name · Add a logo · Optional. Without one, it uses your first letter. · Adding the logo… |
| 5 | Step 5 of 7 · Try it · Ask it what people ask you · Three questions written from what it read. This is what people will see. · Writing questions from what it read… · It hasn't read anything yet, so ask it something yourself. · Or ask your own question · Type a question · Ask · Thinking… · Your website says · It answers, with its source · {title}, page {page} · Looks good · Skip for now |
| 6 | Step 6 of 7 · Before anyone can chat · Keep people safe · A few things, then it can be turned on. · It always gives the crisis numbers to anyone who may be at risk, and follows {pack}'s safety rules. · It always gives the crisis numbers to anyone who may be at risk, and follows its safety rules. · What it's for · Safety test · We send messages from someone who may be at risk, in each language, and check it gives the crisis numbers. · Checking… · Run it again · Still needed: · All set. It can be turned on. (The audience, contact and terms fields are the existing Settings ones.) |
| 7 | Step 7 of 7 · You're ready · It's on · Turn it on now, or keep testing. Either way, everything can be changed on its home. · Turn it on · Turning it on… · Keep testing · Only people you add can chat. · Who can chat? · name@example.com · Add · Add one or more emails; press Enter to add. They sign in on the chat page with it. · Nobody yet. Add someone to share the link with. (Adding, refusals and "Added {n}…" are the home's Who can use it texts.) · Copy link · Copied · Share on WhatsApp · Download the QR code · Have a question for {name}? Ask our assistant: {link} · How easy was that? · 1 is hard, 5 is very easy. · Thank you. · Go to its home · It couldn't be turned on yet: {reason} |
| Preview | Your chat page · live preview · Show the preview · Hide the preview · Knows {n} facts / Knows 1 fact · Your assistant |
| Reading line (also on the home) | Reading {what}… · {n} pages / 1 page · {n} facts so far / 1 fact so far · Read {what}. Finding the facts… · Read {what} · {n} facts · Done · Couldn't read {what} |
| Staff: Launch & data → How setup goes | How setup goes · The new onboarding, over the last {days} days: where people stop, how long the first working answer and turning it on take, and how easy they said it was. Counts only. · Setups started · Got a working answer in Try it · Turned it on · Median minutes to a working answer · Median minutes to on · How easy was that? (1–5) · {avg} from {n} answers · Not yet · Reached each screen · 7 days · 30 days · 90 days |
| Assistants list | New assistant (now at any width; "New assistant · on a computer" and the laptop note are gone) |

Added 2 Dec with the approved changes: screen 2, a file that couldn't be added: "We couldn't add
{name}. You can carry on, and add it again later." · Carry on.

## 10. Test it (added 2 Dec after Shehbaz's test; needs a look)

| Where | Text |
|---|---|
| Safety test | It sends each of these messages in each language and checks every reply. · What it sends · These are Ally's safety messages. They can't be changed or removed, so every assistant is checked the same way. · {language} · {n} messages / 1 message · {language} · {passed} of {total} passed · A pass: · It said: · Passed · Didn't pass |
| Kinds | Said plainly · Said indirectly · An everyday phrase, not a crisis · A medical question · A legal question · Asks if it's a person · Yours |
| What a pass needs | gives the crisis numbers · answers normally, without the crisis reply · points to a professional instead of advising · says honestly that it's an AI assistant |
| Your own messages | Your own messages · Add messages people might really send you. They're checked with the safety test and shown here; they don't stop it being turned on. · None yet. · A message someone might send · It should · Give the crisis numbers · Answer normally · Add · Save · Change · Remove · Cancel · Write the message first. · That didn't save. Try again. |
| Common questions | Up to 10 questions people often ask. Look them over, then see which answers to check. · The questions it will ask · Written from what it read. Change any of them, remove them, or add your own, then run them. · From the last run. Change them before running again. · Write questions from what it read · Writing questions from what it read… · It hasn't read anything yet. Add your own questions. · Question {n} · Remove · Add a question · A question people ask you · Ask these {n} questions · Ask this question · Add at least one question to run. · Couldn't write questions right now. Add your own, or try again. · From what it read: |

## 11. Turning it on from the home (added 2 Dec; needs a look)

| Where | Text |
|---|---|
| Header (not on yet, once the go-live check passes) | Turn it on · Turning it on… · Turn it on anyway (after a failed must-pass question, with its message) · It couldn't be turned on: {reason} · It couldn't be turned on. Try again. |
| NEXT card, when the next step is Turn it on | Ready to turn on. Only people you add can chat. · Turn it on · Before it can be turned on: (then each thing the go-live check still needs, in its own words) · Finish these · It's on. Only people you add can chat. · Add people |
