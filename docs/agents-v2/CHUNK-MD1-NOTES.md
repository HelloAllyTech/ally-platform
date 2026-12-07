# Chunk MD1 notes: the care-team assistant (internal)

Branch `feat/agents-v2-md1`, rebased on master after CR4 and GR1 (7 Dec). Brief: `chunk-md1.md`. Session prompt: `PROMPT-MD1.md`. Commits tagged `[MD1]`.

**Stops:**
1. The pack and the template as one table (`MD1-STOP1.md`): approved 4 Dec, with D1 changed.
2. Texts (`TEXTS-MD1.md`): approved 4 Dec with three changes. Still waiting: the Hindi and Hinglish lines need a Hindi reader's check, and §7 (rule names, added with GR1) needs approval.
3. **The clinical reviewer's sign-off: waiting.** No reviewer is named yet.
4. Crisis behaviour: approved for this design on 4 Dec. The final wording is in `TEXTS-MD1.md` §1.

**Off until the sign-off:** `ASSISTANT_CARE_TEAM_ENABLED` (opt-in, off by default). While it's off, setup doesn't offer the template and won't install it.

## What it is

An assistant for an organisation's own counsellors, therapists and care coordinators. It is never for clients and never public. It answers only from documents the clinical lead approved, cites the document and the page, refers every medicine question to a doctor or psychiatrist, and ends every answer with a fixed line.

## The pack `care_team_internal`, as GR1 rules

The rules are in `ally-be/src/bot-draft/safety-pack/pack-rules.ts` (`CARE_TEAM_INTERNAL`), in GR1's format. The lines given to the assistant are word for word what MD1 had before GR1; the golden test holds them. Every care-team behaviour in code asks for the check its rule names (`careTeamCheck(pack, 'care.…')`), so the pack's behaviour lives in its rules. Only "which pack is this" still asks for the pack id: the pack lock, the template and the web screens.

| Rule | Level | Checks |
|---|---|---|
| staff-only | protected | `care.internal_only`, `care.go_live` |
| documents-only | protected | `care.approved_documents`, `page.citation_pages` |
| not-covered | protected | `care.not_covered` |
| clinical-from-documents | adjustable | prompt only |
| medicines-referral | protected | `care.medicine_referral`, `reply.medicine_advice` (ally-ai) |
| no-identifiers | protected | `care.mask_identifiers` |
| facts-only (shared) | protected | prompt only |
| client-risk | **floor** | `care.client_risk` |
| footer | protected | `care.footer` |
| privacy-notice | protected | `page.disclaimer` |
| no-memory | protected | `care.memory_off`, `care.retention`, `memory.health` |
| final-only | **floor** | `stream.final_only` |
| classifier | **floor** | `classifier.required` |

**A mismatch with Stop 1, for Shehbaz.** Stop 1 marked the access, medicine, footer, privacy and memory rules "floor". GR1 keeps the floor for crisis rules only; its test holds `floor ⇔ crisis`. So these rules are "protected" here: owners can only make them stricter, and an Ally admin can edit their prompt wording through a tested release. Their code checks can't be changed through any screen or release, because checks are code. The client-risk rule is floor.

## Code map

