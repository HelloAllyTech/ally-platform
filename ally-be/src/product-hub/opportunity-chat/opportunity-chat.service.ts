import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { LoggerService } from 'src/logger/logger.service';
import { canReadIdea } from '../draft-notes/draft-notes.rules';
import type { HubAsker } from '../draft-notes/draft-notes.service';
import { FrontDoorService } from '../front-door/front-door.service';
import { PrdDocumentService } from '../prd-document/prd-document.service';
import type { PrdDocSectionKey } from '../prd-document/prd-document.constants';
import { hubWords, OPPORTUNITY_CHAT_LIMITS } from './opportunity-chat.rules';
import {
  OPPORTUNITY_CHAT_STORE,
  type ChatSuggestionRow,
  type OpportunityChatStorePort,
} from './opportunity-chat.store';
import {
  CHAT_SUGGESTER,
  type ChatSuggesterPort,
} from './opportunity-chat.writer';

const NOT_FOUND = "We couldn't find that Opportunity.";

type ChatView = Awaited<ReturnType<PrdDocumentService['forChat']>>;

/**
 * Revamp R9: an Opportunity's chat, reopened. Anyone who may read the Opportunity asks about it and
 * the Hub answers. From someone who may edit the PRD, a message that changes what a section says
 * gets one line and a suggested edit instead; the edit waits on the PRD's latest version as that
 * section's proposal, so the chat, the PRD's margin and Needs you › Edits to review share it.
 */
@Injectable()
export class OpportunityChatService {
  private readonly logger = LoggerService.getInstance(
    OpportunityChatService.name,
  );

  /** In flight, so a test (or shutdown) can wait for them. */
  readonly running = new Set<Promise<void>>();

  constructor(
    @Inject(OPPORTUNITY_CHAT_STORE)
    private readonly store: OpportunityChatStorePort,
    private readonly prd: PrdDocumentService,
    @Inject(FrontDoorService) private readonly hub: HubAsker,
    @Optional()
    @Inject(CHAT_SUGGESTER)
    private readonly suggester?: ChatSuggesterPort,
  ) {}

  async list(userId: number, code: string) {
    const chat = await this.readable(userId, code);
    await this.store.reapWorking(
      chat.code,
      new Date(Date.now() - OPPORTUNITY_CHAT_LIMITS.STALE_WORKING_MS),
    );
    const rows = await this.store.turns(
      chat.code,
      OPPORTUNITY_CHAT_LIMITS.LIST_MAX,
    );
    return {
      code: chat.code,
      /** Who may take a suggested edit: the idea's owner, the leader, the product owner. */
      canEdit: chat.mayEdit,
      turns: rows.map((r) => ({
        id: r.id,
        body: r.body,
        by: { userId: r.userId, name: r.userName },
        mine: r.userId === userId,
        at: r.createdAt,
        status: r.status,
        answer: r.answer,
        citations: r.citations ?? [],
        suggestion: r.suggestion
          ? {
              ...r.suggestion,
              state: this.suggestionState(chat, r.id, r.suggestion),
            }
          : null,
      })),
    };
  }

  async say(userId: number, code: string, body: unknown) {
    const chat = await this.readable(userId, code);
    const text = typeof body === 'string' ? body.trim() : '';
    if (!text) throw new BadRequestException('Write something first.');
    if (text.length > OPPORTUNITY_CHAT_LIMITS.BODY_MAX)
      throw new BadRequestException(
        `Keep it to ${OPPORTUNITY_CHAT_LIMITS.BODY_MAX} characters.`,
      );
    const id = await this.store.insert({
      ideaId: chat.ideaId,
      code: chat.code,
      userId,
      body: text,
    });
    const run = this.answer(id, userId, chat, text);
    this.running.add(run);
    void run.finally(() => this.running.delete(run));
    return { id };
  }

  /** Waiting on the PRD, taken (the section is this edit), or no longer waiting. */
  private suggestionState(
    chat: ChatView,
    turnId: string,
    s: ChatSuggestionRow,
  ): 'waiting' | 'taken' | 'closed' {
    if (chat.proposals[s.section]?.turnId === turnId) return 'waiting';
    if (chat.edits[s.section]?.markdown === s.markdown) return 'taken';
    return 'closed';
  }

  private async answer(
    id: string,
    userId: number,
    chat: ChatView,
    text: string,
  ): Promise<void> {
    try {
      const suggestion = await this.suggest(id, userId, chat, text);
      if (suggestion) {
        await this.store.answer(id, {
          status: 'answered',
          text: suggestion.reply,
          citations: [],
          runId: null,
          suggestion: suggestion.row,
        });
        return;
      }
      const out = await this.hub.askAbout(
        userId,
        hubWords({
          code: chat.code,
          title: chat.title,
          ideaId: chat.ideaId,
          body: text,
        }),
      );
      const ok = out.status === 'finished' && !!out.text;
      await this.store.answer(id, {
        status: ok ? 'answered' : 'failed',
        text: out.text || null,
        citations: out.citations ?? [],
        runId: out.runId ?? null,
        suggestion: null,
      });
    } catch (e) {
      this.logger.warn(
        `[PRODUCT_HUB_OPPORTUNITY_CHAT] ${id}: ${(e as Error).message}`,
      );
      await this.store
        .answer(id, {
          status: 'failed',
          text: null,
          citations: [],
          runId: null,
          suggestion: null,
        })
        .catch(() => undefined);
    }
  }

  /** A suggested edit, set aside on the PRD, or null (not an editor, no PRD, or not a change). */
  private async suggest(
    id: string,
    userId: number,
    chat: ChatView,
    text: string,
  ): Promise<{ reply: string; row: ChatSuggestionRow } | null> {
    if (!this.suggester || !chat.mayEdit || chat.version == null) return null;
    if (!chat.sections.length) return null;
    const s = await this.suggester
      .suggest({
        ideaId: chat.ideaId,
        title: chat.title,
        sections: chat.sections,
        message: text,
      })
      .catch((e) => {
        this.logger.warn(
          `[PRODUCT_HUB_OPPORTUNITY_CHAT] suggest ${id}: ${(e as Error).message}`,
        );
        return null;
      });
    if (!s) return null;
    const set = await this.prd.suggestFromChat({
      ideaId: chat.ideaId,
      version: chat.version,
      key: s.section as PrdDocSectionKey,
      markdown: s.markdown,
      note: s.also,
      by: { userId, name: await this.store.userName(userId) },
      turnId: id,
      currentContent: chat.content?.[s.section] ?? null,
    });
    if (!set) return null;
    const was = chat.sections.find((x) => x.key === s.section);
    const heading = was?.heading ?? s.section;
    return {
      reply: s.reply,
      row: {
        section: s.section,
        heading,
        markdown: s.markdown,
        before: was?.markdown ?? '',
        note: s.also,
        version: chat.version,
      },
    };
  }

  private async readable(userId: number, code: string): Promise<ChatView> {
    const chat = await this.prd.forChat(userId, code);
    const idea = await this.store.idea(chat.ideaId);
    if (!idea || !canReadIdea(idea, userId))
      throw new NotFoundException(NOT_FOUND);
    return chat;
  }
}
