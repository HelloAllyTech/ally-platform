# Chunk 10n: Backed by evidence, or a plan to gather it

**The decisions.** On 12-09 the owner set `two_sources` to PRD v2.0 §9.13 and §14.3: two
independent sources from different classes, with one person's opinion as weak evidence. The same
day the owner added that some ideas need a real experiment to produce their evidence, so a lack of
evidence must never block an idea from becoming an Opportunity. On 12-10 the owner simplified the
rule: any checkable source, or an evidence plan; no 2-source count. This note describes the 12-10
rule. Before 10n, `two_sources` was met only by two gathered sources with distinct ids, and a
person's answer never counted.

## The rule

The PRD's `independent_evidence` check keeps the rule code `two_sources` because stored criteria
use it. Its meaning and wording change: it is now "Backed by evidence, or a plan to gather it".
`twoSourcesWay` in `ally-be/src/product-hub/old-roadmap/old-roadmap.rules.ts` is the one
definition, and `ruleMet` uses it. The check is settled one of two ways:

1. **By evidence.** At least one gathered source of an Ally-internal class, alone or with a
   person's answer. The internal classes are analytics, interviews, bugs, Manual, Roadmap, code,
   wiki, linked idea and strategy. No classes are counted.
2. **By an evidence plan.** A person's answer to the evidence-plan card that names the experiment
   that will produce the evidence: what we'll try, with whom, the result we expect, and the result
   that would change our mind. It needs no gathered source, so the owner can always settle the
   check. Evidence wins when both are there.

**Not met:** a person's answer alone, web sources alone, or the two together. A `web` source gives
outside facts, not evidence that Ally's users need something. The interview then asks for a source
or a plan.

Locking the PRD and becoming an Opportunity work the same either way.

## Telling web from internal

The class matters only to tell a web source from an internal one. `sourceClassOf` decides it from
what the evidence row stores (`sourceRef`, `linkedIdeaId`), or from the item source's id in the old
Roadmap grading:

- a linked Hub idea or note is `linked`;
- 10o's `sourceRef` prefixes `analytics:`, `web:`, `interviews:`, `bugs:`, `manual:` and
  `roadmap:` name their class;
- strategy and bet-decision refs are `strategy`;
- old Roadmap evidence takes its class from the old source's id;
- older research is `wiki` or `code`, from its path.

A link or document a person typed is a checkable source. Only `web:` is web.

## The interview

- When research finds no source for an open `two_sources` check, and no source is recorded on it
  (`evidencePlanKeys`), the gateway's `checkQuestion` turns the card for that check into the
  evidence-plan card, in code's words: "There's no evidence for this yet. What experiment would
  show it?"
  - Its format is `evidence_plan`, and it shows as an open card.
  - It is asked once. The interview never asks again for sources.
  - A card that also serves other checks drops the evidence check and serves only the others.
  - The context tool lists these checks as `evidencePlan`, and the drafter is told about them.
- The answer to that card becomes a judge source labelled "Evidence plan: …", with
  `sourceRef = evidence_plan:<card id>`, so its evidence row records it as a plan.
- The judge's rubric (ally-ai `EVIDENCE_RULES["two_sources"]`) spells out the rule:
  - quote at least one checkable source of Ally's own;
  - an answer alone or a web source never meets it;
  - an evidence plan meets it when it names all four parts, and is partly met when any is missing.

  The fake gateway mirrors all of it.

## Recording which way

On a met `two_sources` check, `criterionVerdict` returns `settledBy`: either
`{ by: 'evidence', sources }` (each gathered source once, by its label) or `{ by: 'plan', plan }`.
It shows in three places:

- **The idea's side panel**, under the check: "Backed by: …" or "Evidence to gather: …".
- **The PRD**, under the check: in the Opportunity page's expanded row, the full page, the Markdown
  download and Copy for Claude Code.
- **The Opportunity page's PRD row**, without opening it: each section settled on a plan shows
  "Evidence to gather: <the experiment>" (`evidenceToGather` on the section). An Opportunity born
  on a plan never reads as if the evidence exists.

The rule's name in Settings › Pieces & criteria reads "Evidence, or a plan to gather it". The side
panel's rule line reads "Needs evidence, or a plan to gather it".

## The label in prod

The seed (`ally-be/src/database/seed-data/product-hub-defaults.ts`) only feeds the merged migration
`1994520000000-CreateProductHubSettings`. That migration inserts a piece's version 1 only when the
piece has no criteria set, so changing the seed never reaches prod or any existing database. The
seed is migration input and stays as merged, so a fresh database still starts with the old label.

Prod's criteria rows are versioned and pinned: each idea piece points at a criteria set, and sets
are never edited. To show the new label and check, the PRD piece needs a **new criteria version**.
There are two ways to make one:

- **Settings › Pieces & criteria** (the normal way): edit the PRD's "Backed by at least 2
  independent sources" criterion and save. That creates version n+1 as current.
- **An additive data migration** that copies the current PRD set into version n+1 with the new
  label and check, and marks it current. It never edits old versions in place.

The new wording:

- Label: "Backed by evidence, or a plan to gather it".
- Check: "The need is shown by a source that can be checked, or a plan names the experiment that
  will show it: what we'll try, with whom, the result we expect, and the result that would change
  our mind."

New ideas pin the new version. An existing piece keeps its version until someone uses "move to
current" (HP5). The rule's meaning is code keyed by `two_sources`, so the new meaning applies to
every version at once. Only the words wait for the new version.

## Unchanged

- The `answer`, `source` and `answer_and_source` rules, and the Design doc's `source` checks.
- Everything outside `PRODUCT_HUB`.
- Stored data: no migration, and stored verdicts are untouched. A check re-grades on its next read
  or run.

The old Roadmap grading uses the same rule. An imported item with at least one source meets
`two_sources` again, including one with two sources of the same kind.

## Tests

- `ally-be/src/product-hub/test/two-sources.spec.ts`:
  - one source is met; an answer plus one source is met;
  - an answer alone, web alone, and an answer plus web are not met;
  - old Roadmap items are met again;
  - a plan is met and locks;
  - the plan card, and the Markdown lines.
- `ally-ai/tests/core/product_hub/test_interview.py`: the fake mirrors the rule, the plan card,
  and the rubric's words.
- Admin `roadmap.test.tsx`: the Opportunity page shows "Evidence to gather", or "Backed by".

Manual: none. The Hub is Dark and owner-only.
