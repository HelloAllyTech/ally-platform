import { STRATEGY_FEED } from '../constants/strategy-agent.constants';
import {
  normaliseDraftFormat,
  validateChoice,
} from '../engine/strategy-formats';
import { rankCandidates, similarity } from '../engine/strategy-ranker';
import {
  cleanChanges,
  cleanEvidence,
  cleanIssues,
  cleanQuestionDraft,
} from '../engine/strategy-schemas';
import {
  StrategyBudgetLevel,
  StrategyJobClass,
  StrategyQuestionFormat,
  StrategyQuestionOrigin,
} from '../enum/strategy-agent.enum';
import {
  computeLessons,
  countThemes,
} from '../service/strategy-background.service';
import { dueTimedRuns } from '../service/strategy-scheduler.service';
import type { StrategyQuestionDraft } from '../type/strategy-agent.type';
import {
  budgetLevel,
  jobAllowed,
  runCapUsd,
  useCheaperModels,
} from '../util/strategy-budget.util';
import { fenceScrub, fenceScrubDeep } from '../util/strategy-fence.util';
import { StrategyRunLedger } from '../util/strategy-ledger';

const draft = (
  over: Partial<StrategyQuestionDraft> = {},
): StrategyQuestionDraft => ({
  text: 'Which buyer should Ally win first in the next twelve months?',
  why: 'It sets where to play.',
  topic: 'target buyer',
  affects: ['where_to_play'],
  format: StrategyQuestionFormat.PICK_ONE,
  options: [
    { id: 'a', label: 'Helplines' },
    { id: 'b', label: 'Universities' },
  ],
  origin: { kind: StrategyQuestionOrigin.UNKNOWN },
  evidenceIds: [],
  impact: 0.9,
  ownerOnly: 1,
  readiness: 1,
  effort: 0.2,
  ...over,
});

describe('budget', () => {
  it('moves normal → degraded at 80% → exhausted at 100%', () => {
    expect(budgetLevel(200, 0)).toBe(StrategyBudgetLevel.NORMAL);
    expect(budgetLevel(200, 159.99)).toBe(StrategyBudgetLevel.NORMAL);
    expect(budgetLevel(200, 160)).toBe(StrategyBudgetLevel.DEGRADED);
    expect(budgetLevel(200, 200)).toBe(StrategyBudgetLevel.EXHAUSTED);
    expect(budgetLevel(0, 0)).toBe(StrategyBudgetLevel.EXHAUSTED);
  });

  it('keeps only the feed alive when degraded, and nothing when exhausted', () => {
    const d = StrategyBudgetLevel.DEGRADED;
    expect(jobAllowed(d, StrategyJobClass.FAST_PASS)).toBe(true);
    expect(jobAllowed(d, StrategyJobClass.QUESTIONS)).toBe(true);
    expect(jobAllowed(d, StrategyJobClass.RESEARCH)).toBe(false);
    expect(jobAllowed(d, StrategyJobClass.DEEP_REVISION)).toBe(false);
    expect(
      jobAllowed(StrategyBudgetLevel.EXHAUSTED, StrategyJobClass.FAST_PASS),
    ).toBe(false);
    expect(useCheaperModels(d)).toBe(true);
    expect(useCheaperModels(StrategyBudgetLevel.NORMAL)).toBe(false);
  });

  it('caps a run at its share, never more than what is left', () => {
    expect(runCapUsd(200, 0, 0.03)).toBe(6);
    expect(runCapUsd(200, 198, 0.03)).toBe(2);
    expect(runCapUsd(200, 250, 0.03)).toBe(0);
  });
});

