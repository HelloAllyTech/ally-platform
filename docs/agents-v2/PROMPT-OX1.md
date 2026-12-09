# Session prompt: OX1 (a professional builder: redesigned workspace, copilot and exact answers)

> Open a new Claude Code session from the main checkout (`cd ~/Desktop/ally/ally-platform && claude`), Default mode, and paste: **Read ~/Desktop/ally/ally-platform/docs/agents-v2/PROMPT-OX1.md and do what it says.**

0. **Pull the latest master first**, in the main checkout: `cd ~/Desktop/ally/ally-platform && git checkout master && git pull origin master`. Say the commit, and check MM1 and CP1 are in it; if not, stop and tell me. If the pull fails, stop and tell me; don't force anything.
1. Set up your own worktree from that master, then work only there:
   `git fetch origin && git worktree add ../ally-platform-ox1 -b feat/agents-v2-ox1 origin/master && cd ../ally-platform-ox1`
   After the pull, don't change files in the main checkout or any other worktree.
2. Read `docs/agents-v2/CONTEXT.md`, then `~/Desktop/ally/ally-platform/docs/agents-v2/chunk-ox1.md`. Copy the brief and this file into the worktree's `docs/agents-v2/` in your first commit. Tag commits `[OX1]`.
3. Do OX1: redesign the builder workspace (Create → Build and Fine-tune) to be far easier and as polished as AiSensy, WATI Astra and Botpress, with the copilot, exact answers, questions it can't answer yet, "Used" chips and crisis numbers with a last-checked date. Work as a top product designer first and then as the engineer who builds it: follow the brief's "How to work" section in order (people, audit, teardown, principles, flows, directions, mock, test, build to the mock). Stop 1 with Step 0: the people and jobs, the audit, the competitor teardown, baseline timings, principles, flows, the capability map and the plan. This block builds features only; anything that's answer-quality or speed tuning goes in your notes for Q5, not into this branch.
4. SP2 may be building beside you in `../ally-platform-sp2`; don't touch the crisis path, alerts or the crisis classifier. Own database and ports, off Docker (E2E and manual testing use it). When I say a quiet eval run is on, pause AI calls.
5. Follow the brief's stops; send each to me and wait.
6. When done: `CHUNK-OX1-NOTES.md`, `PR-OX1.md`, the Progress row; push, open the PR with `gh pr create`, watch CI with `gh pr checks --watch`, fix failures on the branch. **Never merge.**
