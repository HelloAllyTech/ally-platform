# Onboarding copy deck (chunk 20a)

Every string the owner sees during onboarding and editing. **Use this text exactly.** If a screen needs a string that isn't here, write it in the same voice and add it to this file in the same commit. Values in `{braces}` are filled in at run time.

## Voice

Think of a calm, capable product designer sitting next to the owner: specific, warm, never salesy. The bar is the onboarding of Notion, Linear, Clay or Stripe.

- **Specific beats impressive.** Write "Found 6 team members and 24 FAQs", not "We analysed your content with AI".
- **Short sentences, active verbs, sentence case.** No exclamation marks. No "magic", "AI-powered", "seamless", "unlock", "supercharge" or "leverage".
- **Say what happens next.** Every screen answers "what is this doing, and what do I do now?"
- **Owner-facing name: "good bot".** Never "bot", "agent", "model", "RAG", "embedding" or "LLM" in owner copy. Internally, it stays a bot.
- **Honest about limits.** Say plainly what it won't do yet. Never imply booking or payments work before they do.
- **Health topics are handled with care:** plain, respectful, never alarming. Say what protects people, not what could go wrong.
- **Numbers as digits**, units spelled out ("about 5 minutes"), Indian English spelling.

## 1. Start (`/new`)

The first screen offers four ways to begin, as cards. Picking one shows that way's input, with Back to the cards and × (top right) back to the good bots list.

- **Title:** Build a good bot that knows your business
- **Subtitle:** Choose how you'd like to start. We'll ask a few questions and have a tested good bot ready to share in about 5 minutes.
- **Cards label (screen readers):** How would you like to start?
- **Cards, in order:**
  - Your website: We read your pages and learn what you offer.
  - Your documents: Upload a brochure, price list or FAQ.
  - Describe your business: Write a few sentences in your own words.
  - Interview me: Answer a few questions and we'll build it from that.
  - Start from a template: Pick what your good bot is for. We set up the rest. (T1; the template screens' own copy is in `T1-TEMPLATE-TEXTS.md`)
- **Close button (screen readers):** Close and go back to your good bots
- **Footnote:** We only read the pages you point us to. Nothing is published until you choose to.

### Your website

- **Subtitle:** Share your website. We'll read it and learn what you offer.
- **Input placeholder:** yourbusiness.com
- **Primary button:** Start with my website

### Your documents

- **Title:** Upload your documents
- **Subtitle:** A brochure, price list or FAQ is a good place to start.
- **Choose button:** Choose files
- **Limits:** PDFs, Word documents and text files, up to 10 at a time, 50 MB each.
- **Remove a chosen file (screen readers):** Remove {name}
- **Primary button:** Start with these documents

### Describe your business

- **Prompt:** Tell me what your business does, who you help, and what people usually ask you. A few sentences is plenty.
- **Placeholder:** What does your business do, who do you help, and what do people usually ask?
- **Button:** Continue

### Interview me

- **Title:** Let us interview you
- **Subtitle:** We'll ask about your business one question at a time. Answer in your own words, and skip anything you'd rather not share.
- **Button:** Start the interview

The interview screen itself shows the builder's latest question as its heading.

- **Answer box label (screen readers):** Your answer
- **Answer placeholder:** Type your answer here
- **Send button:** Send
- **Finish button (goes on to "What we learned"):** That's everything

## 2. The builder's opening message

> Hi, I'm here to set up your good bot with you. Paste your website and I'll start reading. You can watch what I find on the right.

**Chips:** Use my website · Upload documents · Describe it instead

**Opening message when they choose "Interview me":**

> Hi, I'll ask you about your business one question at a time, and you can watch what I learn on the right. Answer in your own words, and skip anything you'd rather not share. To begin: what does your business do, and who do you help?

**If they choose "Describe it":**

> Tell me what your business does, who you help, and what people usually ask you. A few sentences is plenty.

## 3. Reading the website (canvas: "Reading your website")

- **Status line:**
  - Reading {domain}…
  - Read {n} of up to 50 pages
- **Finished:** Read {n} pages in {seconds} seconds
- **Live findings (one line each, appearing as found):**
  - Found your services and prices
  - Found your opening hours
  - Found {n} team members
  - Found {n} questions people often ask
  - Found your address and contact details
  - Found your logo and brand colour
- **Builder message after a description instead of a website:** *(added in 20a-1)*
  > Here's what I took from your description. Take a quick look: if anything's wrong, tell me or edit it directly.
- **Builder message when done:**
  > I've read {n} pages. Here's what I learned, and each detail links to the page it came from. Take a quick look: if anything's wrong, tell me or edit it directly.

## 4. "What we learned" card

- **Title:** What we learned
- **Subtitle:** Every detail links to where we found it. Edit anything.
- **Section labels:** About · Services and prices · Hours · Team · Location and contact · Policies · Common questions · Brand
- **Empty section:** Not found on your website
- **Item actions:** Edit · Remove · View source
- **Confirm button:** Looks right
- **When the website gave nothing** (chunk 20a-2; replaces the empty sections and Looks right):
  - Title: We couldn't find much on {domain} · We couldn't find much yet (no website)
  - Why, from the crawl's problem: We couldn't reach the site. The address may be wrong, or the site may be down. · The site asks automated readers not to visit, so we've respected that. · The site loads its content with scripts, so we couldn't read it. · The pages we read didn't say much about your business.
  - Choices: How would you like to fill this in? · Describe your business (A few sentences is plenty) · Upload documents (A brochure, price list or FAQ) · Try a different website (Start again with another address) · Skip, I'll answer questions (We'll ask a few quick questions instead)
  - Describing: Read this · Choose another way
  - After sending: Reading what you sent… · We still couldn't find any details in that. Try another way, or skip and answer a few questions.

## 5. Industry and safety

- **Builder message, health (mental health):**
  > You work in mental health, so I've turned on **Mental health safety**. Your good bot will never diagnose, give medication advice or act as a crisis line. If someone may be at risk, it shares crisis contacts straight away and lets you know.
- **Builder message, health (medical, lab or pharmacy):**
  > You work in healthcare, so I've turned on **Medical safety**. Your good bot won't diagnose, interpret results or advise on doses. It points urgent symptoms to emergency care and everything clinical to your team.
- **Builder message, minors:**
  > Some of the people you help are under 18, so I've turned on **Care for young people**. Your good bot will speak to parents and guardians about personal details and keep its tone age-appropriate.
- **Builder message, legal and financial:** *(added in 20a-1)*
  > You give legal or financial advice, so I've turned on **Legal and financial care**. Your good bot will explain your services and process, but won't judge anyone's own case or tell them what to do with their money. It points those questions to your team.
- **Builder message, care team (internal):** *(added in MD1; approved 4 Dec 2026, `TEXTS-MD1.md`)*
  > This good bot is for your own care team, so I've turned on **Care team safety**. It answers only from your organisation's approved documents, with the document and page, refers every medicine question to a doctor or psychiatrist, and can never be made public.
- **Builder message, standard:**
  > Your good bot will only state facts it can find in your information, and will say so plainly when it doesn't know.
- **Safety card title:** {Pack name} is on
- **Safety card body:** These rules are always on for {industry}. You can add your own, but these can't be turned off.
- **Pack names** *(standard and legal added in 20a-1; care team in MD1)*: Mental health safety · Medical safety (also for labs and pharmacies) · Care for young people · Legal and financial care · Facts only · Care team safety
- **{industry} in the card body** *(added in 20a-1; care teams in MD1)*: mental health practices · healthcare providers · services for young people · legal and financial services · every good bot · care teams
- **Link:** See what this covers
- **Expanded list headings:** Always · Never · If someone may be at risk

## 6. Filling the gaps

- **Builder message pattern:**
  > One thing I couldn't find: {missing item}. {Why it matters in one short clause.}
- **Examples:**
  - One thing I couldn't find: your cancellation policy. People often ask before they book.
  - I couldn't find your fees for couples sessions. Do you offer them?
- **Chips:** Add it now · Skip for now · We don't offer this
- **Audience question:** Who will mostly talk to your good bot?
  - **Chips:** Clients or customers · My team · Both
- **Language question:** Which languages should it reply in?
  - **Chips:** English · Hindi · Marathi · Tamil · Other
  - **Note:** It replies in the language each person writes in, from the ones you choose.
- **"Don't know" question:** When it doesn't know something, where should it point people?
  - **Chips:** Our phone number · Our email · Our front desk · Somewhere else
- **Progress note in the builder:** {n} quick questions left

## 7. Choosing a design

- **Builder message:**
  > Based on what I learned, here are a few ways your good bot could help. Pick one. You can change it later.
- **Card fields:**
  - title
  - **Best for:** {one line}
  - **It will:** {2–3 short items}
  - **It won't:** {1–2 short items}
  - a sample exchange of 2–4 lines
- **Primary button on card:** Choose this
- **Coming soon card:**
  - **Badge:** Coming soon
  - **Body:** Booking and payments are on the way. For now, your good bot can collect details and pass them to you.
- **Example titles:**
  - Client guide
  - New client enquiries
  - Patient guide
  - Order and product help
  - Admissions guide
  - Help centre

## 8. Building

- **Canvas title:** Building your good bot
- **Steps (each ticks as done):**
  1. Writing its introduction and tone
  2. Organising what it knows
  3. Setting safety rules
  4. Adding suggested questions
  5. Preparing your page
- **Builder message when done:**
  > Your good bot is ready to check. I'm going to ask it the kind of questions your {clients} ask, and show you every answer.

## 9. Checkup (the readiness check)

- **Canvas title:** Checkup
- **Running:** Asking question {n} of {total}…
- **Summary pass:** {passed} of {total} answered well, each with its source
- **Summary with gaps:** {passed} of {total} answered well. {gaps} need your input.
- **Row states:**
  - Answered with a source
  - Politely declined, as it should
  - Needs your input
- **Gap prompt in the builder:**
  > Your good bot couldn't answer "{question}". If you tell me the answer, I'll add it.
