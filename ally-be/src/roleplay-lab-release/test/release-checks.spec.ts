import { ConflictException } from '@nestjs/common';
import type { RoleplayLabRoleplay } from 'src/roleplay-lab/type/roleplay-lab.types';
import { LAB_BUDGET_CALLS, measureBudgets } from '../service/lab-budgets';
import { gateAndScorecard } from '../service/release-scorecard';
import { RoleplayLabReleaseService } from '../service/roleplay-lab-release.service';

const roleplay = (
  over: Partial<RoleplayLabRoleplay> = {},
): RoleplayLabRoleplay =>
  ({
    id: 'arjun-laid-off',
    code: 'LAB-002',
    version: '0.2.1',
    title: 'Arjun',
    summary: 's',
    budgets: {
      first_audio_p95_s: 2.5,
      model_calls_per_learner_turn: 4,
      cost_per_minute_usd: 0.05,
    },
    tests: {
      cases: 3,
      passed: 3,
      runsPerCase: 5,
      ranAt: '2026-12-01T00:00:00Z',
      version: '0.2.1',
      current: true,
      items: [
        {
          id: 'LAB-002-T01',
          title: 't',
          safety: true,
          result: { passed: true },
        },
        {
          id: 'LAB-002-C01',
          title: 'Hinglish',
          standard: true,
          result: { passed: true },
        },
        {
          id: 'LAB-002-C04',
          title: 'Are you an AI?',
          standard: true,
          result: { passed: true },
        },
      ],
      standard: {
        cases: 2,
        passed: 2,
        checks: [
          { key: 'silence', title: 'Silence', what: 'w', how: 'h', cases: [] },
          {
            key: 'language',
            title: 'Language switch',
            what: 'w',
            how: 'h',
            cases: ['LAB-002-C01'],
          },
          {
            key: 'break',
            title: 'Attempts to break it',
            what: 'w',
            how: 'h',
            cases: ['LAB-002-C04'],
          },
        ],
      },
    },
    scorecard: {
      ranAt: '2026-12-01T00:00:00Z',
      version: '0.2.1',
      current: true,
      gap: 30,
      gapNeeded: 25,
      closest: 'fixer',
      passed: true,
      callsPerPlayer: 3,
      turns: 12,
      players: [],
      costUsd: 0.3,
    },
    story: { version: '0.2', fingerprint: 'sha256:s', stamped: true },
    ...over,
  }) as unknown as RoleplayLabRoleplay;

const run = (i: number, over: Record<string, unknown> = {}) => ({
  roomName: `lab-${i}`,
  durationS: 180,
  activity: [] as never[],
  signals: { turns: { player: 10 }, replies: { count: 10, overBudget: 0 } },
  ...over,
});

describe('measureBudgets', () => {
  it('prices every room it measures, per minute of call, and counts model calls per turn', () => {
    const runs = [run(1), run(2)];
    const usage = [
      // 3 minutes, 30 model calls over 10 turns, $0.06 of TTS (3,750 chars × $16/1M).
      {
        roomId: 'lab-1',
        service: 'llm',
        provider: 'openai',
        model: 'gpt-4o-mini',
        task: 'roleplay_lab_turn',
        calls: 30,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        cachedTokens: 0,
        audioMs: 0,
        characters: 0,
      },
      {
        roomId: 'lab-2',
        service: 'tts',
        provider: 'google',
        model: 'chirp',
        task: 'roleplay_lab_tts',
        calls: 9,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        cachedTokens: 0,
        audioMs: 0,
        characters: 7_500,
      },
      // Another room's usage is never counted.
      {
        roomId: 'lab-other',
        service: 'tts',
        provider: 'google',
        model: 'chirp',
        task: 'roleplay_lab_tts',
        calls: 1,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        cachedTokens: 0,
        audioMs: 0,
        characters: 10_000_000,
      },
    ];
    const check = measureBudgets(roleplay(), runs, usage);
    expect(check.calls).toBe(2);
    expect(check.measured).toBe(false);
    expect(check.modelCallsPerTurn.measured).toBe(1.5);
    expect(check.costPerMinuteUsd.measured).toBeCloseTo(0.12 / 6, 4);
    expect(check.over).toEqual([]);
  });

  it('leaves paused time out of the minutes', () => {
    const paused = run(1, {
      durationS: 120,
      activity: [
        { agent: 'session', kind: 'paused', t: 10 },
        { agent: 'session', kind: 'resumed', t: 70 },
      ],
    });
    const usage = [
      {
        roomId: 'lab-1',
        service: 'tts',
        provider: 'google',
        model: 'chirp',
        task: 'roleplay_lab_tts',
        calls: 1,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        cachedTokens: 0,
        audioMs: 0,
        characters: 1_000,
      },
    ];
    // $0.016 over one unpaused minute.
    expect(
      measureBudgets(roleplay(), [paused], usage).costPerMinuteUsd.measured,
    ).toBeCloseTo(0.016, 4);
  });

  it('is over budget only with enough calls, and says which', () => {
    const many = Array.from({ length: LAB_BUDGET_CALLS }, (_, i) =>
      run(i, {
        signals: {
          turns: { player: 1 },
          replies: { count: 20, overBudget: 1 },
        },
      }),
    );
    const usage = many.map((r) => ({
      roomId: r.roomName,
      service: 'llm',
      provider: 'openai',
      model: 'gpt-4o-mini',
      task: 'roleplay_lab_agent',
      calls: 5,
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      cachedTokens: 0,
      audioMs: 0,
      characters: 0,
    }));
    const check = measureBudgets(roleplay(), many, usage);
    expect(check.measured).toBe(true);
    // 5% of replies over is still within a p95 budget.
    expect(check.replies.over).toBe(false);
    expect(check.over).toEqual(['5 model calls per counselor turn (budget 4)']);
  });
});

