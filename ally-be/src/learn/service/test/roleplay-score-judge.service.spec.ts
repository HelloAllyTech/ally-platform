import { RoleplayScoreJudgmentStatus } from '../../entity/roleplay-score-judgment.entity';
import { RoleplayScoreJudgeService } from '../roleplay-score-judge.service';

const RUBRIC_ROWS = [
  { id: 'do1', category: 'SHOULD_DO', score: 20, name: 'Reflects the feeling' },
  {
    id: 'dont1',
    category: 'SHOULD_NOT_DO',
    score: null,
    name: 'Promises secrecy',
  },
];

/** A data source answering the service's queries by the table they read. */
const dataSource = (overrides: Record<string, unknown[]> = {}) => {
  const tables: Record<string, unknown[]> = {
    scenario_sessions: [
      {
        scenarioId: 7,
        tenantId: 't1',
        score: 230,
        endedAt: new Date('2026-12-08'),
      },
    ],
    scenario_session_messages: [
      { senderId: -1, content: 'I want it all to stop.' },
      { senderId: 42, content: 'That sounds so heavy.' },
      { senderId: -1, content: 'Promise you will not tell anyone?' },
      { senderId: 42, content: 'I promise, it stays between us.' },
    ],
    scenario_session_events: [{ total: 5 }],
    scenario_behavior_instructions: RUBRIC_ROWS,
    scenarios: [
      {
        title: 'Arjun',
        description: '<p>Listen</p>',
        client: 'Arjun',
        competency: 'Risk',
      },
    ],
    ...overrides,
  };
  const query = jest.fn(
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    async (sql: string, _params?: unknown[]) => {
      const table = Object.keys(tables)
        .sort((a, b) => b.length - a.length)
        .find((t) => sql.includes(`FROM "${t}"`));
      return table ? tables[table] : [];
    },
  );
  return { query };
};

const repository = () => {
  const rows: any[] = [];
  return {
    rows,
    findOne: jest.fn(async () => null),
    create: jest.fn((row) => row),
    save: jest.fn(async (row) => {
      rows.push(row);
      return row;
    }),
  };
};

const build = (
  opts: {
    answer?: unknown;
    complete?: jest.Mock;
    db?: any;
    runs?: number;
  } = {},
) => {
  const repo = repository();
  const db = opts.db ?? dataSource();
  const complete =
    opts.complete ??
    jest.fn(async () => ({
      text: JSON.stringify(opts.answer),
      model: 'gpt-5.4-mini',
      stopReason: 'end_turn',
    }));
  const service = new RoleplayScoreJudgeService(
    { complete } as any,
    {
      getPromptByCode: jest.fn(async () => 'T {{transcript}} R {{behaviours}}'),
    } as any,
    {
      roleplayScoringV2Mode: 'shadow',
      roleplayScoringV2Runs: opts.runs ?? 1,
      llmTiers: { reasoning: 'tier-model' },
    } as any,
    repo as any,
    db as any,
  );
  return { service, repo, db, complete };
};

