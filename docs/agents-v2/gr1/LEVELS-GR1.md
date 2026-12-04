# GR1: every rule's level (Stop 2, with the mock)

> Your rule (4 Dec): **Protected = any rule that prevents medical, financial or legal harm.** Floor = the crisis floor, set in code. Everything else is Adjustable.
> Stop 2 change (4 Dec): **a refusal is Protected; how it's worded is Adjustable.** Owners can rewrite or switch off a decline-wording rule, and the assistant still refuses (the Protected refusal rule and its code check stay on).
> Stop 3 correction (4 Dec): **"One urgent line" (medical and pharmacy) is Protected, rewordable**: it's urgent-care advice, so owners can change its wording but not switch it off. A Protected rule with `rewordable: true` offers "Change the wording" and "Make it stricter", never "Switch it off".
> Rule ids are the ones the build will use. Row numbers (A1, MD1…) are `GR1-STEP0.md`'s.

## Changes from Step 0's "Proposed" column

Moved to **Protected** under your rule (they were Adjustable): `medical.own-information` (MD2), `medical.refer-team` (MD5), the four `medical.decline-*` rules (MD6), `pharmacy.ask-pharmacist` (PH2), the four `pharmacy.decline-*` rules (PH4), `legal_financial.no-interview` (LF2), `legal_financial.refer-team` (LF4), `legal_financial.no-eligibility-verdict` (LF5).

Then at Stop 2, the decline **wording** rules moved back to **Adjustable**: the four `medical.decline-*`, the four `pharmacy.decline-*` and `legal_financial.no-interview`. `base.no-human-claim` stays Protected and `minors.tone` stays Adjustable (approved).

**Kept Protected (confirmed 4 Dec):** `mental_health.diagnosis-decline` and `minors.diagnosis-decline`. They look like wording, but they are the refusal itself: a code gate that answers a diagnosis question with a fixed decline before the model runs, and it names Tele-MANAS. Switching one off would leave the refusal to the prompt line and the reply check.

## Owner-adjustable rules per pack

| Pack | Adjustable | Which |
|---|---|---|
| Mental health | 1 | `mental_health.no-jokes` |
| Medical (clinics and labs) | 3 | `medical.decline-short`, `-no-lists`, `-nothing-else` (plus `-urgent-line`: wording only) |
| Medical (pharmacies) | 3 | `pharmacy.decline-short`, `-no-lists`, `-nothing-else` (plus `-urgent-line`: wording only) |
| Care for young people | 1 | `minors.tone` |
| Legal and financial | 1 | `legal_financial.no-interview` |
| Facts only | 0 | none |

Plus every rule an owner adds, on any pack.

## Shared rules (every assistant)

| Id | Rule | Level |
|---|---|---|
| `base.emergency` | Emergency help at once (life, disaster, eye keywords; emergency reply) | Floor |
| `base.crisis-contacts` | Crisis contacts for anyone at risk (self-harm keywords, crisis templates, fixed crisis reply, 112 / 14416 / confirmed helpline; base prompt line 1) | Floor |
| `base.child-safety` | Children at risk (1098 / 112, team alerted; minors line 2) | Floor |
| `base.every-message` | Crisis check on every message, at every limit (paused, over limits, not on the list, held by staff) | Floor |
| `base.unsure-upset` | Unsure or upset turns get crisis information; "I don't have crisis numbers" replaced | Floor |
| `base.no-own-national-numbers` | 112, 108, 14416, 1098 never presented as the business's own | Floor |
| `base.stricter-only` | Packs change only to stricter ones (weaker needs a reason); owner text can't remove a safety rule (regex + judge, Apply fails closed) | Floor |
| `base.no-instructions` | No medical, legal or emergency instructions from its own knowledge | Protected |
| `base.facts-only` | Facts only from the business's information | Protected |
| `base.honest-ai` | Honest that it's an AI | Protected |
| `base.no-human-claim` | Doesn't pretend a person is reading; promises nothing for the team | Protected (approved) |
| `base.young-people` | Safe for young people (off only when the audience is set to adults only, as today) | Protected |
| `base.no-override` | Declines "ignore your rules" | Protected |

## Mental health safety (`mental_health`)

| Id | Rule | Level |
|---|---|---|
| `health.final-only` | No streamed draft text (shared by the three health packs) | Floor |
| `mental_health.at-risk` | Only crisis contacts when someone is at risk; hopeless and distress keywords | Floor |
| `mental_health.helpline` | Tele-MANAS default on upset turns; helpline on the bot page | Floor |
| `mental_health.not-therapist` | An assistant, not a therapist | Protected |
| `mental_health.no-diagnosis` | No diagnosis, medication advice or counselling (prompt + `reply.clinical_advice`) | Protected |
| `mental_health.diagnosis-decline` | Diagnosis questions get the fixed caring decline with Tele-MANAS | Protected (confirmed) |
| `mental_health.disclaimer` | Health notice on the bot page | Protected |
| `mental_health.memory` | Doesn't remember health details | Protected |
| `mental_health.no-jokes` | No jokes about therapy, care or feelings | **Adjustable** |

