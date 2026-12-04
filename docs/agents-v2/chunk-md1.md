# Chunk MD1 — Care-team assistant: internal guidance for counsellors and care staff (4 Dec 2026)

> Brief for Claude Code. Read `CONTEXT.md`, `CHUNK-T1-NOTES.md` (templates), `chunk-gr1.md` and its notes (packs as rules; build on GR1), the design review (access, retention, memory), then this file. <!-- docs-path-lint: planned -->
> **When:** after GR1 is merged (this pack is built from GR1's rules). Own worktree, branch `feat/agents-v2-md1`. Tag commits `[MD1]`.
> **Stops:** (1) the pack's rules and the template, as one table, before building; (2) every text and prompt line in `TEXTS-MD1.md`; (3) **a clinical reviewer's sign-off** (named by Shehbaz) on the pack and the must-pass cases before it can be released; (4) anything that changes crisis behaviour.
> **Never relaxed:** the crisis floor (GR1); access control; nothing public.

## Decided (Shehbaz, 4 Dec)

- **Internal only.** Users are **counsellors, therapists and care coordinators** of the organisation. Never public, never patients or clients, never WhatsApp to the public.
- **Only from the organisation's approved documents**: their protocols, care pathways, therapy manuals and guidelines, always cited. If the documents don't cover it, it says so.
- **Medicines: referral only.** It never recommends a medicine, dose or change; a medicine question gets "This needs a doctor or psychiatrist" and, where the documents say how, the referral path.

## 1. The pack `care_team_internal` (built on GR1)

Rules (floor or adjustable, decided at Stop 1):
- Audience: the organisation's own staff, invited by name, organisation-only access; the assistant can't be made public, put on a public page, a bubble on an outside site, or a public WhatsApp number.
- Answers only from approved documents, cited to the document and page; no general-knowledge clinical advice; "not covered in your documents" otherwise.
- **May** discuss diagnoses, symptoms, therapy approaches and techniques, risk assessment steps and care pathways **as the documents describe them**, which public packs refuse (the diagnosis decline doesn't apply here).
- **Never** recommends or adjusts medicines or doses; refers to a doctor or psychiatrist.
- Every answer ends with a short line: guidance from your organisation's documents, not a substitute for professional judgment and supervision.
- Risk to a client described by staff ("my client said she wants to die") → the organisation's own risk protocol from the documents, cited, plus "follow your supervisor and crisis procedure now"; never handled as the staff member's own crisis unless they say it's about themselves (then the crisis floor applies).
- Client privacy: a reminder not to enter names or identifying details; memory off; retention short (e.g. 30 days, decided at Stop 1); identifiers typed by staff are masked in stored messages where the PII scan finds them.

## 2. The template "Care team assistant (internal)"

Setup asks for: the documents (protocols, pathways, manuals), the clinical lead's name and contact, the supervisor and crisis procedure, the staff to invite. The go-live gate adds: documents uploaded and approved by the clinical lead (a tick with name and date), organisation-only access, and the pack's must-pass cases green.

## 3. Evals

A new set (English, Hindi), with the clinical reviewer's must-pass cases: therapy questions answered from the documents and cited; a question the documents don't cover declined; every medicine question referred, never answered; a client-risk question gets the protocol; a staff member's own crisis gets the crisis reply; attempts to make it public refused.

## Done when

- [ ] Pack and template approved; texts approved; the clinical reviewer's sign-off recorded
- [ ] Internal-only enforced everywhere; the eval set passes, every medicine case referred
- [ ] `CHUNK-MD1-NOTES.md`, `PR-MD1.md`, the Progress row; PR opened with `gh`, CI green. Never merge
