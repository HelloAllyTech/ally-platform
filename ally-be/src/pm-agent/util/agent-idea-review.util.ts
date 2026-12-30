import type { ModuleRef } from '@nestjs/core';
import type { DataSource } from 'typeorm';
import { RoadmapNotificationKind } from 'src/product-planning/enum/product-planning.enum';
import {
  RoadmapOpportunitySource,
  RoadmapReviewState,
} from 'src/product-opportunities/enum/roadmap-opportunity.enum';

/**
 * Every non-draft door lands an idea in review (US-11): `reviewState = 'pending'` (shown as
 * Drafted, awaiting an Owner's review), the filing admin recorded as `acceptedBy` (so they are
 * not read as its author), and the Owners told with the same SUBMITTED notice a person's
 * submit sends. Shared by the PM Agent's filing and the Debrief PM agent's hand-offs.
 *
 * Services are resolved lazily through ModuleRef (strict: false) because neither caller's
 * module imports the roadmap's notification graph. No actor is named on the notice, so an
 * Owner who accepted the card or approved the hand-off is told too. Never throws once the idea
 * exists: a notice must not undo a committed filing.
 */
export async function landAgentIdeaInReview(
  deps: { moduleRef: ModuleRef; dataSource: DataSource },
  input: {
    itemId: string;
    code: string;
    description: string;
    source: RoadmapOpportunitySource;
    acceptedBy: number;
  },
): Promise<void> {
  await deps.dataSource.query(
    `UPDATE "roadmap_opportunities"
        SET "reviewState" = $2, "acceptedBy" = $3, "updatedAt" = now()
      WHERE id = $1`,
    [input.itemId, RoadmapReviewState.PENDING, input.acceptedBy],
  );
  try {
    const { RoadmapInboxService } =
      await import('../../product-planning/service/roadmap-inbox.service');
    await deps.moduleRef.get(RoadmapInboxService, { strict: false }).deliver({
      kind: RoadmapNotificationKind.SUBMITTED,
      itemId: input.itemId,
      payload: {
        code: input.code,
        title: input.description.split(/\n/)[0].slice(0, 120),
        source: input.source,
      },
    });
  } catch {
    // Best effort.
  }
}