describe('run ledger', () => {
  it('reserves before spending and refuses past the cap', () => {
    const ledger = new StrategyRunLedger(1);
    const a = ledger.reserve(0.6)!;
    expect(a).toBeTruthy();
    expect(ledger.reserve(0.5)).toBeNull();
    ledger.settle(a, 0.2);
    expect(ledger.spent).toBe(0.2);
    expect(ledger.reserve(0.5)).toBeTruthy();
  });

  it('books external spend only when it fits', () => {
    const ledger = new StrategyRunLedger(0.1);
    expect(ledger.charge(0.05)).toBe(true);
    expect(ledger.charge(0.06)).toBe(false);
    expect(ledger.external).toBe(0.05);
    expect(ledger.modelSpent).toBe(0);
  });

  it('returns a released reservation whole', () => {
    const ledger = new StrategyRunLedger(1);
    const r = ledger.reserve(1)!;
    ledger.release(r);
    expect(ledger.remainingUsd).toBe(1);
  });
});

describe('formats', () => {
  it('coerces an unknown format to pick_one and a two-option rank to pick_one', () => {
    const unknown = normaliseDraftFormat({
      format: 'nonsense',
      options: [{ label: 'A' }, { label: 'B' }],
    });
    expect(unknown.ok && unknown.format).toBe(StrategyQuestionFormat.PICK_ONE);
    const rank = normaliseDraftFormat({
      format: 'rank',
      options: [{ label: 'A' }, { label: 'B' }],
    });
    expect(rank.ok && rank.format).toBe(StrategyQuestionFormat.PICK_ONE);
  });

  it('rejects a scale whose max does not exceed min, and too few options', () => {
    expect(
      normaliseDraftFormat({
        format: 'scale',
        options: [],
        formatConfig: { min: 5, max: 5 },
      }).ok,
    ).toBe(false);
    expect(
      normaliseDraftFormat({ format: 'pick_one', options: [{ label: 'Only' }] })
        .ok,
    ).toBe(false);
  });

  const card = (format: StrategyQuestionFormat, extra: object = {}) => ({
    format,
    options: [
      { id: 'a', label: 'A' },
      { id: 'b', label: 'B' },
      { id: 'c', label: 'C' },
    ],
    ...extra,
  });

  it('validates each format with an owner-facing message', () => {
    expect(
      validateChoice(
        card(StrategyQuestionFormat.PICK_ONE),
        { optionId: 'a' },
        null,
      ),
    ).toBeNull();
    expect(
      validateChoice(
        card(StrategyQuestionFormat.PICK_ONE),
        { optionId: 'z' },
        null,
      ),
    ).toMatch(/not on this card/);
    expect(
      validateChoice(
        card(StrategyQuestionFormat.PICK_ONE),
        null,
        'my own answer',
      ),
    ).toBeNull();
    expect(
      validateChoice(card(StrategyQuestionFormat.PICK_ONE), null, ''),
    ).toMatch(/Pick an option/);
    expect(
      validateChoice(
        card(StrategyQuestionFormat.PICK_SEVERAL, {
          formatConfig: { maxPicks: 1 },
        }),
        { optionIds: ['a', 'b'] },
        null,
      ),
    ).toMatch(/at most 1/);
    expect(
      validateChoice(
        card(StrategyQuestionFormat.RANK),
        { order: ['a', 'b'] },
        null,
      ),
    ).toMatch(/every option/);
    expect(
      validateChoice(
        card(StrategyQuestionFormat.RANK),
        { order: ['c', 'a', 'b'] },
        null,
      ),
    ).toBeNull();
    expect(
      validateChoice(
        card(StrategyQuestionFormat.ALLOCATE),
        { allocation: { a: 50, b: 40 } },
        null,
      ),
    ).toMatch(/100/);
    expect(
      validateChoice(
        card(StrategyQuestionFormat.ALLOCATE),
        { allocation: { a: 50, b: 50 } },
        null,
      ),
    ).toBeNull();
    expect(
      validateChoice(
        card(StrategyQuestionFormat.SCALE, {
          formatConfig: { min: 1, max: 5 },
        }),
        { value: 7 },
        null,
      ),
    ).toMatch(/1 to 5/);
  });
});

