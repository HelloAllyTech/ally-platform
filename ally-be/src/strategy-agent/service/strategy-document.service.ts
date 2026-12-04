import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { renderStrategyMarkdown } from '../engine/strategy-render';
import { StrategyDocumentVersion } from '../entity/strategy-document-version.entity';
import type {
  StrategyChangeNote,
  StrategyModelSnapshot,
} from '../type/strategy-agent.type';
import { StrategyEventsService } from './strategy-events.service';

/** Published versions of the strategy document (spec §11). */
@Injectable()
export class StrategyDocumentService {
  constructor(
    @InjectRepository(StrategyDocumentVersion)
    private readonly versions: Repository<StrategyDocumentVersion>,
    private readonly events: StrategyEventsService,
  ) {}

  async latest(): Promise<StrategyDocumentVersion | null> {
    const [row] = await this.versions.find({
      order: { version: 'DESC' },
      take: 1,
    });
    return row ?? null;
  }

  async get(version: number): Promise<StrategyDocumentVersion | null> {
    return this.versions.findOne({ where: { version } });
  }

  async list(
    limit = 50,
  ): Promise<
    Array<
      Pick<
        StrategyDocumentVersion,
        'version' | 'score' | 'changeSummary' | 'createdAt'
      >
    >
  > {
    return this.versions.find({
      select: ['version', 'score', 'changeSummary', 'createdAt'],
      order: { version: 'DESC' },
      take: Math.min(200, Math.max(1, limit)),
    });
  }

  /**
   * Publish a new version. The version number is the next integer; a racing publish that loses
   * the unique index retries once with the next number.
   */
  async publish(input: {
    model: StrategyModelSnapshot;
    score: number | null;
    changeSummary: StrategyChangeNote[];
    runId?: string | null;
  }): Promise<StrategyDocumentVersion> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const current = await this.latest();
      const version = (current?.version ?? -1) + 1;
      try {
        const saved = await this.versions.save(
          this.versions.create({
            version,
            model: input.model,
            markdown: renderStrategyMarkdown(input.model),
            score:
              input.score === null || input.score === undefined
                ? null
                : Math.max(0, Math.min(100, Math.round(input.score))),
            changeSummary: input.changeSummary.slice(0, 60),
            runId: input.runId ?? null,
          }),
        );
        this.events.emit({ type: 'document.updated', version: saved.version });
        return saved;
      } catch (error) {
        if (attempt === 1) throw error;
      }
    }
    throw new Error('Could not publish a strategy version.');
  }
}
