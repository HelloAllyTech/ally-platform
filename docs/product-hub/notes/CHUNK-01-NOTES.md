# Chunk 01 notes: Foundations

Landed on `master` in four small commits (no PR; the parent session cuts releases. The owner's rule is
"work on master, release in bits, nothing that works now may break"):

- `181c0522a`: the two toggles and the concept card.
- `388407690`: the tables, the additive migration and the seed (the only commit with a migration).
- `03187715f`: services, rules, the Settings API and the module, and the Hub out of Builder's
  catalogue.
- The fourth commit: this file, the toggle-off spec and CONTEXT.

Release from `03187715f` or later, never from `388407690` alone: that commit still lists the Hub in
Builder's catalogue. The Hub's Settings model, its defaults and its
API, in ally-be, behind the Dark `PRODUCT_HUB` toggle. No screens, no ideas, no model calls, and no
change to Roadmap tables or behaviour.

Manual: proposal 1231c214-bfff-49fe-98ea-75db49517fcf

## With the toggle off, nothing changes (the owner's rule)

The owner: the current system must work exactly as today while `PRODUCT_HUB` is off, the Hub must be
available only to them, and nothing here may hinder anyone else.

- **Owner-only toggle.** `PRODUCT_HUB` and `PRODUCT_HUB_SETTINGS` are per-user rows in
  `admin_feature_toggles`: platformOnly, no `defaultEnabled`, no backfill, and no grant to any role or
  group. No migration or seed switches either on. Nobody holds them until a row is written for the
  owner's user.
- **Every Hub route is gated.** `@RequireFeatureToggle(FeatureToggleKey.PRODUCT_HUB)` sits on the
  controller class, and no route overrides it. There are no jobs, schedulers, queue consumers or
  outbound messages in the module.
