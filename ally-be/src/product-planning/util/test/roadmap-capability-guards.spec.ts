import * as fs from 'fs';
import * as path from 'path';
import type { ShownStage } from '../plan-stage.util';
import {
  capabilitiesFor,
  NO_CAPABILITIES,
  RoadmapCapabilities,
  RoadmapCapabilityItem,
  RoadmapRelationship,
  RoadmapRole,
} from '../roadmap-role.util';

/**
 * US-17: the capability list (what the UI may offer) and the API guards (what the server
 * accepts) say the same thing:
 *
 * 1. Every capability is enforced somewhere: a server guard reads `can.<key>`, or the key is
 *    listed below with the route check that guards it instead. A capability nothing guards and
 *    nothing offers (`close` was one) fails here.
 * 2. Mark released is refused with no plan or builder, the state the audit named.
 */

const SRC = path.resolve(__dirname, '../../..');
const KEYS = Object.keys(NO_CAPABILITIES) as (keyof RoadmapCapabilities)[];

/** Capabilities guarded by a route check of their own rather than by reading `can`. */
const GUARDED_ELSEWHERE: Partial<Record<keyof RoadmapCapabilities, string>> = {
  watch: 'the watch route checks the Idea role (roadmap-item.controller)',
  // Retired with the old Roadmap (2026-12-30): drafts, votes and pinned views have no route left.
  submit: 'retired: drafts closed',
  vote: 'retired: voting closed',
  settleAnswer:
    'settling answers checks the settler (builder-plan-conversation)',
  approveDesign: 'design approval is the Builder route (builder.controller)',
  startBuild:
    'start build is the Builder route; US-33 moves it onto can.startBuild',
  merge: 'merge is the Builder route (builder.controller)',
  release: 'a held release is the release route (roadmap-release.controller)',
  raiseCeiling: 'the ceiling route checks the lead or an Owner',
  editPrd:
    'PRD edits and design drafting are the Builder session routes (visibility interceptor: the lead or an Owner)',
  configure: 'Roadmap settings are Owner routes',
  pinView: 'retired: saved views closed',
  withdrawVote: 'retired: voting closed',
  // Retired (US-17): no route closes an idea; Decline is how an Owner stops one.
  close: 'retired: always false',
};

/** Every non-spec .ts file under these folders, read once. */
const serverSource = (() => {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== 'test') walk(full);
      } else if (
        entry.name.endsWith('.ts') &&
        !entry.name.endsWith('.spec.ts')
      ) {
        out.push(fs.readFileSync(full, 'utf8'));
      }
    }
  };
  for (const dir of ['product-opportunities', 'product-planning', 'builder']) {
    walk(path.join(SRC, dir));
  }
  return out.join('\n');
})();

const item = (
  over: Partial<RoadmapCapabilityItem> = {},
): RoadmapCapabilityItem => ({
  shownStage: 'accepted',
  hasLead: false,
  hasPlan: true,
  planningStarted: false,
  planClosed: false,
  designAwaitingApproval: false,
  readyToBuild: false,
  awaitingMerge: false,
  releaseHeld: false,
  answersConflict: false,
  ...over,
});
const stranger: RoadmapRelationship = {
  isAuthor: false,
  isLead: false,
  isWatcher: false,
};
const lead: RoadmapRelationship = { ...stranger, isLead: true };

describe('capabilities and API guards agree (US-17)', () => {
  it('every capability is guarded on the server, by `can` or by its own route check', () => {
    const unguarded = KEYS.filter(
      (key) =>
        !GUARDED_ELSEWHERE[key] &&
        !new RegExp(`can\\??\\.${key}\\b`).test(serverSource),
    );
    expect(unguarded).toEqual([]);
  });

  it('offers nobody `close`: no route behind it', () => {
    for (const role of ['viewer', 'idea', 'builder', 'owner'] as RoadmapRole[])
      for (const shownStage of [
        'submitted',
        'accepted',
        'planning',
        'building',
      ] as ShownStage[])
        expect(
          capabilitiesFor(role, stranger, item({ shownStage })).close,
        ).toBe(false);
  });

  it('gives Viewers no comment: the conversation is withheld from them', () => {
    for (const shownStage of [
      'submitted',
      'planning',
      'building',
    ] as ShownStage[])
      expect(
        capabilitiesFor('viewer', stranger, item({ shownStage })).comment,
      ).toBe(false);
    expect(
      capabilitiesFor('idea', stranger, item({ shownStage: 'planning' }))
        .comment,
    ).toBe(true);
  });

  describe('Mark released needs someone building it', () => {
    it('is refused on an accepted idea with no plan and no builder, even for an Owner', () => {
      const bare = item({ shownStage: 'accepted', hasPlan: false });
      expect(capabilitiesFor('owner', stranger, bare).markReleased).toBe(false);
      expect(
        capabilitiesFor('owner', stranger, { ...bare, shownStage: 'planning' })
          .markReleased,
      ).toBe(false);
    });

    it('is offered once it is Building, or to the assigned builder and Owners once one is assigned', () => {
      expect(
        capabilitiesFor('owner', stranger, item({ shownStage: 'building' }))
          .markReleased,
      ).toBe(true);
      const assigned = item({ shownStage: 'planning', hasLead: true });
      expect(capabilitiesFor('builder', lead, assigned).markReleased).toBe(
        true,
      );
      expect(capabilitiesFor('owner', stranger, assigned).markReleased).toBe(
        true,
      );
      expect(capabilitiesFor('builder', stranger, assigned).markReleased).toBe(
        false,
      );
    });
  });
});
