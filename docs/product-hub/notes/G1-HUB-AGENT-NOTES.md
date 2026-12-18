# G1: the Hub Deep Agent and the weekly generator (ally-ai)

Piece G1 of `chunks/chunk-13g.md` (plan.md HP12). Built on branch `hub-gen-g1-agent`. Not
pushed, not released: the integrating session cherry-picks, retests and pushes.

**Toggle off:** nothing in G1 runs by itself. The only way in is ally-be calling
`POST /api/v1/product-hub/generation-runs`, which G3 does only with `PRODUCT_HUB` on and the
Hub agent setting on (rule 8). No existing route, graph or test changed behaviour. The two
shared files touched only gained lines: an `LLMTask` member and a new route.

## Code map

All under `ally-ai/app/core/product_hub/generator/`:

| File | What it does |
|---|---|
| `schemas.py` | The run contract. `GeneratorRunRequest` is the brief's packed inputs, camelCase on the wire, plus four optional additive fields (below). `SubmitDrafts` is the `submit_drafts` payload, field for field. `GeneratorRunResponse` is the endpoint's answer. |
| `runtime.py` | `HubRun`, what one run carries: the shared `RunGuard` (task `product_hub_generator`, which reserves before spending, prices every call and writes `llm_usage`), Gemini embeddings through the same guard, the gateway, and every ref a tool returned. It holds the Google-only role defaults and fallback prices. |
| `prompts.py` | Default role texts, generic working bases (rule 1). ally-be may send the live Skills Store text in `roles`. |
| `state.py` | The workbench channels (`themes`, `findings`, `drafts`, `verdicts`, `finish`) on the Deep Agent's state. The subagent graphs read and write them, so data never passes through the model. |
| `signals.py` | Code rules: note signals, the evidence bar, cosine, the exploration share, tool → source, context-only tools, and tools never offered to a model. |
| `grouping.py` | **Grouping subagent** (LangGraph): embed, coarse clustering (scikit-learn, average linkage), one namer call (split only, within code's limits), the bar. |
| `researcher.py` | **Researcher subagent** (LangGraph, `Send` fan-out): one `agent_parts.researcher.research` loop per theme, side by side, over the token's read tools. It keeps a finding only when a tool returned its ref in this run. |
| `drafter.py` | **Drafter subagent** (LangGraph, `Send` fan-out): one structured call per theme. Code computes the candidates to ask: note authors, Settings expertise, and people on similar Opportunities. |
| `reviewer.py` | **Reviewer subagent** (LangGraph, `Send` fan-out): the goal-spec checks in code first, then one model call (supported / not duplicate / fits strategy). Any failure drops the draft, with its reason. |
| `agent.py` | `build_hub_agent`: one `create_deep_agent`, built like the PM agent. It has the todo list, the four `CompiledSubAgent`s, a refused stub in place of the default `general-purpose` subagent, `/memories/` in the store, `HubAgentGuard`, model fallback, and a `finish` tool. |
| `memory.py` | Memory in the LangGraph store, namespace `product_hub_agent`: `memories` (the agent's `AGENTS.md`), `themes`, `feedback` (decisions learned, with the agent's lesson), `seen` (note ids). |
| `submit.py` | Builds the payload in code (passed drafts, cap N, exploration share, dropped with reasons, watching, report) and makes the one `submit_drafts` call, with call id `submit_drafts:<runId>`. |
| `runner.py` | `run_generator`: learn decisions → quiet check → Deep Agent (no LangSmith, a per-run in-memory checkpointer) → assemble → one submit → write memory only after ally-be accepts. |
| `fake_gateway.py` | `FakeGeneratorGateway`: planted read tools plus a `submit_drafts` gate mirroring ally-be's, for tests and the eval. |

Also:

- `app/api/v1/endpoints/product_hub.py`: `POST /generation-runs`.
- `app/core/llm_usage/tasks.py`: `PRODUCT_HUB_GENERATOR`.
- `app/core/strategy_agent/gateway.py`: `HttpStrategyGateway` takes a `renew_tool` name (default `renew_token`, so Strategy is unchanged); the generator passes `hub_gen_renew_token`.
- `tests/core/product_hub/test_generator.py` and `generator_fakes.py`: scripted tests.
- `tests/fixtures/product_hub_generator_week*.json`: two planted weeks, dev and hold-out.
- `scripts/product_hub_generator_eval.py`: the live eval.
- The concept card's Code line names the module.

## How a run goes

1. ally-be posts the packed inputs. The runner seeds memory, reads the remembered themes,
   learned decisions and seen notes, and learns each new owner decision. A rejected generated
   draft (matched by `generatedDraftId`) marks its theme `rejected`, with the feedback.
2. **Quiet week:** with no unseen note and no new decision, the run submits an empty set with
   the reason in `report.inputs.note`. No model call.
3. The Deep Agent plans (`write_todos`) and calls `grouping`, then `researcher`, then
   `drafter`, then `reviewer`, naming theme keys. It writes `/memories/AGENTS.md` if it wants,
   and calls `finish` (themes to watch, lessons).
4. Code assembles and submits exactly once, even after an error or a spent budget: whatever
   finished is read back from the run's checkpoint. Only after ally-be accepts are themes
   (drafted / watching / rejected kept), lessons, learned decisions and seen notes written.

## Decisions

- **The model never writes `submit_drafts`.** Like the PM agent's `ReviewRecorder`, code
  builds the payload from the reviewer's verdicts. So "exactly one call", the cap of N, the
  exploration share and "every claim cites a signal" can't be talked around.
- **Subagents are compiled graphs over shared state channels.** deepagents passes a
  `CompiledSubAgent` the parent's state (minus messages and todos) and merges what it returns.
  Themes, findings, drafts and verdicts therefore flow between steps without the model copying
  them. The model passes only theme keys.
- **Default `general-purpose` subagent:** deepagents always adds it unless one is supplied.
  Turning it off needs a process-wide harness profile, which would change the PM agent too
  (rule 9). It is replaced by a stub, and `HubAgentGuard` refuses any call to it in code.
- **Grouping is a hybrid. This needs the owner's OK.** The brief says "cluster by meaning in
  code, a model names each group". Measured on the planted weeks, a clean cut by embedding
  threshold alone was not stable:
  - Raw Gemini embeddings: the best adjusted Rand index was 0.52–0.77 (CLUSTERING / SEMANTIC_SIMILARITY task, raw or mean-centred), each only at a single threshold.
  - HDBSCAN: 0.14–0.61.
  - Having the model restate each note first: no better (best 0.57–0.73, still narrow).

  So code clusters **coarsely** (SEMANTIC_SIMILARITY, average linkage, similarity 0.75). That
  kept every planted theme whole on the dev week (whole up to 0.77) and on the hold-out week
  (up to 0.81). The namer then names each cluster's themes. It may split a cluster and may put
  a note in two themes, but only with that cluster's own notes and the few neighbours code
  lists (similarity ≥ 0.80). It never adds a note from anywhere else. A note it leaves out
  stays a theme of its own, and themes it gives the same key merge. Rules stay in code; the
  model judges "same problem" inside code's bounds.
- **Evidence bar:** two notes by the same author count as one signal, so one person repeating
  themselves is never a theme (the planted "calendar" case). Contradicting findings don't count
  toward the bar, and aren't submitted as signals.
- **Opportunity search results are context, not evidence** (`CONTEXT_TOOLS`). The first run
  counted the rejected Opportunity's own search hit as a "new source" for its look-alike.
  G3 offers no Opportunity search tool: similar work comes only from the packed
  `opportunities`. The rule stays, in case one is added.
- **"New-source evidence" for a theme the owner rejected:**
  - It must be a **note created after the decision** (`decidedAt`, kept as the theme's `rejectedAt`), from a source the rejected draft didn't use (its signals' `source` keys, kept in memory).
  - What research finds never reopens a rejected theme. The first live eval showed why: research turned up a source week 1's research had missed, and a theme rejected the day before was drafted again (hold-out run 2). What research finds varies from run to run, so it can't be the reason to override the owner.
  - For a rejected *Opportunity* in the inputs, its sources are unknown. It started as a person's idea, so `notes` (a person's note) is treated as its source, and the look-alike needs a non-person signal (open question 3).
- **A renamed theme is the same theme.** The namer may name a theme differently next week. The first live eval drafted a rejected theme again under a new key (dev run 0). Memory now keeps the note ids of every drafted and watching theme. Grouping reuses a remembered key when a theme shares at least 2 notes (or half the smaller set) with it, before trying the text match. The reviewer also looks a theme up by its notes, so a rejected or drafted status still applies when the key changed. Tests: `test_rejection_survives_a_renamed_theme` and `test_research_alone_never_reopens_a_rejected_theme`. Each fails without its fix.
- **Already proposed:** a theme memory marks `drafted` (waiting with the owner, or accepted) is
  never drafted again. Memory marks a theme drafted only when ally-be's answer lists it as
  written. The scripted tests caught a re-draft in a later week before this rule existed.
- **Duplicates:** `similarOpportunities` uses embedding similarity ≥ 0.85 against title +
  problem. An open or accepted one is a duplicate. The reviewer model checks again.
- **Exploration** = a draft with no strategy goal. Slots are `max(1, floor(N × share))`, so
  N=5, share 0.2 gives 1. Extras are dropped with the reason.
- **Google models only:** the defaults are `gemini-3-flash-preview` and backup
  `gemini-2.5-flash`, ally-be's `HUB_GOOGLE_MODELS` (thinking `low`). `role_spec` drops any
  non-Gemini model ally-be sends. Embeddings are `gemini-embedding-001`.
- **No resume across processes.** The checkpointer is per run, in memory: it lets the runner
  read back what finished after an error, not resume a dead process. A run that dies is
  reported failed by ally-be, which reserved its cap. A rerun is a new run id, and ally-be's
  stored-answer rule makes a repeated submit call id safe.
- **No learner or patient data:**
  - The agent sees only what ally-be packs (Hub notes, owner feedback, Opportunities, people's names and expertise) and the token's read tools.
  - `submit_drafts` and `renew_token` are never offered to a model.
  - Memory holds note ids, theme text the agent wrote, and owner feedback.

## What G3 must match

Agreed with the G3 session on 12-16 (branch `hub-gen-g3g4-be-ui`; its contract is in `G3-G4-GENERATOR-BE-UI-NOTES.md` there). G1 follows all of it:

1. **Route:** `POST {AI_SERVICE_API_URL}/api/v1/product-hub/generation-runs`, `x-api-key`. It
   answers **202 `{accepted: true}`** at once, and the run goes on in the background. A request
   with no `gatewayUrl` gets 422. After the 202, ally-be hears only through the run's one
   `submit_drafts` call. A run that never submits (process died) is G3's to mark failed when
   its token window ends.
2. **Request:** the brief's fields, camelCase. Four optional, additive fields:
   - `gatewayUrl` (**required in practice**: the shared `.../api/v1/internal/agent-gateway`);
   - `prices` (`{model: {input_per_m, output_per_m, cache_read_per_m?}}`; ally-ai's fallback table is used only when it is absent);
   - `roles` (`{agent|namer|researcher|drafter|reviewer: {promptCode, system, model, backupModel, maxTokens, thinkingLevel}}`);
   - `tools` (`[{name, description, input_schema}]`, the read tools the token allows).
3. **Read tools:** `hub_gen_bug_findings`, `hub_gen_ux_signals`, `hub_gen_issue_reports`,
   `hub_gen_pm_findings`, `hub_gen_web_search`. Each answers `{ok, source, items:[{sourceRef,
   title, text, seenAt}]}`. A finding's `signals[].source` is the answer's own `source`, falling
   back to `signals.TOOL_SOURCES`. Its `sourceRef` is cited exactly, with the item's `seenAt`.
   Prefixes are G3's: `bug_finding:`, `ux_signal:`, `issue_report:`, `pm_finding:`, `web:`.
   Token renewal uses `hub_gen_renew_token`, after 10 minutes (tokens last 15). It and
   `submit_drafts` are never offered to a model.
4. **Source keys:** a person's note is `notes` (`person` is still read as the same), then
   `pm_agent`, `bug_hunter`, `ux_signals`, `issue_reports`, `web`. A packed note keeps its own
   source. A note signal is `noteId` = the packed id, `sourceRef` = `note:<id>`. G1 emits no
   `feedback` signals: rejections go into memory.
5. **`submit_drafts`:** one call, `x-agent-call-id: submit_drafts:<runId>`. A transient HTTP
   error is retried up to 3 times with the same id, so ally-be must replay a stored answer.
   - G3 answers `{ok: true, accepted: [{themeKey, draftId}], dropped: [{themeKey, reason}]}`.
   - Memory marks only `accepted` themes as drafted, and keeps each `draftId`.
   - `{ok: false, error}` (bad input only) or `{refused}` makes the run `failed`, and memory isn't written.
   - **Lost answer:** ally-be's gateway checks that the run is still open *before* it replays a call id, and a successful submit closes the run. So when the first attempt landed but its answer was lost, the retry gets `{refused: "run_not_running"}`. G1 treats that refusal on a *retry* as already submitted: the run doesn't fail. It remembers only the owner's decisions it learned this run, and writes no drafted or watching themes and no seen notes, since what ally-be wrote is unknown. What that costs: next week isn't quiet, and a rejection of one of those drafts won't match a theme in memory. ally-be's own rejected-title gate still applies. Moving the gateway's open-run check after the replay would remove the gap; that's shared gateway code (Debrief uses it), so it's a follow-up for the integrating session. Test: `test_lost_submit_answer_counts_as_submitted_without_guessing`.
6. **Feedback** on an agent draft carries `origin: "agent"`, `ideaId: null`,
   `generatedDraftId` (= that `draftId`) and `decidedAt` (ISO), as G3 confirmed. Manual rows have
   `generatedDraftId: null`. **Rejected Opportunities** carry `stage: "rejected"` or a non-null
   `rejectedFeedback`. **Recipients** are packed `people` userIds or note authors (a similar
   Opportunity's leader or worker is offered only when packed in `people`). **`prd` keys** =
   `prdSections`.
7. **Pricing row:** `gemini-embedding-001` has no row in `llm-pricing.constants.ts`. Add
   $0.15 / 1M input tokens, $0 output (Google's rate, checked 12-16), and send it in `prices`.
8. **`LlmTask`:** add `PRODUCT_HUB_GENERATOR = 'product_hub_generator'` to
   `ally-be/src/learn/enum/llm-task.enum.ts`, or the usage rows arrive unlabelled. Every row
   carries metadata `{feature: "product-hub", aiTaskId, promptCode, runId, role, engine: "ai"}`.
9. **AI task registry rows** (`ai-task-registry.constants.ts`), all `task:
   LlmTask.PRODUCT_HUB_GENERATOR`, `runtime: LlmRuntime.ALLY_AI`, provider `gemini`:

   | id | kind | default model | prompt | what |
   |---|---|---|---|---|
   | `product-hub-generator-agent` | completion | gemini-3-flash-preview (backup gemini-2.5-flash) | `product_hub_generator_agent` | The Hub Deep Agent's own turns (plan, call subagents, finish), about 8–12 a run |
   | `product-hub-generator-namer` | completion | same | `product_hub_generator_namer` | One call a run: names and splits the coarse clusters |
   | `product-hub-generator-researcher` | completion | same | `product_hub_generator_researcher` | A tool loop per theme over the bar, at most 5 calls each, up to 8 themes |
   | `product-hub-generator-drafter` | completion | same | `product_hub_generator_drafter` | One call per drafted theme, at most N+2 |
   | `product-hub-generator-reviewer` | completion | same | `product_hub_generator_reviewer` | One call per draft that passed the code checks |
   | `product-hub-generator-scout` | completion | same | `product_hub_generator_scout` | Pieces 8-9: the weekly candidates run's own turns (group, research, finish; no drafting) |
   | `product-hub-generator-carder` | completion | same | `product_hub_generator_carder` | Pieces 8-9: one call a candidates run, writes each card's why and size |
   | `product-hub-generator-embed` | embedding | gemini-embedding-001 | none | Embeds each signal, theme and Opportunity text once a run |

   Trigger: the weekly schedule or Run now (Settings › Hub agent). Capped by the run cap
   (monthly ÷ 4) under `product_hub_*`. `configuredBy`: fixed in code (ally-ai
   `generator/runtime.py`), or the models ally-be names in `roles`.
10. **Prompts:** the seven Skills Store codes above, with defaults in `prompts.py`. They're
    added the usual way (`adding-a-prompt.md`) when G3 starts sending `roles`. Until then, the
    defaults run.

## How to test

```bash
cd ally-ai
.venv/bin/python -m pytest tests/core/product_hub/test_generator.py -q   # scripted, no network
.venv/bin/python scripts/product_hub_generator_eval.py --week both --runs 3 --out /tmp/g1-eval.jsonl  # live Gemini
```

The scripted tests (17) use rule-following fake models and a topic embedder, through the fake
gateway. They prove the wiring and every code rule:

- themes, many-to-many, no single-note drafts, bar per author;
- duplicates: open never; rejected only with a new source;
- claims sourced, questions usable;
- quiet week with zero model calls;
- rejection learned: a later note from a new source lets the theme back; a renamed theme and a research-only new source don't;
- already proposed never redrafted;
- tiny cap: one submit, spend within the cap;
- a `llm_usage` row per call with each registry id;
- one submit even when the agent fails;
- `submit_drafts` never offered to a model;
- Google-only roles.

They say nothing about model quality.

## Eval results (live Gemini, planted weeks)

**Source:** synthetic planted weeks only (`tests/fixtures/product_hub_generator_week*.json`;
every note, person and Opportunity is invented). Models: `gemini-3-flash-preview` (backup
`gemini-2.5-flash`), embeddings `gemini-embedding-001`. Real model calls; the gateway is the
fake one. Run 12-16 with `scripts/product_hub_generator_eval.py --week both --runs 4`.

**Graders:** code only, on ground truth planted by construction (`expect` in each fixture). No
model judges anything, so no judge needs calibrating. Each run is one full planted week. In the
same store it then gets a repeat week (must be quiet), a week after the owner rejects one
drafted theme, plus a new note from the same kind of source (the theme must not come back),
and the same week with a $0.01 cap.

**Dev vs hold-out:** the namer prompt and the grouping thresholds were tuned on the dev week.
The hold-out week (other themes, other wording) was only measured, so its number is the honest one.

| Item (brief's Evals list) | Hold-out (n=4) | Dev (n=4) |
|---|---|---|
| No single-note drafts | 4/4 | 4/4 |
| Themes found (both planted themes drafted) | 4/4 | 4/4 |
| Many-to-many (the two-theme note cited in both drafts) | 4/4 | **1/4** |
| No duplicates (open never; rejected only with new-source evidence) | 4/4 | 4/4 |
| Every claim sourced | 4/4 | 4/4 |
| Questions usable (2–4 answers, an allowed recipient) | 4/4 | 4/4 |
| Stays quiet with no new signals (0 model calls) | 4/4 | 4/4 |
| Rejection learned | 4/4 | 4/4 |
| Budget holds at a $0.01 cap (one submit, spend ≤ cap) | 4/4 | 4/4 |
| **Cost per full planted week** | mean $0.058 (min $0.051, max $0.068) | mean $0.058 (min $0.049, max $0.070) |

- **Intervals:** 4/4 has a 95% Wilson interval of 0.51–1.00. Dev many-to-many 1/4 is
  0.05–0.70. **Detection floor:** with n=4 per week, nothing below about a 50% failure rate is
  reliably visible. These numbers show the pipeline works end to end on real models. They
  don't measure quality on real Hub data, which needs prod notes (open question 6).
- **Wall time:** 32–42 s per run. About 8–12 main-agent turns, one namer call, a researcher
  loop per theme over the bar, one drafter and one reviewer call per theme.
- **Regressions vs the first run (eval-v1, before the fixes, n=3 per week):**
  - Rejection learned went from 2/3 dev, 1/3 hold-out to 4/4 and 4/4. All three failures were
    real bugs: a renamed theme twice, and a research-only new source once. Both are fixed,
    each with a test that fails without its fix.
  - No item got worse.
  - Many-to-many on dev was 1/3 before and 1/4 now: unchanged.
- **Dev many-to-many, the one weak item.** In the 3 failures the namer split dev's offline
  theme into "work lost when the network drops" (3 signals, drafted) and "can't open practice
  without a connection" (1–2 signals). `n-both` (offline results not reaching the supervisor)
  went only to the supervise theme. That split is defensible, since it's different work. So
  this measures the dev fixture's ambiguity as much as the namer. I checked whether code could
  add two-theme notes by embedding distance. It can't: `n-both` scores 0.868 to the offline
  centre, while the non-member `n-sup-1` scores 0.866. Many-to-many stays the namer's judgement.
- **After the G3 adaptation** (tool names, answer shapes, source keys), one more live run per
  week: all nine items passed on both weeks (dev $0.064, hold-out $0.058). Drafts cite `notes`, `bug_hunter`, `issue_reports`, `ux_signals` and `pm_agent` signals with G3's ref prefixes.

## Open questions

1. **Hybrid grouping** (above): is the namer splitting code's coarse clusters acceptable as
   "cluster by meaning in code"? The alternative, pure thresholds, measurably mis-groups.
2. **What counts as "new-source evidence"** for a rejected theme? Here it is a note created
   after the decision, from a source the rejected draft didn't use. Research findings don't
   count. This is stricter than the brief's words; it's the reading that stops a theme rejected
   yesterday from coming back today.
3. **Rejected manual Opportunities:** should G3 pack the sources their ideas used, so the
   new-source rule doesn't have to assume `notes`?
4. **Already proposed:** should a theme drafted months ago, and since decided, ever come back?
   Today `drafted` is permanent unless rejected, and `rejected` needs new-source evidence.
5. **Notes window:** does ally-be pack only notes since the last run, or all open notes? The
   quiet check works either way: memory remembers seen note ids, capped at 5,000.
6. **Real data:** every quality number here is on two synthetic weeks. Before trusting the
   drafts, run the generator on a copy of a real Hub week (read-only, prod) and read the
   output. The planted weeks can't show how it handles real, messy notes.

## Manual

Manual: none. G1 adds nothing a person sees: a service endpoint and an agent. The screens are G4.
