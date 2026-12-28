import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, IsNull, Repository } from 'typeorm';
import { ScenarioCohortRestriction } from 'src/cohort/entity/scenario-cohort-restriction.entity';
import { TenantCohort } from 'src/cohort/entity/tenant-cohort.entity';
import { UNASSIGNED_COHORT_ID } from 'src/cohort/constants/cohort.constants';
import { ScenarioTenants } from 'src/learn/entity/scenario-tenants.entity';
import { Scenarios } from 'src/learn/entity/scenarios.entity';
import { ScenarioEngine } from 'src/learn/enum/scenario-engine.enum';
import { ScenarioStatus } from 'src/learn/type/scenario.type';
import { acquireGlobalScenarioTenantLock } from 'src/learn/util/global-scenario-tenant-lock.util';
import { LoggerService } from 'src/logger/logger.service';
import { Tenant } from 'src/tenant/entity/tenant.entity';
import { User } from 'src/user/entity/user.entity';
import { RoleplayLabReleaseAudience } from '../entity/roleplay-lab-release-audience.entity';
import {
  RoleplayLabReleaseAction,
  RoleplayLabReleaseEvent,
} from '../entity/roleplay-lab-release-event.entity';
import {
  RoleplayLabRelease,
  RoleplayLabReleaseStatus,
} from '../entity/roleplay-lab-release.entity';
import { RoleplayLabSignoff } from '../entity/roleplay-lab-signoff.entity';
import {
  LabReleaseScorecard,
  LabRoleplayDigest,
  LabSignoffView,
} from '../type/roleplay-lab-release.types';
import { ReleaseGate } from './release-gate';
import { labDebriefOn, withLabDebrief } from './lab-debrief-input';
import { signoffView } from './release-scorecard';
import { RoleplayLabCoverService } from './roleplay-lab-cover.service';
import {
  RoleplayLabAvailabilityService,
  playStateOf,
} from './roleplay-lab-availability.service';

/** Who in one organization sees a released Lab roleplay. */
export interface LabAudienceView {
  /** hidden: offered, but nobody sees it yet (decision 5). */
  kind: 'hidden' | 'everyone' | 'groups';
  /** The groups picked; `unassigned` is the "in no group" bucket. */
  groups: Array<{ id: string; name: string }>;
}

export interface LabReleaseOrganization {
  tenantId: string;
  name: string;
  audience: LabAudienceView;
}

export interface LabReleaseView {
  scenarioId: number;
  status: RoleplayLabReleaseStatus;
  allTenants: boolean;
  releasedAt: string;
  withdrawnAt: string | null;
  organizations: LabReleaseOrganization[];
  /** Counselors get a debrief after their call (the scenario's `metadata.feedbackTabs.debrief`). */
  debrief: boolean;
}

export interface LabReleaseOverviewItem {
  roleplayId: string;
  code: string | null;
  title: string;
  summary: string;
  version: string | null;
  /** Whether it may be sent (and played) now. */
  gate: ReleaseGate;
  /** For counselors: available, or paused while it is being updated. */
  playState: 'available' | 'updating' | 'unavailable';
  release: LabReleaseView | null;
  /** Everything the gate checks, as one scorecard; null when the worker no longer has it. */
  scorecard: LabReleaseScorecard | null;
}

export interface LabReleaseHistoryItem {
  id: string;
  action: RoleplayLabReleaseAction;
  tenantId: string | null;
  organization: string | null;
  detail: Record<string, unknown>;
  by: { id: number; name: string } | null;
  createdAt: string;
}

/** A released Lab roleplay as one organization's page shows it. */
export interface LabTenantReleaseItem {
  scenarioId: number;
  roleplayId: string;
  code: string | null;
  title: string;
  status: RoleplayLabReleaseStatus;
  allTenants: boolean;
  offered: boolean;
  audience: LabAudienceView | null;
  playState: 'available' | 'updating' | 'unavailable';
}

const HIDDEN: LabAudienceView = { kind: 'hidden', groups: [] };
const UNASSIGNED_NAME = 'Unassigned';

