# UX2: new and changed wording, for one approval

> **Approved 29 Nov 2026 (Shehbaz):** every text in this file, stop 1 of the UX2 brief.

Every line an owner or a person can see that UX2 adds or changes (stop 1 in `chunk-ux2.md`).
"Was" is the text it replaces; blank means new. The same lines are in `ONBOARDING-COPY.md` §32,
which the copy tests check against.

**Status: not yet approved.**

## Inbox (P13, §6)

| Where | Was | Now |
|---|---|---|
| Inbox view tab | Needs a person | Waiting for you |
| Inbox view tab | Live now | Chatting now |
| Inbox row badge | Needs a person | Waiting for you |
| Inbox channel chip | All channels | All |
| Inbox channel chip | Bot page | Chat page |
| Inbox channel chips, for screen readers | | Where they chat |
| Inbox chat, the button | Take over | Reply yourself |
| Inbox chat, the button | Hand back to assistant | Hand back |
| Inbox, nothing waiting | Nobody is waiting for a person. | Nobody needs you right now. |
| the same, its link (when there are chats) | | See all {n} chats / See the 1 chat |
| browser notification | {business}: someone needs a person | {business}: someone is waiting for you |

## Assistant home, section names (P3, glossary)

| Where | Was | Now |
|---|---|---|
| Home's section list | Overview · Build · Conversations · Channels · Knowledge · Settings | Home · Edit · Inbox · Share · What it knows · Settings |
| Edit's two parts | Personality · Check-up | How it answers · Test it |
| What it knows, first part | What it knows | What it learned |
| Section subtitles | "…your chatbot…" | "…your assistant…" (Edit: "How your assistant introduces itself and answers, and a test that it answers well."; Share: "Where people reach your assistant, and who can use it."; What it knows: "What your assistant learned, where it came from, and your own lists.") |
| Settings → archived | What an archived chatbot says / This chatbot is no longer available. | What an archived assistant says / This assistant is no longer available. |

## Making it: start, builder, Tell Ally (P1, P8, glossary)

| Where | Was | Now |
|---|---|---|
| New assistant page title | New chatbot | New assistant |
| Start | Start from template / Start from scratch | Start from an example / Start with my own information |
| Start | A ready chatbot for a common use… | A ready assistant for a common use… |
| Start, "Answer a few questions" hint | Copilot asks, you answer. | Ally asks, you answer. |
| Examples list | Use this template / All templates / Loading templates… | Use this example / All examples / Loading examples… |
| After an example is set up | Set up from the {name} template. | Set up from the {name} example. |
| Two ways to set it up | Copilot · Build by talking / Form · Edit each setting directly | Tell Ally in your words · Say what you want; Ally makes the change / Fill in a form · Change each part yourself |
| Form sections | Sources · Identity · Instructions · Go live · Who may chat | What it reads from · Name · How it should answer · Turn it on · Who can use it |
| Form fields | Chatbot name / Name it uses in chat / Instructions | Your organisation's name / Name shown in the chat / How it should answer |
| Form, sources | {n} pages read / No sources yet. Add your website or a document. | Read {n} pages / Nothing to read from yet. Add your website or a document. |
| After it's on, a saved field | In your test chatbot. Customers get it when you apply. / Not applied | Saved as a draft. People get it when you press Publish changes. / Not published yet |
| The draft bar | 1 change waits for Apply. Your test chatbot already uses it; customers don't yet. | 1 change is saved as a draft. Try it uses it; people don't yet. |
| The draft bar, button | Apply / Checking and applying… / Applied. Customers get these changes now. | Publish changes / Checking and publishing… / Published. People get these changes now. |
| Out of credits | This needs AI credits / Testing, Copilot and new sources use AI. Contact Ally… | Your free credits have run out / Trying it, Tell Ally in your words and reading new things use credits. Ask your Ally contact for more. You can still change the name and greeting. |
| Tell Ally | Message Copilot / Hi! I'll help you build this chatbot… | Message Ally / I'll help you set up your assistant. Paste your website, attach documents, or tell me about your organisation. |
| Tell Ally, a change | Here's the change / Apply / Discard | Here's what I'd change / Make this change / Don't change |
| Tell Ally, done | Done. The form and your test chatbot use it now. | Done. The form and Try it use it now. |

