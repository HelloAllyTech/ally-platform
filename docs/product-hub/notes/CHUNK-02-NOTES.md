# Chunk 02 notes: Hub shell and Settings screens

The admin dashboard's **Product Hub** section: its header, three empty sections, and the Settings
screens that edit chunk 01's model. Everything sits behind the per-user `PRODUCT_HUB` toggle.

Landed on `master` in small commits (no PR; the release session cuts releases):

- `21ae58a74`: ally-be only, no migration. `GET /v1/product-hub/settings/people-options`, the people
  Settings can name.
- `a03bc24c3`: admin dashboard only. The toggle wiring, the shell, the Settings screens and their
  tests.
- This file and the Product Hub concept card (docs only).

Manual: none — the Hub is Dark and owner-only (`PRODUCT_HUB`, no default, no role grant); nobody
without the toggle sees anything new. The two toggle rows in Admin User Management were covered by
chunk 01's proposal (1231c214-bfff-49fe-98ea-75db49517fcf).

## With the toggle off, nothing changes (the owner's rule)

- **The sidebar.** `SIDEBAR_ITEMS.PRODUCT_HUB` is in `buildSidebarItemFeatureKeyMap` with
  `PRODUCT_HUB` as its only key, so it appears only for someone holding that toggle. No permission
  or other toggle opens it.
- **The routes.** One route, `/product-hub/*`, behind `PrivateLayout requiredFeature={PRODUCT_HUB}`
  with no permission or second grant. The page bundle is lazy-loaded, so nobody else downloads it.
- **ally-be refuses too.** Every Hub API route is behind the class-level toggle (chunk 01); the new
  `people-options` route is on the same controller, so `product-hub-toggle-off.spec.ts` sweeps it.
- **Pinned by `pages/ProductHub/__tests__/visibility.test.ts`:**
  - no Product Hub entry for nobody, for an admin with every permission and every other toggle,
    for a Roadmap owner with the Strategy Agent, or for someone holding only `PRODUCT_HUB_SETTINGS`;
  - with the toggle, exactly one entry is added and every other item, label, path and order is
    identical to the sidebar without it;
  - a saved sidebar order that names the Hub still works for someone without it;
  - every Hub path resolves as a known, full-bleed page in `routeMeta`.
- **`RouteLayout.test.tsx`** pins that `/product-hub`, `/product-hub/needs-you` and
  `/product-hub/settings/types` are gated on `PRODUCT_HUB` alone. `PrivateLayout.test.tsx` already
  covers the gate refusing someone without the toggle.

**Shared code touched** (no behaviour change for anyone else):

| File | Change |
|---|---|
| `constants/featureToggles.ts` | Two keys appended; one sidebar map entry; the two keys put in Platform Config, where the toggle editor already showed them (`DEFAULT_FEATURE_TOGGLE_SECTION`), so nothing moves |
| `constants/permissions.ts` | `SIDEBAR_ITEMS.PRODUCT_HUB` appended |
| `constants/common.ts` | `ROUTES.PRODUCT_HUB`, `ApiEndpoints.PRODUCT_HUB`, `TAG_TYPES.PRODUCT_HUB_SETTINGS` appended |
| `constants/en.ts` | `nav.items.productHub` |
| `api/baseApi.ts`, `api/index.ts` | One tag type, one export |
| `utils/navigation.ts` | One item in the Product section |
| `routes/routeMeta.ts` | Three patterns, all under `/product-hub` |
| `routes/RouteLayout.tsx` | One lazy import and one route |
| `components/sidebar/Sidebar.tsx` | One icon case (`Lightbulb`) for the new entry; `sidebarIcons.test.ts` requires every sidebar item to have one |

No existing shared component was changed. The old Roadmap entry and pages are untouched.

## Routes

| Path | Screen |
|---|---|
| `/product-hub` | Home (empty state) |
| `/product-hub/needs-you` | Needs you (empty state) |
| `/product-hub/roadmap` | Roadmap (empty state) |
| `/product-hub/settings` | Redirects to People & decisions |
| `/product-hub/settings/people` | People & decisions |
| `/product-hub/settings/criteria` (`?piece=<key>`) | Pieces & criteria |
| `/product-hub/settings/types` | Types |
| `/product-hub/settings/old-roadmap` | A holding page for chunk 03's screen |