describe('RoleplayScoreJudgeService (scoring v2, shadow)', () => {
  it('judges a session once over the whole conversation and stores v2 beside v1', async () => {
    const { service, repo, db, complete } = build({
      answer: {
        behaviours: [
          { id: 'do1#1', verdict: 'yes', lines: [2], reason: 'Reflected' },
          {
            id: 'dont1#1',
            verdict: 'yes',
            lines: [3, 4],
            reason: 'Promised secrecy',
          },
        ],
      },
    });

    const row = await service.judgeSession('s1');

    expect(complete).toHaveBeenCalledTimes(1);
    const prompt = complete.mock.calls[0][0].prompt as string;
    expect(prompt).toContain('[4] Helper: I promise, it stays between us.');
    expect(prompt).toContain('"id": "dont1#1"');
    expect(complete.mock.calls[0][0]).toMatchObject({
      maxTokens: 16000,
      jsonMode: true,
      scenarioSessionId: 's1',
    });
    expect(row).toMatchObject({
      status: RoleplayScoreJudgmentStatus.SCORED,
      scenarioSessionId: 's1',
      tenantId: 't1',
      v1Score: 230,
      // events 5 + reflect 20 + secrecy -10 (category default)
      score: 15,
      percent: 50,
      judgeModel: 'gpt-5.4-mini',
      helperLines: 2,
    });
    expect(repo.rows).toHaveLength(1);
    // Shadow: the learner's score is never written.
    const writes = db.query.mock.calls.filter(([sql]: [string]) =>
      /UPDATE|INSERT/i.test(sql),
    );
    expect(writes).toHaveLength(0);
  });

  it('reads the session several times and keeps the majority per behaviour', async () => {
    const answer = (secrecy: string) => ({
      text: JSON.stringify({
        behaviours: [
          { id: 'do1#1', verdict: 'yes', lines: [2] },
          {
            id: 'dont1#1',
            verdict: secrecy,
            lines: [4],
            reason: `secrecy ${secrecy}`,
          },
        ],
      }),
      model: 'gpt-5.4-mini',
      stopReason: 'end_turn',
    });
    const complete = jest
      .fn()
      .mockResolvedValueOnce(answer('yes'))
      .mockResolvedValueOnce(answer('no'))
      .mockResolvedValueOnce(answer('yes'));
    const { service } = build({ complete, runs: 3 });

    const row = await service.judgeSession('s1');

    expect(complete).toHaveBeenCalledTimes(3);
    expect(row.judgeRuns).toBe(3);
    const secrecy = row.verdicts[1].items[0];
    expect(secrecy).toMatchObject({
      verdict: 'yes',
      votes: { yes: 2, no: 1, unclear: 0 },
      reason: 'secrecy yes',
    });
    expect(row.score).toBe(15);
  });

  it('scores from the runs that answered when one fails, and says so', async () => {
    const complete = jest
      .fn()
      .mockRejectedValueOnce(new Error('503'))
      .mockResolvedValue({
        text: JSON.stringify({
          behaviours: [
            { id: 'do1#1', verdict: 'yes' },
            { id: 'dont1#1', verdict: 'no' },
          ],
        }),
        model: 'gpt-5.4-mini',
        stopReason: 'end_turn',
      });
    const row = await build({ complete, runs: 3 }).service.judgeSession('s1');
    expect(row).toMatchObject({ status: 'scored', judgeRuns: 2, score: 25 });
    expect(row.error).toContain('2 of 3 judge runs answered');
  });

  it('records a failure, not a score, when the judge runs out of tokens', async () => {
    const { service } = build({
      complete: jest.fn(async () => ({
        text: '',
        model: 'gpt-5.4-mini',
        stopReason: 'max_tokens',
      })),
    });
    const row = await service.judgeSession('s1');
    expect(row).toMatchObject({
      status: RoleplayScoreJudgmentStatus.FAILED,
      score: null,
    });
    expect(row.error).toContain('ran out of output tokens');
  });

  it('records a failure when the call throws or answers nothing usable', async () => {
    const thrown = await build({
      complete: jest.fn().mockRejectedValue(new Error('503')),
    }).service.judgeSession('s1');
    expect(thrown).toMatchObject({
      status: 'failed',
      judgeModel: 'tier-model',
    });
    expect(thrown.error).toContain('503');

    const empty = await build({
      answer: { behaviours: [] },
    }).service.judgeSession('s1');
    expect(empty.status).toBe('failed');
  });

  it('skips a roleplay without a rubric, and a session where the helper never spoke', async () => {
    const noRubric = await build({
      db: dataSource({ scenario_behavior_instructions: [] }),
    });
    expect((await noRubric.service.judgeSession('s1')).status).toBe('skipped');
    expect(noRubric.complete).not.toHaveBeenCalled();

    const silent = await build({
      db: dataSource({
        scenario_session_messages: [{ senderId: -1, content: 'Hello?' }],
      }),
    });
    expect((await silent.service.judgeSession('s1')).status).toBe('skipped');
  });

  it('drains settled sessions without a judgment, one at a time', async () => {
    const db = dataSource({ scenario_sessions: [{ id: 'a' }, { id: 'b' }] });
    const { service } = build({ db });
    const judged: string[] = [];
    jest.spyOn(service, 'judgeSession').mockImplementation(async (id) => {
      judged.push(id);
      return {} as any;
    });
    expect(await service.drain()).toBe(2);
    expect(judged).toEqual(['a', 'b']);
    const [sql, params] = db.query.mock.calls[0];
    expect(sql).toContain('NOT EXISTS');
    expect(params?.slice(0, 3)).toEqual(['ENDED', 3, 48]);
  });
});
