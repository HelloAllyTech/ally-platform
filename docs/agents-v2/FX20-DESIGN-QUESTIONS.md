# FX20 design questions

Proposals, not builds. Each needs Shehbaz's decision.

## Decisions (21 Dec, Shehbaz: "approved everything")

- Every recommendation below is approved as written: B2 option 1 (as built), B5 / T20-3 (gate), D2 (a, its own chunk), G3 (b).
- T20-18: the Waiting list puts the newest hand-over first, as the brief says (built in FX20 J).
- T20-24: option 1, two people for clinical sign-off. Approved for a follow-up chunk: it needs a migration, so it is not built in FX20.
- T20-11: the shelf update path is approved for a follow-up chunk, not built in FX20.
- T20-23 (voice input) and images in replies, proposals 1 and 2: approved for a later chunk.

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

## T20-23. Voice input on the chat page

**Seen (20 Dec):** voice notes work only on WhatsApp: ally-be downloads them from Meta and has them transcribed. The chat page and the bubble have no microphone. A farmers' line that runs "often by voice" can't be tested end to end without a real number. Not built: the brief says propose only.

**Proposal:**
- A microphone button on the chat page and in the bubble. A press records up to 60 seconds in the browser (MediaRecorder), then uploads the clip to a new public route beside the page's message route.
- The route uses the **same path as a WhatsApp voice note**: transcribe, then hand the text to the turn as if it had been typed. One path, so the crisis check, the language pick and the limits all apply exactly as they do on WhatsApp.
- The person sees their words before they're sent ("I heard: …", Send / Try again). Nothing is sent unheard.
- **Privacy:** the audio is deleted once transcribed. Only the text is kept, as with WhatsApp.
- **Cost:** one transcription call per note, metered under the bot like a WhatsApp note, with a `model_calls` row.
- **Switch:** off by default, per bot. New texts for the button, "I heard", and the error and permission lines go through TEXTS first.
- **Size:** about 2 days. Most of the work is the recorder UI, mobile browser quirks (iOS Safari), and tests.

**Options:**
1. **Build it** as above, in a later chunk.
2. **Upload a voice note file** instead of recording. Cheaper, but a poor fit for phones.
3. **Not now.** Test voice on a WhatsApp test number.

**Decision needed from Shehbaz:** 1, 2 or 3.

## Images and video in replies (check for the Good Bots guide bot; not built)

**What works today.** A reply can carry a real image, video, audio file or PDF only through the **media library** and its `send_media` tool. That works on the chat page (`botPage/screens/Chat.tsx`, shown under the reply), in the bubble (the same page in an iframe) and on WhatsApp (image and video messages).

| Source | Chat page | Bubble | WhatsApp |
|---|---|---|---|
| Exact answers | Text only: no media field, served with no agent run, so `send_media` never runs | Same | Same |
| Knowledge passages | Text and one source link. A link inside the passage can reach the reply as plain text | Same | Link as text |
| Media library + `send_media` | Works | Works | Works |
| A video URL in the reply | Kept only if it appears in an offered passage (the reply check drops others). Shown as plain, unclickable text | Same | Bare URL |

**Limits on the working path:**
- One item per reply, not resent in the same conversation, and the model decides whether to attach it.
- Held back on crisis, upset, hand-over and limited turns, and for 24 hours after an at-risk flag. This is right and stays.
- Images up to 5 MB, video up to 16 MB stored. An image needs alt text. The item must suit the reply's language.
- Managing the library needs the Good Bots toggle (super-duper admins by default) and an S3 bucket.

**Missing for a guide bot that shows a screenshot or a short how-to video:**
1. **An exact answer can't attach a library item.** Proposal: an optional `media` id per exact answer, sent with it on every surface, under the same holds as `send_media`. Small; needs a TEXTS row for the editor label.
2. **Links in replies aren't clickable** on the page and in the bubble. Proposal: make https links in the reply text clickable, but only links that passed the reply check. Small.
3. **No video-link embed** (YouTube). Proposal: not now. A library video, or a clickable link, covers the guide bot.
4. **A passage can't carry an image.** Proposal: not now. Point the passage at a library item through an exact answer (1).

**Decision needed from Shehbaz:** build 1 and 2 (about a day together) in a later chunk, or not.
