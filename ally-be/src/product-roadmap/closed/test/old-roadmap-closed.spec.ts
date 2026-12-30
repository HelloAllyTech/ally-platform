import {
  GUARDS_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
} from '@nestjs/common/constants';
import { GoneException, RequestMethod } from '@nestjs/common';
import { RoadmapAdminController } from '../../controller/roadmap-admin.controller';
import { RoadmapOpportunityController } from '../../controller/roadmap-opportunity.controller';
import { RoadmapPairController } from '../../controller/roadmap-pair.controller';
import { RoadmapDraftController } from '../../draft/roadmap-draft.controller';
import { RoadmapItemController } from '../../item/roadmap-item.controller';
import { RoadmapTransferController } from '../../transfer/roadmap-transfer.controller';
import { OldRoadmapClosedGuard } from '../old-roadmap-closed.guard';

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

describe('the old Roadmap is closed (12-30)', () => {
  it('answers 410 and says where to go', () => {
    expect(() => new OldRoadmapClosedGuard().canActivate()).toThrow(
      GoneException,
    );
    expect(() => new OldRoadmapClosedGuard().canActivate()).toThrow(
      /Product Hub/,
    );
  });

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
    expect(closed(RoadmapOpportunityController)).toEqual(['PUT allocations']);
    expect(closed(RoadmapTransferController)).toEqual([
      'POST drafts/:code/transfer',
    ]);
  });

  it('keeps old drafts readable, and everything the Hub and the apps call', () => {
    expect(open(RoadmapDraftController)).toEqual(
      expect.arrayContaining([
        'GET drafts',
        'GET drafts/:code',
        'POST dictation',
      ]),
    );
    expect(open(RoadmapOpportunityController)).toContain('POST bug-reports');
    expect(open(RoadmapItemController)).toEqual(
      expect.arrayContaining(['PATCH items/:code', 'POST items/:code/stage']),
    );
    expect(closed(RoadmapItemController)).toEqual([]);
    expect(closed(RoadmapAdminController)).toEqual([]);
  });

  it('checks access first, so someone with none still gets 401 or 403', () => {
    for (const c of [
      RoadmapDraftController,
      RoadmapPairController,
      RoadmapOpportunityController,
      RoadmapTransferController,
    ])
      for (const r of routes(c).filter((x) => x.closed)) {
        expect(r.guards.length).toBeGreaterThan(1);
        expect(r.guards[r.guards.length - 1]).toBe(OldRoadmapClosedGuard);
      }
  });
});
