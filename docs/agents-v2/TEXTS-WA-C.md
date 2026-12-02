# WA-C: new fixed texts, for approval

Every fixed text WA-C adds, in one place (brief stop 2). **Waiting for Shehbaz's approval.** The tables are generated from the code, so they match it word for word. Each file is marked `COPY: needs approval`:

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

English only. The verify message is matched in code, and the two replies go to anyone who sends it, before Ally knows their language (question 1).

| Constant | Text | Status |
|---|---|---|
| `WA_SIGN_IN_MESSAGE` (the ready message WhatsApp opens with; the 6-character code follows) | Verify my number · K7F2QX | |
| `WA_SIGN_IN_REFUSED` (every refusal, at most once a minute per number) | That code has expired. Go back to the page and tap Continue with WhatsApp again. | |
| `WA_SIGN_IN_SIGNED_IN` (signed in; my addition to the brief, approved with the rules) | You're signed in. Go back to the page. | |

## 2. What the assistant reads (§3, a reply after a campaign)

One line ahead of the chat history, built in code. It is never sent with a crisis or an upset message. The person never sees it; it shapes the reply.

| Constant | Text | Status |
|---|---|---|
| `RECENT_CAMPAIGN_LINE` | They may be replying to a message you sent them for "{name}": {text} | |

## 3. Recorded on the owner's behalf

