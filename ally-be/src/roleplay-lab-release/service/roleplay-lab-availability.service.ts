import { Inject, Injectable, forwardRef } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, IsNull, Not, Repository } from 'typeorm';
import { AiService } from 'src/ai/service/ai.service';
import { LoggerService } from 'src/logger/logger.service';
import { RedisService } from 'src/redis/service/redis.service';
import { ScenarioEngine } from 'src/learn/enum/scenario-engine.enum';
import { RoleplayLabRun } from 'src/roleplay-lab/entity/roleplay-lab-run.entity';
import type { RoleplayLabRoleplay } from 'src/roleplay-lab/type/roleplay-lab.types';
import { User } from 'src/user/entity/user.entity';
import { RoleplayLabRelease } from '../entity/roleplay-lab-release.entity';
import { RoleplayLabSignoff } from '../entity/roleplay-lab-signoff.entity';
import {
  LabPlayState,
  LabRoleplayDigest,
  LabRoleplayListInfo,
} from '../type/roleplay-lab-release.types';
import {
  LAB_BUDGET_CALLS,
  LabBudgetCheck,
  LabBudgetUsage,
  measureBudgets,
} from './lab-budgets';
import { releaseGate } from './release-gate';
import { gateAndScorecard } from './release-scorecard';

/** How long the catalog digest is kept: a deploy is noticed within a minute. */
export const LAB_CATALOG_CACHE_TTL_S = 60;
export const LAB_CATALOG_CACHE_KEY = 'roleplay-lab:release:catalog:v3';

/** Model and speech usage of a set of Lab rooms, summed per room and model. */
export const LAB_USAGE_SQL = `SELECT "roomId", "service", "provider", "model", "task",
        COUNT(*)::int AS "calls",
              COALESCE(SUM("promptTokens"), 0)::bigint AS "promptTokens",
              COALESCE(SUM("completionTokens"), 0)::bigint AS "completionTokens",
              COALESCE(SUM("totalTokens"), 0)::bigint AS "totalTokens",
              COALESCE(SUM("cachedTokens"), 0)::bigint AS "cachedTokens",
              COALESCE(SUM("audioMs"), 0)::bigint AS "audioMs",
              COALESCE(SUM("characters"), 0)::bigint AS "characters"
         FROM "llm_usage"
        WHERE "roomId" = ANY($1::varchar[])
        GROUP BY "roomId", "service", "provider", "model", "task"`;

/** What the gate reads beside the catalog, per roleplay id. */
export interface DigestExtras {
  signoffs: Map<string, RoleplayLabSignoff[]>;
  budgets: Map<string, LabBudgetCheck | null>;
  names: Map<number, string>;
}

/**
 * Only what the release and counselors need of a catalog entry. Without
 * `extras` (no sign-offs or budgets read), the gate can never be `ok`: a
 * roleplay without a staff sign-off never reaches counselors.
 */
export function digestOf(
  roleplay: RoleplayLabRoleplay,
  extras?: DigestExtras,
): LabRoleplayDigest {
  const checked = extras
    ? gateAndScorecard(
        roleplay,
        extras.signoffs.get(roleplay.id) ?? [],
        extras.budgets.has(roleplay.id)
          ? (extras.budgets.get(roleplay.id) ?? null)
          : null,
        extras.names,
      )
    : { gate: releaseGate(roleplay), scorecard: undefined };
  return {
    id: roleplay.id,
    code: roleplay.code ?? null,
    version: roleplay.version,
    title: roleplay.title,
    summary: roleplay.summary,
    setting: roleplay.setting,
    focusSkills: (roleplay.focusSkills ?? []).map((s) => ({
      code: s.code,
      name: s.name,
      definition: s.definition,
    })),
    gate: checked.gate,
    scorecard: checked.scorecard,
    portrait: !!roleplay.portrait,
    voice: roleplay.voice
      ? {
          name: roleplay.voice.name,
          provider: roleplay.voice.provider,
        }
      : null,
    languages: Array.isArray(roleplay.languages) ? roleplay.languages : [],
  };
}

