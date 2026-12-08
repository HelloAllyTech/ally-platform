import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { WaHandledBy } from '../../whatsapp/enum/whatsapp.enum';
import { LoggerService } from '../../logger/logger.service';
import { isFailedRun } from '../engine/agent-runtime';
import type { ChatbotDecision } from '../engine/chatbot-engine.types';
import { atRiskWithin24h } from './at-risk';
import { formatBytes } from './media-check';
import { fitsLine, suitsLanguage } from './media-fit';
import {
  MediaLibraryService,
  PAGE_LINK_SECONDS,
  SendableMedia,
} from './media-library.service';

/** The tool's name; kept here as a string so this file needs nothing from agent-tools. */
const SEND_MEDIA = 'send_media';

/** A file as the chat page and the Inbox show it (TEXTS-MM1 §4): links signed for an hour. */
export interface PublicMedia {
  id: string;
  kind: SendableMedia['kind'];
  title: string;
  caption: string | null;
  alt: string | null;
  url: string;
  /** Photos: the WebP the page shows (`url` is the JPEG). */
  pageUrl: string | null;
  /** Videos: the poster. */
  posterUrl: string | null;
  fileName: string;
  size: string;
  durationSec: number | null;
  width: number | null;
  height: number | null;
}

/** Where a reply's file is kept on its stored message, so a reload shows it again. */
export const PAGE_MEDIA = 'page_media';

/**
 * Whether a reply may carry a file at all (MM1 §2): only a normal answer or clarifying question from
 * a run that finished. Never with a crisis, emergency, safeguarding, upset, limit, blocked, off,
 * refusal (decline), hand-over, held, conflict or run-failed reply, and never on a template.
 */
export function mediaAllowedFor(decision: ChatbotDecision): boolean {
  if (!decision.agent || isFailedRun(decision.agent)) return false;
  if (
    decision.handledBy !== WaHandledBy.RAG &&
    decision.handledBy !== WaHandledBy.CLARIFIED
  ) {
    return false;
  }
  return !(
    decision.crisis ||
    decision.clientRisk ||
    decision.safeguarding ||
    decision.upset ||
    decision.limited ||
    decision.blocked ||
    decision.off ||
    decision.held ||
    decision.handover ||
    decision.conflict
  );
}

/**
 * MM1: after a reply is checked, the one library item its run chose, if it may go: the reply may
 * carry a file, the item is still published and on, it suits the reply's language, and the person
 * wasn't flagged at risk during the run. Records the send (with whether it fitted its line, for the
 * owner's note). Never throws: a file that can't go leaves the reply as it is.
 */