/**
 * Releasing Roleplay Lab roleplays to organizations and counselors (staff
 * only: the routes need the `roleplay_lab` toggle, system access and
 * EDIT_SCENARIO_TENANT).
 *
 * A released roleplay is a `scenarios` shell (engine ROLEPLAY_LAB) so it shows
 * in Learn → Simulations and can go in Courses; its organizations are
 * `scenario_tenants` rows (all organizations: every tenant now, and new ones
 * through `isGlobal`); who sees it inside one is its cohort restriction rows
 * or an "everyone" row, and with neither nobody does. Sending it needs every
 * test case passing on the current code (the release gate). Every change is
 * written to `roleplay_lab_release_events`.
 */
/** A converted roleplay is a normal Studio roleplay now: the Lab no longer manages it. */
const CONVERTED_MESSAGE =
  'This roleplay was turned into a normal roleplay in Studio, so it can no longer be sent or withdrawn from the Lab. Change it in Studio.';

@Injectable()
export class RoleplayLabReleaseService {
  private readonly logger = LoggerService.getInstance(
    RoleplayLabReleaseService.name,
  );

  constructor(
    private readonly availability: RoleplayLabAvailabilityService,
    private readonly covers: RoleplayLabCoverService,
    private readonly dataSource: DataSource,
    @InjectRepository(RoleplayLabRelease)
    private readonly releases: Repository<RoleplayLabRelease>,
    @InjectRepository(RoleplayLabReleaseAudience)
    private readonly audiences: Repository<RoleplayLabReleaseAudience>,
    @InjectRepository(RoleplayLabReleaseEvent)
    private readonly events: Repository<RoleplayLabReleaseEvent>,
    @InjectRepository(ScenarioTenants)
    private readonly scenarioTenants: Repository<ScenarioTenants>,
    @InjectRepository(ScenarioCohortRestriction)
    private readonly restrictions: Repository<ScenarioCohortRestriction>,
    @InjectRepository(TenantCohort)
    private readonly cohorts: Repository<TenantCohort>,
    @InjectRepository(Tenant)
    private readonly tenants: Repository<Tenant>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    @InjectRepository(RoleplayLabSignoff)
    private readonly signoffs: Repository<RoleplayLabSignoff>,
  ) {}

  // -- reading -----------------------------------------------------------------

  /** Every Lab roleplay, whether it may be sent, and where it has been sent. */
  async overview(): Promise<{ roleplays: LabReleaseOverviewItem[] }> {
    const digests = await this.availability.digests({ fresh: true });
    if (!digests) {
      throw new ServiceUnavailableException(
        "The roleplay worker isn't reachable right now. Try again in a minute.",
      );
    }
    const releases = await this.releases.find();
    const byRoleplay = new Map(releases.map((r) => [r.roleplayId, r]));
    const views = await this.releaseViews(releases);
    const items: LabReleaseOverviewItem[] = [...digests.values()].map((d) => {
      const release = byRoleplay.get(d.id);
      return {
        roleplayId: d.id,
        code: d.code,
        title: d.title,
        summary: d.summary,
        version: d.version,
        gate: d.gate,
        playState: playStateOf(d),
        release: release ? (views.get(release.scenarioId) ?? null) : null,
        scorecard: d.scorecard ?? null,
      };
    });
    // A released roleplay the worker no longer has stays visible (paused).
    for (const release of releases) {
      if (digests.has(release.roleplayId)) continue;
      items.push({
        roleplayId: release.roleplayId,
        code: release.roleplayCode,
        title: release.roleplayCode ?? release.roleplayId,
        summary: '',
        version: null,
        gate: {
          ok: false,
          state: 'missing',
          message: 'The roleplay worker no longer has this roleplay.',
          passed: 0,
          cases: 0,
          blocking: [],
          failingSafety: [],
          warnings: [],
        },
        playState: 'updating',
        release: views.get(release.scenarioId) ?? null,
        scorecard: null,
      });
    }
    items.sort((a, b) =>
      (a.code ?? a.roleplayId).localeCompare(b.code ?? b.roleplayId),
    );
    return { roleplays: items };
  }