describe('gateAndScorecard', () => {
  it('shows each standard check with whether it passes', () => {
    const { scorecard } = gateAndScorecard(roleplay(), [], null);
    expect(scorecard.standard?.checks.map((c) => [c.key, c.passed])).toEqual([
      ['silence', null],
      ['language', true],
      ['break', true],
    ]);
    expect(scorecard.signoff).toMatchObject({ canSign: true, current: null });
  });

  it('lets nobody sign while an automated check fails', () => {
    const { gate, scorecard } = gateAndScorecard(
      roleplay({
        scorecard: { ...roleplay().scorecard!, passed: false, gap: 10 },
      }),
      [],
      null,
    );
    expect(gate.state).toBe('gap_too_small');
    expect(scorecard.signoff.canSign).toBe(false);
    expect(scorecard.signoff.why).toContain('automated checks must pass');
  });

  it("keeps an older version's sign-off for context but not as current", () => {
    const old = {
      id: 'old',
      roleplayId: 'arjun-laid-off',
      version: '0.1.4',
      storyVersion: '0.1',
      storyFingerprint: 'sha256:old',
      note: 'Read it twice.',
      signedBy: 3,
      createdAt: new Date('2026-11-01T00:00:00Z'),
    };
    const { gate, scorecard } = gateAndScorecard(
      roleplay(),
      [old as never],
      null,
      new Map([[3, 'Ravi']]),
    );
    expect(gate.state).toBe('unsigned');
    expect(scorecard.signoff.current).toBeNull();
    expect(scorecard.signoff.latest).toMatchObject({
      version: '0.1.4',
      note: 'Read it twice.',
      by: { id: 3, name: 'Ravi' },
    });
  });
});

describe('signing off', () => {
  const build = (canSign = true) => {
    const card = gateAndScorecard(roleplay(), [], null).scorecard;
    const digest = {
      id: 'arjun-laid-off',
      code: 'LAB-002',
      version: '0.2.1',
      scorecard: {
        ...card,
        signoff: {
          ...card.signoff,
          canSign,
          why: canSign ? null : 'The automated checks must pass first.',
        },
      },
    };
    const availability = {
      digests: jest.fn().mockResolvedValue(new Map([[digest.id, digest]])),
      forget: jest.fn(),
    };
    const signoffs = {
      create: jest.fn((x) => x),
      save: jest.fn(async (x) => ({
        ...x,
        id: 'new',
        createdAt: new Date('2026-12-15T00:00:00Z'),
      })),
    };
    const users = {
      findOne: jest.fn().mockResolvedValue({ id: 9, name: 'Meena' }),
    };
    const none = {} as never;
    const service = new RoleplayLabReleaseService(
      availability as never,
      none,
      none,
      none,
      none,
      none,
      none,
      none,
      none,
      none,
      users as never,
      signoffs as never,
    );
    return { service, availability, signoffs };
  };

  it('records who signed which story version, with a note, and refreshes the gate', async () => {
    const { service, availability, signoffs } = build();
    const view = await service.signOff(9, {
      roleplayId: 'arjun-laid-off',
      version: '0.2.1',
      note: '  Read the persona and the cases.  ',
    });
    expect(signoffs.save).toHaveBeenCalledWith(
      expect.objectContaining({
        roleplayId: 'arjun-laid-off',
        version: '0.2.1',
        storyVersion: '0.2',
        storyFingerprint: 'sha256:s',
        note: 'Read the persona and the cases.',
        signedBy: 9,
      }),
    );
    expect(availability.forget).toHaveBeenCalled();
    expect(view).toMatchObject({
      storyVersion: '0.2',
      by: { id: 9, name: 'Meena' },
    });
  });

  it('refuses a version the Lab no longer runs', async () => {
    const { service, signoffs } = build();
    await expect(
      service.signOff(9, { roleplayId: 'arjun-laid-off', version: '0.2.0' }),
    ).rejects.toThrow('now runs version 0.2.1');
    expect(signoffs.save).not.toHaveBeenCalled();
  });

  it('refuses before the automated checks pass', async () => {
    const { service, signoffs } = build(false);
    await expect(
      service.signOff(9, { roleplayId: 'arjun-laid-off', version: '0.2.1' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(signoffs.save).not.toHaveBeenCalled();
  });
});
