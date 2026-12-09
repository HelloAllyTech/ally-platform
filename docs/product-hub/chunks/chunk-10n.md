# Chunk 10n: Two independent sources, or a plan to get them

**The decision (owner, 2026-12-09).** PRD v2.0 §9.13 and §14.3 (carried into v3.1 §8.2) say a PRD
needs at least two independent sources from different classes, and that one person's opinion is weak
evidence. The build met `two_sources` only with two gathered sources, by distinct source id, and a
person's answer never counted. The owner also added a second rule the same day: some ideas need a
real experiment to produce their evidence, so a lack of evidence must never block an idea from
becoming an Opportunity.

## The rule

The PRD's `independent_evidence` check ("Backed by at least 2 independent sources", rule
`two_sources`) is settled in one of two ways (`twoSourcesWay` in
`ally-be/src/product-hub/old-roadmap/old-roadmap.rules.ts`, the one definition):

1. **By evidence.** Either (a) a person's answer (the owner's or a colleague's) plus a gathered
   source from an Ally-internal class, or (b) gathered sources from two different classes. Two
   answers alone never meet it. Two quotes from the same class count once. A `web` source is valid
   but weak: it is outside facts, not evidence that Ally's users need something, so an answer plus
   only a web source does not meet it. Web plus an internal source does.
2. **By an evidence plan.** A person's answer to the evidence-plan card that names the experiment
   that will produce the evidence: what we'll try, with whom, the result we expect, and the result
   that would change our mind. It needs no gathered source, so the owner can always settle it.
   Evidence wins when both are there.

Locking the PRD and becoming an Opportunity work the same either way.

## Source classes

`sourceClassOf` decides a gathered source's class from what the evidence row stores (`sourceRef`,
`linkedIdeaId`) or, in the old Roadmap grading, the item source's id. In order:

- a linked Hub idea or note: `linked`;
- a `sourceRef` class prefix, from the parallel research-sources chunk: `analytics:`, `web:`,
  `interviews:`, `bugs:`, `manual:`, `roadmap:`;
- `strategy_element:`, `strategy_answer:`, `bet_decision:` refs (and `strategy:` ids): `strategy`;
- evidence copied from the old Roadmap (`old-roadmap:<code>:<id>`), and the old Roadmap grading's
  own ids: interview notes are `interviews`, linked PRs and releases `code`, plan checks and outcome
  reviews their own class, the people's own case `roadmap`. A brief's cited evidence names no class
  code can trust, so each counts as its own;
- research from before the prefixes: `wiki` for a wiki page (a `wiki/` path or the wiki's host),
  `code` for a repo path or a GitHub link.

**Fallback.** Anything else (a link or document a person typed into Add evidence) is a class of its
own, keyed by its reference. That is distinct sources, not true classes: two different free-text
references count as two classes.

## The interview

- When research finds no source for an open `two_sources` check and no source is recorded on it
  (`evidencePlanKeys`), the gateway's `checkQuestion` turns the card for it into the evidence-plan
  card, in code's words: "There's no evidence for this yet. What experiment would show it?" Its
  format is `evidence_plan` (shown as an open card). It is asked once, never again for sources. A
  card that also serves other checks serves only those. The context tool lists these checks as
  `evidencePlan`, and the drafter is told so.
- The answer to that card is a judge source labelled "Evidence plan: …" with
  `sourceRef = evidence_plan:<card id>`, so the evidence row records it as a plan.
- The judge's rubric (ally-ai `EVIDENCE_RULES["two_sources"]`) spells the rule out: quote the answer
  and a gathered source as separate evidence items, what counts as a different kind, the weak web
  source, and when an evidence plan meets it (all four parts; otherwise partly met). The fake
  gateway mirrors all of it.

## Recording which way

`criterionVerdict` returns `settledBy` on a met `two_sources` check: `{ by: 'evidence', sources }`
(each class once, by its label) or `{ by: 'plan', plan }`. It shows:

- in the idea's side panel, under the check: "Backed by: …" or "Evidence to gather: …";
- in the PRD (Opportunity page expanded row, full page, Markdown download and Copy for Claude Code)
  under the check;
- on the Opportunity page's PRD row, without opening it: each section settled on a plan shows
  "Evidence to gather: <the experiment>" (`evidenceToGather` on the section). An Opportunity born on
  a plan never reads as if the evidence exists.

Settings › Pieces & criteria reads "2 kinds of evidence, or a plan to get them"; the side panel's
rule reads "Needs two kinds of evidence, or a plan".

## Unchanged

The `answer`, `source` and `answer_and_source` rules, the Design doc's `source` checks, and
everything outside `PRODUCT_HUB`. No migration: stored verdicts are untouched, and checks re-grade
on their next read or run (the PRD's verdicts are computed from evidence on every read). The old
Roadmap grading uses the same rule, so an old item met only by two of its own case's sources now
reads partly met on its next run.

## Tests

`ally-be/src/product-hub/test/two-sources.spec.ts` (classes, (a), (b), two answers, same class,
web plus answer, the plan settling the check and locking, the plan card, the Markdown lines);
`ally-ai/tests/core/product_hub/test_interview.py` (the fake mirrors, the plan card, the rubric
words); admin `roadmap.test.tsx` (the Opportunity page shows "Evidence to gather", or "Backed by").

Manual: none. The Hub is Dark and owner-only.
