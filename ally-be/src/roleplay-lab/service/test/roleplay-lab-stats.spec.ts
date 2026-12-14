import {
  FeedbackByRun,
  RoleplayLabSignals,
  STATS_LIMITS,
  StatsRun,
  byPlayer,
  cleanSignals,
  compare,
  compareIngredientPins,
  compareRoleplayVersions,
  digest,
  ingredientStats,
  matches,
  metricsOf,
  overview,
  percentile,
  roleplayStats,
  summarise,
} from '../roleplay-lab-stats';

let next = 100;

/** A Priya-like run: two secrets, the observer and the inner state pinned. */
const aRun = (
  over: Partial<StatsRun> = {},
  signals: Partial<RoleplayLabSignals> | null = {},
): StatsRun => {
  next += 1;
  return {
    id: `run-${next}`,
    runNumber: next,
    roleplayCode: 'LAB-001',
    roleplayVersion: '0.2.1',
    roleplayTitle: 'Priya',
    startedAt: new Date(`2026-12-${String((next % 28) + 1).padStart(2, '0')}`),
    endReason: 'roleplay_lab_closed_user_initiated',
    durationS: 300,
    logReceivedAt: new Date('2026-12-13'),
    signals:
      signals === null
        ? null
        : {
            v: 1,
            turns: { player: 10, character: 11, interrupted: 1 },
            replies: {
              count: 10,
              p50S: 1.2,
              p95S: 2.0,
              maxS: 2.4,
              budgetS: 2.5,
              overBudget: 0,
            },
            progress: {
              gateFeeling: 'trust',
              level: 0.5,
              stage: 'opening up',
              stageIndex: 2,
              stagesTotal: 3,
              secretsUnlocked: 1,
              secretsTotal: 2,
              landed: { validating: 6, closed_or_rushed: 4 },
            },
            behaviours: {
              counts: { reflection: 5, advice_giving: 2 },
              turns: 10,
              missed: 0,
            },
            ingredients: { 'ING-005': { appraisal: 10, unlock: 1 } },
            activity: { 'mind.appraisal': 10 },
            pins: ['ING-002@1.1.0', 'ING-005@1.1.0'],
            ...signals,
          },
    ...over,
  };
};

const none: FeedbackByRun = new Map();

describe('cleanSignals', () => {
  it('keeps well-formed signals', () => {
    const signals = aRun().signals;
    expect(cleanSignals(JSON.parse(JSON.stringify(signals)))).toEqual(signals);
  });

  it('drops what is not a signal, and numbers that are not numbers', () => {
    expect(cleanSignals('nope')).toBeNull();
    expect(cleanSignals([1, 2])).toBeNull();
    expect(
      cleanSignals({
        v: 'x',
        name: 'Asha',
        turns: { player: -3, character: '7', interrupted: 2.9 },
        replies: { count: 4, p95S: -1, maxS: 'slow', overBudget: 1 },
        progress: {
          level: 7,
          stage: 's'.repeat(100),
          secretsUnlocked: 1,
          landed: { validating: 3, odd: -1 },
        },
        ingredients: { 'ING-005': { unlock: 1 }, memory: { x: 1 } },
        pins: ['ING-005@1.1.0', 'ING-005@1.1.0', 'rm -rf', 5],
      }),
    ).toEqual({
      v: 1,
      turns: { player: 0, character: 0, interrupted: 2 },
      replies: {
        count: 4,
        p50S: null,
        p95S: null,
        maxS: null,
        budgetS: null,
        overBudget: 1,
      },
      progress: {
        gateFeeling: '',
        level: null,
        stage: 's'.repeat(40),
        stageIndex: 0,
        stagesTotal: 0,
        secretsUnlocked: 1,
        secretsTotal: 0,
        landed: { validating: 3 },
      },
      ingredients: { 'ING-005': { unlock: 1 } },
      pins: ['ING-005@1.1.0'],
    });
  });

  it('caps how many kinds of activity it keeps', () => {
    const activity = Object.fromEntries(
      Array.from({ length: 100 }, (_, i) => [`agent.kind-${i}`, 1]),
    );
    expect(
      Object.keys(cleanSignals({ v: 1, activity })!.activity!),
    ).toHaveLength(60);
  });
});

