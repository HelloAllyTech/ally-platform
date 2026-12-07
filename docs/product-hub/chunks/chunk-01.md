# Chunk 01: Foundations

**Read first:** `docs/product-hub/CONTEXT.md`; `docs/product-hub/plan.md` §1–§2; `ally-be/CLAUDE.md`; how an existing module
sets up its tables, toggle and permissions (`ally-be/src/strategy-agent/` is the most recent);
`ally-be/src/authorization/constants/admin-feature-toggle.constants.ts`; `ally-be/DATA_SCHEMA.md`.

## Goal

The `product-hub` module exists in ally-be behind a Dark toggle. It holds the **Settings** model that
every later chunk reads (pieces, criteria, types, expertise, decisions), seeded with defaults, and
an API to read and edit them. There are no ideas, no screens and no model calls yet.

## Build

1. **Module, toggle, permission.** `ally-be/src/product-hub/`, a `PRODUCT_HUB` feature toggle (Dark)
   and a permission to edit Hub Settings. Reading Settings needs Hub access. Editing needs the new
   permission.
2. **Pieces.** A piece has a key, name, order, the agent that interviews it (`idea`, `strategy`,
   `prd`, `design`, `engineering`, or one of those reused with a new criteria set), its default
   expertise, and an archived flag. Seed the five default pieces: Opportunity case, Strategy fit,
   PRD, Design doc, Engineering doc.
3. **Criteria, versioned (HP5).** Each piece has criteria sets with a version number, and one
   version is current. A criterion has:
   - a label and a plain-words check;
   - who may answer it: an expertise tag, or *idea owner*;
   - an evidence rule: `answer` (from the right person) · `source` (a cited source) ·
     `answer_and_source` · `two_sources` (at least 2 independent sources);
   - required or optional;
   - an order.

   Editing criteria creates a new version. Old versions stay readable and are never edited in
   place. Seed the starting criteria:
   - **Opportunity case:** the Idea agent's 8 checks (`who_it_affects`, `pain_or_gain`, `clear_why`,
     `goal_before_solution`, `outcome`, `strategic_fit`, `success_signal`, `scope_boundary`). Find
     their wording in the Roadmap draft code.
   - **PRD:** a user story; testable acceptance criteria; non-goals; the success measure; at least 2
     independent evidence sources.
   - **Design doc:** every screen with its five states; copy checked against the UI words;
     before/after for changes.
   - **Engineering doc:** options considered and rejected; paths that must not change, named;
     migrations and rollout; effort.
   - **Strategy fit:** names a strategy bet, or says why it's worth doing outside them; checked
     against what Ally won't do.

   Seed text is generic process wording (rule 1 in `CONTEXT.md`).
4. **Types and the types × pieces matrix.** A type has a key, a name and an archived flag. Each
   cell is `required` · `required_if_ui` · `optional` · `not_used`. Seed:

   | Type | Opportunity case | Strategy fit | PRD | Design doc | Engineering doc |
   |---|---|---|---|---|---|
   | Feature | required | required | required | required_if_ui | required |
   | Improvement | required | optional | optional | required_if_ui | required |
   | Bug | required | not_used | not_used | not_used | required |
   | Platform health | required | optional | not_used | not_used | required |
   | Research | required | required | not_used | not_used | not_used |

   Changing the matrix makes a new version, like criteria.
5. **Expertise.** Tags (name, archived), seeded with: Product, Engineering (backend), Engineering
   (web), Engineering (mobile), Engineering (AI), Design, Data & analytics, Clinical content,
   Partners & sales, Strategy. People hold tags, optionally scoped to product areas, in an order;
   the first person for a tag is its default. People are existing admin users.
6. **Decisions settings.** The product owner (a user); "product owner assigns leaders" (boolean,
   default off); the reminder delay for passed questions and waiting decisions (default 2 working
   days, as the PRD says. The design canvas shows 1 working day, so the PRD wins); and one row per
   decision with a role or person and an optional backup:
   - assign a leader;
   - reassign an agent-created idea;
   - drop an idea;
   - reopen a locked piece;
   - merge duplicate ideas;
   - edit Settings.

   Seed the defaults from the PRD (§7.3). The owner names the first Settings editors (`plan.md`
   §3).
7. **Settings API.** Read everything in one call for the screens, plus edit endpoints for each
   part. Each edit is audited (who and when) and creates a version where step 3 or 4 says so.
   Validation is in code: a type can't have zero required pieces; a piece in use can't be deleted,
   only archived.

## Not in this chunk

Screens (chunk 02), ideas and notes (chunk 04), any model call, and any change to Roadmap tables or
behaviour.

## Done when

- Migrations run up and down on local Docker Postgres, and the seed is idempotent.
- Unit tests cover versioning (an edit makes a new version and the old one is unchanged), matrix
  validation, permission checks, and audit rows.
- `ally-be/DATA_SCHEMA.md` and the concept card (Dark) are updated.
- `docs/product-hub/notes/CHUNK-01-NOTES.md` <!-- docs-path-lint: planned --> covers the table layout, the version
  model, and what chunks 02 and 03 read.
