import { Injectable } from '@nestjs/common';
import { DataSource, IsNull, Not } from 'typeorm';

import { BuilderSettings } from 'src/builder/entity/builder-settings.entity';

import {
  ReleaseWindow,
  normaliseHeldPaths,
  normaliseReleaseWindow,
} from '../util/release-policy.util';

/** What the auto-release policy reads from settings. */
export interface ReleasePolicySettings {
  /** Held-path globs: the Owner's list, or the §5.5 defaults when it is empty. */
  heldPaths: string[];
  /** Null is any time. */
  releaseWindow: ReleaseWindow | null;
  autoReleaseEnabled: boolean;
  autoReleasePolicyLive: boolean;
  autoReleasePausedAt: Date | null;
  autoReleasePausedReason: string | null;
}

/**
 * The settings the policy reads (`autoReleaseHeldPaths`, `releaseWindow` and
 * the auto-release switches). Reads the Builder settings row as raw SQL
 * (`SELECT *`): a missing column or row is simply absent, and absent means the
 * §5.5 default — default held paths, any time.
 *
 * The breaker's own state (`autoReleasePausedAt`, `autoReleasePausedReason`)
 * and `autoReleasePolicyLive` are P5's columns (migration 1983500000000).
 */
@Injectable()
export class ReleasePolicySettingsService {
  constructor(private readonly dataSource: DataSource) {}

  async get(): Promise<ReleasePolicySettings> {
    const rows: Record<string, unknown>[] = await this.dataSource.query(
      `SELECT * FROM "builder_settings" ORDER BY "createdAt" ASC LIMIT 1`,
    );
    const row = rows?.[0] ?? {};
    const pausedAt = row.autoReleasePausedAt
      ? new Date(row.autoReleasePausedAt as string)
      : null;
    return {
      heldPaths: normaliseHeldPaths(row.autoReleaseHeldPaths),
      releaseWindow: normaliseReleaseWindow(row.releaseWindow),
      autoReleaseEnabled: row.autoReleaseEnabled === true,
      autoReleasePolicyLive: row.autoReleasePolicyLive === true,
      autoReleasePausedAt:
        pausedAt && !Number.isNaN(pausedAt.getTime()) ? pausedAt : null,
      autoReleasePausedReason:
        typeof row.autoReleasePausedReason === 'string'
          ? row.autoReleasePausedReason
          : null,
    };
  }

  /**
   * Open the breaker. Conditional on it being closed, so two replicas (or two
   * passes) tripping together pause once and notify once. True when this call
   * opened it.
   */
  async pause(reason: string, at = new Date()): Promise<boolean> {
    const result = await this.dataSource
      .getRepository(BuilderSettings)
      .createQueryBuilder()
      .update()
      .set({
        autoReleasePausedAt: at,
        autoReleasePausedReason: reason.slice(0, 500),
      })
      .where({ autoReleasePausedAt: IsNull() })
      .execute();
    return (result.affected ?? 0) > 0;
  }

  /** Close the breaker. Returns when it had been opened, or null if it was not open. */
  async resume(): Promise<Date | null> {
    const { autoReleasePausedAt } = await this.get();
    if (!autoReleasePausedAt) return null;
    await this.dataSource
      .getRepository(BuilderSettings)
      .createQueryBuilder()
      .update()
      .set({ autoReleasePausedAt: null, autoReleasePausedReason: null })
      .where({ autoReleasePausedAt: Not(IsNull()) })
      .execute();
    return autoReleasePausedAt;
  }
}
