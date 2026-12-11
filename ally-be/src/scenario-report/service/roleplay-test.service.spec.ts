import { BadRequestException } from '@nestjs/common';
import { RoleplayTestService } from './roleplay-test.service';

const STATES = [
  { scoreLower: 0, scoreUpper: 50 },
  { scoreLower: 50, scoreUpper: 100 },
];

function setup(opts: {
  scenario?: any;
  rubric?: { id: string; category: string; name: string | null }[];
  reports?: any[];
}) {
  const query = jest.fn(async (sql: string) => {
    if (sql.includes('FROM "scenario_behavior_instructions"'))
      return opts.rubric ?? [];
    if (sql.includes('FROM "scenario_reports"')) return opts.reports ?? [];
    if (sql.includes('"metadata"->\'states\'')) return [{ states: STATES }];
    if (sql.includes('FROM "scenarios"'))
      return opts.scenario ? [opts.scenario] : [];
    return [];
  });
  let n = 0;
  const reports = {
    createScenarioReport: jest.fn(async () => ({ id: `rep-${++n}` })),
  };
  const service = new RoleplayTestService(reports as any, { query } as any);
  return { service, query, reports };
}

const scenario = {
  id: 7,
  description: 'A caller',
  metadata: { languageVoices: { '3': 'voice' }, states: STATES },
};
const rubric = [
  { id: 'a', category: 'SHOULD_DO', name: 'Reflect feelings' },
  { id: 'b', category: 'SHOULD_NOT_DO', name: 'Lecture' },
];

describe('RoleplayTestService', () => {
  it('starts a good and a poor run in the roleplay language and tags both with one test id', async () => {
    const { service, query, reports } = setup({ scenario, rubric });
    await service.start(7, 1);
    expect(reports.createScenarioReport).toHaveBeenCalledTimes(2);
    const dtos = reports.createScenarioReport.mock.calls.map(
      (c: any[]) => c[1],
    );
    expect(dtos.map((d: any) => d.languageId)).toEqual([3, 3]);
    expect(dtos[0].helperAgentPrompt).toContain('skilled');
    expect(dtos[1].helperAgentPrompt).toContain('untrained');
    const tags = query.mock.calls
      .filter((c: any[]) => String(c[0]).includes('UPDATE "scenario_reports"'))
      .map((c: any[]) => JSON.parse(c[1][1]).roleplayTest);
    expect(tags.map((t: any) => t.kind)).toEqual(['good', 'poor']);
    expect(tags[0].id).toBe(tags[1].id);
  });

  it('refuses a roleplay without should-do behaviours', async () => {
    const { service } = setup({ scenario, rubric: [rubric[1]] });
    await expect(service.start(7, 1)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('refuses a roleplay without a client voice when no language is given', async () => {
    const { service } = setup({
      scenario: { ...scenario, metadata: {} },
      rubric,
    });
    await expect(service.start(7, 1)).rejects.toThrow(/language and voice/);
  });

  it('reads the newest pair and its verdict', async () => {
    const at = new Date('2026-12-11T10:00:00Z');
    const { service } = setup({
      reports: [
        {
          id: 'p2',
          status: 'COMPLETED',
          createdAt: at,
          metadata: {
            roleplayTest: { id: 'new', kind: 'poor' },
            finalScore: 30,
          },
        },
        {
          id: 'g2',
          status: 'COMPLETED',
          createdAt: at,
          metadata: {
            roleplayTest: { id: 'new', kind: 'good' },
            finalScore: 80,
          },
        },
        {
          id: 'p1',
          status: 'COMPLETED',
          createdAt: at,
          metadata: {
            roleplayTest: { id: 'old', kind: 'poor' },
            finalScore: 90,
          },
        },
      ],
    });
    const view = await service.latest(7);
    expect(view).toMatchObject({
      testId: 'new',
      passScore: 50,
      good: { reportId: 'g2', score: 80 },
      poor: { reportId: 'p2', score: 30 },
      verdict: 'works',
    });
  });

  it('is null when the roleplay was never tested', async () => {
    const { service } = setup({});
    expect(await service.latest(7)).toBeNull();
  });
});
