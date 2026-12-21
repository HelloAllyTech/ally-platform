import { Injectable, NotFoundException } from '@nestjs/common';
import axios from 'axios';
import { randomUUID } from 'crypto';
import { AssistantCopilotRole } from 'src/assistant-copilot/enum/assistant-copilot.enum';
import { AppConfigService } from 'src/config/config.service';
import type { AgentTurnFrame } from 'src/llm-agent/runtime/agent-turn.types';
import { LoggerService } from 'src/logger/logger.service';
import { COPILOT_CORE } from '../copilot-core.constants';
import type { CopilotCoreDeps } from '../gateway/copilot-deps';
import {
  COPILOT_TOOLS,
  type CopilotCoreCard,
} from '../gateway/copilot-gateway.service';
import { CopilotRunTokenService } from '../gateway/copilot-run-token.service';
import { detectLanguage } from '../language/detect-language';
import { type CopilotTextLanguage, copilotText } from '../texts/copilot-texts';

/** One outward line from the graph: a fixed text id and its values (never free text). */
export interface CopilotOutwardLine {
  text_id: string;
  values?: Record<string, unknown>;
  source?: string;
}

/** What ally-ai answers for a run or a resume. */
export interface CopilotRunResult {
  outward: CopilotOutwardLine[];
  /** Cards proposed in this run, still waiting. */
  cards: { confirmation_id: string; step_id: string }[];
  /** Receipts of writes made in this run. */
  receipts: Array<{
    receipt_id: string;
    diff: Array<{
      field: string;
      label: string;
      before: unknown;
      after: unknown;
    }>;
    state: 'live' | 'waiting';
    step_id: string;
  }>;
  language?: string;
  error?: string | null;
}

const CORE_FAILED =
  'Something went wrong on our side, and nothing changed. Send your message again in a moment.';

/** The person's words for who may do a refused action, per language (R-1's {who}). */
const WHO: Record<string, Record<CopilotTextLanguage, string>> = {
  creator: {
    en: 'the person who made this bot',
    hi: 'इस बॉट को बनाने वाले',
    hinglish: 'is bot ko banane wale',
    mr: 'हा बॉट बनवणारे',
  },
  author: {
    en: 'an Author',
    hi: 'ऑथर',
    hinglish: 'Author',
    mr: 'ऑथर',
  },
};
const ACTION: Record<CopilotTextLanguage, string> = {
  en: 'change this',
  hi: 'यह बदलाव',
  hinglish: 'yeh badlaav',
  mr: 'हा बदल',
};

const languageOf = (text: string, fallback: CopilotTextLanguage) => {
  const found = detectLanguage(text);
  return found === 'unknown' ? fallback : (found as CopilotTextLanguage);
};

/**
 * AF1: with MANAGER_ENABLED on, the Copilot's turns run on the new core in ally-ai. This relays a
 * turn (and a card's answer) to ally-ai's graph and maps what comes back onto the events the
 * panel already handles (`token`, `confirm`, `receipt`, `error`, `done`), so the web panel doesn't
 * change. Every outward line is a fixed text rendered here, in the person's language, from what
 * the graph's code saw (a card, a receipt or a refusal).
 *
 * `deps` are the live services, or one eval run's sandbox stores.
 */
@Injectable()
export class CopilotRelayService {
  private readonly logger = LoggerService.getInstance(CopilotRelayService.name);

  constructor(
    private readonly config: AppConfigService,
    private readonly tokens: CopilotRunTokenService,
  ) {}

  render(lines: CopilotOutwardLine[], language: CopilotTextLanguage): string {
    return lines
      .map((line) => {
        const values = { ...(line.values ?? {}) };
        if (line.text_id === 'R-1') {
          values.who =
            WHO[String(values.who)]?.[language] ?? WHO.author[language];
          values.action = ACTION[language];
        }
        if (line.text_id === 'R-10') {
          values.name =
            WHO[String(values.name)]?.[language] ?? WHO.author[language];
        }
        try {
          return copilotText(line.text_id, language, values);
        } catch {
          this.logger.warn(`[COPILOT_CORE] unknown text ${line.text_id}`);
          return '';
        }
      })
      .filter(Boolean)
      .join('\n');
  }

