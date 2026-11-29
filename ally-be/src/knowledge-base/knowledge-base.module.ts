import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AiModule } from '../ai/ai.module';
import { AwsModule } from '../aws/aws.module';
import { Tenant } from '../tenant/entity/tenant.entity';
import {
  KbIngestConsumer,
  KbIngestDlqConsumer,
} from './consumer/kb-ingest.consumer';
import { KnowledgeBaseController } from './controller/knowledge-base.controller';
import { KbDocumentChunk } from './entity/kb-document-chunk.entity';
import { KbDocumentTenant } from './entity/kb-document-tenant.entity';
import { KbDocument } from './entity/kb-document.entity';
import { KbRetrievalPassage } from './entity/kb-retrieval-passage.entity';
import { KbRetrievalJudgment } from './entity/kb-retrieval-judgment.entity';
import { KbRetrievalPassageJudgment } from './entity/kb-retrieval-passage-judgment.entity';
import { KbRetrieval } from './entity/kb-retrieval.entity';
import { KbIngestProducer } from './producer/kb-ingest.producer';
import { KbDocumentChunkRepository } from './repository/kb-document-chunk.repository';
import { KbDocumentTenantRepository } from './repository/kb-document-tenant.repository';
import { KbDocumentRepository } from './repository/kb-document.repository';
import { KbRetrievalRepository } from './repository/kb-retrieval.repository';
import { KbIngestService } from './service/kb-ingest.service';
import { KnowledgeBaseService } from './service/knowledge-base.service';
import { LlmAgentModule } from '../llm-agent/llm-agent.module';
import { KnowledgeReviewService } from './privacy/knowledge-review.service';
import { KbChapter } from './entity/kb-chapter.entity';
import { KbChangeEvent } from './entity/kb-change-event.entity';
import { KbChapteringService } from './book/kb-chaptering.service';
import { KbChangeLogService } from './book/kb-change-log.service';
import { KbBookService } from './book/kb-book.service';
import { PromptModule } from '../prompt/prompt.module';
import { KbBookMigrationController } from './controller/kb-book-migration.controller';
import { KbBookMigrationService } from './book/kb-book-migration.service';
import { KbBookMigration } from './entity/kb-book-migration.entity';
import { KbBookRegroup } from './entity/kb-book-regroup.entity';
import { KbBookRegroupService } from './book/kb-book-regroup.service';
import { KbBookPurgeService } from './book/kb-book-purge.service';
import { KbBookPurgeController } from './controller/kb-book-purge.controller';

/**
 * The knowledge corpora — the WhatsApp Q&A bot's, and the character library's.
 *
 * One pipeline; a consumer declares its `corpus` and that resolves to its own Weaviate
 * collection. Postgres here is the system of record and every vector index is derived from it.
 *
 * Exports the two services so the whatsapp and scenario-character modules can retrieve and
 * resolve citations without reaching into these repositories directly.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      KbDocument,
      KbDocumentChunk,
      KbRetrieval,
      KbRetrievalPassage,
      KbRetrievalJudgment,
      KbRetrievalPassageJudgment,
      KbDocumentTenant,
      // Assistant book (P2).
      KbChapter,
      KbChangeEvent,
      KbBookMigration,
      // Assistant book (P9): live regroups.
      KbBookRegroup,
      // Registered for one existence check when a document is targeted at organisations —
      // cheaper than importing the tenant module, which would couple two modules that
      // otherwise share nothing.
      Tenant,
    ]),
    AwsModule,
    AiModule,
    // Stage 5: the personal-data names scan.
    LlmAgentModule,
    // Assistant book (P2): the chaptering prompt from the Skills Store.
    PromptModule,
  ],
  // Assistant book (P7): the staff-only one-off migration routes.
  // Assistant book (P9): the staff-only purge of retired knowledge.
  controllers: [
    KnowledgeBaseController,
    KbBookMigrationController,
    KbBookPurgeController,
  ],
  providers: [
    KbDocumentRepository,
    KbDocumentChunkRepository,
    KbRetrievalRepository,
    KbDocumentTenantRepository,
    KbIngestProducer,
    KbIngestService,
    KnowledgeBaseService,
    KbIngestConsumer,
    KbIngestDlqConsumer,
    KnowledgeReviewService,
    KbChapteringService,
    KbChangeLogService,
    KbBookService,
    KbBookMigrationService,
    KbBookRegroupService,
    KbBookPurgeService,
  ],
  // KbIngestService: onboarding (chunk 20a) reads an upload's pages for "What we learned".
  exports: [
    KnowledgeBaseService,
    KbDocumentChunkRepository,
    KbIngestService,
    // Stage 5: the owner's approve/exclude endpoints on a chatbot.
    KnowledgeReviewService,
    KbIngestProducer,
    // Assistant book (P2): the chatbot module's knowledge-book routes.
    KbBookService,
    // Assistant book (P9): the Reorganise routes and the book's edit lock.
    KbBookRegroupService,
  ],
})
export class KnowledgeBaseModule {}
