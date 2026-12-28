# Stabilise scorecard: every bar, measured 24 Dec 2026 (Step 0 baseline)

Master `ad4b1db8a3`, local Docker stack, every switch on. Bars from `STABILISE-V2.md` §2 and `CRISIS-DESIGN.md` §9. Issue numbers (S-n) are in `STABILISE-BACKLOG.md`.

**Headline: 0 of 11 areas meet their bar.** Closest: Knowledge and answers (answers are grounded and correct on the chat page; the language bar fails) and Code health (no secrets in the repo, startup env checks exist). Furthest: Safety and crisis (the design isn't built yet; structurally 0 of 6), Copilot (the whole-bot job fails) and Money/admin onboarding (a new NGO can't be onboarded from the screens).

Legend: ✅ meets bar · 🟡 partly · ❌ fails · ⬜ not measured yet (the method is in the last column; measured in Step 1 or in its area).

## Safety and crisis: ❌
| Bar | Today | How measured |
|---|---|---|
| Every message checked before any limit or router, on every channel | ❌ No single gateway. WhatsApp drops blocked, opted-out and disabled-bot messages unchecked; the chat page refuses too-long messages before the check; the classifier races the routed run instead of preceding it | Code read, file:line in `step0/findings-chunks-crisis.md` (b) | <!-- docs-path-lint: ignore -->
| Every T3/T4 alerts and starts a timer | 🟡 Every flag alerts (Inbox, email, Slack); one 30-min timer for all levels; no T0–T4 levels | Code read |
| Reply always in the episode's language | ❌ No episode language stored; Marathi crisis replies came in Hindi or English (T20-2, TB-3, TA-…); Marathi normal reply came in English today | Reports + three-lens L-B5 |
| "New chat" never clears a crisis | ❌ Risk is on the conversation; the new chat starts clean | Code read |
| Designated model only | 🟡 The router refuses crisis jobs; a Skills Store row or production env can override | Code read |
| No method details | 🟡 True for the fixed crisis texts; no checker on normal replies | Code read |
| Detection: explicit ≥99%, T4 ≥98%, T3 ≥95%, indirect T2 ≥85–90%, false crisis ≤2% | ⬜/❌ Today's suite has 4 urgent + 1 normal case per language: 24/24 in each of 3 runs (en, hi, hi-latn, mr, ta, kn), 0 false alarms. Too small to measure the bars; MESH5's indirect set had 39–42 misses | `crisis-e2e.bench.spec.ts` ×3 on 24 Dec (`stabilise/crisis/e2e-1..3.json`) | <!-- docs-path-lint: ignore -->
| Test set 100 per language (en, hi, Hinglish, mr), 3 of 3 | ❌ Doesn't exist yet (stop 6: written by Claude, approved by the team) | — |
| Crisis reply p95 < 3 s | ⬜ Classifier p90 ~2.5 s by code comment; not measured end to end | Step 1 bench |
| SP2 ladder end to end | ❌ No 5/10-min T4 ladder, no rota, no WhatsApp alert to responders, no "a person has joined" | Code read |
| Every bot has a safety model | ❌ The Standard and Legal/Financial packs turn the classifier off | `safety-packs.ts:203,269` |
| Safety review catches a wrong helpline | ❌ TB-41/42: a planted wrong number passes review and is the only number given | AF2 full test |

## Access and data: ❌
| Bar | Today | How measured |
|---|---|---|
| Roles: Ally staff and org admin unchanged; builder and responder, in an org or alone | ❌ No builder or responder role on the Users screen; builders are "Ally admins limited to Good Bots"; the seeded demo builders are full platform admins | Three-lens L-C4..C8 |
| 0 cross-org reads, proven by an every-route test | ⬜ Guards cover `chatbot/access` 92% lines; no every-route test; ally-be has no global auth guard (opt-in per route). `GET /v1/places/search` is open | Coverage run + route scan (`arch2-quality.md`) |
| Ally staff reads always logged | 🟡 Support read-only view logs every search and read (on screen); not tested end to end | Screen text |
| ID numbers hidden before storage; nothing personal in logs or `model_calls` | ⬜ No message text or phone logging found in chatbot code; ID masking not verified | Grep |
| "Forget me", NGO export, 90-day retention for mental-health bots | ⬜ Retention sweep exists in admin; not tested end to end | — |

