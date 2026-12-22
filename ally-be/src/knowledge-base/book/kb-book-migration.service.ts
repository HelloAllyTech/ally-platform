import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  assertConfirmed,
  ConfirmFields,
  confirmPlan,
} from 'src/common/confirmed-action/confirmed-action';
import { DataSource } from 'typeorm';
import { AiService } from 'src/ai/service/ai.service';
import { LoggerService } from 'src/logger/logger.service';
import { ChangeOrigin } from 'src/assistant-copilot/enum/assistant-copilot.enum';
import {
  KbBookMigration,
  KbBookMigrationDocument,
} from '../entity/kb-book-migration.entity';
import { KB_CHUNK_PROFILES } from '../constants/knowledge-base.constants';
import { KbCorpus, KbDocumentSourceType } from '../enum/knowledge-base.enum';
import { extractDocument } from '../extractor';
import { KbIngestService } from '../service/kb-ingest.service';
import { chunkDocument } from '../util/chunker';
import {
  DocumentSizing,
  MigrationCandidate,
  PassageTokens,
  SIZING_ASSUMPTIONS,
  SKIP_LABEL,
  ZERO_SIZING,
  addSizing,
  mapAfter,
  estimateCost,
  sizeDocument,
  skipReason,
} from './book-migration-plan';
import { KbChangeLogService } from './kb-change-log.service';
import { seedDecisionNotes } from './seed-decision-notes';
import { notWaitingPassages } from './waiting-passages';

/**
 * The rows of a write with RETURNING. TypeORM's `query` gives `[rows, affected]` for an UPDATE on
 * Postgres but plain rows for an INSERT, so read both shapes.
 */
function returned(result: unknown): Array<Record<string, unknown>> {
  if (
    Array.isArray(result) &&
    result.length === 2 &&
    Array.isArray(result[0]) &&
    typeof result[1] === 'number'
  ) {
    return result[0] as Array<Record<string, unknown>>;
  }
  return Array.isArray(result)
    ? (result as Array<Record<string, unknown>>)
    : [];
}

/**
 * A run whose heartbeat is older than this is taken to be dead, and may be taken over. The same
 * goes for a row still "queued" this long after it was last touched: the queue lives in the
 * process, so a restart (a deploy) strands whatever was waiting in it. Taking a queued row twice
 * is harmless, because `runOne` only claims a row that is still queued.
 */
const STALE_MINUTES = 10;

export interface MigrationSelection {
  chatbotIds?: string[];
  /** Every assistant not on the book yet. Required when no ids are given, so "all" is said. */
  all?: boolean;
  /** Live assistants are left out unless this is set (their answers may shift a little). */
  includeLive?: boolean;
}

interface BotRow {
  id: string;
  name: string;
  status: string;
  knowledge_book: boolean;
  migration_state: string | null;
}

/**
 * The one-off job that moves existing assistants onto the knowledge book (plan P7, story X1): at
 * Ally's cost, triggered by staff, one assistant at a time, a document at a time.
 *
 * For each assistant: size it (from its current passages) or dry-run it (cut again in memory: the
 * exact passages, no writes, no model). A run then STAGES every document it owns as a new book
 * version beside the one that answers today (`KbIngestService.stageBookVersion`: chaptered,
 * embedded with the chapter title, Weaviate `state = staged`), and only when every one is staged
 * does it cut over: per document, the old version is retired and the book version made live in
 * Weaviate, then the assistant's `knowledge_book` flag goes on. Until that moment customers see
 * nothing change, and a failed document leaves the assistant exactly as it was.
 *
 * Idempotent (a migrated assistant is not run again) and resumable (a document already staged is
 * not read again; a half-staged one indexes only what is missing; a half-finished cutover
 * continues). The rollback retires the book version, brings the old one back, archives the
 * chapters the job made and turns the flag off; the old rows and vectors are kept until P9's purge
 * exists, which is what makes it possible.
 *
 * Never charged to the assistant: staging runs as Ally's cost (`allyPaidKind`) and never asks the
 * credits gate. Never reads a document held for its privacy review, a shared one, or one typed by
 * hand. Decision notes are seeded from the configuration (`seed-decision-notes.ts`).
 */
