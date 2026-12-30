---
title: Dead Code Tracking
tags: [contributing, quality, cleanup, ci]
summary: How Ally finds unused code in the Python and TypeScript repos, why new dead code fails a PR, and what to do when the tool is wrong.
last_reconciled: 2026-12-30
---

# Dead Code Tracking

Unused code costs every reader, human or agent, who has to work out whether it matters. `scripts/dead_code.py` finds it and stops more from piling up.

## How it works

1. **Scan.** One scanner per repo, tuned to that repo's frameworks. Only deletable things are reported: functions, classes, methods, imports (Python); files, exports, types (TypeScript). Never variables, enum members, duplicate exports or dependency lists.
2. **Ratchet.** `scripts/dead-code-baseline.json` lists today's known dead code. A finding not in it is new. On a PR the check then compares against the PR's base branch and fails only on findings the PR itself adds (`--base`, which CI passes). Dead code that is already on master is listed in the report as "already on the base branch" and does not block anyone, so one commit that lands unused code cannot turn every other PR red. Whoever added it is the one to delete it. The same check also runs on every push to master, against the commit before the push, so a direct commit that leaves unused code goes red at that commit instead of surfacing on someone else's PR. Old debt never blocks anyone.
3. **Publish.** Every Monday the `Dead code` workflow groups the findings by module and sends them to the PM Agent (`POST /v1/pm-agent/signals/dead-code`, platform service key). The PM Agent's `code_health` lane can turn a module into a card, and an admin accepting the card files the roadmap ticket: one ticket per module. The roadmap is the cleanup queue. Each item says how the scanner reached it (`[knip: import graph]` or `[vulture: name match]`), and the agent verifies by that method before proposing a cleanup. Nothing is filed automatically, and nothing is filed while the PM Agent is off.

## Commands

```bash
pip install 'vulture==2.14'                            # Python repos
(cd ally-be && npm ci)                                 # TypeScript repos: knip is a pinned devDependency
python3 scripts/dead_code.py --repo ally-ai            # report
python3 scripts/dead_code.py --repo ally-web           # report (knip; needs `npm ci` in ally-web first)
python3 scripts/dead_code.py --check                   # every finding not in the baseline
python3 scripts/dead_code.py --check --base origin/master  # what CI runs on a PR: only what your branch adds
# TypeScript repos borrow your node_modules to scan the base, so `npm ci` once is enough
python3 scripts/dead_code.py --update-baseline         # after a cleanup, commit the smaller file
python3 scripts/dead_code.py --publish                 # what the weekly job runs (needs ALLY_BE_API_URL and ALLY_BE_API_KEY)
```

## How the TypeScript scan is tuned

`knip` runs from each repo's own `knip.json` (never `npx -y`; the script runs `npx --no-install knip`). Raw knip on these repos reports hundreds of false positives, because most of what loads code is not an `import`. The configs fix that at the source:

- **ally-be**: entry points are `src/main.ts`, TypeORM's `data-source.ts`, every migration, entity (`*/entity/*.entity.ts`, loaded by glob), seed, backfill and `scripts/` file (run by name from `package.json`), the chatbot `basics` CLI, and `*.e2e-spec.ts`. Specs are entries too, so an export used only by a test counts as used.
- **ally-web**: the admin dashboard has no `package.json`, so knip does not see it as a workspace. It is folded into the root workspace with its own entries (`main.tsx`, the widget loader, the bot page's `botPage/main.tsx`, Playwright `e2e/`, `*.config.*`) and its `@src`/`@components`/... path aliases are repeated in `paths`. The helpline app and the libraries are real workspaces.
- **Both**: `ignoreExportsUsedInFile` (an export used only inside its own file needs the `export` removed, not the code deleted), and in ally-web barrel (`index.ts`) re-exports are not reported (a re-export line is not dead code; an unused barrel *file* still is). Unused-dependency, unlisted and unresolved reports are switched off.

False-positive patterns seen while tuning: code loaded by glob or by name (migrations, entities, `ts-node` scripts, CLIs documented as `npx ts-node ...`), a Vite app with a second HTML entry, path aliases that only the app's own tsconfig defines, vitest setup files, and generated contracts. A symbol that only appears as a key in a `vi.mock(...)` factory is *not* a use; knip is right to flag it.

## How the Python scan is tuned

`vulture` matches names: a definition is used if its name appears anywhere in the files it reads. It audits each Python repo's `paths` (`app/`) and also reads its `usage_paths` (`scripts/`: eval harnesses, `migrate.py`, sample generators) as callers. That is the Python counterpart of knip's `entry`. Findings inside `usage_paths` are not reported. Tests are not a usage path, so code that only a test calls is still reported. Framework hooks (FastAPI routes, Pydantic validators) are covered by `ignore_decorators` and `ignore_names`.

## When a finding is wrong

A finding is a candidate, not a verdict. Dynamic dispatch (`getattr`, decorators, string-based DI) hides real use. Don't delete on the tool's word: check for callers. If the code is used, make the use visible where you can: replace a `getattr(self, f"_x_{name}")` lookup with an explicit table of handlers (the Strategy Agent eval's `FakeGateway` does this, and checks the table against its tool contract), or add the script that calls it to `usage_paths`. Only when neither fits, add an `ignore` entry in `scripts/dead-code.config.json`. Every ignore needs a `why`, and should name a file or symbol, not a whole module.

## Coverage today

| Repo | Scanner | Blocks PRs |
|---|---|---|
| ally-ai, ally-ai-learn | vulture | yes |
| ally-be, ally-web | knip | yes |
| ally-mobile | not wired (Dart) | no |
| ally-archiver | not wired (Go, `deadcode`) | no |

Findings are grouped per module for publishing: an ally-be module (`ally-be/src/<module>`), an ally-web feature folder (`group_depth` per repo in the config). Moving a dead file or symbol changes its id, so it shows as new once; re-baseline in the same PR if you move known dead code.

Static analysis cannot see which endpoints or features real users hit. The monthly [code cleanup routine](https://github.com/HelloAllyTech/ally-platform/blob/master/docs/code-cleanup/README.md) pairs this scan with production usage, asks the owner about each find, and opens the removal pull requests.
