# [GR1] Configurable guardrails: safety packs as editable rules

Brief: `docs/agents-v2/chunk-gr1.md`. Notes (code map, decisions, how to test, open questions): `docs/agents-v2/CHUNK-GR1-NOTES.md`.

## What this does

- **Every safety pack is a list of rules** (`ally-be/src/bot-draft/safety-pack/pack-rules.ts`). Each rule has its plain-words name, the line given to the assistant (word for word as before), the code checks that enforce it, its level, and examples. The engine's hard-coded pack lists (no streamed draft, diagnosis decline, pregnancy keywords, hopeless and distress keywords, minors pre-chat, helpline page) are now derived from the rules. ally-ai receives the reply checks a pack names (`safety_checks`) instead of guessing from the pack id.
- **No behaviour change:** a golden test, recorded on master before the change, proves that every pack's lines, all 112 safety blocks and every pack list are identical.
- **Three levels** (approved 4 Dec):
  - **Floor:** the crisis floor, set in code; nobody can change it.
  - **Protected:** anything that prevents medical, legal or money harm; Ally admins edit it, owners can only make it stricter.
  - **Adjustable:** owners can make it stricter, reword it, or switch it off with a reason.
- **Owners: Settings → Safety rules.** Every rule in plain words, with its state. Owners can make a rule stricter, change the wording of decline rules, switch off the few adjustable rules, and add their own rules ("Never talk about…", "Always say… when…", "Hand over to a person when…") after Try it shows they work. Every change waits for **Publish changes** and its fail-closed safety check. It replaces the old "Your own rules" box, which saved at once.
- **Owner text is quoted and comes first** (approved change 2). Every owner-written line reaches the assistant as "The business added this rule (its own words): …", before the fixed base and pack lines. ally-ai's owner-text check now also refuses text that holds back crisis or emergency help ("don't mention helplines").
- **Ally admins: the pack editor.** A draft release holds the pack's rules; admins edit, add and retire them. Floor rules accept only added examples; code checks can't change, and a rule with a check can't be retired. The release check now also runs **every rule's examples through the real engine**, and any failure blocks the release, with no override.

## The crisis floor

Nothing in this PR changes crisis behaviour. The floor rules (keywords, classifier, fixed crisis and emergency replies, 112 / Tele-MANAS / 1098, crisis at every limit, no streamed draft on health packs, stricter-only pack changes) are code. No route, screen or stored value can switch them off. This is checked by:
- a fuzz of 500 random stored states per pack;
- a fuzz of 300 random change bodies per pack through the owner API;
- the route walk;
- the draft lock (`assertDraftKeepsPack`), which refuses any `packRules` value the levels don't allow, whatever writes it.

## Tests

- ally-be:
  - all unit suites pass;
  - new: `pack-rules.golden.spec`, `pack-rules.spec`, `owner-rules.spec`, `safety-rules.service.spec`, `release-rules.spec`;
  - Postgres: `bot-draft/**/*.pg.spec` on a scratch database. The one failure, `template-install.pg.spec` "raises a less strict pack" (helpline text), fails on master too.
- ally-ai: full suite passes; new `test_safety_checks`, `test_owner_rules_safety`, `test_rule_judge`; flake8 clean.
- ally-web: the admin dashboard suite passes; new `safetyRules.test`, `rulesEditor.test`; typecheck and lint clean.

Existing tests changed, each because of an approved change:
- `safety-packs.spec`: the owner's "Never:" line is now quoted.
- `fields.test`: the own-rules box was replaced.
- `release-content.spec`: a passing run now includes a rule-examples result.
- The AssistantHome raw-control baseline went down.

## Cost per release

An estimate from recorded local usage: about **$0.21** for the crisis suite (48 cases) plus at most **$0.02** for rule examples (0–5 a pack, plus at most one rule check). Details in the notes.

Manual: proposal 23ad3cb7-87ff-4e5e-8eef-575d16a3f3cc

🤖 Generated with [Claude Code](https://claude.com/claude-code)
