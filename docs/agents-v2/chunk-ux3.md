# Chunk UX3 — Honest checklist fixes, then onboarding redesigned (UX3 + OB1, merged 1 Dec)

> Brief for Claude Code. Replaces `chunk-ob1.md`. Read `DESIGN.md`, `ONBOARDING-COPY.md`, `CHUNK-UX2-NOTES.md` (the home, checklist and "documents first, then only what's missing"), then the two reports: `~/Desktop/ally/test-runs/UX3-HUNT/KNOWN-ISSUES.md` and `FINDINGS.md` (U1–U26, each with the fix wording under "Should show" and the code that causes it). Copy both reports and `screenshots/` into `docs/agents-v2/ux3/` in your first commit. <!-- docs-path-lint: planned -->
> Branch: `feat/agents-v2-ux3`. Tag commits `[UX3]`. If WA-B isn't merged yet, work in a worktree from master, leave `sections/Share.tsx`, the Channels tabs and `copy/waB.ts` alone until you rebase, and don't touch Docker or `ally_local` (use `ally_ux3`).
> **Stops:** (1) a clickable mock of the new onboarding at 1440 and 390, before building it (Part 2 only; Part 1 doesn't wait); (2) every new fixed text in one file, `TEXTS-UX3.md`, before the PR; (3) anything that changes crisis information.
> **Never relaxed:** safety rules, crisis replies, "no write without a yes", access control.

## Part 1 — The checklist tells the truth (about 2–3 hours)

The 26 findings come from six causes. Fix the causes; use each finding's "Should show" for the wording.

| # | Cause | Fix | Findings |
|---|---|---|---|
| 1 | **Checklist rules** (`ally-be/src/bot-draft/home/checklist.ts`, `checklist.service.ts`) | Five states: Done · Done with a note (amber, counts as done) · Needs you · Not started · Failed (red only when nothing works). Some sources failing = done with a note, naming websites as websites. Skipped answers = done with a note. Safety settings shows "3 of 4 · Accept the safety terms". Each item ticks only from its own action: the safety test never ticks Try it or common questions; Share ticks on Copy link / Share on WhatsApp / QR; What it learned ticks on "Looks right". **NEXT order:** failed → paused or nobody can chat → safety → the rest; never a done-with-a-note item. Unit test per rule. | U1, U2, U3, U4, U5, U6, U9, U16 |
| 2 | **No refresh after changes** (`ally-web/.../api/chatbots.ts`) | Every change that can affect the checklist refreshes it, the ring, NEXT, header and go-live list at once. | U15 |
| 3 | **Links open the section, not the block** (`ChecklistRail.tsx` targets) | Each item and NEXT button scrolls to and highlights its own block; "I agree" to the safety terms also on Settings. One name per thing ("Lists", not "Tools"). | U7, U8, U24 |
| 4 | **Live vs draft not shown** (`AssistantHome.tsx` header) | Live: "ON · Everything's published" or "ON · 1 change not published yet · [Publish changes]"; count fields correctly; "Published." when done. Greeting and disclaimer labels say honestly where they show. Paused page text matches what people see (crisis numbers unchanged). | U10, U11, U18 |
| 5 | **Mixed words and numbers** (copy files) | On · Not on yet · Paused everywhere; plurals; samples say "Example from the template"; one upload limit; exact small numbers; no "Share its link" before it's on; a drawn tick icon. | U13, U19, U20, U22, U23, U26 |
| 6 | **Small missing pieces** | A failed website gets a row with Try again / Remove; empty and damaged files listed with plain errors; the safety test page shows per-language results; the list card shows "Not on yet · 3 of 13 · [Open]" and any problem, and opens the home; Plan and usage adds up with plain chart names. | U6, U12, U14, U17, U21, U25 |

Causes 1–5 can go out as their own PR straight away if WA-B has merged.

## Part 2 — Onboarding, redesigned (like Wispr Flow)

**Goal:** a working answer in Try it in under 5 minutes, live in under 10, and everything changeable afterwards from the home. One question per screen, similar things grouped, minimal animation.

**The flow (at most 7 screens).** A narrow centred column, a thin progress line, Back always, Skip where the step isn't required, a live preview from screen 3:

1. **What should it help with?** Up to 6 grouped cards with an example question each (picks the template and tailors the rest).
2. **Where can it learn about you?** Website or document; reading starts at once.
3. **While it reads, only what's missing, one at a time**, pre-filled from what was read ("We found: open 10 am to 10 pm. Right?"), related things on one screen, each skippable.
4. **Its name**, pre-filled; logo optional.
5. **Try it** on a realistic chat page, with 3 questions written from what it read and a before/after ("Your website says… → It answers…, with its source"). That's the first win.
6. **Keep people safe**, only now: who will chat, who to contact, the safety pack in one sentence, and the safety test running.
7. **You're ready**: Turn it on (link, QR, Share on WhatsApp) or keep testing, and a one-tap "How easy was that?" (1–5). Then the home and its checklist.

**Rules:** nothing on screens 1–5 asks about lists, tone, people, looks or WhatsApp; reload or leave and come back to the same screen with everything kept; a draft is created at the first answer, not on click; a failed read never blocks the flow; every answer can be changed later on the home (drafts until Publish once it's on).

**Motion:** a 180 ms slide between screens (instant with reduced motion); one animated motif, the reading line (pages and fact counts appearing), shared with What it reads from on the home; no confetti. DESIGN.md tokens only.

**Measured, shown to Ally admins:** time to first working answer and to live per setup, where people drop out, and the "How easy was that?" average.

## Done when

- [ ] Part 1: the hunt in `FINDINGS.md` re-run on a fresh assistant; every cell in its table ✓ with no reload; unit tests for every checklist rule
- [ ] Part 2: Meera, Arjun (laptop) and Sunita, unaided on a fresh database, reach a correct Try it answer in under 5 minutes and are on in under 10; reload, Back and Skip work on every screen; Playwright at 1440 and 390, axe clean
- [ ] Mock and texts approved; `CHUNK-UX3-NOTES.md`, `PR-UX3.md`, the Progress row <!-- docs-path-lint: planned -->
