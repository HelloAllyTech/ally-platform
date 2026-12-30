import { RoadmapNeedsYouService } from '../roadmap-needs-you.service';

/** US-40: the one Needs-you read — ideas, agent work that is not an idea yet, and the badge. */
describe('RoadmapNeedsYouService', () => {
  const build = (
    role: string,
    counts: Record<string, number> = {},
    opts: {
      lessonRows?: { id: string; createdAt: string }[];
      fail?: string;
    } = {},
  ) => {
    const reader = {
      needsYou: jest.fn(async () => [
        { code: 'OPP-0001' },
        { code: 'OPP-0002' },
      ]),
    };
    const roles = { roleOf: jest.fn(async () => role) };
    const dataSource = {
      query: jest.fn(async (sql: string) => {
        if (opts.fail && sql.includes(opts.fail)) throw new Error('no table');
        if (sql.includes(`status = 'open'`))
          return [{ n: counts.open ?? 0, since: '2026-11-20T00:00:00Z' }];
        if (sql.includes('"needsYouDismissedAt" IS NULL'))
          return [{ n: counts.stuck ?? 0, since: null }];
        if (sql.includes('lesson_proposed')) return opts.lessonRows ?? [];
        if (sql.includes("lastError'->>'message' IS NULL"))
          return [{ n: counts.handoff ?? 0, since: null }];
        if (sql.includes('IS NOT NULL'))
          return [{ n: counts.failed ?? 0, since: null }];
        if (sql.includes('DISTINCT "groupKey"')) return [{ n: 4 }];
        return [];
      }),
    };
    const service = new RoadmapNeedsYouService(
      reader as never,
      roles as never,
      dataSource as never,
    );
    return { service, reader, dataSource };
  };

  it('an Owner sees ideas plus suggested drafts, stuck cards, lessons and hand-offs; the badge counts one per line', async () => {
    const { service } = build(
      'owner',
      { open: 3, stuck: 1, handoff: 2, failed: 1 },
      { lessonRows: [{ id: 'n1', createdAt: '2026-11-27T00:00:00Z' }] },
    );
    const out = await service.summary(7);
    expect(out.items).toHaveLength(2);
    expect(out.agents.map((a) => a.key)).toEqual([
      'suggestedDrafts',
      'pmCardStuck',
      'lessonsProposed',
      'debriefHandoff',
      'debriefHandoffFailed',
    ]);
    expect(
      out.agents.find((a) => a.key === 'lessonsProposed')?.noticeIds,
    ).toEqual(['n1']);
    expect(out.count).toBe(2 + 5);
    expect(out.unread).toBe(4);
  });

  it('a builder sees Debrief hand-offs but not the PM Agent lines', async () => {
    const { service } = build('builder', { open: 3, stuck: 1, handoff: 2 });
    const out = await service.summary(8);
    expect(out.agents.map((a) => a.key)).toEqual(['debriefHandoff']);
  });

  it('an Idea-role person sees only their ideas', async () => {
    const { service } = build('idea', { open: 3, handoff: 2 });
    const out = await service.summary(5);
    expect(out.agents).toEqual([]);
    expect(out.count).toBe(2);
  });

  it('a table that cannot be read leaves its line out and never fails the badge', async () => {
    const { service } = build('owner', { open: 3 }, { fail: 'pm_agent_cards' });
    const out = await service.summary(7);
    expect(out.agents.map((a) => a.key)).not.toContain('suggestedDrafts');
    expect(out.count).toBe(2);
  });

  it('no Roadmap role: nothing, and nothing loaded', async () => {
    const { service, reader } = build('none');
    expect(await service.summary(1)).toEqual({
      count: 0,
      items: [],
      agents: [],
      unread: 0,
    });
    expect(reader.needsYou).not.toHaveBeenCalled();
  });
});