  /** The released Lab roleplays as one organization sees them. */
  async forTenant(
    tenantId: string,
  ): Promise<{ items: LabTenantReleaseItem[] }> {
    await this.requireTenant(tenantId);
    const releases = await this.releases.find();
    if (!releases.length) return { items: [] };
    const scenarioIds = releases.map((r) => r.scenarioId);
    const [offered, digests, scenarios] = await Promise.all([
      this.scenarioTenants.find({
        where: { tenantId, scenarioId: In(scenarioIds) },
      }),
      this.availability.digests(),
      this.dataSource
        .getRepository(Scenarios)
        .find({ where: { id: In(scenarioIds) }, select: ['id', 'title'] }),
    ]);
    const offeredIds = new Set(offered.map((o) => o.scenarioId));
    const audiences = await this.audiencesFor(
      tenantId,
      scenarioIds.filter((id) => offeredIds.has(id)),
    );
    const titles = new Map(scenarios.map((s) => [s.id, s.title ?? '']));
    return {
      items: releases.map((r) => ({
        scenarioId: r.scenarioId,
        roleplayId: r.roleplayId,
        code: r.roleplayCode,
        title: titles.get(r.scenarioId) || r.roleplayCode || r.roleplayId,
        status: r.status,
        allTenants: r.allTenants,
        offered: offeredIds.has(r.scenarioId),
        audience: offeredIds.has(r.scenarioId)
          ? (audiences.get(r.scenarioId) ?? HIDDEN)
          : null,
        playState:
          r.status !== 'released'
            ? 'updating'
            : playStateOf(
                digests ? (digests.get(r.roleplayId) ?? null) : undefined,
              ),
      })),
    };
  }

  /** The release's changes, newest first. */
  async history(
    scenarioId: number,
  ): Promise<{ events: LabReleaseHistoryItem[] }> {
    await this.requireRelease(scenarioId);
    const rows = await this.events.find({
      where: { scenarioId },
      order: { createdAt: 'DESC' },
      take: 200,
    });
    const actorIds = [
      ...new Set(rows.map((r) => r.actorId).filter((x): x is number => !!x)),
    ];
    const tenantIds = [
      ...new Set(rows.map((r) => r.tenantId).filter((x): x is string => !!x)),
    ];
    const [users, tenants] = await Promise.all([
      actorIds.length
        ? this.users.find({
            where: { id: In(actorIds) },
            select: ['id', 'name'],
          })
        : Promise.resolve([] as User[]),
      tenantIds.length
        ? this.tenants.find({
            where: { id: In(tenantIds) },
            select: ['id', 'name'],
          })
        : Promise.resolve([] as Tenant[]),
    ]);
    const names = new Map(users.map((u) => [u.id, u.name || `User ${u.id}`]));
    const orgs = new Map(tenants.map((t) => [t.id, t.name]));
    return {
      events: rows.map((r) => ({
        id: r.id,
        action: r.action,
        tenantId: r.tenantId,
        organization: r.tenantId ? (orgs.get(r.tenantId) ?? null) : null,
        detail: r.detail ?? {},
        by: r.actorId
          ? { id: r.actorId, name: names.get(r.actorId) ?? 'A former user' }
          : null,
        createdAt: new Date(r.createdAt).toISOString(),
      })),
    };
  }

  /** Every staff sign-off on a roleplay, newest first. */
  async signoffHistory(
    roleplayId: string,
  ): Promise<{ signoffs: LabSignoffView[] }> {
    const rows = await this.signoffs.find({
      where: { roleplayId },
      order: { createdAt: 'DESC' },
      take: 100,
    });
    const ids = [
      ...new Set(rows.map((r) => r.signedBy).filter((x): x is number => !!x)),
    ];
    const users = ids.length
      ? await this.users.find({
          where: { id: In(ids) },
          select: ['id', 'name'],
        })
      : [];
    const names = new Map(users.map((u) => [u.id, u.name || `User ${u.id}`]));
    return { signoffs: rows.map((r) => signoffView(r, names)) };
  }

  // -- changing ----------------------------------------------------------------

