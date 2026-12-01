import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LlmUsageModule } from 'src/analytics/llm-usage.module';
import { AwsModule } from 'src/aws/aws.module';
import { LlmAgentModule } from 'src/llm-agent/llm-agent.module';
import { HandbookAdminController } from './controller/handbook-admin.controller';
import { HandbookFlagsAdminController } from './controller/handbook-flags-admin.controller';
import { HandbookPublicController } from './controller/handbook-public.controller';
import { HandbookReaderController } from './controller/handbook-reader.controller';
import { HandbookGenerationController } from './controller/handbook-generation.controller';
import { HandbookJob } from './entity/handbook-job.entity';
import { HandbookChapterVersion } from './entity/handbook-chapter-version.entity';
import { HandbookFeedback } from './entity/handbook-feedback.entity';
import { HandbookNodeNote } from './entity/handbook-node-note.entity';
import { HandbookNode } from './entity/handbook-node.entity';
import { HandbookRun } from './entity/handbook-run.entity';
import { HandbookReaderBookmark } from './entity/handbook-reader-bookmark.entity';
import { HandbookReaderNote } from './entity/handbook-reader-note.entity';
import { HandbookReaderProgress } from './entity/handbook-reader-progress.entity';
import { HandbookReaderState } from './entity/handbook-reader-state.entity';
import { HandbookSlugRedirect } from './entity/handbook-slug-redirect.entity';
import { HandbookVersionNode } from './entity/handbook-version-node.entity';
import { HandbookVersion } from './entity/handbook-version.entity';
import { HandbookNote } from './entity/handbook-note.entity';
import { HandbookSource } from './entity/handbook-source.entity';
import { Handbook } from './entity/handbook.entity';
import { HandbookFlagsService } from './service/handbook-flags.service';
import { HandbookPublicStoreService } from './service/handbook-public-store.service';
import { HandbookPublicService } from './service/handbook-public.service';
import { HandbookReaderService } from './service/handbook-reader.service';
import { HandbookReaderStoreService } from './service/handbook-reader-store.service';
import { HandbookDistilService } from './service/handbook-distil.service';
import { HandbookEmbeddingService } from './service/handbook-embedding.service';
import { HandbookIngestService } from './service/handbook-ingest.service';
import { HandbookQueueService } from './service/handbook-queue.service';
import { HandbookSourceService } from './service/handbook-source.service';
import { HandbookBookService } from './service/handbook-book.service';
import { HandbookModelService } from './service/handbook-model.service';
import { HandbookOutlineService } from './service/handbook-outline.service';
import { HandbookRestructureService } from './service/handbook-restructure.service';
import { HandbookRunService } from './service/handbook-run.service';
import { HandbookTreeService } from './service/handbook-tree.service';
import { HandbookVersionService } from './service/handbook-version.service';
import { HandbookWriterService } from './service/handbook-writer.service';

/**
 * Handbook (plans/book-ai): staff add documents, the system keeps only paraphrased key points and a
 * public handbook is written from them. This is the P1 half: documents, the durable queue,
 * distillation. Dark: every route needs the `handbook` feature toggle, which nobody holds yet.
 *
 * Confidentiality is a design rule of this module, not a setting: no filename, embedded title,
 * file or original text is stored, logged or returned (see `HandbookIngestService`).
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Handbook,
      HandbookSource,
      HandbookNote,
      HandbookJob,
      HandbookNode,
      HandbookNodeNote,
      HandbookChapterVersion,
      HandbookVersion,
      HandbookVersionNode,
      HandbookRun,
      HandbookSlugRedirect,
      HandbookFeedback,
      HandbookReaderState,
      HandbookReaderProgress,
      HandbookReaderBookmark,
      HandbookReaderNote,
    ]),
    // LlmCompletionService, the provider-agnostic call that records token counts only.
    LlmAgentModule,
    LlmUsageModule,
    // S3Service.
    AwsModule,
  ],
  controllers: [
    HandbookAdminController,
    HandbookGenerationController,
    HandbookFlagsAdminController,
    HandbookPublicController,
    HandbookReaderController,
  ],
  providers: [
    HandbookEmbeddingService,
    HandbookDistilService,
    HandbookIngestService,
    HandbookQueueService,
    HandbookSourceService,
    HandbookPublicStoreService,
    HandbookPublicService,
    HandbookFlagsService,
    // Signed-in reader sync (P5).
    HandbookReaderStoreService,
    HandbookReaderService,
    // Generation engine (P2).
    HandbookTreeService,
    HandbookModelService,
    HandbookOutlineService,
    HandbookRestructureService,
    HandbookWriterService,
    HandbookVersionService,
    HandbookRunService,
    HandbookBookService,
  ],
  exports: [TypeOrmModule],
})
export class HandbookModule {}
