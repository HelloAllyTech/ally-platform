import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  OnApplicationBootstrap,
  Optional,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AiService } from 'src/ai/service/ai.service';
import { usageContext } from 'src/billing/context/usage-context';
import { UsageChannel, UsageKind } from 'src/billing/enum/billing.enum';
import { LimitsService } from 'src/billing/service/limits.service';
import { ChangeOrigin } from 'src/assistant-copilot/enum/assistant-copilot.enum';
import { BOOK_DECLINE_OFFSET } from 'src/chatbot/engine/knowledge-request';
import { LoggerService } from 'src/logger/logger.service';
import {
  DEFAULT_WHATSAPP_SETTINGS,
  WHATSAPP_SETTINGS_NAME,
} from 'src/whatsapp/type/whatsapp-settings.type';
import { TEMPLATE_KNOWLEDGE_TAG } from '../constants/template-knowledge';
import {
  KbBookRegroup,
  KbBookRegroupAnswer,
  KbBookRegroupDocument,
  KbBookRegroupEstimate,
  KbBookRegroupReview,
  REGROUP_ACTIVE_STATES,
} from '../entity/kb-book-regroup.entity';
import { KbCorpus } from '../enum/knowledge-base.enum';
import { KbIngestService } from '../service/kb-ingest.service';
import {
  DocumentSizing,
  SIZING_ASSUMPTIONS,
  SKIP_LABEL,
  ZERO_SIZING,
  addSizing,
  estimateCost,
  mapAfter,
  sizeDocument,
  skipReason,
} from './book-migration-plan';
import { cutStoredText } from './book-cut';
import { KbChangeLogService } from './kb-change-log.service';
import { notWaitingPassages } from './waiting-passages';

/** The credits ledger's paused-job kind for a regroup waiting for credits. */
export const REGROUP_JOB = 'kb-book-regroup';
/** How long a switch can be undone; the purge removes the old set after it (plan P9, X8). */
export const REGROUP_UNDO_DAYS = 7;
/** Questions in the before-and-after check ("12 of 40 answer differently"). */
export const REGROUP_QUESTIONS = 40;
/** Examples shown side by side. */
const EXAMPLES = 3;
/** Passages each side is judged by. */
const TOP_K = 3;
/** A run whose heartbeat is older than this is taken to be dead, and may be taken over. */
const STALE_MINUTES = 10;
/** Measured on the P7 scratch run: 628 passages staged in about 5 minutes. */
const SECONDS_PER_PASSAGE = 0.5;
/** Two searches per question in the check. */
const SECONDS_PER_QUESTION = 0.8;
/** Plan P9: "Reorganise" on a live assistant is behind a flag, gated on the eval. */
export const LIVE_REGROUP_FLAG = 'KNOWLEDGE_BOOK_LIVE_REGROUP';

// COPY: needs approval
export const REGROUP_COPY = {
  locked:
    'Your knowledge is being reorganised. Changes are paused until you switch to the new version or keep the old one.',
  liveOff:
    'Reorganising is not available yet for a good bot that is live. It will be switched on soon.',
  busy: (title: string) =>
    `“${title}” is still being read. Reorganise once it is ready.`,
  running: 'A reorganise is already under way for this good bot.',
  notReady: 'The new version is not ready to switch to yet.',
  outOfDate:
    'Your knowledge changed while it was being reorganised, so the new version is out of date. Keep the old version, then reorganise again.',
  undoExpired: `The ${REGROUP_UNDO_DAYS} days to undo this have passed.`,
  changedSince: (n: number) =>
    `${n} change(s) were made to the knowledge since the switch. Undoing it would lose them, so it is not offered.`,
  nothing: 'There is nothing of your own to reorganise yet.',
  failed: (n: number, total: number) =>
    `${n} of ${total} source(s) could not be read again. Nothing changed for your customers. Try again, or keep the old version.`,
  noPlan:
    'Your plan does not allow this right now. Nothing changed for your customers.',
} as const;

/** The plain step shown by the Working indicator. */
export type RegroupStep =
  | 'waiting'
  | 'reading'
  | 'credits'
  | 'comparing'
  | 'ready'
  | 'switching'
  | 'failed'
  | 'done';

interface BotRow {
  id: string;
  name: string;
  status: string;
  knowledge_book: boolean;
  created_by: number | null;
  settings: Record<string, any> | null;
}

interface Hit {
  chunk_id: string;
  document_id: string;
  document_title: string;
  chapter_title: string;
  text: string;
  similarity: number;
}

const toMessage = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/**
 * Regrouping a LIVE assistant's knowledge book safely (plan P9, stories X8, K4 live, G4 live).
 *
 * "Reorganise" is offered, never started by itself: the author sees an estimate first (passages,
 * cost, time). The run reuses P7's stage-then-cutover machinery: every own, indexed source is cut
 * again and chaptered into a NEW, staged chapter map (`kb_chapters.state = staged`), embedded with
 * the new titles as Weaviate `state = staged` (`KbIngestService.stageBookVersion`), while the live
 * set keeps answering. Passages typed by hand are copied under their new chapters as a staged
 * version of the "typed by hand" source. Then a before-and-after check searches up to 40 questions
 * (the assistant's Checkup questions, topped up with lines from its own passages) against the live
 * and the staged sets, and the review says how many answer differently with three side by side.
 *
 * Nothing a customer sees changes until the author presses "Switch to the new version". The switch
 * retires the old set and makes the staged one live, document by document, and records one History
 * entry with its operation id. Undo brings the old set back for 7 days; after that the purge
 * (`KbBookPurgeService`) removes it. "Keep the old version" deletes the staged set.
 *
 * One regroup per assistant at a time, and while one is in flight the book refuses edits
 * (`assertUnlocked`, the controller's lock guard): an edit to a passage after its source was
 * staged would be lost at the switch. The switch also refuses if the book changed anyway.
 *
 * Cost (X3, plan P9 risk "Re-embedding cost"): the author's credits pay, through the credits gate,
 * as indexing usage; at $0 the regroup WAITS (paused job, resumed by the ledger). Ally pays for
 * template documents. Shared documents keep their owner's titles and are never regrouped here.
 */
@Injectable()
export class KbBookRegroupService implements OnApplicationBootstrap {
  private readonly logger = LoggerService.getInstance(
    KbBookRegroupService.name,
  );

  constructor(
    private readonly dataSource: DataSource,
    private readonly ingest: KbIngestService,
    private readonly aiService: AiService,
    private readonly changeLog: KbChangeLogService,
    @Optional() private readonly limits?: LimitsService,
  ) {
    this.limits?.onResume(REGROUP_JOB, async (job) => {
      await this.drive(String(job.payload.regroupId));
    });
  }

  /** A worker restart leaves a regroup mid-step: pick it up again shortly after boot. */
  onApplicationBootstrap(): void {
    if (process.env.NODE_ENV === 'test') return;
    setTimeout(() => {
      void this.resumeStale().catch((error) =>
        this.logger.warn(`Resuming regroups failed: ${toMessage(error)}`),
      );
    }, 30_000).unref?.();
  }

  static liveRegroupOn(): boolean {
    const v = (process.env[LIVE_REGROUP_FLAG] ?? '').toLowerCase();
    return v === 'on' || v === 'true' || v === '1';
  }

  // ── The lock ──

  /** The regroup holding the assistant's lock, if any. */
  async active(chatbotId: string): Promise<KbBookRegroup | null> {
    return this.dataSource
      .getRepository(KbBookRegroup)
      .createQueryBuilder('r')
      .where('r.chatbot_id = :chatbotId', { chatbotId })
      .andWhere('r.state IN (:...states)', { states: REGROUP_ACTIVE_STATES })
      .getOne();
  }