export function playStateOf(digest: LabRoleplayDigest | undefined | null) {
  if (digest === undefined) return 'unavailable' as LabPlayState;
  if (!digest || !digest.gate.ok) return 'updating' as LabPlayState;
  return 'available' as LabPlayState;
}

/**
 * Whether released Lab roleplays can be played now, for the learner list and
 * start. Lives in its own small module so LearnModule can use it: it reads the
 * worker's catalog, the staff sign-offs and each roleplay's last Lab calls
 * (their budgets), cached together for a minute as digests, and the release
 * rows.
 */
@Injectable()
export class RoleplayLabAvailabilityService {
  private readonly logger = LoggerService.getInstance(
    RoleplayLabAvailabilityService.name,
  );

  constructor(
    @Inject(forwardRef(() => AiService))
    private readonly ai: AiService,
    private readonly redis: RedisService,
    @InjectRepository(RoleplayLabRelease)
    private readonly releases: Repository<RoleplayLabRelease>,
    @InjectRepository(RoleplayLabSignoff)
    private readonly signoffs: Repository<RoleplayLabSignoff>,
    @InjectRepository(RoleplayLabRun)
    private readonly runs: Repository<RoleplayLabRun>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    private readonly dataSource: DataSource,
  ) {}

  /** Forget the cached digests (after a sign-off). */
  async forget(): Promise<void> {
    await this.redis.del(LAB_CATALOG_CACHE_KEY).catch(() => undefined);
  }

  /**
   * Sign-offs (newest first) and measured budgets for every roleplay in the
   * catalog. A failure reading budgets leaves them null (a warning, not a
   * block); a failure reading sign-offs leaves none (blocks: unsigned).
   */
  async extrasFor(roleplays: RoleplayLabRoleplay[]): Promise<DigestExtras> {
    const ids = roleplays.map((r) => r.id);
    const signoffs = new Map<string, RoleplayLabSignoff[]>();
    const budgets = new Map<string, LabBudgetCheck | null>();
    const names = new Map<number, string>();
    if (!ids.length) return { signoffs, budgets, names };
    try {
      const rows = await this.signoffs.find({
        where: { roleplayId: In(ids) },
        order: { createdAt: 'DESC' },
      });
      for (const row of rows) {
        const list = signoffs.get(row.roleplayId) ?? [];
        list.push(row);
        signoffs.set(row.roleplayId, list);
      }
      const signers = [
        ...new Set(rows.map((r) => r.signedBy).filter((x): x is number => !!x)),
      ];
      if (signers.length) {
        const users = await this.users.find({
          where: { id: In(signers) },
          select: ['id', 'name'],
        });
        for (const u of users) names.set(u.id, u.name || `User ${u.id}`);
      }
    } catch (error) {
      this.logger.warn(
        `Roleplay Lab sign-offs unreadable: ${(error as Error).message}`,
      );
    }
    try {
      const runsBy = new Map<string, RoleplayLabRun[]>();
      for (const roleplay of roleplays) {
        runsBy.set(
          roleplay.id,
          await this.runs.find({
            where: {
              roleplayId: roleplay.id,
              roleplayVersion: roleplay.version,
              endedAt: Not(IsNull()),
              logReceivedAt: Not(IsNull()),
            },
            select: ['id', 'roomName', 'durationS', 'signals', 'activity'],
            order: { startedAt: 'DESC' },
            take: LAB_BUDGET_CALLS,
          }),
        );
      }
      const rooms = [...runsBy.values()].flat().map((r) => r.roomName);
      const usage = rooms.length ? await this.usageFor(rooms) : [];
      for (const roleplay of roleplays) {
        budgets.set(
          roleplay.id,
          measureBudgets(roleplay, runsBy.get(roleplay.id) ?? [], usage),
        );
      }
    } catch (error) {
      this.logger.warn(
        `Roleplay Lab budgets unmeasured: ${(error as Error).message}`,
      );
      for (const id of ids) budgets.set(id, null);
    }
    return { signoffs, budgets, names };
  }

