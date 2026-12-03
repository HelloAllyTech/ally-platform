import type { KnowledgeCitation } from '../../../ai/dto/knowledge.dto';
import { publicCitations } from '../../bot-page/bot-page-public.service';
import {
  FACT_SOURCE_FALLBACK,
  factOf,
  withFactSources,
  type FactSourceContext,
} from '../fact-sources';

const LEARNED_ID = 'doc-learned';

function cite(over: Partial<KnowledgeCitation>): KnowledgeCitation {
  return {
    passage_number: 1,
    chunk_id: 'c1',
    document_id: LEARNED_ID,
    document_title: 'What we learned',
    page_from: 0,
    page_to: 0,
    section_path: 'Hours, haq sahayak pdf page 1',
    source_url: '',
    similarity: 0.8,
    ...over,
  };
}

function context(over: Partial<FactSourceContext> = {}): FactSourceContext {
  return {
    learnedDocumentId: LEARNED_ID,
    facts: [
      {
        text: 'The old-age pension is ₹1,000 per month, paid into the bank account.',
        sourceUrl: 'document:8999cace-70ee-4fc7-82bc-1a32b1643f6b#page=1',
        sourceTitle: 'haq-sahayak.pdf, page 1',
      },
      {
        text: 'A Day Pass at BHIVE Platinum Plus BKC is ₹100 per day.',
        sourceUrl: 'https://bhiveworkspace.com/book-day-and-bulk-day-pass',
        sourceTitle: 'Book Day / Bulk Day Pass - BHIVE Workspace',
      },
      {
        text: 'Helpline calls are free; you pay only your call charges.',
        sourceUrl: '',
        byOwner: true,
      },
    ],
    chunks: new Map([
      [
        'c1',
        'Services and prices, haq sahayak pdf page 1\nThe old-age pension is ₹1,000 per month, paid into the bank account.',
      ],
      [
        'c2',
        'Services and prices, Book Day Bulk Day Pass\nA Day Pass at BHIVE Platinum Plus BKC is ₹100 per day.',
      ],
      [
        'c3',
        'About, from the owner\nHelpline calls are free; you pay only your call charges.',
      ],
      ['c4', 'About\nSomething no fact holds any more.'],
    ]),
    documentTitles: new Map([
      ['8999cace-70ee-4fc7-82bc-1a32b1643f6b', 'haq-sahayak'],
    ]),
    organisation: 'Haq Sahayak Help Desk, Lucknow',
    ...over,
  };
}

describe('withFactSources (FX1 N1)', () => {
  it('names an upload fact by the file and page setup showed', () => {
    const [out] = withFactSources([cite({ chunk_id: 'c1' })], context());
    expect(out).toMatchObject({
      document_title: 'haq-sahayak.pdf',
      page_from: 1,
      page_to: 1,
      source_url: '',
      // The passage the assistant read is unchanged, for "Why?" and the conflict check.
      document_id: LEARNED_ID,
      chunk_id: 'c1',
    });
  });

  it("names a website fact by its page's title and address", () => {
    const [out] = withFactSources([cite({ chunk_id: 'c2' })], context());
    expect(out).toMatchObject({
      // Only " | " and long dashes split off the site's name; a plain hyphen stays.
      document_title: 'Book Day / Bulk Day Pass - BHIVE Workspace',
      source_url: 'https://bhiveworkspace.com/book-day-and-bulk-day-pass',
    });
  });

  it("gives the owner's own fact, an unmatched passage and owner notes the organisation's name", () => {
    const out = withFactSources(
      [
        cite({ chunk_id: 'c3' }),
        cite({ chunk_id: 'c4' }),
        cite({
          chunk_id: 'c9',
          document_id: 'notes',
          document_title: 'Owner notes',
        }),
      ],
      context(),
    );
    expect(out.map((c) => c.document_title)).toEqual([
      'Haq Sahayak Help Desk, Lucknow',
      'Haq Sahayak Help Desk, Lucknow',
      'Haq Sahayak Help Desk, Lucknow',
    ]);
    expect(out.every((c) => c.source_url === '')).toBe(true);
  });

  it('falls back to the fixed label when the organisation has no name', () => {
    const [out] = withFactSources(
      [cite({ chunk_id: 'c4' })],
      context({ organisation: null }),
    );
    expect(out.document_title).toBe(FACT_SOURCE_FALLBACK);
  });

  it('leaves other documents and list records alone', () => {
    const other = cite({
      document_id: 'pdf-1',
      document_title: 'Staff handbook',
      page_from: 3,
      page_to: 3,
    });
    const record = cite({
      record_id: 'r1',
      document_id: '',
      document_title: 'Slots',
    });
    expect(withFactSources([other, record], context())).toEqual([
      other,
      record,
    ]);
  });

  it('catches a learned passage by its document id even under another title', () => {
    const [out] = withFactSources(
      [cite({ chunk_id: 'c1', document_title: 'Facts' })],
      context(),
    );
    expect(out.document_title).toBe('haq-sahayak.pdf');
  });

  it('reaches the bot page: no right answer goes out with 0 sources', () => {
    const shown = publicCitations(
      withFactSources(
        [
          cite({ chunk_id: 'c1' }),
          cite({ chunk_id: 'c2' }),
          cite({ chunk_id: 'c3' }),
        ],
        context(),
      ) as unknown as Record<string, unknown>[],
    );
    expect(shown).toEqual([
      { title: 'haq-sahayak.pdf', url: null },
      {
        title: 'Book Day / Bulk Day Pass - BHIVE Workspace',
        url: 'https://bhiveworkspace.com/book-day-and-bulk-day-pass',
      },
      { title: 'Haq Sahayak Help Desk, Lucknow', url: null },
    ]);
  });
});

describe('factOf', () => {
  it('needs the fact itself in the passage, not a few shared words', () => {
    expect(
      factOf('About\nOpen daily.', [{ text: 'Open' }, { text: 'Open daily.' }]),
    ).toEqual({ text: 'Open daily.' });
  });
});