  /** 409 while a regroup is in flight: edits would be lost at the switch. */
  async assertUnlocked(chatbotId: string): Promise<void> {
    if (await this.active(chatbotId)) {
      throw new ConflictException({
        errorCode: 'book_regrouping',
        message: REGROUP_COPY.locked,
      });
    }
  }

  // ── Estimate (K4: before it runs, "Reorganise" shows an estimate) ──

  async estimate(chatbotId: string) {
    const bot = await this.bot(chatbotId);
    const { plan, skipped } = await this.planFor(chatbotId);
    let author: DocumentSizing = ZERO_SIZING;
    let ally: DocumentSizing = ZERO_SIZING;
    let map = 0;
    for (const entry of plan) {
      if (entry.kind === 'hand') continue;
      const cut = await cutStoredText(this.dataSource, entry.documentId);
      const s = sizeDocument(cut, map);
      map = mapAfter(map, s.passages);
      if (entry.allyPaid) ally = addSizing(ally, s);
      else author = addSizing(author, s);
    }
    const hand = plan.find((e) => e.kind === 'hand');
    const handPassages = hand ? await this.handRows(hand, true) : 0;
    if (hand) {
      // Hand passages are only embedded again, under their new chapter title.
      const [{ tokens }] = (await this.dataSource.query(
        `SELECT COALESCE(sum(token_count), 0)::int AS tokens FROM kb_document_chunks
          WHERE document_id = $1 AND chunk_version = $2 AND state = 'live'`,
        [hand.documentId, hand.oldVersion],
      )) as Array<{ tokens: number }>;
      author = addSizing(author, {
        ...ZERO_SIZING,
        passages: handPassages,
        embeddingTokens:
          tokens + handPassages * SIZING_ASSUMPTIONS.titleTokensPerPassage,
      });
    }
    const questions = await this.questionCount(chatbotId, plan);
    const mine = estimateCost(author);
    const allys = estimateCost(ally);
    const passages = author.passages + ally.passages;
    const [{ chapters }] = (await this.dataSource.query(
      `SELECT count(*)::int AS chapters FROM kb_chapters WHERE chatbot_id = $1 AND state = 'live'`,
      [chatbotId],
    )) as Array<{ chapters: number }>;
    const estimate: KbBookRegroupEstimate = {
      sources: plan.filter((e) => e.kind === 'source').length,
      passages: passages - handPassages,
      handPassages,
      chaptersNow: chapters,
      // Embedding the questions twice is tiny next to re-embedding the book; kept in the author's
      // share so the estimate is never low.
      costUsd: round(mine.totalUsd + questions * 2 * 0.0000004),
      worstCaseUsd: round(mine.worstCaseUsd + questions * 2 * 0.0000004),
      allyPaysUsd: allys.totalUsd,
      minutes: Math.max(
        1,
        Math.ceil(
          (passages * SECONDS_PER_PASSAGE +
            questions * SECONDS_PER_QUESTION +
            20) /
            60,
        ),
      ),
      questions,
    };
    const live = bot.status === 'live';
    const busy = await this.busySources(chatbotId);
    const canSpend = this.limits
      ? await this.limits.ownerCanSpend({
          chatbotId,
          creatorUserId: bot.created_by,
        })
      : true;
    const available = !live || KbBookRegroupService.liveRegroupOn();
    return {
      live,
      available,
      reason: available ? null : REGROUP_COPY.liveOff,
      estimate,
      skipped,
      busy,
      canSpend,
      current: await this.status(chatbotId),
    };
  }

  // ── Start and the run ──

  async start(chatbotId: string, userId: number) {
    const bot = await this.bot(chatbotId);
    if (bot.status === 'live' && !KbBookRegroupService.liveRegroupOn()) {
      throw new BadRequestException(REGROUP_COPY.liveOff);
    }
    const busy = await this.busySources(chatbotId);
    if (busy.length) throw new ConflictException(REGROUP_COPY.busy(busy[0]));
    const { plan, skipped } = await this.planFor(chatbotId);
    if (!plan.some((e) => e.kind === 'source')) {
      throw new BadRequestException(REGROUP_COPY.nothing);
    }
    const shown = await this.estimate(chatbotId);
    let row: KbBookRegroup;
    try {
      row = await this.dataSource.getRepository(KbBookRegroup).save(
        this.dataSource.getRepository(KbBookRegroup).create({
          chatbotId,
          state: 'queued',
          documents: plan,
          skipped,
          estimate: shown.estimate,
          startedBy: userId,
          startedAt: new Date(),
        }),
      );
    } catch (error) {
      // The partial unique index: one regroup in flight per assistant.
      if (/uq_kb_book_regroups_active|duplicate key/i.test(toMessage(error))) {
        throw new ConflictException(REGROUP_COPY.running);
      }
      throw error;
    }
    // This regroup holds the lock now: a staged map left by an earlier, stopped one must not be
    // offered to it for reuse.
    await this.dataSource.query(
      `DELETE FROM kb_chapters WHERE chatbot_id = $1 AND state = 'staged'`,
      [chatbotId],
    );
    void this.drive(row.id);
    return this.view(row);
  }

  /**
   * Run (or resume) one regroup: stage every source, then the hand passages, then compare. Never
   * throws; a failure is on the row and leaves the live set exactly as it was.
   */
  async drive(regroupId: string): Promise<void> {
    const claimed = (await this.dataSource.query(
      `UPDATE kb_book_regroups
          SET state = 'staging', heartbeat_at = now(), error = NULL, "updatedAt" = now()
        WHERE id = $1
          AND (state IN ('queued', 'waiting_credits')
               OR (state IN ('staging', 'comparing')
                   AND (heartbeat_at IS NULL
                        OR heartbeat_at < now() - interval '${STALE_MINUTES} minutes')))
        RETURNING id`,
      [regroupId],
    )) as unknown;
    if (!rowsOf(claimed).length) return;
    const job = await this.row(regroupId);
    try {
      await this.runStaging(job);
    } catch (error) {
      this.logger.error(`Regroup ${regroupId} failed: ${toMessage(error)}`);
      await this.dataSource.query(
        `UPDATE kb_book_regroups SET state = 'failed', error = $2, "updatedAt" = now()
          WHERE id = $1 AND state IN ('staging', 'comparing')`,
        [regroupId, toMessage(error).slice(0, 2000)],
      );
    }
  }

  /** Try a failed regroup again: staged sources are not read again. */
  async retry(chatbotId: string) {
    const job = await this.active(chatbotId);
    if (!job || job.state !== 'failed') {
      throw new BadRequestException('There is no failed reorganise to retry.');
    }
    await this.dataSource.query(
      `UPDATE kb_book_regroups SET state = 'queued', error = NULL, "updatedAt" = now()
        WHERE id = $1 AND state = 'failed'`,
      [job.id],
    );
    void this.drive(job.id);
    return this.status(chatbotId);
  }

