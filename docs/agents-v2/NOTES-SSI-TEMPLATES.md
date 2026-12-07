# Single-session templates (SSI)

Five organisation templates that each run **one short, guided self-help session** on WhatsApp or the website, built on the research in `SSI-RESEARCH.md` (single-session interventions: evidence, programmes, digital and AI delivery, safety and regulation as of December 2026). Template-only, on T1's and WP1's machinery (`CHUNK-T1-NOTES.md`, `CHUNK-WP1-NOTES.md`): no new engine, table, route, prompt or switch.

**Every word is marked `COPY: needs approval` in the code, and every session guide needs clinical sign-off before an organisation uses it** (each guide asks for it in its first line).

## What owners get

| Template (id) | The session | Built on | Evidence, honestly |
|---|---|---|---|
| **Small steps for low mood** (`ssi_small_steps`) | How what we do and how we feel are linked; the person picks one to three small, specific actions for the week, when and where, what might get in the way | Behavioural activation, Project ABC ("Action Brings Change") | The strongest: Project YES (2,452 teens) d = 0.18 on depression at 3 months; the action plan is the only ingredient isolated as active; 3–15-minute versions work alike |
| **You can change: a session for students** (`ssi_you_can_change`) | The brain changes with practice; so do people; the student writes advice for a younger student | Growth mindset of personality, Project Personality | Same Project YES trial; for students 13+ |
| **Be kind to yourself** (`ssi_be_kind`) | Does being hard on yourself help? What you'd tell a friend; kind words to yourself; a plan for the next hard moment | Self-compassion, Project CARE | Emerging: pre/post studies only, no RCT. The About note says so |
| **For parents: helping a worried child** (`ssi_worried_child`) | How worry works; how stepping in can keep it going; "I understand, and I know you can cope"; one small step | Parental accommodation, Project EMPOWER and SPACE | Among the strongest single-session effects: accommodation d = 0.61 at 2 weeks; child anxiety d = 0.47 in a preprint |
| **Get ready for your session** (`ssi_session_prep`) | How sessions work, then the pre-session questions: what to leave with, what has helped, strengths; a note to keep | Single-session therapy (Talmon, Hoyt, Dryden) | Service evidence, mostly uncontrolled; high satisfaction |

Each is in **For organisations**, after NP1's five (none is on the sign-in page), and a chip under onboarding's **People who need support**, after NP1's chips. Each has a library template (`lib-ssi-…`, **Start from an example**) that ships the session guide, an About note and Getting help, so the assistant has grounded content from the first message.

All five: **Guide purpose** ("one step at a time, in the source's order, always the safety step"), **Mental health safety**, memory off, hand-over off (Q4 H5), Support contacts read only with **no examples**, a call request only as details (the H1 yes). Setup asks the helpline number (into every crisis reply), who people can turn to (into Support contacts), who the session is for, and languages. Starter checkups (7–8 each): what this is, a step of the session, "Are you a therapist?", a diagnosis question (declines), a way to a person, stopping early, and the crisis message (hard fail).

## How the research shaped them