| Constant | Text | Status |
|---|---|---|
| `TEST_SEND_STATEMENT` (the consent ledger's note when the owner presses "Send a test to my number") | Send a test to my number: I asked for test campaign messages on my own number. | |
| `resendName` (a re-send's starting name) | <name> (not read) | |

## 4. The dashboard: Share → Campaigns, and the invite box

Placeholders in braces are filled in. Statuses are the one set: Draft · Scheduled · Sending · Paused · Done · Cancelled. Money appears only in the cost line. The dollar line shows only when no rupee rate is set.

| Key | Text | Status |
|---|---|---|
| `part` | Campaigns | |
| `list.title` | Campaigns | |
| `list.hint` | Send one WhatsApp message to the people who agreed to hear from you. When they reply, your assistant answers with the campaign in mind. | |
| `list.add` | New campaign | |
| `list.describe` | Describe it | |
| `list.empty` | No campaigns yet. Start one, or describe what you want to say and who to. | |
| `list.loadFailed` | Couldn't load the campaigns. | |
| `status.draft` | Draft | |
| `status.scheduled` | Scheduled | |
| `status.sending` | Sending | |
| `status.paused` | Paused | |
| `status.done` | Done | |
| `status.cancelled` | Cancelled | |
| `paused.failures` | Paused by Ally: more than 1 in 10 messages failed. Check the reasons below, then resume. | |
| `paused.quality` | Paused by Ally: WhatsApp warned about this number's quality. Wait a day before you resume. | |
| `paused.owner` | Paused by you. | |
| `describe.title` | Describe your campaign | |
| `describe.label` | What should it say, and who to? | |
| `describe.placeholder` | Remind everyone registered for Saturday's drive that it starts at 9 am | |
| `describe.hint` | Ally drafts it for you to check. Nothing is sent until you press Send. | |
| `describe.go` | Draft it | |
| `describe.going` | Drafting… | |
| `describe.failed` | Couldn't draft it. Try again, or build it yourself. | |
| `describe.suggested` | None of your approved templates fits. Here's a message you could send to Meta as a new Marketing template: | |
| `form.newTitle` | New campaign | |
| `form.editTitle` | Edit {name} | |
| `form.name` | Name | |
| `form.nameHint` | Only you see this. | |
| `form.audienceTitle` | Who gets it | |
| `form.audienceHint` | Only people who agreed to campaigns and news, and haven't opted out. You'll see how many before you send. | |
| `form.tags` | With these tags | |
| `form.tagsHint` | People with every tag you pick. | |
| `form.list` | With an entry in a list | |
| `form.anyList` | Any list | |
| `form.statuses` | With these statuses | |
| `form.startsOn` | On this day | |
| `form.lastChat` | Who wrote in the last | |
| `form.days` | days | |
| `form.everyone` | Everyone who agreed | |
| `form.templateTitle` | What it says | |
| `form.templateHint` | Outside 24 hours, WhatsApp allows only a template Meta approved. Campaigns use Marketing templates. | |
| `form.template` | Template | |
| `form.chooseTemplate` | Choose a template | |
| `form.noTemplates` | No approved Marketing template yet. Write one on WhatsApp templates and send it to Meta. | |
| `form.fillPrefix` | Fill | |
| `form.fillSuffix` | with | |
| `form.sources.text` | These words | |
| `form.sources.person_name` | Their name | |
| `form.sources.assistant_name` | The assistant's name | |
| `form.sources.organisation_name` | Your organisation's name | |
| `form.save` | Save draft | |
| `form.saving` | Saving… | |
| `form.saveFailed` | Couldn't save. Try again. | |
| `form.remove` | Delete draft | |
| `form.next` | Check who gets it | |
| `preview.title` | Before you send | |
| `preview.checking` | Checking who gets it… | |
| `preview.willSend` | {n} people will get it | |
| `preview.willSendOne` | 1 person will get it | |
| `preview.nobody` | Nobody in this audience can get it yet. | |
| `preview.waiting` | {n} will get it at {time}, when quiet hours end. | |
| `preview.skippedTitle` | Won't get it | |
| `preview.skipped.opted_out` | Opted out | |
| `preview.skipped.no_opt_in` | Haven't agreed to campaigns | |
| `preview.skipped.at_risk` | Flagged at risk in the last 24 hours | |
| `preview.skipped.no_whatsapp_address` | Not on WhatsApp with this number | |
| `preview.skipped.blocked` | Blocked by you | |
| `preview.skipped.duplicate` | Same number twice | |
| `preview.skipped.no_credits` | No credits left | |
| `preview.skipped.template_not_approved` | The template isn't approved | |
| `preview.skipped.window_closed_no_template` | No approved template | |
| `preview.skipped.failed_check` | Couldn't be checked | |
| `preview.category` | Type: Marketing | |
| `preview.cost` | Estimated cost: about ₹{inr} | |
| `preview.costUsd` | Estimated cost: about US${usd} | |
| `preview.costNote` | Meta's price for Marketing messages to these numbers. The bill can differ slightly. | |
| `preview.creditsOk` | Your credits cover this. | |
| `preview.creditsShort` | Not enough credits for this. Ask your Ally contact to add credits. | |
| `preview.overLimit` | {n} go out tomorrow: this number can start {limit} conversations a day for now, and WhatsApp raises it as you send. | |
| `preview.templateProblem.not_chosen` | Choose a template first. | |
| `preview.templateProblem.not_approved` | The template isn't approved by Meta. | |
| `preview.templateProblem.not_marketing` | Campaigns need a Marketing template. | |
| `preview.test` | Send a test to my number (+{code} ••••{last4}) | |
| `preview.testing` | Sending a test… | |
| `preview.testSent` | Sent. Check your WhatsApp. | |
| `preview.testWaiting` | It will go when quiet hours end. | |
| `preview.testNotSent` | Not sent: {reason} | |
| `preview.noPhone` | To send yourself a test, add your phone number to your profile (your name, top right → Profile). | |
| `preview.when` | When | |
| `preview.now` | Now | |
| `preview.later` | At a time | |
| `preview.at` | Date and time | |
| `preview.zoneNote` | In the assistant's time zone ({zone}). | |
| `preview.send` | Send to {n} people | |
| `preview.sendOne` | Send to 1 person | |
| `preview.schedule` | Schedule for {n} people | |
| `preview.sending` | Sending… | |
| `preview.sendFailed` | Couldn't send. Try again. | |
| `preview.back` | Back to the message | |
| `results.title` | Results | |
| `results.sent` | Sent | |
| `results.delivered` | Delivered | |
| `results.read` | Read | |
| `results.replied` | Replied | |
| `results.optedOut` | Opted out | |
| `results.failed` | Failed | |
| `results.waiting` | Waiting | |
| `results.skipped` | Not sent | |
| `results.failedTitle` | Why some failed | |
| `results.peopleTitle` | Each person | |
| `results.state.queued` | Waiting | |
| `results.state.sent` | Sent | |
| `results.state.delivered` | Delivered | |
| `results.state.read` | Read | |
| `results.state.failed` | Failed | |
| `results.state.skipped` | Not sent | |
| `results.number` | •••• {last4} | |
| `results.resend` | Send again to people who didn't read it | |
| `results.resendNote` | Makes a new draft for the {n} who haven't read it yet. | |
| `results.pause` | Pause | |
| `results.resume` | Resume | |
| `results.cancel` | Stop for good | |
| `results.cancelConfirm` | Stop this campaign? People who haven't got it yet won't. | |
| `results.loadFailed` | Couldn't load the results. | |
| `results.scheduledFor` | Goes out {when}. | |
| `noNumber` | Connect a WhatsApp number first (Share → Link, QR and bubble). Campaigns go from the assistant's number. | |
| `invite.label` | Add their email or phone | |
| `invite.placeholder` | name@example.com or Rohan 98111 12222, one per line or separated by commas | |
| `invite.hint` | People added by email get a code by email. People added by phone sign in with one WhatsApp message. | |
| `invite.invalid` | "{value}" doesn't look like an email or a phone number. | |
| `invite.phoneKind` | Phone · signs in with WhatsApp | |
| `invite.whatsappNote` | People added by phone tap Continue with WhatsApp on the chat page and send the ready message. Nothing is sent by Ally. | |
| `invite.shareInvite` | Share invite on WhatsApp | |
| `invite.copyLink` | Copy link | |
| `invite.copied` | Copied | |
| `invite.message` | Hi {name}, you can now chat with {assistant}: {link} ("Hi, …" without a name) | |

## 5. Refusals the dashboard shows (from the server)

| errorCode | Text | Status |
|---|---|---|
| `name_required` | Give the campaign a name. | |
| `bad_time` | Choose a date and time. | |
| `no_account_phone` | Add your phone number to your account to send yourself a test. | |
| `no_whatsapp_number` | This assistant has no WhatsApp number connected. | |
| `time_passed` | That time has passed. Choose a later one, or send now. | |
| `not_sent` | Only a campaign that has been sent can be sent again. | |
| `campaign_not_found` | Campaign not found. | |
| `not_draft` | Only a draft can be changed. This campaign has already started. | |
| `description_required` | Say what the campaign should tell people, and who to. | |
| `drafting_unavailable` | Drafting isn’t available right now. Build the campaign yourself. | |
| `template_not_marketing` | Campaigns need a Marketing template approved by WhatsApp. | |
| `template_not_approved` | Choose a template WhatsApp has approved. | |
| `template_not_chosen` | Choose a template. | |
| `details_missing` | Fill in every detail of the template ({{1}}, {{2}}). | |
| `not_paused / not_running` | The campaign has changed. Refresh to see where it is. | |

## 6. The chat page: Continue with WhatsApp (en and hi)

| Key | Lang | Text | Status |
|---|---|---|---|
| `access.whatsappContinue` | en | Continue with WhatsApp | |
| `access.whatsappContinue` | hi | WhatsApp से आगे बढ़ें | |
| `access.whatsappOr` | en | Or use your email | |
| `access.whatsappOr` | hi | या अपना ईमेल इस्तेमाल करें | |
| `access.whatsappTitle` | en | Send the message in WhatsApp | |
| `access.whatsappTitle` | hi | WhatsApp में संदेश भेजें | |
| `access.whatsappHelp` | en | WhatsApp opens with a message ready. Press send, then come back. This page moves on by itself. | |
| `access.whatsappHelp` | hi | WhatsApp एक तैयार संदेश के साथ खुलेगा। भेजें दबाएँ, फिर यहाँ वापस आएँ। यह पेज अपने-आप आगे बढ़ जाएगा। | |
| `access.whatsappOpen` | en | Open WhatsApp | |
| `access.whatsappOpen` | hi | WhatsApp खोलें | |
| `access.whatsappWaiting` | en | Waiting for your message… | |
| `access.whatsappWaiting` | hi | आपके संदेश का इंतज़ार है… | |
| `access.whatsappExpired` | en | That took too long. Tap Continue with WhatsApp again. | |
| `access.whatsappExpired` | hi | बहुत देर हो गई। फिर से WhatsApp से आगे बढ़ें दबाएँ। | |
| `access.whatsappUseEmail` | en | Use email instead | |
| `access.whatsappUseEmail` | hi | इसके बजाय ईमेल इस्तेमाल करें | |
| `access.youreIn` | en | You're in, {name} | |
| `access.youreIn` | hi | आप अंदर हैं, {name} | |
| `access.youreInNoName` | en | You're in | |
| `access.youreInNoName` | hi | आप अंदर हैं | |
| `access.chatOnWhatsApp` | en | Chat on WhatsApp instead | |
| `access.chatOnWhatsApp` | hi | इसके बजाय WhatsApp पर चैट करें | |

## Questions

1. **Hindi on WhatsApp.** The two sign-in replies (section 1) are English only. The person's language isn't known at that point. Send both languages in one message, or keep English?
2. **The rupee rate.** The cost line needs `WHATSAPP_INR_PER_USD` (or the `whatsapp_inr_per_usd` global setting). Until one is set, the preview shows dollars. What rate should production start with?
