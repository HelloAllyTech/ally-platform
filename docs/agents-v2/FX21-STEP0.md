# FX21 Step 0: what FX20 actually merged

Checked 22 Dec 2026 against `origin/master` at `eb53bde43d`.

## FX20 branches and PRs

| PR / branch | State | Not on master |
|---|---|---|
| #716 (`fix/agents-v2-fx20-part1`) | squash-merged | nothing: `git log origin/master..` is empty in content |
| #726 (`fix/agents-v2-fx20`, head `1bedf21154`) | squash-merged | nothing: the merged head is the branch tip |
| any `fx20b` or other FX20 branch | none exists | none |

**Conclusion:** FX20 left nothing on a branch. Every missing item below was **never built**. AF-ROADMAP promised them for FX20, but `chunk-fx20.md` never asked for them.

## Missing items

| Item | Status | Where FX21 builds it |
|---|---|---|
| Good Bots switches on by default | never built | cause in Part 2 (chunk-fx21 §2) |
| `whatsapp_bot.enabled` on in a fresh database | never built | Part 2 |
| `npm run launch:check` | never built | Part 2 |
| `LAUNCH-MESH.md`, plus a mesh section in `LAUNCH-CHECKLIST.md` | never built | Part 2 |
| gpt-4o-mini replacement (H3) | never picked. `RETIREMENT_WAIVERS` in `ally-be/src/llm/constants/model-retirement.constants.ts` lapses 7 Jan 2027; the model is retired 14 Jan 2027 | **Stop 5**: you choose the model |
| Marathi and Kannada safety texts | drafts only, in `TEXTS-FX20.md` §A2. They are in `PENDING_SAFETY_LANGUAGES`, so the bot falls back to English | **Stop 4**: `TEXTS-FX21.md` for native-speaker sign-off |

## Decisions for you (not decided here)

- **TA-20:** memory is off by default. Keep that, or turn it on for some bot types?
- **TA-32:** retention defaults to 365 days when left blank. Keep that, or make it shorter?
- **T20-3:** should "passes without the fallback" be a gate for routes near safety? The bench is re-run once an OpenRouter key is in this sandbox's `.env`.
- **Stop 3 (from H2):** what custom logins should become.
  - **A:** move them to ASSISTANT_OWNER. They lose `system:access` and every route outside Assistants. This reverses decision #493.
  - **B:** keep PLATFORM_ADMIN, relying on the new restriction-aware staff rule.

  H2 already closes TA-2 under either choice. A dry run of the migration comes before anything runs.