describe('ranker', () => {
  it('orders by impact × owner-only × readiness − effort and drops near-duplicates', () => {
    const ranked = rankCandidates([
      draft({
        text: 'Low impact question about colours of the dashboard',
        topic: 'ui',
        impact: 0.2,
      }),
      draft(),
      draft({
        text: 'Which buyer should Ally win first in the next twelve months, really?',
      }),
    ]);
    expect(ranked[0].draft.text).toBe(draft().text);
    expect(ranked).toHaveLength(2);
  });

  it('drops a question already live or answered', () => {
    const ranked = rankCandidates([draft()], { existingTexts: [draft().text] });
    expect(ranked).toHaveLength(0);
  });

  it('applies a lesson weight', () => {
    const a = draft({
      text: 'Should Ally charge per seat or per organisation for training?',
      topic: 'pricing',
    });
    const b = draft({
      text: 'Which partner type gets the next big feature investment first?',
      topic: 'roadmap',
    });
    const weights = new Map([['topic:pricing', 0.5]]);
    const ranked = rankCandidates([a, b], { lessonWeights: weights });
    expect(ranked[0].draft.topic).toBe('roadmap');
  });

  it('measures word overlap', () => {
    expect(similarity('alpha beta gamma delta', 'alpha beta gamma delta')).toBe(
      1,
    );
    expect(similarity('alpha beta', 'gamma delta')).toBe(0);
  });
});

describe('fence', () => {
  it('scrubs contact details and secrets but keeps ordinary text', () => {
    const out = fenceScrub(
      'Mail jane.doe@example.org or call +91 98765 43210; key sk-abcdefghijklmnopqrstuv; see https://x.io/p?token=abc. Score 42.',
    );
    expect(out).not.toMatch(/jane\.doe/);
    expect(out).not.toMatch(/98765/);
    expect(out).not.toMatch(/sk-abc/);
    expect(out).not.toMatch(/token=abc/);
    expect(out).toMatch(/Score 42/);
  });

  it('scrubs deeply without touching numbers', () => {
    const out = fenceScrubDeep({ a: ['x@y.com'], n: 12345678901 });
    expect(out.a[0]).toBe('[email]');
    expect(out.n).toBe(12345678901);
  });

  it('never scrubs an id as a phone number, but still scrubs a phone next to one', () => {
    const id = 'd1d1d1d1-0000-4000-8000-000000000001';
    expect(fenceScrub(`element ${id}`)).toBe(`element ${id}`);
    expect(fenceScrubDeep({ id })).toEqual({ id });
    expect(fenceScrub(`${id} call +91 98765 43210`)).toBe(`${id} call [phone]`);
  });

  it('keeps dates as ISO strings rather than empty objects', () => {
    const out = fenceScrubDeep({
      at: new Date('2026-12-01T00:00:00Z'),
      bad: new Date('nope'),
    });
    expect(out).toEqual({ at: '2026-12-01T00:00:00.000Z', bad: null });
  });
});

