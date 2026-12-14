# Journal: LAB-001, Priya the night before a mock test

Every revision Claude Code has tried on Priya, newest first, shipped or not (the revision journal, ING-025). An entry says what was tried, the runs, feedback and numbers that led to it, what should move and by how much, what the runs then showed (`lab_compare_versions`), and what it taught.

Read this before changing Priya, together with the Lessons of the ingredients she uses and the cookbook (ING-017). Settle any `shipped` entry whose version now has enough runs before trying something new, and never repeat a revision that was reverted or abandoned without a new reason. The `roleplay-lab` skill has the steps.

## LAB-001-REV4 · 0.2.2 · unmeasured

- **Tried:** Her call plumbing (the opening line, the warm lane after every counselor turn, the report) moves to the call loop ingredient (ING-026), pinned at 1.0.0. Her agents, prompts, rules and report are unchanged.
- **Because:** Nine new roleplays needed the same loop, so it was extracted from hers.
- **Expected:** Nothing a player or a number would notice; her tests are unchanged and pass.
- **Result:** Unmeasured: it changes where code lives, not how she plays. 0.2.1's revision (REV3) is still settled by comparing 0.2.0 with 0.2.1, or 0.2.2, which plays the same.
- **Learned:** Nothing yet.

## LAB-001-REV3 · 0.2.1 · shipped

- **Tried:** Her pins move to the skill observer 1.1.0, inner state 1.1.0 and character actor 1.1.0, so her runs report signals: how far she got, what the counselor did, and any fallback replies. What she says and does is unchanged.
- **Because:** So her runs can be compared version by version, and with other roleplays (run signals, ING-023).
- **Expected:** Every new run carries signals (`lab_roleplay_stats` for LAB-001). Turns, length and endings stay as they were.
- **Result:** Waiting for runs. Settle once 0.2.1 has 10 runs: `lab_roleplay_stats` shows whether they all carry signals. 0.2.0's runs carry none, so `lab_compare_versions` LAB-001 0.2.0 → 0.2.1 can compare only endings, length and turns.
- **Learned:** Nothing yet.

## LAB-001-REV2 · 0.2.0 · unmeasured

- **Tried:** Built from eight shared ingredients. Her observer prompt takes its behaviour list from the shared skills vocabulary, and her persona's safety paragraph starts with the persona card's label. Her rules, secrets, thresholds and report wording are unchanged.
- **Because:** To start the shared ingredient layer from a roleplay that already worked.
- **Expected:** She plays as she did: the observer's labels and her answer when asked about her safety are unchanged.
- **Result:** Unmeasured: shipped before runs carried signals.
- **Learned:** Nothing yet.

## LAB-001-REV1 · 0.1.0 · unmeasured

- **Tried:** First version: four agents (actor, mind, skill observer, report) and two secrets, opening at trust 0.45 and 0.70.
- **Because:** The Lab's first roleplay, to show that a roleplay can be its own multi-agent design.
- **Expected:** A counselor who listens well opens both secrets in one call; one who rushes to advice opens neither.
- **Result:** Unmeasured: shipped before runs carried signals.
- **Learned:** Nothing yet.
