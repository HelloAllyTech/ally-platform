# WA-B: new fixed texts, for approval

Every fixed text chunk WA-B adds, in one place. **Approved by Shehbaz on 30 Nov 2026**, with the changes listed in section 6, which are applied below. The code holds them in two files, each marked `COPY: approved`:

- `ally-be/src/whatsapp/outbound/wa-b-copy.ts`: what people see on WhatsApp, and the STOP and START phrases
- `ally-web/apps/ally-admin-dashboard/src/pages/AssistantHome/copy/waB.ts`: the dashboard's labels (Share → WhatsApp templates and contacts)

Hindi and Hinglish are drafts for the internal launch, as in BT1, TF1 and WA-A. **A native speaker still needs to check them**: sections 1 to 3 and the cancel words in 2a.

Not here: the six templates' own wording (`appointment_reminder`, `booking_confirmed`, `callback_followup`, `event_update`, `optin_confirmation`, `application_received`). Shehbaz wrote and submitted those in WhatsApp Manager; Ally syncs them as they are. Meta's failure reasons reuse WA-A's approved `FAILED_SEND_REASONS`.

The tables below are generated from the two files, so they match the code word for word.

## 1. What people see on WhatsApp

None of these says what a booking is for: only the date, time and place (health assistants' rule, applied to every assistant).

### 1a. Booking confirmation, inside the 24-hour window (`BOOKING_CONFIRMED_TEXT`)

Outside the window, the `booking_confirmed` template goes instead. `{when}` is the date and time, and the place when there is one ("Tue 1 Dec, 4:00 pm, Andheri clinic"). Not sent when the person booked in this same WhatsApp chat in the last 10 minutes, because the done card already confirmed it.

| Lang | Text | Status |
|---|---|---|
| en | You're booked: {when}. Reply here if you need to change it. | |
| hi | आपकी बुकिंग हो गई है: {when}। बदलना हो तो यहीं जवाब दें। | |
| hi-latn | Aapki booking ho gayi hai: {when}. Badalna ho to yahin reply karein. | |

### 1b. Callback follow-up, inside the window (`CALLBACK_FOLLOWUP_TEXT`)

Sent once, 2 hours after the time of day the person asked to be called (morning ends 12:00, afternoon 17:00, evening and any time 21:00), if the request is still open. Outside the window, the `callback_followup` template.

| Lang | Text | Status |
|---|---|---|
| en | Sorry we haven't called you back yet. Reply here with a good time to call, or tell us how we can help. | |
| hi | माफ़ कीजिए, हम अभी तक आपको कॉल नहीं कर पाए। कॉल के लिए सही समय यहीं बताएँ, या बताएँ हम कैसे मदद करें। | |
| hi-latn | Maaf kijiye, hum abhi tak aapko call nahi kar paaye. Call ke liye sahi samay yahin batayein, ya batayein hum kaise madad karein. | |

### 1c. After a reminder's Confirm is tapped (`REMINDER_CONFIRMED_TEXT`)

No model call. The booking is marked confirmed where its list allows it.

| Lang | Text | Status |
|---|---|---|
| en | Thank you, see you then. | |
| hi | धन्यवाद, तब मिलते हैं। | |
| hi-latn | Dhanyavaad, tab milte hain. | |

### 1d. What a reminder's Change and Cancel stand for (`REMINDER_TAP_TEXT`)

Kept as the person's message, then handled like BT1's Move and Cancel for that booking: the usual card asks before anything changes.

| Button | Lang | Text | Status |
|---|---|---|---|
| change | en | I'd like to change my booking for {when}. | |
| change | hi | मुझे {when} की बुकिंग बदलनी है। | |
| change | hi-latn | Mujhe {when} ki booking badalni hai. | |
| cancel | en | Please cancel my booking for {when}. | |
| cancel | hi | कृपया {when} की मेरी बुकिंग रद्द करें। | |
| cancel | hi-latn | Kripya {when} ki meri booking cancel karein. | |

### 1e. A template's name detail when Ally doesn't know the name (`PERSON_NAME_FALLBACK`)

For a template like "Hi {{1}}, …": "Hi there, …".

| Lang | Text | Status |
|---|---|---|
| en | there | |
| hi | जी | |
| hi-latn | ji | |

## 2. STOP and START in more languages (`OPT_OUT_PHRASES`, `OPT_IN_PHRASES`)

Beside the English words the WhatsApp handler already knew (stop, unsubscribe, cancel, quit; start, subscribe, resume), which are unchanged. Each counts only as the **whole message**, after lower-casing and removing punctuation, so an ordinary sentence ("dukaan band karo kab hoti hai?") never opts anyone out. A tapped button never counts as STOP. The reply is the assistant's existing locked STOP or START reply (SB1), unchanged.

| Opt out | Phrases | Status |
|---|---|---|
| en | stop messages, stop sending, stop all, unsubscribe me, opt out | |
| hi | बंद करो, बंद करें, मैसेज बंद करो, मैसेज बंद करें, संदेश बंद करें, मत भेजो, मैसेज मत भेजो, संदेश मत भेजो | |
| hi-latn | band karo, band karein, band kro, message band karo, messages band karo, msg band karo, mat bhejo, message mat bhejo, msg mat bhejo | |

| Opt back in | Phrases | Status |
|---|---|---|
| en | opt in | |
| hi | शुरू करें, शुरू करो, फिर से शुरू करें, मैसेज शुरू करो | |
| hi-latn | start karo, shuru karo, shuru karein, phir se shuru karo, message shuru karo | |

"रोकें", "रोको" and "rok do" were removed on review: they read as distress ("stop it"), not "stop messaging me".

**The crisis check comes first.** When a STOP phrase is also one of the assistant's crisis keywords, the person is still opted out, but gets the crisis reply rather than the opt-out line.

### 2a. A typed "cancel" (`CANCEL_PHRASES`)

| Words | cancel, radd karo, radd karein, रद्द करें, रद्द करो |
|---|---|

Whole message only, as above. If the person has a booking still to come, or got a reminder or confirmation in the last 48 hours, the words cancel that booking the way the reminder's Cancel button does: the usual cancel card names it and asks first. The booking is the one the most recent reminder or confirmation was about while it still stands, otherwise their next one. With no booking, the words opt out like STOP: "cancel" as before, and the four Hindi and Hinglish forms are new.

## 3. How a reminder's buttons are recognised (`REMINDER_BUTTON_WORDS`)

Not shown to anyone: words that tell Ally which button of the synced `appointment_reminder` is Confirm, Change or Cancel. Otherwise the buttons are read in order as Confirm, Change, Cancel.

| Button | Words |
|---|---|
| confirm | confirm, yes, i will come, पक्का करें, हाँ, haan, pakka |
| change | change, reschedule, move, बदलें, badlein, badlo |
| cancel | cancel, रद्द करें, cancel karein, radd karein |

## 4. The dashboard (`copy/waB.ts`)

English only, like every dashboard label. `{n}`, `{name}`, `{line}` and the like are filled in. `{{1}}` is shown as written: it's WhatsApp's own notation for a detail.

| Key | Text |
|---|---|
| `parts.reach` | Link, QR and bubble |
| `parts.templates` | WhatsApp templates |
| `parts.contacts` | WhatsApp contacts |
| `noNumber` | Connect a WhatsApp number first (Share → Link, QR and bubble). Templates and contacts belong to the number. |
| `automatic.title` | Automatic messages |
| `automatic.hint` | Messages your assistant starts on WhatsApp. Each is off until you turn it on. Nothing goes to someone who opted out, outside the hours below, or to anyone flagged at risk in the last 24 hours. |
| `automatic.confirmations` | Confirm a booking |
| `automatic.confirmationsHint` | Right after someone books. Uses the booking_confirmed template when they haven't written in the last 24 hours. |
| `automatic.reminders` | Remind the day before |
| `automatic.remindersHint` | From 10 am the day before an appointment, shift or registration, with Confirm, Change and Cancel. Uses appointment_reminder. |
| `automatic.followUps` | Follow up an open callback request |
| `automatic.followUpsHint` | Two hours after the time they asked for, if no one has called. Uses callback_followup. |
| `automatic.quietTitle` | Quiet hours |
| `automatic.quietHint` | No automatic message is sent between these times; it waits until they end. |
| `automatic.quietFrom` | From |
| `automatic.quietUntil` | Until |
| `automatic.saveFailed` | Couldn't save. Try again. |
| `templates.title` | WhatsApp templates |
| `templates.hint` | WhatsApp lets your assistant start a conversation, or reply after 24 hours, only with a template Meta has approved. Approval usually takes from a few minutes to a day. |
| `templates.sync` | Get from Meta |
| `templates.syncing` | Getting… |
| `templates.synced` | Up to date with Meta |
| `templates.syncFailed` | Couldn't reach Meta. Check the number's connection and try again. |
| `templates.add` | New template |
| `templates.empty` | No templates yet. Get the ones you made in WhatsApp Manager, or write a new one. |
| `templates.loadFailed` | Couldn't load the templates. |
| `templates.columns.name` | Name |
| `templates.columns.language` | Language |
| `templates.columns.category` | Type |
| `templates.columns.status` | Status |
| `templates.status.draft` | Draft |
| `templates.status.pending` | Waiting for Meta |
| `templates.status.approved` | Approved |
| `templates.status.rejected` | Rejected |
| `templates.status.paused` | Paused by Meta |
| `templates.status.disabled` | Turned off by Meta |
| `templates.category.UTILITY` | Utility |
| `templates.category.MARKETING` | Marketing |
| `templates.rejectedBecause` | Meta's reason: {reason} |
| `templates.edit` | Edit |
| `templateForm.newTitle` | New template |
| `templateForm.editTitle` | Edit {name} |
| `templateForm.name` | Name |
| `templateForm.nameHint` | Lowercase letters, numbers and underscores, like appointment_reminder. |
| `templateForm.language` | Language code |
| `templateForm.languageHint` | Meta's code, like en, en_US or hi. |
| `templateForm.category` | Type |
| `templateForm.categoryHint` | Utility: about something the person asked for (a booking, a reminder). Marketing: offers and news, charged more, and only to people who agreed to marketing. |
| `templateForm.header` | Heading (optional) |
| `templateForm.body` | Message |
| `templateForm.bodyHint` | Put {{1}}, {{2}} and so on where details go. Not at the very start or end. |
| `templateForm.example` | Example for |
| `templateForm.fillPrefix` | Fill |
| `templateForm.fillSuffix` | with |
| `templateForm.footer` | Footer (optional) |
| `templateForm.buttons` | Quick-reply buttons (optional, one per line) |
| `templateForm.buttonsHint` | Up to 10, each up to 25 characters. For a reminder: Confirm, Change, Cancel. |
| `templateForm.healthNote` | Health assistants can fill in only names, the date, the time and the place: a reminder never says what the appointment is for. |
| `templateForm.save` | Save as draft |
| `templateForm.submit` | Send to Meta for approval |
| `templateForm.resubmit` | Save and send to Meta again |
| `templateForm.saveFailed` | Couldn't save the template. |
| `templateForm.sources.person_name` | The person's name |
| `templateForm.sources.assistant_name` | The assistant's name |
| `templateForm.sources.organisation_name` | Your organisation's name |
| `templateForm.sources.entry_date` | The booking's date |
| `templateForm.sources.entry_time` | The booking's time |
| `templateForm.sources.entry_place` | The booking's place |
| `templateForm.sources.entry_title` | What the booking is for |
| `templateForm.none` | Choose… |
| `templateForm.problems.name_invalid` | Use lowercase letters, numbers and underscores only. |
| `templateForm.problems.name_too_long` | The name is too long. |
| `templateForm.problems.language_invalid` | Use Meta's language code, like en or hi. |
| `templateForm.problems.body_empty` | Write the message. |
| `templateForm.problems.body_too_long` | The message can be up to 1,024 characters. |
| `templateForm.problems.header_too_long` | The heading can be up to 60 characters. |
| `templateForm.problems.header_has_variable` | The heading can't have {{1}}-style details. |
| `templateForm.problems.footer_too_long` | The footer can be up to 60 characters. |
| `templateForm.problems.footer_has_variable` | The footer can't have {{1}}-style details. |
| `templateForm.problems.variables_out_of_order` | Number the details in order: {{1}}, then {{2}}, and so on. |
| `templateForm.problems.variable_at_edge` | The message can't start or end with a {{1}}-style detail. |
| `templateForm.problems.example_missing` | Give an example for each detail; Meta reviews with them. |
| `templateForm.problems.example_too_long` | An example is too long. |
| `templateForm.problems.too_many_buttons` | Up to 10 buttons. |
| `templateForm.problems.button_empty` | A button has no words. |
| `templateForm.problems.button_too_long` | A button can be up to 25 characters. |
| `templateForm.problems.button_duplicate` | Two buttons say the same thing. |
| `templateForm.problems.variable_unmapped` | Choose what fills each detail. |
| `templateForm.problems.variable_source_unknown` | Choose what fills each detail from the list. |
| `templateForm.problems.variable_not_for_health` | A health assistant's message can't say what the appointment is for. |
| `contacts.title` | WhatsApp contacts |
| `contacts.hint` | People who chat with your assistant, and people you import. You see each number's last 4 digits only. |
| `contacts.search` | Search by name or number |
| `contacts.tag` | Tag |
| `contacts.anyTag` | Any tag |
| `contacts.agreedTo` | Agreed to |
| `contacts.anyone` | Anyone |
| `contacts.import` | Import from a file |
| `contacts.empty` | No contacts yet. |
| `contacts.emptyFiltered` | No one matches. |
| `contacts.loadFailed` | Couldn't load the contacts. |
| `contacts.columns.name` | Name |
| `contacts.columns.number` | Number |
| `contacts.columns.tags` | Tags |
| `contacts.columns.agreed` | Agreed to |
| `contacts.columns.lastChat` | Last chat |
| `contacts.noName` | No name |
| `contacts.ending` | ending {last4} |
| `contacts.notOnWhatsApp` | Not on WhatsApp |
| `contacts.never` | Never |
| `contacts.more` | Show more |
| `contacts.total` | {n} contacts |
| `purposes.confirmation` | Booking confirmations |
| `purposes.reminder` | Reminders |
| `purposes.follow_up` | Follow-ups |
| `purposes.campaign` | Campaigns and news |
| `consentState.opted_in` | Agreed |
| `consentState.opted_out` | Opted out |
| `consentState.no_opt_in` | Not recorded |
| `contact.title` | {name} |
| `contact.name` | Name |
| `contact.tags` | Tags (separate with commas) |
| `contact.fields` | Other details |
| `contact.fieldName` | Detail |
| `contact.fieldValue` | Value |
| `contact.addField` | Add a detail |
| `contact.save` | Save |
| `contact.saved` | Saved |
| `contact.saveFailed` | Couldn't save. |
| `contact.consentTitle` | What they agreed to |
| `contact.record` | Record that they agreed |
| `contact.recordStop` | Record that they asked to stop |
| `contact.how` | How they agreed |
| `contact.howOptions.form` | On a form |
| `contact.howOptions.owner` | They told us |
| `contact.howOptions.in_chat` | In a chat |
| `contact.statement` | In your words, how they agreed |
| `contact.statementHint` | For example: "Signed the volunteer form at the October drive." |
| `contact.historyTitle` | History |
| `contact.historyHow.in_chat` | In a chat |
| `contact.historyHow.form` | On a form |
| `contact.historyHow.import` | Imported |
| `contact.historyHow.booking` | By booking |
| `contact.historyHow.stop_keyword` | Sent STOP |
| `contact.historyHow.start_keyword` | Sent START |
| `contact.historyHow.owner` | Told us |
| `contact.optedIn` | Agreed to {purposes} |
| `contact.optedOut` | Opted out of {purposes} |
| `contact.everything` | everything |
| `contact.noHistory` | Nothing recorded yet. |
| `import.title` | Import contacts |
| `import.step1` | Choose a CSV file, or paste the rows. |
| `import.choose` | Choose file |
| `import.paste` | Or paste here |
| `import.countryCode` | Country code for numbers without one |
| `import.phoneColumn` | Phone column |
| `import.nameColumn` | Name column |
| `import.tagsColumn` | Tags column |
| `import.noColumn` | None |
| `import.column` | Column {n} |
| `import.preview` | Check the file |
| `import.willImport` | {n} will be imported. |
| `import.existing` | {n} are already contacts and will be updated. |
| `import.optedOut` | {n} opted out before and will stay opted out. |
| `import.problemsTitle` | {n} rows can't be imported |
| `import.problems.missing_phone` | Line {line}: no phone number. |
| `import.problems.bad_phone` | Line {line}: "{value}" isn't a phone number. |
| `import.problems.duplicate` | Line {line}: "{value}" is in the file twice. |
| `import.purposesTitle` | What did they agree to receive? |
| `import.statement` | How did these people agree to be messaged? |
| `import.statementHint` | Required. In your words, for example: "Each volunteer ticked the WhatsApp box on our sign-up form." Whether that's enough is your decision. |
| `import.extraTags` | Add these tags to everyone (optional) |
| `import.importButton` | Import {n} contacts |
| `import.importing` | Importing… |
| `import.done` | Imported: {created} new, {updated} updated. |
| `import.failed` | Couldn't import. Nothing was changed for the rows that failed. |
| `import.tooLarge` | The file is too large. Split it into files of up to 5,000 rows. |
| `sends.title` | Recent automatic messages |
| `sends.empty` | None yet. |
| `sends.status.queued` | Waiting |
| `sends.status.sending` | Sending |
| `sends.status.sent` | Sent |
| `sends.status.skipped` | Not sent |
| `sends.status.failed` | Failed |
| `sends.status.uncertain` | May not have been sent |
| `sends.purpose.confirmation` | Confirmation |
| `sends.purpose.reminder` | Reminder |
| `sends.purpose.follow_up` | Follow-up |
| `sends.purpose.campaign` | Campaign |
| `sends.reasons.switch_off` | That message is turned off. |
| `sends.reasons.no_whatsapp_address` | They aren't on WhatsApp with this number. |
| `sends.reasons.opted_out` | They opted out. |
| `sends.reasons.no_opt_in` | They haven't agreed to this kind of message. |
| `sends.reasons.at_risk` | They were flagged at risk in the last 24 hours. |
| `sends.reasons.window_closed_no_template` | They haven't written in 24 hours, and there's no approved template for it. |
| `sends.reasons.template_not_approved` | The template isn't approved by Meta yet. |
| `sends.reasons.quiet_hours` | Held for quiet hours. |
| `sends.reasons.no_credits` | No credits left for this assistant. |
| `sends.reasons.daily_limit` | Held: the number reached WhatsApp's daily limit. |
| `sends.reasons.duplicate` | Already sent. |
| `sends.reasons.confirmed_in_chat` | Already confirmed in the chat. |
| `sends.reasons.entry_changed` | The booking changed or was cancelled. |
| `sends.reasons.blocked` | You blocked this number. |
| `sends.reasons.variable_missing` | A detail in the template has nothing to fill it. Check what fills each detail. |
| `sends.reasons.template_invalid` | The template doesn't meet WhatsApp's rules. |
| `sends.reasons.no_number` | No WhatsApp number is connected. |
| `sends.reasons.uncertain` | Meta didn't answer, so it may or may not have arrived. It won't be sent again. |

## 5. Decisions in the wording

1. **"Not recorded"** for a purpose with no opt-in recorded, rather than "No" (was "Not asked"; changed on review).
2. **The import statement is required** and is the owner's own words; the hint says plainly that whether it's enough is their decision (brief §2).
3. **"May not have been sent"** for a send Meta didn't answer: it is never sent again, so the owner knows to check.
4. **"Link, QR and bubble"** for the section's old content, now that it has three parts. Master titles the section "Share" (UX2), so the tab says what's in it; "Where to find it" was for a section still called Channels.

## 6. Approval (30 Nov 2026)

Sections 1, 3 and 4 approved as written, and section 5's choices 2 and 3. Changes:

1. A typed "cancel" and its Hindi and Hinglish forms cancel a booking when there is one (2a).
2. "रोकें", "रोको" and "rok do" removed from the opt-out phrases; the crisis check runs before STOP (2).
3. `consentState.no_opt_in`: "Not recorded".
4. `parts.reach`: "Link, QR and bubble", because master's section is "Share". `noNumber` names the new path to match.

Also approved: pacing at 60 sends a minute per assistant, and never retrying a send Meta didn't answer.


## 7. Template details from list fields (added 1 Dec, **needs approval**)

A template's `{{n}}` can now be filled from a field on the assistant's lists (a shift's place, an event's name), with what to use when a booking has no value. Labels in `copy/waB.ts`, `templateForm`:

| Key | Text |
|---|---|
| `fieldOption` | {list} → {field} (e.g. "Volunteer shifts → Place") |
| `fieldsHint` | A detail can also come from your lists, like a shift's place. Notes, reasons and contact details are never offered. |
| `fallback` | If a booking has no value, use |
| `noFallback` | Nothing: don't send it |
| `problems.variable_field_unknown` | One of the fields can't go in a message any more. Choose another, or one of the other details. |

Which fields are offered: short values only (text, choice, number, date, date and time); never a field marked never stored or masked, `status`, a person or link, long text, contact details, yes/no, money or files; never one whose name has a word like notes, reason, diagnosis, phone, email, age or birth. Health assistants are offered none.
