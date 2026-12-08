import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LlmUsageModule } from 'src/analytics/llm-usage.module';
import { LlmModule } from 'src/llm/llm.module';
import { LlmAgentModule } from 'src/llm-agent/llm-agent.module';
import { PromptModule } from 'src/prompt/prompt.module';
import { RoadmapIdeaTranscriptionService } from 'src/product-roadmap/service/roadmap-idea-transcription.service';
import { CaptureDictationService } from './capture/capture-dictation.service';
import { CaptureService } from './capture/capture.service';
import { CAPTURE_STORE, CaptureStore } from './capture/capture.store';
import {
  CAPTURE_UNDERSTANDER,
  CaptureUnderstander,
} from './capture/capture.understander';
import { ProductHubIdeasController } from './controller/product-hub-ideas.controller';
import { ProductHubPiecesController } from './controller/product-hub-pieces.controller';
import { ProductHubOldRoadmapController } from './controller/product-hub-old-roadmap.controller';
import { ProductHubSettingsController } from './controller/product-hub-settings.controller';
import { PRODUCT_HUB_ENTITIES } from './entity';
import { OldRoadmapRunService } from './old-roadmap/old-roadmap-run.service';
import { OldRoadmapGrader } from './old-roadmap/old-roadmap.grader';
import { OldRoadmapReader } from './old-roadmap/old-roadmap.reader';
import {
  PIECE_GRADING_JUDGE,
  UnavailableGradingJudge,
} from './pieces/piece-grading.judge';
import { PieceStateService } from './pieces/piece-state.service';
import { PIECE_STORE, PieceStore } from './pieces/pieces.store';
import { ProductHubAccessService } from './service/product-hub-access.service';
import { ProductHubSettingsService } from './service/product-hub-settings.service';

/**
 * The Product Hub (docs/product-hub/plan.md): the Roadmap's successor, behind the Dark
 * PRODUCT_HUB toggle. Chunk 01: the Settings model and API. Chunk 03: the Old Roadmap dry run,
 * which reads the old Roadmap and writes only its own `product_hub_assessment_*` tables.
 * Chunk 04: ideas, notes and capture on Home (`product_hub_ideas`, `_idea_links`).
 * Chunk 05: piece state and locking (`product_hub_idea_pieces`, `_criterion_evidence`,
 * `_piece_events`).
 * FeatureToggleService comes from the global authorization module.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature(PRODUCT_HUB_ENTITIES),
    LlmModule,
    LlmAgentModule,
    PromptModule,
    LlmUsageModule,
  ],
  controllers: [
    ProductHubSettingsController,
    ProductHubOldRoadmapController,
    ProductHubIdeasController,
    ProductHubPiecesController,
  ],
  providers: [
    ProductHubAccessService,
    ProductHubSettingsService,
    OldRoadmapReader,
    OldRoadmapGrader,
    OldRoadmapRunService,
    // Chunk 04: capture. The transcriber is the Roadmap mic's own class (stateless; needs only
    // AppConfigService), provided here rather than importing the whole Roadmap module.
    RoadmapIdeaTranscriptionService,
    { provide: CAPTURE_STORE, useClass: CaptureStore },
    { provide: CAPTURE_UNDERSTANDER, useClass: CaptureUnderstander },
    CaptureService,
    CaptureDictationService,
    // Chunk 05: piece state and locking. The grading judge arrives with Strategy port chunk 16;
    // until then the seat is bound to one that refuses, and no route calls it.
    { provide: PIECE_STORE, useClass: PieceStore },
    { provide: PIECE_GRADING_JUDGE, useClass: UnavailableGradingJudge },
    PieceStateService,
  ],
  exports: [ProductHubSettingsService, ProductHubAccessService],
})
export class ProductHubModule {}
