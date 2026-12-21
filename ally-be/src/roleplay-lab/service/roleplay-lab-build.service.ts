import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomBytes } from 'crypto';
import { AiUpstreamError } from 'src/ai/exception/ai-upstream.exception';
import { AiService } from 'src/ai/service/ai.service';
import { TokenUser } from 'src/auth/type/auth.types';
import { DataSource, EntityManager, Not, Repository } from 'typeorm';
import {
  BundleFile,
  RoleplayLabBuild,
  RoleplayLabBuildStatus,
} from '../entity/roleplay-lab-build.entity';
import {
  RoleplayLabBundle,
  RoleplayLabBundleStatus,
} from '../entity/roleplay-lab-bundle.entity';
import {
  RoleplayLabReview,
  RoleplayLabReviewStatus,
} from '../entity/roleplay-lab-review.entity';
import { RoleplayLabService } from './roleplay-lab.service';

/** A build's id (8 hex characters, made here). */
export const ROLEPLAY_LAB_BUILD_ID = /^[a-f0-9]{8}$/;

/** A roleplay's code: `LAB-` and its number. */
const CODE = /^LAB-(\d+)$/;

/** How long the Build tab's list waits to learn whether the builder is on. */
export const BUILDER_ON_TIMEOUT_MS = 3_000;

/** The most a published roleplay's files may weigh, portrait included. */
export const MAX_BUNDLE_BYTES = 4 * 1024 * 1024;

/** What the builder service says about a build (ally-ai-learn builds_router). */
interface BuilderView {
  busy?: boolean;
  interrupted?: boolean;
  turns?: unknown[];
  costUsd?: number;
  model?: string;
  roleplay?: { code: string; package: string } | null;
  [key: string]: unknown;
}

/** A build's roleplay, checked and ready to publish or to send for review. */
export interface PackedRoleplay {
  roleplayId: string;
  code: string;
  package: string;
  files: Record<string, BundleFile>;
  sha256: string;
  sizeBytes: number;
  checkReport: string | null;
}

/** What the build's agent is told when a reviewer sends its roleplay back. */
export const sentBackMessage = (reviewer: string, reason: string): string =>
  `${reviewer} reviewed this roleplay and sent it back:\n\n${reason}\n\n` +
  'Revise the roleplay for this, re-run the test cases the change affects, ' +
  'then run the final check. Tell me what you changed when it is ready to send for review again.';

/** A build's roleplay, packed for publishing by the builder service. */
interface BuilderPackage {
  ok: boolean;
  problems: string[];
  roleplayId: string | null;
  code: string | null;
  package: string | null;
  files: Record<string, BundleFile>;
  sha256: string;
  sizeBytes: number;
  checkReport: string | null;
}

/**
 * The Lab's Build tab: a person chats and a coding agent writes the roleplay;
 * Publish puts it live.
 *
 * The builder service runs the agents (ally-ai-learn builds.py; in production its
 * own machine). This owns what must outlive it: each build's row — the code kept
 * for its roleplay (unique, so builds side by side never clash), its chat and its
 * draft files — and each published version of a roleplay
 * (`roleplay_lab_bundles`), which the voice worker loads. Publishing needs the
 * builder's own check to have passed on the files as they are; no pull request
 * or release.
 */
@Injectable()
export class RoleplayLabBuildService {
  private readonly logger = new Logger(RoleplayLabBuildService.name);

  constructor(
    private readonly ai: AiService,
    private readonly lab: RoleplayLabService,
    private readonly dataSource: DataSource,
    @InjectRepository(RoleplayLabBuild)
    private readonly builds: Repository<RoleplayLabBuild>,
    @InjectRepository(RoleplayLabBundle)
    private readonly bundles: Repository<RoleplayLabBundle>,
    @InjectRepository(RoleplayLabReview)
    private readonly reviews: Repository<RoleplayLabReview>,
  ) {}

  /**
   * The builds, kept here, and whether the builder is switched on: the Build
   * tab says so plainly instead of offering a start that can only fail.
   */
  async list(): Promise<{
    builds: Record<string, unknown>[];
    builderOn: boolean | null;
  }> {
    const [rows, builderOn, states] = await Promise.all([
      this.builds.find({
        where: { status: Not(RoleplayLabBuildStatus.DELETED) },
        order: { createdAt: 'DESC' },
      }),
      this.builderOn(),
      this.states(),
    ]);
    const reviews = await this.latestReviews(rows.map((row) => row.id));
    return {
      builds: rows.map((row) => {
        const review = reviews.get(row.id);
        const live = states ? (states[row.id] ?? null) : null;
        return {
          ...summary(row, review),
          label: buildLabel(row, review, live),
        };
      }),
      builderOn,
    };
  }

