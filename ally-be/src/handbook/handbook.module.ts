import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LlmUsageModule } from 'src/analytics/llm-usage.module';
import { AwsModule } from 'src/aws/aws.module';
import { LlmAgentModule } from 'src/llm-agent/llm-agent.module';
import { HandbookAdminController } from './controller/handbook-admin.controller';
import { HandbookJob } from './entity/handbook-job.entity';
import { HandbookNote } from './entity/handbook-note.entity';
import { HandbookSource } from './entity/handbook-source.entity';
import { Handbook } from './entity/handbook.entity';
import { HandbookDistilService } from './service/handbook-distil.service';
import { HandbookEmbeddingService } from './service/handbook-embedding.service';
import { HandbookIngestService } from './service/handbook-ingest.service';
import { HandbookQueueService } from './service/handbook-queue.service';
import { HandbookSourceService } from './service/handbook-source.service';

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
    ]),
    // LlmCompletionService, the provider-agnostic call that records token counts only.
    LlmAgentModule,
    LlmUsageModule,
    // S3Service.
    AwsModule,
  ],
  controllers: [HandbookAdminController],
  providers: [
    HandbookEmbeddingService,
    HandbookDistilService,
    HandbookIngestService,
    HandbookQueueService,
    HandbookSourceService,
  ],
  exports: [TypeOrmModule],
})
export class HandbookModule {}
