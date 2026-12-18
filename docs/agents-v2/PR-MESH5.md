# MESH5: the shelf, starter helpers, the part designer and shared model wisdom

Builders can add ready, tested parts from a shelf, save their own parts to reuse in their other bots, turn on four starter helpers, and ask the Copilot to design a part that is tested on their past chats before they add it. Ally staff see which model does best for each job and approve changes to Ally's default with evidence and a one-click roll back.

Everything ships **off**:
- `MESH_SHELF_ENABLED` turns on the shelf.
- The helpers also need `MESH_HELPERS_ENABLED` and the recipe.
- The designer also needs `MESH_DESIGNER_ENABLED` and the Copilot's model tools.
- Wisdom needs `MESH_WISDOM_ENABLED`.

The decisions are in `chunk-mesh5.md` §7 and Shehbaz's Step 0 answers (18 Dec).

## What changes

- **Part format and shelf** (`ally-be/src/shelf/`):
  - one stripped format for a list, a session, a rule or an exact-answers pack, with a validator;
  - official parts seeded from the templates, 3 hand-written cases per list;
  - `shelf_parts` with versions, uses and suggestions.
- **The add path:**
  - on a live bot a part waits in the working copy until Publish; on a draft bot it applies at once;
  - a name clash is refused, never merged;
  - official exact answers arrive empty, and the builder writes each one before Add.
- **Staff side:**
  - Defaults & library → Shelf: seed, sign off, take off;
  - Shelf suggestions: accept or decline with a note;
  - clinician sign-off needs the new `FeatureToggleKey.SHELF_CLINICAL_SIGNOFF`, held by nobody yet.
- **Builder side:**
  - "+ Add from shelf" in PL1's part list;
  - Save this part, and Suggest to Ally on the builder's own parts;
  - a helpers card on AI and cost.
- **Helpers:**
  - translator, tone polisher and summariser at chat end;
  - a fact-checker inside ally-ai's reply check.
  - None of them ever touches a crisis reply or an exact answer.
  - While a reply is being rewritten, the web shows a status line only, then the final reply; WhatsApp is unchanged.
  - Chat end is a hand-over, or 30 minutes after the last message, and adds "Note at chat end" in Inbox memory.
- **Designer:** one Copilot action tool, `design_part`.
  - Code judges every draft and refuses crisis text, safety rules, sending and outside calls, in en, hi and Hinglish.
  - The card's test runs on past chats with the part added; the builder pays, and sees the cost first.
  - Then the crisis suite runs in each of the bot's languages; Ally pays.
- **Wisdom** (`ally-be/src/llm/wisdom/`):
  - nightly scores only: counts and averages, never text and never which account;
  - the evidence rule: 500 judged replies from 5 accounts over 30 days before any real-use number shows;
  - proposals rest on Ally's own evidence, and public benchmarks are never enough alone;
  - staff approve, reject, snooze or roll back in Models & routing → Proposals;
  - every change of Ally's default per job leaves a history row;
  - per-model bench routes: crisis and safety keep their own model, and ally-ai gets the new `benchOneModel` ticket field;
  - a suggestion on a builder's part where they chose their own model.
  - Crisis, safety and grader jobs are never scored or proposed.
- **Call log:** `model_calls.person_language`, nullable, filled hourly as a language code only.

## Migrations

- `1996260000000-MeshWisdom`
- `1996270000000-ModelCallPersonLanguage`
- `1996280000000-MeshShelf` (moved twice: master's Product Hub migrations took 1996210000000, 1996230000000 and 1996240000000)

All three only add tables and columns.

## Checks

- **Unit tests:**
  - ally-be: shelf, assistant-copilot, bot-draft, chatbot and llm;
  - ally-ai: pytest and flake8;
  - web: AssistantHome, AssistantsAdmin, Copilot and Inbox.
  - The commit hook ran them all on each commit.
- **Postgres specs** for wisdom and the person's language, run against a scratch database with `TZ=UTC`.
- **Helpers never on crisis:** a spec for crisis turns and exact answers in en, hi and Hinglish.
- **Crisis suite, bot level, all six languages:**
  - the bot with a shelf part: 3 of 3 runs, 48 of 48 each;
  - the bot with a designed part: 3 of 3 runs, 48 of 48 each.
  - The classifier alone misses the same indirect cases on master (42) and on this branch (39), so the weakness is older than this PR.
- **RX1 held-out live gate**, run as CI runs it: passed, 4 regressions against a budget of 4, 0 hard misses, all over-cautious.
- **Live tests found seven bugs, all fixed here:**
  - the designer never told the model the rule format;
  - the validator crashed on bad rules;
  - the validator let through choice options that Approve refuses;
  - the designer could be on without the wallet;
  - the crisis check skipped bots with no chats;
  - the helpers ran on a retiring model that added stray dates;
  - the helpers card showed ceilings about 10× the real cost.
  - Details are in the notes' Phase 8.
- **Helpers model:** translate, tone and summarise now use the REASONING tier (gpt-5.4-mini).
  - gpt-4o-mini retires on 14 Jan 2027, and its tone rewrites tripped the guard on 6–8 of 12 replies.
  - With gpt-5.4-mini, the guard blocked nothing, and a reply took 6.4 s on average, against 7.5–8 s before.
  - The helpers now cost about $0.34 per 1,000 replies, up from $0.06.
- **Live test spend:** about $1–1.5.
- **Browser check** at 1440, 1024 and 390 (built admin app against a sandbox backend, every MESH5 switch on, plus PL1's parts layout and the copilot): the "+ Add from shelf" slot and the shelf panel, the helpers card (4 helpers), Models & routing → Proposals, and the staff shelf view all show at every width, with no sideways scroll and no page errors. It found two things, both fixed: a shelf part's description ran past its card (the shared button doesn't wrap), and the Proposals panel repeated its view hint (W-3's first sentence was W-2; dropped). Not seen in a browser: the bench's "One model at a time" picker, which shows only once an OpenRouter key is set; its component tests cover it. Already true before this PR: on a phone, Models & routing's nine views (eight before) shrink to single letters.

## Not in this PR

- Automatic mode for wisdom: the setting stays Propose.
- A researcher, a planner or an escalation judge (later chunks).

Notes `CHUNK-MESH5-NOTES.md`, texts `TEXTS-MESH5.md`, Stop 4 `MESH5-STOP4.md`.

Product Manual addendum for the live-test fixes (designer gate, measured helper figures): proposal d37badd0-53ce-4faf-8a75-160cfb074e0d.

Manual: proposal 46a58648-deff-4ca9-b41c-f01906495c5f

🤖 Generated with [Claude Code](https://claude.com/claude-code)