  private async runStaging(job: KbBookRegroup): Promise<void> {
    const bot = await this.bot(job.chatbotId);
    const payer = await this.gate(job, bot);
    if (payer === 'paused') return;

    for (const entry of job.documents) {
      if (entry.kind !== 'source') continue;
      if (entry.status === 'staged' || entry.status === 'live') continue;
      if (!(await this.stillRunning(job.id))) {
        await this.cleanupEntry(entry);
        await this.dropOrphanStagedChapters(job.chatbotId);
        return;
      }
      try {
        const staged = await this.ingest.stageBookVersion(
          entry.documentId,
          job.chatbotId,
          entry.newVersion,
          {
            payer: entry.allyPaid ? undefined : payer,
            mapState: 'staged',
            runPrefix: `book-regroup:${job.id}`,
          },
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
        entry.error = toMessage(error);
      }
      if (!(await this.saveDocuments(job.id, job.documents, 'staging'))) {
        // "Keep the old version" was pressed meanwhile: take back what this step wrote,
        // including chapters its chaptering made after the discard had cleaned up.
        await this.cleanupEntry(entry);
        await this.dropOrphanStagedChapters(job.chatbotId);
        return;
      }
    }

    const sources = job.documents.filter((e) => e.kind === 'source');
    const failed = sources.filter((e) => e.status === 'failed');
    if (failed.length) {
      await this.dataSource.query(
        `UPDATE kb_book_regroups SET state = 'failed', error = $2, "updatedAt" = now()
          WHERE id = $1 AND state = 'staging'`,
        [job.id, REGROUP_COPY.failed(failed.length, sources.length)],
      );
      return;
    }

    await this.stageHand(job, payer);
    if (!(await this.saveDocuments(job.id, job.documents, 'staging'))) {
      const hand = job.documents.find((e) => e.kind === 'hand');
      if (hand) await this.cleanupEntry(hand);
      await this.dropOrphanStagedChapters(job.chatbotId);
      return;
    }

    const chapterIds = await this.stagedChapters(job);
    await this.dataSource.query(
      `UPDATE kb_book_regroups
          SET state = 'comparing', chapter_ids = $2::uuid[], heartbeat_at = now(), "updatedAt" = now()
        WHERE id = $1 AND state = 'staging'`,
      [job.id, chapterIds],
    );
    job.chapterIds = chapterIds;
    const review = await usageContext.run(
      {
        runId: `book-regroup-check:${job.id}`,
        channel: UsageChannel.OWNER,
        runKind: UsageKind.INDEXING,
        creatorUserId: payer.creatorUserId,
        payerAccountId: payer.payerAccountId,
        chatbotId: job.chatbotId,
      },
      () => this.compare(job, bot),
    );
    await this.dataSource.query(
      `UPDATE kb_book_regroups
          SET state = 'ready', review = $2::jsonb, staged_at = now(), heartbeat_at = now(),
              "updatedAt" = now()
        WHERE id = $1 AND state = 'comparing'`,
      [job.id, JSON.stringify(review)],
    );
  }

  /**
   * The credits gate (X3): the author's paying account, or `paused` (the row waits for credits and
   * the ledger resumes it). Credits off: the owner-run count, as every indexing run.
   */
  private async gate(
    job: KbBookRegroup,
    bot: BotRow,
  ): Promise<
    { creatorUserId: number | null; payerAccountId: string | null } | 'paused'
  > {
    const creatorUserId = bot.created_by ?? job.startedBy ?? null;
    if (!this.limits) return { creatorUserId, payerAccountId: null };
    const gate = await this.limits.backgroundGate({
      kind: REGROUP_JOB,
      subjectId: job.id,
      creatorUserId,
      chatbotId: job.chatbotId,
      runKey: `book-regroup:${job.id}`,
      ownerRunKind: 'indexing',
      payload: { regroupId: job.id, chatbotId: job.chatbotId },
    });
    if (gate.ok) return { creatorUserId, payerAccountId: gate.accountId };
    if (gate.paused) {
      await this.dataSource.query(
        `UPDATE kb_book_regroups SET state = 'waiting_credits', "updatedAt" = now()
          WHERE id = $1 AND state = 'staging'`,
        [job.id],
      );
      return 'paused';
    }
    throw new Error(REGROUP_COPY.noPlan);
  }

  // ── Hand passages ──

  /**
   * Copy the live hand passages as a new, staged version of the "typed by hand" source, each
   * under the new chapter most of its old chapter's passages moved to (a chapter of hand passages
   * only is carried over under its title). Edits keep pointing at what they replaced. Resumable.
   */
  private async stageHand(
    job: KbBookRegroup,
    payer: { creatorUserId: number | null; payerAccountId: string | null },
  ): Promise<void> {
    const hand = job.documents.find((e) => e.kind === 'hand');
    if (!hand || hand.status === 'staged' || hand.status === 'live') return;
    if (hand.newVersion == null) {
      const old = (await this.dataSource.query(
        `SELECT * FROM kb_document_chunks
          WHERE document_id = $1 AND chunk_version = $2 AND state = 'live'
          ORDER BY chunk_index`,
        [hand.documentId, hand.oldVersion],
      )) as Array<Record<string, any>>;
      const [{ max }] = (await this.dataSource.query(
        `SELECT COALESCE(max(chunk_version), 0)::int AS max FROM kb_document_chunks WHERE document_id = $1`,
        [hand.documentId],
      )) as Array<{ max: number }>;
      const version = Math.max(max, hand.oldVersion) + 1;
      const chapterOf = await this.chapterMap(job, old);
      const idMap: Array<[string, string]> = [];
      await this.dataSource.transaction(async (manager) => {
        for (const r of old) {
          const [copy] = (await manager.query(
            `INSERT INTO kb_document_chunks
               (document_id, chunk_index, text, char_start, char_end, page_from, page_to,
                section_path, token_count, text_hash, upload_status, chunk_version, chapter_id,
                origin, state, source_document_id, edited_by)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'pending', $11, $12, $13, 'live',
                     $14, $15)
             RETURNING id`,
            [
              r.document_id,
              r.chunk_index,
              r.text,
              r.char_start,
              r.char_end,
              r.page_from,
              r.page_to,
              r.section_path,
              r.token_count,
              r.text_hash,
              version,
              r.chapter_id ? (chapterOf.get(r.chapter_id) ?? null) : null,
              r.origin,
              r.source_document_id,
              r.edited_by,
            ],
          )) as Array<{ id: string }>;
          idMap.push([r.id, copy.id]);
        }
        // The staged sources' passages that an edit replaced point at the edit's copy.
        const staged = job.documents.filter(
          (e) => e.kind === 'source' && e.newVersion,
        );
        if (idMap.length && staged.length) {
          await manager.query(
            `UPDATE kb_document_chunks c SET superseded_by = m.new_id
               FROM unnest($1::uuid[], $2::uuid[]) AS m(old_id, new_id),
                    unnest($3::uuid[], $4::int[]) AS v(document_id, version)
              WHERE c.superseded_by = m.old_id
                AND c.document_id = v.document_id AND c.chunk_version = v.version`,
            [
              idMap.map((p) => p[0]),
              idMap.map((p) => p[1]),
              staged.map((e) => e.documentId),
              staged.map((e) => e.newVersion),
            ],
          );
        }
      });
      hand.newVersion = version;
      hand.chunks = old.length;
      hand.live = old.length;
    }
    const rows = (await this.dataSource.query(
      `SELECT id FROM kb_document_chunks
        WHERE document_id = $1 AND chunk_version = $2 AND state = 'live'`,
      [hand.documentId, hand.newVersion],
    )) as Array<{ id: string }>;
    const indexed = await usageContext.run(
      {
        runId: `book-regroup:${job.id}:hand`,
        channel: UsageChannel.OWNER,
        runKind: UsageKind.INDEXING,
        creatorUserId: payer.creatorUserId,
        payerAccountId: payer.payerAccountId,
        chatbotId: job.chatbotId,
      },
      () =>
        this.ingest.stageRows(
          hand.documentId,
          rows.map((r) => r.id),
          hand.newVersion!,
        ),
    );
    hand.indexed = indexed;
    hand.status = indexed >= rows.length ? 'staged' : 'failed';
    hand.error =
      hand.status === 'failed'
        ? `${indexed} of ${rows.length} passages indexed`
        : null;
    if (hand.status === 'failed') {
      throw new Error(
        `Passages typed by hand could not be indexed (${hand.error}). Nothing changed for your customers.`,
      );
    }
  }

  /** Old chapter → the staged chapter most of its passages moved to (made when there is none). */
  private async chapterMap(
    job: KbBookRegroup,
    handRows: Array<Record<string, any>>,
  ): Promise<Map<string, string>> {
    const staged = job.documents.filter(
      (e) => e.kind === 'source' && e.newVersion,
    );
    const map = new Map<string, string>();
    if (staged.length) {
      const pairs = (await this.dataSource.query(
        `SELECT o.chapter_id AS old_id, n.chapter_id AS new_id, count(*)::int AS n
           FROM unnest($1::uuid[], $2::int[], $3::int[]) AS v(document_id, old_v, new_v)
           JOIN kb_document_chunks o ON o.document_id = v.document_id AND o.chunk_version = v.old_v
           JOIN kb_document_chunks n ON n.document_id = v.document_id AND n.chunk_version = v.new_v
                                    AND n.text_hash = o.text_hash
          WHERE o.chapter_id IS NOT NULL AND n.chapter_id IS NOT NULL
          GROUP BY 1, 2
          ORDER BY 1, 3 DESC`,
        [
          staged.map((e) => e.documentId),
          staged.map((e) => e.oldVersion),
          staged.map((e) => e.newVersion),
        ],
      )) as Array<{ old_id: string; new_id: string; n: number }>;
      for (const p of pairs)
        if (!map.has(p.old_id)) map.set(p.old_id, p.new_id);
    }
    const orphans = [
      ...new Set(
        handRows
          .map((r) => r.chapter_id as string | null)
          .filter((id): id is string => Boolean(id) && !map.has(id!)),
      ),
    ];
    if (orphans.length) {
      const old = (await this.dataSource.query(
        `SELECT id, title, description, language FROM kb_chapters WHERE id = ANY($1::uuid[])`,
        [orphans],
      )) as Array<{
        id: string;
        title: string;
        description: string;
        language: string | null;
      }>;
      const [{ next }] = (await this.dataSource.query(
        `SELECT COALESCE(max(position), -1)::int + 1 AS next FROM kb_chapters
          WHERE chatbot_id = $1 AND state = 'staged'`,
        [job.chatbotId],
      )) as Array<{ next: number }>;
      let position = next;
      for (const c of old) {
        const [made] = (await this.dataSource.query(
          `INSERT INTO kb_chapters (chatbot_id, title, description, language, position, state)
           VALUES ($1, $2, $3, $4, $5, 'staged') RETURNING id`,
          [job.chatbotId, c.title, c.description ?? '', c.language, position++],
        )) as Array<{ id: string }>;
        map.set(c.id, made.id);
      }
    }
    return map;
  }

  // ── The before-and-after check ──

  private async compare(
    job: KbBookRegroup,
    bot: BotRow,
  ): Promise<KbBookRegroupReview> {
    const questions = await this.questions(job.chatbotId, job.documents);
    const scope = await this.scopeIds(job.chatbotId);
    const stagedIds = job.documents
      .filter((e) => e.status === 'staged' && e.newVersion)
      .map((e) => e.documentId);
    const stagedSet = new Set(stagedIds);
    // Shared, held and not-indexed sources answer from their live passages on both sides.
    const unchanged = scope.filter((id) => !stagedSet.has(id));
    const gate = await this.gateValue(bot);
    const rows: Array<{
      question: string;
      from: 'checkup' | 'passage';
      before: Hit[];
      after: Hit[];
    }> = [];
    for (const q of questions) {
      const before = await this.search(q.text, scope, 'live');
      const after = [
        ...(stagedIds.length
          ? await this.search(q.text, stagedIds, 'staged')
          : []),
        ...(unchanged.length
          ? await this.search(q.text, unchanged, 'live')
          : []),
      ]
        .sort((a, b) => b.similarity - a.similarity)
        .slice(0, TOP_K);
      rows.push({ question: q.text, from: q.from, before, after });
      await this.dataSource.query(
        `UPDATE kb_book_regroups SET heartbeat_at = now() WHERE id = $1`,
        [job.id],
      );
    }
    const hashes = await this.hashesOf(
      rows.flatMap((r) => [r.before[0]?.chunk_id, r.after[0]?.chunk_id]),
    );
    const answer = (hits: Hit[]): KbBookRegroupAnswer => {
      const top = hits[0];
      return {
        declined: !top || top.similarity < gate,
        similarity: top ? round(top.similarity, 3) : null,
        text: top ? top.text.slice(0, 400) : null,
        chapterTitle: top?.chapter_title || null,
        documentTitle: top?.document_title || null,
      };
    };
    const judged = rows.map((r) => {
      const before = answer(r.before);
      const after = answer(r.after);
      const differ =
        before.declined !== after.declined ||
        (!after.declined &&
          hashes.get(r.before[0]?.chunk_id) !==
            hashes.get(r.after[0]?.chunk_id));
      return { ...r, beforeA: before, afterA: after, differ };
    });
    const differing = judged.filter((j) => j.differ);
    const examples = [
      ...differing.filter((j) => j.from === 'checkup'),
      ...differing.filter((j) => j.from === 'passage'),
    ]
      .slice(0, EXAMPLES)
      .map((j) => ({
        question: j.question,
        before: j.beforeA,
        after: j.afterA,
      }));
    const [{ before, after }] = (await this.dataSource.query(
      `SELECT count(*) FILTER (WHERE state = 'live')::int AS before,
              count(*) FILTER (WHERE id = ANY($2::uuid[]))::int AS after
         FROM kb_chapters WHERE chatbot_id = $1`,
      [job.chatbotId, job.chapterIds ?? []],
    )) as Array<{ before: number; after: number }>;
    return {
      questions: judged.length,
      fromCheckup: judged.filter((j) => j.from === 'checkup').length,
      fromPassages: judged.filter((j) => j.from === 'passage').length,
      differ: differing.length,
      declinesBefore: judged.filter((j) => j.beforeA.declined).length,
      declinesAfter: judged.filter((j) => j.afterA.declined).length,
      gate,
      chaptersBefore: before,
      chaptersAfter: after,
      examples,
      at: new Date().toISOString(),
    };
  }

  private async search(
    query: string,
    documentIds: string[],
    state: 'live' | 'staged',
  ): Promise<Hit[]> {
    const res = await this.aiService.searchKnowledgeChunks(
      {
        query: query.slice(0, 2000),
        document_ids: documentIds,
        limit: TOP_K,
        ...(state === 'staged' ? { state } : {}),
      },
      KbCorpus.WHATSAPP_QA,
    );
    return (res?.hits ?? []) as Hit[];
  }

  /**
   * The questions of the check: the assistant's own Checkup questions first (written or approved
   * by its team), topped up with the opening words of its passages, spread across its sources.
   */
  private async questions(
    chatbotId: string,
    plan: KbBookRegroupDocument[],
  ): Promise<Array<{ text: string; from: 'checkup' | 'passage' }>> {
    const checkup = (await this.dataSource.query(
      `SELECT question FROM chatbot_checkup_cases
        WHERE chatbot_id = $1 AND deleted_at IS NULL AND status = 'active'
        ORDER BY position, "createdAt" LIMIT $2`,
      [chatbotId, REGROUP_QUESTIONS],
    )) as Array<{ question: string }>;
    const out: Array<{ text: string; from: 'checkup' | 'passage' }> = checkup
      .map((c) => ({ text: c.question.trim(), from: 'checkup' as const }))
      .filter((q) => q.text);
    const room = REGROUP_QUESTIONS - out.length;
    if (room > 0) {
      const sources = plan.filter((e) => e.kind === 'source');
      const lines = sources.length
        ? ((await this.dataSource.query(
            `SELECT c.text FROM kb_document_chunks c
               JOIN unnest($1::uuid[], $2::int[]) AS v(document_id, version)
                 ON v.document_id = c.document_id AND v.version = c.chunk_version
              WHERE c.state = 'live' AND c.upload_status = 'success'
              ORDER BY md5(c.id::text)
              LIMIT $3`,
            [
              sources.map((e) => e.documentId),
              sources.map((e) => e.oldVersion),
              room,
            ],
          )) as Array<{ text: string }>)
        : [];
      for (const l of lines) {
        const text = probeOf(l.text);
        if (text) out.push({ text, from: 'passage' });
      }
    }
    return out;
  }

  private async questionCount(
    chatbotId: string,
    plan: KbBookRegroupDocument[],
  ): Promise<number> {
    const [{ checkup }] = (await this.dataSource.query(
      `SELECT count(*)::int AS checkup FROM chatbot_checkup_cases
        WHERE chatbot_id = $1 AND deleted_at IS NULL AND status = 'active'`,
      [chatbotId],
    )) as Array<{ checkup: number }>;
    const sources = plan.filter((e) => e.kind === 'source');
    const [{ passages }] = sources.length
      ? ((await this.dataSource.query(
          `SELECT count(*)::int AS passages FROM kb_document_chunks c
             JOIN unnest($1::uuid[], $2::int[]) AS v(document_id, version)
               ON v.document_id = c.document_id AND v.version = c.chunk_version
            WHERE c.state = 'live' AND c.upload_status = 'success'`,
          [sources.map((e) => e.documentId), sources.map((e) => e.oldVersion)],
        )) as Array<{ passages: number }>)
      : [{ passages: 0 }];
    return Math.min(REGROUP_QUESTIONS, checkup + passages);
  }

  // ── Switch, Undo, Keep the old version ──

  /** "Switch to the new version": one History entry, live at once, undoable for 7 days. */
  async apply(chatbotId: string, userId: number) {
    const job = await this.active(chatbotId);
    if (!job || job.state !== 'ready') {
      throw new ConflictException(REGROUP_COPY.notReady);
    }
    const stale = await this.outOfDate(job);
    if (stale) {
      throw new ConflictException({
        errorCode: 'regroup_out_of_date',
        message: REGROUP_COPY.outOfDate,
        details: { reason: stale },
      });
    }
    const claimed = rowsOf(
      await this.dataSource.query(
        `UPDATE kb_book_regroups
            SET state = 'applying', applied_by = $2, heartbeat_at = now(), "updatedAt" = now()
          WHERE id = $1 AND state = 'ready' RETURNING id`,
        [job.id, userId],
      ),
    );
    if (!claimed.length) throw new ConflictException(REGROUP_COPY.notReady);
    await this.finishApply(job.id, userId);
    return this.status(chatbotId);
  }

  /** The switch itself, idempotent (a restart mid-switch continues where it stopped). */
  private async finishApply(regroupId: string, userId: number | null) {
    const job = await this.row(regroupId);
    for (const entry of job.documents) {
      if (entry.status !== 'staged' || !entry.newVersion) continue;
      const corpus = await this.corpusOf(entry.documentId);
      // Retire first, then go live (P7's rule): a moment with no passage gives an honest
      // decline, a moment with both would give duplicate citations. Per document, so the gap is
      // two calls long and every other source answers throughout.
      await this.aiService.setKnowledgeDocumentState(
        entry.documentId,
        'retired',
        corpus,
        undefined,
        entry.newVersion,
      );
      await this.aiService.setKnowledgeDocumentState(
        entry.documentId,
        'live',
        corpus,
        entry.newVersion,
      );
      await this.moveDocument(entry.documentId, entry.newVersion);
      entry.status = 'live';
      await this.saveDocuments(job.id, job.documents, 'applying');
    }
    const oldChapterIds = await this.dataSource.transaction(async (manager) => {
      const old = (
        (await manager.query(
          `SELECT id FROM kb_chapters WHERE chatbot_id = $1 AND state = 'live'
             AND NOT (id = ANY($2::uuid[]))`,
          [job.chatbotId, job.chapterIds ?? []],
        )) as Array<{ id: string }>
      ).map((r) => r.id);
      const keep = [...new Set([...(job.oldChapterIds ?? []), ...old])];
      await manager.query(
        `UPDATE kb_chapters SET state = 'archived', "updatedAt" = now() WHERE id = ANY($1::uuid[])`,
        [old],
      );
      await manager.query(
        `UPDATE kb_chapters SET state = 'live', "updatedAt" = now()
          WHERE id = ANY($1::uuid[]) AND state = 'staged'`,
        [job.chapterIds ?? []],
      );
      await manager.query(
        `UPDATE kb_book_regroups SET old_chapter_ids = $2::uuid[], "updatedAt" = now() WHERE id = $1`,
        [job.id, keep],
      );
      return keep;
    });
    const operationId = await this.changeLog.record({
      chatbotId: job.chatbotId,
      userId,
      kind: 'book_regrouped',
      origin: ChangeOrigin.FORM,
      // COPY: needs approval
      summary: `Switched to the reorganised knowledge: ${job.chapterIds.length} chapter(s), was ${oldChapterIds.length}`,
      subject: {
        regroupId: job.id,
        documentIds: job.documents.map((e) => e.documentId),
      },
      before: { chapterIds: oldChapterIds },
      after: { chapterIds: job.chapterIds },
    });
    await this.dataSource.query(
      `UPDATE kb_book_regroups
          SET state = 'applied', applied_at = now(), operation_id = $2, heartbeat_at = now(),
              error = NULL, "updatedAt" = now()
        WHERE id = $1`,
      [job.id, operationId],
    );
  }

  /** Undo a switch within 7 days: the old chapters and passages answer again. */
  async undo(chatbotId: string, userId: number) {
    const job = await this.latestApplied(chatbotId);
    if (!job) throw new BadRequestException('There is no switch to undo.');
    await this.undoJob(job, userId);
    return this.status(chatbotId);
  }

  /**
   * Undo from the History (the `book_regrouped` entry): the same Undo as the Reorganise panel's,
   * with the same 7 days and the same `changed_since` refusal, but only for the switch that entry
   * records. An older switch is never undone by its own entry (a later one replaced its map).
   * Returns the operation id of the History entry the undo records.
   */
  async undoByOperation(
    chatbotId: string,
    operationId: string,
    userId: number,
  ): Promise<{ operationId: string }> {
    const job = await this.latestApplied(chatbotId);
    if (!job || job.operationId !== operationId) {
      const that = await this.dataSource
        .getRepository(KbBookRegroup)
        .findOne({ where: { chatbotId, operationId } });
      if (!that) throw new NotFoundException('That reorganise was not found.');
      if (that.state === 'undone') {
        throw new ConflictException({
          errorCode: 'already_undone',
          message: 'That change was already undone.',
        });
      }
      // COPY: needs approval
      throw new ConflictException({
        errorCode: 'not_latest',
        message:
          'A later reorganise replaced this one, so only the latest can be undone.',
      });
    }
    return { operationId: await this.undoJob(job, userId) };
  }

  private async undoJob(job: KbBookRegroup, userId: number): Promise<string> {
    const chatbotId = job.chatbotId;
    if (!undoOpen(job)) throw new ConflictException(REGROUP_COPY.undoExpired);
    if (await this.active(chatbotId)) {
      throw new ConflictException(REGROUP_COPY.running);
    }
    const changed = await this.peopleChangesSince(chatbotId, job.appliedAt!);
    if (changed > 0) {
      throw new ConflictException({
        errorCode: 'changed_since',
        message: REGROUP_COPY.changedSince(changed),
      });
    }
    // Into `applying` (it holds the lock) with undone_by set, so a restart knows which way to go.
    const claimed = rowsOf(
      await this.dataSource.query(
        `UPDATE kb_book_regroups
            SET state = 'applying', undone_by = $2, heartbeat_at = now(), "updatedAt" = now()
          WHERE id = $1 AND state = 'applied' RETURNING id`,
        [job.id, userId],
      ),
    );
    if (!claimed.length) throw new ConflictException(REGROUP_COPY.running);
    return this.finishUndo(job.id, userId);
  }

  /** Finishes an undo (also after a restart); returns the History operation it records. */
  private async finishUndo(
    regroupId: string,
    userId: number | null,
  ): Promise<string> {
    const job = await this.row(regroupId);
    for (const entry of job.documents) {
      if (entry.status !== 'live' || !entry.newVersion) continue;
      const [old] = (await this.dataSource.query(
        `SELECT count(*)::int AS rows FROM kb_document_chunks
          WHERE document_id = $1 AND chunk_version = $2`,
        [entry.documentId, entry.oldVersion],
      )) as Array<{ rows: number }>;
      if (!old?.rows) continue; // purged: stays on the new version
      const corpus = await this.corpusOf(entry.documentId);
      await this.aiService.setKnowledgeDocumentState(
        entry.documentId,
        'retired',
        corpus,
        entry.newVersion,
      );
      // By version, never "every version but": an earlier regroup's set stays retired.
      await this.aiService.setKnowledgeDocumentState(
        entry.documentId,
        'live',
        corpus,
        entry.oldVersion,
      );
      await this.moveDocument(entry.documentId, entry.oldVersion);
      entry.status = 'undone';
      await this.saveDocuments(job.id, job.documents, 'applying');
    }
    await this.dataSource.transaction(async (manager) => {
      await manager.query(
        `UPDATE kb_chapters SET state = 'archived', "updatedAt" = now()
          WHERE id = ANY($1::uuid[]) AND state = 'live'`,
        [job.chapterIds ?? []],
      );
      await manager.query(
        `UPDATE kb_chapters SET state = 'live', "updatedAt" = now()
          WHERE id = ANY($1::uuid[]) AND state = 'archived'`,
        [job.oldChapterIds ?? []],
      );
    });
    const operationId = await this.changeLog.record({
      chatbotId: job.chatbotId,
      userId,
      kind: 'book_regroup_undone',
      origin: ChangeOrigin.FORM,
      // COPY: needs approval
      summary: 'Undid the reorganise: the previous chapters answer again',
      subject: { regroupId: job.id, undoes: job.operationId ?? null },
      before: { chapterIds: job.chapterIds },
      after: { chapterIds: job.oldChapterIds },
    });
    await this.dataSource.query(
      `UPDATE kb_book_regroups SET state = 'undone', undone_at = now(), "updatedAt" = now()
        WHERE id = $1`,
      [job.id],
    );
    return operationId;
  }

  /** "Keep the old version": the staged set is deleted; nothing a customer saw changes. */
  async discard(chatbotId: string, userId: number) {
    const job = await this.active(chatbotId);
    if (!job || job.state === 'applying') {
      throw new BadRequestException('There is no reorganise to stop.');
    }
    const claimed = rowsOf(
      await this.dataSource.query(
        `UPDATE kb_book_regroups
            SET state = 'discarded', discarded_at = now(), discarded_by = $2, "updatedAt" = now()
          WHERE id = $1 AND state IN ('queued', 'staging', 'waiting_credits', 'comparing',
                                      'ready', 'failed')
          RETURNING id`,
        [job.id, userId],
      ),
    );
    if (!claimed.length) throw new ConflictException(REGROUP_COPY.running);
    const fresh = await this.row(job.id);
    for (const entry of fresh.documents) await this.cleanupEntry(entry);
    await this.dataSource.query(
      `DELETE FROM kb_chapters WHERE chatbot_id = $1 AND state = 'staged'`,
      [chatbotId],
    );
    await this.saveDocuments(job.id, fresh.documents, 'discarded');
    return this.status(chatbotId);
  }

  /**
   * Staged chapters no passage points at, while no regroup is in flight: what a step that was
   * still running when "Keep the old version" was pressed leaves behind.
   */
  private async dropOrphanStagedChapters(chatbotId: string): Promise<void> {
    await this.dataSource.query(
      `DELETE FROM kb_chapters ch
        WHERE ch.chatbot_id = $1 AND ch.state = 'staged'
          AND NOT EXISTS (SELECT 1 FROM kb_book_regroups r
                           WHERE r.chatbot_id = $1 AND r.state = ANY($2::text[]))
          AND NOT EXISTS (SELECT 1 FROM kb_document_chunks c WHERE c.chapter_id = ch.id)`,
      [chatbotId, REGROUP_ACTIVE_STATES],
    );
  }

  /** Take back a staged version: its vectors and rows go (they never answered). Idempotent. */
  private async cleanupEntry(entry: KbBookRegroupDocument): Promise<void> {
    if (!entry.newVersion || entry.status === 'live') return;
    const rows = (await this.dataSource.query(
      `SELECT id FROM kb_document_chunks
        WHERE document_id = $1 AND chunk_version = $2 AND upload_status = 'success'`,
      [entry.documentId, entry.newVersion],
    )) as Array<{ id: string }>;
    const corpus = await this.corpusOf(entry.documentId);
    for (let i = 0; i < rows.length; i += 8) {
      await Promise.all(
        rows
          .slice(i, i + 8)
          .map((r) =>
            this.aiService
              .deleteKnowledgeChunk(r.id, corpus)
              .catch((error) =>
                this.logger.warn(
                  `Could not delete staged vector ${r.id}: ${toMessage(error)}`,
                ),
              ),
          ),
      );
    }
    await this.dataSource.query(
      `DELETE FROM kb_document_chunks WHERE document_id = $1 AND chunk_version = $2
         AND chunk_version <> (SELECT chunk_version FROM kb_documents WHERE id = $1)`,
      [entry.documentId, entry.newVersion],
    );
    entry.status = 'discarded';
  }

  // ── Reading ──

  /** `status`, for the book's route: 404 unless the book is on. */
  async statusOfBook(chatbotId: string) {
    await this.bot(chatbotId);
    return this.status(chatbotId);
  }

  /** The assistant's latest regroup, as the Reorganise panel and Working indicator show it. */
  async status(chatbotId: string) {
    const job = await this.dataSource.getRepository(KbBookRegroup).findOne({
      where: { chatbotId },
      order: { createdAt: 'DESC' },
    });
    return job ? this.view(job) : null;
  }

  view(job: KbBookRegroup) {
    const sources = job.documents.filter((e) => e.kind === 'source');
    const done = sources.filter((e) =>
      ['staged', 'live', 'undone'].includes(e.status),
    ).length;
    const current = sources.find((e) => e.status === 'pending');
    const step: RegroupStep =
      job.state === 'queued'
        ? 'waiting'
        : job.state === 'staging'
          ? 'reading'
          : job.state === 'waiting_credits'
            ? 'credits'
            : job.state === 'comparing'
              ? 'comparing'
              : job.state === 'ready'
                ? 'ready'
                : job.state === 'applying'
                  ? 'switching'
                  : job.state === 'failed'
                    ? 'failed'
                    : 'done';
    const undoUntil = job.appliedAt
      ? new Date(
          new Date(job.appliedAt).getTime() + REGROUP_UNDO_DAYS * 86_400_000,
        )
      : null;
    return {
      id: job.id,
      state: job.state,
      step,
      locked: REGROUP_ACTIVE_STATES.includes(job.state),
      progress: {
        done,
        total: sources.length,
        current: current?.title ?? null,
      },
      estimate: job.estimate ?? null,
      review: job.review ?? null,
      skipped: job.skipped ?? [],
      error: job.error ?? null,
      startedAt: job.startedAt ?? null,
      appliedAt: job.appliedAt ?? null,
      undoneAt: job.undoneAt ?? null,
      discardedAt: job.discardedAt ?? null,
      undoUntil,
      canUndo: job.state === 'applied' && undoOpen(job),
      operationId: job.operationId ?? null,
    };
  }

  /** Regroups left mid-step by a restart (or a lost heartbeat): carry on. */
  async resumeStale(): Promise<number> {
    const rows = (await this.dataSource.query(
      `SELECT id, state, undone_by, applied_by FROM kb_book_regroups
        WHERE state IN ('queued', 'staging', 'comparing', 'applying')
          AND (heartbeat_at IS NULL OR heartbeat_at < now() - interval '${STALE_MINUTES} minutes')`,
    )) as Array<{
      id: string;
      state: string;
      undone_by: number | null;
      applied_by: number | null;
    }>;
    for (const r of rows) {
      try {
        if (r.state === 'applying') {
          if (r.undone_by != null) await this.finishUndo(r.id, r.undone_by);
          else await this.finishApply(r.id, r.applied_by);
        } else {
          if (r.state !== 'queued') {
            await this.dataSource.query(
              `UPDATE kb_book_regroups SET state = 'queued', "updatedAt" = now() WHERE id = $1`,
              [r.id],
            );
          }
          await this.drive(r.id);
        }
      } catch (error) {
        this.logger.warn(
          `Resuming regroup ${r.id} failed: ${toMessage(error)}`,
        );
      }
    }
    return rows.length;
  }

  // ── Helpers ──

  private async bot(chatbotId: string): Promise<BotRow> {
    const [row] = (await this.dataSource.query(
      `SELECT id, name, status, knowledge_book, created_by, settings
         FROM chatbots WHERE id = $1 AND archived_at IS NULL`,
      [chatbotId],
    )) as BotRow[];
    if (!row?.knowledge_book) {
      throw new NotFoundException(
        'The knowledge book is not switched on for this good bot.',
      );
    }
    return row;
  }

  private async row(id: string): Promise<KbBookRegroup> {
    const row = await this.dataSource
      .getRepository(KbBookRegroup)
      .findOne({ where: { id } });
    if (!row) throw new NotFoundException('That reorganise was not found.');
    return row;
  }

  private async latestApplied(chatbotId: string) {
    return this.dataSource.getRepository(KbBookRegroup).findOne({
      where: { chatbotId, state: 'applied' },
      order: { appliedAt: 'DESC' },
    });
  }

  /**
   * What a regroup reads: every own, indexed, unheld source (Ally pays for template ones) and the
   * "typed by hand" source when it has passages. Shared sources keep their owner's titles.
   */
  async planFor(chatbotId: string): Promise<{
    plan: KbBookRegroupDocument[];
    skipped: Array<{ documentId: string; title: string; reason: string }>;
  }> {
    const docs = (await this.dataSource.query(
      `SELECT d.id, d.title, d.status, d.source_type, d.pii_review, d.owner_chatbot_id, d.tags,
              d.chunk_version, (d.raw_text IS NOT NULL AND length(d.raw_text) > 0) AS has_text
         FROM kb_documents d
        WHERE d.archived_at IS NULL AND d.corpus = $2 AND ${notWaitingPassages('d')}
          AND (d.owner_chatbot_id = $1
               OR d.id IN (SELECT document_id FROM chatbot_documents WHERE chatbot_id = $1))
        ORDER BY d."createdAt"`,
      [chatbotId, KbCorpus.WHATSAPP_QA],
    )) as Array<Record<string, any>>;
    const plan: KbBookRegroupDocument[] = [];
    const skipped: Array<{
      documentId: string;
      title: string;
      reason: string;
    }> = [];
    for (const d of docs) {
      const reason = skipReason(
        {
          id: d.id,
          title: d.title,
          status: d.status,
          sourceType: d.source_type,
          piiReview: d.pii_review,
          ownerChatbotId: d.owner_chatbot_id,
          hasText: Boolean(d.has_text),
        },
        chatbotId,
      );
      const base = {
        documentId: d.id as string,
        title: d.title as string,
        oldVersion: Number(d.chunk_version),
        newVersion: null,
        status: 'pending' as const,
      };
      if (reason === 'typed_by_hand') {
        const entry: KbBookRegroupDocument = {
          ...base,
          kind: 'hand',
          allyPaid: false,
        };
        if ((await this.handRows(entry, true)) > 0) plan.push(entry);
        continue;
      }
      if (reason) {
        skipped.push({
          documentId: d.id,
          title: d.title,
          reason: SKIP_LABEL[reason],
        });
        continue;
      }
      plan.push({
        ...base,
        kind: 'source',
        allyPaid: ((d.tags ?? []) as string[]).includes(TEMPLATE_KNOWLEDGE_TAG),
      });
    }
    return { plan, skipped };
  }

  private async handRows(
    entry: Pick<KbBookRegroupDocument, 'documentId' | 'oldVersion'>,
    liveOnly: boolean,
  ): Promise<number> {
    const [{ n }] = (await this.dataSource.query(
      `SELECT count(*)::int AS n FROM kb_document_chunks
        WHERE document_id = $1 AND chunk_version = $2 ${liveOnly ? "AND state = 'live'" : ''}`,
      [entry.documentId, entry.oldVersion],
    )) as Array<{ n: number }>;
    return n;
  }

  /** Sources being read right now: a regroup waits for them (they would land in the old map). */
  private async busySources(chatbotId: string): Promise<string[]> {
    const rows = (await this.dataSource.query(
      `SELECT d.title FROM kb_documents d
        WHERE d.archived_at IS NULL AND d.owner_chatbot_id = $1
          AND d.status IN ('pending', 'extracting', 'chunking', 'indexing')
          AND (d.status_message IS NULL OR d.status_message NOT LIKE 'Paused:%')`,
      [chatbotId],
    )) as Array<{ title: string }>;
    return rows.map((r) => r.title);
  }

  private async scopeIds(chatbotId: string): Promise<string[]> {
    const rows = (await this.dataSource.query(
      `SELECT d.id FROM kb_documents d
        WHERE d.archived_at IS NULL AND d.corpus = $2 AND ${notWaitingPassages('d')}
          AND (d.owner_chatbot_id = $1
               OR d.id IN (SELECT document_id FROM chatbot_documents WHERE chatbot_id = $1))`,
      [chatbotId, KbCorpus.WHATSAPP_QA],
    )) as Array<{ id: string }>;
    return rows.map((r) => r.id);
  }

  /** Why the staged set no longer matches the book, or null when it still does. */
  private async outOfDate(job: KbBookRegroup): Promise<string | null> {
    const ids = job.documents.map((e) => e.documentId);
    const docs = (await this.dataSource.query(
      `SELECT id, chunk_version, archived_at FROM kb_documents WHERE id = ANY($1::uuid[])`,
      [ids],
    )) as Array<{
      id: string;
      chunk_version: number;
      archived_at: Date | null;
    }>;
    const byId = new Map(docs.map((d) => [d.id, d]));
    for (const e of job.documents) {
      const d = byId.get(e.documentId);
      if (!d || d.archived_at) return `“${e.title}” was archived or removed`;
      if (Number(d.chunk_version) !== e.oldVersion)
        return `“${e.title}” was read again`;
    }
    const known = new Set([
      ...ids,
      ...(job.skipped ?? []).map((s) => s.documentId),
    ]);
    const now = await this.scopeIds(job.chatbotId);
    const added = now.filter((id) => !known.has(id));
    if (added.length) return `${added.length} source(s) were added`;
    if (job.startedAt) {
      const n = await this.peopleChangesSince(job.chatbotId, job.startedAt);
      if (n > 0) return `${n} change(s) were made to the knowledge`;
    }
    return null;
  }

  /** Knowledge changes by people (or their copilot) after a moment, regroups aside. */
  private async peopleChangesSince(
    chatbotId: string,
    since: Date,
  ): Promise<number> {
    // "createdAt" is a timestamp without zone: compare as one (see P7's rollback).
    const [{ n }] = (await this.dataSource.query(
      `SELECT count(*)::int AS n FROM kb_change_events
        WHERE chatbot_id = $1 AND user_id IS NOT NULL
          AND kind NOT IN ('book_regrouped', 'book_regroup_undone')
          AND "createdAt" > $2::timestamptz::timestamp`,
      [chatbotId, new Date(since).toISOString()],
    )) as Array<{ n: number }>;
    return n;
  }

  private async stagedChapters(job: KbBookRegroup): Promise<string[]> {
    const pairs = job.documents.filter((e) => e.newVersion);
    if (!pairs.length) return [];
    const rows = (await this.dataSource.query(
      `SELECT DISTINCT c.chapter_id FROM kb_document_chunks c
         JOIN unnest($1::uuid[], $2::int[]) AS v(document_id, version)
           ON v.document_id = c.document_id AND v.version = c.chunk_version
         JOIN kb_chapters ch ON ch.id = c.chapter_id AND ch.state = 'staged'
        WHERE c.chapter_id IS NOT NULL`,
      [pairs.map((e) => e.documentId), pairs.map((e) => e.newVersion)],
    )) as Array<{ chapter_id: string }>;
    // A staged chapter left with no passage (the model's merge, a boilerplate page) goes.
    const used = rows.map((r) => r.chapter_id);
    await this.dataSource.query(
      `DELETE FROM kb_chapters WHERE chatbot_id = $1 AND state = 'staged'
         AND NOT (id = ANY($2::uuid[]))`,
      [job.chatbotId, used],
    );
    return used;
  }

  private async gateValue(bot: BotRow): Promise<number> {
    const own = bot.settings?.retrieval?.declineSimilarity;
    if (typeof own === 'number') return own;
    let platform = DEFAULT_WHATSAPP_SETTINGS.retrieval;
    try {
      const [row] = (await this.dataSource.query(
        `SELECT value FROM global_settings WHERE name = $1`,
        [WHATSAPP_SETTINGS_NAME],
      )) as Array<{ value: Record<string, any> | null }>;
      platform = { ...platform, ...(row?.value?.retrieval ?? {}) };
    } catch {
      /* the defaults */
    }
    return Math.max(
      platform.minSimilarity,
      round(platform.declineSimilarity - BOOK_DECLINE_OFFSET, 3),
    );
  }

  private async hashesOf(
    ids: Array<string | undefined>,
  ): Promise<Map<string | undefined, string>> {
    const unique = [...new Set(ids.filter((id): id is string => !!id))];
    if (!unique.length) return new Map();
    const rows = (await this.dataSource.query(
      `SELECT id, text_hash FROM kb_document_chunks WHERE id = ANY($1::uuid[])`,
      [unique],
    )) as Array<{ id: string; text_hash: string }>;
    return new Map(rows.map((r) => [r.id, r.text_hash]));
  }

  private async corpusOf(documentId: string): Promise<KbCorpus> {
    const [doc] = (await this.dataSource.query(
      `SELECT corpus FROM kb_documents WHERE id = $1`,
      [documentId],
    )) as Array<{ corpus: KbCorpus }>;
    return doc?.corpus ?? KbCorpus.WHATSAPP_QA;
  }

  /** The document row follows the version that answers. */
  private async moveDocument(documentId: string, version: number) {
    await this.dataSource.query(
      `UPDATE kb_documents d
          SET chunk_version = $2,
              chunk_count = (SELECT count(*) FROM kb_document_chunks c
                              WHERE c.document_id = d.id AND c.chunk_version = $2),
              indexed_chunk_count = (SELECT count(*) FROM kb_document_chunks c
                                      WHERE c.document_id = d.id AND c.chunk_version = $2
                                        AND c.upload_status = 'success'),
              "updatedAt" = now()
        WHERE d.id = $1`,
      [documentId, version],
    );
  }

  private async stillRunning(id: string): Promise<boolean> {
    const [row] = (await this.dataSource.query(
      `SELECT state FROM kb_book_regroups WHERE id = $1`,
      [id],
    )) as Array<{ state: string }>;
    return row?.state === 'staging';
  }

  /** Saves the plan while the row is still in `state`; false when someone moved it on. */
  private async saveDocuments(
    id: string,
    documents: KbBookRegroupDocument[],
    state: string,
  ): Promise<boolean> {
    const updated = rowsOf(
      await this.dataSource.query(
        `UPDATE kb_book_regroups SET documents = $2::jsonb, heartbeat_at = now(), "updatedAt" = now()
          WHERE id = $1 AND state = $3 RETURNING id`,
        [id, JSON.stringify(documents), state],
      ),
    );
    return updated.length > 0;
  }
}

/** The rows of a write with RETURNING (TypeORM gives `[rows, affected]` for an UPDATE). */
function rowsOf(result: unknown): Array<Record<string, unknown>> {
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

function round(v: number, places = 4): number {
  const f = 10 ** places;
  return Math.round(v * f) / f;
}

export function undoOpen(
  job: Pick<KbBookRegroup, 'appliedAt'>,
  now = new Date(),
): boolean {
  if (!job.appliedAt) return false;
  return (
    now.getTime() - new Date(job.appliedAt).getTime() <
    REGROUP_UNDO_DAYS * 86_400_000
  );
}

/** A question-like probe from a passage: its opening words, about a sentence. */
export function probeOf(text: string): string | null {
  const flat = (text ?? '').replace(/\s+/g, ' ').trim();
  if (flat.length < 12) return null;
  const end = flat.slice(0, 160).search(/[.?!।](\s|$)/);
  const cut = end >= 20 ? flat.slice(0, end + 1) : flat.slice(0, 140);
  return cut.trim();
}
