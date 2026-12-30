import { Repository } from 'typeorm';

import { User } from 'src/user/entity/user.entity';
import { UserRole } from 'src/common/constants/user.constants';

import { RoadmapOpportunityRepository } from '../../repository/roadmap-opportunity.repository';
import { RoadmapOpportunityService } from '../roadmap-opportunity.service';
import { RoadmapVectorService } from '../roadmap-vector.service';
import {
  BUG_REPORT_DEFAULT_PRODUCT_GOAL,
  ROADMAP_LIMITS,
} from '../../constants/product-roadmap.constants';
import { RaiseRoadmapDescriptionLimitForBugReports1996757000000 } from 'src/database/migrations/1996757000000-RaiseRoadmapDescriptionLimitForBugReports';
import { RoadmapOpportunityType } from '../../enum/roadmap-opportunity.enum';

/**
 * POST /product-roadmap/bug-reports is the single route every bug report takes — the
 * consumer apps' "Report a problem" and the admin roadmap's "Report a bug" button alike.
 *
 * What is worth pinning down here is the ATTRIBUTION. `source` decides whether Bug Hunter
 * badges a finding Staff or Consumer, and it is derived from the reporter's own roles
 * rather than from which client posted. Get it backwards and a triager goes hunting for an
 * affected customer who is actually a colleague sitting two desks away — a wrong answer
 * that looks entirely plausible on screen, which is exactly the kind a test has to catch.
 *
 * The role query itself is SQL and is verified against a real database, not here.
 */