@Injectable()
export class KbBookMigrationService {
  private readonly logger = LoggerService.getInstance(
    KbBookMigrationService.name,
  );

  constructor(
    private readonly dataSource: DataSource,
    private readonly ingest: KbIngestService,
    private readonly aiService: AiService,
    private readonly changeLog: KbChangeLogService,
  ) {}

  // ── Sizing and dry run ──

  /**
   * What the job would do and cost, per assistant and in total. `exact` (the dry run) cuts every
   * document again in memory, as the run will, instead of counting today's passages. Read only.
   */
  async plan(selection: MigrationSelection, exact = false) {
    const bots = await this.select(selection);
    const assistants = [];
    let total: DocumentSizing = ZERO_SIZING;
    let documents = 0;
    let vectorsToRetire = 0;
    for (const bot of bots) {
      const p = await this.planOne(bot, exact);
      assistants.push(p);
      if (p.eligible) {
        total = addSizing(total, p.sizing);
        documents += p.documents.length;
        vectorsToRetire += p.vectorsToRetire;
      }
    }
    const [weaviate] = (await this.dataSource.query(
      `SELECT count(*)::int AS chunks,
              count(*) FILTER (WHERE c.upload_status = 'success')::int AS indexed
         FROM kb_document_chunks c
         JOIN kb_documents d ON d.id = c.document_id
        WHERE d.corpus = $1 AND d.archived_at IS NULL`,
      [KbCorpus.WHATSAPP_QA],
    )) as Array<{ chunks: number; indexed: number }>;
    return {
      exact,
      // FX17 A: the run reaches the selected bots not on the book yet; it repeats this.
      confirm: confirmPlan(
        'book.migrate',
        migrationScope(bots),
        bots.filter(notOnBook).length,
      ),
      assumptions: SIZING_ASSUMPTIONS,
      totals: {
        assistants: assistants.filter((a) => a.eligible).length,
        documents,
        ...total,
        cost: estimateCost(total),
        /** Weaviate objects the run writes (one per passage) and retires (kept until P9's purge). */
        vectorsToWrite: total.passages,
        vectorsToRetire,
      },
      /**
       * The knowledge collection today, from Postgres: every indexed passage is one Weaviate
       * object, and ally-ai migration 011 sets `state = live` on each one that has none.
       */
      weaviate011Backfill: { indexedPassages: weaviate?.indexed ?? 0 },
      assistants,
    };
  }

  private async planOne(bot: BotRow, exact: boolean) {
    const base = {
      chatbotId: bot.id,
      name: bot.name,
      status: bot.status,
      migration: bot.migration_state,
    };
    const docs = await this.candidates(bot.id);
    const skipped = docs
      .map((d) => ({ d, reason: skipReason(d, bot.id) }))
      .filter((x) => x.reason)
      .map((x) => ({
        documentId: x.d.id,
        title: x.d.title,
        reason: SKIP_LABEL[x.reason!],
      }));
    const inScope = docs.filter((d) => !skipReason(d, bot.id));
    let sizing: DocumentSizing = ZERO_SIZING;
    const perDocument = [];
    let map = 0;
    for (const d of inScope) {
      const passages = exact
        ? await this.freshCut(d.id)
        : await this.currentPassages(d.id);
      const s = sizeDocument(passages, map);
      map = mapAfter(map, s.passages);
      sizing = addSizing(sizing, s);
      perDocument.push({ documentId: d.id, title: d.title, ...s });
    }
    const [{ retire }] = (await this.dataSource.query(
      `SELECT count(*)::int AS retire FROM kb_document_chunks c
         JOIN kb_documents d ON d.id = c.document_id AND c.chunk_version = d.chunk_version
        WHERE d.id = ANY($1::uuid[]) AND c.upload_status = 'success'`,
      [inScope.map((d) => d.id)],
    )) as Array<{ retire: number }>;
    const notEligible = bot.knowledge_book
      ? 'Already on the knowledge book'
      : bot.migration_state === 'migrated'
        ? 'Already migrated'
        : null;
    return {
      ...base,
      eligible: !notEligible,
      reason: notEligible,
      live: bot.status === 'live',
      documents: perDocument,
      skipped,
      sizing,
      cost: estimateCost(sizing),
      vectorsToRetire: retire,
    };
  }