  /**
   * Each build working or not, and its check passed or not, as the builder
   * last saw them (its cheap `/states`, no work per build), waited on as
   * briefly as `/on`. Null when it does not answer: the list then shows only
   * the labels kept here.
   */
  private async states(): Promise<Record<string, BuilderState> | null> {
    try {
      const found = await this.ai.roleplayLabBuilds<{
        builds?: Record<string, BuilderState>;
      }>('/states', 'get', undefined, BUILDER_ON_TIMEOUT_MS);
      return found?.builds ?? null;
    } catch {
      return null;
    }
  }

  /**
   * Whether the builder is on, asked of its cheap `/on` (no work per build) and
   * waited on briefly: the list comes from here, so it never waits on the
   * builder. False only when the builder says so (404 while switched off);
   * null when it does not answer in time, as while it restarts.
   */
  private async builderOn(): Promise<boolean | null> {
    try {
      await this.ai.roleplayLabBuilds(
        '/on',
        'get',
        undefined,
        BUILDER_ON_TIMEOUT_MS,
      );
      return true;
    } catch (error) {
      if (error instanceof AiUpstreamError && error.upstreamStatus === 404) {
        return false;
      }
      return null;
    }
  }

  async create(
    user: TokenUser,
    title?: string,
  ): Promise<Record<string, unknown>> {
    const name = title?.trim().slice(0, 120) || 'New roleplay';
    const row = await this.reserve(user, name);
    try {
      const made = await this.call<BuilderView>('', 'post', {
        id: row.id,
        code: row.code,
        title: row.title,
        createdBy: user.username,
      });
      row.model = String(made.model ?? '');
      await this.builds.save(row);
      return { ...made, ...summary(row, undefined) };
    } catch (error) {
      await this.builds.delete({ id: row.id });
      throw error;
    }
  }

  /**
   * The build, live from the builder; its chat and, once the agent is quiet,
   * its files are kept here. With the builder unreachable, the kept copy,
   * marked `offline`.
   */
  async read(id: string): Promise<Record<string, unknown>> {
    const row = await this.row(id);
    const review = (await this.latestReviews([id])).get(id);
    let live: BuilderView;
    try {
      live = await this.call<BuilderView>(`/${id}`, 'get');
    } catch (error) {
      if (
        error instanceof BadGatewayException ||
        error instanceof NotFoundException
      ) {
        return {
          ...summary(row, review),
          offline: true,
          busy: false,
          files: [],
        };
      }
      throw error;
    }
    await this.keep(row, live);
    return { ...live, ...summary(row, review) };
  }

  async say(user: TokenUser, id: string, text: string): Promise<unknown> {
    await this.open(id);
    return this.call(`/${id}/messages`, 'post', {
      text,
      person: personName(user),
    });
  }

  async abort(id: string): Promise<unknown> {
    await this.open(id);
    return this.call(`/${id}/abort`, 'post', {});
  }

  /**
   * Throw away a build nobody will finish: its agent is stopped (if the builder
   * is reachable) and the row is hidden from the Build tab. Only an open build
   * can go; one in review or published is kept. Its code is not reused.
   */
  async discard(id: string): Promise<{ discarded: true }> {
    const row = await this.open(id);
    try {
      await this.ai.roleplayLabBuilds(`/${id}/abort`, 'post', {});
    } catch {
      // The builder may be down or not know the build; the row still goes.
    }
    await this.builds.update(
      { id: row.id },
      { status: RoleplayLabBuildStatus.DELETED },
    );
    return { discarded: true };
  }

  /** The roleplay as the build has written it so far (read-only, published builds too). */
  async preview(id: string): Promise<unknown> {
    await this.row(id);
    return this.call(`/${id}/preview`, 'get');
  }

  async verify(id: string): Promise<unknown> {
    await this.open(id);
    return this.call(`/${id}/verify`, 'post', {});
  }