describe('cleanSignals: a practice run', () => {
  const practice = {
    player: 'listener',
    turns: 12,
    intended: { curious_open: 3, validating: 6, neutral: 3 },
    landed: { curious_open: 2, validating: 7, neutral: 3 },
    matched: 10,
    agreement: 0.83,
  };

  it('keeps signals.practice as the worker sent it', () => {
    expect(cleanSignals({ v: 1, practice })).toEqual({ v: 1, practice });
  });

  it('keeps it small and well-formed: a short key, counts, 12 labels, agreement 0-1 or null', () => {
    const labels = Object.fromEntries(
      Array.from({ length: 20 }, (_, i) => [`label_${i}`, 1]),
    );
    const cleaned = cleanSignals({
      v: 1,
      practice: {
        player: `  ${'x'.repeat(50)} `,
        turns: -2,
        intended: labels,
        landed: { validating: '3', neutral: 2.7 },
        matched: 'ten',
        agreement: 1.4,
        lines: ['never kept'],
      },
    })!.practice!;
    expect(cleaned).toEqual({
      player: 'x'.repeat(32),
      turns: 0,
      intended: expect.any(Object),
      landed: { neutral: 2 },
      matched: 0,
      agreement: null,
    });
    expect(Object.keys(cleaned.intended)).toHaveLength(12);
    expect(
      cleanSignals({ v: 1, practice: { agreement: null } })!.practice,
    ).toMatchObject({ player: '', agreement: null, intended: {} });
    expect(
      cleanSignals({ v: 1, practice: { agreement: 0.83333 } })!.practice!
        .agreement,
    ).toBe(0.83);
    expect(cleanSignals({ v: 1, practice: 'listener' })).toEqual({ v: 1 });
  });
});

describe('percentile', () => {
  it('is nearest-rank, and null when there is nothing', () => {
    expect(percentile([], 50)).toBeNull();
    expect(percentile([5, 1, 3, 2, 4], 50)).toBe(3);
    expect(percentile([1, 2, 3, 4, 100], 90)).toBe(100);
  });
});

describe('summarise', () => {
  it('adds up how far the character got, what counselors did and how fast she replied', () => {
    const runs = [
      aRun(),
      aRun(
        {},
        {
          progress: {
            gateFeeling: 'trust',
            level: 0.8,
            stage: 'trusting',
            stageIndex: 3,
            stagesTotal: 3,
            secretsUnlocked: 2,
            secretsTotal: 2,
            landed: { validating: 10 },
          },
          replies: {
            count: 10,
            p50S: 2,
            p95S: 3.0,
            maxS: 3.5,
            budgetS: 2.5,
            overBudget: 2,
          },
          ingredients: {
            'ING-005': { appraisal: 10, unlock: 2 },
            'ING-006': { fallback: 1 },
          },
        },
      ),
      aRun(
        {},
        {
          progress: {
            gateFeeling: 'trust',
            level: 0.2,
            stage: 'guarded',
            stageIndex: 0,
            stagesTotal: 3,
            secretsUnlocked: 0,
            secretsTotal: 2,
            landed: { judging_or_dismissive: 4, closed_or_rushed: 6 },
          },
        },
      ),
      aRun({ logReceivedAt: null, endReason: null, durationS: null }, null),
    ];
    const feedback: FeedbackByRun = new Map([
      [runs[0].id, { ratings: [4, 2], feedback: 2, comments: 1 }],
      [runs[2].id, { ratings: [1], feedback: 1, comments: 0 }],
    ]);
    const stats = summarise('0.2.1', runs, feedback);
    expect(stats).toMatchObject({
      version: '0.2.1',
      runs: 4,
      logged: 3,
      withSignals: 3,
      tooFew: true,
      ended: { roleplay_lab_closed_user_initiated: 3, 'no log': 1 },
      durationS: { median: 300, p90: 300 },
      playerTurns: { median: 10 },
      replies: { budgetS: 2.5, p95Median: 2, overBudgetShare: 0.07 },
      feedback: { count: 3, ratedRuns: 2, averageRating: 2, comments: 1 },
    });
    expect(stats.progress).toEqual({
      runs: 3,
      anySecretShare: 0.67,
      allSecretsShare: 0.33,
      levelMedian: 0.5,
      stages: { guarded: 1, 'opening up': 1, trusting: 1 },
      landedShare: {
        closed_or_rushed: 0.33,
        judging_or_dismissive: 0.13,
        validating: 0.53,
      },
    });
    expect(stats.behaviours).toEqual({
      runs: 3,
      turns: 30,
      perTurn: { advice_giving: 0.2, reflection: 0.5 },
      missedShare: 0,
    });
    expect(stats.ingredients).toEqual({
      'ING-005': { appraisal: 10, unlock: 1.33 },
      'ING-006': { fallback: 0.33 },
    });
  });

  it('says when a version has enough runs to compare', () => {
    const runs = Array.from({ length: STATS_LIMITS.TOO_FEW_RUNS }, () =>
      aRun(),
    );
    expect(summarise('0.2.1', runs, none).tooFew).toBe(false);
  });

  it('has no progress or behaviours for runs that never reported them', () => {
    const stats = summarise('0.1.0', [aRun({}, null)], none);
    expect(stats.progress).toBeNull();
    expect(stats.behaviours).toBeNull();
    expect(stats.ingredients).toEqual({});
    expect(stats.replies.overBudgetShare).toBeNull();
  });
});