@Injectable()
export class MediaDeliveryService {
  private readonly logger = LoggerService.getInstance(
    MediaDeliveryService.name,
  );

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly library: MediaLibraryService,
  ) {}

  async forReply(input: {
    chatbotId: string;
    conversationId: string;
    contactId: string | null;
    decision: ChatbotDecision;
    question: string;
    channel: 'page' | 'whatsapp' | 'preview';
    /** False when the caller records the send itself once it went (WhatsApp: `recordSent`). */
    record?: boolean;
  }): Promise<SendableMedia | null> {
    const { decision } = input;
    try {
      if (!mediaAllowedFor(decision)) return null;
      const runId = decision.agent!.runId;
      const rows = (await this.dataSource.query(
        `SELECT result FROM tool_runs
          WHERE run_id = $1 AND chatbot_id = $2 AND tool = $3 AND status = 'ok'
          ORDER BY step LIMIT 1`,
        [runId, input.chatbotId, SEND_MEDIA],
      )) as { result: { media_id?: string } | null }[];
      const mediaId = rows[0]?.result?.media_id;
      if (!mediaId) return null;
      const item = await this.library.sendableById(input.chatbotId, mediaId, {
        draft: input.channel === 'preview',
      });
      if (!item) return null;
      if (!suitsLanguage(item.languages, decision.language ?? null))
        return null;
      if (
        input.channel !== 'preview' &&
        (await atRiskWithin24h(
          this.dataSource,
          input.conversationId,
          input.contactId,
        ))
      ) {
        return null;
      }
      if (input.channel !== 'preview' && input.record !== false) {
        await this.recordSent(item, {
          chatbotId: input.chatbotId,
          conversationId: input.conversationId,
          runId,
          channel: input.channel,
          question: input.question,
          reply: decision.body,
        });
      }
      return item;
    } catch (error) {
      this.logger.warn(
        `Media not attached: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      return null;
    }
  }

  /** A file that went: for "already sent", and whether it fitted its line (the owner's note). */
  async recordSent(
    item: Pick<SendableMedia, 'id' | 'sendWhen'>,
    send: {
      chatbotId: string;
      conversationId: string;
      runId: string | null;
      channel: 'page' | 'whatsapp';
      question: string;
      reply: string;
    },
  ): Promise<void> {
    await this.library.recordSend({
      chatbotId: send.chatbotId,
      mediaId: item.id,
      conversationId: send.conversationId,
      runId: send.runId,
      channel: send.channel,
      fitted: fitsLine(item.sendWhen, {
        question: send.question,
        reply: send.reply,
      }),
      question: send.question,
      reply: send.reply,
    });
  }

  /** The file on a stored reply's attachments, so the Inbox shows it ("Sent: {title}"). */
  async attachToMessage(messageId: string, item: SendableMedia): Promise<void> {
    try {
      await this.dataSource.query(
        `UPDATE chatbot_messages
            SET attachments = COALESCE(attachments, '[]'::jsonb) || $2::jsonb
          WHERE id = $1`,
        [
          messageId,
          JSON.stringify([
            {
              kind: item.kind,
              key: item.keys.main,
              mimeType: item.mimeType,
              sizeBytes: item.mainBytes,
              filename: item.kind === 'document' ? item.fileName || null : null,
              caption: item.caption ?? null,
              durationSec: item.durationSec ?? null,
              libraryTitle: item.title,
              libraryId: item.id,
            },
          ]),
        ],
      );
    } catch (error) {
      this.logger.warn(
        `Media not recorded on message ${messageId}: ${error instanceof Error ? error.message : 'unknown'}`,
      );
    }
  }

  /** An item as the page and Inbox show it, with fresh links. Null if its files can't be signed. */
  async publicView(
    item: Pick<
      SendableMedia,
      | 'id'
      | 'kind'
      | 'title'
      | 'caption'
      | 'altText'
      | 'bucket'
      | 'keys'
      | 'fileName'
      | 'mainBytes'
      | 'durationSec'
      | 'width'
      | 'height'
    >,
  ): Promise<PublicMedia | null> {
    try {
      const links = await this.library.links(item, PAGE_LINK_SECONDS);
      return {
        id: item.id,
        kind: item.kind,
        title: item.title,
        caption: item.caption,
        alt: item.altText,
        url: links.main,
        pageUrl: item.kind === 'image' ? links.page : null,
        posterUrl: item.kind === 'video' ? links.poster : null,
        fileName: item.fileName,
        size: formatBytes(item.mainBytes),
        durationSec: item.durationSec,
        width: item.width,
        height: item.height,
      };
    } catch (error) {
      this.logger.warn(
        `Media links not signed: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      return null;
    }
  }

  /**
   * A stored reply's file, for a reload: the item as it is now. A file removed or turned off since
   * still shows (it was sent); one deleted altogether is gone.
   */
  async storedView(
    chatbotId: string,
    stored: { id?: string; title?: string } | undefined,
  ): Promise<PublicMedia | null> {
    if (!stored?.id) return null;
    const row = await this.library.get(chatbotId, stored.id).catch(() => null);
    if (!row) return null;
    const fields = row.live ?? row;
    return this.publicView({
      id: row.id,
      kind: row.kind,
      title: fields.title,
      caption: fields.caption,
      altText: fields.altText,
      bucket: row.bucket,
      keys: row.keys,
      fileName: row.fileName,
      mainBytes: row.mainBytes,
      durationSec: row.durationSec,
      width: row.width,
      height: row.height,
    });
  }
}