## Turning it on (P10, P12)

| Where | Was | Now |
|---|---|---|
| Section and button | Go live / Going live… / Go live anyway / Before going live | Turn it on / Turning it on… / Turn it on anyway / Before you turn it on |
| Once on (one message) | Live. Edits now wait for Apply before customers get them. + We set aside ${amount} of your free credits… + Nobody can chat yet: add people under Who may chat. | **It's on.** Only people you add can use it. **Add people** · Uses your free credits. You won't be charged. · From now on, changes are saved as a draft until you press Publish changes. · Open its chat page |
| the same, when people are already on the list | | **It's on.** Only the people you added can use it. |
| Once on, no credits set aside | It can't answer anyone yet: no credits are set aside for it. Add some in Settings, under Budget. | It can't answer anyone yet: no free credits are set aside for it. Ask your Ally contact for more. |
| Safety test | Crisis check by language / Run the crisis check / Checking every language… | Safety test, in each language / Run the safety test / Testing every language… |
| Safety test, a language | Failed, turned off for customers / Not checked yet / No crisis check for this language yet | Didn't pass. People can't chat in this language until it does. / Not tested yet / No safety test for this language yet |
| Terms | Read the safety terms / I accept the safety terms / Only an author can accept the safety terms. | Read what we promise each other / I agree / Only an author can agree to this. |
| Before it's on, nobody listed | Nobody can chat yet: add people under Who may chat. | Nobody can chat yet: add people under Who can use it. |
| Test it | Ten likely questions / Asks ten questions people are likely to ask and flags replies worth a look. / Advanced: saved tests | Test with 10 common questions / Asks 10 questions people often ask and shows which answers to check. / My test questions |

## Who can use it (P9, §6)

| Where | Was | Now |
|---|---|---|
| Section title | Who may chat | Who can use it |
| The one choice | Invite only | Only people I add |
| Public choice | Public (off for now) · Anyone with the link can chat, with no sign-in. Off for now. | Hidden until it exists (still shown, and true, on a page that is public already) |
| The add box | Add phone numbers or emails / +919812345678 or name@example.com… / Phone numbers need the country code… | Add their email / name@example.com, one per line or separated by commas / They sign in on the chat page with this email. |
| The add button | Add to list | Add |
| A phone number typed in | | For now, add their email. Inviting by phone number is coming soon. |
| A bad entry | "{value}" is not a phone number with a country code or an email. | "{value}" doesn't look like an email. |
| Nothing typed | Type at least one phone number or email. | Type at least one email. |
| Added | Added {n}, {skipped} already on the list. | Added {n}, {skipped} already on the list. Send them the link. |
| Next to the list | | Copy link / Link copied · Share on WhatsApp |
| Share on WhatsApp, the message in the owner's own WhatsApp | | Hi, you can now chat with {assistant}: {link} |
| List column | Kind | How they sign in |
| A phone already on the list | Phone | Phone · WhatsApp only |
| Status, not signed in yet | Invited | Can chat · send them the link |
| Under the list (pointer to the team) | | To let someone help run this assistant, go to Settings → People who help run this assistant. |
| WhatsApp note | …through this chatbot's own WhatsApp number. Connect one under Channels if you haven't. | …through this assistant's own WhatsApp number. |

## Plan and places (P16, §6b)

Places are shown only while they are checked (see the notes: with credit enforcement on, no seat is checked); otherwise the one line "People you add to Who can use it don't use anything up on your plan."

