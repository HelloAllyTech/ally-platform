# WA-C: new fixed texts, for approval

Every fixed text WA-C adds, in one place (brief stop 2). **Approved by Shehbaz on 2 Dec 2026**, with the nine changes in section 7, which are applied below. The tables are generated from the code, so they match it word for word. Each file is marked `COPY: approved`:

- `ally-be/src/whatsapp/sign-in/wa-sign-in-copy.ts` and `ally-be/src/chatbot/bot-page/wa-sign-in.service.ts`: what WhatsApp sends and answers for signing in (§4)
- `ally-ai/app/core/agent_runtime/memory.py` (`RECENT_CAMPAIGN_LINE`): the line the assistant's run reads (§3)
- `ally-be/src/whatsapp/campaigns/wa-c-copy.ts`: the test-send consent wording and a re-send's name
- `ally-be/src/whatsapp/campaigns/campaigns.service.ts`, `campaign-draft.service.ts`: the owner-facing refusals
- `ally-web/.../AssistantHome/copy/waC.ts`: the dashboard (Share → Campaigns, the invite box)
- `ally-web/.../botPage/copy/en.ts`, `hi.ts`: the chat page's WhatsApp sign-in

The Hindi is a draft for the internal launch, as in BT1, TF1, WA-A and WA-B. **A native speaker still needs to check it** (section 6).

Not here:
- The Marketing templates' own wording. Owners write them in WhatsApp templates (WA-B's screen) and Meta approves them.
- Meta's failure reasons, which reuse WA-A's approved `FAILED_SEND_REASONS`.
- WA-B's skip reasons, which the results reuse where they apply.
- The new prompt `whatsapp_campaign_draft` (`ally-be/src/prompts/whatsapp/campaign_draft.txt`). It is a seed for the Skills Store, not text people read.

## 1. What people see on WhatsApp (§4, signing in on the chat page)

The verify message is matched in code, so it stays English. The two replies go to anyone who sends it, before Ally knows their language, so each is one message: English first, then Hindi on the next line (Shehbaz, 2 Dec). The Hindi still needs a native speaker's check.

| Constant | Text | Status |
|---|---|---|
| `WA_SIGN_IN_MESSAGE` (the ready message WhatsApp opens with; the 6-character code follows) | Verify my number · K7F2QX | Approved |
| `WA_SIGN_IN_REFUSED` (every refusal, at most once a minute per number) | This code didn't work. Go back to the page and tap Continue with WhatsApp again.<br>यह कोड काम नहीं किया। पेज पर वापस जाएँ और फिर से "WhatsApp से आगे बढ़ें" दबाएँ। | Approved |
| `WA_SIGN_IN_SIGNED_IN` (signed in; my addition to the brief, approved with the rules) | You're signed in. Go back to the page.<br>आप साइन इन हो गए हैं। पेज पर वापस जाएँ। | Approved |

## 2. What the assistant reads (§3, a reply after a campaign)

One line ahead of the chat history, built in code. `{date}` is the day it was sent, on the assistant's clock ("Tue 1 Dec"). `{text}` is the filled-in message the person received. The campaign's name is never given: only the owner sees it. The line is never sent with a crisis or an upset message. The person never sees it; it shapes the reply.

| Constant | Text | Status |
|---|---|---|
| `RECENT_CAMPAIGN_LINE` | On {date} the organisation sent them this message: "{text}". They may be replying to it. Answer with it in mind; don't mention campaigns. | Approved |

## 3. Recorded on the owner's behalf

