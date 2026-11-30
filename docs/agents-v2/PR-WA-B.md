## WA-B: WhatsApp outbound foundation

Ally can now message people first on WhatsApp, safely: approved Meta templates, contacts with consent you can show, one send engine that checks the right to send at the moment of sending, and three first uses (booking confirmation, the reminder the day before, callback follow-up), each off until an owner turns it on. Brief: `docs/agents-v2/chunk-wa-b.md`. Notes: `docs/agents-v2/CHUNK-WA-B-NOTES.md`. Texts: `docs/agents-v2/TEXTS-WA-B.md` (approved 30 Nov; Hindi and Hinglish still need a native speaker's check).

**WA-C builds on `ally-be/src/whatsapp/outbound/outbound.types.ts`.** It has only changed additively since its first commit.

**Deploy order:**
1. ally-be: three migrations, all additive. The kill switch `ASSISTANT_OUTBOUND_ENABLED` is on by default, but nothing is sent until an owner turns on a first use.
2. Then ally-web.
3. In Meta: the app subscribed to `message_template_status_update` (Stage 0); the payment method; the six templates approved.

### What owners see (Share → three tabs)
- **Link, QR and bubble**: everything the section showed before.
- **WhatsApp templates**:
  - The number's templates with Meta's status, and a rejection's reason.
  - "Get from Meta" brings in the six made by hand.
  - Write, edit and send for approval, with an example and a fill per `{{n}}`. Meta's rules are checked first, in plain words.
  - Health assistants can't fill in what an appointment is for.
- **Automatic messages**: the three switches (off by default) and quiet hours (9 pm to 8 am by default). Recent sends show why any wasn't sent.
- **WhatsApp contacts**:
  - Search and filters by tag and by what people agreed to. Numbers show only their last 4 digits.
  - Each contact's name, tags, details, consent per purpose, and history.
  - Record an opt-in in the owner's words.
  - CSV import with column mapping, bad rows by line, and a required statement of how people agreed.

### What people get
- **A booking confirmation**: free text inside the 24-hour window, `booking_confirmed` outside it. Not repeated after a booking made in that same chat.
- **A reminder the day before**, from 10 am in the assistant's time zone, with Confirm, Change and Cancel.
  - Confirm marks the booking confirmed.
  - Change and Cancel open BT1's card, so nothing changes without a yes.
- **A follow-up** when a callback request is still open 2 hours after the time they asked for.
- **STOP in Hindi and Hinglish** too ("band karo", "मैसेज बंद करो"), as the whole message. The crisis keyword check runs first: a STOP phrase that is also a crisis keyword opts them out but gets the crisis reply.
- **A typed "cancel"** ("radd karo", "रद्द करें"…) cancels their booking through BT1's card when they have one coming up, or had a reminder or confirmation in the last 48 hours. Otherwise it opts out, like STOP.

### Safety: no message without the right to send it
Checked at send time, in order, each skip recorded with its reason:
1. the entry still stands;
2. a WhatsApp contact;
3. not blocked;
4. not opted out;
5. opted in for the purpose (a booking counts for messages about that booking only);
6. **not flagged at risk in the last 24 hours**;
7. the 24-hour window (outside it, an **approved** template);
8. quiet hours;
9. credits;
10. the number's daily limit.

Other rules:
- Reminders say only the time and place.
- **A retry never sends twice**: one row per idempotency key, claimed with a lease. Only Meta's transient answers are retried. A send Meta didn't answer is marked "may not have been sent" and never repeated.
- A reminder's "Cancel" is never read as STOP. A template's own "Stop" button still opts out.
- START opts back in to nothing by itself.

### Tests
- **ally-be.**
  - 90 WA-B unit and Postgres specs: the engine's every skip, quiet hours across midnight, at risk at 23 h and 25 h, the daily limit, idempotency, retries, uncertain sends, templates against recorded webhooks, CSV with bad rows, the ledger, segments, the reminder job in two time zones, moved and cancelled bookings, and taps.
  - STOP in English, Hindi and Hinglish; words that read as distress aren't STOP; the crisis check before STOP; a typed "cancel" with and without a booking (unit and Postgres).
  - The route walk and staff matrix (460).
  - The AppModule dependency check.
  - `nest build`.
  - After the rebase: the full suite (1,463 suites, 21,702 tests, 0 failed) and lint (0 errors).
  - Related tests on every commit.
- **ally-web.** The Assistant home suites, 10 new tests, the shared-components ratchet, typecheck and lint.
- Postgres specs ran on a separate `ally_wab` database. They need `TZ=UTC`: ally-be assumes UTC, as the containers do.
- **Known failures, not from this branch:** four existing Postgres suites, which fail the same way on master (listed in the notes).
- **Not run yet:**
  - Playwright for the two tabs, and the live-stack checks (both waiting for the local stack).
  - The live gate, a reminder reaching Person B's phone the day before, outside 24 hours, once (waiting for the payment method and approved templates).

Manual: proposal 0411c63f-3726-4c36-a90a-5b7c601a1ec4
Manual: proposal 3d51f151-a9ce-4eb2-ab1c-5df01879f171
Manual: proposal 80c195da-89b9-4fab-a7c0-0364d023a184

🤖 Generated with [Claude Code](https://claude.com/claude-code)