  /** Today's passages of a document (the quick sizing). */
  private async currentPassages(documentId: string): Promise<PassageTokens> {
    const rows = (await this.dataSource.query(
      `SELECT c.token_count, length(c.text) AS chars FROM kb_document_chunks c
         JOIN kb_documents d ON d.id = c.document_id AND c.chunk_version = d.chunk_version
        WHERE d.id = $1 AND c.state = 'live' ORDER BY c.chunk_index`,
      [documentId],
    )) as Array<{ token_count: number | null; chars: number }>;
    return {
      tokens: rows.map((r) => Number(r.token_count ?? Math.ceil(r.chars / 4))),
      chars: rows.map((r) => Number(r.chars)),
    };
  }

  /** The passages the run will write: the same cut as `stageBookVersion`, in memory only. */
  private async freshCut(documentId: string): Promise<PassageTokens> {
    const [doc] = (await this.dataSource.query(
      `SELECT source_type, raw_text, corpus FROM kb_documents WHERE id = $1`,
      [documentId],
    )) as Array<{ source_type: string; raw_text: string; corpus: KbCorpus }>;
    const extracted =
      doc.source_type === KbDocumentSourceType.PASTE
        ? await extractDocument({
            sourceType: KbDocumentSourceType.PASTE,
            text: doc.raw_text,
            headingsInSections: true,
          })
        : { text: doc.raw_text, pages: [], sections: [] };
    const chunks = chunkDocument(extracted, KB_CHUNK_PROFILES[doc.corpus], {
      headingsWithPassage: true,
    });
    return {
      tokens: chunks.map((c) => c.tokenCount),
      chars: chunks.map((c) => c.text.length),
    };
  }

  // ── The run ──

  /**
   * Queue the selected assistants and run them one after another in the background. Returns the
   * queued rows at once; `status` follows each.
   */
  async start(
    selection: MigrationSelection,
    userId: number,
    options: { seedNotes?: boolean; confirm?: ConfirmFields } = {},
  ) {
    const selected = await this.select(selection);
    const bots = selected.filter(notOnBook);
    if (!bots.length) {
      throw new BadRequestException(
        'Nothing to migrate: every selected good bot is on the knowledge book already.',
      );
    }
    assertConfirmed(
      'book.migrate',
      bots.length,
      options.confirm,
      migrationScope(selected),
    );
    const queued: string[] = [];
    for (const bot of bots) {
      const rows = returned(
        await this.dataSource.query(
          `INSERT INTO kb_book_migrations (chatbot_id, state) VALUES ($1, 'queued')
         ON CONFLICT (chatbot_id) DO UPDATE SET state = 'queued', error = NULL, "updatedAt" = now()
           WHERE kb_book_migrations.state IN ('failed', 'rolled_back')
              OR (kb_book_migrations.state = 'running'
                  AND kb_book_migrations.heartbeat_at < now() - interval '${STALE_MINUTES} minutes')
              OR (kb_book_migrations.state = 'queued'
                  AND kb_book_migrations."updatedAt" < now() - interval '${STALE_MINUTES} minutes')
         RETURNING chatbot_id`,
          [bot.id],
        ),
      );
      if (rows.length) queued.push(bot.id);
    }
    void this.drain(queued, userId, options.seedNotes !== false);
    return { queued, skipped: bots.length - queued.length };
  }

  /** Runs queued assistants one at a time. Never throws: each failure is on its row. */
  async drain(chatbotIds: string[], userId: number, seedNotes: boolean) {
    for (const id of chatbotIds) {
      try {
        await this.runOne(id, userId);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.error(`Book migration of ${id} failed: ${message}`);
        await this.dataSource.query(
          `UPDATE kb_book_migrations SET state = 'failed', error = $2, "updatedAt" = now()
            WHERE chatbot_id = $1`,
          [id, message.slice(0, 2000)],
        );
      }
      if (seedNotes) {
        await this.seedNotes(id).catch((error) =>
          this.logger.warn(
            `Seeding decision notes for ${id} failed: ${
              error instanceof Error ? error.message : String(error)
            }`,
          ),
        );
      }
    }
  }