  /**
   * Send the build's roleplay for review: the builder packs its files (and
   * refuses unless its check passed on exactly them and every import is
   * allowed); they are frozen in a review, and the build waits, its chat
   * closed, until a reviewer approves or sends it back.
   */
  async submit(
    user: TokenUser,
    id: string,
  ): Promise<{ reviewId: string; code: string; roleplayId: string }> {
    const row = await this.open(id);
    const packed = await this.pack(row);
    const live = await this.call<BuilderView>(`/${id}`, 'get').catch(
      () => null,
    );
    const title =
      (live?.progress as { title?: string } | undefined)?.title?.slice(
        0,
        120,
      ) || row.title;
    const reviewId = await this.dataSource.transaction(async (manager) => {
      const claimed = await manager.getRepository(RoleplayLabBuild).update(
        { id: row.id, status: RoleplayLabBuildStatus.OPEN },
        {
          status: RoleplayLabBuildStatus.IN_REVIEW,
          roleplayId: packed.roleplayId,
        },
      );
      if (!claimed.affected) {
        throw new ConflictException('This build was just sent or published');
      }
      const review = manager.getRepository(RoleplayLabReview).create({
        buildId: row.id,
        roleplayId: packed.roleplayId,
        code: row.code,
        package: packed.package,
        title,
        status: RoleplayLabReviewStatus.WAITING,
        files: packed.files,
        sha256: packed.sha256,
        sizeBytes: packed.sizeBytes,
        checkReport: packed.checkReport,
        costUsd: String(live?.costUsd ?? row.costUsd),
        submittedByUserId: user.id,
        submittedBy: user.username,
      });
      await manager.getRepository(RoleplayLabReview).insert(review);
      return review.id;
    });
    this.logger.log(
      `Roleplay Lab: ${packed.roleplayId} from build ${row.id} sent for review`,
    );
    return { reviewId, code: row.code, roleplayId: packed.roleplayId };
  }

  /**
   * The build's roleplay as it stands, packed by the builder and checked for
   * publishing: its check passed on exactly these files, it is the build's
   * code, small enough, and not a built-in roleplay's or another's id.
   */
  private async pack(row: RoleplayLabBuild): Promise<PackedRoleplay> {
    const packed = await this.call<BuilderPackage>(
      `/${row.id}/package`,
      'post',
      {},
    );
    if (!packed.ok || !packed.roleplayId || !packed.package) {
      throw new BadRequestException(
        packed.problems?.join(' ') || 'The build is not ready to publish',
      );
    }
    if (packed.code !== row.code) {
      throw new BadRequestException(
        `The roleplay uses ${packed.code}, but this build's code is ${row.code}.`,
      );
    }
    if (packed.sizeBytes > MAX_BUNDLE_BYTES) {
      throw new BadRequestException('The roleplay is too large to publish');
    }
    const roleplayId = packed.roleplayId;
    const builtIn = (await this.lab.catalog()).some(
      (roleplay) =>
        roleplay.id === roleplayId &&
        (roleplay as { source?: string }).source !== 'build',
    );
    if (builtIn) {
      throw new ConflictException(
        `${roleplayId} is a built-in roleplay; give this one another id.`,
      );
    }
    const other = await this.bundles.findOne({
      where: { roleplayId },
      order: { version: 'DESC' },
    });
    if (other && other.code !== row.code) {
      throw new ConflictException(
        `${roleplayId} is already published as ${other.code}.`,
      );
    }
    return {
      roleplayId,
      code: row.code,
      package: packed.package,
      files: packed.files,
      sha256: packed.sha256,
      sizeBytes: packed.sizeBytes,
      checkReport: packed.checkReport,
    };
  }

  /**
   * Put a roleplay live, inside the caller's transaction: its files become the
   * roleplay's next published version, the one before retired, and the build
   * is marked published.
   */
  async publishPacked(
    manager: EntityManager,
    userId: number | null,
    buildId: string,
    packed: PackedRoleplay,
  ): Promise<number> {
    const bundles = manager.getRepository(RoleplayLabBundle);
    const before = await bundles.find({
      where: { roleplayId: packed.roleplayId },
      order: { version: 'DESC' },
      lock: { mode: 'pessimistic_write' },
    });
    if (before.length && before[0].code !== packed.code) {
      throw new ConflictException(
        `${packed.roleplayId} is already published as ${before[0].code}.`,
      );
    }
    await bundles.update(
      {
        roleplayId: packed.roleplayId,
        status: RoleplayLabBundleStatus.PUBLISHED,
      },
      { status: RoleplayLabBundleStatus.RETIRED },
    );
    const next = (before[0]?.version ?? 0) + 1;
    await bundles.insert({
      roleplayId: packed.roleplayId,
      code: packed.code,
      package: packed.package,
      version: next,
      status: RoleplayLabBundleStatus.PUBLISHED,
      files: packed.files,
      sha256: packed.sha256,
      sizeBytes: packed.sizeBytes,
      checkReport: packed.checkReport,
      buildId,
      publishedByUserId: userId,
    });
    await manager.getRepository(RoleplayLabBuild).update(
      { id: buildId },
      {
        status: RoleplayLabBuildStatus.PUBLISHED,
        roleplayId: packed.roleplayId,
      },
    );
    this.logger.log(
      `Roleplay Lab: ${packed.roleplayId} v${next} published from build ${buildId}`,
    );
    return next;
  }

