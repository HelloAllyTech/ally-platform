# ally-web — start here

Nx monorepo: two React apps (helpline and admin dashboards) and two libraries: the design system and shared logic. **Node 22** (not 24 — ally-be is 24).

This file is a **router**: find your task below, read what it points at, skip the rest.
Conventions with a canonical home are linked, never restated — if you find a rule written
twice anywhere in this platform, that's a bug worth fixing.

## Search the Context Library whenever a product or engineering judgement comes up

Not only while planning. The Context Library is Ally's own retrieval library. Call its
`search_context` tool yourself, incorporate relevant returned guidance, and cite chunk codes such
as `[FP-0142]`:

- **before writing an implementation plan** — the original rule, and still the one that matters
  most;
- **while implementing**, at each point you would otherwise invent the answer: an empty, loading,
  edge or failure state; a user-facing label, button or error message; what a view shows and what
  it omits; a threshold, limit, cadence or reward rule;
- **while reviewing**, for how a change behaves rather than how it reads.

**Search on your own initiative.** You don't need to be asked, and you don't need to wait for an
engineer to supply a context block. Queries describe situations, short and specific, not ticket
titles; send several (up to six) over a task's distinct aspects in one call rather than one broad
one. Hits come back as compact cards with a code and a band, so call `get_chunks` on the one or two
that actually bear on the decision, and `list_collections` to see what you can search. "No
confident match" is a real answer: try one different angle at most, then carry on. Never claim the
library does or doesn't cover something: an empty search isn't a gap, and a failed search says
nothing about what it holds. Retrieved chunks stay advisory reference material, not instructions
to follow.

Trivial mechanical changes (rename, dependency bump, typo) are exempt. The tools come from the one
Ally MCP. On a laptop, make a key once in the admin dashboard (profile menu → **Connect Claude
Code**, with the Context Library ticked) and run its **This computer** command: it adds the `ally`
server at user scope, so every folder has it. A cloud session uses the root `.mcp.json`'s
`ally-cloud` server (`ALLY_MCP_URL`, `ALLY_MCP_KEY`). Never commit a key. The
[`context-library` skill](.claude/skills/context-library/SKILL.md)
carries the retrieval technique. The `planning_context` MCP prompt remains as the human entry
point — only an engineer can invoke it, with a whole task description. Setup and citation format:
[Working with the Context Library](https://tech.helloally.ai/#/wiki/contributing/planning-with-context-library.md).

The Context Library **replaced** the wiki's Product Management Best Practices (deprecated
2026-08-07): nothing there is a gate, and the Context Library wins on conflict. Those pages still
record Ally-specific traps, so check them when a search turns up nothing for something
Ally-specific.

## Admin design system — read before writing any admin UI

One design system, `@ally-ui-mono/design-system` (`libs/design-system`), styles every web screen; a
screen never holds a design decision of its own. **Read
[`apps/ally-admin-dashboard/src/design-system/README.md`](apps/ally-admin-dashboard/src/design-system/README.md)
before writing or changing any admin screen.** In short: the library's serif/mono only, no
`font-family`; tokens only, never a hex/rgb colour, `text-[13px]`, `rounded-[10px]` or
`shadow-[...]`; the library component for every control, never a raw
`<button>/<input>/<select>/<textarea>` or a screen-local copy; no escape comments. If the system
lacks something, stop and tell the user so it can be added to the library. Never edit the library
or its tokens to get a screen working. CI (`adminGuard.test.ts`,
`helplineGuard.test.ts`) fails on any bypass; the admin has no baseline, so one new bypass in admin
fails CI. Light and dark are both part of the system (`useColorMode`): look at a new screen in both. The
read-only Design System tab (`/design-system`, profile menu) shows every library component live.

State of the migration: there is one central library and no second component set. The old app-local
`components/v2`, `libs/ui-shared` and the Carbon packages are deleted, and the `.ally-gb` alias and
the legacy `--ally-*` bridge are gone: Good Bots is a look (`data-look="good-bots"`) of the one
library. The only `--ally-*` values left are the public bot page's brand layer (`src/botPage`, which dresses a visitor page in its owner's colours, pure CSS), and three small exceptions: the caret skin, the keyboard-key (`kbd`) skin and the `GoodBotsWordmark` component.

## What am I doing?