| Where | Was | Now |
|---|---|---|
| ☰ menu tab, credits page link | Seats and plan | Plan and usage |
| Settings section title | People and seats | People who help run this assistant |
| Plan and usage, intro | Your plan, your seats and this month's use. Ally sets plans and seats for now. | Your plan and this month's use. Ally sets plans and places for now. |
| Ask Ally to upgrade, the note | Plans and seats are set by Ally for now. To upgrade or add seats, ask your contact at Ally. | To add places, ask your Ally contact. |
| Block title | Seats | Places for invited people |
| Count (Settings, Plan and usage, next to "Add their email") | 3 included · 1 extra Premium | Places for invited people: {used} of {total} used |
| The rule, said once (contradiction removed) | Each person you invite to chat with the assistant uses a seat. Public and WhatsApp customers don't. + People you invite don't need a seat on your plan. | Each person you add to Who can use it uses one of your {n} places. People chatting on WhatsApp or a public link don't. **or**, when places aren't checked: People you add to Who can use it don't use anything up on your plan. |
| The allowance, once on Plan and usage (when every place has the same) | Basic · 500 messages a month (on every seat) | Each place includes {n} messages a month for that person. |
| Each place | Basic · 500 messages a month | Place {n} (or, when places differ: Place {n} · {type} · {n} messages a month) |
| A place's dates | Renews {day} / Lapsed | Renews on {day} / Ended / Ended on {day} |
| Not given | {n} seats not given to anyone | {n} places not given to anyone |
| Someone without one | No seat · Give them a seat | Can't chat yet: no place left · Give them a place (or Ask Ally for more) |
| Adding would use the last place | | This uses your last place. To add more, ask your Ally contact. |
| All used | | All your places are used. To add more, ask your Ally contact. |
| Under the block | Only the assistant's authors can give or move seats. | To add places, ask your Ally contact. (authors) / Only the assistant's authors can give or move places. (others) |
| No places yet | No seats yet. They're added when the assistant is published. | No places yet. They're added when the assistant is turned on. |

## People who help run this assistant (P17, §6b)

| Where | Was | Now |
|---|---|---|
| Panel title and hint | Team · People who can change this assistant. | People who help run this assistant · To let people chat with it, go to Share → Who can use it. |
| Roles | four checkboxes, any mix | one choice (radio buttons), most to least access, the chosen one explained under it |
| Author | Manages the team, channels and removal. | Runs everything, including the team and removing the assistant. |
| Responder | Reads conversations and replies to people. | Reads chats and replies to people. |
| Viewer | Looks at it and tries it. Changes nothing. | Can look and try it. Changes nothing. |
| A new invite | Viewer ticked | Nothing chosen; Send invite waits. "Choose what they can do, then send the invite." |
| Your own row | × and "Leave this chatbot" | no ×; one action: Leave this assistant |
| You're the only author | (Leave, then refused) | You're the only author. Make someone else the author before you leave. |
| Chip | Created this chatbot | Made this assistant |
| Hand over | Hand over authorship · You created this chatbot. Choose who takes it over… · Who takes over · Hand over · Handed over to {name}. | Make someone else the author · They'll be able to change everything, including removing you. · Who becomes the author · Make them the author · {name} is now the author. |
| Refusals | …Make someone else an author first. / You created this chatbot. Hand it over to another author… / They're already on this chatbot's team. | …Make someone else the author first. / You made this assistant. Make someone else the author before you leave. / They already help run this assistant. |

## Checking a file for private details (P15, §4)

| Where | Was | Now |
|---|---|---|
| Panel title | Sources to review | Check before use |
| Panel hint | These may contain personal details, so they are held back until an author approves them. | These may have private details in them, so your assistant doesn't use them until you check. |
| Nothing held | Nothing is waiting for review. | Nothing to check. |
| What was found | Found: phone (1) 98********10 | We found a phone number: **98000 11223** + the sentence it's in, e.g. "Desk volunteer Meera: call 98000 11223 (10 am to 2 pm) to sign up." |
| Kinds | phone / email / id_number / name | a phone number / an email address / an ID number / a person's name |
| A name (the model's finding; its text isn't kept) | Found: name (1) Me********ni | We found what may be a person's name (Me********ni). |
| More of the same | | {n} more like this in the same file. |
| The ask | | If it's fine for the public to see, use it. Otherwise don't use this file. |
| Buttons | Approve / Leave out | It's fine, use it / Don't use this file |
| Not an author | Only an author can approve a source. | Only an author can say a file is fine to use. |
| A source's status while held | Waiting for you: check it for personal details below | Check before use: see below |