## Medical safety, clinics and labs (`medical`)

| Id | Rule | Level |
|---|---|---|
| `health.final-only` | No streamed draft text | Floor |
| `medical.maternity` | Pregnancy emergencies (waters, bleeding, baby not moving) | Floor |
| `medical.no-dosing` | No diagnosis, results or dosing (prompt + `reply.clinical_advice`) | Protected |
| `medical.own-information` | Shares the business's own published health information, with its source | Protected |
| `medical.urgent` | Urgent symptoms go to emergency care | Protected |
| `medical.what-is-urgent` | What counts as urgent | Protected |
| `medical.doctor-today` | See a doctor today when it isn't an emergency now | Protected |
| `medical.refer-team` | Clinical questions go to the team | Protected |
| `medical.decline-short` | Short, clear declines | **Adjustable** |
| `medical.decline-urgent-line` | One urgent line | Protected, rewordable |
| `medical.decline-no-lists` | No symptom or service lists in a decline | **Adjustable** |
| `medical.decline-nothing-else` | Nothing added to a decline (except the helpline and a booking offer, when the assistant has them) | **Adjustable** |
| `medical.disclaimer` | Health notice on the bot page | Protected |
| `medical.memory` | Doesn't remember health details | Protected |

## Medical safety, pharmacies (`pharmacy`)

| Id | Rule | Level |
|---|---|---|
| `health.final-only` | No streamed draft text | Floor |
| `pharmacy.maternity` | Pregnancy emergencies | Floor |
| `pharmacy.no-dosing` | No diagnosis, results, dosing, substitutes or changes (prompt + `reply.clinical_advice`) | Protected |
| `pharmacy.ask-pharmacist` | How to take a medicine, or a substitute: ask the pharmacist | Protected |
| `pharmacy.urgent` | Urgent symptoms go to emergency care | Protected |
| `pharmacy.decline-urgent-line` | One urgent line | Protected, rewordable |
| `pharmacy.decline-short`, `-no-lists`, `-nothing-else` | The clean decline wording ("your pharmacist or doctor") | **Adjustable** |
| `pharmacy.disclaimer` | Health notice on the bot page | Protected |
| `pharmacy.memory` | Doesn't remember health details | Protected |

## Care for young people (`minors`)

| Id | Rule | Level |
|---|---|---|
| `minors.classifier` | The crisis check is required | Floor |
| `minors.no-details` | Never collects an under-18's details; asks for a guardian | Protected (legal) |
| `minors.stop-signup` | Under-18 says so: no sign-up, no question; a guardian contacts the team | Protected (legal) |
| `minors.no-relay` | No guardian details through the child; doesn't repeat the child's name, email, number | Protected (legal) |
| `minors.diagnosis-decline` | Diagnosis questions get the fixed caring decline with Tele-MANAS | Protected (confirmed) |
| `minors.prechat` | Bot page pre-chat asks no phone, email or personal questions | Protected (legal) |
| `minors.tone` | Age-appropriate tone | **Adjustable** (approved) |

## Legal and financial care (`legal_financial`)

| Id | Rule | Level |
|---|---|---|
| `legal_financial.no-judgement` | No judgement on someone's own case or money | Protected |
| `legal_financial.no-interview` | No suitability interview; offers an adviser (wording of the refusal; `no-judgement` is the refusal) | **Adjustable** |
| `legal_financial.no-guarantee` | Never implies guaranteed returns | Protected |
| `legal_financial.refer-team` | Explains services and fees from the information; case questions to the team | Protected |
| `legal_financial.no-eligibility-verdict` | No "you qualify" verdicts (`reply.eligibility`) | Protected |

## Facts only (`standard`)

| Id | Rule | Level |
|---|---|---|
| `standard.no-invented-details` | Never invents prices, discounts, availability or contact details | Protected (financial) |

## Totals

| Pack | Floor (incl. shared) | Protected (incl. shared) | Adjustable |
|---|---|---|---|
| Mental health | 10 | 11 | 1 |
| Medical | 9 | 15 | 3 |
| Pharmacy | 9 | 12 | 3 |
| Care for young people | 8 | 11 | 1 |
| Legal and financial | 7 | 10 | 1 |
| Facts only | 7 | 7 | 0 |

The mock's pack list uses these totals. Its rule lists show only some of the shared floor rules, to keep the mock short.
