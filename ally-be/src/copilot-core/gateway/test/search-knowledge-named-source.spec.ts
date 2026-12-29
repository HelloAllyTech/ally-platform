import {
  AssistantCopilotKnowledgeService,
  namesTitle,
} from 'src/assistant-copilot/service/assistant-copilot-knowledge.service';
import { CopilotSandboxes, type CopilotCoreDeps } from '../copilot-deps';
import { CopilotGatewayService } from '../copilot-gateway.service';

/**
 * A file added from the copilot's composer is asked about by its name ("what does
 * harbour-dental-price-list cover?"). A search over passage text found nothing: the name is not in
 * the file's words, and a file just added has no passages yet.
 */
describe('search_knowledge for a source named by its title', () => {
  it('namesTitle: a file name inside a question, or a few of its words', () => {
    const title = 'harbour-dental-price-list';
    expect(namesTitle('what does harbour-dental-price-list cover', title)).toBe(
      true,
    );
    expect(namesTitle('Harbour Dental Price List', title)).toBe(true);
    expect(namesTitle('price list', title)).toBe(true);
    expect(namesTitle('how much is a filling', title)).toBe(false);
    expect(namesTitle('is', 'This is it')).toBe(false);
    expect(namesTitle('fee', 'Coffee mornings')).toBe(false);
  });

  const service = (
    documents: Record<string, any>[],
    chunks: Record<string, any>[],
  ) => {
    const query = jest.fn(async (sql: string) =>
      sql.includes('FROM kb_documents d') ? documents : chunks,
    );
    return {
      query,
      knowledge: new AssistantCopilotKnowledgeService({ query } as never),
    };
  };
  const document = (over: Record<string, any>) => ({
    id: 'd1',
    title: 'harbour-dental-price-list',
    status: 'indexed',
    chunk_count: 1,
    pii_review: null,
    owner_chatbot_id: 'bot',
    sections: null,
    ...over,
  });
  const chunk = {
    id: 'c1',
    document_id: 'd1',
    section_path: null,
    text: 'Check-up ₹500. Filling ₹1,200.',
    chapter_id: null,
    chapter_title: null,
    title: 'harbour-dental-price-list',
    pii_review: null,
  };

  it('named: a read source comes with its first passages', async () => {
    const { knowledge, query } = service([document({})], [chunk]);
    const named = await knowledge.named(
      'bot',
      'what does harbour-dental-price-list cover',
    );
    expect(named).toMatchObject([
      {
        title: 'harbour-dental-price-list',
        state: 'ready',
        passages: [{ id: 'c1', text: 'Check-up ₹500. Filling ₹1,200.' }],
      },
    ]);
    expect(query).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['pending', null, 'being_read'],
    ['indexing', null, 'being_read'],
    ['failed', null, 'failed'],
    ['needs_review', null, 'waiting_for_review'],
    ['indexed', 'needs_review', 'waiting_for_review'],
  ])(
    'named: a %s source (review %s) is %s and its text is not read',
    async (status, review, state) => {
      const { knowledge, query } = service(
        [document({ status, pii_review: review })],
        [chunk],
      );
      const named = await knowledge.named('bot', 'harbour-dental-price-list');
      expect(named).toEqual([
        { title: 'harbour-dental-price-list', state, passages: [] },
      ]);
      expect(query).toHaveBeenCalledTimes(1);
    },
  );

  const gateway = () =>
    new (CopilotGatewayService as any)(
      {} as never,
      new CopilotSandboxes(),
    ) as any;
  const claims = { chatbotId: 'bot', userId: 1 };
  const deps = (knowledge: Record<string, unknown>) =>
    ({
      access: { assertMember: async () => undefined },
      knowledge,
    }) as unknown as CopilotCoreDeps;
  const passage = {
    id: 'c1',
    sourceTitle: 'harbour-dental-price-list',
    text: 'Check-up ₹500.',
  };

  it('says a file just added is still being read, never "nothing found"', async () => {
    const result = await gateway().searchKnowledge(
      deps({
        search: async () => [],
        named: async () => [
          {
            title: 'harbour-dental-price-list',
            state: 'being_read',
            passages: [],
          },
        ],
      }),
      claims,
      { query: 'harbour-dental-price-list' },
    );
    expect(result.passages).toEqual([]);
    expect(result.sources).toEqual([
      {
        source: 'harbour-dental-price-list',
        state: 'being_read',
        note: expect.stringContaining('still being read'),
      },
    ]);
  });

  it("gives a read file's own passages first, each once", async () => {
    const result = await gateway().searchKnowledge(
      deps({
        search: async () => [
          passage,
          { id: 'c9', sourceTitle: 'FAQ', text: 'Open daily.' },
        ],
        named: async () => [
          {
            title: 'harbour-dental-price-list',
            state: 'ready',
            passages: [passage],
          },
        ],
      }),
      claims,
      { query: 'harbour-dental-price-list' },
    );
    expect(result.passages.map((p: any) => p.passage_id)).toEqual(['c1', 'c9']);
    expect(result.sources).toEqual([
      { source: 'harbour-dental-price-list', state: 'ready' },
    ]);
  });

  it('is unchanged when no source is named, or the store has no titles', async () => {
    const plain = {
      ok: true,
      passages: [expect.objectContaining({ passage_id: 'c1' })],
    };
    expect(
      await gateway().searchKnowledge(
        deps({ search: async () => [passage], named: async () => [] }),
        claims,
        { query: 'check-up' },
      ),
    ).toEqual(plain);
    expect(
      await gateway().searchKnowledge(
        deps({ search: async () => [passage] }),
        claims,
        {
          query: 'check-up',
        },
      ),
    ).toEqual(plain);
  });
});