describe('roleplayStats', () => {
  it('goes version by version, newest first', () => {
    const runs = [
      aRun({ roleplayVersion: '0.2.1' }),
      aRun({ roleplayVersion: '0.2.1' }),
      aRun({ roleplayVersion: '0.2.0' }, null),
    ];
    const versions = roleplayStats(runs, none);
    expect(versions.map((v) => [v.version, v.runs])).toEqual([
      ['0.2.1', 2],
      ['0.2.0', 1],
    ]);
  });
});

describe('byPlayer', () => {
  const played = (
    player: string | null,
    secretsUnlocked: number,
    level: number | null,
    agreement: number | null,
  ) =>
    aRun(
      { practicePlayer: player },
      {
        replies: {
          count: 0,
          p50S: null,
          p95S: null,
          maxS: null,
          budgetS: 2.5,
          overBudget: 0,
        },
        progress: {
          gateFeeling: 'trust',
          level,
          stage: 'guarded',
          stageIndex: 0,
          stagesTotal: 3,
          secretsUnlocked,
          secretsTotal: 2,
          landed: {},
        },
        ...(player
          ? {
              practice: {
                player,
                turns: 12,
                intended: {},
                landed: {},
                matched: 0,
                agreement,
              },
            }
          : {}),
      },
    );

  it("sums each practice player's runs, in key order, leaving people's out", () => {
    const result = byPlayer([
      played('listener', 2, 0.8, 0.9),
      played('fixer', 0, 0.2, 0.5),
      played('listener', 0, 0.4, 0.7),
      played(null, 2, 0.9, null),
      played('fixer', 1, null, null),
    ]);
    expect(Object.keys(result)).toEqual(['fixer', 'listener']);
    expect(result.listener).toEqual({
      runs: 2,
      anySecretShare: 0.5,
      secretsMean: 1,
      levelMean: 0.6,
      agreementMean: 0.8,
    });
    // Means are over the runs that reported each number.
    expect(result.fixer).toEqual({
      runs: 2,
      anySecretShare: 0.5,
      secretsMean: 0.5,
      levelMean: 0.2,
      agreementMean: 0.5,
    });
  });

  it("is nothing for people's runs alone, and nulls for a player with no signals", () => {
    expect(byPlayer([played(null, 1, 0.5, null)])).toEqual({});
    expect(byPlayer([aRun({ practicePlayer: 'judge' }, null)])).toEqual({
      judge: {
        runs: 1,
        anySecretShare: null,
        secretsMean: null,
        levelMean: null,
        agreementMean: null,
      },
    });
  });

  it('rides on each version of a roleplay only when asked', () => {
    const runs = [
      played('listener', 1, 0.5, 0.75),
      aRun({ roleplayVersion: '0.2.0', practicePlayer: 'rusher' }),
    ];
    expect(roleplayStats(runs, none)[0]).not.toHaveProperty('byPlayer');
    const versions = roleplayStats(runs, none, { byPlayer: true });
    expect(versions.map((v) => [v.version, Object.keys(v.byPlayer!)])).toEqual([
      ['0.2.1', ['listener']],
      ['0.2.0', ['rusher']],
    ]);
    expect(versions[0].byPlayer!.listener.agreementMean).toBe(0.75);
  });
});

