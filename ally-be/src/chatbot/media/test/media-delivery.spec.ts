import { WaHandledBy } from '../../../whatsapp/enum/whatsapp.enum';
import { AgentRuntimeUsed } from '../../enum/chatbot.enum';
import type { ChatbotDecision } from '../../engine/chatbot-engine.types';
import {
  MediaDeliveryService,
  mediaAllowedFor,
} from '../media-delivery.service';
import type { SendableMedia } from '../media-library.service';

const answered = (extra: Partial<ChatbotDecision> = {}): ChatbotDecision =>
  ({
    handledBy: WaHandledBy.RAG,
    body: "We're at 14 Lake Road. I've sent a map below.",
    language: 'en',
    agent: {
      runtime: AgentRuntimeUsed.V2,
      runId: 'run-1',
      conversationId: 'c1',
      trace: [],
    },
    ...extra,
  }) as ChatbotDecision;

const MAP: SendableMedia = {
  id: 'm-1',
  kind: 'image',
  title: 'Map to the clinic',
  sendWhen: 'someone asks where we are',
  caption: 'Entrance behind the pharmacy.',
  altText: 'A map',
  languages: [],
  active: true,
  bucket: 'b',
  keys: { main: 'assistant-media/x/m-1/main.jpg' },
  mimeType: 'image/jpeg',
  mainBytes: 400_000,
  fileName: 'map.png',
  durationSec: null,
  width: 1200,
  height: 900,
};

const CONVERSATION = '6c1f3a52-1b1e-4c55-9d6c-6a8a2f1f3e01';

describe('MM1 media delivery', () => {
  describe('mediaAllowedFor: never with a safety, limit or refusal reply', () => {
    it('allows a normal answer and a clarifying question', () => {
      expect(mediaAllowedFor(answered())).toBe(true);
      expect(
        mediaAllowedFor(answered({ handledBy: WaHandledBy.CLARIFIED })),
      ).toBe(true);
    });

    it.each<[string, Partial<ChatbotDecision>]>([
      [
        'a crisis reply',
        {
          handledBy: WaHandledBy.CRISIS,
          crisis: { level: 1, path: 'keyword' },
        },
      ],
      ['an emergency', { crisis: { level: 2, path: 'classifier' } }],
      ['a safeguarding reply', { safeguarding: true }],
      ['a care-team client at risk', { clientRisk: { level: 1 } }],
      ['an upset person', { upset: true }],
      ['a decline', { handledBy: WaHandledBy.DECLINED }],
      ['out of credits (limit)', { limited: 'out_of_credits' }],
      ['a blocked turn', { blocked: 'OUT_OF_CREDITS' as never }],
      ['a paused assistant', { off: 'paused' }],
      ['a rate limit', { handledBy: WaHandledBy.RATE_LIMITED }],
      ['a template', { handledBy: WaHandledBy.TEMPLATE }],
      ['a hand-over', { handover: 'asked' }],
      ['a held chat', { held: true }],
      ['two sources disagreeing', { conflict: {} as never }],
      [
        'a failed run',
        {
          agent: {
            runtime: AgentRuntimeUsed.V2_FAILED,
            runId: 'r',
            conversationId: 'c',
            fallbackReason: 'timeout',
          } as never,
        },
      ],
      ['no run', { agent: undefined }],
    ])('refuses %s', (_name, extra) => {
      expect(mediaAllowedFor(answered(extra))).toBe(false);
    });
  });

  describe('forReply', () => {
    const setup = (opts: {
      chosen?: string | null;
      item?: SendableMedia | null;
      atRisk?: boolean;
    }) => {
      const query = jest.fn(async (sql: string) => {
        if (sql.includes('FROM tool_runs')) {
          return opts.chosen === null
            ? []
            : [{ result: { media_id: opts.chosen ?? 'm-1' } }];
        }
        // atRiskWithin24h
        return opts.atRisk ? [{ '?column?': 1 }] : [];
      });
      const library = {
        sendableById: jest.fn(async () =>
          opts.item === undefined ? MAP : opts.item,
        ),
        recordSend: jest.fn(async () => undefined),
        links: jest.fn(),
      };
      const service = new MediaDeliveryService(
        { query } as never,
        library as never,
      );
      return { service, library, query };
    };
    const input = (
      decision = answered(),
      channel: 'page' | 'whatsapp' | 'preview' = 'page',
    ) => ({
      chatbotId: 'bot',
      conversationId: CONVERSATION,
      contactId: null,
      decision,
      question: 'Where is the clinic?',
      channel,
    });

    it('returns the chosen item and records the send, fitted', async () => {
      const { service, library } = setup({});
      await expect(service.forReply(input())).resolves.toBe(MAP);
      expect(library.recordSend).toHaveBeenCalledWith(
        expect.objectContaining({
          mediaId: 'm-1',
          channel: 'page',
          fitted: true,
        }),
      );
    });

    it('records a send that may not have fitted, never blocking it', async () => {
      const { service, library } = setup({});
      await expect(
        service.forReply({
          ...input(),
          question: 'Is parking free?',
          decision: answered({ body: 'Yes, free.' }),
        }),
      ).resolves.toBe(MAP);
      expect(library.recordSend).toHaveBeenCalledWith(
        expect.objectContaining({ fitted: false }),
      );
    });

    it('sends nothing when the run chose nothing', async () => {
      const { service } = setup({ chosen: null });
      await expect(service.forReply(input())).resolves.toBeNull();
    });

    it('sends nothing on a decline, even if the run chose a file', async () => {
      const { service, query } = setup({});
      await expect(
        service.forReply(input(answered({ handledBy: WaHandledBy.DECLINED }))),
      ).resolves.toBeNull();
      expect(query).not.toHaveBeenCalled();
    });

    it('sends nothing once the item was turned off or removed', async () => {
      const { service } = setup({ item: null });
      await expect(service.forReply(input())).resolves.toBeNull();
    });

    it("sends nothing in a language the item doesn't suit", async () => {
      const { service } = setup({ item: { ...MAP, languages: ['hi'] } });
      await expect(service.forReply(input())).resolves.toBeNull();
    });

    it('sends nothing to someone flagged at risk during the run', async () => {
      const { service, library } = setup({ atRisk: true });
      await expect(service.forReply(input())).resolves.toBeNull();
      expect(library.recordSend).not.toHaveBeenCalled();
    });

    it('records nothing for Try it, and reads the unpublished changes', async () => {
      const { service, library } = setup({});
      await expect(
        service.forReply(input(answered(), 'preview')),
      ).resolves.toBe(MAP);
      expect(library.recordSend).not.toHaveBeenCalled();
      expect(library.sendableById).toHaveBeenCalledWith('bot', 'm-1', {
        draft: true,
      });
    });

    it('lets WhatsApp record the send itself, once it went', async () => {
      const { service, library } = setup({});
      await service.forReply({
        ...input(answered(), 'whatsapp'),
        record: false,
      });
      expect(library.recordSend).not.toHaveBeenCalled();
    });

    it('never throws', async () => {
      const service = new MediaDeliveryService(
        { query: jest.fn().mockRejectedValue(new Error('db down')) } as never,
        {} as never,
      );
      await expect(service.forReply(input())).resolves.toBeNull();
    });
  });
});