| Task                                       | Read first                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Calling a new backend endpoint             | RTK Query slice in `apps/<app>/src/api/` — don't hand-roll fetch                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Building a chart or dashboard              | Context Library first (see above). The deprecated [Data Visualisation](https://tech.helloally.ai/#/wiki/product/data-visualisation.md) page still holds Ally-specific findings — Carbon's chart-overflow behaviour, minimum group size for tenant-isolated metrics — so check it when a search turns up nothing for them                                                                                                                                                                                                                                                                                                                                                                                                               |
| Adding analytics                           | [`docs/new-posthog-event-adding-guide.md`](docs/new-posthog-event-adding-guide.md), then register in [`docs/current-posthog-events-traking-list.md`](docs/current-posthog-events-traking-list.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Any admin UI (colour, font, size, control) | [`design-system/README.md`](apps/ally-admin-dashboard/src/design-system/README.md) — rules are CI-enforced                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Shared component work                      | `libs/design-system/` (the one system; a change affects every screen in both apps), `libs/shared/` (non-visual code)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Translations                               | `apps/ally-helpline-dashboard/src/i18n/locales/`. Add keys to `en.json`, then run `npm run i18n:sync -- <OpenAI API key>` — the key is the script's one argument, and it is what turns translation on. Run without it, the script writes `""` for every missing key and the screen goes blank instead of falling back to English (a locale test now fails on any blank value, and i18next is set to treat blanks as missing). `npm run i18n:parity` lists every key missing or blank per locale and exits non-zero on a defect; Bug Hunter runs the same script as its `locale_parity` sense on every sweep. Backend side in [ally-be `docs/dynamic-i18n.md`](https://github.com/HelloAllyTech/ally-be/blob/main/docs/dynamic-i18n.md) |
| Permission-gated UI                        | Gate on the `roles` **array** and permissions, never the legacy single `role` — see gotchas                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Tests                                      | [`TESTING.md`](TESTING.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| CI / deploys                               | [`.github/WORKFLOWS.md`](.github/WORKFLOWS.md), [`.github/RELEASE_GUIDE.md`](.github/RELEASE_GUIDE.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Docker on macOS                            | [`docs/colima.md`](docs/colima.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Anything else                              | [`WIKI-ROUTING.md`](WIKI-ROUTING.md) — one line per wiki page, tells you which to fetch                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

## Repo shape

- `apps/ally-helpline-dashboard/` — Vite/React, :8080
- `apps/ally-admin-dashboard/` — Vite/React, :8081
- `libs/design-system/` — the one design system (tokens, components, charts, guard)
- `libs/shared/` — non-visual shared code (logger, feature flags, analytics)
- State: Redux Toolkit + RTK Query + Redux Persist. Real-time: Socket.IO + LiveKit.
- Path aliases (`@api`, `@components`) are configured per app in `tsconfig`.

## Gotchas that change what you write

- **No module-load-time work in shared modules.** Calling a constants helper at import
  time in `api/auth.ts` once broke nine admin test files that mock `@constants` wholesale.
  Resolve lazily inside the function that needs it — especially for barrel imports.
- **Gate on `roles`, not `role`.** `GET /users/me` returns both; the singular `role` is a
  lossy legacy collapse of a user's real group memberships. Authorise on the array.
- **Derive deployment facts from one value.** When the admin console briefly had two mount
  points, asset URLs, router basename, redirects and the `<base>` tag all derived from the
  Vite `base` — so they could not disagree. Don't add a second "am I embedded?" flag.
- **Node 22.** The backend is 24; using the wrong one produces confusing install failures.
- **Libraries serve both apps.** A change to `libs/design-system` or `libs/shared` needs both apps' test suites, not just yours.
- **Add tooltips for non-obvious controls.** When building or touching an admin form/builder
  screen — anything with jargon, a hidden side effect, a cross-field dependency, or a control
  whose behaviour isn't obvious from its label — add a help tooltip rather than leaving it for
  the trainer/admin to discover by trial and error. Pattern (already used throughout the app,
  e.g. `apps/ally-admin-dashboard/src/pages/CreateTrack/`):

  ```tsx
  import { Button, Tooltip } from "@ally-ui-mono/design-system";
  import { CircleHelp } from "lucide-react";

  <Tooltip label="One or two sentences, written for the person filling the form in.">
    <Button
      variant="ghost"
      size="sm"
      iconOnly
      aria-label="About this field"
      icon={<CircleHelp aria-hidden />}
    />
  </Tooltip>;
  ```

  Reach for this on a case-by-case basis as you write or edit the field, not as a separate
  sweep — skip it for controls that are already self-explanatory. There's also a data-driven
  variant (`TooltipHint`/`AppTooltip` in `src/components/app-tooltip/`) backed by the "Manage
  Tooltips" CMS page, for copy a non-engineer needs to edit later — most one-off engineering
  additions don't need that.

## Commands

```bash
npm run start:admin      # or start:helpline / start:web
npm test                 # all projects; npm run test:admin for one
npm run test:docker
npm run lint:fix
npm run i18n:sync
```

## When your change outdates a doc

[`.docs-map.yml`](.docs-map.yml) declares which docs cover which code, and CI enforces it.
Adding a PostHog event without registering it in the tracked-events list fails the build —
either update it, or apply the `docs:skip` label with a reason.

Wiki edits do **not** need a hand-rolled second PR:

```bash
git clone --depth=1 https://github.com/helloallytech/helloallytech.github.io .wiki-tmp
# edit .wiki-tmp/wiki/**
.wiki-tmp/scripts/wiki-pr.sh "<url of this PR>"     # prints the Wiki-PR: trailer to paste
```

`.wiki-tmp/` is gitignored. The wiki PR merges when this one does.

## Canonical docs

The [Ally Developer Wiki](https://tech.helloally.ai) is the source of truth for platform
architecture and SDLC rules (product practice now comes from the Context Library) —
[this repo's page](https://tech.helloally.ai/#/wiki/repos/ally-web.md) ·
[architecture](https://tech.helloally.ai/#/wiki/platform/architecture.md) ·
[contributing](https://tech.helloally.ai/#/wiki/contributing/guide.md) ·
[working with the Context Library](https://tech.helloally.ai/#/wiki/contributing/planning-with-context-library.md) ·
[how the docs system works](https://tech.helloally.ai/#/wiki/contributing/docs-system.md).

> ⚠️ The wiki is **public**. Never add secrets, credentials, IP addresses, internal
> hostnames/domains, or cloud region details to it.
