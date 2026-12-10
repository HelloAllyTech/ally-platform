import { ForbiddenException } from '@nestjs/common';
import {
  startNotice,
  REVIEW_NOTICE,
} from '../../../chatbot/safety/chat-notice';
import { ChatbotMemberRole } from '../../../chatbot/enum/chatbot.enum';
import {
  CHECK_MODE_GUIDE,
  excerptText,
  parseRemoved,
  readingState,
  withoutQuoteText,
} from '../check';
import { CheckReaderService } from '../check-reader.service';

describe('Check mode (Good Bots phase 3)', () => {
  describe('what the copilot may read', () => {
    it('reads only when the owner allows it and the notice said so', () => {
      expect(
        readingState({ copilotReadsChats: true, reviewNoticeAt: new Date() }),
      ).toBe('on');
      expect(
        readingState({ copilotReadsChats: false, reviewNoticeAt: new Date() }),
      ).toBe('off');
      expect(
        readingState({ copilotReadsChats: true, reviewNoticeAt: null }),
      ).toBe('no_notice');
    });
  });

  describe('the start notice', () => {
    it('adds the review line only on a bot that carries it, on every wording', () => {
      const plain = startNotice({ language: 'en', organisation: 'Acme' });
      expect(plain).not.toContain(REVIEW_NOTICE.en);
      expect(
        startNotice({ language: 'en', organisation: 'Acme', reviewed: true }),
      ).toBe(`${plain}\n${REVIEW_NOTICE.en}`);
      const own =
        'You are talking to an AI bot; people on our team may read this chat.';
      expect(
        startNotice({ language: 'en', disclaimer: own, reviewed: true }),
      ).toBe(`${own}\n${REVIEW_NOTICE.en}`);
      expect(
        startNotice({ language: 'hi', reviewed: true }).endsWith(
          REVIEW_NOTICE.hi,
        ),
      ).toBe(true);
    });
  });

  describe("the remover's answer", () => {
    it('keeps only known, undropped items with text', () => {
      const kept = parseRemoved(
        JSON.stringify({
          items: [
            { id: 'e1', text: 'Person: my friend [name] is sad' },
            { id: 'e2', text: 'dropped', drop: true },
            { id: 'e9', text: 'never asked for' },
            { id: 'e3', text: '  ' },
          ],
        }),
        ['e1', 'e2', 'e3'],
      );
      expect([...kept!.keys()]).toEqual(['e1']);
    });

    it('fails closed on anything unparseable', () => {
      expect(parseRemoved('not json', ['e1'])).toBeNull();
      expect(parseRemoved('{"nope": 1}', ['e1'])).toBeNull();
    });
  });

  it('never lets a quote’s words into the saved thread', () => {
    const saved = withoutQuoteText({
      ok: true,
      quotes: [{ id: 'a', ref: 'q1', text: 'Person: secret words' }],
    }) as { quotes: { text: string }[] };
    expect(JSON.stringify(saved)).not.toContain('secret words');
    expect(saved.quotes[0]).toMatchObject({ id: 'a', ref: 'q1' });
  });

  it('cuts long excerpts and labels who spoke', () => {
    const text = excerptText('x'.repeat(600), 'fine');
    expect(text.startsWith('Person: ')).toBe(true);
    expect(text).toContain('\nBot: fine');
    expect(text.length).toBeLessThan(320);
  });

  it('tells the copilot never to copy an excerpt', () => {
    expect(CHECK_MODE_GUIDE).toMatch(/never copy its words/);
  });
});

describe('CheckReaderService', () => {
  const bot = (over: Record<string, unknown> = {}) => ({
    id: 'b1',
    name: 'Acme',
    status: 'live',
    createdBy: 7,
    copilotReadsChats: true,
    reviewNoticeAt: new Date('2026-12-01T00:00:00Z'),
    ...over,
  });
  const counts = {
    conversations: 4,
    readable: 3,
    safety: 1,
    handovers: 0,
    unanswered: 2,
  };
  const excerpt = {
    messageId: '11111111-1111-1111-1111-111111111111',
    conversationId: 'c1',
    asked: 'Call me on 98765 43210 about my sister Priya',
    replied: 'I can help with that.',
  };

  const make = (opts: {
    bot?: Record<string, unknown>;
    llm?: () => Promise<{ text: string }>;
    roles?: ChatbotMemberRole[];
  }) => {
    const query = jest.fn(async (sql: string) => {
      if (sql.includes('FROM chatbots WHERE id')) return [bot(opts.bot)];
      if (sql.includes('count(*)::int AS conversations')) return [counts];
      if (sql.includes('GROUP BY 1')) return [];
      if (sql.includes('FROM chatbot_messages m')) return [excerpt];
      if (sql.includes('INSERT INTO copilot_quotes'))
        return [{ id: '22222222-2222-2222-2222-222222222222' }];
      return [];
    });
    const llm = {
      complete: jest.fn(
        opts.llm ??
          (async () => ({
            text: JSON.stringify({
              items: [{ id: 'e1', text: 'Person: about my sister [name]' }],
            }),
          })),
      ),
    };
    const service = new CheckReaderService(
      { query } as never,
      {
        assertCan: jest.fn(async () => ({
          roles: opts.roles ?? [ChatbotMemberRole.OWNER],
        })),
      } as never,
      { record: jest.fn(async () => undefined) } as never,
      llm as never,
      { getPromptByCode: jest.fn(async () => 'Remove {{excerpts}}') } as never,
      { record: jest.fn(async () => undefined) } as never,
    );
    return { service, query, llm };
  };

  it('reads excerpts with personal details removed, masked by code first', async () => {
    const { service, llm } = make({});
    const read = await service.read('b1');
    expect(read.reading).toBe('on');
    expect(read.quotes).toEqual([
      {
        id: '22222222-2222-2222-2222-222222222222',
        ref: 'q1',
        text: 'Person: about my sister [name]',
      },
    ]);
    const sent = (llm.complete.mock.calls[0] as unknown[])[0] as {
      system: string;
    };
    expect(sent.system).not.toContain('98765 43210');
  });

  it('shows nothing when the remover fails', async () => {
    const { service, query } = make({
      llm: async () => {
        throw new Error('down');
      },
    });
    const read = await service.read('b1');
    expect(read.quotes).toEqual([]);
    expect(read.unreadable).toBe('remover_unavailable');
    expect(
      query.mock.calls.some(([sql]) =>
        String(sql).includes('INSERT INTO copilot_quotes'),
      ),
    ).toBe(false);
  });

  it('reads only counts when the owner switched reading off', async () => {
    const { service, llm } = make({ bot: { copilotReadsChats: false } });
    const read = await service.read('b1');
    expect(read).toMatchObject({ reading: 'off', quotes: [] });
    expect(read.counts.conversations).toBe(4);
    expect(llm.complete).not.toHaveBeenCalled();
  });

  it('reads nothing before the notice said so', async () => {
    const { service, llm } = make({ bot: { reviewNoticeAt: null } });
    expect((await service.read('b1')).reading).toBe('no_notice');
    expect(llm.complete).not.toHaveBeenCalled();
  });

  it('lets only an owner change what it reads', async () => {
    const { service } = make({ roles: [ChatbotMemberRole.EDITOR] });
    await expect(service.setReading('b1', false, 9)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(service.addReviewNotice('b1', 9)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});
