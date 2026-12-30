import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import * as fs from 'fs';
import * as path from 'path';
import { FeatureToggleGuard } from 'src/auth/guards/feature-toggle.guard';
import {
  BUILDER_CAPABILITIES,
  BUILDER_CAPABILITY_EXEMPT_MODULES,
} from 'src/builder/constants/builder-capabilities.constants';
import {
  DEFAULT_ENABLED_FEATURE_TOGGLE_KEYS,
  FEATURE_TOGGLES,
  FeatureToggleKey,
} from 'src/authorization/constants/admin-feature-toggle.constants';
import { FeatureToggleService } from 'src/authorization/service/feature-toggle.service';
import { UserRole } from 'src/common/constants/user.constants';
import { RoadmapDictationController } from 'src/product-opportunities/draft/roadmap-dictation.controller';
import { RoadmapDraftController } from 'src/product-roadmap/draft/roadmap-draft.controller';
import { ProductHubIdeasController } from '../controller/product-hub-ideas.controller';
import { ProductHubFrontDoorController } from '../controller/product-hub-front-door.controller';
import { ProductHubAgentLessonsController } from '../controller/product-hub-agent-lessons.controller';
import { ProductHubGeneratorController } from '../controller/product-hub-generator.controller';
import { ProductHubInterviewController } from '../controller/product-hub-interview.controller';
import { ProductHubNeedsYouController } from '../controller/product-hub-needs-you.controller';
import { ProductHubOwnerDecisionsController } from '../controller/product-hub-owner-decisions.controller';
import { ProductHubPiecesController } from '../controller/product-hub-pieces.controller';
import { ProductHubOldRoadmapController } from '../controller/product-hub-old-roadmap.controller';
import { ProductHubRoadmapController } from '../controller/product-hub-roadmap.controller';
import { ProductHubShelfController } from '../controller/product-hub-shelf.controller';
import { ProductHubSettingsController } from '../controller/product-hub-settings.controller';

/**
 * The owner's rule for Product Hub work: with PRODUCT_HUB off, everything works exactly as it
 * does today, and the Hub is reachable only by someone who holds their own toggle row.
 *
 * Runs the real FeatureToggleGuard and the real FeatureToggleService (only the storage under them
 * is faked), so a default, a legacy grant or a role shortcut that opened the Hub would fail here.
 */