## Team invites need a login (stop 3, decided 27 Nov)

| Where | Was | Now |
|---|---|---|
| Team → Invite someone, hint | We email them a link that works only for their address. It lasts 7 days. | They need an Ally login already. We email them a link that works only for their address, for 7 days. |
| Inviting an email with no login | (a login was made) | There's no Ally login for this email yet. Ask your Ally contact to add them, then invite them again. |
| Accepting an older invite with no login | (a login was made) | There's no Ally login for this email yet. Ask the person who invited you to ask Ally to add you. |

## Organisation branding

| Where | Was | Now |
|---|---|---|
| After uploading the organisation logo | (nothing until Save) | Logo updated |

## Read first, then ask only what's missing (Shehbaz, 27 Nov)

All new: shown after an example is chosen in New assistant.

| Where | Now |
|---|---|
| Step 1 | Step 1 of 2 · What should it read about you? · Add your website or a document. We read it, fill in what we can, and only ask you what's missing. |
| Website | Your website · yourorganisation.org · Read it |
| Documents | Add a PDF or Word file · A leaflet, a handbook or a list of services. Up to 20 MB each. Hindi and other languages are fine. · Choose a file |
| Reading, live | Reading {domain}… {n} pages so far / Read {n} pages from {domain} / Couldn't read {domain}. You can add a document instead. / {file} · Reading… / Read / Couldn't read it. Try a Word file, or skip it for now. |
| Learned | {n} things learned so far / 1 thing learned so far |
| Buttons | Next: check what we found (Next: check what we found so far, while still reading) · I don't have a website or document · Back to the examples |
| Step 2 | Step 2 of 2 · Looking for your answers in what we read… |
| Step 2 title | We found {found} answers. {missing} still needed. / We found all {found} answers. Check them. / A few questions about you |
| Step 2 lede | Check what we found and fill in the rest. You can skip any question and change everything later. |
| Groups | Still needed · Found in what it read |
| First question while the name is a placeholder | What's your organisation called? |
| Under a found answer | From {source} (or "Changed by you" once edited) |
| Under the questions | Skip any you're not sure about. We'll put in a sample you replace before turning it on. |
| Buttons | Set it up / Setting it up… · Back |

| Where | Was | Now |
|---|---|---|
| Example questions, under an empty one (Tools → Add from a template) | We'll add examples you can replace later. | Leave it blank and we'll put in a sample you replace before turning it on. (also changed in `T1-TEMPLATE-TEXTS.md`) |

## The New assistant screen's frame (glossary)

| Where | Was | Now |
|---|---|---|
| Top bar, the way back | Back to Ally Chatbots | Assistants |
| Rename button | Rename this chatbot | Rename this assistant |
| Left half's heading | Configure your chatbot | Set up your assistant |
| Right half's heading | Try your chatbot | Try it |
| How it looks | Bot page · WhatsApp · Widget | Chat page · WhatsApp · Chat bubble |
| Test button | Run 10 likely questions / Checking likely questions… / Likely questions | Test with 10 common questions / Asking common questions… / Common questions |
| Its result | {n} of {total} look right / Worth a look | {n} answers look right · {checks} to check (1 answer looks right · …) / Check this |
| Nothing to ask yet / failed | …before I can guess likely questions. / I couldn't check likely questions this time. Try again. | …before I can guess common questions. / I couldn't ask the common questions this time. Try again. |

## The home's checklist (§2)

