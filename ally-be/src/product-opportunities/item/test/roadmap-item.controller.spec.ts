import { NotFoundException } from '@nestjs/common';
import { PATH_METADATA } from '@nestjs/common/constants';
import { RoadmapWatchLevel } from 'src/product-planning/enum/product-planning.enum';
import { RoadmapItemController } from '../roadmap-item.controller';

const user = { id: 5 } as any;
const ITEM: {
  id: string;
  code: string;
  createdBy: number;
  builderSessionId: string | null;
} = {
  id: '11111111-1111-1111-1111-111111111111',
  code: 'OPP-388',
  createdBy: 1,
  builderSessionId: '22222222-2222-2222-2222-222222222222',
};

function build(opts: { role?: string } = {}) {
  const roles = {
    roleOf: jest.fn(async () => opts.role ?? 'idea'),
    previewPromotions: jest.fn(async () => [
      { userId: 3, name: 'Asha', role: 'owner' },
    ]),
  };
  const ceiling = { setCeiling: jest.fn(async () => ({ ceilingUsd: 150 })) };
  const inbox = {
    listGrouped: jest.fn(async () => []),
    markRead: jest.fn(async () => 2),
    setWatch: jest.fn(async (_u, itemId, level) => ({ itemId, level })),
  };
  const items = { get: jest.fn(async () => ({ ...ITEM })) };
  const reader = {
    list: jest.fn(async () => ({ rows: [], total: 0 })),
    search: jest.fn(async () => ({ items: [], recent: [] })),
    detail: jest.fn(async () => ({ code: ITEM.code })),
  };
  const editor = {
    patch: jest.fn(async () => ({ code: ITEM.code })),
    markRead: jest.fn(async () => undefined),
  };
  const needsYou = {
    summary: jest.fn(async () => ({
      count: 0,
      items: [],
      agents: [],
      unread: 0,
    })),
  };
  const controller = new RoadmapItemController(
    roles as never,
    ceiling as never,
    inbox as never,
    items as never,
    reader as never,
    editor as never,
    needsYou as never,
  );
  return { controller, roles, ceiling, inbox, items, reader, editor, needsYou };
}

describe('RoadmapItemController', () => {
  it('notifications answers the grouped inbox, or with view=needs-you the Needs-you summary (US-40)', async () => {
    const { controller, inbox, needsYou } = build();
    await controller.notifications(user);
    expect(inbox.listGrouped).toHaveBeenCalledWith(5);
    expect(needsYou.summary).not.toHaveBeenCalled();
    await expect(controller.notifications(user, 'needs-you')).resolves.toEqual({
      count: 0,
      items: [],
      agents: [],
      unread: 0,
    });
    expect(needsYou.summary).toHaveBeenCalledWith(5);
  });

  it('parses the queue query before handing it to the read model', async () => {
    const { controller, reader } = build();
    await controller.list(user, {
      view: 'leading',
      stage: 'planning,building,nonsense',
      sort: 'votes',
    });
    expect(reader.list).toHaveBeenCalledWith(5, {
      view: 'leading',
      filters: { ideaStage: ['planning', 'building'] },
      sort: 'votes',
      offset: 0,
      limit: 50,
    });
  });

  it('ignores a starred filter from an older client instead of rejecting it', async () => {
    // The Owner star was removed on 2026-12-03; a cached admin bundle may still send the flag.
    const { controller, reader } = build();
    await controller.list(user, { view: 'leading', starred: '1' });
    expect(reader.list).toHaveBeenCalledWith(5, {
      view: 'leading',
      filters: {},
      sort: expect.any(String),
      offset: 0,
      limit: 50,
    });
  });

  it('has no star or unstar route any more', () => {
    const proto = RoadmapItemController.prototype as unknown as Record<
      string,
      unknown
    >;
    const paths = Object.getOwnPropertyNames(proto)
      .filter((name) => typeof proto[name] === 'function')
      .map((name) =>
        String(Reflect.getMetadata(PATH_METADATA, proto[name] as object)),
      );
    expect(paths.some((path) => /(^|\/)star$/.test(path))).toBe(false);
    expect(proto.star).toBeUndefined();
    expect(proto.unstar).toBeUndefined();
  });

  it('returns the role with its global switches', async () => {
    const { controller } = build({ role: 'owner' });
    expect(await controller.myRole(user)).toEqual({
      role: 'owner',
      can: { configure: true, pinView: true, review: true, submit: true },
    });
  });

  it('shows the cutover preview to Owners only', async () => {
    await expect(
      build({ role: 'builder' }).controller.previewRoles(user),
    ).rejects.toMatchObject({ status: 403 });
    expect(
      await build({ role: 'owner' }).controller.previewRoles(user),
    ).toEqual([{ userId: 3, name: 'Asha', role: 'owner' }]);
  });

  it('raises the ceiling on the idea’s plan session', async () => {
    const { controller, ceiling } = build();
    await controller.setCeiling('OPP-388', { ceilingUsd: 150 }, user);
    expect(ceiling.setCeiling).toHaveBeenCalledWith(
      ITEM.builderSessionId,
      5,
      150,
    );
  });

  it('refuses a ceiling on an idea with no session', async () => {
    const { controller, items, ceiling } = build();
    items.get.mockResolvedValueOnce({ ...ITEM, builderSessionId: null });
    await expect(
      controller.setCeiling('OPP-388', { ceilingUsd: 150 }, user),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(ceiling.setCeiling).not.toHaveBeenCalled();
  });

  it('lets the Idea role and up watch, and not a Viewer', async () => {
    await expect(
      build({ role: 'viewer' }).controller.watch(
        'OPP-388',
        { level: RoadmapWatchLevel.ALL },
        user,
      ),
    ).rejects.toMatchObject({ status: 403 });
    const { controller, inbox } = build({ role: 'idea' });
    await controller.watch(
      'OPP-388',
      { level: RoadmapWatchLevel.MILESTONES },
      user,
    );
    expect(inbox.setWatch).toHaveBeenCalledWith(5, ITEM.id, 'milestones');
  });

  it('marks read for the caller only', async () => {
    const { controller, inbox } = build();
    expect(await controller.markRead(user, { groupKeys: ['g1'] })).toEqual({
      updated: 2,
    });
    expect(inbox.markRead).toHaveBeenCalledWith(5, { groupKeys: ['g1'] });
  });
});
