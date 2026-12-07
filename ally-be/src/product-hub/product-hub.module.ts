import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LlmModule } from 'src/llm/llm.module';
import { LlmAgentModule } from 'src/llm-agent/llm-agent.module';
import { PromptModule } from 'src/prompt/prompt.module';
import { ProductHubOldRoadmapController } from './controller/product-hub-old-roadmap.controller';
import { ProductHubSettingsController } from './controller/product-hub-settings.controller';
import { PRODUCT_HUB_ENTITIES } from './entity';
import { OldRoadmapRunService } from './old-roadmap/old-roadmap-run.service';
import { OldRoadmapGrader } from './old-roadmap/old-roadmap.grader';
import { OldRoadmapReader } from './old-roadmap/old-roadmap.reader';
import { ProductHubAccessService } from './service/product-hub-access.service';
import { ProductHubSettingsService } from './service/product-hub-settings.service';

/**
 * The Product Hub (docs/product-hub/plan.md): the Roadmap's successor, behind the Dark
 * PRODUCT_HUB toggle. Chunk 01: the Settings model and API. Chunk 03: the Old Roadmap dry run,
 * which reads the old Roadmap and writes only its own `product_hub_assessment_*` tables.
 * FeatureToggleService comes from the global authorization module.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature(PRODUCT_HUB_ENTITIES),
    LlmModule,
    LlmAgentModule,
    PromptModule,
  ],
  controllers: [ProductHubSettingsController, ProductHubOldRoadmapController],
  providers: [
    ProductHubAccessService,
    ProductHubSettingsService,
    OldRoadmapReader,
    OldRoadmapGrader,
    OldRoadmapRunService,
  ],
  exports: [ProductHubSettingsService, ProductHubAccessService],
})
export class ProductHubModule {}
