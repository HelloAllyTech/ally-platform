import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { ShownStage } from 'src/product-planning/util/plan-stage.util';
import { RoadmapAiService } from '../service/roadmap-ai.service';
import { RoadmapItemReadService } from './roadmap-item-read.service';

/** Similar ideas shown at once (§4.2). */
const SIMILAR_MAX = 2;

export interface SimilarIdea {
  code: string;
  title: string;
  shownStage: ShownStage;
  votes: number;
  reason: string;
}

/** Ideas that look like duplicates of a text: triage, Start planning's hand-off and old drafts. */
@Injectable()
export class RoadmapSimilarIdeasService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly roadmapAi: RoadmapAiService,
    private readonly reader: RoadmapItemReadService,
  ) {}

  /** Duplicates of a text, as queue rows. */
  async similarTo(
    userId: number,
    text: string,
    productGoal: string | undefined,
    excludeId: string | null,
  ): Promise<{ matches: SimilarIdea[] }> {
    const found = await this.roadmapAi.findDuplicates(text, productGoal);
    const matches = (found?.matches ?? []).filter((m) => m.id !== excludeId);
    const rows = await this.reader.rowsFor(
      userId,
      matches.map((m) => m.id),
    );
    const reasons = new Map(matches.map((m) => [m.id, m.reason]));
    const idByCode = await this.codesOf(matches.map((m) => m.id));
    return {
      matches: rows.slice(0, SIMILAR_MAX).map((row) => ({
        code: row.code,
        title: row.title,
        shownStage: row.shownStage,
        votes: row.votes,
        reason: reasons.get(idByCode.get(row.code) ?? '') ?? '',
      })),
    };
  }

  private async codesOf(ids: string[]): Promise<Map<string, string>> {
    if (!ids.length) return new Map();
    const rows: { id: string; code: string }[] = await this.dataSource.query(
      `SELECT id, code FROM "roadmap_opportunities" WHERE id = ANY($1)`,
      [ids],
    );
    return new Map(rows.map((r) => [r.code, r.id]));
  }
}