  /** One assistant, start to finish. Exposed for the tests; `drain` is the caller. */
  async runOne(chatbotId: string, userId: number): Promise<KbBookMigration> {
    const claimed = returned(
      await this.dataSource.query(
        `UPDATE kb_book_migrations
            SET state = 'running', heartbeat_at = now(), started_by = $2,
                started_at = COALESCE(started_at, now()), error = NULL, "updatedAt" = now()
          WHERE chatbot_id = $1 AND state = 'queued'
          RETURNING chatbot_id`,
        [chatbotId, userId],
      ),
    );
    if (!claimed.length) {
      // Someone else has it, or it is done: say where it stands.
      return this.row(chatbotId);
    }
    const job = await this.row(chatbotId);
    const plan = await this.refreshPlan(job);

    // 1. Stage every document that is not staged yet. Nothing a customer sees changes here.
    for (const entry of plan) {
      if (entry.status === 'staged' || entry.status === 'live') continue;
      try {
        const staged = await this.ingest.stageBookVersion(
          entry.documentId,
          chatbotId,
          entry.newVersion,
        );
        entry.newVersion = staged.version;
        entry.chunks = staged.chunks;
        entry.live = staged.live;
        entry.indexed = staged.indexed;
        entry.status = staged.indexed >= staged.live ? 'staged' : 'failed';
        entry.error =
          entry.status === 'failed'
            ? `${staged.indexed} of ${staged.live} passages indexed`
            : null;
      } catch (error) {
        entry.status = 'failed';
        entry.error = error instanceof Error ? error.message : String(error);
      }
      await this.saveDocuments(chatbotId, plan);
    }

    const failed = plan.filter((e) => e.status === 'failed');
    if (failed.length) {
      await this.dataSource.query(
        `UPDATE kb_book_migrations SET state = 'failed', error = $2, "updatedAt" = now()
          WHERE chatbot_id = $1`,
        [
          chatbotId,
          `${failed.length} of ${plan.length} documents could not be staged; nothing changed ` +
            `for customers. Run it again to retry them.`,
        ],
      );
      return this.row(chatbotId);
    }

    // 2. Cut over: per document, retire the old version and make the book version live.
    await this.cutover(chatbotId, plan);
    return this.row(chatbotId);
  }

  /**
   * The plan as it stands: kept from an interrupted run (so a staged document is not read again),
   * rebuilt after a rollback, and corrected for documents that changed meanwhile.
   */
  private async refreshPlan(
    job: KbBookMigration,
  ): Promise<KbBookMigrationDocument[]> {
    const docs = await this.candidates(job.chatbotId);
    const byId = new Map(docs.map((d) => [d.id, d]));
    const fresh = !job.documents?.length || job.rolledBackAt;
    const previous = new Map(
      (fresh ? [] : job.documents).map((e) => [e.documentId, e]),
    );
    const plan: KbBookMigrationDocument[] = [];
    const skipped: KbBookMigration['skipped'] = [];
    const versions = await this.versions(docs.map((d) => d.id));
    for (const d of docs) {
      const reason = skipReason(d, job.chatbotId);
      const kept = previous.get(d.id);
      if (reason && kept?.status !== 'live') {
        skipped.push({
          documentId: d.id,
          title: d.title,
          reason: SKIP_LABEL[reason],
        });
        continue;
      }
      const current = versions.get(d.id) ?? 0;
      if (kept && (kept.status === 'live' || kept.oldVersion === current)) {
        plan.push(kept);
        continue;
      }
      if (kept && kept.status !== 'live') {
        // Re-read by someone since it was staged: the staged copy is gone with that re-read.
        this.logger.info(
          `Document ${d.id} changed since it was staged; staging it again`,
        );
      }
      plan.push({
        documentId: d.id,
        title: d.title,
        oldVersion: current,
        newVersion: null,
        status: 'pending',
      });
    }
    // Documents that left the assistant (archived, removed) drop out unless already live.
    for (const e of previous.values()) {
      if (!byId.has(e.documentId) && e.status === 'live') plan.push(e);
    }
    await this.dataSource.query(
      `UPDATE kb_book_migrations
          SET documents = $2::jsonb, skipped = $3::jsonb,
              rolled_back_at = NULL, rolled_back_by = NULL,
              chapter_ids = CASE WHEN $4 THEN '{}'::uuid[] ELSE chapter_ids END,
              "updatedAt" = now()
        WHERE chatbot_id = $1`,
      [
        job.chatbotId,
        JSON.stringify(plan),
        JSON.stringify(skipped),
        Boolean(fresh),
      ],
    );
    return plan;
  }

