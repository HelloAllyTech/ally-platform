import { Module } from '@nestjs/common';
import { ProductPlanningModule } from 'src/product-planning/product-planning.module';
import { TypeOrmModule } from '@nestjs/typeorm';

import { RoadmapVotingAnalyticsRepository } from 'src/analytics/repository/roadmap-voting-analytics.repository';
import { RoadmapVotingAnalyticsService } from 'src/analytics/service/roadmap-voting-analytics.service';
import { AwsModule } from 'src/aws/aws.module';
import { ChangelogModule } from 'src/changelog/changelog.module';
import { GithubModule } from 'src/github/github.module';
import { LlmAgentModule } from 'src/llm-agent/llm-agent.module';
import { PromptModule } from 'src/prompt/prompt.module';
import { RoadmapPairsModule } from 'src/product-roadmap/roadmap-pairs.module';

import { ProductUpdatesController } from './controller/product-updates.controller';
import { ProductUpdateDigestRecipient } from './entity/product-update-digest-recipient.entity';
import { ProductUpdateSource } from './entity/product-update-source.entity';
import { ProductUpdate } from './entity/product-update.entity';
import { ProductUpdateDigestRecipientRepository } from './repository/product-update-digest-recipient.repository';
import { ProductUpdateSourceRepository } from './repository/product-update-source.repository';
import { ProductUpdateRepository } from './repository/product-update.repository';
import { ProductUpdateConsolidationService } from './service/product-update-consolidation.service';
import { ProductUpdateDigestService } from './service/product-update-digest.service';
import { ProductUpdateIngestService } from './service/product-update-ingest.service';
import { ProductUpdateRecipientsService } from './service/product-update-recipients.service';
import { ProductUpdateLivenessService } from './service/product-update-liveness.service';
import { ProductUpdatePipelineService } from './service/product-update-pipeline.service';
import { ProductUpdatesAiService } from './service/product-updates-ai.service';
import { ProductUpdatesSchedulerRegistrationService } from './service/product-updates-scheduler-registration.service';
import { ProductUpdatesService } from './service/product-updates.service';

/**
 * Feature-level product updates, built from `ally-changelog`'s per-merge
 * journal: one update per change a person would recognise, published to the
 * public changelog once live, and reported to the team in a daily email.
 *
 * AppConfigModule and RedisModule are global; everything else it reads is
 * imported here.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      ProductUpdate,
      ProductUpdateSource,
      ProductUpdateDigestRecipient,
    ]),
    ChangelogModule,
    GithubModule,
    PromptModule,
    LlmAgentModule,
    AwsModule,
    // The weekly "Your ideas this week" email reads the Roadmap through
    // RoadmapDigestFeedService. ProductPlanningModule depends on entities
    // only, so this closes no cycle.
    ProductPlanningModule,
    // The daily pairs in the same email (RoadmapPairService). Entities only, no cycle.
    RoadmapPairsModule,
  ],
  controllers: [ProductUpdatesController],
  providers: [
    ProductUpdateRepository,
    ProductUpdateSourceRepository,
    ProductUpdateDigestRecipientRepository,
    ProductUpdateRecipientsService,
    ProductUpdateIngestService,
    ProductUpdatesAiService,
    ProductUpdateConsolidationService,
    ProductUpdateLivenessService,
    ProductUpdateDigestService,
    ProductUpdatePipelineService,
    ProductUpdatesService,
    ProductUpdatesSchedulerRegistrationService,
    // The digest's "Roadmap votes" section. Provided here rather than by
    // importing AnalyticsModule: both only need the DataSource, and the
    // analytics module is far too large to pull in for one query.
    RoadmapVotingAnalyticsService,
    RoadmapVotingAnalyticsRepository,
  ],
})
export class ProductUpdatesModule {}
