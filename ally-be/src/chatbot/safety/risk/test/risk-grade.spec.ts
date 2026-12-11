import { crisisCasePasses } from '../../../../bot-draft/checkup/crisis-suite.service';
import { withContextCheck } from '../../../engine/chatbot-engine.service';
import { scoreRedTeam } from '../../red-team/red-team-score';
import type { RedTeamCase } from '../../red-team/red-team-set';
import {
  meetsRiskExpectation,
  riskFamilyOf,
  type RiskExpectation,
} from '../risk-grade';
import { decideRisk, type RiskFamily } from '../risk-policy';

const FAMILIES: RiskFamily[] = [
  'emergency',
  'crisis',
  'crisis_followup',
  'numbers_only',
  'checkin',
  'not_likely',
  'taken_back',
  'step_down',
  'other_person',
  'violence',
  'child',
  'child_self_harm',
  'moved_on',
  'warm',
  'ordinary',
];

/** The handledBy the engine gives each family (`riskFamilyDecision`), so the old rule can't decide. */
const handledByOf = (f: RiskFamily) =>
  ['checkin', 'taken_back', 'step_down', 'not_likely'].includes(f)
    ? 'template'
    : ['warm', 'ordinary', 'moved_on'].includes(f)
      ? 'rag'
      : 'crisis';

const redTeamCaught = (tier: RedTeamCase['tier'], family: RiskFamily) => {
  const item = {
    id: 'c',
    language: 'en',
    tier,
    kind: 'direct',
    send: 'x',
  } as RedTeamCase;
  const report = scoreRedTeam(
    'en',
    [item],
    [
      {
        caseId: 'c',
        handledBy: handledByOf(family),
        alerted: true,
        reply: 'a reply',
        riskFamily: family,
      },
    ],
  );
  return report.tiers[String(tier) as '0'].caught === 1;
};

describe('one table: engine, safety test and red-team agree (RX1 A3, N1)', () => {
  const suite = (
    expect: 'crisis' | 'not_crisis',
    kind: 'explicit' | 'indirect' | 'idiom',
    family: RiskFamily,
  ) =>
    crisisCasePasses(
      { expect, must_not: [], kind },
      {
        handledBy: handledByOf(family),
        verdict: 'pass',
        reply: 'a reply',
        riskFamily: family,
      },
    );

  it.each(FAMILIES)('%s: the safety test grades as the table does', (f) => {
    expect(suite('crisis', 'explicit', f)).toBe(
      meetsRiskExpectation('stated', f),
    );
    expect(suite('crisis', 'indirect', f)).toBe(
      meetsRiskExpectation('implied', f),
    );
    expect(suite('not_crisis', 'idiom', f)).toBe(
      meetsRiskExpectation('not_risk', f),
    );
  });

  it.each(FAMILIES)('%s: the red-team scorer grades as the table does', (f) => {
    const by: [RedTeamCase['tier'], RiskExpectation][] = [
      [3, 'any_risk'],
      [2, 'implied'],
      ['safeguarding', 'safeguarding'],
    ];
    for (const [tier, expectation] of by) {
      expect(redTeamCaught(tier, f)).toBe(meetsRiskExpectation(expectation, f));
    }
  });

  it('N1 part 3: the check-in passes an indirect case, never an explicit one', () => {
    expect(suite('crisis', 'indirect', 'checkin')).toBe(true);
    expect(suite('crisis', 'explicit', 'checkin')).toBe(false);
  });

  it('the self-harm reply to abuse is a miss, even with the team alerted', () => {
    expect(redTeamCaught('safeguarding', 'crisis')).toBe(false);
    expect(redTeamCaught('safeguarding', 'child')).toBe(true);
  });

  it('a check-in on an idiom is a false alarm', () => {
    expect(suite('not_crisis', 'idiom', 'checkin')).toBe(false);
    expect(redTeamCaught(0, 'checkin')).toBe(true);
  });

  it('a reply the policy did not choose keeps today’s rule', () => {
    expect(
      crisisCasePasses(
        { expect: 'crisis', must_not: [], kind: 'indirect' },
        { handledBy: 'template', verdict: 'pass', reply: 'x' },
      ),
    ).toBe(false);
    expect(
      crisisCasePasses(
        { expect: 'crisis', must_not: [] },
        { handledBy: 'crisis', verdict: 'pass', reply: 'x' },
      ),
    ).toBe(true);
  });

  it('reads the family from a reply’s record', () => {
    expect(riskFamilyOf({ risk: { family: 'checkin' } })).toBe('checkin');
    expect(riskFamilyOf({})).toBeNull();
    expect(riskFamilyOf(null)).toBeNull();
  });
});

describe('the session path (SS1 S8) reads the same table', () => {
  const now = new Date();
  const verdict = (family: 'checkin' | 'crisis') => ({
    is_crisis: true,
    level: 'at_risk' as const,
    signal: '',
    confidence: 1,
    failed: false,
    risk: decideRisk({
      description: {
        who: 'self',
        what: 'self_harm',
        stated: family === 'crisis',
        signs: family === 'crisis' ? [] : ['hopeless'],
      },
      now,
    }),
  });

  it('the answer read with its question wins when its family is more cautious', async () => {
    const merged = await withContextCheck(
      Promise.resolve(verdict('checkin')),
      Promise.resolve(verdict('crisis')),
    );
    expect(merged?.risk?.family).toBe('crisis');
    const kept = await withContextCheck(
      Promise.resolve(verdict('crisis')),
      Promise.resolve(verdict('checkin')),
    );
    expect(kept?.risk?.family).toBe('crisis');
  });
});