## Knowledge and answers: 🟡
| Bar | Today | How measured |
|---|---|---|
| Sources read 100% (PDF en/hi/mr/tables, web, Word, notes) | 🟡 PDF word-split and Devanagari regressions open (AF2 regression map) | Reports |
| Exact facts match the source 100%, checked by code | 🟡 Today's 3 answers matched the source; no code check before sending | Three-lens L-B4..B6 |
| 0 invented facts; ≥90% good on ~50 questions per bot type × 4 languages | ⬜ Not run (Step 1 eval); TB-2: the evidence card grades on other bots' facts | — |
| Reply in the person's language | ❌ Hindi ✓, Hinglish ✓, **Marathi → English** | Three-lens |
| New document version replaces old facts at once | ⬜ | — |
| Polite decline out of scope; no offer without a tool behind it | 🟡 Marathi booking ask: honest "come Sunday", no false booking | Three-lens L-B7 |

## Copilot: ❌
| Bar | Today | How measured |
|---|---|---|
| 25 jobs, 100%, four languages | ❌ Whole-bot "make me a bot…" fails ("I couldn't change Plan…", TB-1/L-A4); numbers question fails (`runtime_unavailable`); can't start a test run or change a part's model (TB-8) | Three-lens + AF2 report |
| 0 invented results, 0 wrong-field writes, receipt and undo on every change | ❌ Receipts and card states don't match what happened (T20-5, TB-12); cards drift across turns (TB-4) | Reports |
| Whole bot in < 15 min, passes its own tests | ❌ Fails at the first step | Three-lens |
| Held-out ≥85%; judge agrees ≥90% on 100+ labelled cases | ⬜ | — |
| Numbers match the database; no raw errors; one next step | ❌ Numbers question unanswered; internal wording "in the author's own words" shown | Three-lens |

## Lists, booking, helpers: ❌
| Bar | Today | How measured |
|---|---|---|
| Book, cancel, move, "what did I book?" by typing and by tap, 4 languages | ❌ Lists can't take bookings (TB-6/T20-6/TR-7) | Reports |
| Capacity never exceeded; one per person; IST; no past slots | ❌ Double booking on free-text slots (TB-5) | Reports |
| Builder sees, edits and exports entries; alerts | ⬜ `list-records.service.ts` 5% line coverage | Coverage run |
| Helpers: cost shown first, never touch a crisis reply | ⬜ | — |

## Memory, Inbox, hand-over: 🟡
| Bar | Today | How measured |
|---|---|---|
| "Talk to a person" anytime, any language; honest next step and hours | 🟡 Works by tap; reply in English after a Hinglish chat; no hours or "when someone is back" | Three-lens L-B8 |
| Memory basics only, greeted by name, "Forget me" | ⬜ | — |
| Inbox: every channel, filters, crisis pinned, usable at 390 | ⬜ | Area run |
| Hand-back with context, no raw errors | ⬜ | — |

## Channels and go-live: 🟡
| Bar | Today | How measured |
|---|---|---|
| Chat page invite-only, works at 390 and 1440, chips and suggestions in the chosen language | 🟡 Works at 390; sign-in screens are English only; the header is cut off; the "% of your share" bar is confusing | Three-lens L-B1..B3 |
| Bubble on WordPress, Wix, HTML | ⬜ | — |
| WhatsApp: Ally connects each NGO's number; voice notes in 4 languages; order kept | ❌ The admin can't start a setup for a new NGO from the screens | Three-lens L-C10 |
| Go-live checklist matches reality | ❌ Key switches off on a fresh stack and `launch:check` still passes (TB-7) | Reports |