  /**
   * Staff sign-off on the story version the Lab runs now (any staff with Lab
   * access). Refused unless every automated check passes for that version, it
   * is the version the person read, and no sign-off already holds for it.
   */
  async signOff(
    actorId: number,
    input: { roleplayId: string; version: string; note?: string },
  ): Promise<LabSignoffView> {
    const digests = await this.availability.digests({ fresh: true });
    if (!digests) {
      throw new ServiceUnavailableException(
        "The roleplay worker isn't reachable right now. Try again in a minute.",
      );
    }
    const digest = digests.get(input.roleplayId);
    if (!digest) {
      throw new NotFoundException(
        `No roleplay called '${input.roleplayId}' in the Lab`,
      );
    }
    if (digest.version !== input.version) {
      throw new ConflictException(
        `The Lab now runs version ${digest.version} of ${digest.code ?? digest.id}, not ${input.version}. Reload and read it again before signing.`,
      );
    }
    const card = digest.scorecard;
    const story = card?.story;
    if (!card || !story) {
      throw new ConflictException(
        'The roleplay worker did not say which story version it runs, so it cannot be signed off yet.',
      );
    }
    if (!card.signoff.canSign) {
      throw new ConflictException(
        card.signoff.why ?? 'It cannot be signed off right now.',
      );
    }
    const note = input.note?.trim() || null;
    const row = await this.signoffs.save(
      this.signoffs.create({
        roleplayId: digest.id,
        roleplayCode: digest.code,
        version: digest.version,
        storyVersion: story.version,
        storyFingerprint: story.fingerprint,
        note,
        signedBy: actorId,
      }),
    );
    await this.availability.forget();
    this.logger.info(
      `Roleplay Lab: ${digest.code ?? digest.id} story ${story.version} signed off by user ${actorId}`,
    );
    const user = await this.users.findOne({
      where: { id: actorId },
      select: ['id', 'name'],
    });
    return signoffView(
      row,
      new Map(user ? [[user.id, user.name || `User ${user.id}`]] : []),
    );
  }

  /**
   * Send a Lab roleplay to organizations (or send it again after a
   * withdrawal). Refused unless every test case passes on the current code.
   * Arriving in an organization makes it available there, but nobody sees it
   * until staff pick groups.
   */
  async release(
    actorId: number,
    input: {
      roleplayId: string;
      allTenants: boolean;
      tenantIds: string[];
      /** Counselors get a debrief after their call; on unless false. Sent again: unchanged unless given. */
      debrief?: boolean;
    },
  ): Promise<LabReleaseView> {
    const digests = await this.availability.digests({ fresh: true });
    if (!digests) {
      throw new ServiceUnavailableException(
        "The roleplay worker isn't reachable right now. Try again in a minute.",
      );
    }
    const digest = digests.get(input.roleplayId);
    if (!digest) {
      throw new NotFoundException(
        `No roleplay called '${input.roleplayId}' in the Lab`,
      );
    }
    assertGate(digest);
    if (!input.allTenants && !input.tenantIds.length) {
      throw new BadRequestException(
        'Pick at least one organization, or all of them.',
      );
    }
    const scenarioId = await this.dataSource.transaction(async (manager) => {
      const existing = await manager
        .getRepository(RoleplayLabRelease)
        .findOne({ where: { roleplayId: digest.id } });
      let scenarioId: number;
      if (existing?.status === 'converted') {
        throw new ConflictException(CONVERTED_MESSAGE);
      }
      if (existing) {
        scenarioId = existing.scenarioId;
        await manager.getRepository(Scenarios).update(scenarioId, {
          title: digest.title,
          description: digest.summary,
          status: ScenarioStatus.ACTIVE,
          updatedBy: actorId,
        });
        if (typeof input.debrief === 'boolean') {
          await this.writeDebrief(manager, scenarioId, input.debrief);
        }
        await manager.getRepository(RoleplayLabRelease).update(existing.id, {
          status: 'released',
          withdrawnAt: null,
          roleplayCode: digest.code,
          releasedBy: actorId,
          releasedAt: new Date(),
        });
      } else {
        const scenario = await manager.getRepository(Scenarios).save(
          manager.getRepository(Scenarios).create({
            title: digest.title,
            description: digest.summary,
            status: ScenarioStatus.ACTIVE,
            engine: ScenarioEngine.ROLEPLAY_LAB,
            isGlobal: false,
            isPublic: false,
            createdBy: actorId,
            updatedBy: actorId,
            // Only the link back to the Lab (no persona, prompt or voices), and
            // the debrief switch old roleplays use too (decision 4).
            metadata: {
              labRoleplay: { id: digest.id, code: digest.code },
              feedbackTabs: { debrief: input.debrief !== false },
            },
          }),
        );
        scenarioId = scenario.id;
        await manager.getRepository(RoleplayLabRelease).insert({
          scenarioId,
          roleplayId: digest.id,
          roleplayCode: digest.code,
          allTenants: input.allTenants,
          status: 'released',
          releasedBy: actorId,
        });
      }
      const change = await this.applyOrganizations(manager, scenarioId, input);
      await this.record(manager, {
        scenarioId,
        roleplayId: digest.id,
        action: 'released',
        actorId,
        detail: {
          version: digest.version,
          testsPassed: digest.gate.passed,
          testsTotal: digest.gate.cases,
          allTenants: input.allTenants,
          added: change.added,
          removed: change.removed,
          ...(typeof input.debrief === 'boolean'
            ? { debrief: input.debrief }
            : {}),
        },
      });
      return scenarioId;
    });
    // Its cover in Studio, courses and the learner catalog is the Lab's portrait.
    await this.covers.sync(scenarioId, digest.id, digest.version);
    this.logger.info(
      `Roleplay Lab: ${digest.code ?? digest.id} released as scenario ${scenarioId} by user ${actorId}`,
    );
    return this.view(scenarioId);
  }