| Constant | Text | Status |
|---|---|---|
| `TEST_SEND_STATEMENT` (the consent ledger's note when the owner presses "Send a test to my number") | Send a test to my number: I asked for test campaign messages on my own number. | Approved |
| `resendName` (a re-send's starting name) | <name> · re-send to people who didn't read it | Approved |

## 4. The dashboard: Share → Campaigns, and the invite box

Placeholders in braces are filled in. Statuses are the one set: Draft · Scheduled · Sending · Paused · Done · Cancelled. Money appears only in the cost line. The dollar line shows only when no rupee rate is set.

| Key | Text | Status |
|---|---|---|
| `part` | Campaigns | Approved |
| `list.title` | Campaigns | Approved |
| `list.hint` | Send one WhatsApp message to the people who agreed to hear from you. When they reply, your assistant answers with the campaign in mind. | Approved |
| `list.add` | New campaign | Approved |
| `list.describe` | Describe it | Approved |
| `list.empty` | No campaigns yet. Start one, or describe what you want to say and who to. | Approved |
| `list.loadFailed` | Couldn't load the campaigns. | Approved |
| `status.draft` | Draft | Approved |
| `status.scheduled` | Scheduled | Approved |
| `status.sending` | Sending | Approved |
| `status.paused` | Paused | Approved |
| `status.done` | Done | Approved |
| `status.cancelled` | Cancelled | Approved |
| `paused.failures` | Paused by Ally: more than 1 in 10 messages failed. Check the reasons below, then resume. | Approved |
| `paused.quality` | Paused by Ally: WhatsApp warned about this number's quality. Wait a day before you resume. | Approved |
| `paused.owner` | Paused by you. | Approved |
| `describe.title` | Describe your campaign | Approved |
| `describe.label` | What should it say, and who to? | Approved |
| `describe.placeholder` | Remind everyone registered for Saturday's drive that it starts at 9 am | Approved |
| `describe.hint` | Ally drafts it for you to check. Nothing is sent until you press Send. | Approved |
| `describe.go` | Draft it | Approved |
| `describe.going` | Drafting… | Approved |
| `describe.failed` | Couldn't draft it. Try again, or build it yourself. | Approved |
| `describe.suggested` | None of your approved templates fits. Here's a message you could send to Meta as a new Marketing template: | Approved |
| `form.newTitle` | New campaign | Approved |
| `form.editTitle` | Edit {name} | Approved |
| `form.name` | Name | Approved |
| `form.nameHint` | Only you see this. | Approved |
| `form.audienceTitle` | Who gets it | Approved |
| `form.audienceHint` | Only people who agreed to campaigns and news, and haven't opted out. You'll see how many before you send. | Approved |
| `form.tags` | With these tags | Approved |
| `form.tagsHint` | People with every tag you pick. | Approved |
| `form.list` | With an entry in a list | Approved |
| `form.anyList` | Any list | Approved |
| `form.statuses` | With these statuses | Approved |
| `form.startsOn` | With an entry on this date | Approved |
| `form.lastChat` | Who wrote in the last | Approved |
| `form.days` | days | Approved |
| `form.everyone` | Everyone who agreed | Approved |
| `form.templateTitle` | What it says | Approved |
| `form.templateHint` | Outside 24 hours, WhatsApp allows only a template Meta approved. Campaigns use Marketing templates. | Approved |
| `form.template` | Template | Approved |
| `form.chooseTemplate` | Choose a template | Approved |
| `form.noTemplates` | No approved Marketing template yet. Write one on WhatsApp templates and send it to Meta. | Approved |
| `form.fillPrefix` | Fill | Approved |
| `form.fillSuffix` | with | Approved |
| `form.sources.text` | These words | Approved |
| `form.sources.person_name` | Their name | Approved |
| `form.sources.assistant_name` | The assistant's name | Approved |
| `form.sources.organisation_name` | Your organisation's name | Approved |
| `form.save` | Save draft | Approved |
| `form.saving` | Saving… | Approved |
| `form.saveFailed` | Couldn't save. Try again. | Approved |
| `form.remove` | Delete draft | Approved |
| `form.next` | Check who gets it | Approved |
| `preview.title` | Before you send | Approved |
| `preview.checking` | Checking who gets it… | Approved |
| `preview.willSend` | {n} people will get it | Approved |
| `preview.willSendOne` | 1 person will get it | Approved |
| `preview.nobody` | Nobody in this audience can get it yet. | Approved |
| `preview.waiting` | {n} will get it at {time}, when quiet hours end. | Approved |
| `preview.skippedTitle` | Won't get it | Approved |
| `preview.skipped.opted_out` | Opted out | Approved |
| `preview.skipped.no_opt_in` | Haven't agreed to campaigns | Approved |
| `preview.skipped.at_risk` | Flagged at risk in the last 24 hours | Approved |
| `preview.skipped.no_whatsapp_address` | Not on WhatsApp with this number | Approved |
| `preview.skipped.blocked` | Blocked by you | Approved |
| `preview.skipped.duplicate` | Same number twice | Approved |
| `preview.skipped.no_credits` | No credits left | Approved |
| `preview.skipped.template_not_approved` | The template isn't approved | Approved |
| `preview.skipped.window_closed_no_template` | No approved template | Approved |
| `preview.skipped.failed_check` | Couldn't be checked | Approved |
| `preview.category` | Type: Marketing | Approved |
| `preview.cost` | Estimated cost: about ₹{inr} | Approved |
| `preview.costUsd` | Estimated cost: about US${usd} | Approved |
| `preview.costNote` | Meta's price for Marketing messages to these numbers. The bill can differ slightly. | Approved |
| `preview.creditsOk` | Your credits cover this. | Approved |
| `preview.creditsShort` | Not enough credits for this. Ask your Ally contact to add credits. | Approved |
| `preview.overLimit` | {n} go out tomorrow: this number can start {limit} conversations a day for now, and WhatsApp raises it as you send. | Approved |
| `preview.templateProblem.not_chosen` | Choose a template first. | Approved |
| `preview.templateProblem.not_approved` | The template isn't approved by Meta. | Approved |
| `preview.templateProblem.not_marketing` | Campaigns need a Marketing template. | Approved |
| `preview.test` | Send a test to my number (+{code} ••••{last4}) | Approved |
| `preview.testing` | Sending a test… | Approved |
| `preview.testSent` | Sent. Check your WhatsApp. | Approved |
| `preview.testWaiting` | It will go when quiet hours end. | Approved |
| `preview.testNotSent` | Not sent: {reason} | Approved |
| `preview.noPhone` | To send yourself a test, add your phone number to your profile (your name, top right → Profile). | Approved |
| `preview.when` | When | Approved |
| `preview.now` | Now | Approved |
| `preview.later` | At a time | Approved |
| `preview.at` | Date and time | Approved |
| `preview.zoneNote` | In the assistant's time zone ({zone}). | Approved |
| `preview.send` | Send to {n} people | Approved |
| `preview.sendOne` | Send to 1 person | Approved |
| `preview.schedule` | Schedule for {n} people | Approved |
| `preview.sending` | Sending… | Approved |
| `preview.sendFailed` | Couldn't send. Try again. | Approved |
| `preview.back` | Back to the message | Approved |
| `results.title` | Results | Approved |
| `results.sent` | Sent | Approved |
| `results.delivered` | Delivered | Approved |
| `results.read` | Read | Approved |
| `results.replied` | Replied | Approved |
| `results.optedOut` | Opted out | Approved |
| `results.failed` | Failed | Approved |
| `results.waiting` | Waiting | Approved |
| `results.skipped` | Not sent | Approved |
| `results.failedTitle` | Why some failed | Approved |
| `results.peopleTitle` | Each person | Approved |
| `results.state.queued` | Waiting | Approved |
| `results.state.sent` | Sent | Approved |
| `results.state.delivered` | Delivered | Approved |
| `results.state.read` | Read | Approved |
| `results.state.failed` | Failed | Approved |
| `results.state.skipped` | Not sent | Approved |
| `results.number` | •••• {last4} | Approved |
| `results.resend` | Send again to people who didn't read it | Approved |
| `results.resendNote` | Makes a new draft for the {n} who haven't read it yet. | Approved |
| `results.pause` | Pause | Approved |
| `results.resume` | Resume | Approved |
| `results.cancel` | Stop for good | Approved |
| `results.cancelConfirm` | Stop this campaign? Anyone who hasn't got it yet won't get it. You can't undo this. | Approved |
| `results.loadFailed` | Couldn't load the results. | Approved |
| `results.scheduledFor` | Goes out {when}. | Approved |
| `noNumber` | Connect a WhatsApp number first (Share → Link, QR and bubble). Campaigns go from the assistant's number. | Approved |
| `invite.label` | Add their email or phone | Approved |
| `invite.placeholder` | name@example.com or Rohan 98111 12222, one per line or separated by commas | Approved |
| `invite.hint` | People added by email get a code by email. People added by phone sign in with one WhatsApp message. | Approved |
| `invite.invalid` | "{value}" doesn't look like an email or a phone number. | Approved |
| `invite.phoneKind` | Phone · signs in with WhatsApp | Approved |
| `invite.whatsappNote` | People added by phone tap Continue with WhatsApp on the chat page and send the ready message. Nothing is sent by Ally. | Approved |
| `invite.shareInvite` | Share invite on WhatsApp | Approved |
| `invite.copyLink` | Copy link | Approved |
| `invite.copied` | Copied | Approved |
| `invite.message` | Hi {name}, you can now chat with {assistant}: {link} Open it and tap Continue with WhatsApp. ("Hi, …" without a name) | Approved |

## 5. Refusals the dashboard shows (from the server)

| errorCode | Text | Status |
|---|---|---|
| `name_required` | Give the campaign a name. | Approved |
| `bad_time` | Choose a date and time. | Approved |
| `no_account_phone` | Add your phone number to your account to send yourself a test. | Approved |
| `no_whatsapp_number` | This assistant has no WhatsApp number connected. | Approved |
| `time_passed` | That time has passed. Choose a later one, or send now. | Approved |
| `not_sent` | Only a campaign that has been sent can be sent again. | Approved |
| `campaign_not_found` | Campaign not found. | Approved |
| `not_draft` | Only a draft can be changed. This campaign has already started. | Approved |
| `description_required` | Say what the campaign should tell people, and who to. | Approved |
| `drafting_unavailable` | Drafting isn't available right now. Build the campaign yourself. | Approved |
| `template_not_marketing` | Campaigns need a Marketing template approved by WhatsApp. | Approved |
| `template_not_approved` | Choose a template WhatsApp has approved. | Approved |
| `template_not_chosen` | Choose a template. | Approved |
| `details_missing` | Fill in every detail of the template ({{1}}, {{2}}). | Approved |
| `not_paused / not_running` | The campaign has changed. Refresh to see where it is. | Approved |

## 6. The chat page: Continue with WhatsApp (en and hi)

| Key | Lang | Text | Status |
|---|---|---|---|
| `access.whatsappContinue` | en | Continue with WhatsApp | Approved |
| `access.whatsappContinue` | hi | WhatsApp से आगे बढ़ें | Approved, native check pending |
| `access.whatsappOr` | en | Or use your email | Approved |
| `access.whatsappOr` | hi | या अपना ईमेल इस्तेमाल करें | Approved, native check pending |
| `access.whatsappTitle` | en | Send the message in WhatsApp | Approved |
| `access.whatsappTitle` | hi | WhatsApp में संदेश भेजें | Approved, native check pending |
| `access.whatsappHelp` | en | WhatsApp opens with a message ready. Press send, then come back. This page moves on by itself. | Approved |
| `access.whatsappHelp` | hi | WhatsApp एक तैयार संदेश के साथ खुलेगा। भेजें दबाएँ, फिर यहाँ वापस आएँ। यह पेज अपने-आप आगे बढ़ जाएगा। | Approved, native check pending |
| `access.whatsappOpen` | en | Open WhatsApp | Approved |
| `access.whatsappOpen` | hi | WhatsApp खोलें | Approved, native check pending |
| `access.whatsappWaiting` | en | Waiting for your message… | Approved |
| `access.whatsappWaiting` | hi | आपके संदेश का इंतज़ार है… | Approved, native check pending |
| `access.whatsappExpired` | en | That took too long. Tap Continue with WhatsApp again. | Approved |
| `access.whatsappExpired` | hi | समय खत्म हो गया। फिर से "WhatsApp से आगे बढ़ें" दबाएँ। | Approved, native check pending |
| `access.whatsappUseEmail` | en | Use email instead | Approved |
| `access.whatsappUseEmail` | hi | इसके बजाय ईमेल इस्तेमाल करें | Approved, native check pending |
| `access.youreIn` | en | You're in, {name} | Approved |
| `access.youreIn` | hi | आप जुड़ गए हैं, {name} | Approved, native check pending |
| `access.youreInNoName` | en | You're in | Approved |
| `access.youreInNoName` | hi | आप जुड़ गए हैं | Approved, native check pending |
| `access.chatOnWhatsApp` | en | Chat on WhatsApp instead | Approved |
| `access.chatOnWhatsApp` | hi | इसके बजाय WhatsApp पर चैट करें | Approved, native check pending |

## 7. Changes on approval (2 Dec 2026)

1. `WA_SIGN_IN_REFUSED` covers every refusal, so it no longer says "expired"; English, then Hindi.
2. `WA_SIGN_IN_SIGNED_IN`: English, then Hindi.
3. `RECENT_CAMPAIGN_LINE`: the day and the filled-in text, never the campaign's name (owner-only), and "don't mention campaigns".
4. `resendName`: "<name> · re-send to people who didn't read it".
5. `form.startsOn`: "With an entry on this date".
6. `results.cancelConfirm`: says it can't be undone.
7. `invite.message`: ends "Open it and tap Continue with WhatsApp."
8. `drafting_unavailable`: a straight apostrophe.
9. Hindi on the chat page: `youreIn`, `youreInNoName` and `whatsappExpired` reworded.

## Answers

1. **Hindi on WhatsApp:** one message, English first, then Hindi on the next line, with the Hindi marked for native review.
2. **The rupee rate:** `WHATSAPP_INR_PER_USD=92` on production (RBI reference rate 92.0456 on 1 Dec 2026). India accounts move to INR billing by 31 Dec 2026, after which Meta's rate card is in rupees; the cost line should then read Meta's INR prices directly, with this setting as a fallback (a follow-up in `PR-WA-C.md`).
