# Session update: MESH4 + RO1 (router on) + PL1 (parts layout), one session (17 Dec 2026)

> For the session already running MESH4. Paste: **Read ~/Desktop/ally/ally-platform/docs/agents-v2/PROMPT-MESH4-PLUS.md and do what it says.**

Your scope grows. You now own three pieces of work, in this one session:

| Piece | Brief | Branch | PR |
|---|---|---|---|
| **MESH4** model and cost tools | `chunk-mesh4.md` | `feat/agents-v2-mesh4` (your current worktree) | its own |
| **RO1** fix M12-2 and the routed-call findings, then switch the router on | `chunk-ro1.md` | `fix/agents-v2-ro1`, in a second worktree from `origin/master` (`../ally-platform-ro1`) | its own, opened first |
| **PL1** the real parts layout (F8 finished) | `chunk-pl1.md` | `feat/agents-v2-pl1`, branched from your MESH4 branch | its own, stacked on MESH4 |

Read `chunk-ro1.md` and `chunk-pl1.md` now, and copy them and this file into the right worktrees in your first commit on each branch.

## 1. Answers to Stop 1 (MESH4)

**Tool list:** approved as posted. Register the two existing write tools rather than adding new ones. Threshold OK: under $0.05 runs, $0.05–$1 confirms, over $1 refused. Default sample 10, at most 20. Creator only.

1. **Layout:** you'll build the real parts layout yourself in PL1. For MESH4, keep the AI and cost block a self-contained component on the slot contract, with "Undo to last published" in its header, and keep the section → part map in **one** place that PL1 and the Copilot both use.
2. **Router off:** you'll fix it in RO1. Until RO1 is merged, a model test or compare is refused before it runs, with the server's reason (wording in `TEXTS-MESH4.md`). Write the code so model tests work as soon as the router is on, with no MESH4 change. Run those tests for real in step 4 below.
3. **Per-part spend:** add the part column in RO1 (its item H). MESH4 reads it if present and falls back to the grouped card ("Answering: knowledge, instructions, lists and sessions together") if not.
4. **Per month:** inside the one cost function. Show the basis ("based on N replies in the last 30 days"); too few replies → say so, no number.
5. **Sample window:** keep 30 days; word the card "chats from the last 30 days". If someone says "last week", say what it will use.
6. **Bench scores:** "No test-bench score yet" where there's none. Per-model bench runs are a MESH5 note.

## 2. Order

1. **Finish MESH4's parts that don't need the router** (you're on these now). Post its texts.
2. **RO1 A–H** in its own worktree: M12-2 first (it's a schema cause: strict mode needs `additionalProperties: false` and every property required), then crisis-describe, crisis switches, pinning and app name, pricing, Live and bench records, one switch, the part column. Open the RO1 PR when A–H pass. You now own `ally-be/src/llm/`, the router, `model_calls` and `ally-ai/app/core/llm/` for this.
3. **PL1**: mockups first, then build on top of MESH4.
4. **Router on, locally** (RO1 §3): top-up from me, bench crisis row without the fallback, switch jobs one at a time. Then run, with the router on: MESH4's model tests and compare, and MESH3's four checks (a part's model in a live reply, a safety-model change, Apply and rollback on a live MT bot, 3-large answers).
5. Merge `origin/master` into each branch (merge, never rebase), re-run tests, open or update the three PRs. RO1 first, then MESH4, then PL1.

## 3. Rules (on top of PROMPT-MESH4.md, which still holds)

- Three branches, three PRs, one commit per cause or item, tags `[RO1]`, `[MESH4]`, `[PL1]`. Never mix tags in one commit.
- Still never touch the main checkout, its Docker stack, `ally_local` or ports :8001, :8081, :3001. A full test is running there.
- Pause for me only at: MESH4's stops, PL1's mockups and texts, RO1's top-up / bench over $1 / migration / switching a job on / anything touching crisis wording or models. Carry on with the next item while you wait.
- Model spend under **$5** across all three without asking; show the cost before anything over $0.25.
- Crisis suite and RX1 risk set 3 of 3, every language, before each PR, and with the router on before you call RO1 done.
- Production and staging switch-on is mine: RO1 ends with a Key day checklist for me, not a switch.
- **Never merge, never force-push.**

## 4. Reporting

One line per finished item. Every few items, a 5-line summary: done, waiting on me, blocked. At the end, a 10-line summary covering all three PRs.