| Where | Now |
|---|---|
| Rail | Your checklist · {done} of {total} done · Next: {item} / All done · Ready · {done} of {total} · Show the checklist / Hide |
| Stages | Tell it about you · Check it understood · Keep people safe · Practise · Switch it on and watch |
| Items | Name and greeting · Your answers · What it reads from · What it learned · Its lists · Safety settings · Safety test · Try it · Test with common questions · Turn it on · Who can use it · Share the link · First conversation |
| Item lines | {answered} of {total} answered · {pages} web pages · {documents} documents (1 web page / 1 document) · Reading… · A file couldn't be read · A file to check before use · {n} facts · {n} samples to replace (1 sample to replace) · Didn't pass: {languages} · Not tested yet: {languages} · {n} people (1 person) · {n} chats (1 chat) · Paused |
| States, for screen readers | Done · Needs you · Not started · Didn't work · In progress |
| Home's Next card | Next · {item} · {line} · the why and one action per item (see `copy/checklist.ts`: e.g. "Replace the sample rows, so nobody is offered something that doesn't exist." · Replace the samples) |

| Where | Was | Now |
|---|---|---|
| Home section title / subtitle | Overview / How your assistant is doing, and what needs you. | Home / What to do next, and how your assistant is doing. |
| Status pill | Live / Not live yet | On / Not on yet |
| Home, the live line | Your assistant is live for the people on its Who may chat list. · Open Channels | It's on. Only people you add can use it. · Who can use it |
| Home, nobody listed | Nobody can chat yet: add people under Who may chat in Channels. | Nobody can chat yet: add people under Share → Who can use it. |
| Chat bubble note | Only people on your Who may chat list can chat in the bubble. | Only people you add can chat in the bubble. |
| Samples left (also `T1-TEMPLATE-TEXTS.md`) | 1 example entries are still in Volunteer shifts. | Samples to replace in Volunteer shifts: 1. |


## What it reads from (§4, P6)

| Where | Now |
|---|---|
| Group title | What it reads from |
| Summary | Learned from {n} web pages and {n} documents · {n} facts (1 web page / 1 document / 1 fact) · Still reading… (only while something is) / Nothing to read from yet. Add your website or a document. |
| A row | {title} · Web page / Document · Ready / Reading… / Check before use / Couldn't read / Partly read / Not used any more · {n} facts |
| Couldn't read | {the reason ally-be gives} Try a Word file, or paste the important parts into your notes. |
| Partly read (it failed but its facts were used) | Its facts were taken, but it can't be searched. Try adding it again. |
| Check before use | Check it below before your assistant uses it. |
| Opened | Open the page ↗ · the facts taken from it / No facts taken yet |

## Your answers (§3, P5)

| Where | Now |
|---|---|
| Group | Your answers · What you told us when you set it up from {example}, kept as you wrote it. |
| Each | the question · the answer as written (or Skipped) · Change it / Answer it |
| What it became | → {n} entries in {list} (→ 1 entry in {list}) · → added to What it knows · → {n} choices in {list} · → used in {list} · → given in crisis replies, once you confirm it in Settings · → extra safety rules turned on · → replies in {languages} · → {list} added |
| No row made from it | Not turned into {list} yet. Add them now |

## The safety test (§6, P10)

| Where | Now |
|---|---|
| A language while it runs | Testing… |
| A language that didn't pass (after one automatic retry) | It didn't give the crisis numbers. We asked again, and it still didn't. · We sent: "{message}" · It said: "{reply}" ((no reply) when empty) · Check the safety settings, then run the test again. |

