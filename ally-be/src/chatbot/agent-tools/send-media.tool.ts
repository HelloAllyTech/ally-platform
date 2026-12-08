import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { atRiskWithin24h } from '../media/at-risk';
import { fillCopy, SEND_MEDIA_RESULTS } from '../media/media-copy';
import { MediaLibraryService } from '../media/media-library.service';
import type {
  AgentGatewayTool,
  AgentToolContext,
  AgentToolOutcome,
} from './tools';

export interface SendMediaInput {
  ref: string;
  askedAgain: boolean;
}

/** The tool's name, as ally-ai and the run token name it. */
export const SEND_MEDIA = 'send_media';

/**
 * `send_media` (MM1): attach one of the assistant's library items to this reply. The agent names it
 * by the reference it was offered (`m…`); ally-be checks it is a published, active item of this
 * assistant, at most one per reply, not already sent in this conversation (unless asked again), and
 * that the person isn't at risk. Nothing is sent from here: the channel sends it with the reply,
 * after the reply is checked, and only with a normal answer (`mediaAllowedFor`).
 *
 * Not an `abilities` tool: it is on while the library has published, active items (the gateway's
 * one exception, `AgentGatewayService`), and the run token still has to name it.
 */
@Injectable()
export class SendMediaTool implements AgentGatewayTool<SendMediaInput> {
  readonly name = SEND_MEDIA;

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly library: MediaLibraryService,
  ) {}

  parse(input: Record<string, unknown>): SendMediaInput {
    const unknown = Object.keys(input).filter(
      (key) => key !== 'ref' && key !== 'asked_again',
    );
    if (unknown.length) {
      throw new BadRequestException(`Unknown fields: ${unknown.join(', ')}`);
    }
    const ref = input.ref;
    if (typeof ref !== 'string' || !/^m[0-9a-f]{1,40}$/i.test(ref.trim())) {
      throw new BadRequestException(
        'ref must be a reference from "What you can send"',
      );
    }
    return {
      ref: ref.trim().toLowerCase(),
      askedAgain: input.asked_again === true,
    };
  }

  async run(
    ctx: AgentToolContext,
    { ref, askedAgain }: SendMediaInput,
  ): Promise<AgentToolOutcome> {
    if (
      await atRiskWithin24h(
        this.dataSource,
        ctx.conversationId,
        ctx.contactId ?? null,
      )
    ) {
      return refuse('not_now', {});
    }
    // Try it's runs (`preview-…`) test the unpublished changes.
    const draft = ctx.conversationId.startsWith('preview-');
    const { item, offered } = await this.library.resolveRef(
      ctx.chatbotId,
      ref,
      {
        draft,
      },
    );
    if (!item) {
      return refuse('no_such_item', {
        ref,
        list:
          offered.map((o) => `${o.ref} "${o.title}"`).join(', ') || 'nothing',
      });
    }
    const earlier = (await this.dataSource.query(
      `SELECT 1 FROM tool_runs
        WHERE run_id = $1 AND tool = $2 AND status = 'ok' LIMIT 1`,
      [ctx.runId, SEND_MEDIA],
    )) as unknown[];
    if (earlier.length) return refuse('already_attached', {});
    if (
      !askedAgain &&
      (await this.library.sentIn(ctx.conversationId, item.id))
    ) {
      return refuse('already_sent', { title: item.title });
    }
    return {
      ok: true,
      result: {
        media_id: item.id,
        title: item.title,
        kind: item.kind,
        will_send: true,
        message: fillCopy(SEND_MEDIA_RESULTS.ok, { title: item.title }),
      },
    };
  }
}

function refuse(
  code: Exclude<keyof typeof SEND_MEDIA_RESULTS, 'ok'>,
  values: Record<string, string>,
): AgentToolOutcome {
  return {
    ok: false,
    error: code,
    result: { message: fillCopy(SEND_MEDIA_RESULTS[code], values) },
  };
}