describe('RoadmapOpportunityService.createBugReport', () => {
  const build = (isInternal: boolean) => {
    const opportunityRepository = {
      create: jest.fn().mockImplementation((v) => v),
      save: jest.fn().mockResolvedValue({
        id: 'opp-1',
        type: RoadmapOpportunityType.BUG,
        description: 'Vote button saved 0 votes silently',
      }),
      findOneWithScore: jest.fn().mockResolvedValue({
        id: 'opp-1',
        type: RoadmapOpportunityType.BUG,
        description: 'Vote button saved 0 votes silently',
        stage: 'new',
        priorityScore: 0,
        myVotes: 0,
        commentCount: 0,
        ownerDisplay: null,
      }),
    };

    // getCount() is how isInternalReporter asks "does this user hold a super-admin role?"
    const userRepository = {
      find: jest.fn().mockResolvedValue([]),
      createQueryBuilder: jest.fn().mockReturnValue({
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getCount: jest.fn().mockResolvedValue(isInternal ? 1 : 0),
      }),
    };

    // Bug Hunter's queue: a filed bug enters it (BugHunterBoardService.enqueueReported)
    const bugHunterV2 = {
      enqueueReported: jest.fn().mockResolvedValue(true),
    };
    // Marks a bug as queued so the hourly retry leaves it alone (US-12).
    const bugIntake = { markQueued: jest.fn().mockResolvedValue(undefined) };
    // Repo classification is best-effort and unrelated to most of what these
    // tests assert — "unclassified" keeps the created finding's repo null.
    const repoClassifier = {
      classifyRepo: jest.fn().mockResolvedValue({ repo: null, rationale: '' }),
    };

    const service = new RoadmapOpportunityService(
      opportunityRepository as unknown as RoadmapOpportunityRepository,
      {} as never, // allocationRepository — unused by these tests
      // Ranking is not what these tests are about; countGoals feeds the response mapper and
      // getRankContext feeds the read paths.
      {
        countGoals: jest.fn().mockResolvedValue(0),
        getRankContext: jest.fn().mockResolvedValue({
          weights: {
            votesWeight: 1,
            votersWeight: 1,
            effortWeight: 1,
            goalImpactWeight: 1,
          },
          bases: { maxScore: 0, maxVoters: 0, totalGoals: 0 },
        }),
      } as never,
      { assessQuietly: jest.fn().mockResolvedValue(undefined) } as never,
      {
        indexQuietly: jest.fn().mockResolvedValue(undefined),
      } as unknown as RoadmapVectorService,
      userRepository as unknown as Repository<User>,
      // Images play no part in a bug report; these satisfy the constructor.
      { parseS3Url: jest.fn() } as never,
      { s3: { assetsBucket: 'ally-assets' } } as never,
      // Never consulted on these paths: the readiness gate applies only to the
      // /opportunities create call, which passes enforceReadiness. A throwing stub keeps
      // that true — if one of these paths starts verifying tokens, the test says so.
      {
        verify: jest.fn(() => {
          throw new Error(
            'readiness token verified on a path that should not gate',
          );
        }),
      } as never,
      { suggestTitle: jest.fn().mockResolvedValue('A title') } as never, // roadmapAi
      bugHunterV2 as never,
      repoClassifier as never,
      bugIntake as never,
    );

    return {
      service,
      opportunityRepository,
      bugHunterV2,
      repoClassifier,
      bugIntake,
    };
  };

  // 12-30: a 2,115-character note reported from a Decisions card was refused by the column's
  // 1202 limit on every click.
  it('keeps the whole of a long report, within what the column holds', async () => {
    const { service, opportunityRepository } = build(true);
    const long = 'A weekly check found this. '.repeat(80).trim();
    expect(long.length).toBeGreaterThan(ROADMAP_LIMITS.STORED_TEXT_MAX);

    await service.createBugReport(1, 'tenant-a', { description: long });
    expect(opportunityRepository.create.mock.calls[0][0].description).toBe(
      long,
    );

    await service.createBugReport(1, 'tenant-a', {
      description: 'x'.repeat(9000),
    });
    expect(
      opportunityRepository.create.mock.calls[1][0].description,
    ).toHaveLength(ROADMAP_LIMITS.BUG_DESCRIPTION_MAX);

    const query = jest.fn();
    await new RaiseRoadmapDescriptionLimitForBugReports1996757000000().up({
      query,
    } as never);
    expect(query.mock.calls[0][0]).toContain(
      `char_length("description") <= ${ROADMAP_LIMITS.BUG_DESCRIPTION_MAX})`,
    );
  });

  it('files the finding in the repo a staff reporter named, without asking the classifier', async () => {
    const { service, bugHunterV2, repoClassifier } = build(true);

    await service.createBugReport(1, 'tenant-a', {
      description:
        'Modal footer buttons misaligned on the helpline Report a problem form',
      repo: 'ally-web',
    });

    expect(repoClassifier.classifyRepo).not.toHaveBeenCalled();
    expect(bugHunterV2.enqueueReported).toHaveBeenCalledWith(
      expect.objectContaining({ repo: 'ally-web' }),
    );
  });

  it('queues the report with its reporter, marks it queued, and tells the reporter the truth (US-12)', async () => {
    const { service, bugHunterV2, bugIntake } = build(false);
    const result = await service.createBugReport(7, 'tenant-a', {
      description: 'Vote button saved 0 votes silently',
    });
    expect(bugHunterV2.enqueueReported).toHaveBeenCalledWith(
      expect.objectContaining({ reporterUserId: 7 }),
    );
    expect(bugIntake.markQueued).toHaveBeenCalledWith('opp-1');
    expect(result.queued).toBe(true);
  });

  it('a failed queue insert is not marked queued, so the sweep retries it, and the reporter is told it is saved', async () => {
    const { service, bugHunterV2, bugIntake } = build(false);
    bugHunterV2.enqueueReported.mockResolvedValue(false);
    const result = await service.createBugReport(7, 'tenant-a', {
      description: 'Vote button saved 0 votes silently',
    });
    expect(bugIntake.markQueued).not.toHaveBeenCalled();
    expect(result).toMatchObject({ id: 'opp-1', queued: false });
  });

  it('badges a report from somebody internal as staff', async () => {
    const { service, opportunityRepository } = build(true);

    await service.createBugReport(1, 'tenant-a', {
      description: 'Vote button saved 0 votes silently',
    });

    expect(opportunityRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({ source: 'staff' }),
    );
  });

  /**
   * A current-generation platform admin (created via /v1/platform-admins) holds ONLY the
   * PLATFORM_ADMIN group — CreatePlatformAdminRole1895000000001 collapsed SUPER_ADMIN /
   * SUPER_DUPER_ADMIN / MULTI_TENANT_ADMIN into it, and assignRole grants nothing else.
   * isInternalReporter has to name PLATFORM_ADMIN (PLATFORM_TIER_ROLES), not just the two
   * retired super-admin tiers (SUPER_ADMIN_ROLES) — otherwise every admin created since the
   * collapse gets badged Consumer instead of Staff.
   */
  it('badges a report from a present-day platform admin as staff', async () => {
    const opportunityRepository = {
      create: jest.fn().mockImplementation((v) => v),
      save: jest.fn().mockResolvedValue({
        id: 'opp-1',
        type: RoadmapOpportunityType.BUG,
        description: 'Vote button saved 0 votes silently',
      }),
      findOneWithScore: jest.fn().mockResolvedValue({
        id: 'opp-1',
        type: RoadmapOpportunityType.BUG,
        description: 'Vote button saved 0 votes silently',
        stage: 'new',
        priorityScore: 0,
        myVotes: 0,
        commentCount: 0,
        ownerDisplay: null,
      }),
    };

    // Simulates the real SQL: this account's only group is PLATFORM_ADMIN, so the query
    // only matches if the roles list passed in actually includes it.
    const userRepository = {
      find: jest.fn().mockResolvedValue([]),
      createQueryBuilder: jest.fn().mockReturnValue({
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockImplementation(function (
          this: { _roles?: UserRole[] },
          _sql: string,
          params: { roles: UserRole[] },
        ) {
          this._roles = params.roles;
          return this;
        }),
        getCount: jest.fn().mockImplementation(function (this: {
          _roles?: UserRole[];
        }) {
          return Promise.resolve(
            this._roles?.includes(UserRole.PLATFORM_ADMIN) ? 1 : 0,
          );
        }),
      }),
    };

    // Bug Hunter's queue: a filed bug enters it (BugHunterBoardService.enqueueReported)
    const bugHunterV2 = {
      enqueueReported: jest.fn().mockResolvedValue(undefined),
    };
    // Repo classification is best-effort and unrelated to most of what these
    // tests assert — "unclassified" keeps the created finding's repo null.
    const repoClassifier = {
      classifyRepo: jest.fn().mockResolvedValue({ repo: null, rationale: '' }),
    };

    const service = new RoadmapOpportunityService(
      opportunityRepository as unknown as RoadmapOpportunityRepository,
      {} as never, // allocationRepository — unused by these tests
      // Ranking is not what these tests are about; countGoals feeds the response mapper and
      // getRankContext feeds the read paths.
      {
        countGoals: jest.fn().mockResolvedValue(0),
        getRankContext: jest.fn().mockResolvedValue({
          weights: {
            votesWeight: 1,
            votersWeight: 1,
            effortWeight: 1,
            goalImpactWeight: 1,
          },
          bases: { maxScore: 0, maxVoters: 0, totalGoals: 0 },
        }),
      } as never,
      { assessQuietly: jest.fn().mockResolvedValue(undefined) } as never,
      {
        indexQuietly: jest.fn().mockResolvedValue(undefined),
      } as unknown as RoadmapVectorService,
      userRepository as unknown as Repository<User>,
      // Images play no part in a bug report; these satisfy the constructor.
      { parseS3Url: jest.fn() } as never,
      { s3: { assetsBucket: 'ally-assets' } } as never,
      // Never consulted on these paths: the readiness gate applies only to the
      // /opportunities create call, which passes enforceReadiness. A throwing stub keeps
      // that true — if one of these paths starts verifying tokens, the test says so.
      {
        verify: jest.fn(() => {
          throw new Error(
            'readiness token verified on a path that should not gate',
          );
        }),
      } as never,
      { suggestTitle: jest.fn().mockResolvedValue('A title') } as never, // roadmapAi
      bugHunterV2 as never,
      repoClassifier as never,
    );

    await service.createBugReport(7, 'tenant-a', {
      description: 'Vote button saved 0 votes silently',
    });

    expect(opportunityRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({ source: 'staff' }),
    );
  });

  it('badges a report from an app user as consumer', async () => {
    const { service, opportunityRepository } = build(false);

    await service.createBugReport(42, 'tenant-a', {
      description: 'Vote button saved 0 votes silently',
    });

    expect(opportunityRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({ source: 'consumer' }),
    );
  });

  it('forces the type and goal rather than trusting the client for either', async () => {
    const { service, opportunityRepository } = build(true);

    await service.createBugReport(1, null, {
      description: 'Vote button saved 0 votes silently',
    });

    expect(opportunityRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        type: RoadmapOpportunityType.BUG,
        productGoal: BUG_REPORT_DEFAULT_PRODUCT_GOAL,
      }),
    );
  });

  it('stores the silently-captured context and the tenant for triage', async () => {
    const { service, opportunityRepository } = build(false);
    const context = {
      screen: '/product-roadmap?tab=opportunities',
      device: 'Desktop',
      os: 'Mac OS X 10.15.7',
      clientTimestamp: '2026-08-26T12:00:00.000Z',
    };

    await service.createBugReport(42, 'tenant-a', {
      description: 'Vote button saved 0 votes silently',
      context,
    });

    expect(opportunityRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        reporterContext: context,
        tenantId: 'tenant-a',
      }),
    );
  });

  /**
   * A reporter with no context sends none — the column must hold null rather than an empty
   * object, so Bug Hunter's panel can say "nothing captured" instead of rendering a blank
   * evidence list that looks like the capture silently failed.
   */
  it('writes null, not an empty object, when no context was captured', async () => {
    const { service, opportunityRepository } = build(false);

    await service.createBugReport(42, null, { description: 'It broke' });

    expect(opportunityRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({ reporterContext: null, tenantId: null }),
    );
  });
});