- **Additive migration only.** It adds 12 new `product_hub_*` tables. Its only foreign keys point at
  `users` (product owner: SET NULL; people's expertise: CASCADE). It changes no existing table,
  column, constraint, route or permission. `down` drops only what it added.
- **Pinned by `product-hub-toggle-off.spec.ts`**, which runs the real `FeatureToggleGuard` and
  `FeatureToggleService`:
  - Every Hub route refuses platform admin, super admin, super-duper admin and multi-tenant admin
    when they have no `PRODUCT_HUB` row, even holding Roadmap, Strategy Agent and Hub Settings.
  - A switched-off row is refused as well.
  - Roadmap draft routes still open with `PRODUCT_ROADMAP` alone.
  - The registry entries carry no default, and no migration grants the keys.
  - The module has no cron, interval, queue or notification code.

**What could reach another user** (each checked; none changes what anyone sees today):

- **Admin User Management's toggle list.** It reads the registry, so it shows two new rows, "Product
  Hub" and "Product Hub — Edit Settings", to admins who manage toggles. Both are off for everyone.
  This is the only visible change, and it's covered by the Manual proposal above.
- **Builder's capability catalogue does not list the Hub.** Builder plans work for other people, and
  a Dark, owner-only module in its catalogue could lead their plans to reference or build on it.
  `product-hub` is listed in `BUILDER_CAPABILITY_EXEMPT_MODULES` instead; the coverage guard needs
  that once the module exists. A catalogue entry went out briefly in `388407690` and was removed in
  `03187715f`, before any release.
- **The shared Postgres** gets 12 small tables. Reads happen only on Hub routes, which only the
  toggle holder reaches, and use primary keys or small tables.
- **The concept card and DATA_SCHEMA §3.30** are documentation only.
- **Shared code touched:**
  - the toggle registry: two entries appended, existing entries byte-for-byte the same;
  - `app.module.ts`: one module import;
  - the Builder capability list: one name added to the exempt set.
  
  Guards and the sidebar are untouched.

## Code map

| Path | What it is |
|---|---|
| `ally-be/src/product-hub/product-hub.module.ts` | The module. Registered in `app.module.ts`. Imports only its own entities. |
| `ally-be/src/product-hub/constants/product-hub.constants.ts` | Every enum value (agents, answerers, evidence rules, matrix values, decisions and their allowed roles, audit areas) and limits, once. The migration's CHECKs repeat the values. |
| `ally-be/src/product-hub/entity/` | 12 entities (`PRODUCT_HUB_ENTITIES` in `index.ts`). |
| `ally-be/src/product-hub/service/product-hub-settings.rules.ts` | The Settings rules as pure functions: keys, criteria lists, the matrix, decision holders, areas, reminder delay. |
| `ally-be/src/product-hub/service/product-hub-settings.service.ts` | Read-all, version reads, audit list, and every edit. One transaction and one advisory lock per edit, plus an audit row. |
| `ally-be/src/product-hub/service/product-hub-access.service.ts` | Who may edit (both toggles), and who may be named in Settings (platform admins). |
| `ally-be/src/product-hub/controller/product-hub-settings.controller.ts` | `v1/product-hub/settings/*`. The whole class is behind `PRODUCT_HUB`. |
| `ally-be/src/product-hub/dto/product-hub-settings.dto.ts` | Request shapes only; the rules live in the rules file. |
| `ally-be/src/product-hub/test/` | Rules, service (in-memory store with rollback), access, controller-gating and toggle-off specs. |
| `ally-be/src/database/migrations/1994520000000-CreateProductHubSettings.ts` | Hand-written SQL: 12 tables, CHECKs, FKs, partial unique indexes. `down` drops them and the two toggles' grant rows. |
| `ally-be/src/database/seed-data/product-hub-defaults.ts` | The defaults and `seedProductHubDefaults`. Kept outside `migrations/`, because the loader calls `new` on every function a migration file exports. |
| `ally-be/src/authorization/constants/admin-feature-toggle.constants.ts` | `PRODUCT_HUB` and `PRODUCT_HUB_SETTINGS`: platformOnly, no default, no backfill. |

## Table layout

Full column list: `ally-be/DATA_SCHEMA.md` §3.30. In short:

- `product_hub_settings`: the singleton. Holds the product owner, "product owner assigns leaders" and the reminder delay.
- `product_hub_expertise_tags`, `product_hub_person_expertise` (ordered per tag, optional `areas`).
- `product_hub_pieces`, `product_hub_piece_expertise` (a piece's default tags, ordered).
- `product_hub_criteria_sets` (a piece's versions), `product_hub_criteria` (one version's rows).
- `product_hub_types`, `product_hub_matrix_versions`, `product_hub_matrix_cells`.
- `product_hub_decisions` (one row per decision), `product_hub_settings_audit`.

Pieces, types and tags have a `key` that never changes. Later chunks join on keys or ids, never on names.

## The version model (HP5)

- **Criteria.** An edit (`PUT pieces/:id/criteria`) sends the whole list and the `baseVersion` it
  started from. If `baseVersion` isn't the current version, nothing is written and the call returns
  409. If the list is unchanged, nothing is written and it returns `{ created: false }`. Otherwise it
  inserts version n + 1 with new criterion rows, then flips `isCurrent`. Older rows are never
  updated.
- **Criterion keys** stay the same across versions (send `key` back to carry a check over), so evidence
  can follow a check from one version to the next in chunk 05. A new check gets a key from its label.
- **The matrix** works the same way (`PUT matrix` with `baseVersion`). Only `required`,
  `required_if_ui` and `optional` cells are stored; a missing cell means **not used**. Adding a type
  (`POST types`) creates the type and a new matrix version in one step, because a type has to carry
  a required piece from the start. Archived types keep their cells across new versions.
- **The database enforces it too** [BL-0006]: UNIQUE on each version number and a partial UNIQUE on
  each current one. Every Settings write also takes advisory lock `1994520001`.
- **Not versioned:** a piece's name, agent, default expertise and order, type names, tags, people and
  decisions. These are edited in place and audited (before and after in `detail`).
- **What "pinning" will mean (chunk 04/05):** an idea stores the criteria-set id of each piece and the
  matrix version id when its interview starts. `criteriaVersion(pieceId, n)` and `matrixVersion(n)`
  already read any old version.

## Rules checked in code (rules file, tested)

- A criteria version has 1–40 checks, at least one of them required (otherwise a piece would lock
  with nothing established). Each check has a label and a plain-words check. `expertise` checks name
  a tag that isn't archived. A check carried over from the current version may keep a tag that has
  since been archived.
- Every type that isn't archived has at least one `required` piece. `required_if_ui` doesn't count,
  because an idea without screens would need nothing.
- An archived piece can't be needed by any type. A piece can be archived only once the current matrix
  no longer uses it. A piece can be **deleted** only if no matrix version has ever used it (the cells'
  FK is RESTRICT, so old versions stay readable). Types and tags are never deleted, only archived.
  Bringing a type back needs a required piece in the current matrix.
- Decision roles are limited to what PRD §7.3 lets each decision move to
  (`PRODUCT_HUB_DECISION_ALLOWED_ROLES`). A person can hold any decision. The backup must differ from
  the holder.
- People named anywhere in Settings must be platform admins (`isPlatformTierAdmin`).
- `assign_leader`: while `ownerAssignsLeaders` is on, `effectiveHolder()` returns the product owner.
  Later chunks must route through `effectiveHolder()`, never through the row directly.

## Permissions

- Read: the `PRODUCT_HUB` toggle (class-level `@RequireFeatureToggle`, which brings `SYSTEM_ACCESS`).
- Edit: `PRODUCT_HUB` + `PRODUCT_HUB_SETTINGS`, checked in the service, so the 403 can say what to
  ask for. The `GET` response carries `canEdit` for chunk 02's read-only mode.
- I made the edit permission a second toggle rather than a `group_permissions` permission. It's
  granted one person at a time to platform admins, like `STRATEGY_AGENT`, and it can be granted in
  Admin User Management without a migration.

## API (what chunk 02 codes against)

All under `/v1/product-hub/settings`:

| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `` | | `{ canEdit, general, decisions[], expertise[], pieces[], types[], matrix }` (below) |
| GET | `audit?limit=` | | newest first: `{ area, action, targetId, version, detail, actor{userId,name}, at }` |
| GET | `pieces/:id/criteria/versions` | | `{ version, isCurrent, editedAt, editedBy }[]` |
| GET | `pieces/:id/criteria/versions/:version` | | `{ version, isCurrent, editedAt, editedBy, items[] }` |
| GET | `matrix/versions/:version` | | `{ version, isCurrent, editedAt, editedBy, cells[] }` (stored cells only) |
| PATCH | `general` | `{ productOwnerUserId?, ownerAssignsLeaders?, reminderWorkingDays? }` | |
| PUT | `decisions/:key` | `{ holder: {kind, role?, userId?}, backup? }` | |
| POST / PATCH | `expertise`, `expertise/:id` | `{ key, name }` / `{ name?, position?, archived? }` | `{ id }` |
| PUT | `expertise/:id/people` | `{ people: [{ userId, areas? }] }`, in order (first = default) | |
| POST / PATCH / DELETE | `pieces`, `pieces/:id` | create: `{ key, name, agent, ideaOwnerAnswers?, defaultExpertiseTagIds?, criteria[] }` | `{ id, criteriaVersion }` |
| PUT | `pieces/:id/criteria` | `{ baseVersion, criteria[] }` | `{ version, created }` |
| POST / PATCH | `types`, `types/:id` | create: `{ key, name, baseMatrixVersion, cells: [{pieceId, requirement}] }` | `{ id, matrixVersion }` |
| PUT | `matrix` | `{ baseVersion, cells: [{typeId, pieceId, requirement}] }` | `{ version, created }` |

`GET` shapes chunk 02 needs:

- `pieces[]` has `criteria: { version, editedAt, editedBy, count, items[] }`. That covers the screen's
  "current version and who last edited it". It also has `usedByTypes: [{typeId, requirement}]` for
  "which types need this piece", and `defaultExpertiseTagIds`.
- `matrix.cells` is the **full grid**: every type × piece pair, with `not_used` filled in.
- `decisions[]` has `allowedRoles` (for the role picker), `holder`, `backup` and `effectiveHolder`.
- People come back as `{ userId, name }`.
- Every error is a 400, 403, 404 or 409 whose message is written for the person editing.

## What chunk 03 reads

- The Opportunity case's current criteria. The seed carries the Idea agent's eight check ids
  unchanged from `ROADMAP_READINESS_CRITERIA` (`who_it_affects` … `scope_boundary`), so the dry run can
  map old drafts' verdicts by id.
- The other pieces' current criteria keys, for mapping the brief, PRD and interview fields.
- The types and the current matrix, to say which pieces each landed item still needs.
- Read them with `ProductHubSettingsService.getAll()` (exported by `ProductHubModule`) or the tables
  directly. Chunk 03 writes nothing here.

## How to test

```bash
cd ally-be
npx jest src/product-hub                     # 58 tests: rules, service, access, gating, toggle off
npm run build                                # then, against local Docker Postgres (:5477):
DB_HOST=localhost DB_PORT=5477 DB_USERNAME=postgres DB_PASSWORD=password DB_DATABASE=ally_local npm run migration:run
```

Checked on local Docker Postgres on 2026-12-07:

- **Up** seeded 10 tags, 5 pieces (8 default-expertise rows), 5 criteria v1 sets (8 + 2 + 5 + 3 + 4 = 22
  checks), 5 types, matrix v1 with 17 cells (exactly the brief's table), 6 decisions and 1 settings
  row.
- **Running `up()` twice more** on top left every count unchanged, so the seed is idempotent.
- **`migration:revert`** dropped all 12 tables, and running it **up again** re-created the same seed.

Then, with the toggles granted to yourself in Admin User Management, open `/api-docs` →
**Product Hub**.

## Decisions taken here

- **No `tenantId`.** There is one Hub for all of Ally, the same as the Strategy Agent.
- **A third answerer, `piece_expertise`:** "whoever holds one of the piece's default tags". The brief
  lists *an expertise tag* or *idea owner*. But the Engineering doc's checks belong to "Engineering for
  the area" (PRD §8.1), and that spans four tags, which a single tag can't express.
- **A piece's default expertise is a list plus `ideaOwnerAnswers`.** This mirrors PRD §8.1's "Idea
  owner; Product".
- **Seed answerers and evidence rules** (the brief gives labels only):
  - The Opportunity case's eight and Strategy fit's `names_bet` → idea owner. `wont_do_check` → the
    Strategy tag.
  - The PRD, Design doc and Engineering doc checks → the piece's expertise.
  - Evidence: `answer` throughout, except PRD's `independent_evidence` → `two_sources`; Design's
    `screen_states` and `before_after` → `source`; `names_bet` → `answer_and_source`;
    `wont_do_check` → `source`.
- **The product owner is unset in the seed.** The repo is public and a seed can't know production's
  user ids. Seeded decisions use roles only.
- **Product areas are free text** on a person's tag. No area taxonomy exists in code (Roadmap
  opportunities carry none).
- **Audit `detail` holds Settings values only**, never idea content.

Context Library codes applied: [FP-2669] (each rule and value defined once: constants + rules file,
with the CHECKs as the database's copy), [BL-0006] (version uniqueness enforced by DB constraints, not
only an app-level check).

## Mismatches with the documents

- The brief says "a permission to edit Hub Settings". PRD §7.3 has "Change criteria… → Anyone named in
  Settings". I built a toggle (above). The `edit_settings` decision row stays as a routing role for
  later proposals (for example §7.2's "suggest retagging this criterion"). It doesn't grant edit
  access. Whether the toggle should follow that row is an open question.
- The brief's Opportunity case wording comes from the Roadmap draft code. The one change is
  `strategic_fit`: its "in the words of the Vision & strategy page" was dropped, because the Strategy
  Agent replaced that page.

## Open questions for the owner

1. **Toggles:** the owner only, for now. The release session switches them on for the owner's
   user, with the owner's OK, once there is something to see. Nobody holds either toggle until then.
2. **Should edit access follow the `edit_settings` decision row** instead of a toggle? That would mean
   one source of truth, but a person named there would need the Hub toggle as well.
3. **Product areas:** free text for now. Should there be a fixed list (and where should it live) before
   chunk 07 routes questions by area?
4. Please confirm the seed answerers and evidence rules above, especially `independent_evidence`
   (`two_sources`) and the Design doc's `source` rules.
   **Answered for `two_sources`** (owner, 12-10: any checkable source or an evidence plan; no
   2-source count). It is met by at least one gathered source of an Ally-internal kind, alone or
   with a person's answer, or by an evidence plan (the experiment that will produce the evidence;
   the Opportunity then says "Evidence to gather"). A person's answer alone, web sources alone, or
   the two together never meet it. This replaces the 12-09 answer (PRD v2.0 classes, two
   different classes). The label is now "Backed by evidence, or a plan to gather it". See
   `chunks/chunk-10n.md`. The Design doc's `source` rules are unchanged.

## For later chunks

- Chunk 02: read-only mode uses `canEdit`, and saving criteria shows the "ideas already being
  interviewed keep their version" message. The API returns no per-idea counts yet (there are no
  ideas).
- Chunk 05: add "a piece pinned by an idea" to `deletePiece`'s in-use check, and add the move-to-newer
  -version action (HP5).
- Chunk 10 (cut-over): give the Hub a Builder capability entry (`BUILDER_CAPABILITIES`) and drop
  `product-hub` from `BUILDER_CAPABILITY_EXEMPT_MODULES`, only once the owner switches the Hub on
  for others.
- Chunk 07: the reminder delay counts **working** days. Settle which calendar (IST weekdays?
  holidays?) when nudges are built.
