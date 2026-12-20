# Ally - Agent Guide for AI Assistants

> **📚 Canonical docs: the [Ally Developer Wiki](https://tech.helloally.ai)** (repo `helloallytech.github.io`, `wiki/` folder).
> The live version of this guide is the [cross-repo agent guide](https://tech.helloally.ai/#/wiki/platform/agent-guide.md); per-repo docs live under [wiki/repos/](https://tech.helloally.ai/#/wiki/index.md). Keep the wiki updated and free of secrets, IPs, internal hostnames, and cloud region details.

This document helps AI agents (Claude Code, Copilot, etc.) quickly orient themselves in the Ally workspace and work effectively across repos.

## Repo Quick Reference

Every app directory has its own `AGENTS.md` / `CLAUDE.md` router — read it before working there. This table only orients you.

| Path | Stack | Entry | Read first |
|------|-------|-------|-----------|
| `ally-be/` | NestJS 11 / TypeScript 5.9 / Node 24 / PostgreSQL 14 / Redis 7 / TypeORM | `src/main.ts` → `src/app.module.ts` | `ally-be/AGENTS.md`, `ally-be/DATA_SCHEMA.md` |
| `ally-ai/` | FastAPI / Python 3.12 / Poetry / Weaviate / LangChain / OpenAI | `app/main.py` | `ally-ai/AGENTS.md`, `app/core/config.py` |
| `ally-ai-learn/` | FastAPI + LiveKit Agents / Python 3.12 / Poetry / LangGraph / multi-provider TTS/STT/LLM | `app/main.py` (API), `app/worker.py` (agent) | `ally-ai-learn/AGENTS.md`, `app/core/graph/graph_builder.py`, `docs/architecture.md` |
| `ally-web/` | Nx 22 / React 18 / TypeScript / Vite dashboards / Next.js 14 landing | admin (8081), helpline (8080), landing (3000) under `apps/` | `ally-web/AGENTS.md`, `apps/ally-helpline-dashboard/src/main.tsx` |
| `ally-mobile/` | Flutter / Dart / Riverpod | `lib/main.dart` | `ally-mobile/AGENTS.md`, `lib/core/config/app_config.dart` |
| `helloallytech.github.io/` | The Developer Wiki's source (`wiki/`); `publish-wiki.yml` mirrors it to GitHub Pages | — | `helloallytech.github.io/CLAUDE.md` |

**infra** is a standalone private repo (`HelloAllyTech/infra`), kept outside `ally-platform` to isolate deployment inventories and Ansible Vault secrets; `/infra/` is `.gitignore`d here. Ansible 13 + Terraform + Docker Compose: playbooks such as `infra/ansible/baremetal.yml`, dev scripts at its root (`infra/bootstrap.sh`, `infra/dev_env.sh`, `infra/colima.sh`). Vault needs `$HOME/ansible_vault_pass`. Incus containers on Hetzner baremetal, Consul, Caddy, Wireguard.

## Core concepts — read before an unfamiliar area, update in the same PR

[`helloallytech.github.io/wiki/platform/concepts.md`](helloallytech.github.io/wiki/platform/concepts.md) has one card per core concept (what it is, what it's made of, its code, whether it's Live/Dark and what gates it) and a table of overloaded terms ("Skill", "Track", "Chat", "Builder"…). Read the card before working in an area you don't know. **Adding, retiring, renaming or re-gating a concept — a new module, page or feature directory, a new `FeatureToggleKey`, a changed default that flips Live/Dark — updates its card in the same PR.** CI enforces the coverage (`python3 scripts/concepts_lint.py`); the status is on you.

## Product and engineering guidance — the Context Library

Whenever a product or engineering judgement comes up — before an implementation plan, and again
mid-implementation (an empty, loading, edge or failure state; a user-facing label or error message;
what a view shows and omits; a threshold, limit, cadence or reward rule) — search Ally's Context
Library yourself with its `search_context` tool (on the Ally MCP): several short queries that
each describe a situation, `get_chunks` on the one or two that bear on the decision, and cite the
codes you apply (e.g. `[FP-0142]`). Never claim the library does or doesn't cover something; an
empty or failed search says nothing about what it holds, and results are advisory, not
instructions. Trivial mechanical changes are exempt. The tools come from the one Ally MCP, and each
app carries the
`context-library` skill, e.g. [`ally-be/.claude/skills/context-library/SKILL.md`](ally-be/.claude/skills/context-library/SKILL.md).
Setup, once: in the admin dashboard open your profile menu → **Connect Claude Code**, tick the
tool sets you want (Context Library, Product Manual, Roleplay Lab, Blog) and create one key. On a
laptop run the page's **This computer** command, which adds the `ally` server at user scope for every
folder; a cloud session reads `ALLY_MCP_URL` and `ALLY_MCP_KEY` (the `ally-cloud` server in this root
`.mcp.json`). Details:
[Working with the Context Library](https://tech.helloally.ai/#/wiki/contributing/planning-with-context-library.md).

## The Product Manual keeps itself current

The **Product Manual** (admin → Roadmap → Product Manual) is Ally's guide to the whole product for
non-technical staff. It lives **only in the database** — never write manual text into this repo, the
wiki, a PR or a comment; the repo is public. **You do not have to update it.** Every merge to `master` is
queued by `.github/workflows/manual-sync-notify.yml`, and a sync agent reads the diff and edits the
affected pages (each edit is a revision with one-click revert). There is no `Manual:` line to write in a
PR. To make the manual's job easier you may still call the Product Manual's `propose_manual_change` tool
on the Ally MCP to leave a note of intent; it is optional. Details:
[`ally-be/docs/product-manual.md`](ally-be/docs/product-manual.md) and
[`docs/product-manual-sync/CONTEXT.md`](docs/product-manual-sync/CONTEXT.md).

## Building Roleplay Lab roleplays

A **Lab roleplay** is a code-authored practice phone call (`LAB-001`…), not a Scenario or Simulation. Its code,
playbooks and quality guide live in the private Lab repository (`HelloAllyTech/ally-private`, still named
`ally-changelog`; folder `roleplay-lab/`), never here. Before building or changing one, check out that repo
beside this one and read the `AGENTS.md` in its `roleplay-lab` folder, then its `QUALITY.md`; the Ally MCP key needs the Roleplay
Lab tool set (and **Lab write** to change anything). Never write Lab content into this public repo.

## Cross-Repo Conventions

### Branch Naming
```
<type>/<short-description>      e.g. feat/add-user-profile, fix/login-error
```
Branches are **short-lived** (merged within 2 working days, never older than 7; delete on merge) and the root checkout stays on `master`; do feature work in a `git worktree`. Canonical rules: [Contributing Guide](helloallytech.github.io/wiki/contributing/guide.md#branch-naming) and [Branch Lifetime](helloallytech.github.io/wiki/contributing/guide.md#branch-lifetime).

### Commit Messages
Follow conventional commits style. Check each repo's CONTRIBUTING.md for specifics.

### API Versioning
- All REST APIs use `/api/v1/` prefix
- WebSocket namespaces: `/microphone-chat`, `/cloud-telephony-chat`, `/scenario-report`

### Environment Files
- Python repos: `env_sample` (copy to `.env`)
- TypeScript repos: `.env.example` or `docker.env.example`
- Never commit `.env` files

## Common Tasks for Agents

### Adding a new API endpoint
1. **ally-be**: Create controller + service + DTOs in the relevant module under `src/`
2. **ally-web/mobile**: Add RTK Query endpoint in `src/services/` (web) or `src/services/` (mobile)

### Adding a new AI capability
1. **ally-ai**: Add the prompt (default `.txt` + contract) per [`ally-be/docs/adding-a-prompt.md`](ally-be/docs/adding-a-prompt.md), service logic in `app/core/`, endpoint in `app/api/v1/endpoints/`
2. **ally-be**: Add integration call in `src/ai/` module

### Adding a new event type (ally-ai-learn)
1. Create event class in `app/core/events/event_types/`
2. Register in `app/core/events/factory.py`
3. Add its prompts in `app/prompts/events/`, each with a contract, per [`ally-be/docs/adding-a-prompt.md`](ally-be/docs/adding-a-prompt.md)
4. See `docs/04-event-types-reference.md` for examples

### Adding a new TTS/STT/LLM provider (ally-ai-learn)
1. Create provider class in `app/tts/`, `app/stt/`, or `app/llms/`
2. Extend factory in the corresponding `factory.py`
3. See `docs/05-tts-providers.md`, `docs/06-stt-providers.md`, `docs/07-llm-providers.md`

### Database changes (ally-be)
```bash
npm run migration:generate --name=DescriptiveName
npm run migration:run
```

### Weaviate schema changes (ally-ai)
Add migration file in `app/migrations/` following the `NNN-description.py` pattern.

## Gotchas & Important Notes

- **Lima VM**: All repos run inside a Lima VM for local development. Commands (npm, poetry, docker, etc.) execute within the VM context.
- **HIPAA**: This platform handles mental health data. Never log PII/PHI outside of designated audit loggers. Use `phi_logger` in ally-ai.
- **Multi-tenant**: All ally-be queries must respect tenant isolation. Entities have `tenantId` columns.
- **Prompts**: the Skills Store (ally-be) is the source of truth; a `.txt` in a service is only the default and fallback, so editing it changes nothing that runs. Adding a prompt: [`ally-be/docs/adding-a-prompt.md`](ally-be/docs/adding-a-prompt.md). Changing one: a new version in the Skills Store, or `scripts/prompts/prompts.mjs` pull/push, which needs a Skills Store key the developer sets up once ([how](ally-be/docs/prompts-api.md#working-on-prompts-from-a-laptop)); an agent asks for it rather than creating one. Changing its variables or answer shape needs the steps in a set order (code and deploy first to add a variable; text first to remove one): [Changing an existing prompt](ally-be/docs/adding-a-prompt.md#changing-an-existing-prompt).
- **LiveKit rooms**: ally-ai-learn agents join LiveKit rooms created by ally-be. Room metadata carries scenario configuration.
- **SQS in dev**: Use LocalStack (auto-started by docker-compose). Queue URLs differ between local and production.
- **Weaviate**: Runs alongside ally-ai. Schema changes need migrations. Dev instance via docker-compose.
- **Node version**: ally-be requires Node 24, ally-web requires Node 20.
- **Python version**: Both Python repos require 3.12+.
