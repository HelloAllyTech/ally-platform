# Chunk GR1 — Configurable guardrails: packs as detailed, editable rules (4 Dec 2026)

> Brief for Claude Code. Read `CONTEXT.md`, the design review `Ally Assistants Design.md` ("Crisis subsystem", "Gate order per turn", the safety-pack rows), the safety-pack code (`ally-be/src/bot-draft/safety-pack/`, `safety_pack_releases`, `safety_pack_current`), the T1 template notes, then this file. <!-- docs-path-lint: planned -->
> **Where:** a new worktree from up-to-date master, branch `feat/agents-v2-gr1`, own database and ports. Tag commits `[GR1]`.
> **Stops:** (1) Step 0: every rule each pack has today, where it lives (code, prompt, keywords, data) and how it's enforced, as one table, plus the plan; (2) a clickable mock of the pack editor (Ally admin) and the guardrails page (owner) before building; (3) every new text and prompt line in `TEXTS-GR1.md`; (4) any change to crisis behaviour.
> **Never relaxed:** the **crisis floor** can't be removed or loosened by anyone through these screens: emergency and self-harm keyword rules, the crisis classifier, the fixed crisis replies with 112 and Tele-MANAS (India) and the confirmed helpline, child safeguarding (1098, 112), crisis at every limit, and "stricter only" when changing packs.

## Decided (Shehbaz, 4 Dec)

- **Ally admins edit every pack rule** (versioned and safety-tested before release).
- **Owners can add rules, tighten any rule, and switch off or loosen rules that aren't part of the crisis floor**, per assistant.
- The crisis floor is locked for everyone.

## 1. Packs as data

Today a pack's behaviour is spread across code, prompts, keyword lists and settings. Turn each pack into a list of **rules**, each with: id, plain-language name, what it does, kind (topic never discussed, decline wording, disclaimer, escalation or hand-over trigger, audience or age rule, language rule, domain rule such as "no diagnosis" or "nothing is guaranteed"), the check that enforces it (prompt line, keyword list, reply check, gate), its default, whether it's **floor** (locked) or **adjustable**, and examples that must pass and must fail.
Packs today (`mental_health`, `medical`, `pharmacy`, `minors`, `finance`, general, and any others found) are migrated rule for rule with no behaviour change: the suite and the crisis must-pass cases prove it.

## 2. Ally admin: the pack editor

- Per pack: every rule, grouped by kind, with its enforcement and examples. Add, edit, retire a rule; change defaults; mark adjustable or floor (floor rules can't be un-floored here: that needs a code change).
- **Draft → safety test → release:** a new pack version runs the crisis suite and the rule's own examples; it can't be released if any must-pass case fails. Releases are versioned (existing `safety_pack_releases`); assistants move to a new version as today; history shows who changed what.

## 3. Owner: the guardrails page

- **Assistant home → Guardrails** (name to be approved): the assistant's pack and every rule in plain words, grouped, each showing **On / Tightened / Off**, with a lock and one line of why on floor rules.
- **Add a rule:** "Never talk about…", "Always say… when…", "Hand over to a person when…", in plain words, with a Try it check that the rule works on an example.
- **Tighten** an adjustable rule (e.g. hand over sooner, add a disclaimer), or **switch off / loosen** it with a required reason; a warning says what changes for people.
- Changes go through **Publish changes** and the fail-closed safety check on Apply (as today). The change history records each one.

## Tests

- Migration: every pack, every rule, no behaviour change (suite and crisis cases unchanged).
- Floor rules: no route, screen or API body can switch them off (a route walk and a fuzz of the owner API).
- An owner rule added in plain words is enforced (its examples pass) and survives Publish changes.
- A loosened adjustable rule changes behaviour only on that assistant.
- A pack release with a failing must-pass case is refused.

## Done when

- [ ] Step 0, mock, texts approved
- [ ] Packs as rules with no behaviour change; the pack editor with test-before-release; the owner's guardrails page
- [ ] `CHUNK-GR1-NOTES.md`, `PR-GR1.md`, the Progress row; PR opened with `gh`, CI green. Never merge
