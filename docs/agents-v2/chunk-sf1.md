# Chunk SF1: one safety path

> Brief for Claude Code, given by Shehbaz on 16 Dec 2026. Branch `feat/agents-v2-sf1` from master `1e0b6d991`. Tag commits `[SF1]`.
> Read `CONTEXT.md`, `CAUSES-16DEC.md` (C-5, C-6), `CHUNK-RX1-NOTES.md`, `CRISIS-KEYWORDS-GAP.md` and `MESH1-FINDING-CRISIS-TIMEOUT.md` first.
> **Why:**
> - 56 safety failures have been recorded since November, falling into seven classes. Each fix landed in one layer, and then another layer acted first. Examples:
>   - plan safety has swung three ways (N2 → C-5);
>   - Hinglish safety lines have broken four times (C11 → N7 → F3 → C-6);
>   - the after-crisis dead end moved with each N1 fix instead of going away.
> - This chunk removes the causes, not the symptoms.
>
> **Decisions (Shehbaz, 16 Dec):**
> - RX1 is the only path: on in production, the old path deleted.
> - A failed check on a mental-health bot gives the answer **plus** the national numbers in the visitor's language, and flags the chat.
> - Full redesign.
> - Copilot fixes go in a separate chunk (FX16).

## The seven failure classes, and the cause behind each

| Class | Recorded | Cause today |
|---|---|---|
| Detection over- or under-fires | 11 | Keywords, the classifier, the RX1 table, `isChildSafeguarding`, the session-context check and the plan check each decide **alone**. The most cautious result wins, and a later check (plan safety) never runs |
| Wrong family (whose risk) | 10 | The table has no idea of the session step. A caregiver's plan inside a guided step is read as a fresh disclosure |
| Numbers and contacts | 10 | Number lines are built in four places (`risk-replies.ts`, `blocked-notice.ts`, `session-texts.ts`, `safety-packs.ts`) |
| Language, script, gender | 7 | `replyLanguageOf(turn.text)` is worked out again at each of about 60 call sites. Safety strings sit in six files with no check for a missing language |
| Timeouts, failing open, routing | 7 | Failure behaviour differs by path; crisis jobs can be routed through OpenRouter |
| Config and prompt wiring | 7 | `crisis_describe` and `crisis_subject` are not in `KNOWLEDGE_PROMPT_CODES`, so store edits are ignored. Local runs RX1 while production runs v1 |
| After-crisis loops and dead ends | 4 | Three state stores: `risk_state`, `session.crisisFollowUp`/`stopReason` and the risk ladder. None of them requires a next step |

## Work, in order. Each part: build, guard, test, commit

**A. A conversation set first (the gate for everything after).**
1. `ally-be/src/chatbot/safety/conversations/`: whole conversations, not single messages. Each turn states the visitor's text plus the **recorded** describe output (so CI needs no network). Each turn checks:
   - the family and `handledBy`;
   - the language of **every** line shown;
   - which numbers appear;
   - the session and risk state;
   - that the reply names a next step.
2. Seed it with every row of the failure catalogue: C-5, C-6 (a, b, c), N1–N7, F3, the TE1 plan, M12-19, the idioms ("kill your delivery guy lol"), "umeed helpline ko call karunga", the flood "trapped", the complaint, the worried parent, plus one plain question per pack. Use Hinglish, Hindi, Urdu, Tamil (Latin) and English.
3. A Jest runner drives the real `ChatbotEngineService` with ally-ai mocked from the recordings. CI job `safety-conversations`.
4. A live mode (`npm run safety:live`) runs the same set against a running ally-ai, for nightly use and by-hand checks.
5. Rule from now on: a recorded safety failure gets a conversation case before its fix merges. Write it in `CONTEXT.md` → Always.

**B. One path (RX1).**
1. Remove `ASSISTANT_RISK_POLICY_V2_ENABLED` and every v1-only branch: keywords deciding alone, the risk ladder, the two parallel `classify` calls and `selfHarmByKeywords`/`atRiskByKeywords` as deciders.
2. Keep `classify_crisis` only if something outside the chatbot engine still calls it; otherwise list it in the notes for deletion.
3. Add `ally_ai_knowledge_crisis_describe` and `_crisis_subject` to the prompt codes sent.
4. Add a spec: every AI task registry row with a `promptOverride` is in a request list.

**C. One decider.** `decideRisk` (risk-policy.ts) stays the only place that picks the family. Everything else becomes **signals** it reads:
- the describe result;
- keyword hits (floors stay: life-threatening and maternity now);
- idioms;
- the session step (kind = question or plan, the step's question);
- `plan_risk`;
- check failed or late.

Changes:
1. The check sees the conversation as the person did:
   - The bot's own last message (or the session question being answered) goes in `last_reply`, and both sides of the recent history go in.
   - Preview threads store their risk state like real chats; `inferRiskState` never reads a crisis from a number in an ordinary support line.
   - The describe prompt needs a pause point: draft its text in `TEXTS-SF1.md`.
2. New table rows for a plan step: the caregiver's own tiredness or self-neglect, and staying with a child to comfort or protect her, become a **plan concern**. The step stays open, and the reply is a kind second ask, not a crisis.
3. A real plan risk still raises.
4. The likelihood question is asked only for self-directed families.
5. `decideMostCautious` stays, but over signals that carry the same context.

**D. One record of what happened after a crisis.**
1. Merge `risk_state`, `session.crisisFollowUp`/`stopReason` and the risk ladder's pending question into one `RiskState` with explicit transitions (none → crisis sent → likelihood asked → answered → session closed).
2. Every state defines its reply for: resume or restart, "what next", talk to a person, a new disclosure, and anything else.
3. Invariant (unit-tested over all states and packs): every reply in a closed state names a next step. With no team number, that is New chat plus the national numbers.
4. **Pause** if this needs a migration.

**E. Language decided once, texts in one place.**
1. `turn.conversationLanguage` is set once per turn: the stored conversation language, changed only by a clear signal (Devanagari or Arabic script, two or more Hinglish words, or a whole English sentence). Every safety path reads it.
2. One catalogue, `safety/safety-texts.ts`, for every safety line a visitor sees, in en, hi, hi-latn, ur, ta, mr and kn.
   - A spec fails on a missing key.
   - A spec fails on a masculine first person in hi or hi-latn (B-C11).
   - Remove the copies in the other five files.
3. **Pause:** every new or changed line goes into `TEXTS-SF1.md` for Shehbaz before it ships.

**F. When the check fails.**
1. On a mental-health bot: the normal answer, plus the national numbers in the conversation language, plus a team flag.
2. Move the chat page's rate limit to after the keyword floors (FX2 Q1).
3. Crisis jobs never routed through OpenRouter: check MESH3-FX first (`llm/router` is theirs), and **pause** before touching `ally-be/src/llm/`.

## Out of scope
- Copilot (FX16).
- MESH3 recipe safety models (MESH3-FX).
- Prompt text edits: if the describe prompt needs a plan case, draft it in `TEXTS-SF1.md` and pause.

## Done when
- The conversation set is green in CI. The RX1 risk set, the crisis suite and the red-team set pass in every language.
- No `ASSISTANT_RISK_POLICY_V2_ENABLED` is left. One decider, one after-crisis record, one text catalogue.
- The C-5 and C-6 scenarios are re-run by hand on the local stack.
- `CHUNK-SF1-NOTES.md` covers the code map, decisions, how to test, the production rollout (RX1 on means the describe prompt must be published) and open questions.
- The PR is open with CI green. **Never merge** ([BN-0375]: a change to a guard must be merged by a human).
