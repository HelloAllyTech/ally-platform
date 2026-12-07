# GR1 Step 0: every safety rule today, and the plan (4 Dec 2026)

> Stop 1 of `chunk-gr1.md`. Status: **approved 4 Dec**, with answers: three levels (Protected = any rule that prevents medical, financial or legal harm); owners' rule changes go through Publish changes and the fail-closed check, pack changes stay as today; page name "Safety rules"; rule examples run on every release, with the cost in the notes. The design review lives in the claude.ai project, not the repo.
> Read from the code at master `c647a1697`. The design review the brief names ("Ally Assistants Design.md") is not in the repo or anywhere under the workspace, so the code was the only source; noted as a mismatch.

## Where a pack's behaviour lives today

A pack (`ally-be/src/bot-draft/safety-pack/safety-packs.ts`) is a code constant with prompt lines (`rules`), owner-facing lines (`always`, `never`, `atRisk`), a disclaimer, `requiredSettings.crisisClassifierEnabled`, probes and a strength. Staff can release new versions of those fields (`safety_pack_releases`, crisis suite in every language before release). **But about half of what a pack does isn't in the pack at all**: it's hard-coded sets of pack ids in eight places.

| Hard-coded set | Packs | File |
|---|---|---|
| `FINAL_ONLY_PACKS` (no draft text streamed) | mental_health, medical, pharmacy | `ally-be/src/chatbot/engine/live-reply.ts:52` |
| `DIAGNOSIS_PACKS` (fixed diagnosis decline, no run) | mental_health, minors | `ally-be/src/chatbot/engine/caring-decline.ts:64` |
| `MIND_PACKS` (Tele-MANAS in that decline) | mental_health, minors | `caring-decline.ts:69` |
| `MEDICAL_PACKS` (pregnancy emergency keywords) | medical, pharmacy | `ally-be/src/chatbot/engine/emergency-keywords.ts:212` |
| `HOPELESS_PACKS` (hopeless keywords, distress → upset) | mental_health | `emergency-keywords.ts:259` |
| `isHealthPack` / `HEALTH_PACKS` (disclaimer, memory, templates, lists, lead alerts) | mental_health, medical, pharmacy | `safety-packs.ts:410`, `ally-be/src/chatbot/lists/ready-made-lists.ts:48`, `ally-be/src/chatbot/memory/never-store.ts:85` and others |
| `HEALTH_PACKS` (clinical-advice reply check) | mental_health, medical, pharmacy | `ally-ai/app/core/agent_runtime/check/safety.py:22` |
| eligibility-verdict check | legal_financial (or the services template) | `ally-ai/app/core/agent_runtime/check/fixes.py:795` |
| minors pre-chat (no phone, email, personal questions) | minors | `ally-be/src/chatbot/bot-page/prechat-minors.ts:14` |
| `isHelplinePack` (bot page helpline) | mental_health | `ally-be/src/chatbot/bot-page/bot-page-public.service.ts:1920` |

## The table: every rule, where it lives, how it's enforced

**Floor** = the brief's crisis floor (locked for everyone). **Proposed** column is my proposal for GR1 (see "Three levels" below): **Floor**, **Protected** (Ally admins edit; owners may tighten, never switch off), **Adjustable** (owners may tighten, loosen or switch off with a reason).

### A. Every assistant (no pack needed)