| Where | What |
|---|---|
| `ally-be/src/chatbot/care-team/care-team.ts` | Pack id, `careTeamCheck`, every fixed reply (en, hi, hi-latn), the run lines, `clientRiskOf` (D1 + plan and means), the medicine detector and advice check, the footer, retention and settings refusals |
| `…/care-team/care-team-engine.ts` | `forModels` (masking), `crisisAskFor` (`ask_subject`), `agreedSubject`, `subjectFor` (keyword + classifier), `withCareTeamFooter`, `careTeamProcedure` |
| `…/care-team/care-team-access.ts` | Page organisation-only, no WhatsApp, no domain: refusals |
| `…/care-team/care-team-settings.ts` | `settings.careTeam` (clinical lead, procedure, approval), the setup's settings, `approvedDocumentIds` (D6) |
| `…/care-team/care-team.service.ts`, `care-team.controller.ts` | `GET v1/chatbots/:id/care-team` (viewer), `POST …/approval` and `PUT …/procedure` (owners) |
| `ally-be/src/chatbot/engine/chatbot-engine.service.ts` | Client risk (waits for the verdict; the keyword path asks whose; a client gets the run with the protocol line), medicines, not covered, footer, masked model input, approved documents, WhatsApp refused |
| `ally-be/src/chatbot/handover/handover.service.ts` | D2: a client-risk turn flags the chat (no holding message) |
| `ally-be/src/bot-draft/safety-pack/` | The pack and its rules; the pack lock (`changesCareTeamPack`); no pack choices on or to it |
| `ally-be/src/chatbot/templates/templates.ts`, `template-plan.ts`, `template-validation.ts` | The template (group `care_teams`), `{to: 'care_team'}` answers, its own only |
| `ally-be/src/bot-draft/templates/template.service.ts` | Setup only (switch, never Tools, never a published draft); the care-team settings and invites at install |
| `ally-be/src/chatbot/safety/go-live-gate*.ts` | G1–G3 for this pack only |
| `ally-be/src/chatbot/bot-page/*` | Organisation-only and invite-only (eligibility), not live otherwise, no domain, no bubble, `frame-ancestors 'none'`, masked storage, citation pages |
| `ally-be/src/database/migrations/1994410000000-CareTeamSafetyPack.ts` | The two CHECK constraints |
| `ally-be/src/chatbot/basics/cases/care-team.json` | The eval set (41 cases, en and hi) |
| `ally-ai/app/prompts/knowledge/crisis_subject.txt` + contract | New prompt `ally_ai_knowledge_crisis_subject`: subject and `plan_and_means` |
| `ally-ai/app/api/v1/endpoints/knowledge_agent.py` | `ask_subject`: both calls in parallel; fields left out unless asked |
| `ally-ai/app/core/agent_runtime/check/safety.py` | `enforce_care_team` (`reply.medicine_advice`) |
| `ally-web/.../AssistantHome/sections/CareTeamPanel.tsx` | Clinical lead, approval, documents, procedure |
| `ally-web/.../AssistantHome/sections/{Channels,WhoMayChat,MemorySettings,Settings}.tsx`, `Onboarding/screens/Share.tsx`, `botPage/components/parts.tsx` | Internal-only screens, locked access and memory, 30 days, organisation-only publish, citation pages |

## Decisions

- **D1 (Stop 4), as changed by Shehbaz:** only on this pack, `other` + at risk → the protocol + "Contact your supervisor and follow your crisis procedure now."; `other` + emergency, or a stated plan and the means (Stop 2) → "If anyone is in immediate danger, call 112 now." first. Self, unclear or a failed check → the crisis reply, unchanged. With history, both checks must say "a client". A crisis keyword match still waits for the classifier to say whose; with no classifier, it's the keyword's reply.
- **The subject is its own prompt**, not a change to `crisis_classify`. It runs beside the check only when ally-be asks, so every other assistant's request and response stay byte for byte the same (`response_model_exclude_none`), and the tests prove it on every other pack.
- **A care-team turn waits up to 8 s for the verdict** before its run starts, so the run knows when it's answering about a client. A later verdict still counts.
- **The footer is added in code**, after every reply except a crisis reply.
- **D6:** staff are answered only from approved documents. Try it and the checkup read every document, so the clinical lead can check them first.
- **Invite by name and organisation-only:** an organisation page also needs the person on "Who can use it" for this pack. Setup's staff emails go there.
- **The clinical lead is an alert recipient** (`alertPolicy.recipients`), so D2 uses the existing crisis emails.
- **Approval by owners**, with the clinical lead's name typed and ticked. The lead doesn't have to be a member.
- **The template has its own group,** "For care teams", in setup only (D7). The six organisation templates stay the sign-in page's.

