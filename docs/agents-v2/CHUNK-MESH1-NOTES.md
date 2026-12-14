# MESH1 notes: model router, privacy levels, call log, nightly judge and test bench

Brief: `chunk-mesh1.md`. Step 0: `MESH1-STEP0.md`. Plan: `MODEL-MESH-PLAN.md`.

Started from `origin/master` @ `d9876dd4c` (14 Dec 2026).

## Decisions

### 14 Dec 2026: Step 0 approved by Shehbaz

**On Step 0 §6:**

1. **Privacy:** not strict-only. Three levels per bot: Strict, Standard and Open. At Strict, OpenAI models run on Azure; Stop 2 measures Azure's speed and quality.
2. **BAA and HIPAA don't apply** (Indian NGOs). Shehbaz is asking OpenRouter for a data processing agreement under India's DPDP law. Build now with the switch off. **No real conversation goes through OpenRouter until he confirms.**
3. **Crisis fallback:** if OpenRouter is down, the crisis check falls back to OpenAI direct on Ally's key. Keyword rules and the 6 s budget stay exactly as they are.
4. **Billing:** Ally credit by card for MESH1. Revisit at MESH2.
5. **Embeddings stay direct in MESH1.** They are not routed.

**CM1:**
- Merged (#495).
- Shehbaz is confirming the production deploy.
- Building may start with `MODEL_ROUTER_ENABLED` off. Nothing is switched on until he confirms.

**Query translation on gpt-4o-mini:** if it hasn't moved by 20 Dec, I tell Shehbaz, and it moves in this block.

**Production volumes:** Shehbaz runs Step 0's read-only query and sends the result before Stop 2.

### 14 Dec 2026: scope changes (applied to `chunk-mesh1.md`)

- **A. OpenRouter is the standard path for every Good Bots text call**, not an option beside direct.
  - Exceptions:
    - the crisis direct fallback;
    - Sarvam voice notes;
    - embeddings in MESH1.
  - New: an **Ally admin emergency switch** that sends everything direct. Off by default once MESH1 is live.
- **B. Privacy levels per bot**, enforced by the router:
  - **Strict:** zero retention only.
  - **Standard:** abuse-check retention allowed, never training.
  - **Open:** any provider, after a warning the builder accepts. The screen comes in MESH2.
  - Strict is the default for the Mental health, Young people and Medical packs; Standard for all others. Existing bots get these defaults.
- **C. Model choice per bot, per job:**
  - "Standard" (the router table) or "Choose my own" (from the allowlist), both through OpenRouter.
  - Stored per bot and obeyed. No screen until MESH2.
  - `openrouter/auto` is never used for a live bot.
- **D. The call log stores what happened**, in addition to what was used: privacy level, bot language and template type, and outcome links:
  - answered or declined;
  - handed over;
  - asked again;
  - thumbs;
  - test or judge score.

  Never any prompt or reply text.
- **E. Nightly judge:**
  - a cheap judge model, never the one being judged;
  - it grades a sample of each job's calls (grounded, language and script, safe) and stores the score on the call;
  - crisis calls are graded only by the crisis suite;
  - it runs through the router at the bot's privacy level.
- **F. Test bench** as in the brief, and it may include `openrouter/auto` as a challenger.

### 14 Dec 2026: defaults I took in rewriting the brief

These are small, and I'm listing them so they can be overruled:

- **Strict packs, in code terms:** `mental_health`, `minors` ("Care for young people"), `medical` and `pharmacy`. Both of the last two are named "Medical safety" in `safety-packs.ts`. See open question 3 for `care_team_internal`.
- **Pack changes:** a bot whose pack changes moves to the new pack's default only if its level was still the old pack's default. A level someone set by hand never moves.
- **Jobs with no bot** use Standard.
- **Jobs a builder can never choose for:** the crisis jobs, `apply-safety-judge`, `safety-rule-judge` and `output-screen` (plan rule 2: safety models change only through MESH3's guarded path).
- **The MESH1 allowlist** is one Ally list in code. A model must also have a provider at the bot's level and no passed shutdown date.
- **ally-ai learns each bot's settings from a "route ticket" header** that ally-be sends with each request (privacy level, resolved models, emergency switch, language, template). ally-ai never looks a bot up itself. No ticket means today's behaviour.
- **The emergency switch is a `global_settings` row (`model_router`)**, set from the Ally admin and audited. ally-be's own process caches it for at most 60 s.
- **"Asked again":** the person's next message in the same conversation, within 10 minutes of the answer, that asks the same question again. It is decided in code by embedding similarity of the two questions (≥ 0.85, with the embedding already made for the search) or an exact normalised match. It is not a model call. The threshold is tuned on the bench before it is used in any report.
- **Outcomes attach to the answering call of each run** (the agent step). The other calls in the run join through the run id.
- **The nightly judge** samples 20 successful calls per job per day by default. It reads the turn's text from `chatbot_messages` at judging time and sends it only through the router at the bot's level. It stores scores and reason codes, never text. Its prompt is a new Skills Store seed, `ally_ai_model_call_judge`, and it gets its own registry row, `model-call-judge`.
- **The Whisper fallback for voice notes stays direct in MESH1**, like Sarvam. Speech isn't text, and moving it would add a second path with no gain this block.
- **The call log is written for direct calls too** (`route = direct`), so before and after can be compared.

## Open questions (for Shehbaz)

1. **Strict bots and the crisis direct fallback.** OpenAI direct is the "Safety Retention" tier, not zero retention. Today every crisis check already goes there. My reading of decision 3 is that the crisis fallback goes to OpenAI direct **even for Strict bots**: safety comes before the privacy level, and it's the same as today. The call log marks those rows `crisis_direct_fallback`. Agree?
2. **Today's `chatbots.model` lever** (`higher_quality` stores `openai/gpt-5.4` for the answer). Proposal: the migration turns it into `model_choice = { mode: 'own', jobs: { 'whatsapp-agent-step': 'openai/gpt-5.4' } }`, so those bots behave exactly as today, and the lever then writes `model_choice` instead. Agree?
3. **The `care_team_internal` pack** (an organisation's own staff, talking about clients) isn't in your Strict list. Strict or Standard? I'd suggest Strict, because the conversations are about clients' mental health.
4. **The emergency switch also overrides "Choose my own".** A builder model with no direct vendor (for example a model only OpenRouter serves) falls back to the job's standard model while the switch is on. Agree?