An unknown Hub path goes to Home; an unknown Settings section goes to People & decisions.

**Extending the shell (chunk 04 onwards):**

- `pages/ProductHub/hubRoutes.ts` spells every Hub path once (`HUB_SEGMENTS`, `hubPath.*`,
  `hubTabFor`). A new page is a segment there and a `<Route>` in `ProductHub.tsx`. Add a header tab
  in `HubHeader.tsx` only if it belongs in the header.
- `HubHeader` takes `needsYouCount`. It is 0 until chunk 07 feeds it.
- **Chunk 03:** Settings sections are one list, `settings/sections.ts`. To fill in Old Roadmap,
  replace `<OldRoadmapHolding />` on its `<Route>` in `settings/HubSettings.tsx` with the review
  screen. The link and the address are already there. Chunk 03's brief shows that screen to
  Settings editors only; `HubSettings` already has `data.canEdit` for that check.

## Components

| File | What it is |
|---|---|
| `pages/ProductHub/ProductHub.tsx` | The shell: header plus nested routes |
| `HubHeader.tsx` | Canvas "HubNav": name, Home · Needs you (count) · Roadmap, Tools menu, Settings gear, signed-in person. Scrolls sideways on a narrow screen |
| `HubPages.tsx`, `HubEmptyPage.tsx` | The three empty states |
| `settings/HubSettings.tsx` | Settings frame: section menu, loading and failure states, the read-only line |
| `settings/PeopleSettings.tsx` | Decisions (switch, product owner, reminder delay, one row per decision with holder and backup) and People & expertise (tag filter bar, people table, add/edit person, add/archive tag, "Ask first") |
| `settings/PiecesSettings.tsx` | Master–detail: pieces with check counts; agent, default expertise, "the idea owner can answer", version line, "Required for" with a link to Types, archive, New piece (removed 12-23) <!-- docs-path-lint: ignore --> |
| `settings/CriteriaEditor.tsx` | The checks table: add, edit, move, remove; save as a new version (removed 12-23) <!-- docs-path-lint: ignore --> |
| `settings/TypesSettings.tsx` | The types × pieces table, four plain-word values per cell (removed 12-23) <!-- docs-path-lint: ignore --> |
| `settings/SaveNotice.tsx` | What a save did, with "Load the latest" on a conflict |
| `api/productHub.ts` | RTK Query slice for chunk 01's API plus `people-options` |

**Reused:** `PrivateLayout` (the gate), the admin shell's `routeMeta` (title, full-bleed), the
`ui-shared` Carbon primitives (`Button`, `Select`, `CarbonToggle`, `Checkbox`, `Modal`, `TextInput`,
`TextArea`, `InlineLoading`), `useRoadmapAccess` (permissions and toggles from the store, for the
Tools menu), `sonner` toasts as elsewhere in the admin, and `@carbon/icons-react`.

**Design canvas** (artifact `82c9089a-…`): boards HubNav, SettingsPeople and SettingsCriteria are
followed, along with the header on Home, NeedsYou and Roadmap. Differences:

- The canvas's people table has "Open questions" and "Leading" columns. There's no data for them
  until chunks 07 and 08, so the table shows Areas instead.
- The canvas's Settings menu lists Agents and Budget. Neither is in this chunk's brief, so they are
  left out.
- The People board has no decision rows. The brief asks for them, so they sit under the three
  switches, in the same card.

## Decisions taken here

- **A new read, `people-options`**, rather than reusing an admin-wide user list. Chunk 01 has no way
  to list who can be named (platform-tier admins), and other user lists need permissions the Hub
  doesn't imply. It returns id and name only and is behind the Hub toggle.
- **Edits are explicit saves.** Criteria and the matrix are drafts until "Save as a new version"
  (they make versions, HP5). The draft block always says that ideas already being interviewed keep
  their version, and so does the message after the save. Switching pieces or leaving the page with
  unsaved edits asks first [FP-0959].
- **Single-value settings save on change** (the switch, product owner, reminder delay, decision
  holders, agent, default expertise). Each control reads the server's value, so a refused save leaves
  it showing what's really saved, and a toast gives the server's reason [BL-0062].
- **A 409 keeps the edits** and offers "Load the latest". Loading replaces the draft with the newer
  version.
