import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { LoggerService } from 'src/logger/logger.service';
import { scheduledTaskRegistry } from 'src/scheduler/registry/scheduled-task.registry';
import { ManualPage } from '../entity/manual-page.entity';
import { ManualSyncEvent } from '../entity/manual-sync-event.entity';
import { mapImpact } from '../util/manual-impact.util';
import { ManualSyncGithubService } from './manual-sync-github.service';

export const MANUAL_IMPACT_TASK = 'product-manual-sync-impact';
const BATCH = 10;

/**
 * Chunk S2, observe only, no model: for each queued commit, list the files it changed and work out which
 * pages' anchors it touched and which user-facing files no page covers. Writes paths and slugs onto the
 * event; changes no page and no event status.
 */
@Injectable()
export class ManualImpactService implements OnModuleInit {
  private readonly logger = LoggerService.getInstance(ManualImpactService.name);
  private running = false;

  constructor(
    @InjectRepository(ManualSyncEvent)
    private readonly events: Repository<ManualSyncEvent>,
    @InjectRepository(ManualPage)
    private readonly pages: Repository<ManualPage>,
    private readonly github: ManualSyncGithubService,
  ) {}

  onModuleInit(): void {
    scheduledTaskRegistry.register('5min', MANUAL_IMPACT_TASK, () =>
      this.runSafely(),
    );
  }

  async runSafely(): Promise<void> {
    try {
      await this.analysePending();
    } catch (error) {
      this.logger.error(
        `[PRODUCT_MANUAL_SYNC] impact analysis failed: ${(error as Error)?.message}`,
      );
    }
  }

  /** Analyse up to a batch of commits not yet analysed. Returns how many were. A GitHub error leaves that commit for the next tick. */
  async analysePending(): Promise<number> {
    if (this.running || !this.github.configured) return 0;
    this.running = true;
    try {
      const pending = await this.events.find({
        where: { impactAt: IsNull() },
        order: { createdAt: 'ASC' },
        take: BATCH,
      });
      if (!pending.length) return 0;
      const pages = await this.pages
        .createQueryBuilder('p')
        .select(['p.slug', 'p.codeAnchors', 'p.surfaces'])
        .where('p.deleted_at IS NULL')
        .andWhere("p.kind = 'page'")
        .getMany();
      let done = 0;
      for (const event of pending) {
        try {
          const files = await this.github.commitFiles(event.sha);
          const impact = mapImpact(files, pages);
          await this.events.update(event.id, {
            files,
            affectedPages: impact.affected,
            gapFiles: impact.gaps,
            impactAt: new Date(),
          });
          done += 1;
        } catch (error) {
          this.logger.warn(
            `[PRODUCT_MANUAL_SYNC] files of ${event.sha.slice(0, 12)} unavailable: ${(error as Error)?.message}`,
          );
        }
      }
      return done;
    } finally {
      this.running = false;
    }
  }
}
