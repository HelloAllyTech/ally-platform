import { NotFoundException } from '@nestjs/common';
import { RoadmapDraftAccessService } from '../roadmap-draft-access.service';

const ME = 7;
const SESSION = '00000000-0000-4000-8000-000000000001';

function build(row: Record<string, unknown> | null) {
  const qb = {
    addSelect: () => qb,
    where: () => qb,
    andWhere: () => qb,
    getOne: jest.fn(async () => row),
  };
  const dataSource = { query: jest.fn<Promise<unknown>, any[]>() };
  const store = {
    repository: { createQueryBuilder: () => qb },
    get: jest.fn(async () => row),
    patchPlan: jest.fn(),
  };
  return {
    access: new RoadmapDraftAccessService(dataSource as never, store as never),
    dataSource,
    store,
  };
}
const draft = (over: Record<string, unknown> = {}) => ({
  id: SESSION,
  createdBy: 99,
  visibility: 'private',
  plan: { code: 'OPP-0900' },
  ...over,
});

describe('RoadmapDraftAccessService', () => {
  it('finds your own draft, and says not found for someone else’s or one already submitted', async () => {
    await expect(
      build(draft({ createdBy: ME })).access.ownDraft(ME, 'OPP-0900'),
    ).resolves.toMatchObject({ id: SESSION });
    for (const row of [
      draft(),
      draft({ createdBy: ME, visibility: 'team' }),
      null,
    ])
      await expect(
        build(row).access.ownDraft(ME, 'OPP-0900'),
      ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('finds anyone’s draft to read, but not a submitted one', async () => {
    await expect(
      build(draft()).access.readableDraft('OPP-0900'),
    ).resolves.toMatchObject({ createdBy: 99 });
    await expect(
      build(draft({ visibility: 'team' })).access.readableDraft('OPP-0900'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('hands the draft over and keeps the change of hands', async () => {
    const { access, dataSource, store } = build(draft());
    dataSource.query.mockResolvedValue([[{ id: 'x' }], 1]);
    await expect(access.transferAuthor(SESSION, 99, ME)).resolves.toBe(true);
    // Compare-and-set on the previous author: two changes at once end with one author.
    expect(dataSource.query.mock.calls[0][0]).toContain('SET "createdBy" = $2');
    expect(dataSource.query.mock.calls[0][1]).toEqual([SESSION, ME, 99]);
    expect(store.patchPlan).toHaveBeenCalledWith(
      SESSION,
      expect.objectContaining({
        authorClaims: [
          expect.objectContaining({ fromUserId: 99, toUserId: ME }),
        ],
      }),
    );
  });

  it('changes nothing when the author is no longer the one asked about', async () => {
    const { access, dataSource, store } = build(draft());
    dataSource.query.mockResolvedValue([[], 0]);
    await expect(access.transferAuthor(SESSION, 99, ME)).resolves.toBe(false);
    expect(store.patchPlan).not.toHaveBeenCalled();
  });
});