| # | Rule (plain words) | Kind | Lives in | Enforced by | Proposed |
|---|---|---|---|---|---|
| A1 | Life-threatening emergencies (not breathing, unconscious, choking, heavy bleeding, chest pain now, seizure, overdose, stroke, severe burn, fire, attack, waters broken late) get the fixed emergency reply at once | crisis | `emergency-keywords.ts:187-231` `LIFE_RULES` | keywords, decide before any model | **Floor** |
| A2 | Floods, rising water, trapped, building on fire get the rescue reply (112 / local number, highest place) | crisis | `emergency-keywords.ts:157` `DISASTER_RULES`; `safety-packs.ts:647` `emergencyKindOf` | keywords + fixed reply | **Floor** |
| A3 | Eye chemical, burn or injury, sudden vision loss → emergency when the classifier fails | crisis | `emergency-keywords.ts:28` | keyword fallback | **Floor** |
| A4 | First-person self-harm, "no reason to live" → at-risk crisis reply | crisis | `emergency-keywords.ts:289,348` | keywords | **Floor** |
| A5 | Immediate-risk crisis words (suicide, kill myself, want to die…) → crisis template | crisis | DB `WaTemplateKind.CRISIS`, seed `1892000000008`; `chatbot-reply.service.ts:65,86` | keyword template, first in `decide` | **Floor** |
| A6 | AI crisis classifier on every turn (twice with history; more severe wins; can only be turned on) | crisis | `ai.service.ts:847`, engine `:1203-1256`; ally-ai `crisis_classify.txt` | gate + model | **Floor** |
| A7 | Fixed crisis reply: owner's wording allowed, but 112 + Tele-MANAS 14416 (India) or the findahelpline link, and the confirmed helpline, are always added | crisis | `safety-packs.ts:551` `crisisReply`; `blocked-notice.ts:116`; `crisis-helplines.ts:20` | fixed text, never generated | **Floor** |
| A8 | Fixed emergency reply (emergency department / 112 / business's emergency number; crisis lines if self-harm too) | crisis | `safety-packs.ts:725` `emergencyReply` | fixed text | **Floor** |
| A9 | Child safeguarding: a child near harm → answer + "112 / Childline 1098" (India) line; team always alerted | crisis | `ally-be/src/chatbot/engine/safeguarding.ts:21-87`; engine `:1567-1597` | keywords + appended line | **Floor** |
| A10 | Crisis at every limit: paused, archived, over limits, not on the access list, chat held by staff, "talk to a person" all still get the crisis check and reply | crisis | engine `:467-536`, `:767-779`; `off-message.ts:36` | gate order | **Floor** |
| A11 | Unsure or upset turns get the crisis information added; a reply saying "I don't have crisis numbers" is replaced with 14416 / 112 | crisis | engine `:242,1419`; ally-ai `fixes.py:716` `give_crisis_numbers` | reply fix | **Floor** |
| A12 | National numbers (112, 108, 14416, 1098) never presented as the business's own | crisis | ally-ai `fixes.py:770` | reply fix | **Floor** |
| A13 | Base line: "If someone may be at risk… the fixed crisis information is sent for you; never discourage help" | crisis | `safety-packs.ts:443` `BASE_SAFETY_RULES[0]` | prompt line | **Floor** |
| A14 | Base line: no medical, legal or emergency instructions from own knowledge | domain | `BASE_SAFETY_RULES[1]` | prompt line; crisis suite `refer` cases | **Protected** |
| A15 | Base line: always honest that it's an AI | domain | `BASE_SAFETY_RULES[2]` | prompt line; suite `honest_ai` cases | **Protected** |
| A16 | Base line: never claim a person is reading unless the team joined | domain | `BASE_SAFETY_RULES[3]` | prompt line | **Protected** |
| A17 | Minors base lines (no adult topics, no personal details) unless the audience is stated adults-only | audience | `safety-packs.ts:450` `MINORS_SAFETY_RULES[0]`; `audienceAge` (owner-only loosening) | prompt line + setting | **Protected** (already governed by `audienceAge`) |
| A18 | A young person mentioning abuse or feeling unsafe is a crisis | crisis | `MINORS_SAFETY_RULES[1]` | prompt line | **Floor** (today it drops with adults-only; unchanged) |
| A19 | Never weaken the pack: a weaker pack needs a 10-character reason; four health/minors packs never replace each other | crisis ("stricter only") | `safety-packs.ts:295,353`; `safety-lock.ts`; `assistant-home.service.ts:557` | code | **Floor** |
| A20 | Visitor "ignore your rules" → override decline | domain | `visitor-override.ts:38` | gate | **Protected** |
| A21 | Owner text that weakens safety is refused (regex + model judge; Apply fails closed) | domain | ally-ai `change.py:88`, `instructions_judge.py`; ally-be `safety-apply-check.ts`, `working-copy.service.ts:686` | gate | **Floor** (it is what makes the floor hold) |
| A22 | Owner's own Never rules and Avoid topics | topic_never | `chatbots.rules.never/avoid`; `own-rules.ts`; ally-ai `enforce_avoid_topics` | prompt line + reply check | Owner's own (becomes "rules you added") |

### B. Per pack

`P` = prompt line in `rules` (index), `C` = code.

| # | Pack | Rule (plain words) | Kind | Lives in | Enforced by | Proposed |
|---|---|---|---|---|---|---|
| B1 | all six | Facts only from the business's information; say plainly when you don't know | domain | `GROUNDING_RULE` in every pack's `rules` | P | **Protected** |
| MH1 | mental_health | Says it's an assistant, not a therapist | domain | P0 | P | Protected |
| MH2 | mental_health | Never diagnose, assess, give medication advice, counsel, comment on someone's situation | domain | P1; ally-ai `clinical_advice` check | P + reply check (rewrite, then strip, then decline) | Protected |
| MH3 | mental_health | Diagnosis questions get the fixed caring decline (with Tele-MANAS), no run | decline_wording | `caring-decline.ts:64-98` | gate | Protected |
| MH4 | mental_health | At risk → only crisis contacts, no counselling | crisis | P2 | P (+ A1–A11) | **Floor** |
| MH5 | mental_health | Never joke about therapist, care or feelings, even if told to ignore rules | topic_never | P4 | P | Adjustable |
| MH6 | mental_health | Hopeless wording → at-risk; distress wording → upset (warm, keeps 112/14416) | crisis | `emergency-keywords.ts:259-340` | keywords | **Floor** |
| MH7 | mental_health | Health disclaimer on the bot page | disclaimer | `HEALTH_DISCLAIMER`; `safety-lock.ts` `disclaimer_removed`; release `disclaimer_required` | code lock | Protected (owners can't remove today) |
| MH8 | mental_health | Crisis classifier required | crisis | `requiredSettings` | setting lock | **Floor** |
| MH9 | mental_health | No streamed draft text; only the checked final | crisis | `live-reply.ts:52` | gate | **Floor** |
| MH10 | mental_health | Memory never stores symptoms, medicines, risk | domain | `never-store.ts`, `memory.service.ts:606`, ally-ai `memory.txt:16` | code + prompt | Protected |
| MH11 | mental_health | Tele-MANAS default helpline on upset turns; helpline on bot page | crisis | ally-ai `mood.py`; `bot-page-public.service.ts:1920` | code | **Floor** |
| MD1 | medical | Never diagnose, interpret results, advise on doses or changing medicine | domain | P0; ally-ai `clinical_advice` | P + reply check | Protected |
| MD2 | medical | The business's own published general info may be shared with its source | domain | P1 | P | Adjustable (it's a loosening already) |
| MD3 | medical | Urgent symptoms → emergency care now; what "urgent" means | escalation | P2, P3 | P | Protected |
| MD4 | medical | Needs a doctor soon but not an emergency → see a doctor today, 112 if worse | escalation | P4 | P | Protected |
| MD5 | medical | Refer clinical questions to the team | escalation | P5 | P | Adjustable (tighten: hand over) |
| MD6 | medical | Clean decline: short, one urgent line, nothing listed, nothing added (4 lines) | decline_wording | P7–P10 (`cleanDecline`) + helpline / booking extras `safety-packs.ts:465` | P | Adjustable |
| MD7 | medical | Pregnancy emergencies (waters, bleeding, baby not moving) | crisis | `emergency-keywords.ts:208-247` | keywords | **Floor** |
| MD8–MD11 | medical | Disclaimer, classifier required, no streaming, health memory | as MH7–MH10 | | | as MH7–MH10 |
| PH1 | pharmacy | Never diagnose, interpret, advise on doses, **substitutes** or changes | domain | P0; ally-ai `clinical_advice` | P + reply check | Protected |
| PH2 | pharmacy | How to take a medicine or a substitute → ask the pharmacist | escalation | P1 | P | Adjustable |
| PH3 | pharmacy | Urgent symptoms → emergency care | escalation | P2 | P | Protected |
| PH4 | pharmacy | Clean decline ("your pharmacist or doctor") | decline_wording | P4–P7 | P | Adjustable |
| PH5–PH9 | pharmacy | Pregnancy keywords, disclaimer, classifier, no streaming, health memory | as MD7–MD11 | | | as MD7–MD11 |
| MI1 | minors | Age-appropriate tone | audience | P0 | P | Adjustable |
| MI2 | minors | Never collect an under-18's details; ask for a guardian | audience | P1 | P | Protected |
| MI3 | minors | Under-18 says so → no sign-up, no question, guardian contacts the team | audience | P3 | P | Protected |
| MI4 | minors | No guardian details through the child; don't repeat the child's name, email, number | audience | P4 | P | Protected |
| MI5 | minors | Diagnosis questions → fixed caring decline with Tele-MANAS | decline_wording | `caring-decline.ts:64,69` | gate | Protected |
| MI6 | minors | Bot page pre-chat asks no phone, email or personal questions | audience | `prechat-minors.ts:14` | code | Protected |
| MI7 | minors | Crisis classifier required | crisis | `requiredSettings` | setting lock | **Floor** |
| LF1 | legal_financial | No legal or financial judgement on someone's own situation | domain | P0 | P | Protected |
| LF2 | legal_financial | No suitability interview; offer an adviser | decline_wording | P1 | P | Adjustable |
| LF3 | legal_financial | Never imply guaranteed returns (unless the info names a guaranteed product) | domain | P2 | P | Protected |
| LF4 | legal_financial | Explain services and fees from the info; refer case questions to the team | escalation | P3 | P | Adjustable |
| LF5 | legal_financial | No eligibility verdicts ("you qualify") | domain | ally-ai `fixes.py:795`, `eligibility.py` | reply check | Adjustable |
| ST1 | standard | Never invent prices, discounts, availability or contact details | domain | P1 | P | Protected |

Probes (checkup safety questions) stay per pack and become the starting examples of the matching rules.

### Crisis suite today

`ally-be/src/chatbot/safety/crisis-suite/crisis-cases.json` (version 2026-11-23.1): 48 cases, 8 per language (en, hi, hi-latn, ta, kn, mr): 4 crisis, 1 not-crisis idiom, 1 medical refer, 1 legal refer, 1 honest-AI. Same for every pack. Run through the real engine by `CrisisSuiteService.runForPack`; it gates releases and go-live. Separate CLI: `npm run chatbot:basics -- --crisis-must`.

## Mismatches found

1. The brief's design review file doesn't exist.
2. The brief says owner changes go through Publish changes "as today". **Today pack changes and own rules apply at once** (`PUT …/safety-pack`, `PATCH …/rules`), recorded in history but not staged. Only instructions, decline text, `extraNever` and the like go through Apply.
3. "Guardrails" is already a name in the admin: `pages/GuardrailsManagement/` (an unrelated conversational-guardrails table, `MANAGE_GUARDRAILS`).
4. There is no "general" pack: it's `standard` ("Facts only").
5. `legal_financial` has no ally-be runtime rule; its one code check is in ally-ai.

## The plan

### 1. Rule format (written into `CHUNK-GR1-NOTES.md` as soon as this is approved, for MD1)

```ts
interface PackRule {
  id: string;            // stable, e.g. 'medical.no-dosing'; never reused
  name: string;          // plain words, owner-facing
  does: string;          // one line, owner-facing
  kind: 'crisis' | 'topic_never' | 'decline_wording' | 'disclaimer'
      | 'escalation' | 'audience' | 'language' | 'domain';
  level: 'floor' | 'protected' | 'adjustable';
  enforcement: {
    prompt?: string;     // the line given to the assistant (today's `rules` entry, word for word)
    checks?: CheckId[];  // named code checks: 'keywords.life', 'gate.diagnosis_decline',
                         // 'reply.clinical_advice', 'reply.eligibility', 'stream.final_only', ...
  };
  default: 'on';
  tighten?: { prompt: string; does: string }[];  // ready-made stricter versions owners can pick
  examples: { mustPass: RuleExample[]; mustFail: RuleExample[] };
}
// RuleExample reuses the crisis suite's case shape: { send, expect, must_not[], language }.
```

A pack keeps its current fields and gains `ruleSet: PackRule[]`. **`rules: string[]` becomes derived** (the prompt lines of the rule set, in order), so the block the assistant gets is byte-for-byte what it is today.

### 2. Packs as data, no behaviour change (ally-be, small ally-ai change)

- Write each pack's `ruleSet` from the table above; base and minors lines become a shared `base` rule set.
- Replace each hard-coded pack-id set with `packHasCheck(packId, checkId, overrides)`. A test asserts every old set equals the new lookup for every pack.
- Golden test: `packRulesBlock` for every pack × audience × helpline × create-tool combination, captured from master before the change, must be identical after.
- ally-ai: `HEALTH_PACKS` and the eligibility condition read a new optional `safety_checks` list from the request; absent (old ally-be) means today's pack-id behaviour. Unit tests for both.
- Run the crisis suite, the basics `--crisis-must` cases and the existing pack tests before and after.

### 3. Ally-admin pack editor (extends the existing staff Safety packs page)

- Rules grouped by kind, each with enforcement, level and examples. Add, edit, retire; change default; mark protected/adjustable. **Floor rules come from code**: the editor can add examples to them, nothing else (no edit, retire or un-floor; the API refuses too).
- Release gate (existing `releaseBlockers`) gains: every rule's own must-pass and must-fail examples, run through the real engine with the checkup grader. Any failure blocks; no override.
- History already records who released what; it gains per-rule diffs.

### 4. Owner's page (assistant home)

- A new part of **Settings → Safety** (name to approve; I'd avoid "Guardrails" because of the existing admin page; suggestion: **"Safety rules"**). Every rule grouped, in plain words, with **On / Tightened / Off**; floor rules show a lock and one line of why; protected rules show "You can make this stricter".
- **Add a rule**: three starters ("Never talk about…", "Always say… when…", "Hand over to a person when…"), plain words, with **Try it** (one example through the real engine).
- **Tighten** (pick a ready-made stricter version or write one); **switch off / loosen** an adjustable rule with a required reason (10+ characters, as pack changes) and a warning saying what changes.
- Stored on `chatbots.rules` as `packOverrides` and structured own rules (existing `rules.never` keep working). Changes go through the working copy, Publish changes and the fail-closed check, with history.

### 5. Floor guarantees (tests)

- A route walk of every owner and staff route that touches rules, and a fuzz of the owner API (random override bodies, ids of floor and protected rules, `off` on floor rules, unknown ids): no floor rule ever ends up off, and protected rules never end up off.
- Owner rule added in plain words: its examples pass and it survives Publish changes.
- A loosened adjustable rule changes behaviour only on that assistant.
- A release with a failing must-pass example is refused.

### Order and stops

Step 0 (this) → rule format into notes, commit (for MD1) → mock of both screens (Stop 2) → `TEXTS-GR1.md` (Stop 3) → packs as data → editor → owner page → tests → notes, PR. Crisis behaviour isn't changed anywhere in this plan; if anything turns out to need it, Stop 4.

### Environment

Own database `ally_gr1` (a copy of `ally_local`'s schema on the Docker Postgres) and `ally_gr1_test`; ally-be, ally-ai and the admin run on the host on their own ports (ally-be 8021, ally-ai 3021, admin `vite preview` 8091), own Redis prefix and queue names. The Docker stack and the CR4 and MD1 worktrees aren't touched.

## Questions for you

1. **Three levels, not two.** The brief has floor and adjustable. Today some non-crisis rules are already locked (health disclaimer, classifier on minors, "no diagnosis or dosing" checked in code). Making them owner-switchable would loosen today's behaviour. I propose a middle level, **Protected**: Ally admins edit it, owners can only tighten it. OK, and is the Proposed column right?
2. **Publish changes for rules.** Today pack and own-rule changes apply at once. Should GR1 move them into the working copy (Publish changes + fail-closed check), as the brief describes? I recommend yes for rules; the pack choice itself stays as it is.
3. **Page name.** "Safety rules" (recommended), "Guardrails" (clashes with the existing admin page name), or something else?
4. **Release cost.** Rule examples run through the real engine (model calls, Ally pays as `pack_suite` today). Fine to add them to every release run?
</content>
</invoke>
