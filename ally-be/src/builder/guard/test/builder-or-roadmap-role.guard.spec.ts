import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { BuilderRoomController } from '../../controller/builder-room.controller';
import { BuilderController } from '../../controller/builder.controller';
import { BuilderEvalController } from '../../eval/controller/builder-eval.controller';
import { RoadmapUpNextController } from 'src/product-roadmap/controller/roadmap-up-next.controller';
import {
  BUILDER_ROADMAP_MIN_ROLE_KEY,
  BuilderOrRoadmapRoleGuard,
} from '../builder-or-roadmap-role.guard';
import {
  RoadmapGrants,
  RoadmapRole,
  roleFromGrants,
} from 'src/product-planning/util/roadmap-role.util';

/** Who holds what, the way RoadmapRoleService reads it (see `grantsOf`). */
const GRANTS: Record<string, RoadmapGrants> = {
  none: { roadmap: false, builder: false, manage: false, restricted: false },
  idea: { roadmap: true, builder: false, manage: false, restricted: false },
  builder: { roadmap: true, builder: true, manage: false, restricted: false },
  // An Owner: Manage toggle + edit Roadmap. No Builder toggle, no edit Builder.
  owner: { roadmap: true, builder: false, manage: true, restricted: false },
  viewer: { roadmap: true, builder: false, manage: true, restricted: true },
};

function build(opts: {
  floor?: RoadmapRole;
  builderGate?: 'ok' | 'forbidden' | 'unauthorized';
  grants?: RoadmapGrants;
  rolesThrow?: boolean;
}) {
  const refuse = (error: Error) => async () => {
    throw error;
  };
  const gate = (kind: string | undefined) =>
    kind === 'forbidden'
      ? jest.fn(refuse(new ForbiddenException('no builder')))
      : kind === 'unauthorized'
        ? jest.fn(refuse(new UnauthorizedException()))
        : jest.fn(async () => true);
  const reflector = {
    getAllAndOverride: jest.fn(() => opts.floor),
  } as unknown as Reflector;
  const roles = {
    roleOf: jest.fn(async () => {
      if (opts.rolesThrow) throw new Error('db down');
      return roleFromGrants(opts.grants ?? GRANTS.none);
    }),
  };
  const guard = new BuilderOrRoadmapRoleGuard(
    reflector,
    { canActivate: jest.fn(async () => true) } as never,
    { canActivate: gate(opts.builderGate ?? 'forbidden') } as never,
    roles as never,
  );
  const call = (user: unknown = { id: 9 }) =>
    guard.canActivate({
      getHandler: () => undefined,
      getClass: () => undefined,
      switchToHttp: () => ({ getRequest: () => ({ user }) }),
    } as never);
  return { call, roles };
}

describe('BuilderOrRoadmapRoleGuard (US-43: guards follow the Roadmap role)', () => {
  it('leaves a person with Builder access to Builder’s own gate', async () => {
    const { call, roles } = build({ builderGate: 'ok', floor: 'owner' });
    await expect(call()).resolves.toBe(true);
    expect(roles.roleOf).not.toHaveBeenCalled();
  });

  // The Roadmap shows an Owner the Builder agent tab and Settings; the guard must agree.
  describe.each([
    ['a read the Builder agent tab makes', 'builder' as RoadmapRole],
    ['a change to the agent or Settings', 'owner' as RoadmapRole],
  ])('%s', (_label, floor) => {
    it.each([
      ['none', false],
      ['viewer', false],
      ['idea', false],
      // A Roadmap Builder holds the Builder toggle, so Builder's gate passes them first; with the
      // toggle missing the role alone still opens only the routes that ask for `builder`.
      ['builder', floor === 'builder'],
      ['owner', true],
    ])(
      'role %s without the Builder toggle: allowed=%s',
      async (role, allowed) => {
        const { call } = build({ floor, grants: GRANTS[role] });
        if (allowed) {
          await expect(call()).resolves.toBe(true);
        } else {
          await expect(call()).rejects.toThrow(ForbiddenException);
        }
      },
    );
  });

  it('keeps the original refusal for a route that names no floor', async () => {
    const { call } = build({ floor: undefined, grants: GRANTS.owner });
    await expect(call()).rejects.toThrow(ForbiddenException);
  });

  it('fails closed when the role cannot be read', async () => {
    const { call } = build({
      floor: 'owner',
      grants: GRANTS.owner,
      rolesThrow: true,
    });
    await expect(call()).rejects.toThrow(ForbiddenException);
  });

  it('does not turn a missing sign-in into a pass', async () => {
    const { call } = build({
      builderGate: 'unauthorized',
      floor: 'owner',
      grants: GRANTS.owner,
    });
    await expect(call()).rejects.toThrow(UnauthorizedException);
    const noUser = build({ floor: 'owner', grants: GRANTS.owner });
    await expect(noUser.call(null)).rejects.toThrow(ForbiddenException);
  });
});

describe('the routes the Roadmap shows an Owner carry a role floor (US-43)', () => {
  const floors = (controller: { prototype: object }) => {
    const proto = controller.prototype as Record<string, unknown>;
    return Object.getOwnPropertyNames(proto)
      .filter(
        (name) =>
          name !== 'constructor' &&
          typeof proto[name] === 'function' &&
          // Only HTTP handlers carry a route path.
          Reflect.getMetadata('path', proto[name] as object) !== undefined,
      )
      .map((name) => ({
        name,
        floor: Reflect.getMetadata(
          BUILDER_ROADMAP_MIN_ROLE_KEY,
          proto[name] as object,
        ) as RoadmapRole | undefined,
      }));
  };

  it('every Builder tab route (Now, History, Ask, Tell, Rules, partner scoreboard) has one', () => {
    const rows = floors(BuilderRoomController);
    expect(rows.length).toBeGreaterThan(10);
    expect(rows.filter((r) => !r.floor)).toEqual([]);
  });

  it('every route behind Evals has one, except the prompts-toggle ones', () => {
    const missing = floors(BuilderEvalController)
      .filter((r) => !r.floor)
      .map((r) => r.name);
    // gated-prompts and prompt-candidates are gated on the Prompts toggle, not Builder's.
    expect(missing.sort()).toEqual(
      ['gatedPrompts', 'submitPromptCandidate'].sort(),
    );
  });

  it('Settings, Scoreboard, Pipeline, Knowledge and Repo maps have one; only Owners change Settings', () => {
    const byName = new Map(
      floors(BuilderController).map((r) => [r.name, r.floor]),
    );
    expect(byName.get('getSettings')).toBe('builder');
    expect(byName.get('updateSettings')).toBe('owner');
    expect(byName.get('scoreboard')).toBe('builder');
    expect(byName.get('pipelineHealth')).toBe('builder');
    expect(byName.get('listExemplars')).toBe('builder');
  });

  it('Up next and Start carry one too (Start is what Open session calls)', () => {
    const byName = new Map(
      floors(RoadmapUpNextController).map((r) => [r.name, r.floor]),
    );
    expect(byName.get('upNext')).toBe('builder');
    expect(byName.get('start')).toBe('owner');
    expect(byName.get('putBack')).toBe('owner');
  });
});
