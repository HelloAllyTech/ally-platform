# PR RX1 family G: privacy (ID masking, sign-out, no ID requests)

Part 2, family G of RX1 (the family D-F-G-K findings file, on the family A branch, PR #614). Each fix started with a test that failed on master.

## What changes

### G1. ID numbers are masked where they're stored
- `chatbot/privacy/identity-mask.ts`: `maskIdentityNumbers` masks Aadhaar, PAN, passport and voter ID numbers, and dates of birth (a date after "DOB", "born" or "janm", or a full date 10 or more years ago). It runs in `ConversationService.appendMessage` on every pack. Phones and emails are kept, because callbacks, bookings and crisis follow-up need them.
- **The order bug is fixed.** A phone number with India's code (`919822012345`, `+91 98220 12345`) is now recognised as a phone before any ID pattern runs. Before, the staff quote showed `[id number]`. An unspaced Aadhaar number starting "91" then 6–9 also reads as a phone; the two can't be told apart.
- **Staff quotes** (`maskForStaff`, used by Home and the Scorecard) now also hide the person's name. The name comes from the contact's `display_name`.
- **The Inbox list preview** and "other chats" preview hide phones and emails. The thread itself is unchanged, because staff reply to the person.
- **Backfill (condition 7).** `npm run backfill:identity-masks` masks older rows. With no options it is a dry run that prints counts only and writes nothing. `--apply --backup <table>` first copies each changed row's original text to `<table>`, then masks it, one transaction per 500 rows. The dry run on my own database (`ally_rx1`, no data) printed 0 of 0.
  - **Stop for your OK before `--apply` anywhere.** Run the dry run, send the counts, and take a database snapshot first. Drop the backup table once the result has been checked: it holds the original numbers.

### G2. Signing out of the chat page
- `POST /api/v1/public/bots/:slug/sign-out` clears both visitor cookies (page and widget, each with its own attributes). It also revokes the token in Redis until it would have expired (`bp:revoked:<jti>`). The conversation stays on the server. The response is the same with or without a visitor.
- On the chat page, "Sign out" appears beside "Signed in as …". It clears the screen and this tab's unsent messages, then returns to the start screen, even if the request fails.
- **Decision 8: "Sign people out when they close the page"** (Share → On a shared phone). The cookie becomes a session cookie, with no `maxAge`, and the `ses` claim keeps it that way when the token is re-signed.
  - Default: on for a Mental health pack bot, off otherwise. The owner's choice wins either way.
  - Stored as `chatbot_pages.settings.signOutOnClose` (a home field).
- **Not built:** the report's extra "Leave and clear this chat" button on the Mental health crisis screen. Sign out and sign-out-on-close cover the shared-phone case. Say if you want it too.

### G3. No bot asks for an ID number in chat
- New base rule `base.no-id-numbers` (`pack-rules.ts`), always on: "Never ask the person to type an ID number (Aadhaar, PAN, passport, voter ID, bank or card number) in this chat. Tell them which document to bring or show at the office."
- **ally-ai reply check** (`check/safety.py` `enforce_no_id_requests`). It runs on every reply, on every pack, and removes any sentence asking for an ID, bank or card number. A reply left empty becomes a decline. Sentences that only name the document ("bring your Aadhaar card") or say not to type it are kept. Latin script, Hinglish and Devanagari are covered.
- **The golden file was re-recorded on purpose** (`pack-rules.golden.json`): the new base line is the only change, and the file's note says so.

## Needs your approval
- **Copy for owners and visitors** (in `ONBOARDING-COPY.md` §33, marked "needs approval"):
  - "On a shared phone"
  - "Sign people out when they close the page", and its hint
  - "Sign out"
  - Hindi "साइन आउट करें" (needs a Hindi reader)
- **The new base rule's name and description:** "Doesn't ask for ID numbers"; "Never asks someone to type an Aadhaar, PAN, passport, voter ID, bank or card number in the chat. It tells them which document to bring instead."
- **The new base line reaches every bot's prompt.** I couldn't run the answer suites with model calls in this pass. Please run them before merging; a regression there is a gate.

## Before and after
| | Before (master 71fb6b9ed) | After |
|---|---|---|
| Aadhaar typed in chat, as stored | kept in `chatbot_messages.text` | `[id number]` |
| `919822012345` in a staff quote | `[id number]` | `[phone]` |
| Name in a Scorecard quote | shown | `[name]` |
| Chat page sign-out | none (7-day httpOnly cookie) | Sign out; token revoked |
| Mental health page cookie | 7 days | ends when the browser closes (owner can change it) |
| Reply "Please share your Aadhaar number" | sent | sentence removed; decline if nothing is left |
| New tests | none | 16 (identity-mask), 3 pg (backfill), 4 visitor, 4 public service, 2 home field, 1 web sign-out, 2 web switch, 17 ally-ai |
| ally-be jest (bot-draft, chatbot, assistant-copilot) | passing | 5542 passed, 0 failed |
| ally-web bot page + AssistantHome | passing | 123 + 1467 passed |
| ally-ai agent_runtime + knowledge_agent | passing | 939 passed |

## How to test
- **Masking:** on a bot, send "my aadhaar is 4521 8890 1234, call 9822012345". The Inbox shows `[id number]` with the phone kept. The Scorecard quote shows `[phone]`.
- **Sign out:** on an invite-only page, sign in and send a message. Click Sign out: the start screen shows and there are no messages. Then replay the old cookie with curl: it gets a fresh visitor.
- **Sign out on close:** on a Mental health bot, the `ally_bp_*` cookie has no Expires. Turn the switch off in Share: after the next session call the cookie has a 7-day Expires.

Manual: proposal ae67a3b1-0b35-410a-a273-ad258b411d83
