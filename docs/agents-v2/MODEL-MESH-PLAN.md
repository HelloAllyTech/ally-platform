# Model mesh: the PRD split into five blocks (14 Dec 2026)

> Replaces the single launch in "Good Bots: Recipe + Model Mesh (PRD)". The PRD's goals stay. What changes is the order, the size of each block, and five decisions taken after the 13 Dec agent-first research (`AGENT-FIRST-RESEARCH-BRIEF.md` and its report).
> One block at a time. Each block has its own brief (`chunk-mesh1.md` to `chunk-mesh5.md`), its own switch, its own PR, and stops for Shehbaz's approval.

## 0. Status (15 Dec 2026)

| Block | Status |
|---|---|
| MESH1 | **Merged** (with the RX1 fixes). Router off everywhere. OpenRouter key saved and tested on local. First bench run (crisis only, local, $0.11): OpenRouter refused gpt-5.4-mini and gpt-6-luna with error 400; crisis passed only through the direct fallback; today's direct path missed 2 indirect crisis messages (en, kn) |
| MESH2 | **Building**, Step 0 approved 15 Dec (crisis always on Ally's key; own key hidden while the router is off; voice and search from credits; charge the uncharged ally-be calls; budget pot kept, monthly cap added; dollars). Also fixing: OpenRouter price, the 400s, provider pinning (OpenAI via BYOK at Standard, zero-retention only at Strict), Live view (key status, hedge losers not counted as failures, a row per route, bench calls marked), and the bench's bot lookup |
| MESH3 | **Built**, waiting for review, ships off (`MESH_RECIPE_ENABLED`). Step 0 approved 16 Dec. Texts approved 16 Dec. Waiting on Stop 2 (dress rehearsal report) |
| MESH3-FX | **Built**, waiting for review (`CHUNK-MESH3FX-NOTES.md`, `FIXES-MESH3.md`). The 16 Dec by-hand findings fixed at five causes: the compiled build, a re-read job with a lease, one source per list, the server decides, one cost function. Ships off |
| MESH4–5, Launch | Not started |
| Production switch-on | DPDP agreement with OpenRouter: **in place**. Still needs MESH2 merged, CM1 deployed, the bench's crisis row passing and Stop 2 approved |

Beside the mesh: FX15 (root causes of the 15 Dec tests, including the Copilot flow and layout, F8) runs now; ARCH1 later.

## 1. The five blocks

| Block | PRD piece | What a builder gets | When | Size |
|---|---|---|---|---|
| **MESH1: Router, call log, test bench** | 1, and 6's test bench | Nothing visible. Every Good Bots model call goes through one router on OpenRouter, every call is logged, and every new model is tested on our own sets | Step 0 now; build after CM1 merges | 2 to 3 weeks |
| **MESH2: Wallet, budgets and own key** | 2, and 1's own key | Caps per account, bot and conversation; alerts at 50, 80 and 100%; usage by bot and by job; run everything on your own OpenRouter key | With manager part 2 (AF1-2) | 2 to 3 weeks |
| **MESH3: Recipe** | 3 | Each part of a bot (its tables, steps, rules, knowledge, checks) can use its own model, with limits and a cost tag. Safety models change only through a guarded path | After the TE1 phases (RL1, PR1, FL1) | 3 to 4 weeks |
| **MESH4: Model tools for the manager** | 5 | The manager shows the cost of a change before it's made, tests it on past chats, compares two models head to head, and rolls back in one click | Inside AF1-2, as its own PR | 2 weeks |
| **MESH5: Shelf, designer, shared wisdom** | 4 and 6 | A library of parts; the AI writes new parts; network scores on which model suits which job | Parked. Starts only when its entry conditions are met | Not sized |

```
Now ─► CM1 (10 Jan) ─► MESH1 ─► RX1 merges ─► AF1-1 (manager: ask and show)
                                              │
       RL1 ─► PR1 ─► FL1 ─────────────────────┤
                                              ▼
                         AF1-2 + MESH2 + MESH4 ─► MESH3 ─► AF1-3 (reports)
                                                              │
                                                    MESH5 (when ready)
```

## 2. What changed from the PRD, and why

| PRD said | Now | Why |
|---|---|---|
| All six pieces in one launch behind one switch | Five blocks, each shipped behind its own switch | One launch of six pieces is the PRD's own top risk. The router and call log are needed early anyway |
| The recipe is a new list of parts | **The recipe is the TE1 bot document**, with a model, step limit, time limit and cost tag on each part | One format means one converter, one diff and one kind of change card |
| The copilot upgrade (piece 5) | **Tools of the one manager (AF1)** | There is one manager, not a manager plus a copilot |
| Shared model wisdom updates itself, fully automatic | **Proposals Ally approves**, at least for the first year | With a few hundred accounts the evidence is thin, and automatic changes could drift towards cheap models on safety |
| Starter subagents on the shelf (researcher, fact-checker, translator…) | The useful ones become **the manager's helpers** in AF1 (Reader, Writer, Checker, Translator). The shelf waits | Helpers that only read and draft are safe and cheap; a shelf needs many users to pay off |
| The data moat is network model scores | The moat is **our test data in Indian languages**: the 981-case risk set, the manager request set, "this was wrong" turns, and the test bench results | Real and growing from day one, whatever our size |

## 3. Rules every block keeps

1. **Crisis replies go out at every limit:** out of credits, at a cap, with a revoked or empty own key, during a model outage. The crisis classifier and the fixed crisis text never depend on the builder's budget.
2. **Safety models are never changed to save money.** A weaker safety model needs a plain warning, a typed confirmation and a passing crisis suite, and the manager never proposes it for cost.
3. **No conversation text, knowledge content or builder identity** leaves an account for shared learning. Scores only.
4. **No-retention, no-training providers by default.** A builder can loosen it per bot after a plain warning.
5. **Keys are never shown, logged or sent to a model.** Stored encrypted.
6. **Code decides** budgets, caps, routing and which model runs. The model never picks its own model during a chat.
7. **Existing bots behave exactly as before** until their builder or the manager changes them.
8. **Every model call added or changed has its AI task registry row** in the same change.
9. **OpenRouter is for Good Bots only.** Roleplay, analytics and other Ally products stay where they are.

## 4. Decisions for Shehbaz

1. **Own key fails mid-conversation** (revoked, empty, OpenRouter down): the bot stops with its out-of-credits message, and crisis checks and replies run on Ally's key. Agree?
2. **Ally's margin on Ally-credit calls:** OpenRouter charges no token markup but takes 5.5% on card top-ups. Pass that through at cost, or add a margin?
3. **Who reviews parts promoted to the Ally shelf** (MESH5): Ally staff only, or a clinician for anything in a safety pack?
4. **Speech, voice and image models:** OK for MESH1 to route only text and embedding models, and list the others with a direct-vendor plan, rather than promise all of them now?
5. **Pricing of builder-side turns** (manager and copilot): included in every plan up to a fair-use limit, or charged from credits from the first turn? (Same question as the manager's row 145.)

## 5. Open questions the blocks answer in their Step 0

- How many bots and templates exist today (MESH3).
- Which speech, voice, image and embedding models OpenRouter serves, and at what price (MESH1).
- The minimum evidence before shared wisdom may propose a change (MESH5).
