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
import { DataSource, Not, Repository } from 'typeorm';
import {
  BundleFile,
  RoleplayLabBuild,
  RoleplayLabBuildStatus,
} from '../entity/roleplay-lab-build.entity';
import {
  RoleplayLabBundle,
  RoleplayLabBundleStatus,
} from '../entity/roleplay-lab-bundle.entity';
import { RoleplayLabService } from './roleplay-lab.service';

/** A build's id (8 hex characters, made here). */
export const ROLEPLAY_LAB_BUILD_ID = /^[a-f0-9]{8}$/;

/** A roleplay's code: `LAB-` and its number. */
const CODE = /^LAB-(\d+)$/;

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
  ) {}

  /**
   * The builds, kept here, and whether the builder is switched on: the Build
   * tab says so plainly instead of offering a start that can only fail.
   */
  async list(): Promise<{
    builds: Record<string, unknown>[];
    builderOn: boolean;
  }> {
    const [rows, builderOn] = await Promise.all([
      this.builds.find({
        where: { status: Not(RoleplayLabBuildStatus.DELETED) },
        order: { createdAt: 'DESC' },
      }),
      this.builderOn(),
    ]);
    return { builds: rows.map(summary), builderOn };
  }

  /**
   * Off only when the builder says so (it answers 404 while switched off). An
   * unreachable builder is not called off: it may be restarting.
   */
  private async builderOn(): Promise<boolean> {
    try {
      await this.ai.roleplayLabBuilds('', 'get');
      return true;
    } catch (error) {
      return !(
        error instanceof AiUpstreamError && error.upstreamStatus === 404
      );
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
      return { ...made, ...summary(row) };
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
    let live: BuilderView;
    try {
      live = await this.call<BuilderView>(`/${id}`, 'get');
    } catch (error) {
      if (
        error instanceof BadGatewayException ||
        error instanceof NotFoundException
      ) {
        return { ...summary(row), offline: true, busy: false, files: [] };
      }
      throw error;
    }
    await this.keep(row, live);
    return { ...live, ...summary(row) };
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
   * Put the build's roleplay live: the builder packs its files (and refuses
   * unless its check passed on exactly them and every import is allowed); they
   * become the roleplay's next published version, the one before retired.
   */
  async publish(
    user: TokenUser,
    id: string,
  ): Promise<{ roleplayId: string; code: string; version: number }> {
    const row = await this.open(id);
    const packed = await this.call<BuilderPackage>(
      `/${id}/package`,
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
    const version = await this.dataSource.transaction(async (manager) => {
      const bundles = manager.getRepository(RoleplayLabBundle);
      const before = await bundles.find({
        where: { roleplayId },
        order: { version: 'DESC' },
        lock: { mode: 'pessimistic_write' },
      });
      if (before.length && before[0].code !== row.code) {
        throw new ConflictException(
          `${roleplayId} is already published as ${before[0].code}.`,
        );
      }
      await bundles.update(
        { roleplayId, status: RoleplayLabBundleStatus.PUBLISHED },
        { status: RoleplayLabBundleStatus.RETIRED },
      );
      const next = (before[0]?.version ?? 0) + 1;
      await bundles.insert({
        roleplayId,
        code: row.code,
        package: packed.package as string,
        version: next,
        status: RoleplayLabBundleStatus.PUBLISHED,
        files: packed.files,
        sha256: packed.sha256,
        sizeBytes: packed.sizeBytes,
        checkReport: packed.checkReport,
        buildId: row.id,
        publishedByUserId: user.id,
      });
      await manager
        .getRepository(RoleplayLabBuild)
        .update(
          { id: row.id },
          { status: RoleplayLabBuildStatus.PUBLISHED, roleplayId },
        );
      return next;
    });
    this.logger.log(
      `Roleplay Lab: ${roleplayId} v${version} published from build ${row.id}`,
    );
    return { roleplayId, code: row.code, version };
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
    row.turns = turns;
    row.costUsd = String(live.costUsd ?? row.costUsd);
    if (live.model) row.model = live.model;
    if (live.roleplay?.package) {
      row.roleplayId = live.roleplay.package.replace(/_/g, '-');
    }
    if (!live.busy && live.roleplay && (changed || !row.draftFiles)) {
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

/** A build as the list shows it, from its row. */
const summary = (row: RoleplayLabBuild): Record<string, unknown> => ({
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
});

/** How the agent addresses the person: the part of their login before any @. */
export const personName = (user: TokenUser): string =>
  (user.username ?? '').split('@')[0] || 'a Lab user';
