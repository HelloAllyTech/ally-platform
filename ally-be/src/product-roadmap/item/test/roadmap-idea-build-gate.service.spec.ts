import { ConflictException, ForbiddenException } from '@nestjs/common';
import { ideaBuildGateRegistry } from 'src/product-planning/service/idea-build-gate.registry';
import {
  RoadmapIdeaBuildGateService,
  startBuildRefusal,
} from '../roadmap-idea-build-gate.service';

const planning = (over: Record<string, unknown> = {}) => ({
  stage: 'planning',
  step: 'ready',
  planClosed: null,
  ...over,
});

describe('startBuildRefusal (US-33)', () => {
  const item = (
    shownStage: string,
    can: Record<string, boolean>,
    statusParts: Record<string, unknown> = planning(),
  ) => ({ code: 'OPP-0001', shownStage, can, statusParts }) as never;

  it('lets the assigned builder or an Owner build once the plan is ready', () => {
    expect(
      startBuildRefusal(item('planning', { setBuildMode: true })),
    ).toBeNull();
    expect(
      startBuildRefusal(
        item(
          'planning',
          { setBuildMode: true },
          planning({ step: 'prd', planClosed: { at: 'x' } }),
        ),
      ),
    ).toBeNull();
    // A retry while it is Building.
    expect(
      startBuildRefusal(
        item('building', { setBuildMode: true }, { stage: 'building' }),
      ),
    ).toBeNull();
  });

  it('refuses mid-planning, with nobody assigned, and on an idea nobody pursues', () => {
    expect(
      startBuildRefusal(
        item('planning', { setBuildMode: true }, planning({ step: 'prd' })),
      ),
    ).toMatch(/not ready/);
    expect(
      startBuildRefusal(item('planning', { setBuildMode: false })),
    ).toMatch(/Only the builder/);
    expect(
      startBuildRefusal(item('declined', { setBuildMode: false })),
    ).toMatch(/^IDEA-\d+ is Not pursuing/);
    expect(startBuildRefusal(item('accepted', { setBuildMode: true }))).toMatch(
      /not Planned yet/,
    );
  });
});

describe('RoadmapIdeaBuildGateService (US-33)', () => {
  afterEach(() => ideaBuildGateRegistry.clear());

  const build = (
    row: Record<string, unknown> | null,
    detail: Record<string, unknown> = {},
    roadmapOn = true,
  ) => {
    const dataSource = { query: jest.fn(async () => (row ? [row] : [])) };
    const reader = {
      detail: jest.fn(async () => ({
        code: 'OPP-0001',
        shownStage: 'planning',
        statusParts: planning({ step: 'prd' }),
        can: { setBuildMode: false },
        ...detail,
      })),
    };
    const settings = {
      getRoadmapV2: jest.fn(async () => ({ enabled: roadmapOn })),
    };
    const service = new RoadmapIdeaBuildGateService(
      dataSource as never,
      reader as never,
      settings as never,
    );
    service.onModuleInit();
    return { service, reader };
  };
  const live = {
    code: 'OPP-0001',
    reviewState: 'accepted',
    stage: 'prioritised',
    deleted: false,
    closed: null,
  };

  it('refuses start build on an idea mid-planning with no builder, through the registry Builder calls', async () => {
    build(live);
    await expect(
      ideaBuildGateRegistry.assertCanStartBuild('s-1', 5),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('says why to the builder when the plan is not ready', async () => {
    build(live, { can: { setBuildMode: true } });
    await expect(
      ideaBuildGateRegistry.assertCanStartBuild('s-1', 5),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('leaves sessions no idea points at, and the Roadmap switched off, to Builder', async () => {
    const none = build(null);
    await expect(
      none.service.assertCanStartBuild('s-1', 5),
    ).resolves.toBeUndefined();
    const off = build(live, {}, false);
    await expect(
      off.service.assertCanStartBuild('s-1', 5),
    ).resolves.toBeUndefined();
    expect(off.reader.detail).not.toHaveBeenCalled();
  });

  it('stops automatic work on a declined, closed or archived idea, and only those', async () => {
    build({ ...live, reviewState: 'declined' });
    await expect(ideaBuildGateRegistry.allowsAutomation('s-1')).resolves.toBe(
      false,
    );
    build({ ...live, closed: true });
    await expect(ideaBuildGateRegistry.allowsAutomation('s-1')).resolves.toBe(
      false,
    );
    build({ ...live, stage: 'archived' });
    await expect(ideaBuildGateRegistry.allowsAutomation('s-1')).resolves.toBe(
      false,
    );
    build(live);
    await expect(ideaBuildGateRegistry.allowsAutomation('s-1')).resolves.toBe(
      true,
    );
    build(null);
    await expect(ideaBuildGateRegistry.allowsAutomation('s-1')).resolves.toBe(
      true,
    );
  });

  it('with nothing registered every check passes', async () => {
    ideaBuildGateRegistry.clear();
    await expect(ideaBuildGateRegistry.allowsAutomation('s-1')).resolves.toBe(
      true,
    );
    await expect(
      ideaBuildGateRegistry.assertCanStartBuild('s-1', 5),
    ).resolves.toBeUndefined();
  });
});
