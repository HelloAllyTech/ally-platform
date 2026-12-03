# WA-G: new fixed texts, for approval

Every fixed text WA-G adds, in one place (brief stop 3). **Drafts: not yet approved.** The tables are generated from the code, so they match it word for word:

- `docs/agents-v2/wa-g/mock/setup.html` (the `T` object): the guided setup's screens. When the screens are built, the same keys move to `ally-web/.../AssistantHome/copy/waG.ts`. <!-- docs-path-lint: planned -->
- `ally-be/src/whatsapp/wa-g-copy.ts`: the one new backend line (a failed send's reason in the Inbox).

English only: the setup is in the admin dashboard, which is English. Nothing here is sent to people on WhatsApp.

Words in `{braces}` are filled in: `{number}` the number being connected, `{detail}` Meta's own reason, `{n}`/`{total}` the step.

Not here: Meta's and WA-A's failure reasons (unchanged), WA-B's template screen ("Get from Meta" → "Get from WhatsApp" is proposed in WA-G-FINDINGS §4 but not changed yet), and the Ally-admin view (brief §3, after the mock is approved).

Please check especially:
- **Q2 when Gupshup isn't open yet** (`q2.options.gupshup.closed`): "waits on Meta approving Ally", in plain words, and "Ask Ally to do it for me" first in the list.
- **The honest times** (`start.honest` and `checklist.steps.*.time`).
- **Coexistence** (`q1.options.business_app.more`): what someone keeping the WhatsApp Business app gives up.
- **Payment** (`checklist.reasons.through_ally`): this says Ally pays for messages an organisation starts on the Gupshup route. That's still your open decision (WA-G-FINDINGS §2, item 6); change it if Ally will bill it on.

## 1. On every screen

| Key | Text | Status |
|---|---|---|
| `common.saved` | Saved. You can leave and come back. | Draft |
| `common.back` | Back | Draft |
| `common.skip` | Skip | Draft |
| `common.next` | Next | Draft |
| `common.stepOf` | Step {n} of {total} | Draft |

## 2. Share → WhatsApp, before starting

| Key | Text | Status |
|---|---|---|
| `start.eyebrow` | WhatsApp | Draft |
| `start.title` | Answer people on WhatsApp | Draft |
| `start.body` | Connect your organisation's WhatsApp number, and this assistant answers the people who message it. | Draft |
| `start.honest` | Most of the time is Meta checking your business and name: plan on 1 to 3 days, mostly waiting. You can leave at any point; we keep your place and email you when something needs you. | Draft |
| `start.action` | Start | Draft |

## 3. Question 1: the number

| Key | Text | Status |
|---|---|---|
| `q1.eyebrow` | Your number | Draft |
| `q1.title` | Do you already use this number on WhatsApp? | Draft |
| `q1.sub` | The number people will message. Choose the closest. | Draft |
| `q1.options.business_app.title` | Yes, in the WhatsApp Business app | Draft |
| `q1.options.business_app.body` | You can keep using the app on your phone. You and the assistant both see the chats. | Draft |
| `q1.options.business_app.more[1]` | The app must be up to date and the account at least 3 months old. | Draft |
| `q1.options.business_app.more[2]` | Afterwards the profile photo can't be changed, and the number can't get a green tick. | Draft |
| `q1.options.business_app.more[3]` | Meta decides which numbers can do this. If yours can't, we'll tell you, and you can move it across fully instead. | Draft |
| `q1.options.personal_app.title` | Yes, in the ordinary WhatsApp app | Draft |
| `q1.options.personal_app.body` | The number has to leave WhatsApp on that phone first. Its chats won't move across. | Draft |
| `q1.options.personal_app.more[1]` | On the phone: WhatsApp → Settings → Account → Delete my account. Then come back here. | Draft |
| `q1.options.personal_app.more[2]` | If you would rather keep it, use a different number for the assistant. | Draft |
| `q1.options.new_number.title` | No, it isn't on WhatsApp yet | Draft |
| `q1.options.new_number.body` | The simplest. Keep the phone nearby: Meta sends a code to it by text or call. | Draft |
| `q1.options.no_number.title` | I don't have a number for this yet | Draft |
| `q1.options.no_number.body` | Get a SIM or landline that can receive a text or a call, then come back. We keep your place. | Draft |

## 4. Question 2: how to connect

| Key | Text | Status |
|---|---|---|
| `q2.eyebrow` | How to connect | Draft |
| `q2.title` | How would you like to connect? | Draft |
| `q2.sub` | All three end in the same place. Pick the one that suits you. | Draft |
| `q2.recommended` | Recommended | Draft |
| `q2.notOpen` | Not open yet | Draft |
| `q2.options.gupshup.title` | Ally sets it up for me, through Gupshup | Draft |
| `q2.options.gupshup.body` | You sign in to Facebook in a new window and choose your business and number. Ally does the rest. Gupshup is the company that connects Ally to WhatsApp. | Draft |
| `q2.options.gupshup.closed` | This opens once Meta approves Ally as a WhatsApp partner. We've applied, and we'll tell you when it opens. Until then, Ally can do it for you. | Draft |
| `q2.options.meta_own_app.title` | I have my own Meta app | Draft |
| `q2.options.meta_own_app.body` | For organisations with a developer. You'll copy four details from Meta's developer site, one at a time. | Draft |
| `q2.options.ask_ally.title` | Ask Ally to do it for me | Draft |
| `q2.options.ask_ally.body` | Tell us your number and when to call. Someone from Ally sets it up with you, usually on one short call. | Draft |

## 5. Ally sets it up (Gupshup): Connect with Meta

| Key | Text | Status |
|---|---|---|
| `connect.eyebrow` | Ally sets it up | Draft |
| `connect.title` | Connect with Meta | Draft |
| `connect.sub` | A Facebook window opens. In it you will: | Draft |
| `connect.steps[1]` | Sign in to Facebook with the account that manages your organisation's business. | Draft |
| `connect.steps[2]` | Choose your business, or create one. | Draft |
| `connect.steps[3]` | Add your number and type the code Meta sends to it. | Draft |
| `connect.stay` | Keep this page open. When you finish there, come back: this page updates by itself. | Draft |
| `connect.action` | Connect with Meta | Draft |
| `connect.noFacebook` | I don't use Facebook | Draft |
| `connect.waiting` | Waiting for you to finish in the Facebook window… | Draft |
| `connect.reopen` | The window didn't open? Open it again | Draft |
| `connect.error` | We couldn't open Meta's sign-up just now. Ally has been told. Try again in a few minutes, or ask Ally to do it for you. | Draft |

## 6. I have my own Meta app

| Key | Text | Status |
|---|---|---|
| `ownApp.eyebrow` | Your own Meta app | Draft |
| `ownApp.fields.phoneNumberId.label` | Phone number ID | Draft |
| `ownApp.fields.phoneNumberId.where` | In Meta's developer site: your app → WhatsApp → API Setup. It's under the number, about 15 digits. It isn't the phone number itself. | Draft |
| `ownApp.fields.wabaId.label` | WhatsApp Business Account ID | Draft |
| `ownApp.fields.wabaId.where` | The same page, just above the phone number ID. | Draft |
| `ownApp.fields.accessToken.label` | Access token | Draft |
| `ownApp.fields.accessToken.where` | Business settings → Users → System users → Generate new token. Choose "Never" for when it expires, and tick whatsapp_business_messaging and whatsapp_business_management. A token from the API Setup page stops working after 24 hours. | Draft |
| `ownApp.fields.appSecret.label` | App secret | Draft |
| `ownApp.fields.appSecret.where` | Your app → App settings → Basic → App secret → Show. | Draft |
| `ownApp.check` | Check with Meta | Draft |
| `ownApp.checking` | Checking with Meta… | Draft |
| `ownApp.webhookTitle` | Last step in Meta: where to send messages | Draft |
| `ownApp.webhookSub` | In your app → WhatsApp → Configuration → Webhook, paste these two, then subscribe to "messages". | Draft |
| `ownApp.callbackUrl` | Callback URL | Draft |
| `ownApp.verifyToken` | Verify token | Draft |
| `ownApp.copy` | Copy | Draft |
| `ownApp.copied` | Copied | Draft |
| `ownApp.done` | I've done this | Draft |

## 7. Ask Ally to do it for me

| Key | Text | Status |
|---|---|---|
| `askAlly.eyebrow` | Ally does it for you | Draft |
| `askAlly.title` | Ask Ally to do it for you | Draft |
| `askAlly.number` | The number to connect | Draft |
| `askAlly.numberHint` | With the country code, like +91 98765 43210. | Draft |
| `askAlly.when` | When can we call you? | Draft |
| `askAlly.times[1]` | Morning | Draft |
| `askAlly.times[2]` | Afternoon | Draft |
| `askAlly.times[3]` | Evening | Draft |
| `askAlly.note` | Anything we should know? (optional) | Draft |
| `askAlly.nextTitle` | What happens next | Draft |
| `askAlly.next[1]` | Someone from Ally calls you, usually within one working day. | Draft |
| `askAlly.next[2]` | On the call we set it up together. You'll need the phone with this number nearby for a code. | Draft |
| `askAlly.next[3]` | Meta then checks your business and the name people see, which usually takes 1 to 3 days. This page shows each step as it happens. | Draft |
| `askAlly.action` | Send to Ally | Draft |
| `askAlly.sent` | Sent. We'll call you, usually within one working day. | Draft |

## 8. The live checklist

| Key | Text | Status |
|---|---|---|
| `checklist.eyebrow` | Connecting | Draft |
| `checklist.title` | Connecting {number} | Draft |
| `checklist.sub` | Here's where things are. You can close this page: we'll email you when something needs you. | Draft |
| `checklist.states.done` | Done | Draft |
| `checklist.states.waiting` | Waiting | Draft |
| `checklist.states.needs_you` | Needs you | Draft |
| `checklist.states.not_yet` | Not yet | Draft |
| `checklist.steps.business.label` | Business confirmed with Meta | Draft |
| `checklist.steps.business.time` | Can take 1 to 3 days | Draft |
| `checklist.steps.number.label` | Number added and verified | Draft |
| `checklist.steps.number.time` | A few minutes, once you've signed up | Draft |
| `checklist.steps.display_name.label` | Display name approved | Draft |
| `checklist.steps.display_name.time` | Usually 1 to 2 days | Draft |
| `checklist.steps.assistant.label` | Connected to this assistant | Draft |
| `checklist.steps.assistant.time` | As soon as your first message arrives | Draft |
| `checklist.steps.templates.label` | First message templates approved | Draft |
| `checklist.steps.templates.time` | Minutes to a day | Draft |
| `checklist.steps.payment.label` | Payment for messages you start | Draft |
| `checklist.steps.payment.time` | Only needed for reminders and campaigns | Draft |
| `checklist.reasons.sign_up` | Open "Connect with Meta" and finish signing up. | Draft |
| `checklist.reasons.meta_signup` | Waiting for you to finish in the Facebook window. | Draft |
| `checklist.reasons.meta_business` | Meta is checking your business details. | Draft |
| `checklist.reasons.business_rejected` | Meta couldn't confirm your business. Check that its name and address in Meta Business match your documents, then tell Ally. | Draft |
| `checklist.reasons.meta_display_name` | Meta hasn't approved the display name yet. This usually takes a day. We'll update this when it changes. | Draft |
| `checklist.reasons.display_name_rejected` | Meta didn't approve the display name ({detail}). Choose a name that matches your organisation's own name, and ask again. | Draft |
| `checklist.reasons.test_message` | Send a message to your number from your phone. | Draft |
| `checklist.reasons.templates_none` | Add a message template, so the assistant can send reminders. | Draft |
| `checklist.reasons.meta_templates` | Meta is reviewing your templates. Usually minutes, sometimes a day. | Draft |
| `checklist.reasons.template_rejected` | Meta rejected a template ({detail}). Change it in WhatsApp templates and send it again. | Draft |
| `checklist.reasons.through_ally` | Ally's WhatsApp account pays for these. Nothing to add. | Draft |
| `checklist.reasons.add_payment_method` | Add a payment method in Meta Business settings. | Draft |
| `checklist.reasons.own_app_details` | Enter your Meta app's details. | Draft |
| `checklist.reasons.ally_team` | The Ally team is on it. We'll call you, usually within one working day. | Draft |
| `checklist.reasons.gupshup_error` | We couldn't reach WhatsApp's partner just now. Ally has been told and will try again; you don't need to do anything. | Draft |
| `checklist.doIt.sign_up` | Connect with Meta | Draft |
| `checklist.doIt.test_message` | Test it | Draft |
| `checklist.doIt.templates_none` | Add a template | Draft |
| `checklist.doIt.template_rejected` | Open WhatsApp templates | Draft |
| `checklist.doIt.display_name_rejected` | Change the name | Draft |
| `checklist.doIt.own_app_details` | Enter the details | Draft |
| `checklist.doIt.add_payment_method` | Open Meta Business settings | Draft |
| `checklist.cancel` | Stop setting up | Draft |
| `checklist.cancelConfirm` | Stop setting up this number? Nothing is sent anywhere. You can start again whenever you like. | Draft |

## 9. Test it

| Key | Text | Status |
|---|---|---|
| `test.eyebrow` | Test it | Draft |
| `test.title` | Send a message to your number | Draft |
| `test.sub` | From your own phone, send any message to the number below. The assistant replies, and this step ticks. | Draft |
| `test.scan` | Or scan this with your phone to open the chat. | Draft |
| `test.waiting` | Waiting for your message… | Draft |
| `test.got` | Got it. Your message arrived and the assistant replied. | Draft |
| `test.notArriving` | Nothing after a few minutes? Check you sent it to {number}, not to the assistant's test page. | Draft |

## 10. It's connected

| Key | Text | Status |
|---|---|---|
| `done.eyebrow` | It's connected | Draft |
| `done.title` | It's connected | Draft |
| `done.sub` | People can message {number} on WhatsApp, and this assistant answers. | Draft |
| `done.link` | Chat link | Draft |
| `done.copyLink` | Copy link | Draft |
| `done.downloadQr` | Download QR code | Draft |
| `done.nameWaiting` | Still to come: Meta approving the name people see. Until then, chats show your number instead of the name. | Draft |
| `done.finish` | Back to Share | Draft |

## 11. When something goes wrong (by error code from ally-be)

| Key | Text | Status |
|---|---|---|
| `errors.setup_gupshup_off` | Connecting through Gupshup isn't open yet. Ask Ally to do it for you. | Draft |
| `errors.setup_gupshup_unavailable` | We couldn't open Meta's sign-up just now. Ally has been told. Try again in a few minutes, or ask Ally to do it for you. | Draft |
| `errors.setup_none` | This setup has ended. Start again from Share → WhatsApp. | Draft |

## 12. The Inbox: why a send failed (ally-be)

Shown on a message Gupshup refused before Meta saw it. Meta's codes keep WA-A's approved lines; this is read only when Meta's list has none.

| Constant | Text | Status |
|---|---|---|
| `GUPSHUP_FAILED_SEND_REASONS[4003]` | The message didn't match its approved template, so it wasn't sent. Contact Ally. | Draft |

## 13. Changes at approval

None yet.