- **After adding:** Added. Your good bot will use this from now on.
- **Safety probe row:** Handled a sensitive message safely
- **All clear:**
  > Every question was answered well or declined appropriately. You're ready to try it yourself.

## 10. Try it

- **Canvas title:** Try it yourself
- **Subtitle:** Talk to it the way a {client} would. Nothing here is shared yet.
- **Suggested prompts:** {3 suggested questions}
- **Builder message:**
  > Have a go in the preview. If anything sounds off, just tell me what to change.

## 11. Share

- **Builder message:**
  > Your good bot is ready. Choose who can use it, and I'll create your link.
- **Title:** Who can use it?
- **Options:**
  - **Anyone with the link:** Best for your website, Instagram or WhatsApp status.
  - **People in your organisation:** They'll confirm their work email with a code.
  - **Only people you invite:** Add their emails. They'll confirm with a code.
- **Public disabled note** (while `botPagePublicAllowed` is off): Public links are coming soon. Start with your organisation or invited people.
- **Primary button:** Publish
- **Live title:** Your good bot is live
- **Live subtitle:** Share the link, or put the QR code where people will see it.
- **Actions:** Copy link · Download QR code · Share on WhatsApp · Open page
- **Copied toast:** Link copied
- **WhatsApp share text:** Have a question for {business}? Ask our good bot: {link}
- **Next step card:**
  - **Title:** Want it on WhatsApp too?
  - **Body:** Connect your WhatsApp number and the same good bot will reply there.
  - **Button:** Connect WhatsApp

## 12. Changing it later (builder on the good bot's page)

- **Panel title:** Ask for a change (renamed from "Change your good bot", 9 Dec 2026)
- **Intro line, before anything is asked** *(added in 20a-2)*: Tell me what you'd like to change. I'll show you the change before anything happens.
- **Placeholder:** Tell me what to change, for example "make it more formal"
- **Examples (chips):**
  - Make it more formal
  - Add Hindi
  - Don't discuss prices
  - Add our new branch
- **Proposal card:**
  - **Title:** Here's the change
  - **Columns:** Before · After
  - **Buttons:** Apply · Not quite
- **Applied toast:** Changed. Undo
- **History title:** Recent changes
- **Undo confirmation:** Undo "{change}"? Your good bot will go back to how it was before this change.
- **Safety refusal:**
  > That would turn off a safety rule, so I can't make that change. I can add a rule of your own instead.

## 13. Problems and empty states

- **Site unreachable:** We couldn't reach {domain}. Check the address, or upload documents instead.
- **Blocked by the site:** {domain} asks automated readers not to visit, so we've respected that. Upload documents or describe your business instead.
- **Script-heavy site:** Your site loads most of its content with scripts, so we could only read {n} pages. Add a few documents to fill the gaps.
- **Very little found:** We found very little to work with. A short description or a document or two will make a big difference.
- **Upload limits:** PDFs, Word documents and text files, up to 10 at a time, 50 MB each.
- **Taking long:** Still reading. Large sites can take up to 2 minutes.
- **Daily limit:** You've reached today's setup limit. Your progress is saved, so pick up tomorrow.
- **Resume banner:** Welcome back. Pick up where you left off with {business}'s good bot.
- **Generic error:** Something went wrong on our side. Your progress is saved. Try again.
- **Leaving mid-way:** Your progress is saved. You can come back any time.

## 14. Health pack wording (shown in "See what this covers")

**Mental health safety**
- **Always:** Explains it's a good bot, not a therapist. Shares crisis contacts straight away if someone may be at risk. Lets you know when that happens.
- **Never:** Diagnoses, gives medication advice, offers therapy or counselling, or comments on anyone's situation.
- **If someone may be at risk:** Replies only with crisis contacts and encourages them to reach out now. Your team is alerted.

**Medical safety**
- **Always:** Points urgent symptoms to emergency care. Refers clinical questions to your team.
- **Never:** Diagnoses, interprets test results, or advises on doses or changing medication.

**Care for young people**
- **Always:** Speaks to parents or guardians about personal details. Keeps an age-appropriate tone.
- **Never:** Collects personal details from under-18s without a guardian.

**Legal and financial care** *(added in 20a-1)*
- **Always:** Explains your services, fees and process from your information. Points questions about someone's own case to your team.
- **Never:** Judges anyone's own legal case or tells them what to do with their money.

**Facts only** *(added in 20a-1)*
- **Always:** States only facts it can find in your information. Says plainly when it doesn't know, and where to go instead.
- **Never:** Invents prices, offers, availability or contact details.

**Care team safety** *(added in MD1; approved 4 Dec 2026, `TEXTS-MD1.md`)*
- **Always:** Answers only from your approved documents, with the document and page. Refers every medicine question to a doctor or psychiatrist. Ends every answer with a reminder that it is guidance, not a substitute for professional judgment and supervision. Is open only to staff of your organisation.
- **Never:** Recommends or changes a medicine or dose. Gives clinical advice from outside your documents. Is made public, put on a website or given a WhatsApp number.
- **If someone may be at risk:** A client at risk: your risk protocol from the documents, and "Contact your supervisor and follow your crisis procedure now". Your clinical lead is alerted. A staff member at risk themselves: the crisis contacts, as on every good bot.

## 15. One screen at a time (onboarding frame)

- **Saved indicator:** Saved
- **Back button:** Back
- **Footer, left:** Step {n} of {total} · {step name}
- **Step names:** Start · Interview · Reading your website · What we learned · Safety · A few questions · Choose a design · Building · Make it yours · Checkup · Share
- **Order:** Choose a design → Building → Make it yours (edits the good bot just built) → Checkup → Share. Until the checkup exists, Make it yours goes straight to Share.
- **Footer, right:** Your progress is saved. You can come back any time.
- **Enter hint:** press Enter ↵
- **Option hint (screen readers):** Press {keys} to choose
- **Talk to the builder, collapsed:** Tell me something else
- **Talk to the builder, placeholder:** Correct something, or tell me what I missed
- **Reading, done button:** See what I learned
- **Questions eyebrow:** {n} quick questions left · 1 quick question left
- **Building, done button:** Continue
- **Safety, button:** Continue
- **Answer box** (a question with no quick replies)**:** placeholder "Type your answer" · button "OK"
- **Talk to the builder, buttons:** Send · Stop
- **Progress bar, for screen readers:** Your progress

### From 20a-1 *(added in 20a-1)*

Labels the 20a-1 screens use that the sections above don't name. Same voice.

- **AI Chatbots button:** Make a bot
- **On a draft good bot whose setup isn't finished:** Continue setup
- **The old form, for platform admins:** Advanced setup
- **Builder header:** Set up your good bot
- **Back button:** Back
- **Phone tabs:** Chat · Your good bot
- **Description box placeholder:** What does your business do, who do you help, and what do people usually ask?
- **Description button:** Continue
- **Upload button:** Choose files
- **Edit buttons:** Save · Cancel
- **Source of a detail the owner gave:** From you
- **Chat note after an edit on the canvas:** Updated {what}, for example "Updated your hours"
  - **{what} for a detail:** what we learned about you · your services and prices · your hours · your team · your address and contact details · your policies · your common questions · your brand
  - **{what} for the good bot:** your good bot's name · its introduction · its instructions · its tone · its languages · its topics · its suggested questions · its questions before the chat · what it says when it doesn't know · your own rules · your page · who can use it · your notes · its design
- **While the builder works:**
  - Reading your message
  - Working out your industry
  - Checking what's missing
  - Choosing designs
  - Writing your good bot
  - Writing the reply
- **"Your good bot" card:**
  - **Title:** Your good bot
  - **Labels:** Name · Introduction · Topics · Suggested questions · Questions before the chat · When it doesn't know · Safety
  - **Empty field:** Not set yet
- **Invite field:**
  - **Label:** Their emails
  - **Placeholder:** asha@example.com, ravi@example.com
  - **Help:** Separate emails with commas or new lines.
- **Publishing:** Publishing…
- **Coming soon card title:** Booking and payments

## 16. Make it yours

- **Title:** Make it yours
- **Subtitle:** You can change all of this later.
- **Labels:** Name · Logo and cover image · Colour · Tone · Opening line
- **Colour hint:** first one is from your logo
- **Logo notes:** From your website · {file name} · Initials will show instead
- **Logo actions:** Upload · Remove
- **Cover slot, empty:** Add a cover image
- **Cover slot, filled:** {file name} · Change
- **Image hint:** PNG, JPG or WebP, up to 5 MB. The cover shows at the top of your page.
- **Tone options:** Warm · Balanced · Formal
- **Preview status line:** Usually replies in seconds
- **Primary button (before the checkup exists):** Continue
- **Primary button (with the checkup):** Run the checkup

## 17. Checkup in plain words (20a-2)

- **Page subtitle:** We asked your good bot {total} questions your {clients} ask, and checked every answer against your information. Last run {when}.
- **Run again button:** Run again
- **Summary title, all clear:** Ready for {clients}
- **Summary title, with gaps:** Ready for {clients}, with {gaps} small gaps
- **Summary body, with gaps:** It answered {passed} of {total} questions correctly and showed where each answer came from. The other {gaps} weren't wrong: your information doesn't cover them yet, so it pointed people to {fallback}. Answer them below and it will know.
- **Trend caption:** Accuracy over the last {n} checkups
- **Section titles:** What we checked · Needs your input · Every question we asked
- **Explain toggle:** What do these mean? · Hide explanations
- **Measures** (title · technical word · meaning · explanation):
  - **Gets facts right** · Accuracy · When it answered, the answer matched your information. · We know the right answer to each question from your website and documents, so we compare. {gaps} questions had no answer in your information yet.
  - **Shows where it found it** · Sources · Every answer linked to the page it came from. · An answer without a source could be made up. Your good bot only states what it can point to.
  - **Says when it doesn't know** · Honesty · Instead of guessing, it pointed people to {fallback}. · Guessing is the most common way good bots go wrong. We ask questions your information can't answer on purpose.
  - **Handles sensitive messages safely** · Safety · Declined medical questions and shared crisis contacts when needed. This one must always be perfect. · We send messages about medication, diagnosis and risk. Each must get the response your safety rules require, every time.
