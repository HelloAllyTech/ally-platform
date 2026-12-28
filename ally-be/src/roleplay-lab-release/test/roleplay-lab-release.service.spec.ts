import { ConflictException, NotFoundException } from '@nestjs/common';
import { ScenarioEngine } from 'src/learn/enum/scenario-engine.enum';
import { ScenarioStatus } from 'src/learn/type/scenario.type';
import { RoleplayLabReleaseAudience } from '../entity/roleplay-lab-release-audience.entity';
import { RoleplayLabReleaseEvent } from '../entity/roleplay-lab-release-event.entity';
import { RoleplayLabRelease } from '../entity/roleplay-lab-release.entity';
import { ScenarioTenants } from 'src/learn/entity/scenario-tenants.entity';
import { Scenarios } from 'src/learn/entity/scenarios.entity';
import { Tenant } from 'src/tenant/entity/tenant.entity';
import { ScenarioCohortRestriction } from 'src/cohort/entity/scenario-cohort-restriction.entity';
import {
  RoleplayLabReleaseService,
  audienceOf,
  withdrawBlockedMessage,
} from '../service/roleplay-lab-release.service';
import type { LabRoleplayDigest } from '../type/roleplay-lab-release.types';

jest.mock('src/learn/util/global-scenario-tenant-lock.util', () => ({
  acquireGlobalScenarioTenantLock: jest.fn().mockResolvedValue(undefined),
}));

const repo = () => ({
  find: jest.fn().mockResolvedValue([]),
  findOne: jest.fn().mockResolvedValue(null),
  count: jest.fn().mockResolvedValue(0),
  insert: jest.fn().mockResolvedValue({ identifiers: [] }),
  update: jest.fn().mockResolvedValue({ affected: 1 }),
  delete: jest.fn().mockResolvedValue({ affected: 1 }),
  save: jest.fn(async (row) => ({ id: 42, ...row })),
  create: jest.fn((row) => row),
});

const digest = (ok: boolean): LabRoleplayDigest => ({
  id: 'exam_stress',
  code: 'LAB-001',
  version: '1.2.0',
  title: 'Exam stress',
  summary: 'A student who cannot sleep.',
  setting: 'phone',
  portrait: true,
  voice: { name: 'Asha', provider: 'deepgram' },
  languages: ['en'],
  focusSkills: [],
  gate: {
    ok,
    state: ok ? 'ok' : 'failing',
    message: ok
      ? 'Every test case passes on the current code.'
      : '1 test case failing, 1 of them safety.',
    passed: ok ? 4 : 3,
    cases: 4,
    blocking: ok ? [] : ['LAB-001-T04'],
    failingSafety: ok ? [] : ['LAB-001-T04'],
    warnings: [],
  },
});

const build = () => {
  const tx = {
    [RoleplayLabRelease.name]: repo(),
    [RoleplayLabReleaseAudience.name]: repo(),
    [RoleplayLabReleaseEvent.name]: repo(),
    [ScenarioTenants.name]: repo(),
    [ScenarioCohortRestriction.name]: repo(),
    [Scenarios.name]: repo(),
    [Tenant.name]: repo(),
  };
  const manager = {
    getRepository: jest.fn((entity: { name: string }) => tx[entity.name]),
    query: jest.fn().mockResolvedValue(undefined),
  };
  const dataSource = {
    transaction: jest.fn(async (fn: (m: unknown) => unknown) => fn(manager)),
    getRepository: jest.fn(() => repo()),
    query: jest.fn().mockResolvedValue([]),
  };
  const availability = { digests: jest.fn() };
  const releases = repo();
  const audiences = repo();
  const events = repo();
  const scenarioTenants = repo();
  const restrictions = repo();
  const cohorts = repo();
  const tenants = repo();
  const users = repo();
  const signoffs = repo();
  const covers = { sync: jest.fn().mockResolvedValue(null) };
  const service = new RoleplayLabReleaseService(
    availability as never,
    covers as never,
    dataSource as never,
    releases as never,
    audiences as never,
    events as never,
    scenarioTenants as never,
    restrictions as never,
    cohorts as never,
    tenants as never,
    users as never,
    signoffs as never,
  );
  return {
    service,
    tx,
    manager,
    dataSource,
    availability,
    covers,
    releases,
    audiences,
    scenarioTenants,
    restrictions,
    cohorts,
  };
};

const releaseRow = {
  id: 'rel-1',
  scenarioId: 42,
  roleplayId: 'exam_stress',
  roleplayCode: 'LAB-001',
  allTenants: false,
  status: 'released',
  releasedAt: new Date('2026-12-01T00:00:00Z'),
  withdrawnAt: null,
};

