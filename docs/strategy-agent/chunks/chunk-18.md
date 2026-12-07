# Chunk 18: Switch over and remove the old engine

**Read first:** `CONTEXT.md`; `port-langgraph.md` §7; notes from chunks 13–17.

## Goal

Every run kind runs on LangGraph, the old engine's thinking code is gone from ally-be, and the shared
parts are documented for the Product Hub.

## Build

1. **Every kind on `ai`**, then **remove the switch** and its setting with a migration.
2. **Delete from ally-be:** the passes, research and LLM services
   (`strategy-passes.service.ts`, `strategy-research.service.ts`, `strategy-llm.service.ts`), the
   in-process tool wiring the gateway replaced, and the step, checkpoint and reaper code the
   checkpointer made unnecessary.
   **Keep:** scheduling and claims, run rows and steps the tab reads, the feed, the budget, lessons,
   themes, the digest, the API and the socket.
   **Keep `AgentToolLoop`** in `llm-agent`, because the Product Manual uses it (P5).
3. **Docs:**
   - update `spec.md` §10 (Runtime) and §11 if tables changed;
   - update `api.md` with the run contract;
   - update `CONTEXT.md`'s chunk table, and set "Current chunk" to none;
   - update the concept card's **Composed of** and **Code** lines;
   - update `ally-be/DATA_SCHEMA.md`;
   - add a short **shared parts** section to `docs/strategy-agent/port-langgraph.md`: what each part
     takes as input, and the example of how the Product Hub's interviews use it.
4. **Final eval run:** the full harness, with the report committed.

## Done when

- A fresh local stack with the toggle on for one person goes from discovery to 10 questions, answers,
  deep passes, drift and targets with no ally-be model calls except lessons, themes and the digest.
- Every `CONTEXT.md` rule still has a passing test.
- ally-ai and ally-be test, lint, typecheck and build pass, and the admin tab works unchanged.
- `notes/CHUNK-18-NOTES.md` <!-- docs-path-lint: planned --> closes the port, with lines removed versus added and library features used.