  /** Model and speech usage of these rooms, summed per room and model. */
  private async usageFor(rooms: string[]): Promise<LabBudgetUsage[]> {
    const rows: Array<Record<string, unknown>> = await this.dataSource.query(
      LAB_USAGE_SQL,
      [rooms],
    );
    return rows.map((r) => ({
      roomId: String(r.roomId),
      service: String(r.service),
      provider: String(r.provider),
      model: String(r.model),
      task: String(r.task),
      calls: Number(r.calls),
      promptTokens: Number(r.promptTokens),
      completionTokens: Number(r.completionTokens),
      totalTokens: Number(r.totalTokens),
      cachedTokens: Number(r.cachedTokens),
      audioMs: Number(r.audioMs),
      characters: Number(r.characters),
    }));
  }

  /**
   * The catalog as digests by roleplay id. `fresh` skips the cache (start and
   * release read it fresh). Null when the worker can't be read.
   */
  async digests(
    options: { fresh?: boolean } = {},
  ): Promise<Map<string, LabRoleplayDigest> | null> {
    if (!options.fresh) {
      try {
        const cached = await this.redis.get(LAB_CATALOG_CACHE_KEY);
        if (cached) {
          const list = JSON.parse(cached) as LabRoleplayDigest[];
          return new Map(list.map((d) => [d.id, d]));
        }
      } catch {
        // A cache miss or a bad entry: read the worker.
      }
    }
    try {
      const response = await this.ai.listRoleplayLabRoleplays();
      const roleplays = Array.isArray(response?.roleplays)
        ? response.roleplays
        : [];
      const extras = await this.extrasFor(roleplays);
      const list = roleplays.map((r) => digestOf(r, extras));
      await this.redis
        .set(
          LAB_CATALOG_CACHE_KEY,
          JSON.stringify(list),
          LAB_CATALOG_CACHE_TTL_S,
        )
        .catch(() => undefined);
      return new Map(list.map((d) => [d.id, d]));
    } catch (error) {
      this.logger.warn(
        `Roleplay Lab catalog unavailable for releases: ${(error as Error).message}`,
      );
      return null;
    }
  }

  /** Release rows by scenario id. */
  async releasesFor(
    scenarioIds: number[],
  ): Promise<Map<number, RoleplayLabRelease>> {
    if (!scenarioIds.length) return new Map();
    const rows = await this.releases.find({
      where: { scenarioId: In(scenarioIds) },
    });
    return new Map(rows.map((r) => [r.scenarioId, r]));
  }

  /**
   * Adds `labRoleplay` to each Lab entry of a learner list (and nothing to
   * the others). A withdrawn release, or a list the worker could not be read
   * for, never fails the list.
   */
  async decorate<
    T extends { id: number; engine?: ScenarioEngine | string | null },
  >(items: T[]): Promise<Array<T & { labRoleplay?: LabRoleplayListInfo }>> {
    const labIds = items
      .filter((i) => i.engine === ScenarioEngine.ROLEPLAY_LAB)
      .map((i) => i.id);
    if (!labIds.length) return items;
    const [releases, digests] = await Promise.all([
      this.releasesFor(labIds),
      this.digests(),
    ]);
    return items.map((item) => {
      if (item.engine !== ScenarioEngine.ROLEPLAY_LAB) return item;
      const release = releases.get(item.id);
      const digest =
        release && digests
          ? (digests.get(release.roleplayId) ?? null)
          : undefined;
      const state: LabPlayState =
        !release || release.status !== 'released'
          ? 'updating'
          : playStateOf(digests ? digest : undefined);
      return {
        ...item,
        labRoleplay: {
          code: release?.roleplayCode ?? null,
          playState: state,
          focusSkills: digest?.focusSkills ?? [],
        },
      };
    });
  }
}