  private async cutover(chatbotId: string, plan: KbBookMigrationDocument[]) {
    for (const entry of plan) {
      if (entry.status !== 'staged') continue;
      const [doc] = (await this.dataSource.query(
        `SELECT chunk_version, corpus, archived_at FROM kb_documents WHERE id = $1`,
        [entry.documentId],
      )) as Array<{
        chunk_version: number;
        corpus: KbCorpus;
        archived_at: Date | null;
      }>;
      if (!doc || doc.archived_at || doc.chunk_version !== entry.oldVersion) {
        // Changed between staging and now (seconds, normally): leave it as it is and let the
        // next run stage it again; the assistant is not switched on half-staged.
        entry.status = 'failed';
        entry.error = 'Changed while it was being staged';
        await this.saveDocuments(chatbotId, plan);
        throw new Error(
          `“${entry.title}” changed while it was being staged; run the migration again.`,
        );
      }
      const version = entry.newVersion!;
      // Retire first, then go live: a moment with no passage gives an honest decline, a moment
      // with both would give duplicate citations (the same rule as a re-index).
      await this.aiService.setKnowledgeDocumentState(
        entry.documentId,
        'retired',
        doc.corpus,
        undefined,
        version,
      );
      await this.aiService.setKnowledgeDocumentState(
        entry.documentId,
        'live',
        doc.corpus,
        version,
      );
      await this.dataSource.query(
        `UPDATE kb_documents
            SET chunk_version = $2, chunk_count = $3, indexed_chunk_count = $4,
                ingest_step = 'ready', status = 'indexed', status_message = NULL,
                "updatedAt" = now()
          WHERE id = $1`,
        [entry.documentId, version, entry.chunks ?? 0, entry.indexed ?? 0],
      );
      entry.status = 'live';
      await this.saveDocuments(chatbotId, plan);
    }

    const chapterIds = await this.chaptersOf(plan);
    await this.dataSource.transaction(async (manager) => {
      await manager.query(
        `UPDATE chatbots SET knowledge_book = true WHERE id = $1`,
        [chatbotId],
      );
      await manager.query(
        `UPDATE kb_book_migrations
            SET state = 'migrated', migrated_at = now(), chapter_ids = $2::uuid[],
                heartbeat_at = now(), error = NULL, "updatedAt" = now()
          WHERE chatbot_id = $1`,
        [chatbotId, chapterIds],
      );
    });
    await this.changeLog.record({
      chatbotId,
      userId: null,
      kind: 'book_migrated',
      origin: ChangeOrigin.UPLOAD,
      summary: `Ally organised ${plan.length} source(s) into ${chapterIds.length} chapter(s)`,
      subject: { documentIds: plan.map((e) => e.documentId) },
      after: { chapterIds },
    });
  }

  // ── Rollback ──