  async *streamTurn(
    deps: CopilotCoreDeps,
    chatbotId: string,
    message: string,
    userId: number,
    options: { sandbox?: string; steps?: unknown[] } = {},
  ): AsyncGenerator<AgentTurnFrame> {
    await deps.access.assertMember(chatbotId, userId);
    const session = await deps.sessions.ensure(chatbotId, userId);
    const text = String(message ?? '').slice(0, 4000);
    const language = languageOf(text, 'en');
    await deps.messages.appendMessage(session.id, {
      role: AssistantCopilotRole.USER,
      content: text,
      createdBy: userId,
    });
    const row = await deps.messages.appendMessage(session.id, {
      role: AssistantCopilotRole.ASSISTANT,
      content: null,
      metadata: { core: 'af1', streaming: true },
      createdBy: userId,
    });
    const runId = randomUUID();
    let result: CopilotRunResult;
    try {
      result = await this.post(COPILOT_CORE.AI_RUNS_PATH, {
        thread_id: session.id,
        run_id: runId,
        message: text,
        language,
        ...(options.steps ? { steps: options.steps } : {}),
        gateway_url: this.tokens.gatewayUrl(),
        token: this.tokens.sign({
          userId,
          chatbotId,
          threadId: session.id,
          runId,
          tools: [...COPILOT_TOOLS],
          messageId: row.id,
          ...(options.sandbox ? { sandbox: options.sandbox } : {}),
        }),
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.warn(`[COPILOT_CORE] run failed: ${reason.slice(0, 200)}`);
      // Today's Copilot's own words for a turn that didn't run (no AF1 text covers it yet).
      const failed = CORE_FAILED;
      await deps.messages.checkpointMessage(row.id, {
        content: failed,
        metadata: { core: 'af1', streaming: false, errored: true },
      });
      yield { event: 'error', data: { code: 'core_failed', message: failed } };
      yield { event: 'done', data: { messageSeq: row.seq, messageId: row.id } };
      return;
    }

    const reply = this.render(result.outward ?? [], language);
    const confirmations = await this.cardsOf(deps, chatbotId, userId, result);
    if (reply) yield { event: 'token', data: { delta: reply } };
    for (const card of confirmations) yield { event: 'confirm', data: card };
    const changed = (result.receipts ?? []).flatMap((r) =>
      r.diff.map((d) => d.label),
    );
    await deps.messages.checkpointMessage(row.id, {
      content: reply || null,
      metadata: {
        core: 'af1',
        streaming: false,
        runId,
        language,
        ...(confirmations.length ? { confirmations } : {}),
      },
    });
    yield {
      event: 'receipt',
      data: {
        read: [],
        searched: [],
        changed,
        failed: [],
        warnings: [],
        noted: confirmations.length ? ['Waiting for your OK'] : [],
      },
    };
    yield { event: 'done', data: { messageSeq: row.seq, messageId: row.id } };
  }

  /** A card from the core, answered on the panel: the graph resumes and `act` writes it. */
  async answer(
    deps: CopilotCoreDeps,
    chatbotId: string,
    confirmationId: string,
    accept: boolean,
    userId: number,
    options: { sandbox?: string } = {},
  ) {
    await deps.access.assertMember(chatbotId, userId);
    const session = await deps.sessions.ensure(chatbotId, userId);
    const card = (session.metadata?.confirmations ?? {})[confirmationId] as
      | CopilotCoreCard
      | undefined;
    if (!card?.graph || card.requestedBy !== userId) {
      throw new NotFoundException(
        'That confirmation was already answered or has expired.',
      );
    }
    const runId = randomUUID();
    const result = await this.post(COPILOT_CORE.AI_RESUME_PATH, {
      thread_id: session.id,
      run_id: runId,
      confirmation_id: confirmationId,
      accept,
      gateway_url: this.tokens.gatewayUrl(),
      token: this.tokens.sign({
        userId,
        chatbotId,
        threadId: session.id,
        runId,
        tools: [...COPILOT_TOOLS],
        messageId: card.messageId,
        ...(options.sandbox ? { sandbox: options.sandbox } : {}),
      }),
    });
    if (!accept)
      await deps.sessions.dropConfirmation(session.id, confirmationId);
    const language = (
      ['en', 'hi', 'hinglish', 'mr'].includes(String(result.language))
        ? result.language
        : 'en'
    ) as CopilotTextLanguage;
    const summary = this.render(result.outward ?? [], language);
    const receipt = (result.receipts ?? []).find((r) => r.diff.length);
    const diff = receipt?.diff[0];
    return receipt && diff
      ? {
          accepted: true,
          change: {
            eventId: receipt.receipt_id,
            field: diff.field,
            label: diff.label,
            before: diff.before,
            after: diff.after,
            version: null,
            staged: receipt.state === 'waiting',
            costNote: null,
            tryIt: false,
            summary,
          },
          summary,
        }
      : { accepted: false, change: null, summary };
  }

  private async cardsOf(
    deps: CopilotCoreDeps,
    chatbotId: string,
    userId: number,
    result: CopilotRunResult,
  ): Promise<CopilotCoreCard[]> {
    if (!(result.cards ?? []).length) return [];
    const session = await deps.sessions.ensure(chatbotId, userId);
    const held = (session.metadata?.confirmations ?? {}) as Record<
      string,
      CopilotCoreCard
    >;
    return result.cards
      .map((c) => held[c.confirmation_id])
      .filter((c): c is CopilotCoreCard => Boolean(c));
  }

  private async post(path: string, body: unknown): Promise<CopilotRunResult> {
    const { apiUrl, outboundApiKey } = this.config.ai;
    const res = await axios.post<CopilotRunResult>(`${apiUrl}${path}`, body, {
      headers: { 'x-api-key': outboundApiKey },
      timeout: COPILOT_CORE.AI_TIMEOUT_MS,
    });
    return res.data;
  }
}
