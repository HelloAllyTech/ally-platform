import {
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { ExecutionManager } from '../../common/execution/execution-manager';
import { scheduledTaskRegistry } from '../../scheduler/registry/scheduled-task.registry';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { S3Service } from '../../aws/service/s3.service';
import { AppConfigService } from '../../config/config.service';
import { LoggerService } from '../../logger/logger.service';
import {
  ChatbotMedia,
  MediaFields,
  MediaKeys,
} from '../entity/chatbot-media.entity';
import {
  checkUpload,
  formatBytes,
  MEDIA_CAP_BYTES,
  MediaCheckError,
  MediaKind,
  safeName,
} from './media-check';
import { prepareMedia, PreparedMedia } from './media-convert';
import { fillCopy, MEDIA_REFUSALS } from './media-copy';
import { suitsLanguage } from './media-fit';

/** Dashboard links (thumbnails, Try it), like bot images. */
const DASHBOARD_LINK_SECONDS = 15 * 60;
/** Chat page and Inbox links: made fresh each time a conversation loads (MM1-STEP0). */
export const PAGE_LINK_SECONDS = 60 * 60;
/** At most this many items are offered to one run. */
export const MAX_OFFERED = 20;
/** The "may not have fitted" note: sends from the last 30 days, the last 5 shown. */
const MISMATCH_DAYS = 30;
const MISMATCH_EXAMPLES = 5;

export type MediaStatus = 'live' | 'new' | 'changed' | 'removed';

/** One item as the dashboard and CP1 see it (CHUNK-MM1-NOTES, "the library's data shape"). */
export interface ChatbotMediaItem extends MediaFields {
  id: string;
  chatbotId: string;
  kind: MediaKind;
  file: {
    name: string;
    mimeType: string;
    sizeBytes: number;
    durationSec: number | null;
    width: number | null;
    height: number | null;
  };
  sourceDocumentId: string | null;
  mismatchCount: number;
  status: MediaStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ChatbotMediaView extends ChatbotMediaItem {
  /** A 15-minute signed thumbnail (photos, videos), or null. */
  thumbUrl: string | null;
  mismatchExamples: string[];
}

export interface MediaLinks {
  main: string;
  page: string | null;
  poster: string | null;
  thumb: string | null;
}

/** One item a run may attach: `ref` is what the model names (TEXTS-MM1 §6b). */
export interface OfferedMedia {
  ref: string;
  id: string;
  kind: MediaKind;
  title: string;
  sendWhen: string;
}

/** A published item ready to go out with a reply: what every channel needs. */
export interface SendableMedia extends MediaFields {
  id: string;
  kind: MediaKind;
  bucket: string;
  keys: MediaKeys;
  mimeType: string;
  /** The main file's size: what WhatsApp is told. */
  mainBytes: number;
  fileName: string;
  durationSec: number | null;
  width: number | null;
  height: number | null;
}

export type MediaPatch = Partial<
  Pick<
    MediaFields,
    'title' | 'sendWhen' | 'caption' | 'altText' | 'languages' | 'active'
  >
>;

/** A refusal the dashboard shows as its heading and line (TEXTS-MM1 §2b). */
export function mediaRefusal(error: MediaCheckError): HttpException {
  const [heading, line] = MEDIA_REFUSALS[error.code];
  const status =
    error.code === 'too_big' || error.code === 'too_big_after'
      ? HttpStatus.PAYLOAD_TOO_LARGE
      : error.code === 'over_cap' || error.code === 'duplicate'
        ? HttpStatus.CONFLICT
        : HttpStatus.UNPROCESSABLE_ENTITY;
  return new HttpException(
    {
      statusCode: status,
      code: error.code,
      values: error.values,
      heading,
      message: fillCopy(line, error.values),
    },
    status,
  );
}

const fieldsOf = (row: ChatbotMedia): MediaFields => ({
  title: row.title,
  sendWhen: row.sendWhen,
  caption: row.caption,
  altText: row.altText,
  languages: [...(row.languages ?? [])].sort(),
  active: row.active,
});

/**
 * Field by field: `live` comes back from jsonb, whose key order isn't ours, so the objects must
 * never be compared as JSON strings. Languages in any order; a missing caption or alt is null.
 */
const sameFields = (a: MediaFields, b: MediaFields) =>
  a.title === b.title &&
  a.sendWhen === b.sendWhen &&
  (a.caption ?? null) === (b.caption ?? null) &&
  (a.altText ?? null) === (b.altText ?? null) &&
  Boolean(a.active) === Boolean(b.active) &&
  [...(a.languages ?? [])].sort().join(',') ===
    [...(b.languages ?? [])].sort().join(',');

/** A removal already published: hidden everywhere, waiting for the daily purge. */
const isPurgeable = (row: Pick<ChatbotMedia, 'removedAt' | 'live'>) =>
  Boolean(row.removedAt) && !row.live;

/** The fields people get: the published copy, or for Try it the owner's current ones. */
const fieldsFor = (row: ChatbotMedia, draft: boolean): MediaFields | null =>
  draft ? fieldsOf(row) : row.live;

export function statusOf(
  row: Pick<ChatbotMedia, 'removedAt' | 'live'> & ChatbotMedia,
): MediaStatus {
  if (row.removedAt) return 'removed';
  if (!row.live) return 'new';
  return sameFields(fieldsOf(row), row.live) ? 'live' : 'changed';
}

/** A short, stable reference for the model: `m` and the id's first hex digits, unique per list. */
export function refsFor(ids: string[]): Map<string, string> {
  const plain = ids.map((id) => id.replace(/-/g, '').toLowerCase());
  for (let n = 4; n <= 32; n++) {
    const refs = plain.map((p) => `m${p.slice(0, n)}`);
    if (new Set(refs).size === refs.length) {
      return new Map(ids.map((id, i) => [id, refs[i]]));
    }
  }
  return new Map(ids.map((id) => [id, `m${id}`]));
}

/** Whether an item's published copy may be offered at all. */
export function offerable(live: MediaFields | null, kind: MediaKind): boolean {
  return Boolean(
    live &&
    live.active &&
    live.sendWhen.trim() &&
    live.title.trim() &&
    (kind !== 'image' || (live.altText ?? '').trim()),
  );
}

/**
 * The assistant's media library (MM1): "What it knows → What it can send". Uploads come through
 * here: checked by their bytes, converted (`media-convert`), and stored privately in the audio
 * bucket under `assistant-media/<chatbot>/<id>/`. Edits stage until Publish changes on a live
 * assistant (`pendingMedia` / `publishMedia`, called by the working copy); people only ever get the
 * `live` copy.
 */
@Injectable()
export class MediaLibraryService implements OnModuleInit {
  private readonly logger = LoggerService.getInstance(MediaLibraryService.name);

  constructor(
    @InjectRepository(ChatbotMedia)
    private readonly media: Repository<ChatbotMedia>,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly config: AppConfigService,
    @Optional() private readonly s3?: S3Service,
  ) {}

  onModuleInit(): void {
    scheduledTaskRegistry.register('daily', 'assistant-media-purge', () =>
      this.purgeRemoved().then(() => undefined),
    );
  }

  private bucket(): string {
    const bucket = this.config.s3.audioBucket;
    if (!bucket || !this.s3) {
      throw new HttpException(
        {
          statusCode: HttpStatus.SERVICE_UNAVAILABLE,
          code: 'no_storage',
          message: "Files can't be stored in this environment.",
        },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    return bucket;
  }

  // ── reading ────────────────────────────────────────────────────────────

  async list(chatbotId: string): Promise<{
    items: ChatbotMediaView[];
    usedBytes: number;
    capBytes: number;
  }> {
    const rows = (
      await this.media.find({
        where: { chatbotId },
        order: { createdAt: 'ASC' },
      })
    ).filter((r) => !isPurgeable(r));
    const notes = await this.mismatchNotes(rows);
    const items = await Promise.all(
      rows.map(async (row) => ({
        ...this.view(row, notes.get(row.id)?.count ?? 0),
        thumbUrl:
          row.keys.thumb && this.s3
            ? await this.sign(
                row.bucket,
                row.keys.thumb,
                DASHBOARD_LINK_SECONDS,
              )
            : null,
        mismatchExamples: notes.get(row.id)?.examples ?? [],
      })),
    );
    return {
      items,
      usedBytes: rows.reduce((sum, r) => sum + r.sizeBytes, 0),
      capBytes: MEDIA_CAP_BYTES,
    };
  }

  async get(chatbotId: string, mediaId: string): Promise<ChatbotMedia> {
    const row = await this.media.findOne({ where: { id: mediaId, chatbotId } });
    if (!row || isPurgeable(row)) throw new NotFoundException('No such file');
    return row;
  }

  /** For CP1's welcome slot: the published item, or null (removed, off, never published). */
  async liveItem(
    chatbotId: string,
    mediaId: string,
  ): Promise<SendableMedia | null> {
    const row = await this.media.findOne({ where: { id: mediaId, chatbotId } });
    if (!row || row.removedAt || !row.live?.active) return null;
    return this.sendable(row);
  }

  view(row: ChatbotMedia, mismatchCount = 0): ChatbotMediaItem {
    return {
      id: row.id,
      chatbotId: row.chatbotId,
      kind: row.kind,
      ...fieldsOf(row),
      file: {
        name: row.fileName,
        mimeType: row.mimeType,
        sizeBytes: row.sizeBytes,
        durationSec: row.durationSec,
        width: row.width,
        height: row.height,
      },
      sourceDocumentId: row.sourceDocumentId,
      mismatchCount,
      status: statusOf(row),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  /** Signed links to an item's parts. */
  async links(
    row: Pick<ChatbotMedia, 'bucket' | 'keys'>,
    seconds = PAGE_LINK_SECONDS,
  ): Promise<MediaLinks> {
    const sign = (key?: string) =>
      key ? this.sign(row.bucket, key, seconds) : Promise.resolve(null);
    const [main, page, poster, thumb] = await Promise.all([
      this.sign(row.bucket, row.keys.main, seconds),
      sign(row.keys.page),
      sign(row.keys.poster),
      sign(row.keys.thumb),
    ]);
    return { main, page, poster, thumb };
  }

  private async sign(bucket: string, key: string, seconds: number) {
    if (!this.s3) throw new Error('No storage');
    return this.s3.generatePresignedUrl({
      bucket,
      key,
      operation: 'get',
      expiresIn: seconds,
    });
  }

  // ── adding ─────────────────────────────────────────────────────────────

  /** Check, convert and store one upload. The new item has no "Send this when…" yet: not offered. */
  async upload(
    chatbotId: string,
    file: { buffer: Buffer; originalname?: string },
    userId: number | null,
  ): Promise<ChatbotMediaItem> {
    const name = safeName(file.originalname ?? '');
    try {
      const sniffed = checkUpload(file.buffer, name);
      await this.refuseDuplicate(chatbotId, file.buffer);
      await this.refuseOverCap(chatbotId, file.buffer.length);
      const prepared = await prepareMedia(file.buffer, sniffed);
      return this.store(chatbotId, prepared, {
        fileName: name,
        title: titleFrom(name),
        createdBy: userId,
        sourceDocumentId: null,
      });
    } catch (error) {
      if (error instanceof MediaCheckError) throw mediaRefusal(error);
      throw error;
    }
  }

  /** The assistant's own uploaded documents, for "Choose from your documents" (PDFs can be added). */
  async documents(chatbotId: string): Promise<
    {
      id: string;
      title: string;
      fileName: string | null;
      sizeBytes: number | null;
      isPdf: boolean;
      alreadyAdded: boolean;
    }[]
  > {
    const rows = (await this.dataSource.query(
      `SELECT d.id, d.title, d.file_name, d.content_type, d.size_bytes,
              EXISTS (SELECT 1 FROM chatbot_media m
                       WHERE m.chatbot_id = $1 AND m.source_document_id = d.id) AS added
         FROM kb_documents d
        WHERE d.file_url IS NOT NULL AND d.archived_at IS NULL
          AND (d.owner_chatbot_id = $1
               OR d.id IN (SELECT cd.document_id FROM chatbot_documents cd
                            WHERE cd.chatbot_id = $1))
        ORDER BY d.title
        LIMIT 200`,
      [chatbotId],
    )) as {
      id: string;
      title: string;
      file_name: string | null;
      content_type: string | null;
      size_bytes: string | number | null;
      added: boolean;
    }[];
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      fileName: r.file_name,
      sizeBytes: r.size_bytes == null ? null : Number(r.size_bytes),
      isPdf: r.content_type === 'application/pdf',
      alreadyAdded: Boolean(r.added),
    }));
  }

  /** One of the assistant's own PDFs, copied into the library (so removing the source keeps it). */
  async fromDocument(
    chatbotId: string,
    documentId: string,
    userId: number | null,
  ): Promise<ChatbotMediaItem> {
    const rows = (await this.dataSource.query(
      `SELECT d.id, d.title, d.file_url, d.file_name, d.content_type
         FROM kb_documents d
        WHERE d.id = $2 AND d.archived_at IS NULL
          AND (d.owner_chatbot_id = $1
               OR d.id IN (SELECT cd.document_id FROM chatbot_documents cd
                            WHERE cd.chatbot_id = $1))`,
      [chatbotId, documentId],
    )) as {
      id: string;
      title: string;
      file_url: string | null;
      file_name: string | null;
      content_type: string | null;
    }[];
    const doc = rows[0];
    if (!doc) throw new NotFoundException('No such document');
    try {
      const already = await this.media.findOne({
        where: { chatbotId, sourceDocumentId: doc.id },
      });
      if (already) {
        throw new MediaCheckError('duplicate', { title: already.title });
      }
      const at = doc.file_url && this.s3?.parseS3Url(doc.file_url);
      if (!at || doc.content_type !== 'application/pdf') {
        throw new MediaCheckError('not_pdf');
      }
      const bytes = await this.s3!.getObjectBuffer(at);
      const sniffed = checkUpload(bytes, doc.file_name ?? `${doc.title}.pdf`);
      if (sniffed.kind !== 'document') throw new MediaCheckError('not_pdf');
      await this.refuseDuplicate(chatbotId, bytes);
      await this.refuseOverCap(chatbotId, bytes.length);
      const prepared = await prepareMedia(bytes, sniffed);
      return this.store(chatbotId, prepared, {
        fileName: safeName(doc.file_name ?? `${doc.title}.pdf`),
        title: doc.title.slice(0, 80),
        createdBy: userId,
        sourceDocumentId: doc.id,
      });
    } catch (error) {
      if (error instanceof MediaCheckError) throw mediaRefusal(error);
      throw error;
    }
  }

  private async refuseDuplicate(chatbotId: string, bytes: Buffer) {
    const { createHash } = await import('crypto');
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const same = await this.media.findOne({ where: { chatbotId, sha256 } });
    if (same) throw new MediaCheckError('duplicate', { title: same.title });
  }

  /** Refuses when even the upload's own size wouldn't fit (the stored parts are checked after). */
  private async refuseOverCap(chatbotId: string, adding: number) {
    const used = await this.usedBytes(chatbotId);
    if (used + adding > MEDIA_CAP_BYTES) {
      throw new MediaCheckError('over_cap', {
        left: formatBytes(Math.max(0, MEDIA_CAP_BYTES - used)),
      });
    }
  }

  async usedBytes(chatbotId: string): Promise<number> {
    const rows = (await this.dataSource.query(
      `SELECT COALESCE(SUM(size_bytes), 0)::bigint AS used FROM chatbot_media WHERE chatbot_id = $1`,
      [chatbotId],
    )) as { used: string | number }[];
    return Number(rows[0]?.used ?? 0);
  }

  private async store(
    chatbotId: string,
    prepared: PreparedMedia,
    meta: {
      fileName: string;
      title: string;
      createdBy: number | null;
      sourceDocumentId: string | null;
    },
  ): Promise<ChatbotMediaItem> {
    const bucket = this.bucket();
    const total = prepared.parts.reduce((sum, p) => sum + p.bytes.length, 0);
    const used = await this.usedBytes(chatbotId);
    if (used + total > MEDIA_CAP_BYTES) {
      throw new MediaCheckError('over_cap', {
        left: formatBytes(Math.max(0, MEDIA_CAP_BYTES - used)),
      });
    }
    // `chatbots` has no tenant column: the tenant comes from the request, as for bot images.
    const tenantId = ExecutionManager.getTenantId() ?? null;
    const row = this.media.create({
      chatbotId,
      tenantId,
      kind: prepared.kind,
      title: meta.title,
      sendWhen: '',
      caption: null,
      altText: null,
      languages: [],
      active: true,
      live: null,
      removedAt: null,
      mismatchSince: null,
      bucket,
      keys: { main: '' },
      mimeType: prepared.mimeType,
      sizeBytes: total,
      mainBytes: prepared.parts.find((p) => p.suffix.startsWith('main.'))!.bytes
        .length,
      durationSec: prepared.durationSec,
      width: prepared.width,
      height: prepared.height,
      sha256: prepared.sha256,
      fileName: meta.fileName,
      sourceDocumentId: meta.sourceDocumentId,
      createdBy: meta.createdBy,
    });
    const saved = await this.media.save(row);
    const keys: MediaKeys = { main: '' };
    try {
      for (const part of prepared.parts) {
        const key = `assistant-media/${chatbotId}/${saved.id}/${part.suffix}`;
        await this.s3!.uploadStream({
          Bucket: bucket,
          Key: key,
          Body: part.bytes,
          ContentType: part.contentType,
          ContentDisposition:
            part.suffix === 'main.pdf'
              ? `inline; filename="${asciiName(meta.fileName)}"`
              : undefined,
        });
        const slot = part.suffix.split('.')[0] as keyof MediaKeys;
        keys[slot] = key;
      }
    } catch (error) {
      await this.media.delete({ id: saved.id });
      await this.deleteFiles({ bucket, keys });
      throw error;
    }
    saved.keys = keys;
    await this.media.update({ id: saved.id }, { keys });
    return this.view(saved);
  }

  // ── editing ────────────────────────────────────────────────────────────

  async update(
    chatbotId: string,
    mediaId: string,
    patch: MediaPatch,
  ): Promise<ChatbotMediaItem> {
    const row = await this.get(chatbotId, mediaId);
    const next = { ...fieldsOf(row), ...cleanPatch(patch, row.kind) };
    const lineChanged = next.sendWhen !== row.sendWhen;
    const changes: Partial<ChatbotMedia> = {
      title: next.title,
      sendWhen: next.sendWhen,
      caption: next.caption,
      altText: next.altText,
      languages: next.languages,
      active: next.active,
      // A new line starts the "may not have fitted" count again (TEXTS-MM1 §1c).
      ...(lineChanged ? { mismatchSince: new Date() } : {}),
    };
    if (!(await this.staged(chatbotId))) changes.live = next;
    await this.media.update({ id: row.id }, changes);
    return this.view(await this.get(chatbotId, mediaId));
  }

  /**
   * Remove an item. Never published, or the assistant isn't live: gone at once with its files.
   * Otherwise it waits for Publish changes, and `restore` undoes it until then.
   */
  async remove(chatbotId: string, mediaId: string): Promise<void> {
    const row = await this.get(chatbotId, mediaId);
    if (!row.live || !(await this.staged(chatbotId))) {
      await this.media.delete({ id: row.id });
      await this.deleteFiles(row);
      return;
    }
    await this.media.update({ id: row.id }, { removedAt: new Date() });
  }

  async restore(chatbotId: string, mediaId: string): Promise<ChatbotMediaItem> {
    const row = await this.get(chatbotId, mediaId);
    await this.media.update({ id: row.id }, { removedAt: null });
    return this.view({ ...row, removedAt: null } as ChatbotMedia);
  }

  /** Daily: published removals lose their row and files (sends that named them go with them). */
  async purgeRemoved(): Promise<number> {
    const rows = await this.media
      .createQueryBuilder('m')
      .where('m.removed_at IS NOT NULL AND m.live IS NULL')
      .limit(200)
      .getMany();
    for (const row of rows) {
      await this.deleteFiles(row);
      await this.media.delete({ id: row.id });
    }
    return rows.length;
  }

  private async deleteFiles(row: Pick<ChatbotMedia, 'bucket' | 'keys'>) {
    if (!this.s3) return;
    for (const key of Object.values(row.keys).filter(Boolean)) {
      await this.s3
        .deleteObject({ bucket: row.bucket, key: key as string })
        .catch((error: unknown) =>
          this.logger.warn(
            `Media file not deleted: ${error instanceof Error ? error.message : 'unknown'}`,
          ),
        );
    }
  }

  /** Whether edits wait for Publish changes: as `WorkingCopyService.isLive`. */
  async staged(chatbotId: string): Promise<boolean> {
    const rows = (await this.dataSource.query(
      `SELECT (c.status <> 'draft'
               OR EXISTS (SELECT 1 FROM bot_drafts d WHERE d.chatbot_id = c.id
                           AND (d.live_at IS NOT NULL OR d.status = 'published'))) AS staged
         FROM chatbots c WHERE c.id = $1`,
      [chatbotId],
    )) as { staged: boolean }[];
    return Boolean(rows[0]?.staged);
  }

  // ── what a run may attach ──────────────────────────────────────────────

  /**
   * The active items that suit this language, by reference (at most 20): the published copy, or
   * with `draft` (Try it, which tests the unpublished changes) the owner's current fields.
   */
  async offerFor(
    chatbotId: string,
    language: string | null,
    { draft = false }: { draft?: boolean } = {},
  ): Promise<OfferedMedia[]> {
    const rows = await this.media.find({
      where: { chatbotId },
      order: { createdAt: 'ASC' },
    });
    const usable = rows.filter((r) => {
      const fields = fieldsFor(r, draft);
      return (
        !r.removedAt &&
        offerable(fields, r.kind) &&
        suitsLanguage(fields!.languages, language)
      );
    });
    const refs = refsFor(rows.map((r) => r.id));
    return usable.slice(0, MAX_OFFERED).map((r) => ({
      ref: refs.get(r.id)!,
      id: r.id,
      kind: r.kind,
      title: fieldsFor(r, draft)!.title,
      sendWhen: fieldsFor(r, draft)!.sendWhen,
    }));
  }

  /** The item a model's `ref` names, among this assistant's offerable items. */
  async resolveRef(
    chatbotId: string,
    ref: string,
    { draft = false }: { draft?: boolean } = {},
  ): Promise<{ item: OfferedMedia | null; offered: OfferedMedia[] }> {
    const offered = await this.offerFor(chatbotId, null, { draft });
    const wanted = ref.trim().toLowerCase();
    return { item: offered.find((o) => o.ref === wanted) ?? null, offered };
  }

  /** An item as it goes out now; null if removed, off, or (unless `draft`) never published. */
  async sendableById(
    chatbotId: string,
    mediaId: string,
    { draft = false }: { draft?: boolean } = {},
  ): Promise<SendableMedia | null> {
    const row = await this.media.findOne({ where: { id: mediaId, chatbotId } });
    if (!row || row.removedAt || !offerable(fieldsFor(row, draft), row.kind)) {
      return null;
    }
    return this.sendable(row, draft);
  }

  private sendable(row: ChatbotMedia, draft = false): SendableMedia {
    const live = fieldsFor(row, draft)!;
    return {
      id: row.id,
      kind: row.kind,
      ...live,
      bucket: row.bucket,
      keys: row.keys,
      mimeType: row.mimeType,
      mainBytes: row.mainBytes,
      fileName: row.fileName,
      durationSec: row.durationSec,
      width: row.width,
      height: row.height,
    };
  }

  // ── sends ──────────────────────────────────────────────────────────────

  async sentIn(conversationId: string, mediaId: string): Promise<boolean> {
    const rows = (await this.dataSource.query(
      `SELECT 1 FROM chatbot_media_sends WHERE conversation_id = $1 AND media_id = $2 LIMIT 1`,
      [conversationId, mediaId],
    )) as unknown[];
    return rows.length > 0;
  }

  /** One file that went with a reply. Never throws: the reply has gone. */
  async recordSend(send: {
    chatbotId: string;
    mediaId: string;
    conversationId: string;
    runId: string | null;
    channel: 'page' | 'whatsapp';
    fitted: boolean;
    question: string;
    reply: string;
  }): Promise<void> {
    try {
      await this.dataSource.query(
        `INSERT INTO chatbot_media_sends
           (chatbot_id, media_id, conversation_id, run_id, channel, fitted, question, reply)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          send.chatbotId,
          send.mediaId,
          send.conversationId.slice(0, 80),
          send.runId?.slice(0, 80) ?? null,
          send.channel,
          send.fitted,
          send.question.slice(0, 500),
          send.reply.slice(0, 1000),
        ],
      );
      if (!send.fitted) {
        this.logger.info(
          `media_mismatch chatbot=${send.chatbotId} media=${send.mediaId} channel=${send.channel}`,
        );
      }
    } catch (error) {
      this.logger.warn(
        `Media send not recorded: ${error instanceof Error ? error.message : 'unknown'}`,
      );
    }
  }

  /** Each item's "may not have fitted" count and its last examples (TEXTS-MM1 §1c). */
  private async mismatchNotes(
    rows: ChatbotMedia[],
  ): Promise<Map<string, { count: number; examples: string[] }>> {
    const notes = new Map<string, { count: number; examples: string[] }>();
    if (!rows.length) return notes;
    const found = (await this.dataSource.query(
      `SELECT s.media_id, s.question
         FROM chatbot_media_sends s JOIN chatbot_media m ON m.id = s.media_id
        WHERE s.media_id = ANY($1::uuid[]) AND s.fitted = false
          AND s.created_at > GREATEST(now() - ($2 || ' days')::interval,
                                      COALESCE(m.mismatch_since, '-infinity'))
        ORDER BY s.created_at DESC`,
      [rows.map((r) => r.id), String(MISMATCH_DAYS)],
    )) as { media_id: string; question: string | null }[];
    for (const f of found) {
      const note = notes.get(f.media_id) ?? { count: 0, examples: [] };
      note.count += 1;
      if (note.examples.length < MISMATCH_EXAMPLES && f.question) {
        note.examples.push(f.question);
      }
      notes.set(f.media_id, note);
    }
    return notes;
  }
}

// ── Publish changes (called by the working copy with its own manager) ─────

export interface MediaPendingLine {
  id: string;
  title: string;
  change: 'added' | 'changed' | 'turned_on' | 'turned_off' | 'removed';
}

/** The library's changes waiting for Publish changes, one line per item (TEXTS-MM1 §1e). */
export async function pendingMedia(
  manager: EntityManager,
  chatbotId: string,
): Promise<MediaPendingLine[]> {
  const rows = (await manager.query(
    `SELECT id, title, send_when, caption, alt_text, languages, active, live, removed_at
       FROM chatbot_media WHERE chatbot_id = $1 ORDER BY "createdAt"`,
    [chatbotId],
  )) as {
    id: string;
    title: string;
    send_when: string;
    caption: string | null;
    alt_text: string | null;
    languages: string[];
    active: boolean;
    live: MediaFields | null;
    removed_at: Date | null;
  }[];
  const lines: MediaPendingLine[] = [];
  for (const r of rows) {
    const draft: MediaFields = {
      title: r.title,
      sendWhen: r.send_when,
      caption: r.caption,
      altText: r.alt_text,
      languages: [...(r.languages ?? [])].sort(),
      active: r.active,
    };
    if (r.removed_at) {
      if (r.live)
        lines.push({ id: r.id, title: r.live.title, change: 'removed' });
      continue;
    }
    if (!r.live) {
      lines.push({ id: r.id, title: r.title, change: 'added' });
      continue;
    }
    if (sameFields(draft, r.live)) continue;
    const onlySwitch =
      draft.active !== r.live.active &&
      sameFields({ ...draft, active: r.live.active }, r.live);
    lines.push({
      id: r.id,
      title: r.title,
      change: onlySwitch
        ? draft.active
          ? 'turned_on'
          : 'turned_off'
        : 'changed',
    });
  }
  return lines;
}

/**
 * Publish the library: drafts become live; a staged removal loses its live copy, so nobody can get
 * it any more, and the daily purge deletes its row and files (`purgeRemoved`).
 */
export async function publishMedia(
  manager: EntityManager,
  chatbotId: string,
): Promise<void> {
  await manager.query(
    `UPDATE chatbot_media SET live = NULL, "updatedAt" = now()
      WHERE chatbot_id = $1 AND removed_at IS NOT NULL`,
    [chatbotId],
  );
  await manager.query(
    `UPDATE chatbot_media
        SET live = jsonb_build_object(
              'title', title, 'sendWhen', send_when, 'caption', caption, 'altText', alt_text,
              'languages', to_jsonb(ARRAY(SELECT unnest(languages) ORDER BY 1)), 'active', active),
            "updatedAt" = now()
      WHERE chatbot_id = $1 AND removed_at IS NULL`,
    [chatbotId],
  );
}

// ── helpers ──────────────────────────────────────────────────────────────

function titleFrom(name: string): string {
  const stem = name
    .replace(/\.[a-z0-9]{1,5}$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();
  const title = stem ? stem[0].toUpperCase() + stem.slice(1) : 'Untitled file';
  return title.slice(0, 80);
}

function asciiName(name: string): string {
  return name
    .replace(/[^\x20-\x7e]/g, '_')
    .replace(/"/g, "'")
    .slice(0, 120);
}

const LANGUAGE_CODE = /^[a-z]{2,3}$/;

/** A patch, trimmed and checked. Throws 400 with the approved line for a missing required field. */
export function cleanPatch(patch: MediaPatch, kind: MediaKind): MediaPatch {
  const out: MediaPatch = {};
  const bad = (field: string, message: string) =>
    new HttpException(
      { statusCode: 400, code: 'invalid', field, message },
      HttpStatus.BAD_REQUEST,
    );
  if (patch.title !== undefined) {
    const title = String(patch.title).replace(/\s+/g, ' ').trim();
    if (!title || title.length > 80)
      throw bad('title', 'A title of up to 80 characters.');
    out.title = title;
  }
  if (patch.sendWhen !== undefined) {
    const line = String(patch.sendWhen).replace(/\s+/g, ' ').trim();
    if (!line) {
      throw bad(
        'sendWhen',
        'Say when to send it, so your good bot knows the right moment.',
      );
    }
    if (line.length > 160) throw bad('sendWhen', 'Up to 160 characters.');
    out.sendWhen = line;
  }
  if (patch.caption !== undefined) {
    const caption = patch.caption === null ? '' : String(patch.caption).trim();
    if (caption.length > 1024) throw bad('caption', 'Up to 1024 characters.');
    out.caption = caption || null;
  }
  if (patch.altText !== undefined) {
    const alt =
      patch.altText === null
        ? ''
        : String(patch.altText).replace(/\s+/g, ' ').trim();
    if (!alt && kind === 'image') {
      throw bad(
        'altText',
        'Describe the photo, so everyone can follow your reply.',
      );
    }
    if (alt.length > 250) throw bad('altText', 'Up to 250 characters.');
    out.altText = alt || null;
  }
  if (patch.languages !== undefined) {
    if (!Array.isArray(patch.languages))
      throw bad('languages', 'A list of language codes.');
    const codes = [
      ...new Set(patch.languages.map((l) => String(l).trim().toLowerCase())),
    ];
    if (codes.some((c) => !LANGUAGE_CODE.test(c)) || codes.length > 20) {
      throw bad('languages', 'A list of language codes.');
    }
    out.languages = codes.sort();
  }
  if (patch.active !== undefined) out.active = Boolean(patch.active);
  return out;
}