  /** Change which organizations have it. Removing one also clears its groups. */
  async setOrganizations(
    actorId: number,
    scenarioId: number,
    input: { allTenants: boolean; tenantIds: string[] },
  ): Promise<LabReleaseView> {
    const release = await this.requireManaged(scenarioId);
    await this.dataSource.transaction(async (manager) => {
      const change = await this.applyOrganizations(manager, scenarioId, input);
      await this.record(manager, {
        scenarioId,
        roleplayId: release.roleplayId,
        action: 'organizations_changed',
        actorId,
        detail: { allTenants: input.allTenants, ...change },
      });
    });
    return this.view(scenarioId);
  }

  /**
   * Who sees it inside one organization: everyone, some groups (cohort ids,
   * `unassigned` for people in no group), or — with neither — nobody yet.
   */
  async setAudience(
    actorId: number,
    scenarioId: number,
    tenantId: string,
    input: { everyone: boolean; cohortIds: string[] },
  ): Promise<LabAudienceView> {
    const release = await this.requireManaged(scenarioId);
    const offered = await this.scenarioTenants.findOne({
      where: { scenarioId, tenantId },
    });
    if (!offered) {
      throw new BadRequestException(
        'Send this roleplay to the organization before choosing its groups.',
      );
    }
    const wanted = input.everyone ? [] : [...new Set(input.cohortIds)];
    const realIds = wanted.filter((id) => id !== UNASSIGNED_COHORT_ID);
    if (realIds.length) {
      const owned = await this.cohorts.find({
        where: { id: In(realIds), tenantId, deletedAt: IsNull() },
        select: ['id'],
      });
      if (owned.length !== realIds.length) {
        throw new NotFoundException('Group not found in this organization');
      }
    }
    await this.dataSource.transaction(async (manager) => {
      await manager.query(
        `DELETE FROM "scenario_cohort_restrictions" WHERE "tenantId" = $1 AND "scenarioId" = $2::int`,
        [tenantId, scenarioId],
      );
      const audienceRepo = manager.getRepository(RoleplayLabReleaseAudience);
      await audienceRepo.delete({ scenarioId, tenantId });
      if (input.everyone) {
        await audienceRepo.insert({
          scenarioId,
          tenantId,
          audience: 'everyone',
          setBy: actorId,
        });
      } else if (wanted.length) {
        await manager.getRepository(ScenarioCohortRestriction).insert(
          wanted.map((id) => ({
            scenarioId,
            tenantId,
            cohortId: id === UNASSIGNED_COHORT_ID ? null : id,
          })),
        );
      }
      await this.record(manager, {
        scenarioId,
        roleplayId: release.roleplayId,
        action: 'audience_changed',
        tenantId,
        actorId,
        detail: input.everyone
          ? { everyone: true }
          : { everyone: false, groups: wanted },
      });
    });
    return (
      (await this.audiencesFor(tenantId, [scenarioId])).get(scenarioId) ??
      HIDDEN
    );
  }