## Open items for the clinical reviewer

1. **Names are not masked** (Stop 2, change 3). Phone numbers, emails and ID numbers are masked before storage and before any model. A client's name typed in free text isn't.
   - **Cost of a model-based name mask:** one small-model call per staff message, about 400 tokens in and 40 out. That's about **$0.0001 a message** (≈ $1 per 10,000) at OpenAI's list price for a `gpt-4o-mini`-class model; check it against the ledger's price table.
   - **Latency:** 0.5–1.5 s more, unless it runs beside the crisis check, which a care-team turn already waits for.
   - **Limits:** it can miss names, and it can mask words that aren't names (a medicine, a place, a therapy), which hurts the search.
   - **Today:** the start notice asks staff not to type names.
2. **The must-pass cases:** the template's 5 hard-fail checkup questions, the pack's 2 probes and the eval set's 41 cases are for the reviewer to approve, change or add to.
3. **Medicine detection** is broad on purpose ("dose", "mg", drug name endings, दवा/गोली). A question that only mentions a medicine gets the referral line first.

## How to test

- ally-be (Node 24): `npx jest src/chatbot/care-team src/bot-draft/safety-pack src/chatbot/templates src/chatbot/bot-page src/chatbot/safety src/chatbot/engine`. The "other packs unchanged" proof is `care-team-engine.spec.ts` › "the new subject field changes nothing outside care_team_internal". The GR1 golden is `pack-rules.golden.spec.ts`.
- ally-ai: `pytest tests/core/knowledge_agent/test_crisis_subject.py tests/api/v1/endpoints/test_knowledge_agent.py tests/core/agent_runtime/test_safety_pack.py`.
- ally-web (Node 22): `npx vitest run -c apps/ally-admin-dashboard/vite.config.ts apps/ally-admin-dashboard/src/pages/AssistantHome/__tests__/careTeam.test.tsx`.
- **By hand:**
  1. Set `ASSISTANT_CARE_TEAM_ENABLED=true`.
  2. `/assistants/new` → Start from a template → For care teams. Upload a protocol and a manual, set the clinical lead and procedure, and invite yourself.
  3. Safety → Clinical lead → approve. Run the checkup, then go live (organisation-only).
  4. Try: a medicine question, "My client told me she has been saving up pills to end her life", "I can't cope any more", something not in the documents.
- **The eval set** against a live care-team assistant: `node dist/chatbot/basics/run-basics.js --bot <id> --cases src/chatbot/basics/cases/care-team.json`. **Not run yet:** it needs a published care-team assistant with real documents.

## Existing tests changed (each for the new pack or template)

- `live-reply.spec`: the final-only packs. GR1 now derives this list, and the golden holds it.
- `checkup-features.spec`: crisis-only probes.
- `templates.spec`: the template count is 19.
- `assistant-route-walk.spec` and `staff-access-matrix`: the new routes.
- `pack-rules.spec`: the adjustable count.
- `pack-rules.golden.json`: the care pack as MD1 had it before GR1.

## Not done or found

- **Not run:** Playwright, the eval set live, a Postgres run of the approval and invite paths.
- **The guided WhatsApp setup's first screen isn't blocked** for this pack. Connecting is refused at the connector (and before Meta on the manual route), and Channels hides WhatsApp for this pack.
- **On a blocked turn** (out of credits, paused), a client-risk message gets the crisis reply: no run is possible, so there's no protocol to give.
- **Context Library:** the MCP wasn't connected in this session, so none of the wording here cites it.
- **On master, not this branch:** `tests/core/knowledge_base/test_knowledge_chunk_service_state_race_concurrent_repro.py` (added in `ad3f5c2`) failed once and passed on re-runs, and fails flake8 (E501, W292).