describe('ingredientStats', () => {
  it('groups by roleplay, roleplay version and the version it pinned', () => {
    const runs = [
      aRun(),
      aRun({ roleplayVersion: '0.2.0' }, { pins: ['ING-005@1.0.0'] }),
      aRun(
        {
          roleplayCode: 'LAB-002',
          roleplayTitle: 'Ravi',
          roleplayVersion: '0.1.0',
        },
        {
          pins: ['ING-005@1.1.0'],
          ingredients: { 'ING-005': { appraisal: 8, missed: 2 } },
        },
      ),
      aRun({ roleplayCode: 'LAB-003' }, { pins: [], ingredients: {} }),
    ];
    const groups = ingredientStats('ING-005', runs, none);
    expect(
      groups.map((g) => [g.roleplayCode, g.version, g.pinned, g.runs]),
    ).toEqual([
      ['LAB-001', '0.2.1', '1.1.0', 1],
      ['LAB-001', '0.2.0', '1.0.0', 1],
      ['LAB-002', '0.1.0', '1.1.0', 1],
    ]);
    expect(groups[2].events).toEqual({ appraisal: 8, missed: 2 });
  });

  it('counts an ingredient the Lab gives every roleplay by its events', () => {
    const runs = [aRun({}, { ingredients: { 'ING-021': { counted: 3 } } })];
    const [group] = ingredientStats('ING-021', runs, none);
    expect(group.pinned).toBeNull();
    expect(group.events).toEqual({ counted: 3 });
  });
});

describe('overview', () => {
  it("gives each roleplay's latest version and each ingredient's users", () => {
    const runs = [
      aRun({ roleplayCode: 'LAB-002', roleplayTitle: 'Ravi' }),
      aRun({ roleplayVersion: '0.2.1' }),
      aRun(
        { roleplayVersion: '0.2.0' },
        {
          pins: ['ING-005@1.0.0'],
          ingredients: { 'ING-006': { fallback: 2 } },
        },
      ),
      aRun({ roleplayCode: null }),
    ];
    const result = overview(runs, none);
    expect(
      result.roleplays.map((r) => [
        r.code,
        r.latestVersion,
        r.runs,
        r.versions,
      ]),
    ).toEqual([
      ['LAB-001', '0.2.1', 2, 2],
      ['LAB-002', '0.2.1', 1, 1],
    ]);
    expect(result.roleplays[0].latest.runs).toBe(1);
    const ing005 = result.ingredients.find((i) => i.code === 'ING-005')!;
    expect(ing005.pinnedBy).toEqual([
      { roleplay: 'LAB-002', version: '0.2.1', pinned: '1.1.0' },
      { roleplay: 'LAB-001', version: '0.2.1', pinned: '1.1.0' },
      { roleplay: 'LAB-001', version: '0.2.0', pinned: '1.0.0' },
    ]);
    const ing006 = result.ingredients.find((i) => i.code === 'ING-006')!;
    expect(ing006).toEqual({
      code: 'ING-006',
      pinnedBy: [],
      runs: 1,
      eventsPerRun: { fallback: 2 },
    });
    expect(result.ingredients.map((i) => i.code)).toEqual([
      'ING-002',
      'ING-005',
      'ING-006',
    ]);
  });
});