  /**
   * Whether counselors get a debrief after their call (decision 4): the
   * scenario's `metadata.feedbackTabs.debrief`, as for old roleplays. The
   * debrief engine's own switches (organisation, emergency stop, cap) still
   * apply on top.
   */
  async setDebrief(
    actorId: number,
    scenarioId: number,
    on: boolean,
  ): Promise<LabReleaseView> {
    const release = await this.requireManaged(scenarioId);
    await this.dataSource.transaction(async (manager) => {
      await this.writeDebrief(manager, scenarioId, on);
      await manager
        .getRepository(Scenarios)
        .update(scenarioId, { updatedBy: actorId });
      await this.record(manager, {
        scenarioId,
        roleplayId: release.roleplayId,
        action: 'debrief_changed',
        actorId,
        detail: { debrief: on },
      });
    });
    this.logger.info(
      `Roleplay Lab: scenario ${scenarioId} debrief ${on ? 'on' : 'off'} by user ${actorId}`,
    );
    return this.view(scenarioId);
  }

  /** Hide it from new plays everywhere. Past sessions stay in history. */
  async withdraw(actorId: number, scenarioId: number): Promise<LabReleaseView> {
    const release = await this.requireRelease(scenarioId);
    if (release.status === 'converted') {
      throw new ConflictException(CONVERTED_MESSAGE);
    }
    if (release.status === 'withdrawn') return this.view(scenarioId);
    const usedIn = await this.usedIn(scenarioId);
    if (usedIn.length) {
      throw new ConflictException(withdrawBlockedMessage(usedIn));
    }
    await this.dataSource.transaction(async (manager) => {
      await manager.getRepository(RoleplayLabRelease).update(release.id, {
        status: 'withdrawn',
        withdrawnAt: new Date(),
      });
      await manager.getRepository(Scenarios).update(scenarioId, {
        status: ScenarioStatus.ARCHIVED,
        isGlobal: false,
        updatedBy: actorId,
      });
      await this.record(manager, {
        scenarioId,
        roleplayId: release.roleplayId,
        action: 'withdrawn',
        actorId,
        detail: {},
      });
    });
    this.logger.info(
      `Roleplay Lab: scenario ${scenarioId} withdrawn by user ${actorId}`,
    );
    return this.view(scenarioId);
  }

  // -- internals ---------------------------------------------------------------

  /**
   * The courses, cases and pathways that hold this roleplay (not deleted), by
   * title. Withdrawing it would stop their learners mid-way: a withdrawn Lab
   * roleplay can't be played, and the course can't be saved while it holds one.
   */
  async usedIn(scenarioId: number): Promise<string[]> {
    const rows: Array<{ title: string }> = await this.dataSource.query(
      `SELECT DISTINCT t.title FROM track_items i
         JOIN tracks t ON t.id = i."trackId" AND t."deletedAt" IS NULL
        WHERE i."scenarioId" = $1 AND i."deletedAt" IS NULL
       UNION
       SELECT DISTINCT c.title FROM case_items ci
         JOIN cases c ON c.id = ci."caseId" AND c."deletedAt" IS NULL
        WHERE ci."scenarioId" = $1 AND ci."deletedAt" IS NULL
       UNION
       SELECT DISTINCT p.title FROM scenario_path_items pi
         JOIN scenario_paths p ON p.id = pi."scenarioPathId" AND p."deletedAt" IS NULL
        WHERE pi."scenarioId" = $1 AND pi."deletedAt" IS NULL`,
      [scenarioId],
    );
    return rows.map((r) => r.title).sort((a, b) => a.localeCompare(b));
  }

