import { OldRoadmapLink } from '../opportunities/old-roadmap-link';

/**
 * Chunk 10d: the old Roadmap row is the one source of truth for an imported Opportunity. The link
 * reads the row, then lets the old Roadmap's own read model (its board's stage, builder and
 * details) win; without an old Roadmap role it answers from the row alone.
 */
describe('OldRoadmapLink (chunk 10d)', () => {
  const row = {
    id: 'old-1',
    code: 'OPP-0001',
    description: 'Old title\n\nThe body',
    stage: 'released',
    stageOverride: null,
    reviewState: 'accepted',
    ownerUserId: 5,
    ownerName: 'Shubham',
    releasedAt: new Date('2026-06-01T00:00:00Z'),
    plannedMonth: '2026-05',
    effort: 'm',
    goalId: 'g-1',
    goalName: 'Engagement',
  };
  const db = (rows = [row]) => ({ query: jest.fn(async () => rows) }) as never;

  it('answers from the row alone when the old read model refuses (no old Roadmap role)', async () => {
    const reader = {
      rowsFor: jest.fn(async () => {
        throw new Error('no access');
      }),
    } as never;
    const views = await new OldRoadmapLink(db(), reader).views(1, ['opp-0001']);
    expect(views.get('OPP-0001')).toEqual({
      oldId: 'old-1',
      code: 'OPP-0001',
      title: 'Old title',
      ideaStage: 'released',
      stage: 'released',
      lead: { userId: 5, name: 'Shubham' },
      leadFromOwner: true,
      goal: { id: 'g-1', name: 'Engagement' },
      plannedMonth: '2026-05',
      size: 'm',
      releasedAt: '2026-06-01T00:00:00.000Z',
      source: 'row',
    });
  });

  it('lets the old read model win: an edit on the old Roadmap shows in the Hub', async () => {
    const reader = {
      rowsFor: jest.fn(async () => [
        {
          code: 'OPP-0001',
          title: 'Retitled on the old Roadmap',
          ideaStage: 'building',
          lead: { id: 9, name: 'Builder' },
          goal: undefined,
          plannedMonth: null,
          size: 'l',
          releasedAt: null,
        },
      ]),
    } as never;
    const v = (
      await new OldRoadmapLink(db(), reader).views(1, ['OPP-0001'])
    ).get('OPP-0001')!;
    expect([
      v.title,
      v.stage,
      v.lead,
      v.leadFromOwner,
      v.size,
      v.source,
    ]).toEqual([
      'Retitled on the old Roadmap',
      'building',
      { userId: 9, name: 'Builder' },
      false,
      'l',
      'read_model',
    ]);
  });

  it('shows the old owner, read-only, when the old Roadmap names no builder', async () => {
    const reader = {
      rowsFor: jest.fn(async () => [
        {
          code: 'OPP-0001',
          title: 'T',
          ideaStage: 'released',
          lead: undefined,
          size: null,
          plannedMonth: null,
          releasedAt: null,
        },
      ]),
    } as never;
    const v = (
      await new OldRoadmapLink(db(), reader).views(1, ['OPP-0001'])
    ).get('OPP-0001')!;
    expect([v.lead, v.leadFromOwner]).toEqual([
      { userId: 5, name: 'Shubham' },
      true,
    ]);
  });

  it('reads nothing for no codes, and leaves out a code with no live old row', async () => {
    const reader = { rowsFor: jest.fn() } as never;
    const empty = db([]);
    expect((await new OldRoadmapLink(empty, reader).views(1, [])).size).toBe(0);
    expect(
      (await new OldRoadmapLink(empty, reader).views(1, ['OPP-9'])).size,
    ).toBe(0);
  });
});
