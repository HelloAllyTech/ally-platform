import { Inject, Injectable, forwardRef } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { AiService } from 'src/ai/service/ai.service';
import { LoggerService } from 'src/logger/logger.service';
import { RedisService } from 'src/redis/service/redis.service';
import { ScenarioEngine } from 'src/learn/enum/scenario-engine.enum';
import type { RoleplayLabRoleplay } from 'src/roleplay-lab/type/roleplay-lab.types';
import { RoleplayLabRelease } from '../entity/roleplay-lab-release.entity';
import {
  LabPlayState,
  LabRoleplayDigest,
  LabRoleplayListInfo,
} from '../type/roleplay-lab-release.types';
import { releaseGate } from './release-gate';

/** How long the catalog digest is kept: a deploy is noticed within a minute. */
export const LAB_CATALOG_CACHE_TTL_S = 60;
export const LAB_CATALOG_CACHE_KEY = 'roleplay-lab:release:catalog:v2';

/** Only what the release and counselors need of a catalog entry. */
export function digestOf(roleplay: RoleplayLabRoleplay): LabRoleplayDigest {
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
    gate: releaseGate(roleplay),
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
 * worker's catalog (cached for a minute, as digests) and the release rows.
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
  ) {}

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
      const list = roleplays.map(digestOf);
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