describe('finding runs', () => {
  const quiet = aRun({}, { progress: undefined });
  const stuck = aRun(
    { endReason: 'roleplay_lab_time_limit' },
    {
      progress: {
        gateFeeling: 'trust',
        level: 0.1,
        stage: 'guarded',
        stageIndex: 0,
        stagesTotal: 3,
        secretsUnlocked: 0,
        secretsTotal: 2,
        landed: {},
      },
      replies: {
        count: 4,
        p50S: 3,
        p95S: 4,
        maxS: 4,
        budgetS: 2.5,
        overBudget: 3,
      },
      ingredients: { 'ING-006': { fallback: 1 } },
      activity: { 'mind.missed': 2 },
    },
  );
  const fine = aRun();
  const feedback: FeedbackByRun = new Map([
    [stuck.id, { ratings: [2], feedback: 1, comments: 3 }],
  ]);
  const find = (filter: Parameters<typeof matches>[2]) =>
    [quiet, stuck, fine]
      .filter((run) => matches(run, feedback, filter))
      .map((run) => run.id);

  it('matches on secrets, endings, events, speed and feedback', () => {
    expect(find({ secrets: 'none' })).toEqual([stuck.id]);
    expect(find({ secrets: 'some' })).toEqual([fine.id]);
    expect(find({ secrets: 'all' })).toEqual([]);
    expect(find({ ended: 'TIME_LIMIT' })).toEqual([stuck.id]);
    expect(find({ event: 'ING-006.fallback' })).toEqual([stuck.id]);
    expect(find({ event: 'mind.missed' })).toEqual([stuck.id]);
    expect(find({ slow: true })).toEqual([stuck.id]);
    expect(find({ maxRating: 2 })).toEqual([stuck.id]);
    expect(find({ maxRating: 1 })).toEqual([]);
    expect(find({ hasFeedback: true })).toEqual([stuck.id]);
    expect(find({})).toEqual([quiet.id, stuck.id, fine.id]);
  });

  it('matches one practice player, never a person', () => {
    const listener = aRun({ practicePlayer: 'listener' });
    const person = aRun({ practicePlayer: null });
    expect(matches(listener, none, { practicePlayer: 'listener' })).toBe(true);
    expect(matches(listener, none, { practicePlayer: 'fixer' })).toBe(false);
    expect(matches(person, none, { practicePlayer: 'listener' })).toBe(false);
    expect(matches(person, none, {})).toBe(true);
  });

  it("names the player and its agreement in a practice run's digest", () => {
    const run = aRun(
      { practicePlayer: 'listener' },
      {
        practice: {
          player: 'listener',
          turns: 12,
          intended: {},
          landed: {},
          matched: 10,
          agreement: 0.83,
        },
      },
    );
    expect(digest(run, 'LAB-001-R20', none)).toMatchObject({
      practicePlayer: 'listener',
      agreement: 0.83,
    });
    expect(
      digest(aRun({ practicePlayer: 'fixer' }), 'LAB-001-R21', none),
    ).toMatchObject({ practicePlayer: 'fixer', agreement: null });
    expect(digest(aRun(), 'LAB-001-R22', none)).not.toHaveProperty(
      'practicePlayer',
    );
  });

  it('matches an ingredient by any pin, or by one exact pin', () => {
    const old = aRun({}, { pins: ['ING-005@1.0.0'], ingredients: {} });
    expect(matches(old, none, { ingredient: 'ING-005' })).toBe(true);
    expect(matches(old, none, { ingredient: 'ING-005@1.1.0' })).toBe(false);
    expect(matches(old, none, { ingredient: 'ING-005@1.0.0' })).toBe(true);
    expect(matches(old, none, { ingredient: 'ING-013' })).toBe(false);
  });

  it('sums a run up in one line, without names or words', () => {
    expect(digest(stuck, 'LAB-001-R9', feedback)).toEqual({
      ref: 'LAB-001-R9',
      version: '0.2.1',
      startedAt: stuck.startedAt.toISOString(),
      durationS: 300,
      endReason: 'roleplay_lab_time_limit',
      playerTurns: 10,
      secrets: '0/2',
      stage: 'guarded',
      slowReplies: 3,
      events: { 'ING-006.fallback': 1 },
      averageRating: 2,
      feedback: 1,
      comments: 3,
    });
    expect(
      digest(aRun({ logReceivedAt: null }, null), 'R1', none),
    ).toMatchObject({
      endReason: 'no log',
      playerTurns: null,
      secrets: null,
      slowReplies: null,
      events: {},
    });
  });
});