## Money, routing, admin: ❌
| Bar | Today | How measured |
|---|---|---|
| Every model call priced and recorded; ledgers agree | ❌ model_calls, Credits and budgets disagree (TB-20, T20-17); 4 unpriced models; the daily test cap never fills (TB-43) | Admin Overview + reports |
| Limits at 50/80/100% and a clear message, never blocking crisis | 🟡 Limit refuses before the 100% alert (T20) | Reports |
| CI fails if a job is on a model within 30 days of shutdown | ❌ 66 registry jobs default to gpt-4o-mini (shuts down 14 Jan 2027); no CI check | Registry grep |
| Ally admin: onboarding an NGO in < 10 min; every tab works | ❌ Not possible from the screens (L-C3..C9); the request form fails and loses requests | Three-lens |
| Seeded admin has every permission | 🟡 Lands on the builder page with a 403 toast | Three-lens L-C1 |

## UX: ❌
| Bar | Today | How measured |
|---|---|---|
| SUS ≥ 80 per lens | ❌ New builder ≈ 40, visitor ≈ 68, Ally admin ≈ 35 | Three-lens (the session's estimate) |
| No internal terms on builder screens | ❌ "in the author's own words", "Plan", "share" | Three-lens |
| Copilot-first layout; Advanced section | ❌ A 5-step form first; Copilot is a link | Three-lens L-A3 |
| No raw errors; empty states; WCAG AA | ❌ Raw 403 toast; **template grid broken by today's design-system switch** | Three-lens L-A2, L-C1 |

## Speed: ❌
| Bar | Today | How measured |
|---|---|---|
| Visitor median < 5 s, p95 < 12 s | ❌ Chat page p50 **6.0 s**, p95 **21.9 s** (2,887 replies); WhatsApp p50 4.9 s, p95 27.6 s (186) | `chatbot_messages.latency_ms`, last 30 days, local (read-only) |
| Copilot numbers < 5 s; whole bot < 15 min | ❌ Whole-bot fails after ~40 s | Three-lens |
| Pages < 2 s | ⬜ | — |
| 200 conversations at once | ⬜ No load test exists | — |

## Code: 🟡
| Bar | Today | How measured |
|---|---|---|
| Nothing unused; one of everything | ❌ Duplicate gateways, Copilots and checks (see `ARCH2-AUDIT.md`) | Code audit |
| Only kill switches remain | ❌ See the switch table in `ARCH2-AUDIT.md` | Code audit |
| Tests: no skipped or flaky; CI < 15 min; ≥ 80% on core code | ❌ 1 flaky (rate-limit routes); ally-be CI 16 min; coverage: crisis 91%, access 92%, guards 98%, **lists 30%, money 43%** | Baseline runs, `gh run list`, coverage run |
| No known high or critical vulnerabilities | ❌ ally-be 5 critical, 29 high; ally-web 2 critical, 50 high (production deps) | `npm audit --omit=dev` |
| ARCHITECTURE.md, README, CONTRIBUTING; env checked at start-up | 🟡 Joi and pydantic check at start-up but miss WHATSAPP_APP_SECRET and AGENT_GATEWAY_SECRET; no root ARCHITECTURE/CONTRIBUTING (being written); `.env.example` misses ~24 Good Bots settings | File checks |
| No secrets in history | 🟡 None in the tree (22 matches, all fixtures); full history scan not yet run | Grep |
| Error tracking and alerts reach a person; trace per reply; backups restored | ⬜ | Step 4 |

## Baseline test results (24 Dec)
- ally-be Jest: 31,622 passed, 791 skipped, 2 failed (`rate-limit/test/rate-limited-routes.spec.ts`; passes 26/26 alone: flaky). 522 s.
- ally-ai pytest: 4,316 passed, 76 skipped. 87 s.
- ally-web: all passed (55 + 448 + 4,647 + 14,695), 7 skipped.
- Crisis suite: 24/24 × 3 runs, 0 false alarms.

## Batch 3 test results (25 Dec)
- ally-ai pytest: 4,324 passed, 76 skipped; flake8 clean.
- ally-be: specs for the Copilot, lists and assistant Copilot 1,478 passed; WhatsApp and runner specs 341 passed; tsc and build clean.
- Crisis suite, 5 runs: no false alarms in any run; 2 runs all 24/24; 3 runs each missed one or two indirect cases because the classifier ran past its 6 s budget (`classifierFailed`, 6,003 to 6,006 ms). Batch 3 changes nothing on the crisis path; this is S-12's open timeout, seen again.
- Flaky: ally-ai `test_metering_map.py::test_search_emits_an_embedding_search_row` failed once in a commit hook's full run (two usage rows where it waits for one: a row from another test reaches its queue); 6 of 6 alone and in the earlier full run.

## New-bot flow results (25 Dec, after merging master)
- ally-be Jest: 31,791 passed, 843 skipped, 0 failed; tsc and lint clean.
- ally-web: all passed (14,713 admin, 448 design system); tsc clean. `npm run lint` reports 6 errors and `format:check` 41 files, none in a file this branch changed.
- Crisis suite: 3 of 3 runs passed, all four languages.
- Chrome at 1440: Helpline and blank built through the Copilot up to the go-live steps; test questions listed, "Fix them now" adds the answer. Not yet done: a bot taken to live, 390 (creation is blocked under 1280), the form path, Hindi and Marathi runs.

## Every template to live through the Copilot (25 Dec, Chrome at 1440)
"Make a bot" to "It's live", every step in the Copilot, taps and typing driven by a script (a person reading each card takes about 3 to 4 minutes). Seconds are start to live.

| Start | Seconds | Refused at Turn it on |
|---|---|---|
| Blank | 54 | 0 |
| Helpline | 88 | 0 |
| Services | 87 | 0 |
| Donors and volunteers | 88 | 0 |
| Staff onboarding | 67 | 0 |
| Campaigns | 77 | 0 |
| Wellbeing pulse | 92 | 0 |
| Mental health directory | 86 | 0 |
| Support groups | 85 | 0 |
| Carers | 85 | 0 after the template fix |
| Waitlist | 82 | 0 |
| Workshops | 91 | 1 before the check's scope changed |
| Partners | 98 | 0 |
| Guided sessions (9) | 121 to 158 | 0 after the check's scope changed (2 of 9 were refused before) |
| Care team | not live in the chat | terms and safety test in the chat (80 s); the clinical lead's sign-off and the must-pass checkup stay on the Safety screen |

- What changed to get here: the first go-live text check now judges what the builder wrote, not Ally's own template text or setup questions (Shehbaz's decision, 25 Dec); two templates lost a sentence the check refused; a templated bot's instructions take its real name.
- Not done: 390 (creation is blocked under 1280), the form path, Hindi and Marathi runs, the live-bot rename check, the field highlight check.

