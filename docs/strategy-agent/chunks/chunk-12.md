# Chunk 12: Target organisations

**Read first:**

- `CONTEXT.md`, above all rules 1 (no personal data reaches a model), 2 (strategy content lives
  only in the DB), 6 (the budget is enforced in code) and 9 (outside text is data).
- `notes/CHUNK-01-11-NOTES.md`, for the runtime, the budget and the tools this chunk builds on.
- `ally-be/src/strategy-agent/service/strategy-research.service.ts` (web search on an Anthropic
  model) and `ally-be/src/strategy-agent/util/strategy-fence.util.ts` (the scrubber).
- `ally-be/src/crm/` only to learn the shape of `crm_contacts.organization`. Nothing from it may
  reach a model.

## Goal

The owner uploads the organisations they want as Ally's clients (about 2,000 mental health
non-profits to start with). The agent sorts them into segments, suggests which segment to look at
first, and researches that segment on the web, giving each organisation a fit score and a short
note with its sources. The agent's other passes can see the segments. It is a strategy aid, not a
sales pipeline: no stages, owners, emails or follow-ups.

The owner chose two things on 2026-12-04:

- **Scope:** strategy only. That means segments, a fit score, a fit note with sources, and a "we
  already know someone here" flag taken from Contacts.
- **Web research budget:** up to 25% of the monthly limit ($50 of $200), which the owner can change
  in Settings (0–50%).

## Build

1. **Tables and one migration.**
   - `strategy_target_orgs`: name, website, country, the kept extra columns, tags (type, region,
     size, whether they train counsellors), and the fit score, note, sources and research status.
     Duplicates are prevented by a unique index on the folded name, the website host and the
     country.
   - `strategy_target_imports`: one row per upload, recording which columns were kept and which
     were dropped.
   - Settings get the research share, the focus segment and the agent's suggested focus.
   - Two new run kinds, `targets_sort` and `targets_research`. A partial unique index allows only
     one target run at a time.
2. **CSV import** (`POST /v1/strategy-agent/targets/import`, multipart, with a dry run).
   - **Limits:** 5 MB per file, 10,000 rows per upload, 20,000 organisations in all.
   - **Columns:** find the organisation-name column. Drop people columns, either by header (name,
     email, phone, contact, LinkedIn, address, director and so on) or by content (≥20% emails,
     phone numbers or profile links). Keep up to 12 other columns, each value scrubbed and
     shortened.
   - **Rows:** merge rows that repeat an organisation already on the list.
   - The preview shows what would be kept, merged, skipped and dropped.
3. **Sorting run.** Tag unsorted organisations in batches of 50 on the fast tier. When something
   was tagged, suggest a focus segment, with a reason and a count.
4. **Research run.**
   - Take the next 25 untried organisations in the focus segment, starting with those that train
     counsellors and then the larger ones.
   - Up to 3 web searches each, on an Anthropic model.
   - Record the fit through a submit tool; an empty search becomes `not_found`. Keep http(s)
     sources only, at most 6.
   - Capped by the research share of the monthly limit. Research stops below $0.50 left, or when
     the month's budget is no longer `normal`.
5. **Scheduling.**
   - Sort anything unsorted first.
   - Research the focus segment at most hourly while allowance is left.
   - A failed run waits 30 minutes before the next try.
   - Nothing runs while the agent is paused. The owner's manual "Research next batch" still works
     while it is paused.
6. **The agent's tool** `target_orgs` (views: segments, top, search). It returns organisation
   names, tags, fit scores and notes, never the imported extra columns.
7. **Known contacts.** The list view marks the organisations that match a Contacts row by
   organisation name. This happens only in the owner's view, only for someone who also holds the
   `crm_contacts` toggle, and never in anything a model sees.
8. **Admin.** A Targets view in Roadmap → Strategy, owner only:
   - upload with a preview;
   - totals and segments;
   - the focus picker with the agent's suggestion;
   - the research allowance line and "Research next batch";
   - a filterable list with fit notes and sources;
   - "Remove the list".

   Settings gets the research share.
9. **Docs.** `api.md`, `ally-be/DATA_SCHEMA.md` §3.29 and the Strategy Agent card in
   `helloallytech.github.io/wiki/platform/concepts.md`.

## Done when

- **Tests cover:**
  - CSV parsing and column classification (people columns dropped by header and by content);
  - dedupe and merge, and the scrub of kept values;
  - the cleaners for model answers (enums, score clamp, unsafe source links);
  - the research allowance and its cap on a run;
  - scheduling (sort first, hourly research, backoff, pause);
  - one target run at a time;
  - `target_orgs` returning names and tags only;
  - no CRM import in the tools file;
  - the web view's upload, focus, research and known-contact behaviour.
- **Commands pass:** `npm run lint && npm run typecheck` and the strategy-agent jest suites in
  `ally-be`; vitest, tsc, eslint and prettier in `ally-web`.
- **The migration** runs up and down on a fresh database.
- `python3 scripts/concepts_lint.py` and the dead-code gates pass.

## Not in this chunk

- Any sales pipeline: stages, owners, outreach, emails or reminders.
- Enriching organisations from paid data sources.
- Writing anything back to Contacts or the CRM.