  private async applyOrganizations(
    manager: EntityManager,
    scenarioId: number,
    input: { allTenants: boolean; tenantIds: string[] },
  ): Promise<{ added: string[]; removed: string[] }> {
    const tenantRepo = manager.getRepository(Tenant);
    let target: string[];
    if (input.allTenants) {
      // Serialised with tenant creation, which copies `isGlobal` scenarios.
      await acquireGlobalScenarioTenantLock(manager);
      target = (await tenantRepo.find({ select: ['id'] })).map((t) => t.id);
    } else {
      target = [...new Set(input.tenantIds)];
      const found = target.length
        ? await tenantRepo.find({ where: { id: In(target) }, select: ['id'] })
        : [];
      if (found.length !== target.length) {
        throw new NotFoundException('Organization not found');
      }
    }
    const stRepo = manager.getRepository(ScenarioTenants);
    const current = (await stRepo.find({ where: { scenarioId } })).map(
      (r) => r.tenantId,
    );
    const keep = new Set(target);
    const removed = current.filter((t) => !keep.has(t));
    const have = new Set(current);
    const added = target.filter((t) => !have.has(t));
    if (removed.length) {
      await stRepo.delete({ scenarioId, tenantId: In(removed) });
      // Sent again later, it arrives hidden, as the first time.
      await manager
        .getRepository(RoleplayLabReleaseAudience)
        .delete({ scenarioId, tenantId: In(removed) });
      await manager.query(
        `DELETE FROM "scenario_cohort_restrictions" WHERE "scenarioId" = $1::int AND "tenantId" = ANY($2::uuid[])`,
        [scenarioId, removed],
      );
    }
    if (added.length) {
      await stRepo.insert(added.map((tenantId) => ({ scenarioId, tenantId })));
    }
    await manager
      .getRepository(Scenarios)
      .update(scenarioId, { isGlobal: input.allTenants });
    await manager
      .getRepository(RoleplayLabRelease)
      .update({ scenarioId }, { allTenants: input.allTenants });
    return { added, removed };
  }

  /** Set the scenario's debrief switch, keeping the rest of its metadata. */
  private async writeDebrief(
    manager: EntityManager,
    scenarioId: number,
    on: boolean,
  ): Promise<void> {
    const repo = manager.getRepository(Scenarios);
    const scenario = await repo.findOne({
      where: { id: scenarioId },
      select: ['id', 'metadata'],
    });
    await repo.update(scenarioId, {
      metadata: withLabDebrief(
        (scenario?.metadata as Record<string, unknown> | null) ?? null,
        on,
      ) as never,
    });
  }

  private async record(
    manager: EntityManager,
    row: {
      scenarioId: number;
      roleplayId: string;
      action: RoleplayLabReleaseAction;
      actorId: number;
      tenantId?: string;
      detail: Record<string, unknown>;
    },
  ): Promise<void> {
    await manager.getRepository(RoleplayLabReleaseEvent).insert({
      scenarioId: row.scenarioId,
      roleplayId: row.roleplayId,
      action: row.action,
      tenantId: row.tenantId ?? null,
      actorId: row.actorId,
      // jsonb: TypeORM's deep-partial type rejects free-form objects.
      detail: row.detail as never,
    });
  }

  /** A release the Lab still manages: not one turned into a normal roleplay. */
  private async requireManaged(
    scenarioId: number,
  ): Promise<RoleplayLabRelease> {
    const release = await this.requireRelease(scenarioId);
    if (release.status === 'converted') {
      throw new ConflictException(CONVERTED_MESSAGE);
    }
    return release;
  }

  private async requireRelease(
    scenarioId: number,
  ): Promise<RoleplayLabRelease> {
    const release = await this.releases.findOne({ where: { scenarioId } });
    if (!release)
      throw new NotFoundException('No released Lab roleplay with that id');
    return release;
  }

  private async requireTenant(tenantId: string): Promise<void> {
    const tenant = await this.tenants.findOne({
      where: { id: tenantId },
      select: ['id'],
    });
    if (!tenant) throw new NotFoundException('Organization not found');
  }

  private async view(scenarioId: number): Promise<LabReleaseView> {
    const release = await this.requireRelease(scenarioId);
    return (await this.releaseViews([release])).get(scenarioId)!;
  }

