import {
  GUARDS_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
} from '@nestjs/common/constants';
import { GoneException, RequestMethod } from '@nestjs/common';
import { RoadmapAdminController } from '../../controller/roadmap-admin.controller';
import { RoadmapOpportunityController } from '../../controller/roadmap-opportunity.controller';
import { RoadmapDictationController } from '../../draft/roadmap-dictation.controller';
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

describe('what stays open now the old Roadmap is closed (12-30)', () => {
  it('answers 410 and says where to go', () => {
    expect(() => new OldRoadmapClosedGuard().canActivate()).toThrow(
      GoneException,
    );
    expect(() => new OldRoadmapClosedGuard().canActivate()).toThrow(
      /Product Hub/,
    );
  });

  it('refuses only handing over a draft', () => {
    expect(closed(RoadmapTransferController)).toEqual([
      'POST drafts/:code/transfer',
    ]);
    const [r] = routes(RoadmapTransferController).filter((x) => x.closed);
    // Access is checked first, so someone with none still gets 401 or 403.
    expect(r.guards.length).toBeGreaterThan(1);
    expect(r.guards[r.guards.length - 1]).toBe(OldRoadmapClosedGuard);
  });

  it('keeps everything the Hub and the apps call', () => {
    expect(open(RoadmapDictationController)).toEqual(['POST dictation']);
    expect(open(RoadmapOpportunityController)).toEqual(
      expect.arrayContaining(['POST bug-reports', 'GET bug-reports/mine']),
    );
    expect(open(RoadmapItemController)).toEqual(
      expect.arrayContaining(['PATCH items/:code', 'POST items/:code/stage']),
    );
    for (const c of [
      RoadmapDictationController,
      RoadmapOpportunityController,
      RoadmapItemController,
      RoadmapAdminController,
    ])
      expect(closed(c)).toEqual([]);
  });
});
