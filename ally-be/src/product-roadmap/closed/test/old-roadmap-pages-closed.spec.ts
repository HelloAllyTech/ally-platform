import {
  GUARDS_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
} from '@nestjs/common/constants';
import { RequestMethod } from '@nestjs/common';
import { RoadmapOldBoardController } from '../../controller/roadmap-old-board.controller';
import { RoadmapPairController } from '../../controller/roadmap-pair.controller';
import { RoadmapDraftController } from '../../draft/roadmap-draft.controller';
import { OldRoadmapClosedGuard } from 'src/product-opportunities/closed/old-roadmap-closed.guard';

/** Every route of a controller, with whether it is closed. */
const routes = (controller: { prototype: object }) =>
  Object.getOwnPropertyNames(controller.prototype).flatMap((name) => {
    const fn = (controller.prototype as Record<string, unknown>)[
      name
    ] as object;
    const method = Reflect.getMetadata(METHOD_METADATA, fn);
    if (method === undefined) return [];
    const guards: unknown[] = Reflect.getMetadata(GUARDS_METADATA, fn) ?? [];
    return [
      {
        route: `${RequestMethod[method]} ${Reflect.getMetadata(PATH_METADATA, fn)}`,
        closed: guards.includes(OldRoadmapClosedGuard),
        guards,
      },
    ];
  });
const closed = (controller: { prototype: object }) =>
  routes(controller)
    .filter((r) => r.closed)
    .map((r) => r.route)
    .sort();
const open = (controller: { prototype: object }) =>
  routes(controller)
    .filter((r) => !r.closed)
    .map((r) => r.route);

describe('the old Roadmap pages are closed (12-30)', () => {
  it('refuses new ideas, draft edits and votes', () => {
    expect(closed(RoadmapDraftController)).toEqual([
      'PATCH drafts/:code',
      'POST drafts',
      'POST drafts/:code/add-to/:targetCode',
      'POST drafts/:code/checks/:checkId/reopen',
      'POST drafts/:code/idea-cap',
      'POST drafts/:code/split',
      'POST drafts/:code/submit',
      'POST drafts/:code/turn',
    ]);
    expect(closed(RoadmapPairController)).toEqual([
      'GET next',
      'POST :pickId/pick',
      'POST :pickId/skip',
    ]);
    expect(open(RoadmapPairController)).toEqual([]);
    expect(closed(RoadmapOldBoardController)).toEqual(['PUT allocations']);
  });

  it('keeps old drafts readable', () => {
    expect(open(RoadmapDraftController)).toEqual(
      expect.arrayContaining(['GET drafts', 'GET drafts/:code']),
    );
  });

  it('checks access first, so someone with none still gets 401 or 403', () => {
    for (const c of [
      RoadmapDraftController,
      RoadmapPairController,
      RoadmapOldBoardController,
    ])
      for (const r of routes(c).filter((x) => x.closed)) {
        expect(r.guards.length).toBeGreaterThan(1);
        expect(r.guards[r.guards.length - 1]).toBe(OldRoadmapClosedGuard);
      }
  });
});