  /**
   * Put a migrated assistant back as it was: the book version retired, the old version live
   * again, the job's chapters archived, the flag off. Refused (unless `force`) when a person has
   * changed the book since, because those changes would be left behind.
   */
  async rollback(chatbotId: string, userId: number, force = false) {
    const job = await this.row(chatbotId);
    const live = job.documents.filter((e) => e.status === 'live');
    if (!live.length) {
      throw new BadRequestException(
        'This good bot has nothing migrated to roll back.',
      );
    }
    const [{ n }] = (await this.dataSource.query(
      // In SQL: "createdAt" is a timestamp without zone, and a Date parameter cast to one keeps
      // its local clock time, not the instant.
      `SELECT count(*)::int AS n FROM kb_change_events e
         JOIN kb_book_migrations m ON m.chatbot_id = e.chatbot_id
        WHERE e.chatbot_id = $1 AND e.user_id IS NOT NULL
          AND e."createdAt" > COALESCE(m.migrated_at, m.started_at)::timestamp`,
      [chatbotId],
    )) as Array<{ n: number }>;
    if (n > 0 && !force) {
      throw new ConflictException(
        `${n} change(s) were made to this book by people since the migration. They would stay ` +
          `in place but no longer fit; send force to roll back anyway.`,
      );
    }

    const kept: string[] = [];
    for (const entry of live) {
      const [old] = (await this.dataSource.query(
        `SELECT count(*)::int AS rows,
                count(*) FILTER (WHERE upload_status = 'success')::int AS indexed
           FROM kb_document_chunks WHERE document_id = $1 AND chunk_version = $2`,
        [entry.documentId, entry.oldVersion],
      )) as Array<{ rows: number; indexed: number }>;
      if (!old?.rows) {
        // Read again since the migration: the old version is gone. It stays on its book version.
        kept.push(entry.title);
        continue;
      }
      const [doc] = (await this.dataSource.query(
        `SELECT corpus FROM kb_documents WHERE id = $1`,
        [entry.documentId],
      )) as Array<{ corpus: KbCorpus }>;
      await this.aiService.setKnowledgeDocumentState(
        entry.documentId,
        'retired',
        doc.corpus,
        entry.newVersion!,
      );
      await this.aiService.setKnowledgeDocumentState(
        entry.documentId,
        'live',
        doc.corpus,
        undefined,
        entry.newVersion!,
      );
      // The book version's vectors go, so a later run's rollback can never bring two back.
      await this.deleteVersionVectors(
        entry.documentId,
        entry.newVersion!,
        doc.corpus,
      );
      await this.dataSource.query(
        `UPDATE kb_documents SET chunk_version = $2, chunk_count = $3, indexed_chunk_count = $4,
                "updatedAt" = now()
          WHERE id = $1`,
        [entry.documentId, entry.oldVersion, old.rows, old.indexed],
      );
      entry.status = 'rolled_back';
    }

    const all = kept.length === 0;
    await this.dataSource.transaction(async (manager) => {
      if (all) {
        await manager.query(
          `UPDATE chatbots SET knowledge_book = false WHERE id = $1`,
          [chatbotId],
        );
        await manager.query(
          `UPDATE kb_chapters SET state = 'archived', "updatedAt" = now()
            WHERE id = ANY($1::uuid[]) AND state = 'live'`,
          [job.chapterIds ?? []],
        );
      }
      await manager.query(
        `UPDATE kb_book_migrations
            SET state = $2, documents = $3::jsonb, rolled_back_at = now(),
                rolled_back_by = $4, error = $5, "updatedAt" = now()
          WHERE chatbot_id = $1`,
        [
          chatbotId,
          all ? 'rolled_back' : 'failed',
          JSON.stringify(job.documents),
          userId,
          all
            ? null
            : `Rolled back except ${kept.length} source(s) read again since: ${kept.join(', ')}`,
        ],
      );
    });
    await this.changeLog.record({
      chatbotId,
      userId,
      kind: 'book_migration_rolled_back',
      origin: ChangeOrigin.UPLOAD,
      summary: all
        ? 'Ally moved this good bot back from the knowledge book'
        : `Ally moved ${live.length - kept.length} source(s) back from the knowledge book`,
      subject: { documentIds: live.map((e) => e.documentId) },
    });
    return this.row(chatbotId);
  }

  // ── Decision notes (C8 seeding) ──

