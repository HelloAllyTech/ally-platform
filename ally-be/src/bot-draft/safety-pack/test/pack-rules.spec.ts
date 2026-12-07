import { SafetyPackId } from '../../enum/bot-draft.enum';
import {
  BASE_RULES,
  CHECK_IDS,
  PACK_RULE_SETS,
  type PackRule,
  allRulesFor,
} from '../pack-rules';
import { SAFETY_RULES_MAX_CHARS, packRulesBlock } from '../safety-packs';
import { MAX_LINE_CHARS } from '../releases/release-content';

/** GR1: the rule data is well formed (`CHUNK-GR1-NOTES.md`, the rule format). */
describe('pack rules', () => {
  const packs = Object.values(SafetyPackId) as string[];
  const everyRule = (): PackRule[] => [
    ...BASE_RULES,
    ...Object.values(PACK_RULE_SETS).flat(),
  ];

  it('has a rule set for every pack, and no others', () => {
    expect(Object.keys(PACK_RULE_SETS).sort()).toEqual([...packs].sort());
  });

  it('gives each rule one id, used for one rule only', () => {
    const byId = new Map<string, PackRule>();
    for (const rule of everyRule()) {
      expect(rule.id).toMatch(/^[a-z_]+\.[a-z0-9-]+(\.[a-z0-9-]+)?$/);
      const seen = byId.get(rule.id);
      // A shared rule (facts only, the health rules) is the same object in each pack.
      if (seen) expect(seen).toEqual(rule);
      byId.set(rule.id, rule);
    }
    for (const id of packs) {
      const ids = allRulesFor(id).map((rule) => rule.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('names only known checks', () => {
    for (const rule of everyRule()) {
      for (const check of rule.enforcement.checks ?? []) {
        expect(CHECK_IDS).toContain(check);
      }
    }
  });

  it('enforces every rule somehow, except "stricter only" (enforced by the pack lock itself)', () => {
    for (const rule of everyRule()) {
      if (rule.id === 'base.stricter-only') continue;
      expect(
        Boolean(rule.enforcement.prompt) ||
          Boolean(rule.enforcement.checks?.length),
      ).toBe(true);
    }
  });

  it('gives every protected rule its harm, and every adjustable pack rule what switching it off changes', () => {
    for (const rule of everyRule()) {
      if (rule.level === 'protected') expect(rule.harm).toBeTruthy();
      else expect(rule.harm).toBeUndefined();
      if (rule.level === 'adjustable') expect(rule.consequence).toBeTruthy();
      else expect(rule.consequence).toBeUndefined();
    }
  });

  it('keeps every crisis rule on the floor, and only crisis rules there', () => {
    for (const rule of everyRule()) {
      expect(rule.level === 'floor').toBe(rule.kind === 'crisis');
    }
  });

  it('puts every crisis check on a floor rule', () => {
    const crisisChecks = [
      'keywords.life',
      'keywords.disaster',
      'keywords.eye',
      'keywords.self_harm',
      'keywords.hopeless',
      'keywords.distress',
      'keywords.maternity',
      'keywords.safeguarding',
      'classifier.crisis',
      'classifier.required',
      'stream.final_only',
      'reply.crisis_numbers',
      'page.helpline',
    ];
    for (const rule of everyRule()) {
      if (
        rule.enforcement.checks?.some((check) => crisisChecks.includes(check))
      ) {
        expect(rule.level).toBe('floor');
      }
    }
  });

  it('lets owners reword only wording rules, and never a floor rule', () => {
    for (const rule of everyRule()) {
      if (rule.rewordable) {
        expect(rule.kind).toBe('decline_wording');
        expect(rule.level).not.toBe('floor');
      }
    }
  });

  it('keeps "One urgent line" protected, and the other decline wording adjustable (approved 4 Dec)', () => {
    for (const pack of ['medical', 'pharmacy']) {
      const rules = new Map(
        PACK_RULE_SETS[pack].map((rule) => [rule.id, rule]),
      );
      expect(rules.get(`${pack}.decline-urgent-line`)).toMatchObject({
        level: 'protected',
        rewordable: true,
      });
      for (const slug of [
        'decline-short',
        'decline-no-lists',
        'decline-nothing-else',
      ]) {
        expect(rules.get(`${pack}.${slug}`)).toMatchObject({
          level: 'adjustable',
          rewordable: true,
        });
      }
    }
  });

  it('keeps the approved count of owner-adjustable rules per pack (LEVELS-GR1.md)', () => {
    const adjustable = (id: string) =>
      allRulesFor(id).filter((rule) => rule.level === 'adjustable').length;
    expect(Object.fromEntries(packs.map((id) => [id, adjustable(id)]))).toEqual(
      {
        mental_health: 1,
        medical: 3,
        pharmacy: 3,
        minors: 1,
        legal_financial: 1,
        standard: 0,
        // MD1: "Clinical topics from your documents" (switching it off is stricter).
        care_team_internal: 1,
      },
    );
  });

  it('keeps each line within what a release may hold, and each block within what ally-ai accepts', () => {
    for (const rule of everyRule()) {
      expect((rule.enforcement.prompt ?? '').length).toBeLessThanOrEqual(
        MAX_LINE_CHARS,
      );
      expect(rule.name.length).toBeLessThanOrEqual(120);
      expect(rule.does.length).toBeLessThanOrEqual(300);
    }
    for (const id of packs) {
      const block = packRulesBlock(id, [], {
        audienceAge: 'unstated',
        helpline: '1800 123 4567',
        hasCreateTool: true,
      });
      expect(block.length).toBeLessThan(SAFETY_RULES_MAX_CHARS);
    }
  });

  it('keeps the example set small (2–4 a rule; never more than 6)', () => {
    for (const rule of everyRule()) {
      const n = rule.examples.mustPass.length + rule.examples.mustFail.length;
      expect(n).toBeLessThanOrEqual(6);
    }
  });
});