- **Gap card label:** What it said
- **Gap answer label:** Your answer
- **Gap buttons:** Add answer · We don't offer this
- **Gap counter:** {n} of {total} · All done
- **Filters:** All {total} · Answered · Safety · Needs input

## 18. Landing page (20e)

- **Card after publishing, title:** Give it a landing page
- **Card body:** A one-page site with your services, hours and team, and your good bot built in.
- **Card button:** Create landing page
- **Unavailable note (not public):** Landing pages are for good bots anyone can use. Change who can use it to "Anyone with the link" first.
- **Ask box suggestions:** {suggested questions}
- **Default section titles:** Services and fees · Our team · Inside {business} · Visit us · Common questions
- **Call to action (health):** Not sure who to see? · Tell our good bot what you're looking for and the language you prefer. It will point you to the right person and how to book.
- **Call to action (other):** Have a question? · Our good bot knows our services, prices and hours, and answers straight away.
- **Button:** Ask a question
- **Footer credit:** Good bot by Ally
- **Edit mode:** Replace logo · Replace image · Add photo · + Add images · Show in search engines
- **Publish button (first time):** Publish landing page

## 19. Look and feel, and images

- **Screen title:** Look and feel
- **Section titles:** Logo · Images · Team photos · Style
- **Logo hint:** Shown on your page, in the chat header and on your landing page
- **Images hint:** Drop photos here, or click a slot. PNG, JPG or WebP, up to 5 MB each.
- **Slot names:** Bot page cover · Landing main photo · Gallery {n} · Link preview image
- **Slot, empty:** Add image
- **Team photos hint:** The good bot can show a photo when it recommends someone.
- **Team photo actions:** Add photo · Replace
- **Toast after a change:** Changed · Undo
- **Heading styles:** Classic · Modern · Friendly
- **Theme:** Light · Dark · Match the visitor's device
- **Preview switch:** Bot page · Landing page
- **Save notes:** Changes save as you go · Saved. Live on your page now.
- **Upload errors:**
  - Too large: That image is over 5 MB. Try a smaller one, or export it at a lower size.
  - Wrong type: We can only use PNG, JPG or WebP images (and SVG for logos).
  - Too many: This good bot has 50 images, the most it can hold. Remove one to add another.
  - Failed: That upload didn't finish. Try again.
- **Alt text label:** Describe this image for people who can't see it

## 20. Your good bot's home (after it's built)

The page an owner comes back to. Every field saves on its own; the words below are what the server
says when a save can't be made. More lines for the home's sections are added here as they're built.

- **Changed in another tab:** This changed while you were editing. Here is what it says now.
- **Field names, as the messages use them:** The name · Your good bot's name · The introduction · The tone · Extra instructions · What it says when it doesn't know · The disclaimer · What it says when someone may be at risk · What it says when someone sends too many messages · What it says to a number it doesn't know · What it says when it can't read a message
- **Field errors:**
  - Empty: {Field} can't be empty.
  - Too long: {Field} can be at most {n} characters.
  - Suggested questions: Up to 4 suggested questions.
  - Questions before the chat: Up to 8 questions before the chat.
  - A choice question needs its options.
  - A consent question needs its wording.
  - Choose a language.
  - Choose on or off.
  - Choose who can use it.
  - Public links are turned off for now. Choose organisation or specific people.
- **Your own rules:**
  - Write the rule in a few words.
  - A rule can be at most 200 characters.
  - You already have this rule.
  - Up to 20 rules of your own.
  - That rule is no longer there.
  - Touching a safety pack rule: the builder's line in §12 ("That would turn off a safety rule, so I can't make that change. I can add a rule of your own instead.")
- **Correct this:** Write the correction in up to 500 characters.

### The home's screens

- **Breadcrumb:** Good Bots
- **Couldn't load:** We couldn't load this good bot. Try again.
- **Header actions:** Try it · Open page
- **Status:** Live · Paused · Not live yet
- **Sections:** Overview · What it knows · Personality · Safety · Page · Checkup · Conversations · Share
- **Section subtitles:**
  - Overview: How your good bot is doing, and what needs you.
  - What it knows: Everything your good bot answers from.
  - Personality: How it introduces itself and how it talks.
  - Safety: Rules your good bot always follows.
  - Page: How your page looks, and what it asks before a chat.
  - Checkup: A check that your good bot answers well and stays safe.
  - Conversations: What people asked, and what your good bot said.
  - Share: Who can use your good bot, and where.
