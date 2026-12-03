# WA-G part 1: one WhatsApp provider per number, and Gupshup behind it

Brief: `docs/agents-v2/chunk-wa-g.md`. Step 0 findings (approved 3 Dec): `docs/agents-v2/WA-G-FINDINGS.md`. How it works, the code map and how to test: `docs/agents-v2/CHUNK-WA-G-NOTES.md`.

This is the backend part that needs no live Gupshup account. **The guided setup screens aren't in it.** Their clickable mock (`docs/agents-v2/wa-g/mock/setup.html`, screenshots at 1440 and 390) and every new text (`docs/agents-v2/TEXTS-WA-G.md`, drafts) wait for approval first.

## What changes

- **Each number has its own provider.** `WHATSAPP_PROVIDER` is now a router that sends each call to Meta or Gupshup by the number's own credentials.
  - A number with no provider set goes to Meta with exactly the same arguments as before: every Meta number and the env platform number.
  - A spec walks every method of the interface to prove it, and Meta's own provider specs pass unchanged.
- **The Gupshup provider.**
  - v3 passthrough sends (text, interactive, media, template), built by the same functions as Meta's, so the JSON is identical.
  - Gupshup's own template API, using the paginated list, not the one that ends on 14 Dec 2026.
  - Media download (by the event's file URL, `gupshup.io` only) and upload.
  - Failures keep WA-B's rules: 5xx and 429 retry, other 4xx fail, **a timeout is uncertain and never sent again**.
- **The Gupshup webhook,** `POST /api/v1/webhook/whatsapp/gupshup/:webhookKey`.
  - Three checks: the per-number URL, a secret header we set on the subscription, and the app id in the body.
  - Gupshup's message id (`gs_id`) is put where the existing code reads a status's id, so WA-A's ticks, CR1's pricing, WA-B's template statuses and WA-C's quality pause work unchanged.
  - Messages go into the same queue as Meta's.
- **`wa_number_setups`** (migration `1992800000000-WhatsAppNumberProvider`, additive): the guided setup's state and its six-step checklist, with the Gupshup route end to end in `WaSetupService`. No HTTP routes yet: they come with the screens.
- **One client for Gupshup's partner API:** token, create app, sign-up link, v3 subscription, app token, account details, business-scoped IDs, wallet.
- **`ASSISTANT_GUPSHUP_SETUP_ENABLED`**, off unless set to `true`. Until Gupshup approves Ally's Solution ID, no Gupshup setup can start.

## What stays the same

- Meta numbers.
- The three existing webhook routes and their signature check.
- The env platform number.
- Manual numbers.
- Every WA-A, WA-B and WA-C rule.
- Crisis handling, opt-out and access control.

## Tests

- New unit specs: router 56, Gupshup provider 31, partner client 15, webhook normaliser 18, Gupshup webhook route 23, setup checklist 13, number service 8, failure lines 4, inbound media 1 more.
- New Postgres specs, on a scratch database the specs build themselves (`ally_wag`, localhost:5479, Homebrew Postgres 16, off Docker): setup 21, templates on both routes 5.
- The WhatsApp, billing, staff access and AppModule suites: 57 suites, 1,158 tests passed.
- Full ally-be suite as CI runs it (`npm test -- --forceExit --detectOpenHandles`): 1,515 suites, 22,840 tests passed, 0 failed (40 Postgres suites skip without a database, as in CI).
- `tsc --noEmit` clean; ESLint clean on every changed file.

## Still untested live

Nothing here has called Gupshup or Meta. Every payload is recorded from Gupshup's documentation with made-up ids. Once Ally's partner account is open (it waits on Meta's App Review and Gupshup's approval of the Solution ID):

1. **The send id.** The first send's id must equal the `gs_id` on its statuses. The ticks, the costs and the campaign results depend on it.
2. **The setup:**
   - "Connect with Meta" on a test number: create app, app token **before go-live**, v3 subscription with our header (check Gupshup's `set-callback` reaches us with the header), the sign-up link.
   - Go-live event → the checklist.
   - The first message connects the number and is answered.
3. **Sending and receiving:** a text and an interactive reply in the window; a template outside it; a voice note in (its file URL, with and without the app token) and transcribed; a PDF out by link.
4. **Templates:** list, create and edit through Gupshup, and Meta's status webhook arriving through Gupshup.
5. **Statuses:** sent, delivered, read and a real failure, under the right message. A Gupshup-only failure's code and wording.
6. **The subscription's `modes` format** (comma-separated is assumed) and that `OTHERS` brings `user_preferences`.
7. **Disconnect** removes the subscription, and Gupshup's later calls get a 403.
8. **Business-scoped IDs** switched on for a live app, and `from_user_id` arriving.
9. **Migration** on Postgres 14 (the Docker stack and production): plain additive DDL, run here on 16.

## Before merging

- Mock and texts approved, and the setup screens built (the next part of this branch), or this part merged alone with the setting off. Shehbaz decides.
- The product manual: see the line below. Nothing a person sees changes until the setup screens ship.

Manual: none — no screen, label or route a person sees changes in this part; the Gupshup setup is off and has no screens yet.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