  /**
   * Reopen a build a reviewer sent back, and pass the reason to its agent so
   * it revises the roleplay. False when the agent could not be reached (busy
   * with another build, or the builder is down): the reason still shows on the
   * build, for the person to pass on.
   */
  async sendBack(
    buildId: string,
    reviewer: TokenUser,
    reason: string,
  ): Promise<boolean> {
    await this.builds.update(
      { id: buildId, status: RoleplayLabBuildStatus.IN_REVIEW },
      { status: RoleplayLabBuildStatus.OPEN },
    );
    try {
      await this.call(`/${buildId}/messages`, 'post', {
        text: sentBackMessage(personName(reviewer), reason),
        person: personName(reviewer),
      });
      return true;
    } catch (error) {
      this.logger.warn(
        `Roleplay Lab build ${buildId}: reviewer's reason not sent to its agent: ${(error as Error).message}`,
      );
      return false;
    }
  }

  // -- codes -----------------------------------------------------------------

  /**
   * A new build's row, with the next free code: past every built-in
   * roleplay's, every build's and every published one's. The unique index
   * settles two builds started at once; the loser takes the next.
   */
  private async reserve(
    user: TokenUser,
    title: string,
  ): Promise<RoleplayLabBuild> {
    let catalog: { code?: string }[];
    try {
      catalog = await this.lab.catalog();
    } catch {
      throw new ServiceUnavailableException(
        'The Lab cannot list its roleplays, so it cannot give a new one a code',
      );
    }
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const [builds, bundles] = await Promise.all([
        this.builds.find({ select: { code: true } }),
        this.bundles.find({ select: { code: true } }),
      ]);
      const row = this.builds.create({
        id: randomBytes(4).toString('hex'),
        title,
        code: nextCode([
          ...catalog.map((roleplay) => roleplay.code),
          ...builds.map((build) => build.code),
          ...bundles.map((bundle) => bundle.code),
        ]),
        model: '',
        status: RoleplayLabBuildStatus.OPEN,
        createdByUserId: user.id,
        createdBy: user.username,
      });
      try {
        await this.builds.insert(row as never);
        return row;
      } catch (error) {
        if ((error as { code?: string }).code !== '23505') throw error;
      }
    }
    throw new ConflictException(
      'Could not keep a code for the build; try again',
    );
  }

  // -- keeping the builder's state ---------------------------------------------

  private async keep(row: RoleplayLabBuild, live: BuilderView): Promise<void> {
    const turns = Array.isArray(live.turns) ? live.turns : row.turns;
    const changed = turns.length !== row.turns.length;
    const before = {
      cost: row.costUsd,
      model: row.model,
      roleplayId: row.roleplayId,
      last: JSON.stringify(row.turns[row.turns.length - 1] ?? null),
    };
    row.turns = turns;
    row.costUsd = String(live.costUsd ?? row.costUsd);
    if (live.model) row.model = live.model;
    if (live.roleplay?.package) {
      row.roleplayId = live.roleplay.package.replace(/_/g, '-');
    }
    const needsDraft =
      !live.busy && !!live.roleplay && (changed || !row.draftFiles);
    // The page reads every 2.5 s: write the row (every turn, often 100 KB)
    // only when something in it changed, not on every read.
    const same =
      !changed &&
      !needsDraft &&
      Number(before.cost) === Number(row.costUsd) &&
      before.model === row.model &&
      before.roleplayId === row.roleplayId &&
      before.last === JSON.stringify(turns[turns.length - 1] ?? null);
    if (same) return;
    if (needsDraft) {
      try {
        const draft = await this.call<BuilderPackage>(
          `/${row.id}/package`,
          'post',
          { draft: true },
        );
        row.draftFiles = draft.files ?? row.draftFiles;
      } catch (error) {
        this.logger.warn(
          `Roleplay Lab build ${row.id}: draft files not kept: ${(error as Error).message}`,
        );
      }
    }
    await this.builds.save(row);
  }

  /** The latest review of each of these builds, for the Build tab. */
  private async latestReviews(
    buildIds: string[],
  ): Promise<Map<string, RoleplayLabReview>> {
    if (!buildIds.length) return new Map();
    const rows = await this.reviews
      .createQueryBuilder('review')
      .select([
        'review.id',
        'review.buildId',
        'review.status',
        'review.reason',
        'review.decidedBy',
        'review.decidedAt',
        'review.submittedAt',
      ])
      .where('review.build_id IN (:...ids)', { ids: buildIds })
      .orderBy('review.submitted_at', 'DESC')
      .getMany();
    const latest = new Map<string, RoleplayLabReview>();
    for (const row of rows) {
      if (!latest.has(row.buildId)) latest.set(row.buildId, row);
    }
    return latest;
  }

  private async row(id: string): Promise<RoleplayLabBuild> {
    const row = ROLEPLAY_LAB_BUILD_ID.test(id)
      ? await this.builds.findOne({ where: { id } })
      : null;
    if (!row || row.status === RoleplayLabBuildStatus.DELETED) {
      throw new NotFoundException('No such build');
    }
    return row;
  }

  private async open(id: string): Promise<RoleplayLabBuild> {
    const row = await this.row(id);
    if (row.status === RoleplayLabBuildStatus.IN_REVIEW) {
      throw new ConflictException(
        'This build is waiting for review. It can change again once a reviewer sends it back.',
      );
    }
    if (row.status !== RoleplayLabBuildStatus.OPEN) {
      throw new ConflictException('This build is already published');
    }
    return row;
  }

  private async call<R = unknown>(
    path: string,
    method: 'get' | 'post',
    data?: Record<string, unknown>,
  ): Promise<R> {
    try {
      return await this.ai.roleplayLabBuilds<R>(path, method, data);
    } catch (error) {
      const status =
        error instanceof AiUpstreamError ? error.upstreamStatus : undefined;
      if (status === 404) {
        throw new NotFoundException(
          'The builder is not switched on here, or there is no such build',
        );
      }
      if (status === 422) {
        throw new BadRequestException('The builder did not accept that');
      }
      if (status === 409) {
        // The only refusal the builder makes: one build's agent works at a time.
        throw new ConflictException(
          'Another build is working right now. Send this once it finishes.',
        );
      }
      throw new BadGatewayException('The builder could not be reached');
    }
  }
}