describe('Product Hub with the toggle off', () => {
  const ADMIN = 10;

  function guardFor(rows: Record<string, boolean>, role: UserRole) {
    const toggles = new FeatureToggleService(
      {
        findByUserId: jest.fn(async () =>
          Object.entries(rows).map(([featureKey, enabled]) => ({
            featureKey,
            enabled,
          })),
        ),
      } as never,
      {
        get: jest.fn(async () => null),
        set: jest.fn(async () => undefined),
      } as never,
      { isRestricted: jest.fn(async () => false) } as never,
      { getUserRoles: jest.fn(async () => [role]) } as never,
    );
    return new FeatureToggleGuard(
      new Reflector(),
      toggles,
      { isEnabledForTenant: jest.fn(async () => false) } as never,
      {} as never,
      { getUserPermissions: jest.fn(async () => []) } as never,
    );
  }

  function context(
    controller: new (...args: never[]) => unknown,
    handler: string,
  ): ExecutionContext {
    const request = { user: { id: ADMIN, tenantId: 'tenant-1' } };
    return {
      getHandler: () =>
        (controller.prototype as Record<string, unknown>)[handler],
      getClass: () => controller,
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
  }

  const routesOf = (controller: new (...args: never[]) => unknown) =>
    Object.getOwnPropertyNames(controller.prototype)
      .filter((name) => name !== 'constructor')
      .map((route) => [controller, route] as const);
  // Every Hub controller: Settings (chunk 01), the Old Roadmap dry run (chunk 03) and capture
  // (chunk 04).
  const hubRoutes = [
    ...routesOf(ProductHubSettingsController),
    ...routesOf(ProductHubShelfController),
    ...routesOf(ProductHubOldRoadmapController),
    ...routesOf(ProductHubIdeasController),
    // Piece state and locking (chunk 05).
    ...routesOf(ProductHubPiecesController),
    // The Opportunity case interview (chunk 06).
    ...routesOf(ProductHubInterviewController),
    // Passing questions and Needs you (chunk 07).
    ...routesOf(ProductHubNeedsYouController),
    // The Roadmap feed, Opportunities, documents and the leader (chunk 08).
    ...routesOf(ProductHubRoadmapController),
    // The front door: composer, corrections, undo, search, activity (chunk 10c).
    ...routesOf(ProductHubFrontDoorController),
    // 12-15 (HP11): the product owners' decisions and the draft PRD.
    ...routesOf(ProductHubOwnerDecisionsController),
    // Chunk 13g: the Hub agent's runs, generated drafts and their questions.
    ...routesOf(ProductHubGeneratorController),
    // 12-25: what the Hub agent learned, and how often its doubts were overruled.
    ...routesOf(ProductHubAgentLessonsController),
  ];

  it.each([
    UserRole.PLATFORM_ADMIN,
    UserRole.SUPER_ADMIN,
    UserRole.SUPER_DUPER_ADMIN,
    UserRole.MULTI_TENANT_ADMIN,
  ])(
    'refuses every Hub route to a %s with no PRODUCT_HUB row',
    async (role) => {
      // Holds the Roadmap, the Strategy Agent and even the Settings toggle, but not PRODUCT_HUB.
      const guard = guardFor(
        {
          [FeatureToggleKey.PRODUCT_ROADMAP]: true,
          [FeatureToggleKey.STRATEGY_AGENT]: true,
          [FeatureToggleKey.PRODUCT_HUB_SETTINGS]: true,
        },
        role,
      );
      expect(hubRoutes.length).toBeGreaterThan(16);
      for (const [controller, route] of hubRoutes) {
        await expect(
          guard.canActivate(context(controller, route)),
        ).rejects.toBeInstanceOf(ForbiddenException);
      }
    },
  );

  it('refuses a switched-off row too, and opens only for an enabled row', async () => {
    await expect(
      guardFor(
        { [FeatureToggleKey.PRODUCT_HUB]: false },
        UserRole.PLATFORM_ADMIN,
      ).canActivate(context(ProductHubSettingsController, 'getAll')),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      guardFor(
        { [FeatureToggleKey.PRODUCT_HUB]: true },
        UserRole.PLATFORM_ADMIN,
      ).canActivate(context(ProductHubSettingsController, 'getAll')),
    ).resolves.toBe(true);
    // The dry run's routes too (Settings access is then checked in its service).
    await expect(
      guardFor(
        { [FeatureToggleKey.PRODUCT_HUB]: false },
        UserRole.PLATFORM_ADMIN,
      ).canActivate(context(ProductHubOldRoadmapController, 'start')),
    ).rejects.toBeInstanceOf(ForbiddenException);
    // Capture and the Hub mic too: PRODUCT_HUB alone opens them, no Roadmap role needed.
    for (const route of ['capture', 'dictate', 'list']) {
      await expect(
        guardFor(
          { [FeatureToggleKey.PRODUCT_HUB]: false },
          UserRole.PLATFORM_ADMIN,
        ).canActivate(context(ProductHubIdeasController, route)),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        guardFor(
          { [FeatureToggleKey.PRODUCT_HUB]: true },
          UserRole.PLATFORM_ADMIN,
        ).canActivate(context(ProductHubIdeasController, route)),
      ).resolves.toBe(true);
    }
  });

  it('leaves the Roadmap exactly as it was: its routes open without any Hub toggle', async () => {
    const guard = guardFor(
      { [FeatureToggleKey.PRODUCT_ROADMAP]: true },
      UserRole.PLATFORM_ADMIN,
    );
    for (const route of ['create', 'list', 'detail', 'archive']) {
      await expect(
        guard.canActivate(context(RoadmapDraftController, route)),
      ).resolves.toBe(true);
    }
    // The Roadmap's own mic included: the Hub mic is a separate route and leaves it alone.
    await expect(
      guard.canActivate(context(RoadmapDictationController, 'dictate')),
    ).resolves.toBe(true);
    // And holding the Hub toggle alone does not open the Roadmap.
    await expect(
      guardFor(
        { [FeatureToggleKey.PRODUCT_HUB]: true },
        UserRole.PLATFORM_ADMIN,
      ).canActivate(context(RoadmapDraftController, 'list')),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('is Dark in the registry: no default, platform-only, and no migration grants it', () => {
    for (const key of [
      FeatureToggleKey.PRODUCT_HUB,
      FeatureToggleKey.PRODUCT_HUB_SETTINGS,
    ]) {
      const def = FEATURE_TOGGLES.find((t) => t.key === key)!;
      expect(def).toBeDefined();
      expect(def.defaultEnabled).toBeUndefined();
      expect(def.platformOnly).toBe(true);
      expect(DEFAULT_ENABLED_FEATURE_TOGGLE_KEYS).not.toContain(key);
    }
    const dir = path.join(__dirname, '../../database/migrations');
    const granting = fs
      .readdirSync(dir)
      .filter((f) => /^[0-9].*\.ts$/.test(f))
      .filter((f) => {
        const sql = fs.readFileSync(path.join(dir, f), 'utf8');
        return /INSERT INTO "?admin_feature_toggles"?[\s\S]{0,400}'product_hub/.test(
          sql,
        );
      });
    expect(granting).toEqual([]);
  });

  it('piece routes open with PRODUCT_HUB alone, and refuse without it (chunk 05)', async () => {
    for (const route of ['view', 'record', 'reopen', 'summary']) {
      await expect(
        guardFor(
          { [FeatureToggleKey.PRODUCT_HUB]: false },
          UserRole.SUPER_ADMIN,
        ).canActivate(context(ProductHubPiecesController, route)),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        guardFor(
          { [FeatureToggleKey.PRODUCT_HUB]: true },
          UserRole.PLATFORM_ADMIN,
        ).canActivate(context(ProductHubPiecesController, route)),
      ).resolves.toBe(true);
    }
  });

  it('no route reaches the grading judge, code-check evidence or agent proposals yet (chunk 05)', () => {
    const dir = path.join(__dirname, '..', 'controller');
    const controllers = fs
      .readdirSync(dir)
      .map((f) => fs.readFileSync(path.join(dir, f), 'utf8'))
      .join('\n');
    expect(controllers).not.toMatch(
      /applyJudgeGrades|recordJudgeResult|recordFromCheck|proposeReopen|PIECE_GRADING_JUDGE/,
    );
  });

  it('interview routes open with PRODUCT_HUB alone, and refuse without it (chunk 06)', async () => {
    for (const route of [
      'view',
      'start',
      'addSection',
      'answer',
      'notSure',
      'skip',
    ]) {
      await expect(
        guardFor(
          { [FeatureToggleKey.PRODUCT_HUB]: false },
          UserRole.SUPER_DUPER_ADMIN,
        ).canActivate(context(ProductHubInterviewController, route)),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        guardFor(
          { [FeatureToggleKey.PRODUCT_HUB]: true },
          UserRole.PLATFORM_ADMIN,
        ).canActivate(context(ProductHubInterviewController, route)),
      ).resolves.toBe(true);
    }
  });

  it("only the Idea agent's gateway tools reach the judge's and agents' paths (chunk 06)", () => {
    const root = path.join(__dirname, '..');
    const reaching: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (
          entry.name.endsWith('.ts') &&
          !entry.name.endsWith('.spec.ts') &&
          !full.includes(`${path.sep}pieces${path.sep}`) &&
          /\.(recordJudgeResult|proposeReopen|applyJudgeGrades|recordFromCheck)\(/.test(
            fs.readFileSync(full, 'utf8'),
          )
        )
          reaching.push(path.relative(root, full));
      }
    };
    walk(root);
    expect(reaching).toEqual([
      path.join('interview', 'interview-gateway-tools.service.ts'),
    ]);
  });

  it('Needs you routes open with PRODUCT_HUB alone, and refuse without it (chunk 07)', async () => {
    for (const route of [
      'list',
      'count',
      'readUpdates',
      'people',
      'pass',
      'sendBack',
      'answer',
      'notSure',
      'skip',
    ]) {
      await expect(
        guardFor(
          {
            [FeatureToggleKey.PRODUCT_HUB]: false,
            [FeatureToggleKey.PRODUCT_ROADMAP]: true,
          },
          UserRole.SUPER_DUPER_ADMIN,
        ).canActivate(context(ProductHubNeedsYouController, route)),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        guardFor(
          { [FeatureToggleKey.PRODUCT_HUB]: true },
          UserRole.PLATFORM_ADMIN,
        ).canActivate(context(ProductHubNeedsYouController, route)),
      ).resolves.toBe(true);
    }
  });

  it('Roadmap feed, document and leader routes open with PRODUCT_HUB alone, and refuse without it (chunk 08)', async () => {
    const routes = routesOf(ProductHubRoadmapController).map(([, r]) => r);
    expect(routes.sort()).toEqual(
      [
        'chooseLeader',
        'detail',
        'document',
        'feed',
        'leaderOptions',
        'markdown',
        'prd',
        'prdDocumentRead',
        'prdDocumentWrite',
        'prdSectionEdit',
        'prdSectionReview',
        'prdMarkdown',
        // Chunk 10d: a Hub-born Opportunity's lifecycle, details, leader and comments.
        'goals',
        'patch',
        'setStage',
        'markReleased',
        'notPursuing',
        'reopen',
        'archive',
        'unarchive',
        'handOver',
        'removeLeader',
        'setOrder',
        'comments',
        'comment',
        'people',
        // 12-15: Send to Builder. (HP11: the direct New Opportunity route, createManual, is gone.)
        'builderOptions',
        'sendToBuilder',
      ].sort(),
    );
    for (const route of routes) {
      await expect(
        guardFor(
          {
            [FeatureToggleKey.PRODUCT_HUB]: false,
            [FeatureToggleKey.PRODUCT_ROADMAP]: true,
          },
          UserRole.SUPER_DUPER_ADMIN,
        ).canActivate(context(ProductHubRoadmapController, route)),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        guardFor(
          { [FeatureToggleKey.PRODUCT_HUB]: true },
          UserRole.PLATFORM_ADMIN,
        ).canActivate(context(ProductHubRoadmapController, route)),
      ).resolves.toBe(true);
    }
  });

  it('generates Opportunities only inside piece writes: no controller reaches the generator (chunk 08)', () => {
    const dir = path.join(__dirname, '..', 'controller');
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.ts'))) {
      const src = fs.readFileSync(path.join(dir, f), 'utf8');
      expect([f, /OpportunityGenerator|afterWrite|nextCode/.test(src)]).toEqual(
        [f, false],
      );
    }
  });

  it("never writes the old Roadmap's tables; reads only the OPP- sequence, an imported item's row and the goals (chunks 08, 10d)", () => {
    const dir = path.join(__dirname, '..', 'opportunities');
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.ts'))) {
      const src = fs.readFileSync(path.join(dir, f), 'utf8');
      expect([
        f,
        /(INSERT INTO|UPDATE|DELETE FROM)\s+"roadmap_/i.test(src),
      ]).toEqual([f, false]);
      // Chunk 10d: an imported Opportunity reads its old row (the one source of truth), and a
      // Hub-born one picks a goal from the old Roadmap's list. Reads only, in SELECTs.
      expect([
        f,
        /"roadmap_(?!opportunity_code_seq|opportunities"|product_goals")/.test(
          src,
        ),
      ]).toEqual([f, false]);
    }
  });

  it('adds five scheduled jobs and one email, all for PRODUCT_HUB holders only (chunks 07, 10a, 13g, piece 10, 12-23), and nothing else', () => {
    const root = path.join(__dirname, '..');
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts'))
          files.push(full);
      }
    };
    walk(root);
    const forbidden =
      /@Cron\(|@Interval\(|@Timeout\(|SqsMessageHandler|NotificationService|MailService|SlackService|setInterval\(|scheduledTaskRegistry|SESService|EmailService/;
    // The reminder tick and its mailer; needs-you.spec.ts shows they read, remind and email
    // nobody without the toggle (and nothing at all while nobody holds it). Chunk 10a's daily
    // refresh of the old Roadmap copy: off unless its env var is `true`, and then only after a
    // first import and while someone holds PRODUCT_HUB (old-roadmap-import.spec.ts); it never
    // notifies or emails anyone. Chunk 13g's Hub agent tick: returns before reading anything else
    // unless Settings › Hub agent is on and a product owner holds PRODUCT_HUB (generator.spec.ts);
    // it never notifies or emails anyone. Piece 10's daily learning pass: returns before reading
    // anything else unless the Hub agent and its candidate cards are on and a product owner holds
    // PRODUCT_HUB (learning.spec.ts); its one outward card goes only to a Strategy owner who holds
    // PRODUCT_HUB; it never notifies or emails anyone. 12-23's Roadmap order: returns before reading
    // anything else unless the Hub agent is on and a product owner holds PRODUCT_HUB
    // (roadmap-order.spec.ts); it never notifies or emails anyone.
    expect(
      files
        .filter((f) => forbidden.test(fs.readFileSync(f, 'utf8')))
        .map((f) => path.relative(root, f))
        .sort(),
    ).toEqual([
      path.join('generator', 'generator.service.ts'),
      path.join('generator', 'learning.service.ts'),
      path.join('needs-you', 'needs-you-reminders.service.ts'),
      path.join('needs-you', 'needs-you.mailer.ts'),
      path.join('old-roadmap', 'old-roadmap-import.service.ts'),
      path.join('roadmap-order', 'roadmap-order.service.ts'),
    ]);
  });

  it('front door routes (composer, undo, search, activity; the composer agent, chunk 10f; undo a bug filed from Home, chunk 10l) open with PRODUCT_HUB alone, and refuse without it (chunk 10c)', async () => {
    const routes = routesOf(ProductHubFrontDoorController).map(([, r]) => r);
    expect(routes.sort()).toEqual(
      [
        'composer',
        'composerAgentOn',
        'composerTurn',
        'composerTurns',
        'undoComposerTurn',
        'undoBug',
        'ideaActivity',
        'keep',
        'opportunityActivity',
        'questionChat',
        'questionChats',
        'search',
        'switchReading',
        'undo',
      ].sort(),
    );
    for (const route of [...routes, 'close', 'reopen']) {
      const controller = routes.includes(route)
        ? ProductHubFrontDoorController
        : ProductHubIdeasController;
      for (const role of [
        UserRole.SUPER_DUPER_ADMIN,
        UserRole.PLATFORM_ADMIN,
      ]) {
        await expect(
          guardFor(
            {
              [FeatureToggleKey.PRODUCT_HUB]: false,
              [FeatureToggleKey.PRODUCT_ROADMAP]: true,
            },
            role,
          ).canActivate(context(controller, route)),
        ).rejects.toBeInstanceOf(ForbiddenException);
      }
      await expect(
        guardFor(
          { [FeatureToggleKey.PRODUCT_HUB]: true },
          UserRole.PLATFORM_ADMIN,
        ).canActivate(context(controller, route)),
      ).resolves.toBe(true);
    }
  });

  it('chunk 10s: making an idea an Opportunity from its chat refuses without PRODUCT_HUB, admins included', async () => {
    for (const role of [UserRole.SUPER_DUPER_ADMIN, UserRole.PLATFORM_ADMIN]) {
      await expect(
        guardFor(
          {
            [FeatureToggleKey.PRODUCT_HUB]: false,
            [FeatureToggleKey.PRODUCT_ROADMAP]: true,
          },
          role,
        ).canActivate(context(ProductHubIdeasController, 'acceptOpportunity')),
      ).rejects.toBeInstanceOf(ForbiddenException);
    }
    await expect(
      guardFor(
        { [FeatureToggleKey.PRODUCT_HUB]: true },
        UserRole.PLATFORM_ADMIN,
      ).canActivate(context(ProductHubIdeasController, 'acceptOpportunity')),
    ).resolves.toBe(true);
  });

  it('the event inbox is a record: only the activity log and search read it, never a rule (chunk 10c)', () => {
    const root = path.join(__dirname, '..', '..');
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (
          entry.name.endsWith('.ts') &&
          !entry.name.endsWith('.spec.ts')
        ) {
          const src = fs.readFileSync(full, 'utf8');
          if (
            /FROM\s+"product_hub_events"|JOIN\s+"product_hub_events"/.test(src)
          )
            hits.push(path.relative(root, full));
        }
      }
    };
    walk(root);
    expect(hits.sort()).toEqual([
      path.join('product-hub', 'front-door', 'front-door.store.ts'),
    ]);
    // …and in that store, only the activity reader selects it.
    const store = fs.readFileSync(
      path.join(root, 'product-hub', 'front-door', 'front-door.store.ts'),
      'utf8',
    );
    expect(store.match(/FROM "product_hub_events"/g)).toHaveLength(1);
  });

  it('the inbox is written for every event kind it lists, by the store that makes the write (chunk 10c)', () => {
    const { HUB_EVENT_KINDS } = jest.requireActual('../front-door/hub-events');
    const root = path.join(__dirname, '..');
    const srcs: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory() && entry.name !== 'test') walk(full);
        else if (/store\.ts$|-tx\.ts$/.test(entry.name))
          srcs.push(fs.readFileSync(full, 'utf8'));
      }
    };
    walk(root);
    const all = srcs.join('\n');
    for (const kind of HUB_EVENT_KINDS as string[]) {
      expect([kind, all.includes(`'${kind}'`)]).toEqual([kind, true]);
    }
  });

  it("the Hub agent can only do what its allowlist names, and its tools act as the run's asker (chunk 10c)", () => {
    const { HUB_AGENT_ACTIONS, HUB_AGENT_READ_TOOLS, HUB_AGENT_CANNOT } =
      jest.requireActual('../front-door/front-door.constants');
    const src = fs.readFileSync(
      path.join(__dirname, '..', 'front-door', 'hub-agent-tools.service.ts'),
      'utf8',
    );
    const named = [...src.matchAll(/(?:read|act)\('([a-z_]+)'/g)].map(
      (m) => m[1],
    );
    expect(named.sort()).toEqual(
      [...HUB_AGENT_READ_TOOLS, ...HUB_AGENT_ACTIONS].sort(),
    );
    expect(src).toContain(`name: '${HUB_AGENT_CANNOT}'`);
    // Never lock, reopen, generate, choose a leader or reach Builder.
    expect(
      /recordJudgeResult|reopen\(|chooseLeader|OpportunityGenerator|dispatch/.test(
        src,
      ),
    ).toBe(false);
  });

  it('the product owner\'s "outside the bets" decision routes open with PRODUCT_HUB alone', async () => {
    for (const route of ['acceptBet', 'declineBet']) {
      await expect(
        guardFor(
          {
            [FeatureToggleKey.PRODUCT_HUB]: false,
            [FeatureToggleKey.PRODUCT_ROADMAP]: true,
            [FeatureToggleKey.STRATEGY_AGENT]: true,
          },
          UserRole.SUPER_DUPER_ADMIN,
        ).canActivate(context(ProductHubNeedsYouController, route)),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        guardFor(
          { [FeatureToggleKey.PRODUCT_HUB]: true },
          UserRole.PLATFORM_ADMIN,
        ).canActivate(context(ProductHubNeedsYouController, route)),
      ).resolves.toBe(true);
    }
  });

  it("stays out of Builder's capability catalogue until cut-over", () => {
    // Builder plans work for other people; a Dark, owner-only module must not show up there.
    const listing = BUILDER_CAPABILITIES.filter((capability) =>
      capability.modules.some((ref) =>
        ref.startsWith('ally-be:src/product-hub'),
      ),
    );
    expect(listing).toEqual([]);
    expect(BUILDER_CAPABILITY_EXEMPT_MODULES.has('product-hub')).toBe(true);
  });
});