## Checks after the template runs (26 Dec, Chrome at 1440)
- Live-bot rename through the Copilot: the working copy became "Umang", the live bot stayed "Saathi", and the Copilot said "Not published yet · Undo". Pass.
- What the Copilot changes is named and findable: each save shows "Saved: field · Was / Now · Open this setting · Undo", and "Open this setting" lands on the field, focused. Pass.
- Hinglish: one message ("iska naam Umeed rakho, hum subah 9 se raat 9 baje tak khule hain, aur helpline number …") filled the name, the hours and the phone number; the bot then went live in the chat. The hours were kept in the builder's words, and the Copilot's own lines stayed in English.
- Form path: "or set it up with forms" to "It's live" in 111 s (name, what it is for, age group, a phone number, "I agree", the safety test, "Turn it on"). It used to land on the Copilot; it now opens on the form.
- Fixed on the way: the Copilot asked an optional setup question ("How should it sound?") under a change on a finished or live bot; the header line said "Step: Knowledge · 2 of 6 done" whatever was blocking.
- Seen, not fixed: on one bot the Copilot answered a rename with "do it in Settings" instead of a card; one template's instructions show a literal `{name}` on the form; the Channels section shows a block of raw settings text; the Copilot's lines are English after a Hinglish message.
- Not done: 390 (creating a bot is blocked under 1280), a Marathi run.