describe('comparing versions', () => {
  const many = (
    n: number,
    over: Partial<StatsRun>,
    signals: Partial<RoleplayLabSignals> = {},
  ) => Array.from({ length: n }, () => aRun(over, signals));

  it('flattens one version to dotted numbers', () => {
    const m = metricsOf(summarise('0.2.1', many(3, {}), none));
    expect(m).toMatchObject({
      'ended.roleplay_lab_closed_user_initiated': 1,
      'durationS.median': 300,
      'playerTurns.median': 10,
      'progress.anySecretShare': 1,
      'progress.allSecretsShare': 0,
      'progress.landed.validating': 0.6,
      'behaviours.reflection': 0.5,
      'behaviours.missedShare': 0,
      'ING-005.appraisal': 10,
      'feedback.averageRating': null,
    });
  });

  it('puts every number side by side, and says when there are too few runs', () => {
    const runs = [
      ...many(
        12,
        { roleplayVersion: '0.2.0' },
        {
          progress: {
            gateFeeling: 'trust',
            level: 0.3,
            stage: 'guarded',
            stageIndex: 0,
            stagesTotal: 3,
            secretsUnlocked: 0,
            secretsTotal: 2,
            landed: { closed_or_rushed: 5 },
          },
        },
      ),
      ...many(4, { roleplayVersion: '0.2.1' }),
    ];
    const c = compareRoleplayVersions(runs, none, '0.2.0', '0.2.1');
    expect(c.before).toMatchObject({
      version: '0.2.0',
      runs: 12,
      tooFew: false,
    });
    expect(c.after).toMatchObject({ version: '0.2.1', runs: 4, tooFew: true });
    expect(c.enough).toBe(false);
    const byName = Object.fromEntries(c.metrics.map((m) => [m.metric, m]));
    expect(byName['progress.anySecretShare']).toEqual({
      metric: 'progress.anySecretShare',
      before: 0,
      after: 1,
      change: 1,
    });
    // A label only one side saw is none (0) on the other, not unknown.
    expect(byName['progress.landed.validating']).toMatchObject({
      before: 0,
      after: 0.6,
    });
  });

  it('is enough only when both sides have enough runs', () => {
    const runs = [
      ...many(10, { roleplayVersion: '0.2.0' }),
      ...many(10, { roleplayVersion: '0.2.1' }),
    ];
    expect(compareRoleplayVersions(runs, none, '0.2.0', '0.2.1').enough).toBe(
      true,
    );
    expect(compareRoleplayVersions(runs, none, '0.2.0', '9.9.9').enough).toBe(
      false,
    );
  });

  it('keeps unknown apart from none: no signals means null', () => {
    const before = summarise('0.1.0', [aRun({}, null), aRun({}, null)], none);
    const c = compare(before, summarise('0.2.0', many(2, {}), none));
    expect(before.withSignals).toBe(0);
    const appraisal = c.metrics.find((m) => m.metric === 'ING-005.appraisal');
    expect(appraisal).toMatchObject({ before: null, after: 10, change: null });
  });

  it('compares two pins of an ingredient inside each roleplay, never across', () => {
    const runs = [
      ...many(3, { roleplayVersion: '0.2.0' }, { pins: ['ING-005@1.0.0'] }),
      ...many(3, { roleplayVersion: '0.2.1' }, { pins: ['ING-005@1.1.0'] }),
      // Another roleplay only ever ran the new pin: nothing to compare there.
      ...many(
        5,
        { roleplayCode: 'LAB-002', roleplayTitle: 'Ravi' },
        {
          pins: ['ING-005@1.1.0'],
        },
      ),
    ];
    const result = compareIngredientPins(
      'ING-005',
      runs,
      none,
      '1.0.0',
      '1.1.0',
    );
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      roleplayCode: 'LAB-001',
      roleplayVersions: { before: ['0.2.0'], after: ['0.2.1'] },
      comparison: {
        before: { version: 'ING-005@1.0.0', runs: 3 },
        after: { version: 'ING-005@1.1.0', runs: 3 },
      },
    });
  });
});