- **Client-side checks repeat two server rules** to save a round trip: a version needs a required
  check, and every type needs a Required piece. The server remains the authority.
- **Read-only mode** keeps every saved value visible, disables every control, hides add, edit and
  save, and shows one line: "You can look at these Settings but not change them. Ask the product
  owner for Settings access."
- **Tools menu** lists the old Roadmap's pages (Old Roadmap, Bugs, Strategy, Product Manual, User
  Interviews) only to someone who can open them (`VIEW_PRODUCT_ROADMAP` + `PRODUCT_ROADMAP`, plus
  `PRODUCT_MANUAL` for the Manual). Without that access the menu isn't drawn.
- **Hub copy lives in `pages/ProductHub/copy.ts`**, not in `en.ts` (only the sidebar label is
  there), so the Hub's words are in one place [FP-2669].

Context Library codes applied: [FP-0959] (don't lose unsaved edits), [FP-3278] (mark required
fields), [BL-0062] (a failed save shows its reason where it happened, and the control shows the
real value), [FP-2669] (each path and each piece of copy defined once).

## How to test

```bash
cd ally-web/apps/ally-admin-dashboard
npx vitest run src/pages/ProductHub src/routes/__tests__/RouteLayout.test.tsx
cd ../..   # ally-web
npm run lint && npm run format:check
npx tsc --noEmit -p apps/ally-admin-dashboard/tsconfig.app.json
npm run test:admin
NODE_OPTIONS=--max-old-space-size=8192 npm run build:admin
cd ../ally-be && npx jest src/product-hub
```

Vitest covers:

- visibility (above);
- the **matrix editor**: four plain values, saving stored cells only against the base version, a
  type left without a Required piece, read-only cells as words;
- the **criteria editor's versioning message**: the note before saving, "Saved as version N…",
  "Nothing changed…", a conflict keeping the edits;
- **read-only mode** on all three screens.

## How to try it locally

1. Start Postgres, Redis and LocalStack. The local Docker stack's `ally-be-postgres-1`,
   `ally-be-redis-1` and `localstack` containers are enough.
2. Run the migrations (chunk 01's seeds the Settings): `cd ally-be && npm run migration:run` with the
   local DB variables (`DB_HOST=localhost DB_PORT=5477 …`, see CHUNK-01-NOTES).
3. Start ally-be (`npm run start:dev`, :8001; the `.env`'s `NODE_OPTIONS` caps the heap at 4 GB, which
   runs out compiling, so start it with `NODE_OPTIONS=--max-old-space-size=8192` set after the `.env`) and the admin dashboard (`cd ally-web && npm run
   start:admin`, :8081, with `VITE_API_BASE_URL=http://localhost:8001`).
4. Give your local user the toggles. Either use Admin User Management → your user → "Product Hub" (and
   "Product Hub — Edit Settings" to edit), or run in local Postgres:
   ```sql
   INSERT INTO admin_feature_toggles ("userId", "featureKey", enabled)
   VALUES (<your user id>, 'product_hub', true), (<your user id>, 'product_hub_settings', true)
   ON CONFLICT ("userId", "featureKey") DO UPDATE SET enabled = true;
   ```
   The toggle cache lives in Redis for a short while. Sign out and in again (or restart ally-be) if
   the entry doesn't appear.
5. Open <http://localhost:8081/product-hub>. Click Home, Needs you, Roadmap, the Tools menu and the
   gear. Then People & decisions, Pieces & criteria and Types.
6. To see read-only mode, switch "Product Hub — Edit Settings" off for your user and reload.

## Open questions for the owner

1. The canvas's Settings menu has **Agents** and **Budget**. Which chunk owns them?
2. **Product areas** are still free text on a person's tag (chunk 01, open question 3). The People
   table shows them as typed.
3. Should "Ask first" (a tag's default person) be settable per product area later, or is one default
   per tag enough?

## For later chunks

- Chunk 04: Home is an empty state in `HubPages.tsx`. Replace `HubHomePage` and keep `hubRoutes.ts` as
  the one place paths live.
- Chunk 07: feed `HubHeader`'s `needsYouCount`, and add the people table's "Open questions" column.
- Chunk 08: add the "Leading" column. The Roadmap empty state's link to the old Roadmap goes at
  cut-over (chunk 10), along with the Tools menu.