describe('schema cleaning', () => {
  it('keeps valid changes and drops broken ones', () => {
    const changes = cleanChanges([
      {
        op: 'add',
        sectionKey: 'bets',
        statement: 'Bet on helplines.',
        reason: 'evidence',
      },
      { op: 'update', sectionKey: 'bets', statement: 'No id' },
      { op: 'delete', sectionKey: 'bets' },
      { op: 'retire', sectionKey: 'bets', elementId: 'e1', confidence: 7 },
    ]);
    expect(changes.map((c) => c.op)).toEqual(['add', 'retire']);
    expect(changes[1].confidence).toBe(1);
  });

  it('cleans a question draft against known sections and evidence', () => {
    const cleaned = cleanQuestionDraft(
      {
        ...draft(),
        affects: ['where_to_play', 'nope'],
        evidenceIds: ['ev1', 'ghost'],
        origin: { kind: 'made_up' },
        impact: 4,
      },
      {
        sectionKeys: new Set(['where_to_play']),
        evidenceIds: new Set(['ev1']),
      },
    );
    expect(cleaned?.affects).toEqual(['where_to_play']);
    expect(cleaned?.evidenceIds).toEqual(['ev1']);
    expect(cleaned?.origin.kind).toBe(StrategyQuestionOrigin.UNKNOWN);
    expect(cleaned?.impact).toBe(1);
    expect(
      cleanQuestionDraft(
        { text: 'short', why: 'x' },
        { sectionKeys: new Set(), evidenceIds: new Set() },
      ),
    ).toBeNull();
  });

  it('de-duplicates issues and keeps rawIndex on evidence', () => {
    const issues = cleanIssues(
      [
        { criterion: 'says_no', severity: 'high', summary: 'No non-goals.' },
        { criterion: 'says_no', severity: 'high', summary: 'No non-goals!' },
        { criterion: 'invented', severity: 'weird', summary: 'Other.' },
      ],
      new Set(),
    );
    expect(issues).toHaveLength(2);
    expect(issues[1].criterion).toBe('structure');
    const evidence = cleanEvidence(
      [{ claim: 'x' }, { claim: 'Ally serves helplines.' }],
      'manual',
    );
    expect(evidence).toHaveLength(1);
    expect(evidence[0].rawIndex).toBe(1);
  });
});

describe('lessons and themes', () => {
  it('down-weights what the owner skips and up-weights what they answer', () => {
    const rows = [
      ...Array(5).fill({
        kind: 'skip',
        format: 'rank',
        topic: 'pricing',
        origin: 'unknown',
      }),
      ...Array(5).fill({
        kind: 'answer',
        format: 'pick_one',
        topic: 'buyer',
        origin: 'issue',
      }),
    ];
    const lessons = computeLessons(rows);
    const rank = lessons.find(
      (l) => l.scope === 'format' && l.scopeValue === 'rank',
    );
    const pick = lessons.find(
      (l) => l.scope === 'format' && l.scopeValue === 'pick_one',
    );
    expect(rank!.weight).toBeLessThan(1);
    expect(pick!.weight).toBeGreaterThan(1);
    expect(computeLessons(rows.slice(0, 3))).toHaveLength(0);
  });

  it('keeps only themes over the session and organisation minimums', () => {
    const samples = Array.from({ length: 12 }, (_, i) => ({
      sessionId: `s${i}`,
      org: `org${i % 4}`,
    }));
    const kept = countThemes(
      [
        {
          theme: 'Risk assessment',
          description: 'Learners practise asking about risk.',
          sampleIndexes: [0, 1, 2, 3, 4, 5],
        },
        {
          theme: 'Rare',
          description: 'Only one org.',
          sampleIndexes: [0, 4, 8],
        },
      ],
      samples,
      { sessions: 3, orgs: 3 },
    );
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatchObject({ sessionCount: 6, orgCount: 4 });
  });
});

describe('timed runs', () => {
  const base = {
    nightlyHourIst: 2,
    driftWeekday: 1,
    digestWeekday: 1,
    digestHourIst: 9,
  };
  // 2026-12-07 is a Monday. 02:10 IST = 20:40 UTC the day before.
  it('fires the nightly pass once at its IST hour', () => {
    const at = new Date('2026-12-06T20:40:00Z');
    expect(dueTimedRuns(at, base).nightly).toBe(true);
    expect(
      dueTimedRuns(at, { ...base, lastNightlyDate: '2026-12-07' }).nightly,
    ).toBe(false);
  });

  it('fires drift two hours after the nightly hour on its weekday, and the digest at its hour', () => {
    expect(dueTimedRuns(new Date('2026-12-06T22:40:00Z'), base).drift).toBe(
      true,
    );
    expect(dueTimedRuns(new Date('2026-12-07T03:40:00Z'), base).digest).toBe(
      true,
    );
    expect(dueTimedRuns(new Date('2026-12-08T03:40:00Z'), base).digest).toBe(
      false,
    );
  });

  it('caps the feed at ten live cards', () => {
    expect(STRATEGY_FEED.LIVE).toBe(10);
  });
});
