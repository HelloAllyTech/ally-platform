# Chunk 17: Drift and target organisations

**Read first:** `CONTEXT.md`; `spec.md` §8; `chunks/chunk-12.md` and `notes/CHUNK-12-NOTES.md`;
`port-langgraph.md` P3; `driftCheck` in `ally-be/src/strategy-agent/service/strategy-passes.service.ts`;
`service/strategy-targets.service.ts`; `engine/strategy-targets.ts`.

## Goal

The remaining thinking runs move to LangGraph: the weekly **drift check**, and the **target
organisation** sort and research. Lessons, roleplay themes and the digest stay in ally-be (P3).

## From chunk 16 (use these, don't rebuild them)

- `ally-ai/app/core/agent_parts/researcher.py`: `research(guard, role_name, role, brief, tools,
  call_tool, submit, web_searches=…)`. The web variant needs an Anthropic researcher model and returns
  `unavailable` without one; it charges its searches up front.
- `ally-ai/app/core/agent_parts/critic.py`: `critique(material, rubric, avoid_provider)` gives a
  `CriticVerdict`. For drift, give the critic role the drift answer schema (`DRIFT_TOOL`).
- Each phase reads its text from ally-be through a gateway read tool, as the deep pass does with
  `strategy_context`. Add the drift and target parts to that tool (or a sibling) so both engines
  render the same text.
- Long runs renew their token with `renew_token`. Each write uses `x-agent-call-id` (`{run}:…`).
- `StrategyAiEngineService.deepPass` is the pattern for the ally-be side: resolve the models per
  role, sign a token for the kind's tools, make one call, book the spend, then run ally-be's own
  follow-up.
- Chunk 16's graph didn't meet the eval bars, so `deep`/`discovery` stay on `be`. Its notes list the
  next steps. Don't flip drift or target kinds without their own eval numbers.

## Build

1. **Drift graph:** re-read the sources through the gateway (releases, manual changes, metric shifts,
   new roadmap items, roleplay themes as counts), then the critic in drift mode, then issues raised
   through the gateway. It reuses the shared researcher and critic from chunk 16.
2. **Target sort graph:** sort the owner's uploaded organisations into segments and suggest a focus.
   Organisation data arrives only through the `target_orgs` tool, scrubbed as today, with people
   columns dropped at upload.
3. **Target research graph:** web research on the focus segment for a fit score, a note and sources,
   inside the share of the monthly limit the owner set (25 % by default). It uses the shared web
   researcher, and writes through a gateway tool scoped to `strategy_target_orgs`.
4. **Evals:** add a drift trap and a small target fixture to chunk 13's harness, and report the numbers.

## Done when

- With `drift`, `targets_sort` and `targets_research` set to `ai` locally, each run produces the same
  kinds of issues and target rows as the old engine on a recorded case, within its budget share.
- The harness covers drift and targets, and the numbers are in the notes.
- `notes/CHUNK-17-NOTES.md` <!-- docs-path-lint: planned --> is written and the switch is flipped for these kinds.
