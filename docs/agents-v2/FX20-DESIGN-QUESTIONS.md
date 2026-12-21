# FX20 design questions

Proposals, not builds. Each needs Shehbaz's decision.

## B2. Models no one has tested on a part's job

`MODEL_JOB_FIT` records what is known: Haiku failed the agent step (T20-1), and gpt-5.4-mini runs it (the direct default; the routed JSON errors were B3). Every other allowlisted model × part job is **untested**. Today an untested model is still offered. A failure falls back direct (B1), so a person still gets an answer, but the bot pays for two calls and gets today's model.

- **Option 1 (built, default):** offer untested models; the bench fills in the record over time.
- **Option 2:** offer only models that passed; until the bench runs, the agent step offers only gpt-5.4-mini.

Cost of Option 2's bench: about 9 models × 8 jobs on the reply-check set, about $1–2. That's over the $0.25 pause, so it's shown first.

## B5 / T20-3. Is "passes without fallback" a gate for routing anything near safety?

Crisis jobs always go direct in real use. Their routed form only runs on the bench, hedged to direct. On the 20 Dec bench, recall was 100% in all 12 cells, but three cells needed the direct hedge (Standard + hi: 24 rescued; Strict + en: 2; Strict + mr: 1 run of 4) because OpenRouter's `gpt-6-luna` calls were cancelled as too slow.

- **Gate:** a model is offered for any route near safety only when the bench passes without fallback. Then the next step is a faster model or a longer hedge, re-benched (cost shown first).
- **Information only:** the bench reports it; crisis stays direct whatever it says.

Recommendation: **gate**. A safety route that needs the direct rescue isn't a route, it's latency.

## D2. List labels in every language the bot lists

The brief asks that a list the bot fills has labels for each bot language. Lists and fields have one `label`/`name`, with no per-language form. Options: (a) a `labels: {lang: text}` map on lists and fields (a migration, and every screen and tool reads it); (b) the bot translates labels at reply time with the translate helper (no migration, a small cost per turn, labels may drift). Recommendation: (a), after FX20, as its own chunk; until then the who-field rule (D2) is built and the labels rule is not.

## G3. Credits "conversations" vs Usage "Answering"

The Credits page groups spend by who paid (a bot's budget: "conversations"), and Usage groups it by what it was for ("Answering" includes Try it and checkups on the answering model). Both are right for their question, but they read as the same thing. Options: (a) rename Usage's group "Answering (conversations and tests)"; (b) split Usage's Answering into "Conversations" (what Credits and the limit count) and "Tests". Recommendation: (b), one figure per meaning, from the cap counters' scope rule.

## T20-24. Granting clinical sign-off to yourself

**Seen (20 Dec):** an admin with user management gave themselves the clinical sign-off toggle (`PATCH /users/:id/feature-toggles`) and then signed off a shelf part. Not built: the brief says propose only.

**Proposal:** a clinical sign-off grant takes two people.
- Granting the clinical sign-off toggle to **anyone** makes a pending grant, not a live one. A second admin who already holds clinical sign-off approves it. The person who asked can never approve it, and neither can the person it is for.
- **The first holder:** while nobody holds it yet, a platform owner grants it directly, and the grant is logged as such.
- Removing the toggle stays one-person and immediate. Taking a power away is always safe.
- **Audit:** who asked, who approved and when go in the existing audit log. The Users screen shows "Waiting for a second approval".
- **Cost:** a `feature_toggle_grants` table (a migration, so a pause), one endpoint to approve, and one line on the Users screen.

**Options:**
1. **Two people** (recommended). Clinical sign-off says a clinician checked what a person at risk may read, so one admin shouldn't be able to make themselves that clinician.
2. **No self-grant only:** anyone else can grant it alone, but nobody can grant it to themselves. Cheaper and needs no migration, but two admins can still grant it to each other.
3. **Leave as is** and rely on the audit log.

**Decision needed from Shehbaz:** 1, 2 or 3.

## T20-11. A shelf part's update

**Cause:** there is no update path. The update row opens the add card, and adding installs a second copy with renamed keys (`events_2`).

**Proposal** (no migration):
- **Server:** `GET/POST /shelf/:bot/updates/:useId`.
  - The preview shows the installed version against the current one, list by list: fields added, changed and removed, plus rule changes.
  - Apply edits the installed part in place. Fields go through `ListDefinitionsService.addField`/`updateField`/`archiveField`, and a field that holds values is archived, never dropped. Rules are overwritten by key and steps are replaced. Then the same use's `version` is bumped.
  - On a live bot the update waits for Publish, like an add.
- **Web:** an update card with before and after. The update row never opens the add card.
- **Guard:** an update never saves a new use, never installs lists, never makes `_2` keys, and the card shows both versions.
- **Size:** about a day, with tests. **Decision needed from Shehbaz:** build it in FX20, or in a later chunk.
