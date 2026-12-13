# Changelog: LAB-001, Priya the night before a mock test

Newest first. Every version gets an entry: what changed, why (the runs, feedback and numbers that showed it), and what to watch in the next runs. Claude Code reads this before changing Priya, and checks the next version's numbers against what the last entry expected (the `roleplay-lab` skill).

## 0.2.1

- **Changed:** her pins move to the skill observer 1.1.0, inner state 1.1.0 and character actor 1.1.0, so her runs report signals: how far she got, what the counselor did, and any fallback replies. What she says and does is unchanged.
- **Why:** so her runs can be compared version by version, and with other roleplays.
- **Watch:** that new runs carry signals (`lab_roleplay_stats` for LAB-001). Nothing in how she plays should change.

## 0.2.0

- **Changed:** built from eight shared ingredients. Her observer prompt takes its behaviour list from the shared skills vocabulary, and her persona's safety paragraph starts with the persona card's label. Her rules, secrets, thresholds and report wording are unchanged.
- **Why:** to start the shared ingredient layer from a roleplay that already worked.
- **Watch:** the observer's labels, and her answer when asked about her safety.

## 0.1.0

- **First version:** four agents (actor, mind, skill observer, report) and two secrets, opening at trust 0.45 and 0.70.