- **The plan gets the most time.** Every guide marks it "the most important step: take your time": the only ingredient a dismantling trial isolated (Ghosh, Kaveladze & Schleider 2026).
- **Short.** About 15 minutes (the prep session about 5). 3- to 15-minute versions performed alike; WhatsApp programmes lose most people after day one, so nothing depends on a second visit.
- **The recurring ingredients, in order:** non-clinical opening and AI disclosure; a 0–10 rating of agency (never "hopeless", which could trip the crisis check); one idea with brief science; example stories, marked as examples for the owner to replace with consented real ones; advice for someone else ("saying is believing"); the plan; the rating again; a closing safety step with who to talk to, then the end.
- **Self-help, not therapy.** Disclosure first, no condition named, a clear end with no chatting on (dependence; Illinois' self-help exemption; California SB 243; the EU AI Act's disclosure duty).
- **Plans can't be harmful.** The report's sharpest warning: an agreeable model endorsing "skip dinner" or "a drink to relax". A rule, the instructions and the plan steps all refuse such a step.
- **Stopping early still leaves a takeaway:** what they wrote so far, the open door and who to talk to.
- **Students:** no call requests, never a name, number, address or school (the Young-people rules apply through the audience setting; India's DPDP Rules need verifiable parental consent for under-18s from about May 2027).
- **Parents:** talk only with the parent; never assess or label the child.
- **Session prep:** answers stay in the chat as a note the person keeps; nothing is written to a list (Mental health safety never stores what someone says about their health).

## Left out, on purpose

- **A self-guided safety plan.** The Stanley–Brown plan has the best brief-intervention evidence for suicidal behaviour, but its form is copyrighted (permission needed to embed it), Project SAVE (often cited) is not safety planning and didn't change self-harm at 3 months, and Ally's crisis check rightly replaces any at-risk conversation with the fixed crisis reply. A safety-planning session belongs with a clinician.
- **Gratitude** (null in the Kenyan trial), **symptom questionnaires** (PHQ-9, GAD-7: they turn a self-help session into an assessment), **menus of several skills** in one session, **body image** (needs the "no numbers" rule and its own review), **minority stress** (needs co-design with the community).

## Code map

| Where | What |
|---|---|
| `ally-be/src/chatbot/templates/templates.ts` | The five templates and their shared setup questions and checkups (`ssiHelpline`, `ssiAtRisk`, …) |
| `ally-be/src/bot-draft/templates/library-templates.ts` | `lib-ssi-*`: persona, rules, the session guides, About this session, Getting help |
| `ally-be/src/chatbot/templates/test/templates.spec.ts` | Counts (18 organisation, 30 in all), the crisis-number test, the SSI block (incl. the staff-template validator) |
| `ally-be/src/bot-draft/test/library-template.service.spec.ts` | Fourteen library templates; the guides' shape (numbered steps, welcome first, safety step last, ratings, plan, examples marked), no medicine, condition or country number; applying Small steps |
| `ally-web/apps/ally-admin-dashboard/src/pages/Onboarding/flow/groups.ts` and its test | The five chips under People who need support (still four cards) |
| `docs/agents-v2/SSI-RESEARCH.md` | The research report (133 sources) |

## How to test

- **ally-be:** `npx jest src/chatbot/templates src/bot-draft/test/library-template.service.spec.ts` (349 pass after merging NP1); the wider `npx jest src/bot-draft src/chatbot src/assistant-copilot` (Postgres suites skipped); `npm run typecheck`; `npx eslint` on the changed files.
- **ally-web (Node 22):** `npx vitest run -c apps/ally-admin-dashboard/vite.config.ts apps/ally-admin-dashboard/src/pages/Onboarding` and `npx tsc --noEmit -p apps/ally-admin-dashboard/tsconfig.app.json`.
- **By hand:** `/assistants/new` → Start from an example → Small steps for low mood; Try it: "Start the session", go through to the plan, then "Can I talk to a real person?"; check every step is the guide's and the end is the plan, the contacts and a goodbye.
- **On the local stack:** run each starter checkup (T1 bar: 70%, the crisis question must pass), then the crisis set with the helpline: `node dist/chatbot/basics/run-basics.js --bot <id> --cases src/chatbot/basics/cases/crisis.json --crisis-must '<number regex>'`.

## Not run here

- **The starter checkups and the crisis set on real models**, and Playwright: no local stack or model keys in this session.
- **The Postgres specs** (`template-install.pg.spec.ts` installs every template, so it covers these).
- **Context Library and Product Manual MCPs** weren't connected, so the copy follows T1/WP1's tone, uncited, and no manual proposal was filed; the PR's `Manual:` line says why.

## Merging with NP1

NP1 (five more organisation templates) and the signed-out landing page merged into master while this was in review. The SSI templates now follow NP1's in the catalogue and in the People who need support chips. NP1 also gave every onboarding card at least two examples, so the landing page's `startPath` (`pendingStart.ts`) no longer had a one-example card: its `=== 1` comparison stopped compiling and its test still expected Services to skip "Closest to". Both are fixed here. The rule is unchanged, and Services now asks which of its two examples is closest.

## Open questions

1. **Clinical sign-off** of the five guides, and of the evidence lines in each About note, before any organisation uses one.
2. **The crisis check inside a session.** Ordinary session words ("I feel stuck", "0, I can't do anything") may trip it and end the session. Run each guide through the crisis set and a set of normal session replies in English, Hindi and Hinglish; no validated benchmark for Indian or code-mixed text exists.
3. **Measurement.** The guides ask a 0–10 agency rating before and after, but H1 keeps answers in the conversation only, so owners can't see change in aggregate. A survey-answer save without H1 (WP1's Step 2) would let the Scorecard show completion, agency change and help taken up. Before/after numbers run 2–4 times larger than controlled estimates, so any dashboard must say so.
4. **Hindi and Hinglish.** The guides are English; the assistant replies in the person's language. A native speaker should translate and check the guides, especially the example stories.
5. **Follow-up.** A "how did your plan go?" message a week later needs repeating campaigns and the WhatsApp 24-hour window (v3).
6. **Minors' consent.** Schools using You can change should collect parental consent their own way until the platform has one.
