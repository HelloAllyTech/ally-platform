# WA-G: guided WhatsApp setup, one provider per number, and Gupshup behind it

- **Brief:** `docs/agents-v2/chunk-wa-g.md`.
- **Step 0 findings** (approved 3 Dec): `docs/agents-v2/WA-G-FINDINGS.md`.
- **Texts** (approved 3 Dec with six changes): `docs/agents-v2/TEXTS-WA-G.md`.
- **The approved mock:** `docs/agents-v2/wa-g/mock/setup.html`.
- **Shots of the built screens** at 1440 and 390, light and dark: `docs/agents-v2/wa-g/screens/`.
- **How it works, the code map and how to test:** `docs/agents-v2/CHUNK-WA-G-NOTES.md`.

## What changes

**For owners: the guided setup.** Share → On WhatsApp → "Connect a WhatsApp number" opens it, in place of the classic Meta form.
- **One question per screen:**
  1. Does the number already use WhatsApp? The WhatsApp Business app answer explains keeping the app: version 2.24.17 or later, open it every 13 days, no green tick.
  2. How to connect: Ally through Gupshup, your own Meta app, or "Ask Ally to do it for me".
- **A live checklist** with honest times, a Test it step, and "It's connected" with the wa.me link and QR code.
- **Every screen is saved on the server.** Leaving and coming back carries on there ("Continue setting up").
- **The Gupshup route shows "Not open yet"** and can't be chosen until `ASSISTANT_GUPSHUP_SETUP_ENABLED` is on (it is off by default, until Gupshup approves Ally's Solution ID). Until then "Ask Ally to do it for me" comes first.
- **"Ask Ally" tells the team on Slack.** The message names the assistant and the call time, never the number.

**For Ally admins (brief §3).** Assistants admin → Channels & numbers gains:
- "WhatsApp setups": every setup with its route, the step it waits on and since when, what "Ask Ally" sent, and Gupshup's last error;
- the Gupshup wallet balance, read on demand;
- each number's provider (Meta or Gupshup).

**Behind it:**
- **One provider per number.** `WHATSAPP_PROVIDER` is a router that picks Meta or Gupshup by the number's own credentials. Meta numbers and the env platform number reach Meta with exactly the same arguments as before; a spec walks every method of the interface.
- **The Gupshup provider:**
  - v3 passthrough sends, built by the same functions as Meta's, so the JSON is identical;
  - Gupshup's template API, using the paginated list;
  - media download and upload;
  - WA-B's failure rules: **a timeout is uncertain and never sent again**.
- **The Gupshup webhook:**
  - three checks: the per-number URL, the secret header and the app id;
  - Gupshup's message id (`gs_id`) is put where WA-A, CR1, WA-B and WA-C read a status's id;
  - messages go into the same queue as Meta's;
  - a setup's first message connects its number.
- **`wa_number_setups`**, with its six-step checklist. Migration `1992800000000-WhatsAppNumberProvider`, additive.
- **One client for Gupshup's partner API.**

## What stays the same

- Meta numbers.
- The three existing webhook routes and their signature check.
- The env platform number.
- Manual numbers: the classic flow stays for "Finish" on one still waiting for Meta's webhook.
- Every WA-A, WA-B and WA-C rule.
- Crisis handling, opt-out and access control.

## Tests

- **Playwright** (`e2e/waSetup.e2e.ts`): **68 passed** at 1440 and 390. That covers:
  - every screen in light and dark, resumed from the server, with axe clean;
  - question 1 with no Skip;
  - Gupshup closed;
  - Ask Ally (the team line once);
  - payment never Done before the number is connected;
  - the own app, including Meta's refusal;
  - Connect with Meta, including Gupshup failing;
  - leaving and coming back;
  - reduced motion.

  Run on a dev server of my own (:8096, live reload off), never the Docker admin's :8081. Review shots only; no baselines compared (those are made in the Playwright Docker image).
- **Web:** 53 test files, 1,389 passed (AssistantHome, WhatsAppBot, AssistantsAdmin); admin typecheck; ESLint and Prettier clean.
- **ally-be:** the WhatsApp, billing, staff access and AppModule suites, 57 suites, 1,168 passed. Postgres specs on a scratch database (`ally_wag`, Homebrew Postgres 16 on :5479, off Docker), 47 passed. `tsc` and ESLint clean.
- **The full ally-be suite as CI runs it** (part 1): 1,515 suites, 22,840 passed, 0 failed.

### Existing tests changed, and why

- **The custom-login snapshot** gains the two staff routes (`GET v1/whatsapp/setups`, `GET v1/whatsapp/setups/wallet/:numberId`). That snapshot exists so new reachable routes show up in review. Both routes also check platform admin in the service.
- **The staff access matrix** gains `GET v1/chatbots/:id/whatsapp/setup` as `setup`, as its guard test requires.
- **`shared-store.pg.ts`** also accepts a scratch database ending in `_wag`.

## Found along the way

- **Dark mode on the assistant home:** axe reports colour contrast on the classic outlined buttons behind the sheet. This isn't from WA-G and is worth a ticket. The dark runs check the setup alone.

## Still untested live

Nothing here has called Gupshup or Meta. Once Ally's partner account is open (after Meta's App Review and Gupshup's approval):

1. **The send id.** A send's id must equal its statuses' `gs_id`. Ticks, costs and campaign results depend on it.
2. **The setup through Gupshup**, on a test number:
   - create app; app token **before go-live**; v3 subscription with our header (check `set-callback` arrives with it); the sign-up link opening in the new window;
   - go-live → the checklist;
   - the first message connects the number and is answered.
3. **The own-app route** against a real Meta app: details checked, webhook verified, a first message ticks Test it.
4. **"Ask Ally" Slack message** on production's channel.
5. **Sending and receiving through Gupshup:** text, interactive, a template outside the window, a voice note in (its file URL), a PDF out.
6. **Templates through Gupshup**, and Meta's status webhook arriving through Gupshup.
7. **Statuses** under the right message; a Gupshup-only failure's wording.
8. **The subscription's `modes` format**, and `OTHERS` bringing `user_preferences`.
9. **Disconnect** removes the subscription; later calls get a 403.
10. **Business-scoped IDs** switched on for a live app.
11. **The wallet balance** in Channels & numbers.
12. **The migration on Postgres 14** (the stack and production); run here on 16.

## Before the first live Gupshup number

- **A switch to pause Gupshup sends.** Not built (Shehbaz, 3 Dec), but needed before the first live Gupshup number: a rule in WA-B's send engine that holds a Gupshup number's sends queued (as `ASSISTANT_OUTBOUND_ENABLED` does for all outbound), and the same for replies.
- **Turn on `ASSISTANT_GUPSHUP_SETUP_ENABLED`** and set the `GUPSHUP_*` settings, only once Gupshup approves Ally's Solution ID.
- **Who pays Gupshup's fee.** The approved text says payment is "Included through Ally" on that route.

Manual: proposal 1ecffb1e-0aca-4fe4-baf5-cbb01fcdce20

🤖 Generated with [Claude Code](https://claude.com/claude-code)