describe('RoleplayLabReleaseService', () => {
  describe('release', () => {
    it('refuses while a test case (safety included) fails', async () => {
      const { service, availability, manager } = build();
      availability.digests.mockResolvedValue(
        new Map([['exam_stress', digest(false)]]),
      );
      await expect(
        service.release(1, {
          roleplayId: 'exam_stress',
          allTenants: true,
          tenantIds: [],
        }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(manager.getRepository).not.toHaveBeenCalled();
    });

    it('is a 404 for a roleplay the worker does not have', async () => {
      const { service, availability } = build();
      availability.digests.mockResolvedValue(new Map());
      await expect(
        service.release(1, {
          roleplayId: 'nope',
          allTenants: true,
          tenantIds: [],
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('creates the scenario shell, offers it to the chosen organizations and records it', async () => {
      const { service, availability, covers, tx, releases } = build();
      availability.digests.mockResolvedValue(
        new Map([['exam_stress', digest(true)]]),
      );
      tx[Tenant.name].find.mockResolvedValue([{ id: 't-1' }, { id: 't-2' }]);
      releases.findOne.mockResolvedValue(releaseRow);
      await service.release(9, {
        roleplayId: 'exam_stress',
        allTenants: false,
        tenantIds: ['t-1', 't-2'],
      });
      expect(tx[Scenarios.name].create).toHaveBeenCalledWith(
        expect.objectContaining({
          engine: ScenarioEngine.ROLEPLAY_LAB,
          status: ScenarioStatus.ACTIVE,
          isPublic: false,
          metadata: {
            labRoleplay: { id: 'exam_stress', code: 'LAB-001' },
            // Counselors get a debrief unless staff switch it off (decision 4).
            feedbackTabs: { debrief: true },
          },
        }),
      );
      expect(tx[ScenarioTenants.name].insert).toHaveBeenCalledWith([
        { scenarioId: 42, tenantId: 't-1' },
        { scenarioId: 42, tenantId: 't-2' },
      ]);
      // Arriving sets no audience: nobody sees it until groups are picked.
      expect(tx[RoleplayLabReleaseAudience.name].insert).not.toHaveBeenCalled();
      // Its cover is the Lab's portrait.
      expect(covers.sync).toHaveBeenCalledWith(
        42,
        'exam_stress',
        digest(true).version,
      );
      expect(tx[RoleplayLabReleaseEvent.name].insert).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'released',
          actorId: 9,
          scenarioId: 42,
        }),
      );
    });

    it('sends to every organization and future ones with allTenants', async () => {
      const { service, availability, tx, releases } = build();
      availability.digests.mockResolvedValue(
        new Map([['exam_stress', digest(true)]]),
      );
      tx[Tenant.name].find.mockResolvedValue([
        { id: 't-1' },
        { id: 't-2' },
        { id: 't-3' },
      ]);
      releases.findOne.mockResolvedValue({ ...releaseRow, allTenants: true });
      await service.release(9, {
        roleplayId: 'exam_stress',
        allTenants: true,
        tenantIds: [],
      });
      expect(tx[ScenarioTenants.name].insert).toHaveBeenCalledWith(
        ['t-1', 't-2', 't-3'].map((tenantId) => ({ scenarioId: 42, tenantId })),
      );
      expect(tx[Scenarios.name].update).toHaveBeenCalledWith(42, {
        isGlobal: true,
      });
    });
  });

  describe('setOrganizations', () => {
    it('removing an organization clears its groups, so sending again starts hidden', async () => {
      const { service, tx, manager, releases } = build();
      releases.findOne.mockResolvedValue(releaseRow);
      tx[Tenant.name].find.mockResolvedValue([{ id: 't-1' }]);
      tx[ScenarioTenants.name].find.mockResolvedValue([
        { tenantId: 't-1' },
        { tenantId: 't-2' },
      ]);
      await service.setOrganizations(9, 42, {
        allTenants: false,
        tenantIds: ['t-1'],
      });
      expect(tx[ScenarioTenants.name].delete).toHaveBeenCalledWith(
        expect.objectContaining({ scenarioId: 42 }),
      );
      expect(tx[RoleplayLabReleaseAudience.name].delete).toHaveBeenCalled();
      expect(manager.query).toHaveBeenCalledWith(
        expect.stringContaining('DELETE FROM "scenario_cohort_restrictions"'),
        [42, ['t-2']],
      );
      expect(tx[RoleplayLabReleaseEvent.name].insert).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'organizations_changed',
          detail: { allTenants: false, added: [], removed: ['t-2'] },
        }),
      );
    });

    it('refuses an unknown organization', async () => {
      const { service, tx, releases } = build();
      releases.findOne.mockResolvedValue(releaseRow);
      tx[Tenant.name].find.mockResolvedValue([]);
      await expect(
        service.setOrganizations(9, 42, {
          allTenants: false,
          tenantIds: ['t-x'],
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('setAudience', () => {
    it('needs the roleplay sent to that organization first', async () => {
      const { service, releases, scenarioTenants } = build();
      releases.findOne.mockResolvedValue(releaseRow);
      scenarioTenants.findOne.mockResolvedValue(null);
      await expect(
        service.setAudience(9, 42, 't-1', { everyone: true, cohortIds: [] }),
      ).rejects.toThrow('Send this roleplay');
    });

    it('refuses a group from another organization', async () => {
      const { service, releases, scenarioTenants, cohorts } = build();
      releases.findOne.mockResolvedValue(releaseRow);
      scenarioTenants.findOne.mockResolvedValue({ id: 'st' });
      cohorts.find.mockResolvedValue([]);
      await expect(
        service.setAudience(9, 42, 't-1', {
          everyone: false,
          cohortIds: ['8a4c2a4e-6c41-4bd6-9d3a-1b0f5f7d2a11'],
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(cohorts.find.mock.calls[0][0].where).toMatchObject({
        tenantId: 't-1',
      });
    });

    it('writes groups (with Unassigned) and drops "everyone"', async () => {
      const { service, tx, releases, scenarioTenants, cohorts } = build();
      releases.findOne.mockResolvedValue(releaseRow);
      scenarioTenants.findOne.mockResolvedValue({ id: 'st' });
      cohorts.find.mockResolvedValue([{ id: 'c-1' }]);
      await service.setAudience(9, 42, 't-1', {
        everyone: false,
        cohortIds: ['c-1', 'unassigned'],
      });
      expect(tx[RoleplayLabReleaseAudience.name].delete).toHaveBeenCalledWith({
        scenarioId: 42,
        tenantId: 't-1',
      });
      expect(tx[ScenarioCohortRestriction.name].insert).toHaveBeenCalledWith([
        { scenarioId: 42, tenantId: 't-1', cohortId: 'c-1' },
        { scenarioId: 42, tenantId: 't-1', cohortId: null },
      ]);
      expect(tx[RoleplayLabReleaseEvent.name].insert).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'audience_changed',
          tenantId: 't-1',
        }),
      );
    });

    it('everyone clears the groups and sets the row', async () => {
      const { service, tx, releases, scenarioTenants } = build();
      releases.findOne.mockResolvedValue(releaseRow);
      scenarioTenants.findOne.mockResolvedValue({ id: 'st' });
      await service.setAudience(9, 42, 't-1', {
        everyone: true,
        cohortIds: ['c-1'],
      });
      expect(tx[RoleplayLabReleaseAudience.name].insert).toHaveBeenCalledWith(
        expect.objectContaining({
          scenarioId: 42,
          tenantId: 't-1',
          audience: 'everyone',
        }),
      );
      expect(tx[ScenarioCohortRestriction.name].insert).not.toHaveBeenCalled();
    });
  });

  describe('debrief switch (decision 4)', () => {
    it('a first release can switch the debrief off', async () => {
      const { service, availability, tx, releases } = build();
      availability.digests.mockResolvedValue(
        new Map([['exam_stress', digest(true)]]),
      );
      tx[Tenant.name].find.mockResolvedValue([{ id: 't-1' }]);
      releases.findOne.mockResolvedValue(releaseRow);
      await service.release(9, {
        roleplayId: 'exam_stress',
        allTenants: false,
        tenantIds: ['t-1'],
        debrief: false,
      });
      expect(tx[Scenarios.name].create).toHaveBeenCalledWith(
        expect.objectContaining({
          metadata: expect.objectContaining({
            feedbackTabs: { debrief: false },
          }),
        }),
      );
    });

    it('sending again keeps the switch unless it is given', async () => {
      const { service, availability, tx, releases } = build();
      availability.digests.mockResolvedValue(
        new Map([['exam_stress', digest(true)]]),
      );
      tx[Tenant.name].find.mockResolvedValue([{ id: 't-1' }]);
      tx[RoleplayLabRelease.name].findOne.mockResolvedValue(releaseRow);
      releases.findOne.mockResolvedValue(releaseRow);
      await service.release(9, {
        roleplayId: 'exam_stress',
        allTenants: false,
        tenantIds: ['t-1'],
      });
      expect(tx[Scenarios.name].findOne).not.toHaveBeenCalled();
      expect(tx[Scenarios.name].update).not.toHaveBeenCalledWith(
        42,
        expect.objectContaining({ metadata: expect.anything() }),
      );
    });

    it('changes after release, keeps the rest of the metadata and records who did it', async () => {
      const { service, tx, releases } = build();
      releases.findOne.mockResolvedValue(releaseRow);
      tx[Scenarios.name].findOne.mockResolvedValue({
        id: 42,
        metadata: {
          labRoleplay: { id: 'exam_stress', code: 'LAB-001' },
          feedbackTabs: { debrief: true },
        },
      });
      await service.setDebrief(9, 42, false);
      expect(tx[Scenarios.name].update).toHaveBeenCalledWith(42, {
        metadata: {
          labRoleplay: { id: 'exam_stress', code: 'LAB-001' },
          feedbackTabs: { debrief: false },
        },
      });
      expect(tx[RoleplayLabReleaseEvent.name].insert).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'debrief_changed',
          actorId: 9,
          detail: { debrief: false },
        }),
      );
    });

    it('is a 404 for a roleplay that was never released', async () => {
      const { service } = build();
      await expect(service.setDebrief(9, 42, true)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('withdraw', () => {
    it('archives the shell and stops future organizations getting it', async () => {
      const { service, tx, releases } = build();
      releases.findOne.mockResolvedValue(releaseRow);
      await service.withdraw(9, 42);
      expect(tx[RoleplayLabRelease.name].update).toHaveBeenCalledWith(
        'rel-1',
        expect.objectContaining({ status: 'withdrawn' }),
      );
      expect(tx[Scenarios.name].update).toHaveBeenCalledWith(
        42,
        expect.objectContaining({
          status: ScenarioStatus.ARCHIVED,
          isGlobal: false,
        }),
      );
      expect(tx[RoleplayLabReleaseEvent.name].insert).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'withdrawn' }),
      );
    });

    it('is refused while courses, cases or pathways use it, naming them', async () => {
      const { service, tx, releases, dataSource } = build();
      releases.findOne.mockResolvedValue(releaseRow);
      dataSource.query.mockResolvedValue([
        { title: 'Suicide first response' },
        { title: 'Active listening basics' },
      ]);
      const error = await service.withdraw(9, 42).catch((e: Error) => e);
      expect(error).toBeInstanceOf(ConflictException);
      expect((error as Error).message).toContain(
        '"Active listening basics", "Suicide first response"',
      );
      expect(dataSource.query.mock.calls[0][1]).toEqual([42]);
      expect(tx[RoleplayLabRelease.name].update).not.toHaveBeenCalled();
      expect(tx[Scenarios.name].update).not.toHaveBeenCalled();
    });
  });

  describe('withdrawBlockedMessage', () => {
    it('names up to five places and counts the rest', () => {
      const msg = withdrawBlockedMessage(['A', 'B', 'C', 'D', 'E', 'F', 'G']);
      expect(msg).toContain('"A", "B", "C", "D", "E" and 2 more');
    });
  });
});

describe('audienceOf', () => {
  const names = new Map([['c-1', 'Night shift']]);

  it('is hidden with neither groups nor everyone (offered, not yet visible)', () => {
    expect(audienceOf(42, 't-1', [], [], names)).toEqual({
      kind: 'hidden',
      groups: [],
    });
  });

  it('is everyone with the row', () => {
    expect(
      audienceOf(42, 't-1', [{ scenarioId: 42, tenantId: 't-1' }], [], names)
        .kind,
    ).toBe('everyone');
  });

  it('lists groups, Unassigned included, and groups win over everyone', () => {
    expect(
      audienceOf(
        42,
        't-1',
        [{ scenarioId: 42, tenantId: 't-1' }],
        [
          { scenarioId: 42, tenantId: 't-1', cohortId: 'c-1' },
          { scenarioId: 42, tenantId: 't-1', cohortId: null },
        ],
        names,
      ),
    ).toEqual({
      kind: 'groups',
      groups: [
        { id: 'c-1', name: 'Night shift' },
        { id: 'unassigned', name: 'Unassigned' },
      ],
    });
  });

  it('never reads another organization’s rows', () => {
    expect(
      audienceOf(
        42,
        't-1',
        [{ scenarioId: 42, tenantId: 't-2' }],
        [{ scenarioId: 42, tenantId: 't-2', cohortId: 'c-1' }],
        names,
      ).kind,
    ).toBe('hidden');
  });
});