/** The next code after every one given: LAB-001 when there are none. */
export const nextCode = (codes: (string | null | undefined)[]): string => {
  const numbers = codes
    .map((code) => CODE.exec(code ?? '')?.[1])
    .filter((n): n is string => n !== undefined)
    .map(Number);
  const next = Math.max(0, ...numbers) + 1;
  return `LAB-${String(next).padStart(3, '0')}`;
};

/** What the builder says about a build in its cheap `/states`. */
export interface BuilderState {
  working?: boolean;
  checkPassed?: boolean;
}

/** Where a build stands, as the Build tab's list labels it. */
export type RoleplayLabBuildLabel =
  | 'not_started'
  | 'building'
  | 'waiting'
  | 'ready'
  | 'in_review'
  | 'sent_back'
  | 'published';

/**
 * A build's label: what is kept here first (published, in review), then what
 * the builder last saw (working, its check passed on its current files), then
 * a review sent back, a build never given a message, or one waiting for the
 * person. Null when only the builder could tell and it did not answer.
 */
export const buildLabel = (
  row: RoleplayLabBuild,
  review: RoleplayLabReview | undefined,
  live: BuilderState | null,
): RoleplayLabBuildLabel | null => {
  if (row.status === RoleplayLabBuildStatus.PUBLISHED) return 'published';
  if (row.status === RoleplayLabBuildStatus.IN_REVIEW) return 'in_review';
  if (live?.working) return 'building';
  if (live?.checkPassed) return 'ready';
  if (review?.status === RoleplayLabReviewStatus.REJECTED) return 'sent_back';
  if (!row.turns?.length) return 'not_started';
  return live ? 'waiting' : null;
};

/** A build as the list shows it, from its row. */
const summary = (
  row: RoleplayLabBuild,
  review?: RoleplayLabReview,
): Record<string, unknown> => ({
  id: row.id,
  title: row.title,
  createdBy: row.createdBy,
  createdAt: row.createdAt,
  code: row.code,
  model: row.model,
  status: row.status,
  roleplayId: row.roleplayId,
  roleplay: row.roleplayId
    ? { code: row.code, package: row.roleplayId.replace(/-/g, '_') }
    : null,
  turns: row.turns,
  costUsd: Number(row.costUsd),
  review: review
    ? {
        id: review.id,
        status: review.status,
        reason: review.reason,
        decidedBy: review.decidedBy,
        decidedAt: review.decidedAt,
      }
    : null,
});

/** How the agent addresses the person: the part of their login before any @. */
export const personName = (user: TokenUser): string =>
  (user.username ?? '').split('@')[0] || 'a Lab user';