  private async releaseViews(
    releases: RoleplayLabRelease[],
  ): Promise<Map<number, LabReleaseView>> {
    const out = new Map<number, LabReleaseView>();
    if (!releases.length) return out;
    const scenarioIds = releases.map((r) => r.scenarioId);
    const offered = await this.scenarioTenants.find({
      where: { scenarioId: In(scenarioIds) },
    });
    const tenantIds = [...new Set(offered.map((o) => o.tenantId))];
    const [tenants, audienceRows, restrictionRows, scenarios] =
      await Promise.all([
        tenantIds.length
          ? this.tenants.find({
              where: { id: In(tenantIds) },
              select: ['id', 'name'],
            })
          : Promise.resolve([] as Tenant[]),
        this.audiences.find({ where: { scenarioId: In(scenarioIds) } }),
        this.restrictions.find({ where: { scenarioId: In(scenarioIds) } }),
        this.dataSource.getRepository(Scenarios).find({
          where: { id: In(scenarioIds) },
          select: ['id', 'metadata'],
        }),
      ]);
    const groupNames = await this.groupNames(restrictionRows);
    const names = new Map(tenants.map((t) => [t.id, t.name]));
    const metadataOf = new Map(
      (scenarios ?? []).map((s) => [s.id, s.metadata ?? null]),
    );
    for (const release of releases) {
      const orgs = offered
        .filter((o) => o.scenarioId === release.scenarioId)
        .map((o) => ({
          tenantId: o.tenantId,
          name: names.get(o.tenantId) ?? 'An organization',
          audience: audienceOf(
            release.scenarioId,
            o.tenantId,
            audienceRows,
            restrictionRows,
            groupNames,
          ),
        }))
        .sort((a, b) => a.name.localeCompare(b.name));
      out.set(release.scenarioId, {
        scenarioId: release.scenarioId,
        status: release.status,
        allTenants: release.allTenants,
        releasedAt: new Date(release.releasedAt).toISOString(),
        withdrawnAt: release.withdrawnAt
          ? new Date(release.withdrawnAt).toISOString()
          : null,
        organizations: orgs,
        debrief: labDebriefOn(metadataOf.get(release.scenarioId)),
      });
    }
    return out;
  }

  private async audiencesFor(
    tenantId: string,
    scenarioIds: number[],
  ): Promise<Map<number, LabAudienceView>> {
    if (!scenarioIds.length) return new Map();
    const [audienceRows, restrictionRows] = await Promise.all([
      this.audiences.find({ where: { tenantId, scenarioId: In(scenarioIds) } }),
      this.restrictions.find({
        where: { tenantId, scenarioId: In(scenarioIds) },
      }),
    ]);
    const groupNames = await this.groupNames(restrictionRows);
    return new Map(
      scenarioIds.map((id) => [
        id,
        audienceOf(id, tenantId, audienceRows, restrictionRows, groupNames),
      ]),
    );
  }

  private async groupNames(
    rows: ScenarioCohortRestriction[],
  ): Promise<Map<string, string>> {
    const ids = [
      ...new Set(rows.map((r) => r.cohortId).filter((x): x is string => !!x)),
    ];
    if (!ids.length) return new Map();
    const found = await this.cohorts.find({
      where: { id: In(ids) },
      select: ['id', 'name'],
    });
    return new Map(found.map((c) => [c.id, c.name]));
  }
}

/** Refuse a send while any test case is stale, missing or failing. */
export function assertGate(digest: LabRoleplayDigest): void {
  if (!digest.gate.ok) {
    throw new ConflictException(
      `${digest.code ?? digest.id} can't be sent yet: ${digest.gate.message}`,
    );
  }
}

/** Who sees a roleplay in one organization, from its rows. */
export function audienceOf(
  scenarioId: number,
  tenantId: string,
  audienceRows: Array<{ scenarioId: number; tenantId: string }>,
  restrictionRows: Array<{
    scenarioId: number;
    tenantId: string;
    cohortId?: string | null;
  }>,
  groupNames: Map<string, string>,
): LabAudienceView {
  const groups = restrictionRows
    .filter((r) => r.scenarioId === scenarioId && r.tenantId === tenantId)
    .map((r) =>
      r.cohortId
        ? { id: r.cohortId, name: groupNames.get(r.cohortId) ?? 'A group' }
        : { id: UNASSIGNED_COHORT_ID, name: UNASSIGNED_NAME },
    );
  // Picked groups narrow it even when "everyone" is also set.
  if (groups.length) return { kind: 'groups', groups };
  const everyone = audienceRows.some(
    (r) => r.scenarioId === scenarioId && r.tenantId === tenantId,
  );
  return everyone ? { kind: 'everyone', groups: [] } : HIDDEN;
}

/** Why a Lab roleplay can't be withdrawn yet: where it is used, up to five by name. */
export function withdrawBlockedMessage(usedIn: string[]): string {
  const shown = usedIn.slice(0, 5).map((t) => `"${t}"`);
  const more = usedIn.length - shown.length;
  return (
    `This roleplay is used in ${shown.join(', ')}${more > 0 ? ` and ${more} more` : ''}. ` +
    'Take it out of them before withdrawing it, so their learners are not stopped mid-way.'
  );
}