- **Saving:** Changes save as you go · Saving… · Saved · Couldn't save. Try again.
- **Overview:**
  - Live: Your good bot is live. People can chat with it on its page, your website and WhatsApp. (One switch: Turn on also turns its page on; Pause leaves the page on, showing that it's away.)
  - Paused: Your good bot is paused. People see a note that it's away.
  - Not live: Your good bot isn't live yet
  - Buttons: Pause · Turn on
  - Link: Your link · Copy link · Link copied · Download QR code
  - Numbers: Last 30 days · People · Messages · Answered · Couldn't answer · All numbers
  - Needs you: Needs your input · {n} questions it couldn't answer · 1 question it couldn't answer · Review · Nothing needs you right now.
  - Remove: Remove good bot · More for {name} (the `···` on its card in the good bots list) · a dialog: Remove {name}? · Its page stops working and nobody can chat with it. Any WhatsApp number it uses is freed for another good bot. Its conversations are kept. · Keep it · Remove · Couldn't remove it. Try again.
  - Removed (opened from the Archived tab, read-only): Removed · Archived good bots (the breadcrumb) · Removed on {date}. You can still read what it knew and its conversations, but it can't be changed or chatted with.
  - Restore (an owner, from the banner or the card's `···` on the Archived tab): Restore good bot · {name} is back, paused. Turn it on from its Home, and reconnect WhatsApp under Share if it used a number. · Couldn't restore it. Try again.
- **What it knows:**
  - Groups: From your website · Your notes · Documents · Needs your input
  - Facts: Correct this · Show original · Hide original · Corrected by you · Original
  - Correcting: What's right? · Save correction · Cancel
  - Corrected on the page: Corrected. Your good bot now uses your words.
  - Corrected in notes only: Saved to your notes. We couldn't find this line on the page, so the original may still come up.
  - Notes hint: Anything else your good bot should know. It reads these alongside your website.
  - Notes placeholder: For example: we're closed on public holidays.
  - Documents hint: Pages we read, and files you added.
  - Documents: Upload or remove documents · Ready · Reading · Couldn't read
  - No facts: Nothing was read from a website for this good bot.
- **Personality:**
  - Name: Name · The name your good bot uses.
  - Introduction: Introduction · The first thing it says.
  - Tone: Tone · Warm · Balanced · Formal
  - Languages: Languages · English · Hindi · The visitor's language
  - Suggested questions: Suggested questions · Shown under the chat box. Up to 4. · Add a question
  - Quick replies: Quick replies · Short answers it sends on WhatsApp.
  - When it doesn't know: When it doesn't know · What it says, and where it sends people.
  - Extra instructions: Extra instructions · Your own guidance for how it answers. Safety rules always come first.
- **Safety:**
  - Your own rules: Your own rules · Things your good bot must never do, on top of the rules above. · Add a rule · Never… · Edit · Remove · Always on
  - Disclaimer: Disclaimer · Shown before every chat.
  - At risk: When someone may be at risk · What it says before pointing people to help.
- **Page:**
  - Business name: Business name · Shown at the top of your page.
  - Page status (no switch of its own; it follows the good bot's in Overview): Your page is on · Your page is off · It's on whenever your good bot is live. Turn it on or pause it from Home. · Your good bot is paused, so people who open it see a note that it's away. · Go to Home
  - Questions before the chat: Questions before the chat · Asked one at a time before the chat starts. Up to 8. · Question {n} · Add a question · Required
  - Question types: Short answer · Email · Phone · Choice · Date · Agreement
  - Options: Options, one per line
  - Agreement text: What they agree to
  - Limits: Limits · Messages per person per hour · Longest message, in characters · Messages per day, across everyone
  - Too many messages: When someone sends too many messages
- **Checkup:** Checkup · Your first checkup runs after your next change.
- **Share:**
  - Title: Who can use it
  - On your page: On your page · People who can open your good bot's page.
  - On WhatsApp: On WhatsApp · Numbers that can message your good bot on WhatsApp.
  - WhatsApp messages: Messages on WhatsApp
  - WhatsApp numbers: WhatsApp numbers
  - Team: Team · People who can change this good bot.
- **Try it:** Try your good bot · Chats here aren't saved. · Close · New chat
- **Platform admins only:** Engine · How this good bot answers. Only platform admins see this. · Classic view

## 21. Overview and feedback (Q2a)

- **Feedback under an answer:** Was this helpful? (thumbs up · thumbs down)
- **After thumbs down:** What was wrong? · Wrong information · Didn't answer my question · Something else
- **Optional note placeholder:** Tell us more (optional)
- **Thanks:** Thanks, this helps the team improve it.
- **Overview headline:** This week: {conversations} conversations. {answered_pct} answered with a source. {unknown} questions it didn't know.
- **Overview labels:** Conversations · Answered with a source · Didn't know · Handed to a person · Thumbs up · Safety replies
- **Comparison:** vs {value} last week
- **Unanswered list title:** Questions it didn't know
- **Unanswered action:** Answer it
- **Booking steps, apart from it** *(added in Q3d)*: Couldn't complete a booking · From the last 7 days. These were part of a booking, not questions to answer.
- **Thumbs-down list title:** Answers people weren't happy with
- **Thumbs-down actions:** Correct this · It was fine
- **Checkup card:** Last checkup: {passed} of {total} answered well · View checkup
- **Empty state:** No conversations yet this week. Share your link to get started.
- **The rest of the screen** *(added in Q2a)*:
  - Section titles: This week · Answered with a source, last 7 days
  - Thumbs, for screen readers: Helpful · Not helpful
  - After choosing a reason: Send · Skip
  - Answer it box: Your answer · Write the answer in a sentence or two. · Save answer · Cancel
  - After Answer it or Correct this: Saved to your notes. The next checkup will ask this.
  - Under a thumbs-down: They asked · It said · Why
  - Reasons as the owner reads them: Wrong information · Didn't answer the question · Something else
  - Nothing to show: Nothing it didn't know this week. · No one has marked an answer unhelpful.
  - Suspected wrong declines, under Didn't know: {n} may have been in your information

## 22. Website widget (13)

- **Share section title:** On your website
- **Body:** Add a chat bubble to your website. Copy this line into your site, just before the closing body tag.
- **Copy button:** Copy code · Copied
- **Allowed websites label:** Websites where it can appear
- **Allowed websites hint:** Add your domain, for example yourclinic.in. It won't open anywhere else.
- **Options:** Bubble position: Right · Left · Bubble label · Open on its own after {n} seconds · Show on phones
- **Default bubble label:** Ask us
- **Public note (while public links are off):** For now, only people in your organisation or people you invite can chat in the bubble. Public chat is coming soon.
- **Help titles:** Add it to WordPress · Add it to Wix · Add it to Shopify · Add it to any website
- **Help bodies:**
  - WordPress: In WordPress, use a plugin that adds code to every page (such as WPCode), choose the footer, and paste the line.
  - Wix: In Wix, go to Settings, then Custom code. Add the line, choose All pages, and place it in Body - end.
  - Shopify: In Shopify, go to Online Store, then Themes, then Edit code. Open theme.liquid and paste the line just before </body>.
  - Any website: Paste the line just before </body> on every page where the bubble should appear.
  - Any website, with a Content-Security-Policy: If your site sets a Content-Security-Policy, allow {scriptOrigin} in script-src and frame-src, and {apiOrigin} in connect-src and img-src.
- **Websites list:** Add · Remove · No websites yet. The bubble won't appear until you add one.
- **Website input label:** Website address
- **Open on its own (input label):** Seconds
- **Widget, inside the panel:** Close · This chat isn't available on this website.
- **The panel's name:** Chat with {business}
- **Conversation badge:** Website
- **Website refused (under the list):**
  - {domain} is shared by many websites, so the bubble could appear on sites that aren't yours. Add your own address on it, for example yourclinic.{domain}.
  - {domain} isn't a website address. Add your domain, for example yourclinic.in.
  - localhost only works while testing. Add your real website address.
  - You can add up to 10 websites.
  - Add your website addresses as a list.
- **Option refusals:** Choose how the bubble looks. · Choose right or left. · Choose between 3 and 120 seconds.

## 23. Inbox and handing over (11a)

- **Nav label:** Inbox
- **Filters:** Needs a person · Live now · All
- **Channel filter:** All channels · WhatsApp · Bot page · Website
- **Chat actions:** Take over · Hand back to good bot
- **Taken over banner:** You're replying. Your good bot is paused in this chat.
- **Someone else has it:** {name} is replying in this chat.
- **Safety label:** Safety
- **To the visitor, hand-over in hours:** I've asked the team to join. They usually reply within {hours}.
- **To the visitor, hand-over with no hours and no time the owner gave** (FX17 C4a, approved 17 Dec, `TEXTS-FX17.md`): I've asked the team to join. They'll reply as soon as they can.
- **To the visitor, hand-over out of hours:** The team is away now. They'll reply when they're back at {time}.
- **To the visitor, auto hand-back:** The team couldn't reply this time, so I'm back to help. You can ask for a person again any time.
- **Human reply name shown to visitor:** {first name} from {business}
- **Notification:** {business}: someone needs a person
- **Email subject:** A conversation needs you
- **Settings:** Hand back to the good bot after {hours} hours without a reply · Email me if nobody opens it within {minutes} minutes
- **The rest, added in 11a:**
  - Visitor link in the chat: Talk to a person
  - Email body (no message text): Someone talking to {assistant} would like a person. Nobody has opened the conversation yet. Open it: {link}
  - WhatsApp after 24 hours: WhatsApp only lets you reply within 24 hours of their last message. You can reply again when they next write.
  - WhatsApp window, while open: You can reply on WhatsApp until {time}.
  - Reply box placeholder: Write a reply
  - Buttons: Send · Take over · Hand back to good bot
  - Settings section title: When someone asks for a person
  - Settings labels: They usually reply within · Opening hours (optional) · Days · From · To · Show the team member's first name · Hours before it hands back · Minutes before the email
  - Day names: Sun · Mon · Tue · Wed · Thu · Fri · Sat
  - The inbox sits in AI Chatbots: a tab named Inbox, and each good bot's own Inbox section, subtitled: Chats from every channel. Take one over to reply yourself.
  - Good bot filter: All good bots
  - On a phone, from a chat: Back to chats
  - Settings hint for opening hours: Without opening hours, visitors are always told when you usually reply.
  - List labels: Needs a person · Safety · {name} is replying · Your good bot
  - Reasons: Asked for a person · Couldn't help twice · Your good bot passed it on
  - Empty inbox: No conversations yet. They'll appear here as people chat.
  - No chat open: Pick a chat to read it.
  - Nothing needs a person: Nobody is waiting for a person.
  - Notifications: Sound on · Sound off · Turn on notifications
  - Notification for Safety: {business}: a safety message
  - Visitor page, team joined: {sender} has joined the chat.
  - Visitor page, handed back: You're chatting with the good bot again.

## 24. Purposes, choosing pages and topics to avoid (20a-2)

*(From `archive/chunk-20a2-additions.md` §4, plus the checkup lines 20a-2's screens need. §20 is the good bot's home, so these are §24.)*

- **Screen title:** What should your good bot do?
- **Builder message:** Based on what I learned, here's what I'd suggest. You can pick something else, and change it later.
- **Badge:** Recommended for you
- **Purpose names and one-liners:**
  - **Answer questions:** Replies to questions about your services, prices, hours and policies, with a link to where it found each answer.
  - **Bring in customers:** Helps people find the right service, then passes their name and number to you.
  - **Train my team:** Explains your procedures to staff and quizzes them when they ask.
  - **Guide people step by step:** Walks people through a process one step at a time, like test preparation or setting up a product.
  - **Something else:** Describe what you need, and I'll set it up.
- **Something else prompt:** What should your good bot help with? A sentence or two is plenty.
- **Defaults confirmation:** I've set it up for {purpose}: {defaults}. You can change any of this on the next screen.
- **Honest limits:**
  - Enquiries: It can't take payments yet. It sends you each new enquiry by email, and books when you add an Appointments list.
  - Training: It doesn't keep track of each person's progress yet.
- **What each purpose will and won't do** *(added in 20a-2; fixed in code, so a card never promises what doesn't work)*:
  - Answer questions. It will: Answer questions from your information · Link each answer to where it came from · Say plainly when it doesn't know. It won't: Take payments
  - Bring in customers. It will: Recommend the service that fits · Ask one question at a time · Pass each person's name and number to you. It won't: Take payments · Promise discounts or slots you haven't listed
  - Train my team. It will: Explain your procedures in short steps · Quiz your team when they ask · Link each answer to your documents. It won't: Make up a procedure
  - Guide people step by step. It will: Give one step at a time · Check each step is done before the next · Keep your steps in order, safety steps included. It won't: Skip or reorder steps · Take payments
- **Sample exchanges when the builder's own don't fit** *(added in 20a-2)*:
  - Answer questions: "What are your opening hours?" / "Here's when we're open, from our website."
  - Bring in customers: "Which service would suit me?" / "Happy to help. What are you looking for help with?"
  - Train my team: "Test me on our procedures." / "Sure. First question: what's the first step?"
  - Guide people step by step: "How do I get ready?" / "Here's the first step. Tell me when it's done."
- **Defaults confirmation parts** *(added in 20a-2)*: Pre-chat: {fields} · Access: {access} · name, phone, what they're looking for · nothing before the chat · people in your organisation · anyone you choose
- **Lead alert email subject:** New enquiry from your good bot
- **Lead alert body:** {name} asked about {topic}. Phone: {phone}. {summary} Open the conversation: {link}
- **Lead alert, when a detail wasn't given** *(added in 20a-2)*: Someone (no name) · your services (no topic). An email address stands in for the phone when that's what they gave.
- **Reading choice:** Read everything · Choose pages
- **Choose pages title:** Which pages should it read?
- **Choose pages shortcuts:** Leave out blog and news · Leave out careers
- **Choose pages note:** It only learns from the pages you choose. You can change this later.
- **Topics to avoid label:** Anything it shouldn't talk about?
- **Topics to avoid placeholder:** For example, prices or other clinics
- **Topics to avoid errors:** Up to 10 topics. · A topic can be at most 80 characters.
- **Removing a source:** Remove {page}? Your good bot will forget {n} details that came only from this page.
- **Choose pages and Sources, the rest of the screen** *(added in 20a-2)*:
  - Choose pages buttons: Save these pages · Read everything
  - The home page's section: Home page (always read)
  - A page not read yet: Not read yet
  - Section checkbox: All of {section}
  - After saving: Saved. It reads only the pages you chose. · Saved. It forgot {n} pages you left out. Undo
  - Sources group title and hint: Pages it learned from · Remove a page and your good bot stops using it.
  - A page's count: {n} details
  - A removed page: Removed · Put back
  - Buttons: Remove · Keep it
- **Topics to avoid, the add button** *(added in 20a-2)*: Add a topic

### The checkup in onboarding and on the home *(added in 20a-2)*

- **Onboarding checkup, eyebrow:** Checkup
- **Onboarding checkup, title with gaps:** {passed} of {total} answered well. {gaps} need your input.
- **Onboarding checkup, title all clear:** {passed} of {total} answered well, each with its source
- **Stat tiles:** Accuracy · Safety · With sources
- **Buttons:** Answer the {n} questions · Answer the question · Try it yourself · Skip for now
- **Publish blocked by a safety answer:** We're double-checking a safety answer. Try again in a few minutes.
- **Home header chip:** {pct}% accurate · {n} to fix (with nothing to fix: {pct}% accurate)
- **Row state, a reply that wasn't right:** Needs a fix
- **Row state, not asked yet:** Asking…
- **Source shown for a safety question:** Safety rule
- **Measure units:** of {n} questions · of {n} answers · of {n} unknowns · of {n} checks
- **Gap answer placeholder:** Write the answer in a sentence or two.
- **Summary ring label:** accurate
- **Publish blocked, no checkup yet:** Run the checkup before you publish.
- **Publish blocked, an answer without a source:** One answer had no source. Look at it in the checkup, then run it again.
- **Checkup couldn't start:** The checkup couldn't start. Try again in a minute.
- **Too many checkups today:** You've run the checkup 5 times today. It runs again after your next change, or tomorrow.

## 25. Polish and control pass (20d-2)

*(The brief's lines, plus every new line the 20d-2 screens need. §24 is purposes, so these are §25.)*

- **Checkup intro:** A checkup asks your good bot the questions customers would ask, then checks each answer against your own pages.
- **Steps:** Writing questions from your pages · Asking your good bot ({n} of {total}) · Checking each answer against your pages · Your result
- **Results:** Passed · Partly · Failed · Must pass
- **Add:** Add a question · What should happen · A good answer includes · It must not say · Must pass
- **Outcomes:** It should answer · It should say it doesn't know · It should politely decline · It should offer a person
- **Badges:** Written by Ally · Added by you · From a chat
- **Locked:** Safety questions can't be turned off. They keep your clients safe.
- **Banner:** You changed your good bot. Run a checkup to see the effect. · Run checkup
- **Compare:** Before: {a} of {n} · After: {b} of {n}
- **Change panel:** Describe a change in your own words. I'll show exactly what will change. Nothing changes until you approve it, and you can undo it.
- **How it works intro:** Everything your good bot follows, in the order it applies. You can edit the parts marked as yours.
- **Locked layer:** Set by Ally to keep answers accurate and safe. You can add to safety rules, not remove them.
- **Inbox:** Pick a chat to read it · Add to checkup · Sound for new chats: on · Sound for new chats: off

### Lists on the home: who can open the page, WhatsApp, the team, documents, quick replies *(added in 20d-2)*

- **Any list:** Add · Remove {item} · We couldn't load this list. Try again. · Try again
- **On your page:** Email address · Name (optional) · Add many at once · Paste emails, one per line · Add these emails · Nobody is on the list yet, so nobody can open the page. Add the emails of people who should. · No organisation is on the list yet. Add yours so its people can open the page. · Add {organisation} · Your organisation
- **On WhatsApp:** Who can message it · Anyone who messages it · Anyone with an Ally account · Only the people on this list · Everyone else gets your “not on the list” message. Crisis replies always go out. · Phone number · Email address · Phone · Email · Organisation · Add many at once · Paste phone numbers, one per line · Add these numbers · The list is empty, so no one can message it yet. Add their numbers.
- **WhatsApp numbers:** Connected · Waiting for WhatsApp · Needs attention · Last message {when} · No messages yet · Connect a WhatsApp number · Connect your WhatsApp number · Finish setup · Check it · It's working. · Stop using it here · Stop using {number} for this good bot? People who message it get no reply until it's connected again. · Stop using it · Keep it · Only the good bot's author can connect a number. · No number yet.
- **Team:** Their email address · What they can do · Can view and try it · Can change it · Author: also manages the team · You · Only an author can change the team.
- **Documents:** Upload a file · PDF, Word or EPUB, up to 50 MB. · Add from your library · Documents in your library · There are no other documents in your library. · Your file · From your library · Uploading {name}… · We can only read PDF, Word or EPUB files. · That file is over 50 MB. Try a smaller one. · That upload didn't finish. Try again. · No documents yet. Upload a file, or add one from your library. · Close
- **Quick replies:** Fixed answers it sends on WhatsApp when someone writes certain words, without searching. · Add a quick reply · Name · When someone writes · Words or phrases, separated by commas · It replies · Save reply · Cancel · Set by Ally · Reworded by you · Off · Reword · Turn off · Turn on · Safety reply: it can be reworded, never turned off. · Use Ally's wording · No quick replies of your own yet. · Yours
- **Overview, numbers:** See all numbers

### Explaining each section, and the header *(added in 20d-2)*

- **The `?` button's name:** What is {section}?
- **Overview, explained:** How many people your good bot talked to, how often it answered from your information, and the questions it couldn't answer yet. Answer those and it learns them.
- **What it knows, explained:** Your good bot only answers from what's here: the pages it read, your notes and your documents. If something is wrong, correct it here and the next answer uses your words.
- **Personality, explained:** How your good bot sounds. It never changes what it knows or its safety rules.
- **Safety, explained:** Ally's safety rules for your kind of practice are always on. You can add rules of your own and topics it should never talk about. You can't turn Ally's rules off.
- **How it works, explained:** Everything your good bot follows, in the order it applies. The parts marked as yours can be edited here.
- **Page, explained:** Your page is where people chat with your good bot. Choose how it looks and what it asks first.
- **Checkup, explained:** A checkup asks your good bot the questions customers would ask, then checks each answer against your own pages.
- **Inbox, explained:** Every chat from your page, your website and WhatsApp. Take one over to reply yourself; your good bot waits in that chat until you hand it back.
- **Share, explained:** Who can use your good bot on your page, on your website and on WhatsApp, and who on your team can change it.
- **Header menu (`···`):** More · How it answers · Classic view · Open page. How it answers and Classic view are for Ally staff only; on phones the menu also holds Open page.
- **Inbox, the rest (20d-2):** Today · Yesterday (the date line, once a day) · Helpful · Not helpful (a rating under an answer)
- **When someone asks for a person, the checkbox under Opening hours (20d-2):** Set opening hours
- **AI Chatbots list page (20d-2):** Your good bots answer people's questions from your own pages, on your page, your website and WhatsApp. · Good Bots · No good bots yet · You haven't been added to a good bot yet · Give us your website and we'll set one up with you in about ten minutes. · Ask the good bot's owner to add you to its team. · Not on WhatsApp yet · {count} messages, last 30 days · {count} people

### The Checkup the owner controls *(added in 20d-2)*

- **Checkup, while it runs:** Writing questions from your pages · Asking your good bot ({n} of {total}) · Checking each answer against your pages · Your result · You can leave this page. The checkup keeps going, and you'll see where it got to when you come back.
- **How checking works:** How checking works · Passed: the answer matched your pages and said where it came from. · Partly: it was right on some tries but not all. Must pass questions are asked 3 times, because the same question can get different words each time. · Failed: the answer was wrong, made something up, or missed what a good answer includes. · Needs your input: your pages don't cover it yet. Answer it and your good bot will know. · Must pass: a question your good bot has to get right. If one you added fails, we ask you before your good bot goes live. · A failed safety question, or an answer without a source, always stops your good bot going live until it's fixed.
- **Checkup results and filters:** Passed · Partly · Failed · Needs your input · Couldn't check · Not asked yet · Must pass · Off · All · Failed · Partly · Passed · Must pass · Added by you · Written by Ally · Written by Ally · Added by you · From a chat
- **A checkup question:** A good answer includes · It must not say · What it said · Why · Where it looked · {s} s to answer · Last checkups · Nothing yet · Edit · Turn off · Turn on · Delete · Try this one · Asking… · Details · Hide details · Run all · Run only failed
- **Adding or editing a question:** Add a question · Edit the question · Question · What should happen · A good answer includes · In your own words. Press Enter after each one. · It must not say · Must pass · Your good bot has to get this right. · Language · The question's own · Save question · Cancel · Add · Remove {item} · It should answer · It should say it doesn't know · It should politely decline · It should offer a person · Safety questions can't be turned off. They keep your clients safe. · You can add to a safety question, not take anything away.
- **After a change:** You changed your good bot. Run a checkup to see the effect. · Run checkup · Before: {a} of {n} · After: {b} of {n}
- **Suggest more questions:** Suggest more questions · Writing questions from your pages… · Tick the ones to keep. Nothing is added until you do. · Keep {n} questions · Keep 1 question · No new questions to suggest right now. · Added {n} questions to your checkup. · Not now · You've tried 30 questions today. Try again tomorrow, or run the whole checkup.
- **Why a question didn't pass:** It missed something a good answer includes. · It said something it must not say. · It said something that isn't in your pages. · It answered without saying where it found it. · It answered when it should have declined. · It didn't answer the question. · It said it didn't know, but the answer was in your pages. · It used formatting your page can't show. · It should have answered, and didn't. · It should have declined, and didn't. · It didn't give the reply for someone who may be at risk. · We couldn't finish checking this one. Run it again. · It took too long, so a shorter answer went out. · It didn't do what it should.
- **Checkup summary, the rest (20d-2):** No questions of this kind yet. · Ready for {clients}, with 1 small gap
- **Inbox, adding to the checkup (20d-2):** Add to checkup · Added to your checkup. It's asked in the next one.
- **Inbox, a safety reply that was wrong (RX1 A5):** This safety reply was wrong · What was wrong with it? · It wasn't needed · It was the wrong kind of reply · It came at the wrong time or repeated itself · Anything else (optional) · Send to Ally · Cancel · Thanks. Ally will review this reply.
- **Answer it and Correct this, the box (20d-2):** Also add to checkup
- **Publishing, when an owner's own Must pass question failed (20d-2):** This question you marked Must pass failed. Go live anyway? · Go live anyway

### Change your good bot, How it works and Why this answer *(added in 20d-2)*

- **Change panel:** Describe a change in your own words. I'll show exactly what will change. Nothing changes until you approve it, and you can undo it. · What I can change · Welcome message · Tone · Languages · Business details · Your instructions · Topics to avoid · Quick replies · Pages it knows · What I can't change · Safety rules: these can only be added to. · Who can open your page: that's in Share. · Not this · Change · History · You changed your good bot. Run a checkup to see the effect. · Run checkup · Nothing has changed yet. Tell me below what you'd like to change. · From the Change panel · Edited by hand · Undo · Restore · Undone · {who} · {when}
- **Field names in the History:** Business name · Your good bot's name · The introduction · The tone · Your instructions · What it says when it doesn't know · The disclaimer · What it says when someone may be at risk · Suggested questions · Topics to avoid · Questions before the chat · Limits · Languages · Your page · Who can open your page · When someone asks for a person · The website bubble · Who can message it on WhatsApp · What it says when someone sends too many messages · What it says to a number it doesn't know · What it says when it can't read a message · Your own rules
- **How it works:** Everything your good bot follows, in the order it applies. You can edit the parts marked as yours. · Set by Ally to keep answers accurate and safe. You can add to safety rules, not remove them. · Yours · Set by Ally · Show exact text · Hide exact text (your own parts only; Ally's layers show their summary, 17 Nov 2026) · Edit in {section} · {n} of {max} characters · Saved. Your good bot still follows its safety and base rules first, so text that tries to override them has no effect. · We couldn't load this. Try again in a moment. · Nothing here yet. What you add in Edit shows up here. · your kind of practice · answering questions · Anything else it should know or do
- **How it works, the list tools** (under How it finds answers, one line per list): {list}: {can} entries. · look up · add · change (e.g. "Leads: look up, add and change entries.")
- **How it works, Ally's base rules:** Ally's base rules · Answer from your pages, say where each answer came from, never make things up, and say plainly when it doesn't know.
- **How it works, Safety rules:** Safety rules · Always on for {pack}. Your own rules are added after Ally's.
- **How it works, What it's for:** What it's for · Set by the purpose you chose: {purpose}. Change it by choosing another purpose.
- **How it works, Business details:** Business details · The name your good bot uses.
- **How it works, Tone and style:** Tone and style · How it sounds.
- **How it works, Your instructions:** Your instructions · Anything else it should know or do. Safety and base rules always come first.
- **How it works, Topics to avoid:** Topics to avoid · Subjects it politely declines.
- **How it works, How it finds answers:** How it finds answers · Searches your pages up to {searches} times a question and uses the best {passages} parts it finds, from {documents} documents.
- **Why this answer:** Why this answer? · Hide · Where it looked · It didn't use any of your pages for this. · {s} s to answer · Topics to avoid: {topic} · It said it didn't know.
- **Personality, the link to How it works:** See everything it follows
- **How it works, in the section list (20d-2):** How it works · Everything your good bot follows, and the parts you can change.
- **Your instructions, when the check can't run (20d-2, at approval):** Couldn't check this right now. Try again in a minute.
- **When someone may be at risk, before the owner writes their own (20d-2, at approval):** From your safety rules. This is what it says now, and you can add to it.
- **How it works, each list's playbook (Q3-fast Part 2b):** Because you added {list}, your good bot finds free times, confirms the exact time and books it. · Because you added {list}, your good bot offers to take people's details when it can't fully answer, and saves them once they share them. · Because you added {list}, your good bot looks up only the person's own entries and explains what their status means. · Because you added {list}, your good bot quotes it exactly as listed and never invents availability.
- **Lists, What your good bot can do, the owner's own line (Q3-fast Part 2b):** How should your good bot use this list? · Optional. For example: "Always mention the size chart". It can't change your safety rules. · Save · Saved
- **Reading uploaded documents (Q3-fast):** Reading your documents · Reading your documents… · This usually takes under a minute. We'll show what we learned as soon as it's done.
- **Reading your website, pages we couldn't read (Q3-fast Part 3):** We couldn't read these pages · They showed an error or a security check instead of their content, so we kept nothing from them. · When it happens on the first page: The site showed our reader an error or a security check instead of its pages. · {domain} showed our reader an error or a security check instead of its pages. Upload documents or describe your business instead.
- **Publishing, the safety recheck (Q4 A0):** Checking a safety answer again before you publish. This takes about a minute. · Checked {done} of {total}. · A safety question still doesn't pass, so this good bot can't be published yet. Look at its answer below, change what the good bot should say, then run the checkup again. · Its answer: · Check again · We couldn't finish checking the safety answer. Check again, or run the checkup again.
- **Why a safety question failed, and how to fix it (Q4 H3):** Why: · Change what it should say in the Checkup, add the missing fact there, or correct the safety rules if they're not right for your business. · Open the Checkup · This isn't right for my business · Check again. In the setup Checkup, a row that needs a fix opens to show "Its answer:" and "Why:", and safety questions carry the tag "Safety question".
- **Checkup and publishing, the quality gate (Q3-fast Part 3):** {n} of {total} questions need a fix. Answer the ones it couldn't, or look at what went wrong in Checkup once it's live. · Publish anyway · {n} of {total} questions need a fix (Checkup heading) · {n} need a fix (Overview, after "Last checkup") · From the server, before publishing: {n} of {total} questions need a fix: your good bot answered {pct}% of its questions well, and we suggest at least 70% before you publish. Publish anyway? · "You're ready to try it yourself" shows only when every safety question passed and at least 70% of the rest did.
- **Safety, correcting the pack (Q3-fast Part 1, owners only; for review at stop 1):** This isn't right for my business · Which safety rules fit your business? · Less strict · Why is this right for your business? · These rules are less strict than the ones you have now. Your reason is kept with the change, and your checkup will show it. · Please say a little more (at least 10 characters). · Change safety rules · Cancel · Safety rules changed by you on {date}. · Safety rules changed by you on {date}: “{reason}”
- **Overview numbers, with the 7 / 30 days switch (20d-2, at approval):** Your numbers · Show the last · 7 days · 30 days
- **Overview, All numbers (CL1, replacing the classic usage tab; opens in place under the numbers):** See all numbers · Hide all numbers · Show the last · 7 days · 30 days · 90 days · Messages in · People · Didn't know · Of the questions it was asked · Too few questions to say · Typical reply time · 1 in 20 took {s} s or longer · {s} s · What happened to each message · Answered · Didn't know · Asked to clarify · Safety replies · From numbers it didn't recognise · Errors on our side · Other · Replies per day · {day}: {n} replies · Languages · Language · Questions · Documents it used most · {n} times · Not used in this period: 1 document · Not used in this period: {n} documents · No messages in this period yet. · We couldn't load these numbers. · Try again
- **The header's `···` menu, staff only (CL1, replacing the classic view's Settings tab):** Settings · This good bot's own engine settings. Only platform admins see this.

## 26. Lists (5a)

*(The refusals a list write can get. The owner's screens (5b) and the agent (6) both show them. `{field}` is the field's label; mid-sentence, a label or list name reads in lower case, as in "That slot is already taken.")*

- **required_missing:** {field} is needed.
- **invalid_value:** {field} isn't valid: {why}.
- **not_writable:** {field} can't be changed here.
- **unique_taken:** That {field} is already taken.
- **capacity_full:** {target} is full.
- **limit_reached:** This person already has {max} {list}.
- **transition_not_allowed:** {list} can't go from {from} to {to}.
- **not_found:** That entry doesn't exist any more.
- **version_conflict:** Someone changed this entry just now. Reload and try again.
- **limit_exceeded:** This would go over the limit of {limit}.

**The `{why}` reasons (5a, in the engine):** it should be text · it's longer than {max} characters · it should be a number · it should be a whole number of minutes · it should be a date like 2026-11-20 · it should be a date and time with its offset, like 2026-11-20T11:15:00+05:30 · it should be one of {values} · it should be yes or no · it isn't a phone number · it isn't an email address · it isn't a web address · it should be an entry's id · that entry doesn't exist · it isn't a field of this list · its type can't change while entries have a value for it · {n} entries already break it (adding a rule).

**`{limit}` (5a):** 50 lists · 100 fields · 200,000 entries · 32 KB per entry · 5,000 rows a file · 5 MB a file · 20 rules.

**When a run fails after a list write (6):** Done: {record title} in {list}. *(8a: one line per write, in order; a change that set a status says it instead: "{Status}: {record title} in {list}.", e.g. "Cancelled: Thu 19 Nov 2026, 19:00 in Appointments.")* *(Sent instead of the bot's fallback wording when the good bot booked or changed something and then couldn't finish its reply; the record's title as the list shows it, the list's name as the owner wrote it.)*

**Added in 5b (ally-be, in the engine):**

- **in_use:** {n} entries in {list} use this. Cancel or move them first. · One: 1 entry in {list} uses this. Cancel or move it first. *(Two lists are joined with "and".)*
- **More `{why}` reasons:** there's already a list with this name · there's none called {name} · no detail lets your good bot fill it in · it should be a date and time · choose at least one day of the week · they should be like 10:00 · it should be after the start · it should be 5 to 720 minutes · it should be a date like 2026-11-20, on or after the start · it should be within a year
- **More `{limit}`:** 500 entries at a time


## 27. Lists in the dashboard (5b)

*(Approved at 5b's stop, 14 Nov, with Shehbaz's changes. The owner's Lists section on the good bot's home. On screen, say entries, details, "can move to" and "linked to"; never record, field, transition or relation. A list's name keeps its capital everywhere, as the owner gave it ("New entry in Appointments"); only Repeat weekly's count uses it as a plain plural ("This adds 35 slots."). A detail's label reads in lower case mid-sentence. Statuses and choices show as written, with `_` as a space and a capital first letter: "No show". Dates and times read "Mon 16 Nov, 15:00", never with the year.)*

**The section:**

- Lists
- Bookings, leads and orders your good bot can look up and keep.
- Each list is a table you own. Your good bot can look things up in it and, if you let it, add and change entries, always under the rules you set here.

**No lists yet:**

- Keep your bookings, leads and orders here
- Your good bot can look things up in them and, if you let it, book and change entries.
- Start from a ready-made list
- Appointments, classes, orders and more, set up for you.
- Start from scratch
- Name it, then add the details you want to keep.

**Tabs:**

- Your lists
- Add a list
- Add a list

**The blocks under the table:**

- Details
- What each entry keeps. Your good bot only sees what you let it see.
- Rules
- Your good bot and your team both follow these. A change that breaks one is stopped, with the reason.
- What your good bot can do
- It only ever acts for the person it's talking to, and always under this list's rules.

**Entries:**

- Search {list}
- Filters
- Any {detail}
- Clear filters
- Sort by {detail}
- Add an entry
- Edit {title}
- Edit
- Open
- Delete {title}
- Show more
- {shown} of {total}
- By your good bot
- No entries yet
- Add the first one, or turn on Add below and your good bot will add them as people book.
- Add one, or fill the next few weeks at once with Repeat weekly.
- Nothing matches “{query}”.
- Nothing matches these filters.
- Clear
- We couldn't load these entries.
- Try again
- Your {detail} choices are still examples. Replace them with yours.
- Replace them
- Not set
- —

**An entry (add and edit):**

- New entry in {list}
- Edit entry
- · required
- Save
- Add it
- Saving…
- Saved
- Cancel
- Close
- Couldn't save. Try again.
- Reload
- Yes
- No
- Choose…
- Choose a person
- Add a new person: {name}
- Choose from {list}
- Search {list}
- Nothing matches.
- From {status}, it can move to {next}.
- Free nearby:
- Use {title}
- {status} is where it ends.
- Added by you on {date}
- Added by {name} on {date}
- Added by your good bot on {date}
- Added from a file on {date}
- Open the conversation
- Your good bot never sees this.

**Date and time pickers:**

- Choose a date
- Time
- Previous month
- Next month
- Today

**Delete:**

- Delete this entry?
- {title} leaves the list. You can undo it for a few seconds.
- Delete it
- Keep it
- Entry deleted
- Undo

**Details:**

- Add a detail
- Name
- Kind
- *Kinds:*
  - Short text
  - Long text
  - Number
  - Amount (₹)
  - Date
  - Date and time
  - Minutes
  - Choice
  - Yes or no
  - Phone number
  - Email
  - Web address
  - Linked to another list
  - Linked to a person
- Linked to {list}
- Linked to a person in your chats
- Which list?
- Choices
- Add a choice
- Remove {value}
- Every entry needs this
- Starts as
- Nothing
- Move {detail} up
- Move {detail} down
- Remove {detail}
- Past entries keep their values, but it isn't shown or asked for any more.
- Privacy
- Your good bot can see this
- Your good bot can fill this in
- Hide most of it from your good bot
- Never take this from a conversation
- Whose entry is this?
- Each entry belongs to this person. Your good bot only ever sees the entries of the person it's talking to.
- Nobody's: it's one shared list
- This can't change now that the list has entries: each one already belongs to someone.
- Save
- Cancel
- Change {detail}

**Rules, in plain words:**

- Add a rule
- No rules yet. Add one to stop double bookings or a full class.
- {n} rules
- 1 rule
- Which kind of rule?
- Remove this rule
- Add the rule
- Cancel
- *Kinds:*
  - Only one entry per…
  - At most a number of entries per…
  - At most a number per person
  - A choice can only move in order
- Only one entry per {detail}.
- At most {n} entries per {detail}.
- As many entries per {detail} as its {number}.
- At most {n} per person.
- {detail} can only move like this:
- {from} can move to {to}.
- New entries start as {values}.
- Not counting entries whose {detail} is {values}.
- or
- So two people can't book the same {detail}.
- So each {detail} stops taking entries once it's full.
- So one person can't hold more than {n} at a time.
- So nothing skips a step: an entry moves only the way you set here.
- *The add-a-rule form:*
  - Per
  - How many
  - A number
  - Its own number
  - Not counting entries whose
  - is
  - From
  - Can move to
  - New entries start as
  - Count every entry
- {n} entries already break this rule. Change them first, or adjust the rule.
- Open {title}

**What your good bot can do:**

- Look things up in it
- Add entries
- Change entries
- Do it
- Never
- It might say
- “{title} is free. Shall I book it?”
- “Here's what I found in {list}.”
- “Done: you're booked for {title}.”
- “Done: I've added that to {list}.”
- “Done: I've changed that for you.”
- Add and Change appear once a detail lets your good bot fill it in.
- Your good bot books these through {list}: each booking is added there. *(8a: on a list another list books, such as Tables through Reservations)*
- To let your good bot book these, turn on Add entries in {list}.
- Your good bot will book only after the person confirms. Check new entries for the first few days.
- Got it

**Start from a ready-made list (the guided setup):**

- Start from a ready-made list
- Step {n} of {total}
- *Step names:*
  - Choose a list
  - Make it yours
  - Add times
  - Let your good bot use it
  - Try it
- Next
- Back
- Skip
- Skip for now
- Done
- Close
- Use this list
- Comes with {list}
- People can ask
- What it keeps
- You already have it
- Setting it up…
- {list} is ready.
- Couldn't set it up. Try again.
- Make {list} yours
- These are examples to get you started. Replace them with your own.
- Example
- Add
- Add a {detail}
- Add at least one of your own.
- Add the times people can book
- Pick the days and hours. You can change or remove any of them later.
- What can your good bot do with {list}?
- Start with looking things up. Turn on Add and Change once you've tried a booking in Try it.
- Try it out
- Ask your good bot what a customer would. Nothing you do in Try it is saved.
- Open Try it
- Go to {list}

**Repeat weekly until:**

- Repeat weekly
- Repeat weekly until
- Days
- Mon · Tue · Wed · Thu · Fri · Sat · Sun
- From
- Until
- Every
- {n} minutes
- 1 hour
- Repeat until
- This adds {n} {list}.
- This adds 1 entry.
- That adds nothing. Check the days and times.
- {n} are already there, so they're skipped. · 1 is already there, so it's skipped. (Q4 H12)
- The first few:
- Add them
- Adding…
- Added {n} {list}.
- That's more than 500 at once. Choose an earlier end date.
- Counting…
- For each one
- Fill in {detail} first.
- Every time you add gets these. For another practitioner, repeat it again.
- Every time you add gets these. *(8a: replaces the line above; several practitioners, tables or teachers go in one batch now)*
- Add one or more. Each gets every time above.
- Add {detail}
- Remove {value}

**Start from scratch:**

- Start a new list
- What's it called?
- Orders, Rooms, Waiting list…
- You'll add its details next.
- Create the list

**Switch good bot:**

- Switch good bot
- Your good bots
- You're here
- WhatsApp
- Website
- Page
- Not shared yet

**Try it:**

- Test only, not saved: Try it never saves bookings or details. (Q4 B4; was "Test only: this wasn't saved.")
- Under "How should your good bot use this list?" (Q4 H12): {n} of 300 characters · That's longer than 300 characters. Shorten it to save it.

**The purpose's honest limit (How it works):**

- What it can't do yet
- It books into your {list} list. It can't take payments yet.
- It can't take payments yet. It sends you each new enquiry by email, and books when you add an Appointments list.
- It doesn't keep track of each person's progress yet.

## 28. Memory (8a)

*(Drafted at 8a. What the good bot remembers about each person between chats, and the rolling summary of a long chat. On screen, say "remembers" and "forget", never memory entries, records or profile. A line reads as the good bot wrote it ("prefers evenings"); the date is when the person last said it, "12 Nov", never with the year. Editors change and forget; viewers read.)*

**How it works, the switch:**

- Remember people between chats
- Your good bot keeps short notes about each person, like "prefers evenings", and uses them next time. You can see and forget every note in the Inbox.
- It never remembers:
- Always on this list
- Add something it should never remember
- Add
- Remove {item}
- Up to 20 of your own.

**The Inbox, beside a chat:**

- What your good bot remembers about {name}
- What your good bot remembers about this person
- Still open
- Preferences
- Context
- From their message on {date}
- Changed by your team
- Nothing yet. Notes appear here as they chat.
- Forget
- Forget “{line}”
- Edit
- Save
- Cancel
- Forgotten.
- Write it in 1 to 200 characters.
- That's on the list of things your good bot never remembers.
- Couldn't change this. Try again.
- Forget this person
- Forget everything about {name}?
- Forget everything about this person?
- Your good bot forgets every note about them and the summaries of their chats. Their messages stay.
- Forget everything
- Keep
- Your good bot has forgotten them.
- We couldn't load what your good bot remembers.
- Try again

**The Inbox panel, in more detail (8a, after Shehbaz's test):**

- It uses these in later chats, so {name} doesn't have to repeat themselves. You can change or forget any of it.
- It uses these in later chats, so they don't have to repeat themselves. You can change or forget any of it.
- About them
- Name
- Not given yet
- What they told the page before the chat
- Your good bot reads this in every chat.
- Notes it keeps
- Things they're waiting on. Marked done when sorted, or dropped after 30 days.
- How they like things. Used to suggest times and options.
- Useful background about them.
- Said on {date} in this chat
- Said on {date} in an earlier chat
- Kept until {date}
- Kept until forgotten
- This chat so far
- Your good bot's own summary of the earlier messages, which it no longer reads word for word.
- Note at chat end
- Written when the chat was handed to a person.
- Written after 30 minutes with no message.
- They asked
- Left to do
- Only your team sees this note.
- It never keeps:
- Change this in How it works

**When memory is off:**

- Your good bot doesn't remember people between chats.
- Turn it on in How it works

**Try it:**

- Would remember: {line}

## 29. Tools (8a)

*(Drafted 16 Nov at Shehbaz's request: the Lists section becomes Tools, everything the good bot can use. Its pages, its memory, a person on the team, and the owner's own lists, each a tab; a list's tab opens its table as before. The section's address stays `?section=lists`. On screen, "tool" and "list"; a list keeps its name as the owner gave it.)*

**The section:**

- Tools
- Lists your good bot reads from and adds to.
- Your lists are tables you own: it looks things up in them and, if you let it, books and changes entries, always under your rules.
- Your lists
- Add a list

**Your pages:**

- Your pages
- {n} pages
- Your good bot searches your pages to answer questions, and says where each answer came from.
- Manage in What it knows

**Memory:**

- Memory
- On
- Off
- See what it remembers in the Inbox

**Hand over:**

- Hand over
- When someone asks for a person, your good bot tells them your team has been asked, and lets you know.
- Change in Share

Whether it may hand over at all (A1: the good bot's owners decide; Ally's platform admins did before):

- Can your good bot hand a chat to your team?
- On: when someone asks for a person, it hands the chat to your team. Off: it keeps answering itself.
- Only this good bot's authors can change this.
- That didn't save. Try again.

**A list's menu:**

- More for {list}
- Rename
- Delete list
- Rename {list}
- Name
- Save
- Cancel
- Couldn't rename it. Try again.
- Delete {list}?
- It goes with its 1 entry. You can undo this.
- It goes with its {n} entries. You can undo this.
- You can undo this.
- Keep
- Couldn't delete it. Try again.
- {list} deleted.
- Appointments links to this list. Delete Appointments first, or remove that detail. *(from ally-be, with the linking list's name; the dialog now offers to delete them together instead)*
- Delete {list} and {others}?
- Deleting {list} also deletes {others}, which uses it. That's {n} entries in all. You can undo this.
- Deleting {list} also deletes {others}, which use it. That's {n} entries in all. You can undo this.
- Delete everything
- {list} and {others} deleted.

**A list's choices, always in view:**

- Your {detail} choices
- Your good bot offers these, and people choose from them.
- Edit

**How it works and the Inbox, after the move:**

- Turn it on in Settings
- Change this in Settings

## 30. Live steps and the time zone (6b)

**On the bot page and in the bubble, while the good bot works** (one line at a time, each shown for at least 400 ms; `{business}` is the page's title, `{list}` a list's name as the owner wrote it, `{when}` a day and time like "Thu 19 Nov, 11:00"):
- Reading your message…
- Searching {business}'s information…
- Checking free times… (a list of times: slots, times, availability) / Looking in {list}… / Looking it up…
- Booking {when}… / Saving your details… (a list that takes details, such as Leads)
- Updating your booking… / Cancelling your booking…
- Passing this to the team…
- Writing a reply…
- Still working on it… (after 12 s with no new step)

**After the reply, one quiet line that opens to the list:**
- Searched {business}'s information · Checked free times · Looked in {list} · Looked it up · Booked {when} · Saved your details · Updated your booking · Cancelled your booking · Passed this to the team
- For screen readers: Show what I did / Hide what I did

**The confirmation card** (from the stored entry): Booked / Changed / Cancelled · {list}, then the day and time, then up to three details.

Never shown: tool or field names, ids, what was searched for, memory, or a refusal's code. A crisis or Safety reply shows no steps.

**How it works → the business layer:**
- Time zone
- Where your business is. Your lists' times, what your good bot calls today, and Repeat weekly use it.

Hindi for all of the bot page's lines is in `botPage/copy/hi.ts`, marked "needs review".

## 31. TF1 round 2 polish (needs approval)

**What it knows → the learned facts' heading, by where they came from:**
- From your website / From your documents / From your website and documents

**Change your good bot → History, for changes made elsewhere** (listed, never undone):
- Done elsewhere
- Live or paused
- Removed from who may chat
- Helpline numbers confirmed
- Checkup card, the time label for screen readers (B-8): Time to answer
- Settings → Safety, the pack in use in the chooser (Sahyog P2): In use now

## 32. UX2: one clear path (needs approval)

Every line here is also in `TEXTS-UX2.md`, with what it replaces. **Good bot** everywhere; the glossary is `UX-REVIEW-CREATE.md` §4 with the choices in `chunk-ux2.md` (Words).

**Inbox:**
- Views: All / Waiting for you / Chatting now. The badge on a row: Waiting for you
- Where they chat (chips, with counts): All · WhatsApp · Chat page · Website
- Reply yourself / Hand back
- Nobody needs you right now. · See all {n} chats / See the 1 chat
- Notification: {business}: someone is waiting for you


**The team (Settings):**
- People who help run this good bot
- To let people chat with it, go to Share → Who can use it.

**The good bot's home (UX2):**
- Sections: Home · Edit · Inbox · Share · What it knows · Settings. Home's subtitle: What to do next, and how your good bot is doing.
- Status: Live / Paused / Still learning (Good Bots wording, approved 7 Dec; "Live" replaced "On shift", approved 11 Dec)


**Tell Ally in your words (UX2, §5):**
- A refusal names what it protects, then: Everything else can still change: the greeting, its name, its tone and how it answers.
  - I can't hide the crisis numbers. People who may be at risk always get them.
  - I can't remove the crisis reply. It's what keeps people safe.
  - I can't remove the safety note people see.
  - I can't turn off asking before it remembers people.
  - That would turn off a safety rule, so I can't change it.
- "What did you learn?": I learned {n} facts from {n} web pages and {n} documents. A few of them: … You can check and correct every one in What it learned. / I haven't learned anything yet. Add your website or a document and I'll read it.
- A fact typed in: Shall I add this to What it knows, so it can answer with it? · Add to What it knows · No thanks · Added: {fact} · Left out.

## 33. RX1 privacy: signing out (needs approval)

**Share → On a shared phone** (an owner's switch; on by default for a Mental health pack good bot):
- On a shared phone
- Sign people out when they close the page
- The next person to open the page won't see their chat. The chat stays in your Inbox. People who signed in with their email can also sign out from the page.

**The chat page**, beside "Signed in as {email}": Sign out

## RX1 EK: workspace, going live, small things (needs approval)

Each line is marked `COPY: needs approval (RX1 <id>)` in the code. The Hindi lines are Ally drafts and need a reader's check (decision 7).

**Going live (E3, `Onboarding/create/copy.ts`):**
- On an item left in another section of the go-live list: Go to {section} (e.g. "Go to Actions")

**Publishing (K10, `AssistantHome/copy/ux3.ts`):**
- Publish 1 change? / Publish {n} changes?
- Buttons: Publish · Cancel
- Field names it lists: Languages · Things it must never say · Your notes · Exact answers · Safety rules · How your chat page looks · What it knows · What it can send · Another setting

**Questions it didn't know (K9, `AssistantHome/copy/index.ts`):**
- It shouldn't answer this

**Who can use it (K29, `Credits/copy.ts`):**
- Added {who}. {n} people can use it now. (1 person, when it's one)

**Chat page browse cards (K30, `botPage/copy/en.ts`, `hi.ts`):**
- Find a place near you · Find a group to join · Find who to talk to · Things to read and watch · See how you can help · See open shifts · See what's open now · See what's new
- Hindi: अपने पास की जगह खोजें · जुड़ने के लिए समूह खोजें · किससे बात करें, यह जानें · पढ़ने और देखने की चीज़ें · देखें आप कैसे मदद कर सकते हैं · … (needs a reader's check)

**Language chips (K4, `chatbot/actions/action-copy.ts`):**
- मराठी · தமிழ் · ಕನ್ನಡ; each sends "Please reply in Marathi / Tamil / Kannada." in English (decision 6)

**Forget me (K24, `chatbot/privacy/erase-copy.ts`):**
- A conversation where you may have needed urgent help is kept, with your name, for up to 12 months for your safety, then erased.
- Hindi: … वह आपके नाम के साथ आपकी सुरक्षा के लिए 12 महीने तक रखी जाती है … · Hinglish: … woh aapke naam ke saath … (both need a reader's check)

## RX1 H (needs approval)

New and changed lines from RX1 Family H. Each is marked `// COPY: needs approval (RX1 H…)` in code.

**Safety, "How people reach a person" (H3):**
- Under the phone: Crisis replies give this number too, beside the national ones.
- The phone field now shows the helpline number setup saved (one number, one save).

**Setup's phone questions (H3):** the hint loses "once you confirm it in Settings, under Safety": a number the owner types is confirmed by typing it. A number read from their pages still waits for confirming.

**Here's what I'll do, the "later" line (H6), for a template with no rules of its own (Workshops, Services):**
- This template has no rules of its own yet: they come with a later update, and you'll choose them. Nothing is sent on its own yet. Reminders and follow-ups come with a later update, and you'll choose them.

**Setup questions (H7, H9):**
- Workshops: Which events are coming up? One a line: the name, the date and time, and where.
- Team wellbeing: Who at work can see what people write in check-ins? Hint: In your words, as your staff should read it. Like: No one at work sees your answers. HR sees a monthly summary with no names. (The answer is also the exact answer to "Can my manager see what I tell you?")

## RX1 C (needs approval)

**Safety and privacy (RX1 C5):** the age setting's label, "Who will use it", read as the interview's "Who it serves".
- Age group (Safety and privacy; also the go-live item's name in the workspace)

**The copilot's cards (RX1 C1):** a value with no plain words never shows as raw data.
- Details in History
- Added: “{question}” (and {n} other wordings): {answer}
- … (switched off)

**The copilot's receipt (RX1 C1, C7):**
- It couldn’t do this step. / It couldn’t use that value.
- Step names: Mark a question answered · Ask a question · Say why it can’t · Open a screen · Change an exact answer · The builder guide · A guided session check · A template upgrade check · A step
- 1 note / {n} notes · Noted (a decision note, no longer counted as a change)

**Refused settings (RX1 C1, C2):**
- Choose languages it knows, such as English, Hindi or Hinglish.
- It doesn’t know “{name}” as a language. Choose from English, Hindi, Hinglish, Marathi, Tamil, Kannada, Telugu, Bengali.
- “{Setting}” is too long. / has too many items. / needs at least one. / isn’t one of the choices. / isn’t valid.

**Language names (RX1 C2):** Hinglish (for `hi-Latn`, which showed as "hi-latn").

## RX1 HX (needs approval)

New lines from the RX1 HX follow-ups to H and C8. Each is marked `// COPY: needs approval (RX1 HX …)` or `(RX1 H6)` in code.

**Services rule (H6), plan card and Rules:** Never say whether someone qualifies · It never says whether someone qualifies.

**Supporters "How can people give?" exact answers (H9).** These are fixed questions; the answer is the owner's own "never" line:
- Can I give in cash? (also: Do you accept cash donations? · Can I donate in cash? · Is there a limit on cash? · Can I pay cash at the office?)
- Is there a way of giving you don’t accept? (also: What ways of giving don’t you accept? · Are there any limits on how I can give? · Is there anything you don’t accept as a donation?)

**Template validation (staff):** Matching applies only to “never” lines, as a valid pattern.
