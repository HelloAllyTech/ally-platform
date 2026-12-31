import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { ReporterContextDto } from 'src/product-opportunities/dto/roadmap-opportunity.dto';
import { RoadmapOpportunityService } from 'src/product-opportunities/service/roadmap-opportunity.service';

/** What filing a bug from Home gives back: the report, its code, and whether Bug Hunter has it. */
export interface FiledBugReport {
  /** The Roadmap report's id (`roadmap_opportunities.id`); Bug Hunter's bug carries it. */
  id: string;
  /** Its code (`OPP-…`), for the reply line. */
  code: string | null;
  /** True when Bug Hunter's queue already has it; false means it is saved and retried. */
  queued: boolean;
}

/**
 * Chunk 10l: the front door's bug kind. A message read as "something's broken" is filed through
 * the SAME bug-reports service the admin sidebar's "Report a bug" posts to
 * (`RoadmapOpportunityService.createBugReport`, `POST /v1/product-roadmap/bug-reports`), with the
 * context the client collected the same way. It never becomes a Hub idea.
 */
export interface HubBugReportsPort {
  /** The Hub setting `composerReportsBugs` (off by default). */
  on(): Promise<boolean>;
  file(input: {
    userId: number;
    tenantId: string | null;
    words: string;
    context: ReporterContextDto | null;
  }): Promise<FiledBugReport>;
}

export const HUB_BUG_REPORTS = Symbol('HUB_BUG_REPORTS');

@Injectable()
export class HubBugReports implements HubBugReportsPort {
  constructor(
    private readonly db: DataSource,
    private readonly reports: RoadmapOpportunityService,
  ) {}

  async on(): Promise<boolean> {
    const rows = await this.db.query(
      `SELECT "composerReportsBugs" FROM "product_hub_settings" WHERE "id" = 1`,
    );
    return !!rows[0]?.composerReportsBugs;
  }

  async file(input: {
    userId: number;
    tenantId: string | null;
    words: string;
    context: ReporterContextDto | null;
  }): Promise<FiledBugReport> {
    const filed = await this.reports.createBugReport(
      input.userId,
      input.tenantId,
      {
        description: input.words,
        ...(input.context ? { context: input.context } : {}),
      },
    );
    return {
      id: filed.id,
      code: filed.code ?? null,
      queued: filed.queued,
    };
  }
}