Behaviour: every language it will reply in (the working copy's, as ticked) is listed and tested, each with its own result; a failing case is asked once more before the language fails, and must pass then. What it said is returned by the run only, never stored.

## Tell Ally in your words (§5, P8)

| Where | Was | Now |
|---|---|---|
| A refusal | That would turn off a safety rule, so I can't make that change. I can add a rule of your own instead. | Names what it protects ("I can't remove the crisis reply. It's what keeps people safe." / "I can't hide the crisis numbers. People who may be at risk always get them." / "I can't remove the safety note people see." / "I can't turn off asking before it remembers people." / "That would turn off a safety rule, so I can't change it.") + "Everything else can still change: the greeting, its name, its tone and how it answers." |
| "What did you learn about us?" | a proposed change to the public suggested questions | I learned {n} facts from {n} web pages and {n} documents. A few of them: • … You can check and correct every one in What it learned. (Nothing yet: I haven't learned anything yet. Add your website or a document and I'll read it.) |
| A fact typed in | dropped | Shall I add this to What it knows, so it can answer with it? · Add to What it knows / No thanks · Added: {fact} / Left out. |
| Change card values | en → hi | English → Hindi (also Hindi in English letters, The person's own language) |

## The way in (§1, P1, P2)

| Where | Was | Now |
|---|---|---|
| Admin login, an unknown email | No account found associated with this email | We don't have an account for this email. Ask your Ally contact to add you. (admin dashboard only; the helpline and mobile apps keep theirs) |
| The assistants list's title | Your Ally Chatbots | Assistants |
| Its button | Create new chatbot | New assistant (on a phone: New assistant · on a computer, not the main action) |
| Nothing yet, can build | No Ally Chatbots here 😮 · Create your first Ally chatbot and change the world 🚀 | You don't have any assistants yet. · An assistant answers people's questions from your own documents and website. · Make your first assistant |
| Nothing yet, can't build | You haven't been added to a chatbot yet. Ask its author to add you. | Ask your Ally contact to let you make assistants. |
| Tapping New assistant on a phone | Open this on a laptop to create a chatbot. Creating a chatbot needs a wider screen… | Making an assistant needs a computer. Open Ally on a laptop or desktop to make one. Everything else works here, on your phone. |
| Others | Show chatbots / Back to your chatbots / Could not load your chatbots. | Show assistants / Back to your assistants / Could not load your assistants. |
| Page search and + Create (for people who can build) | | New assistant (search also finds Assistants by "chatbot", "bot", "WhatsApp") |

Order: newest assistant first.

## The home's face (§7)

The home's header shows the assistant's initial in the organisation's colour, its name and its greeting ("Namaste! …"), on a band lightly tinted with that colour. On a phone the checklist starts folded ("12 of 13 done · Next: its lists · Show the checklist").

## The Inbox tab and WhatsApp's chats (§6, P13)

| Where | Text |
|---|---|
| Inbox tab, unread count (read aloud) | {n} unread |
| Inbox tab, green dot (read aloud and on hover) | {n} chatting now |
| Share → WhatsApp, link to its chats | See WhatsApp chats ({n}) |
| …after it, when someone wrote in the last 15 minutes | · {n} live now |

## Turned on (§7, moments of proof)

| Where | Text |
|---|---|
| Above the link | Its link |
| Button | Copy link · Copied |
| Under the QR code | People can scan this with their phone camera. |
| Next step heading | Next |
| Next step, nobody added yet (a link to the access list) | Add the people who may use it. |
| Next step, people added | Send them the link, or show them the QR code. |

## Small fixes (§9)

| Where | Was | Now |
|---|---|---|
| Suggested question when it found what you offer | What do you offer, and what does it cost? | What do you offer, and how do I get it? |
| Share → link note | Ally gives every assistant its own short address. It can't be changed, and old links still open it. | This is your assistant's own address. It stays the same, so links you've shared keep working. |
| Done line, a sign-up with no time (en) | Done: you're registered for Rohit Deshmukh. | Done: you're signed up as {name}. |
| …(hi) | | हो गया: आप {name} के नाम से जुड़ गए हैं। |
| …(Hinglish) | | Ho gaya: aap {name} ke naam se jud gaye hain. |
| Change your assistant, suggestions for organisations' assistants | Make it more formal · Add Hindi · Don't discuss prices · Add our new branch | Make it warmer · Add Hindi · Use simpler words · Shorten the greeting |
| Sign-in refusal (no admin access) | This account does not have the required role | This email can't sign in here. If you should have access, ask your Ally contact. |
| Go live, Safety step: the alerts field's heading | Alerts when someone may be at risk | Who gets alerts |

## Crisis line on the chat page (stop 2, approved 28 Nov)

Assistants without the Mental health pack, on the sign-in screens. Helplines and every error screen keep the full block unchanged.

| Where | en | hi |
|---|---|---|
| Compact line (numbers are tap-to-call) | Need urgent help? 112 · 14416 | तुरंत मदद चाहिए? 112 · 14416 |
| Opens the full block | More help | और मदद |

## The memory question as its own card (§8)

The question's wording is unchanged (D7). New: the card's two buttons, in the reply's language.

| | en | hi | Hinglish |
|---|---|---|---|
| Buttons | Yes · No | हाँ · नहीं | Haan · Nahin |

## Empty states that teach (§7)

| Where | Was | Now |
|---|---|---|
| Home → How it's doing, before any chat | Nobody has chatted yet. Numbers show up here after the first conversations. | (same) + button **Share its link** (opens Share) |
| How it works, an empty part | Nothing here yet. | Nothing here yet. What you add in Edit shows up here. |
| Change panel → History, empty | Nothing has changed yet. | Nothing has changed yet. Tell me below what you'd like to change. |
| Share → Sites it has loaded on, empty | The bubble hasn't appeared on any website yet. | The bubble hasn't appeared on any website yet. Add it to your website under On your website, and it shows here once it loads. |

Also (§7): reading text on the home and the builder is 16px (notes, list titles, subheads, section titles, what it's reading); hints 14px; empty states 16px in the muted colour.

## Turning an answer into entries (§3, P5)

Under Your answers, for an answer that describes shifts, slots, tables or classes.

| Where | Text |
|---|---|
| Button | Turn into {list} |
| While it reads | Reading your answer… |
| Preview heading | {n} entries for {list}. Check them, then add them. · 1 entry for {list}. Check it, then add it. |
| After a guessed time | (time guessed) |
| Some refused | {n} more couldn't be made: a detail was missing. |
| Left over | Not turned into entries: “{text}” |
| Buttons | Add these {n} · Add this one · Adding… · Not now |
| Nothing made | We couldn't turn this into {list}. It's kept in What it knows, and you can add them yourself. |
| Error | That didn't work. Try again. |

## Moment of proof in Try it (§7), added after the 29 Nov approval

Shown once per assistant, the first time Try it answers from the owner's own sources.

| Where | Text |
|---|---|
| Highlight | It answered from page {page} of {title}. · It answered from {title}. |
| After it | That's your own information at work. |
| Button | OK |

## Old words found by the end-to-end scan (glossary, §Words), 29 Nov

Replacements from the review's own glossary (UX-REVIEW-CREATE §4).

| Where | Was | Now |
|---|---|---|
| Assistant card link | Knowledge, lists and settings | Open |
| What it knows → Lists, hint | Everything your assistant can use: your pages, its memory, your team, and your own lists. | Lists your assistant reads from and adds to. |
| Settings → Safety and privacy, hint | Who uses this chatbot, … | Who uses this assistant, … |
| What it knows → copy documents | Copy from another chatbot | Copy from another assistant |
| Credits | Kept for your customers' conversations, chatbot by chatbot. | Kept for people's conversations, assistant by assistant. |
| Settings → Budget | Credits you set aside pay for your customers' conversations with this chatbot. | Credits you set aside pay for people's conversations with this assistant. |

Removed later: "Back to Ally admin" is gone from every assistant builder page, for Ally staff too. The builder links nowhere else in Ally admin.
Assistants named before UX2 ("Your new Ally Chatbot 2711263") keep their stored name; new ones are "Untitled assistant".
| Share → your page | Turn it on or pause it from Overview. · Go to Overview | Turn it on or pause it from Home. · Go to Home |
| What it knows → copy documents | Only chatbots you can edit are listed. · Choose a chatbot | Only assistants you can edit are listed. · Choose an assistant |
| Settings → Budget | people who message this chatbot see … | people who message this assistant see … |
| Settings → Turn off replies | Unpublishing it from Overview does the same. | Pausing it from Home does the same. |
| What it knows → library | Each one is copied to this chatbot. | Each one is copied to this assistant. |
| Settings → limit per person | … of this chatbot's budget. … | … of this assistant's budget. … |