  /**
   * Seed decision notes for one assistant from its configuration and saved setup answers, and
   * make sure its copilot thread exists (empty). Once only: an assistant that has ever had a seed
   * note (even one an Author deleted since) is not seeded again. Returns how many were written.
   */
  async seedNotes(chatbotId: string): Promise<number> {
    const [bot] = (await this.dataSource.query(
      `SELECT id, name, purpose, purpose_note, answer_mode, access_mode, safety_pack, persona,
              rules, settings, created_by
         FROM chatbots WHERE id = $1 AND archived_at IS NULL`,
      [chatbotId],
    )) as Array<Record<string, any>>;
    if (!bot) throw new NotFoundException('That good bot was not found.');
    const written = await this.dataSource.transaction(async (manager) => {
      // One seeding at a time per assistant (two staff clicks, or a run and a click).
      await manager.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [
        `kb-book-seed:${chatbotId}`,
      ]);
      const [{ seeded }] = (await manager.query(
        `SELECT count(*)::int AS seeded FROM assistant_copilot_decision_notes
          WHERE "chatbotId" = $1 AND source = 'seed'`,
        [chatbotId],
      )) as Array<{ seeded: number }>;
      await manager.query(
        `INSERT INTO assistant_copilot_sessions ("chatbotId", "createdBy")
         VALUES ($1, NULL) ON CONFLICT ("chatbotId") DO NOTHING`,
        [chatbotId],
      );
      if (seeded > 0) return 0;
      const [draft] = (await manager.query(
        `SELECT answers FROM bot_drafts WHERE chatbot_id = $1 ORDER BY "updatedAt" DESC LIMIT 1`,
        [chatbotId],
      )) as Array<{ answers: Record<string, any> | null }>;
      const [install] = (await manager.query(
        `SELECT setup_answers FROM chatbot_template_installs WHERE chatbot_id = $1
          ORDER BY installed_at DESC LIMIT 1`,
        [chatbotId],
      )) as Array<{ setup_answers: Record<string, unknown> }>;
      const notes = seedDecisionNotes({
        name: bot.name,
        purpose: bot.purpose,
        purposeNote: bot.purpose_note,
        answerMode: bot.answer_mode,
        accessMode: bot.access_mode,
        safetyPack: bot.safety_pack,
        persona: bot.persona,
        rules: bot.rules,
        audienceAge: bot.settings?.audienceAge ?? null,
        draftAnswers: draft?.answers?.values ?? null,
        templateAnswers: install?.setup_answers ?? null,
      });
      for (const note of notes) {
        await manager.query(
          `INSERT INTO assistant_copilot_decision_notes ("chatbotId", text, reason, source)
           VALUES ($1, $2, $3, 'seed')`,
          [chatbotId, note.text, note.reason],
        );
      }
      return notes.length;
    });
    await this.dataSource.query(
      `UPDATE kb_book_migrations SET notes_seeded = notes_seeded + $2 WHERE chatbot_id = $1`,
      [chatbotId, written],
    );
    return written;
  }

  /** Seed decision notes for the selected assistants (live ones included: notes change nothing). */
  async seedNotesFor(selection: MigrationSelection, confirm?: ConfirmFields) {
    const bots = await this.select({ ...selection, includeLive: true }, true);
    assertConfirmed('book.seed-notes', bots.length, confirm);
    const seeded: Array<{ chatbotId: string; notes: number }> = [];
    for (const bot of bots) {
      seeded.push({ chatbotId: bot.id, notes: await this.seedNotes(bot.id) });
    }
    return {
      assistants: seeded.length,
      notes: seeded.reduce((n, s) => n + s.notes, 0),
      seeded,
    };
  }

  // ── Reading ──

  async status(chatbotId: string) {
    return this.row(chatbotId);
  }

  async list() {
    return this.dataSource.getRepository(KbBookMigration).find({
      order: { updatedAt: 'DESC' },
    });
  }

  private async row(chatbotId: string): Promise<KbBookMigration> {
    const row = await this.dataSource
      .getRepository(KbBookMigration)
      .findOne({ where: { chatbotId } });
    if (!row) {
      throw new NotFoundException(
        'This good bot has no book migration. Size or run it first.',
      );
    }
    return row;
  }

  /**
   * The assistants a selection names. Ids are required unless `all` is said; archived ones never
   * count; live ones only with `includeLive`. `withBook` keeps assistants already on the book
   * (for seeding).
   */
  private async select(
    selection: MigrationSelection,
    withBook = false,
  ): Promise<BotRow[]> {
    const ids = selection.chatbotIds?.filter(Boolean) ?? [];
    if (!ids.length && !selection.all) {
      throw new BadRequestException(
        'Name the good bots (chatbotIds) or say all: true.',
      );
    }
    const rows = (await this.dataSource.query(
      `SELECT c.id, c.name, c.status, c.knowledge_book, m.state AS migration_state
         FROM chatbots c
         LEFT JOIN kb_book_migrations m ON m.chatbot_id = c.id
        WHERE c.archived_at IS NULL
          AND ($1::uuid[] IS NULL OR c.id = ANY($1::uuid[]))
          AND ($2::boolean OR c.knowledge_book = false OR m.state = 'migrated')
        ORDER BY c."createdAt"`,
      [ids.length ? ids : null, withBook],
    )) as BotRow[];
    return rows.filter((r) => selection.includeLive || r.status !== 'live');
  }

  private async candidates(chatbotId: string): Promise<MigrationCandidate[]> {
    const rows = (await this.dataSource.query(
      `SELECT d.id, d.title, d.status, d.source_type, d.pii_review, d.owner_chatbot_id,
              (d.raw_text IS NOT NULL AND length(d.raw_text) > 0) AS has_text
         FROM kb_documents d
        WHERE d.archived_at IS NULL AND d.corpus = $2 AND ${notWaitingPassages('d')}
          AND (d.owner_chatbot_id = $1
               OR d.id IN (SELECT document_id FROM chatbot_documents WHERE chatbot_id = $1))
        ORDER BY d."createdAt"`,
      [chatbotId, KbCorpus.WHATSAPP_QA],
    )) as Array<Record<string, any>>;
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      status: r.status,
      sourceType: r.source_type,
      piiReview: r.pii_review,
      ownerChatbotId: r.owner_chatbot_id,
      hasText: Boolean(r.has_text),
    }));
  }

  private async versions(ids: string[]): Promise<Map<string, number>> {
    if (!ids.length) return new Map();
    const rows = (await this.dataSource.query(
      `SELECT id, chunk_version FROM kb_documents WHERE id = ANY($1::uuid[])`,
      [ids],
    )) as Array<{ id: string; chunk_version: number }>;
    return new Map(rows.map((r) => [r.id, Number(r.chunk_version)]));
  }

  private async chaptersOf(plan: KbBookMigrationDocument[]) {
    const pairs = plan.filter((e) => e.newVersion);
    if (!pairs.length) return [];
    const rows = (await this.dataSource.query(
      `SELECT DISTINCT c.chapter_id FROM kb_document_chunks c
         JOIN unnest($1::uuid[], $2::int[]) AS v(document_id, version)
           ON v.document_id = c.document_id AND v.version = c.chunk_version
        WHERE c.chapter_id IS NOT NULL`,
      [pairs.map((e) => e.documentId), pairs.map((e) => e.newVersion)],
    )) as Array<{ chapter_id: string }>;
    return rows.map((r) => r.chapter_id);
  }

  private async deleteVersionVectors(
    documentId: string,
    version: number,
    corpus: KbCorpus,
  ) {
    const rows = (await this.dataSource.query(
      `SELECT id FROM kb_document_chunks
        WHERE document_id = $1 AND chunk_version = $2 AND upload_status = 'success'`,
      [documentId, version],
    )) as Array<{ id: string }>;
    for (const r of rows) {
      await this.aiService
        .deleteKnowledgeChunk(r.id, corpus)
        .catch((error) =>
          this.logger.warn(
            `Could not delete book vector ${r.id}: ${
              error instanceof Error ? error.message : String(error)
            }`,
          ),
        );
    }
    await this.dataSource.query(
      `UPDATE kb_document_chunks SET upload_status = 'pending'
        WHERE document_id = $1 AND chunk_version = $2`,
      [documentId, version],
    );
  }

  private async saveDocuments(
    chatbotId: string,
    plan: KbBookMigrationDocument[],
  ) {
    await this.dataSource.query(
      `UPDATE kb_book_migrations SET documents = $2::jsonb, heartbeat_at = now(), "updatedAt" = now()
        WHERE chatbot_id = $1`,
      [chatbotId, JSON.stringify(plan)],
    );
  }
}

/** FX17 A: a bot the migration would still move. */
const notOnBook = (b: {
  knowledge_book?: boolean;
  migration_state?: string | null;
}) => !b.knowledge_book && b.migration_state !== 'migrated';

/** FX17 A: the selection a confirmation is for (its bots, in order). */
const migrationScope = (bots: Array<{ id: string }>) =>
  bots
    .map((b) => b.id)
    .sort()
    .join(',');
