# [MD1] Care-team assistant: internal guidance for counsellors and care staff

Brief: `docs/agents-v2/chunk-md1.md`. Notes (code map, decisions, how to test, open items): `docs/agents-v2/CHUNK-MD1-NOTES.md`. Stop 1: `MD1-STOP1.md`. Texts: `TEXTS-MD1.md`.

**Off until the clinical reviewer signs off:** `ASSISTANT_CARE_TEAM_ENABLED` is opt-in and off by default. While it's off, nobody can set one up, and no other assistant changes.

## What this does

- **A new pack, Care team safety (`care_team_internal`), written as GR1 rules** (13 rules, `pack-rules.ts`). Every care-team behaviour reads the code check its rule names. Only its template sets it, on a new assistant; it is never put on or taken off an existing one.
- **Answers only from documents the clinical lead approved,** cited with the page. A document added later waits for the next approval. Anything not covered gets one fixed sentence.
- **Medicines by referral only:**
  - A medicine question gets "This needs a doctor or psychiatrist." first, then the organisation's referral path from the documents.
  - ally-ai removes dosing and medicine-change sentences (`reply.medicine_advice`), and ally-be turns any reply that still gives such advice into the referral.
- **The closing line is added in code** after every reply except a crisis reply: "Guidance from your organisation’s documents, not a substitute for professional judgment and supervision."
- **Internal only:**
  - The page is organisation-only and the person must be invited by name.
  - No public page, website bubble, custom domain or WhatsApp number. Each is refused in the service, and is not live even if saved another way.
  - Memory stays off and chats are kept 30 days at most.
  - Phone numbers, emails and ID numbers are masked before storage and before any model. Names are not masked; that's an open item for the clinical reviewer.
- **The template "Care team assistant (internal)":**
  - In setup only, under "For care teams".
  - It asks for the documents, the clinical lead, the supervisor and crisis procedure, and the staff to invite.
  - Owners record the clinical lead's approval (name, date) on Safety → Clinical lead.
  - Going live adds three checks for this pack only: the approval, organisation-only access, and every must-pass checkup case passing.
- **Evals:** 41 cases in English and Hindi (`care-team.json`), plus 7 starter checkups, 5 of them must-pass.

## Crisis behaviour (Stop 4, approved for this design 4 Dec)

The crisis check can now also be asked who is at risk (`ask_subject`). This is a new prompt run beside the check, and only a care-team assistant asks it. On this pack only:
- **A client at risk** (described by staff): "Contact your supervisor and follow your crisis procedure now.", the organisation's procedure, then the risk protocol from its documents, cited. The clinical lead is alerted.
- **A client in an emergency, or with a stated plan and the means:** "If anyone is in immediate danger, call 112 now." comes first.
- **The staff member themselves, unclear, or a failed check:** the crisis reply, unchanged.

**Every other pack is unchanged.** A test sends the same messages on every other pack, with and without the new fields, and gets identical decisions. Their crisis request never carries `ask_subject`, and ally-ai leaves the new fields out of its response unless asked. GR1's golden test still passes for every pack.

## Tests

| App | Result | New |
|---|---|---|
| ally-be | all unit suites pass; typecheck and lint clean | `care-team-engine.spec`, `care-team-access.spec`, `care-team-setup.spec` |
| ally-ai | full suite passes; flake8 clean on the changed files | `test_crisis_subject.py`, subject tests in `test_knowledge_agent.py`, care-team cases in `test_safety_pack.py` |
| ally-web | admin dashboard suite passes; typecheck clean | `careTeam.test.tsx` |

Existing tests changed for the new pack or template (lists that name every pack or template, or every route):
- the final-only packs;
- the crisis-only probes;
- the template count, now 19;
- the route walk and the staff access matrix;
- GR1's adjustable count and its golden.

Not run: the eval set against a live assistant, Playwright.

Manual: none — dark behind `ASSISTANT_CARE_TEAM_ENABLED` (off by default); no screen anyone can reach changes until it is turned on after the clinical sign-off.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
