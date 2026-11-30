## UX2: Making an assistant — one clear path, nothing hidden, nothing lost

The 27 Nov create review (`docs/agents-v2/UX-REVIEW-CREATE.md`) watched three people make an assistant: one gave up, one needed a workaround, one took 45 minutes with help. This PR fixes what they hit, for owners who should be able to make an assistant in minutes and keep improving it, including a non-technical 40-year-old. Brief: `docs/agents-v2/chunk-ux2.md`. Notes, decisions and the end-to-end results: `docs/agents-v2/CHUNK-UX2-NOTES.md`. All new wording, approved 29 Nov: `docs/agents-v2/TEXTS-UX2.md`.

**Before merging:** master is 53 commits ahead of this branch; merge master in and rerun the suites.

**Deploy order:**
1. ally-ai first: two new routes (`/api/v1/builder/setup-answers`, `/api/v1/builder/rows`), one changed check (reply script).
2. Then ally-be: no new tables; one existing migration guarded (see Reviewers).
3. Then ally-web.
4. Publish four prompts to the Skills Store: `ally_ai_builder_setup_answers` (new), `ally_ai_builder_rows` (new), `ally_ai_agent_system` (changed: reply in the person's script), `ally_ai_builder_change` (changed: rule 3 clarified).

### What owners see
- **The way in.** "Assistants", newest first, one "New assistant" button (on a phone: "New assistant · on a computer"). An email with no account is told to ask their Ally contact.
- **Read first, then ask only what's missing.** After the website or documents are read, the example's questions are answered from them, each with where it came from; the owner only answers the rest.
- **One home with a checklist.** Five stages, each item's real state, and one "What's next" card. The assistant has a face: its initial or logo in the organisation's colour, and its greeting.
- **Nothing said is lost.** "Your answers" shows every setup answer as typed and what it became. An answer that describes shifts, slots, tables or classes has **Turn into {list}**: the entries are shown (guessed times marked) and added in one click. Meera's exact sentence gave 12 correct shifts.
- **What it reads from:** every page and document, what was learned from each, and why one couldn't be read.
- **Tell Ally in your words.** Questions get answers, not proposed changes; safe changes (a greeting) are no longer refused; a stated fact can be kept in What it knows. Safety changes are still refused, and the refusal names the rule.
- **The safety test** runs in every language the assistant speaks, retries a failed case once, and shows what was sent and what it said.
- **Turning it on** ends on a calm screen: its link, QR code, Copy link and one next step.
- **The Inbox** tab shows who's waiting, unread chats and a green dot while someone is chatting. Share → WhatsApp says "See WhatsApp chats (n) · n live now".
- **Team:** invites only for emails that already have an Ally login (decided 27 Nov); one role choice; the author can hand over.
- **Readable:** 16px reading text on the home and setup screens; empty states say what goes there and give the one action; the review's glossary words everywhere.

### What people chatting see
- **Crisis information (approved 28 Nov).** Assistants without the Mental health pack show one line, "Need urgent help? 112 · 14416" (tap to call), with the full block under "More help". Helplines and every error screen keep the full block. Nothing hides it; crisis replies are unchanged.
- **Sign-in in the assistant's language** when the page is left on "auto" (a Hindi-first assistant signs people in in Hindi).
- **Replies in the person's script:** Devanagari in, Devanagari out; a Hinglish reply to a Devanagari message is sent back once to be rewritten.
- **The memory question** is its own small card with two buttons, after the person's second message, never stuck onto an answer.

### Safety
- Crisis replies and the crisis check are unchanged. The compact line never removes the numbers; the full block is one tap away and always on helplines and errors.
- No write without a yes: "Turn into entries" shows the entries (each dry-run against the list's rules) and writes only on Add.
- Tell Ally still refuses removing the crisis reply, hiding the numbers and weakening the pack (checked with the real model).
- Access control: team invites need an existing login; nothing widens who can chat.

### Testing
- Automated suites pass on every commit (pre-commit runs ally-ai pytest, ally-be jest, ally-web vitest).
- **End-to-end, 29 Nov, local stack on this branch with real models:** five personas in a real browser at 1440 and 390, axe on every new screen. Meera 15/15, Sunita (Hindi chat page) 17/17, Arjun (phone, helpline) 10/10, owner sharing 12/12, org admin 5/5. axe: 0 serious or critical issues. Glossary scan of ten owner screens: clean.
- **Found and fixed by the run:** Share crashed for an assistant whose page isn't saved yet; the header "more" menu's dots were squeezed into a dash; repeated details in the entries preview; old words in nine places.
- **Not run:** the organisation logo upload (behind the "Users" feature, off for both local accounts; worth one look on staging); Meera's full journey timed unaided; dark mode.

### Reviewers
- **Edited migration:** `1700000000000-AddDialogueLengthToScenarioStates.ts` now checks the `scenarios` table exists before altering it, so an empty database builds from all 835 migrations (the brief asked for this). Databases that already ran it never run it again. This breaks the "never edit a merged migration" rule on purpose; please agree or ask for a new migration instead.
- **Pre-existing, not changed:** `inbox.pg.spec.ts` fails 2 of 5 on master too (its mock returns `null` scope). Reported in the notes.
- **Follow-ups (not in this PR):** first replies of about 60 words with "Tell me more" (needs a use-case-suite run; replies are ~130 words today); "7 pm" shown as "evening" on the callback card (needs a list field); the helpline's approved "our listeners" decline when nobody replies.

Manual: proposal 6f01fc2f-283a-4d0f-93a5-1b667c5d1476

Docs-Skip: posthog-events — `OrgInDepth.tsx` only swaps hex colours for tokens (master's colour-literal check); no analytics event is added or changed.

Manual test plan: `docs/agents-v2/TEST-PLAN-UX2.md`.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
