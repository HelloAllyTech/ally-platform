# Ally - AI-Powered Mental Health Counselor Training Platform

> **📚 Canonical docs: the [Ally Developer Wiki](https://tech.helloally.ai)** (repo `helloallytech.github.io`, `wiki/` folder).
> Platform architecture, per-repo docs, SDLC rules, deployment, and environment setup are maintained centrally there.
> Start with [platform/overview](https://tech.helloally.ai/#/wiki/platform/overview.md),
> [platform/architecture](https://tech.helloally.ai/#/wiki/platform/architecture.md), and the
> [cross-repo agent guide](https://tech.helloally.ai/#/wiki/platform/agent-guide.md).
> Update the wiki when architecture, workflows, or environment setup change. The wiki is **public** — never add secrets, IPs, internal hostnames, or cloud region details.

## Overview

Ally is a HIPAA-compliant platform for training mental health counselors through AI-powered simulations, real-time session analysis, and peer review. The workspace is a multi-repo monorepo with 7 projects.

## Repository Map

| Repo | Tech | Purpose | Port (dev) |
|------|------|---------|------------|
| `ally-be` | NestJS + TypeScript + PostgreSQL + Redis | Core backend API, auth, multi-tenant, RBAC, WebSocket gateways | 8001 |
| `ally-ai` | FastAPI + Python + Weaviate | AI service: conversation analysis, nudges, summaries, transcription, chatbot knowledge answers | 8000 in the container; 3001 on the host in the local Docker stack (`docker-compose.local.yml`) |
| `ally-ai-learn` | FastAPI + LiveKit + LangGraph + Python | Voice-based training agent: simulated client conversations with real-time event detection | 8000 (API) + LiveKit worker |
| `ally-web` | Nx monorepo: 2x Vite+React apps | Helpline dashboard (8080), Admin dashboard (8081, also hosts the public bot page at `/chat/<id>`, a non-guessable id; old `/b/<slug>` links redirect) | 8080/8081 |
| `ally-mobile` | Flutter + Dart | iOS/Android app for counselors: live sessions, reviews, simulations | N/A |
| `infra` *(standalone repo)* | Ansible + Terraform + Docker | Infrastructure: Hetzner baremetal, AWS (ECR/SQS/S3/CloudWatch), Incus containers (`HelloAllyTech/infra`, kept outside `ally-platform` monorepo to isolate Ansible Vault secrets; `/infra/` is `.gitignore`d) | N/A |
| `helloallytech.github.io` | Jekyll | Developer hub / docs site on GitHub Pages | 4000 |

## Architecture & Data Flow

```
                    +-----------------+
                    |   ally-web      |
                    | (3 web apps)    |
                    +--------+--------+
                             |
              +--------------+--------------+
              |                             |
    +---------v---------+     +-------------v-----------+
    |    ally-mobile     |     |                         |
    |   (Flutter app)    |     |        ally-be          |
    +--------+-----------+     | (NestJS core backend)   |
             |                 | PostgreSQL + Redis       |
             +-------+--------+ SQS queues               |
                     |         +---+-------+----+---------+
                     |             |       |    |
              WebSocket/REST       |       |    |
                                   |       |    |
                    +--------------+  +----+    +--------+
                    |                 |                   |
          +---------v------+  +------v--------+  +-------v-------+
          |    ally-ai     |  | ally-ai-learn |  |    LiveKit     |
          | (FastAPI)      |  | (LiveKit agent)|  |    Server     |
          | Weaviate VecDB |  | LangGraph     |  +---------------+
          +----------------+  +---------------+
```

### Key Integration Points
- **ally-be <-> ally-ai**: REST API calls for transcription requests (via SQS), summaries, nudges
- **ally-be <-> ally-ai-learn**: SQS queue `sqs-learn-message-and-event-queue` for training events; REST for scenario reports
- **ally-be <-> LiveKit**: Server SDK for room creation/management; webhooks for events
- **ally-web/mobile <-> ally-be**: REST API + Socket.IO WebSockets (`/microphone-chat`, `/cloud-telephony-chat`, `/scenario-report`)
- **ally-ai-learn <-> LiveKit**: Agent worker connects to LiveKit rooms for voice sessions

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

## Every AI call gets a row in the AI task registry

Adding, removing or re-pointing **any** call to a model (LLM completion, embedding, transcription, speech
synthesis, image generation) adds or updates its row in
[`ally-be/src/llm/constants/ai-task-registry.constants.ts`](ally-be/src/llm/constants/ai-task-registry.constants.ts)
**in the same change**, whichever app the call lives in. Rules and recipe:
[`ally-be/docs/ai-task-registry.md`](ally-be/docs/ai-task-registry.md).

## `wiki/product/` is deprecated

[`helloallytech.github.io/wiki/product/`](helloallytech.github.io/wiki/product/) was superseded by the
Context Library: nothing in it is a gate, don't add to it and don't renumber it. Details:
[Working with the Context Library](https://tech.helloally.ai/#/wiki/contributing/planning-with-context-library.md).

## Building Roleplay Lab roleplays

A **Lab roleplay** is a code-authored practice phone call (`LAB-001`…), not a Scenario or Simulation. Its code,
playbooks and quality guide live in the private Lab repository (`HelloAllyTech/ally-private`,
folder `roleplay-lab/`), never here. Before building or changing one, check out that repo
beside this one and read the `AGENTS.md` in its `roleplay-lab` folder, then its `QUALITY.md`; the Ally MCP key needs the Roleplay
Lab tool set (and **Lab write** to change anything). A cloud session with both repos is linked at start by
`scripts/cloud/session-start.sh`, which also puts the Lab's skills in this root's `.claude/skills`. Never write Lab content into this public repo.

## Cloud sessions (claude.ai/code and the Claude phone app)

A cloud session runs on a fresh Linux VM with this repo cloned: no `.env` files, no local stack, nothing
from anyone's laptop. It is how to work from a phone with your computer off.

- **Dependencies install themselves.** The SessionStart hook in `.claude/settings.json` runs
  [`scripts/cloud/session-start.sh`](scripts/cloud/session-start.sh), which starts every app's install in
  the background (on a laptop it does nothing). Run app commands through
  **`scripts/cloud/run.sh <app> <command…>`**: it waits for that app's install and puts its CI toolchain
  on PATH (Node 24 for ally-be, the pinned Flutter for ally-mobile, no Nx Cloud for ally-web). The first
  call per app can take several minutes, so give it a 10-minute timeout. Install state:
  `cat ~/.cache/ally-cloud/*.status`, logs alongside.
- **What runs:** unit tests, lint, typecheck and builds — the commands in each app's
  `.github/workflows/test-ally-<app>.yml`. **What doesn't:** the Docker stack, migrations, e2e, and
  anything that needs an app's `.env`.
- **MCP servers** come from this root `.mcp.json`: one, `ally-cloud`, which needs only `ALLY_MCP_URL` and
  `ALLY_MCP_KEY` from the cloud environment's variables. One key (admin → profile menu → Connect Claude
  Code) carries the Context Library, Product Manual, Roleplay Lab and Blog tools.
- **GitHub:** commit to the session's own branch and open a PR; never push to `master`, which is protected by a
  ruleset (a PR, 1 approval, code-owner review, resolved conversations, seven required checks; see
  [Release Process](helloallytech.github.io/wiki/contributing/release-process.md#master-protection)). `gh pr …` and `gh issue …` get 403 through the cloud proxy; use the REST API
  (`gh api repos/HelloAllyTech/ally-platform/pulls …`) instead.
- Setting up a cloud environment: [`scripts/cloud/README.md`](scripts/cloud/README.md).

## Common Patterns Across Repos

### Authentication
- **Web/Mobile -> Backend**: JWT (access + refresh tokens), Google OAuth, OTP
- **Service-to-Service**: `X-API-Key` header
- **Multi-tenant**: Tenant isolation at entity level in ally-be

### AI/LLM
- **Primary LLM**: OpenAI (GPT models) via LangChain
- **Embeddings**: OpenAI embeddings stored in Weaviate
- **TTS Providers**: Deepgram, ElevenLabs, Google, Hume, Sarvam
- **STT Providers**: Deepgram, Google, Sarvam, OpenAI Whisper
- **Prompt Management**: the Skills Store (ally-be) holds every prompt's live versions; each service keeps a default `.txt` and a typed contract in code. Adding a prompt: [`ally-be/docs/adding-a-prompt.md`](ally-be/docs/adding-a-prompt.md). Editing one needs a Skills Store key for the `prompts` CLI: [set up once](ally-be/docs/prompts-api.md#working-on-prompts-from-a-laptop). Changing its variables or answer shape needs the steps in a set order (code and deploy first to add a variable; text first to remove one): [Changing an existing prompt](ally-be/docs/adding-a-prompt.md#changing-an-existing-prompt).

### Message Queues (AWS SQS)
- `sqs-ai-transcription-request-queue` - Transcription requests (be -> ai)
- `sqs-ai-transcription-response-queue` - Transcription results (ai -> be)
- `sqs-learn-message-and-event-queue` - Learning events (ai-learn -> be)
- `sqs-audio-upload-queue` - Audio uploads
- Dead letter queues (DLQ) for each with max retry of 5
- LocalStack for local development

### Storage
- **PostgreSQL**: Primary DB for ally-be (TypeORM, 211+ migrations)
- **Redis**: Caching, pub/sub, rate limiting, sessions
- **Weaviate**: Vector DB for ally-ai (embeddings, semantic search)
- **AWS S3**: Audio files, transcription results, media assets, env files

## Development Setup

### Quick Start
```bash
cd infra && ./scripts/bootstrap.sh   # Clone all repos
cd infra && ./scripts/dev_env.sh     # Start all services via Docker
```

### Per-Repo Commands

**ally-be** (Node.js 24):
```bash
npm install
npm run start:dev              # Dev mode with hot reload
npm run migration:run          # Run DB migrations
npm run seed:all               # Seed database
npm run test                   # Run tests
```

**ally-ai** (Python 3.12+):
```bash
poetry install
docker compose up -d           # Weaviate + LocalStack
poetry run uvicorn app.main:app --reload
make test
```

**ally-ai-learn** (Python 3.12+):
```bash
poetry install
poetry run python -m app.worker dev   # LiveKit worker (Terminal 1)
poetry run uvicorn app.main:app --reload --port 8000  # API (Terminal 2)
# Or: ./start.sh
```

**ally-web** (Node.js 22, per `ally-web/.nvmrc`):
```bash
npm install
npx nx serve ally-helpline-dashboard  # Helpline at :8080
npx nx serve ally-admin-dashboard     # Admin at :8081
npm run build:prod                    # Build all
```

**ally-mobile** (Flutter):
```bash
flutter pub get
flutter run --dart-define-from-file=env/local.env                # dev identity
flutter run --flavor prod --dart-define-from-file=env/local.env  # store identity
flutter test
```

**infra**:
```bash
cd ansible
ansible-playbook -i inventories/development/hosts.yml <playbook>.yml
```

## Code Quality & CI/CD

### Python repos (ally-ai, ally-ai-learn)
- Formatting: Black (88 chars), isort
- Linting: flake8
- Testing: pytest + asyncio
- Pre-commit hooks configured

### TypeScript repos (ally-be, ally-web)
- Formatting: Prettier
- Linting: ESLint
- Testing: Jest (ally-be), Vitest (ally-web)
- Git hooks: Husky + lint-staged

### ally-mobile (Flutter + Dart)
- Linting: `flutter analyze` (flutter_lints)
- Testing: `flutter test`
- **Never run `dart format` on this repo** — it isn't dart-formatted, and running it reformats far more than intended

### Deployment
- **CI/CD**: GitHub Actions
- **Container Registry**: AWS ECR
- **Production**: Hetzner baremetal with Incus containers, deployed via Ansible
- **CDN**: CloudFront for admin/helpline dashboards
- **DNS/TLS**: Caddy with auto-HTTPS

## HIPAA Compliance
- CloudWatch audit logging with dedicated log groups
- PHI logger in ally-ai for sensitive data
- Encrypted secrets via Ansible Vault
- Wireguard VPN for infrastructure access
- CORS disabled by default on AI services

## Key Environment Variables (shared across services)
- `OPENAI_API_KEY` - Required by ally-ai, ally-ai-learn, ally-be
- `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` - LiveKit connectivity
- `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION` - AWS services
- `DEEPGRAM_API_KEY` - Speech-to-text
- `ALLY_MCP_URL`, `ALLY_MCP_KEY` - the one Ally MCP for cloud sessions (`ally-cloud` in the root `.mcp.json`): a single key, made in admin → profile menu → Connect Claude Code, for whichever of the Context Library, Product Manual, Roleplay Lab, Blog and Ally admin tools you tick (set in a cloud environment, never committed). Ally admin acts as you across the whole admin API and is open to every platform admin (no toggle). On a laptop, add the same key with the page's one `claude mcp add --scope user … ally …` command instead
- See each repo's `env_sample` or `.env.example` for full list

## Monorepo map (short)

| Path | What it is | Local port |
|------|-----------|------------|
| `ally-ai/` | FastAPI, Python 3.12, Poetry, Weaviate. Knowledge answers, crisis check, judges, transcription | 3001 (Docker) |
| `ally-be/` | NestJS, Node 24, Postgres 14 (host :5477), Redis. Chatbot engine, WhatsApp connector, Skills Store | 8001 |
| `ally-web/` | Nx: `ally-admin-dashboard`, `ally-helpline-dashboard`, `design-system`, `shared` | 8081 / 8080 |
| `ally-ai-learn/` | LiveKit voice-training agent (LangGraph) | 8002 (Docker) |
| `ally-mobile/`, `ally-mobile-flutter/` | Counselor apps | none |
| `infra/` | Separate repo, gitignored here; `./infra/dev_env.sh` starts the local stack | none |
| `docs/` | Cross-repo docs, including `docs/agents-v2/` and `docs/context-library/` (plan and build notes) | none |

Each app directory has its own `CLAUDE.md` (mirrored with `AGENTS.md`). Read it before working there.

## Verified commands

These come from each app's CI workflow (`.github/workflows/test-*.yml`) and `package.json`. Where they differ from the older per-repo list above, these win.

**ally-ai**: Python 3.12 + Poetry. Locally, use a 3.12 venv (`uv python install 3.12 && poetry env use "$(uv python find 3.12)"`). The host Python may be newer, and the Docker image has no dev dependencies.
```bash
cd ally-ai
poetry install --no-interaction --with dev   # make install
poetry run pytest tests/ -v                  # make test (CI)
poetry run flake8                            # CI lint (blocking)
make migrate                                 # Weaviate migrations
make sync-prompts                            # push default prompts to ally-be
```

**ally-be**: Node 24.
```bash
cd ally-be
npm run start:dev
npm test -- --forceExit --detectOpenHandles   # as CI runs it
npm run test:e2e
npm run lint && npm run typecheck && npm run build
npm run migration:run
```

**ally-web**: Node 22.
```bash
cd ally-web
npm run start:admin        # :8081
npm run start:helpline     # :8080
npm test                   # nx test (all projects)
npm run lint && npm run format:check
npm run build:admin && npm run build:helpline
npx tsc --noEmit -p apps/ally-admin-dashboard/tsconfig.app.json   # CI typecheck
```

## Agents v2

Agents v2 turns Stage 1 chatbots into a LangGraph agent workspace, built in chunks. Before any Agents v2 work, **always read `docs/agents-v2/CONTEXT.md` and the current chunk brief first.**

**Current chunk: T1 — `docs/agents-v2/chunk-t1.md`** (use-case templates; H1, CR1 and CR3 merged into master), with the templates' texts in `docs/agents-v2/T1-TEMPLATE-TEXTS.md`. One session, on its own branch from master: `feat/agents-v2-t1`. Index of the Agents v2 docs: `docs/agents-v2/README.md`.

Always (from `CONTEXT.md`):

- Work only on the current chunk. If you notice something for a later chunk, write it in the notes; don't build it.
- Read the real code before you design. Match each repo's existing conventions.
- Keep v1 behaviour and the existing tests unchanged. If an existing test fails, stop and report it.
- Don't upgrade existing dependencies without asking.
- Run tests and lint before saying anything is done. Commit after each milestone.
- End each chunk with `CHUNK-NN-NOTES.md`: code map, decisions, how to test, open questions.

## Bug Hunter v2

Before any Bug Hunter v2 work, **always read `docs/bug-hunter/CONTEXT.md` and the current chunk brief first.**

## Strategy Agent

Before any Strategy Agent work, **always read `docs/strategy-agent/CONTEXT.md` and the current chunk brief first.**

## Product Hub

Before any Product Hub work, **always read `docs/product-hub/CONTEXT.md` and the current chunk brief first.**

### Saving a plan for the Product Hub

When someone says "save this plan" (or `/save-plan`), use the `save-plan` skill
([`.claude/skills/save-plan/SKILL.md`](.claude/skills/save-plan/SKILL.md)): it pushes the plan to the
`plans` branch of the private repository, and the Product Hub copies its title and summary in as a
note marked as a plan. Only when asked, and never write a plan's text into this public repository.
How it works: [`docs/product-hub/notes/PLANS-FROM-CLAUDE-CODE-NOTES.md`](docs/product-hub/notes/PLANS-FROM-CLAUDE-CODE-NOTES.md).
