import {
  KB_CHUNK_MAX_TOKENS,
  KB_CHUNK_PROFILES,
  KB_CHUNK_TARGET_TOKENS,
} from '../../constants/knowledge-base.constants';
import { KbCorpus } from '../../enum/knowledge-base.enum';
import { ExtractedDocument } from '../../extractor/extracted-document.type';
import { chunkDocument, countTokens } from '../chunker';

/**
 * The chunker's failures are all silent ones: an offset that no longer points at the text it
 * claims, a chunk attributed to the wrong section, or content dropped entirely. None of those
 * show up as an error — they show up months later as a citation that does not say what the answer
 * claimed. So the assertions here are mostly invariants rather than examples.
 */

const doc = (over: Partial<ExtractedDocument> = {}): ExtractedDocument => ({
  text: '',
  pages: [],
  sections: [],
  ...over,
});

/** Prose long enough to force multiple chunks. */
function longProse(paragraphs: number): string {
  const para =
    'Ask directly about intent and plan rather than leaving the question implied, ' +
    'because an implied question invites an evasive answer and a worker cannot act on ' +
    'an evasion. Record the response in the notes using the client own words.';
  return Array.from({ length: paragraphs }, () => para).join('\n\n');
}

describe('chunkDocument', () => {
  it('returns nothing for empty or whitespace-only text', () => {
    expect(chunkDocument(doc({ text: '' }))).toEqual([]);
    expect(chunkDocument(doc({ text: '   \n\n  ' }))).toEqual([]);
  });

  it('keeps a short document as a single chunk', () => {
    const text = 'Ask directly about intent.';
    const chunks = chunkDocument(doc({ text }));

    expect(chunks).toHaveLength(1);
    expect(chunks[0].text).toBe(text);
    expect(chunks[0].chunkIndex).toBe(0);
  });

  describe('offset integrity', () => {
    it('every chunk offset slices back to exactly that chunk text', () => {
      const text = longProse(20);
      const chunks = chunkDocument(doc({ text }));

      expect(chunks.length).toBeGreaterThan(1);
      for (const chunk of chunks) {
        // This is the invariant the whole citation chain rests on: the admin log resolves a
        // citation by slicing rawText with these offsets, so if they drift the worker is shown
        // different words from the ones the answer used.
        expect(text.slice(chunk.charStart, chunk.charEnd)).toBe(chunk.text);
      }
    });

    it('offsets are monotonically non-decreasing and within bounds', () => {
      const text = longProse(20);
      const chunks = chunkDocument(doc({ text }));

      let previousStart = -1;
      for (const chunk of chunks) {
        expect(chunk.charStart).toBeGreaterThanOrEqual(previousStart);
        expect(chunk.charEnd).toBeLessThanOrEqual(text.length);
        expect(chunk.charEnd).toBeGreaterThan(chunk.charStart);
        previousStart = chunk.charStart;
      }
    });

    it('chunk indexes are contiguous from zero', () => {
      const chunks = chunkDocument(doc({ text: longProse(20) }));
      expect(chunks.map((c) => c.chunkIndex)).toEqual(chunks.map((_, i) => i));
    });

    it('no chunk starts or ends on whitespace', () => {
      const chunks = chunkDocument(doc({ text: longProse(12) }));
      for (const chunk of chunks) {
        expect(chunk.text).toBe(chunk.text.trim());
      }
    });
  });

  describe('coverage', () => {
    it('loses no words from a document with no headings', () => {
      const text = longProse(15);
      const chunks = chunkDocument(doc({ text }));

      // Overlap means chunks repeat words, so coverage is checked as a set rather than a
      // concatenation. Dropping content silently is the failure being guarded against: the
      // document would report as indexed while part of it is unsearchable.
      const covered = new Set(
        chunks.flatMap((c) => c.text.split(/\s+/).filter(Boolean)),
      );
      for (const word of new Set(text.split(/\s+/).filter(Boolean))) {
        expect(covered.has(word)).toBe(true);
      }
    });

    it('includes text that precedes the first heading', () => {
      // A preface has no section span of its own. Without the gap-filling in sectionSpans it
      // would be dropped entirely.
      const preface =
        'This preface sits before any heading and must still be indexed.';
      const text = `${preface}\n\nRisk assessment\n\n${longProse(2)}`;
      const chunks = chunkDocument(
        doc({
          text,
          sections: [
            {
              path: 'Risk assessment',
              start: text.indexOf('Risk assessment') + 'Risk assessment'.length,
              end: text.length,
            },
          ],
        }),
      );

      const all = chunks.map((c) => c.text).join(' ');
      expect(all).toContain('This preface sits before any heading');
    });
  });

  describe('sections are hard boundaries', () => {
    it('never lets one chunk span two sections', () => {
      const a = 'Alpha section body sentence one. Alpha body sentence two.';
      const b = 'Beta section body sentence one. Beta body sentence two.';
      const text = `Alpha\n\n${a}\n\nBeta\n\n${b}`;
      const alphaStart = text.indexOf(a);
      const betaStart = text.indexOf(b);

      const chunks = chunkDocument(
        doc({
          text,
          sections: [
            { path: 'Alpha', start: alphaStart, end: betaStart },
            { path: 'Beta', start: betaStart, end: text.length },
          ],
        }),
      );

      for (const chunk of chunks) {
        const mentionsAlpha = chunk.text.includes('Alpha body');
        const mentionsBeta = chunk.text.includes('Beta body');
        // A chunk containing both would have to be attributed to one section, making its
        // citation a guess.
        expect(mentionsAlpha && mentionsBeta).toBe(false);
      }
    });

    it('labels each chunk with its own section path', () => {
      const text = `Alpha\n\n${longProse(3)}\n\nBeta\n\n${longProse(3)}`;
      const betaHeading = text.lastIndexOf('Beta');
      const chunks = chunkDocument(
        doc({
          text,
          sections: [
            {
              path: 'Alpha',
              start: text.indexOf('Alpha') + 5,
              end: betaHeading,
            },
            { path: 'Beta', start: betaHeading + 4, end: text.length },
          ],
        }),
      );

      const paths = new Set(chunks.map((c) => c.sectionPath));
      expect(paths).toContain('Alpha');
      expect(paths).toContain('Beta');
    });

    it('uses a null section path when the format has no headings', () => {
      const chunks = chunkDocument(doc({ text: 'Short body.' }));
      expect(chunks[0].sectionPath).toBeNull();
    });
  });

  describe('sizing', () => {
    it('keeps chunks at or under the max token size', () => {
      const chunks = chunkDocument(doc({ text: longProse(30) }));
      for (const chunk of chunks) {
        expect(chunk.tokenCount).toBeLessThanOrEqual(KB_CHUNK_MAX_TOKENS);
      }
    });

    it('reports a token count matching the chunk text', () => {
      const chunks = chunkDocument(doc({ text: longProse(8) }));
      for (const chunk of chunks) {
        // ally-ai budgets its prompt context from this number without re-tokenising, so a wrong
        // count silently overflows or under-fills the context.
        expect(chunk.tokenCount).toBe(countTokens(chunk.text));
      }
    });

    it('splits a single oversized sentence rather than emitting it whole', () => {
      // A table flattened onto one line: no sentence punctuation anywhere.
      const monster = Array.from({ length: 3000 }, (_, i) => `cell${i}`).join(
        ' ',
      );
      const chunks = chunkDocument(doc({ text: monster }));

      expect(chunks.length).toBeGreaterThan(1);
      for (const chunk of chunks) {
        expect(chunk.tokenCount).toBeLessThanOrEqual(KB_CHUNK_MAX_TOKENS);
      }
    });

    it('terminates on a document made of one huge unbroken token run', () => {
      // Guards the overlap loop: carrying a whole chunk forward as overlap would never advance
      // and would emit identical chunks forever.
      const text = 'x'.repeat(20000);
      const chunks = chunkDocument(doc({ text }));
      expect(chunks.length).toBeGreaterThan(0);
      expect(chunks.length).toBeLessThan(500);
    });
  });

  describe('overlap', () => {
    it('consecutive chunks in the same section share trailing content', () => {
      const chunks = chunkDocument(doc({ text: longProse(20) }));
      expect(chunks.length).toBeGreaterThan(1);

      // Overlap exists so a definition split across a boundary survives intact in one of the two
      // neighbours. Checked as a span overlap rather than a string match, since the second chunk
      // starts at a sentence boundary inside the first.
      const overlapping = chunks
        .slice(1)
        .filter((chunk, i) => chunk.charStart < chunks[i].charEnd);
      expect(overlapping.length).toBeGreaterThan(0);
    });
  });

  describe('page attribution', () => {
    /**
     * Pages long enough that each fills more than one chunk, so a chunk sits wholly inside a
     * single page. With short pages the packer legitimately merges both into one chunk, which
     * tests the spanning case instead — see below.
     */
    const longPages = (): ExtractedDocument => {
      const p1 = `PAGEONE ${longProse(6)}`;
      const p2 = `PAGETWO ${longProse(6)}`;
      const text = `${p1}\n\n${p2}`;
      return doc({
        text,
        pages: [
          { number: 1, start: 0, end: p1.length },
          { number: 2, start: text.indexOf(p2), end: text.length },
        ],
      });
    };

    it('attributes a chunk wholly inside one page to that page alone', () => {
      const chunks = chunkDocument(longPages());

      const singlePage = chunks.filter((c) => c.pageFrom === c.pageTo);
      expect(singlePage.length).toBeGreaterThan(0);
      // Both pages must be represented, i.e. attribution is not just defaulting to page 1.
      expect(new Set(chunks.map((c) => c.pageFrom))).toEqual(new Set([1, 2]));
    });

    it('reports a range when a chunk spans a page break', () => {
      // Two short pages pack into one chunk, which genuinely covers both — a citation for it
      // should say "pp. 1-2" rather than silently claiming one page.
      const p1 = 'Page one sentence about intent.';
      const p2 = 'Page two sentence about plans.';
      const text = `${p1}\n\n${p2}`;
      const chunks = chunkDocument(
        doc({
          text,
          pages: [
            { number: 1, start: 0, end: p1.length },
            { number: 2, start: text.indexOf(p2), end: text.length },
          ],
        }),
      );

      expect(chunks).toHaveLength(1);
      expect(chunks[0].pageFrom).toBe(1);
      expect(chunks[0].pageTo).toBe(2);
    });

    it('uses zero rather than null when the format has no pages', () => {
      // Zero is what a citation renderer reads as "not paginated"; a null would risk rendering
      // "p. null" to a worker.
      const chunks = chunkDocument(doc({ text: 'No pages here.' }));
      expect(chunks[0].pageFrom).toBe(0);
      expect(chunks[0].pageTo).toBe(0);
    });
  });

  describe('token counting', () => {
    it('uses an encoding consistent with the embedding model', () => {
      // Not a value assertion — a sanity check that encode() is wired up and roughly
      // word-scaled. A wrong encoding would silently mis-size every chunk.
      expect(countTokens('')).toBe(0);
      expect(countTokens('hello')).toBeGreaterThan(0);
      expect(countTokens(longProse(1))).toBeGreaterThan(20);
      expect(countTokens(longProse(1))).toBeLessThan(KB_CHUNK_TARGET_TOKENS);
    });
  });
});

describe('per-corpus chunk profiles', () => {
  /**
   * Sizing differs because what reads the passage differs: a 1600-character WhatsApp reply
   * grounds on one clinical idea, while a protocol needs a whole procedure held together (the
   * size the Ally guide's library used before it moved to the Context Library, which segments
   * with this same chunker). The splitting hierarchy is deliberately NOT parameterised — a
   * passage that respects headings and sentences is right for both.
   */
  const larger = {
    targetTokens: 600,
    minTokens: 480,
    maxTokens: 780,
    overlapTokens: 90,
  };
  const whatsapp = KB_CHUNK_PROFILES[KbCorpus.WHATSAPP_QA];

  it('defaults to the WhatsApp profile when no profile is given', () => {
    const text = longProse(30);
    expect(chunkDocument(doc({ text }))).toEqual(
      chunkDocument(doc({ text }), whatsapp),
    );
  });

  it('produces fewer, larger chunks for a larger profile', () => {
    const text = longProse(40);
    const qa = chunkDocument(doc({ text }), whatsapp);
    const library = chunkDocument(doc({ text }), larger);

    expect(library.length).toBeLessThan(qa.length);
    const largest = Math.max(...library.map((c) => c.tokenCount));
    expect(largest).toBeGreaterThan(whatsapp.targetTokens);
    expect(largest).toBeLessThanOrEqual(larger.maxTokens);
  });

  it('keeps every invariant under the larger profile', () => {
    const text = longProse(40);
    const chunks = chunkDocument(doc({ text }), larger);

    expect(chunks.length).toBeGreaterThan(1);
    chunks.forEach((chunk, i) => {
      // Offsets still name the exact characters the text came from — the whole citation
      // chain rests on this, and a changed profile must not quietly break it.
      expect(text.slice(chunk.charStart, chunk.charEnd)).toBe(chunk.text);
      expect(chunk.chunkIndex).toBe(i);
      expect(chunk.charEnd).toBeGreaterThan(chunk.charStart);
    });
  });

  it('still respects section boundaries under the larger profile', () => {
    const first = longProse(2);
    const text = `Identity\n\n${first}\n\nSpeech\n\n${longProse(2)}`;
    const chunks = chunkDocument(
      doc({
        text,
        sections: [
          { path: 'Identity', start: 0, end: text.indexOf('Speech') },
          { path: 'Speech', start: text.indexOf('Speech'), end: text.length },
        ],
      }),
      larger,
    );

    expect(chunks.length).toBeGreaterThan(1);
    expect(new Set(chunks.map((c) => c.sectionPath))).toEqual(
      new Set(['Identity', 'Speech']),
    );
  });

  it('overlaps neighbours in every profile, so a straddling thought survives', () => {
    const chunks = chunkDocument(doc({ text: longProse(40) }), larger);
    expect(chunks.length).toBeGreaterThan(1);
    // Adjacent chunks share characters, so two neighbours can both be retrieved for one
    // thought.
    expect(chunks[1].charStart).toBeLessThan(chunks[0].charEnd);
  });
});

describe('headingsWithPassage (assistant book)', () => {
  const profile = KB_CHUNK_PROFILES[KbCorpus.WHATSAPP_QA];
  const book = (extracted: ExtractedDocument) =>
    chunkDocument(extracted, profile, { headingsWithPassage: true });

  /** Sections as the paste extractor marks them: each one starting after its heading line. */
  const afterHeadings = (text: string, headings: string[]) => {
    const sections = headings.map((h) => {
      const at = text.indexOf(h);
      return { path: h, start: at + h.length, end: text.length };
    });
    for (let i = 0; i < sections.length - 1; i += 1) {
      sections[i].end = text.indexOf(headings[i + 1]);
    }
    return doc({ text, sections });
  };

  it('never emits a chunk that is only a heading (paste with headings after their line)', () => {
    const text =
      'Opening hours\nWe are open from 9 in the morning to 5 in the evening, Monday to Friday.\n\n' +
      'Contact us\nCall 080 1234 5678 or write to us; a person answers every message.';
    const before = chunkDocument(
      afterHeadings(text, ['Opening hours', 'Contact us']),
      profile,
    );
    // The old cut: the first heading alone, and the next heading trailing the passage before it.
    expect(before.map((c) => c.text)).toContain('Opening hours');
    expect(before.some((c) => c.text.endsWith('Contact us'))).toBe(true);

    const chunks = book(afterHeadings(text, ['Opening hours', 'Contact us']));
    expect(chunks.map((c) => c.text)).toEqual([
      'Opening hours\nWe are open from 9 in the morning to 5 in the evening, Monday to Friday.',
      'Contact us\nCall 080 1234 5678 or write to us; a person answers every message.',
    ]);
    expect(chunks.map((c) => c.sectionPath)).toEqual([
      'Opening hours',
      'Contact us',
    ]);
  });

  it('joins a run of headings (and heading-like lines) to the passage after them', () => {
    // Sections as the heading-aware paste extractor marks them: each starting AT its line.
    const text =
      'Contact us\nGet In Touch\nAddress\n12 Park Road, Indiranagar, near the bus stop\n' +
      'Bangalore - 560038\nEmail\ninfo@example.org';
    const at = (h: string) => text.indexOf(h);
    const heads = [
      'Contact us',
      'Get In Touch',
      'Address',
      'Bangalore - 560038',
      'Email',
    ];
    const sections = heads.map((h, i) => ({
      path: h,
      start: at(h),
      end: i + 1 < heads.length ? at(heads[i + 1]) : text.length,
    }));
    const extracted = doc({ text, sections });

    const old = chunkDocument(extracted, profile).map((c) => c.text);
    expect(old).toEqual(expect.arrayContaining(['Contact us', 'Get In Touch']));

    const chunks = book(extracted);
    for (const chunk of chunks) {
      expect(chunk.text.split('\n').length).toBeGreaterThan(1);
    }
    expect(chunks[0].text).toBe(
      'Contact us\nGet In Touch\nAddress\n12 Park Road, Indiranagar, near the bus stop',
    );
    expect(chunks[0].sectionPath).toBe('Address');
    expect(chunks[1].text).toBe('Bangalore - 560038\nEmail\ninfo@example.org');
  });

  it('moves an HTML-style heading (section starting after it) to the front of its section', () => {
    const text =
      'Intro paragraph about the helpline and who it is for.\n\nOpening hours\n\n' +
      'We are open every day from 9 to 5.';
    const start = text.indexOf('Opening hours') + 'Opening hours'.length;
    const chunks = book(
      doc({
        text,
        sections: [
          { path: 'Services > Opening hours', start, end: text.length },
        ],
      }),
    );
    expect(chunks.map((c) => c.text)).toEqual([
      'Intro paragraph about the helpline and who it is for.',
      'Opening hours\n\nWe are open every day from 9 to 5.',
    ]);
  });

  it('joins a trailing heading-only section to the one before, and keeps a lone heading', () => {
    const text = 'Our story\nWe started in 2015 to help people talk.\nThe end';
    const sections = [
      { path: 'Our story', start: 0, end: text.indexOf('The end') },
      { path: 'The end', start: text.indexOf('The end'), end: text.length },
    ];
    expect(book(doc({ text, sections })).map((c) => c.text)).toEqual([text]);
    expect(
      book(
        doc({
          text: 'Welcome',
          sections: [{ path: 'Welcome', start: 0, end: 7 }],
        }),
      ).map((c) => c.text),
    ).toEqual(['Welcome']);
  });

  it('keeps every offset honest and loses no words', () => {
    const text =
      'Home\nAbout\nOpening hours\n' +
      // Longer than one chunk, so it is packed (a shorter one is cut into its facts).
      longProse(10) +
      '\nContact us\nEmail\n' +
      longProse(2);
    const heads = ['Home', 'About', 'Opening hours', 'Contact us', 'Email'];
    const at = (h: string) => text.indexOf(`${h}\n`);
    const sections = heads.map((h, i) => ({
      path: h,
      start: at(h),
      end: i + 1 < heads.length ? at(heads[i + 1]) : text.length,
    }));
    const chunks = book(doc({ text, sections }));
    for (const c of chunks) {
      expect(text.slice(c.charStart, c.charEnd)).toBe(c.text);
      expect(c.text.split('\n').filter(Boolean).length).toBeGreaterThan(1);
    }
    const words = new Set(chunks.flatMap((c) => c.text.split(/\s+/)));
    for (const w of text.split(/\s+/).filter(Boolean))
      expect(words.has(w)).toBe(true);
  });
});

describe('short documents and owner notes: one passage per fact (10 Dec findings, #2)', () => {
  const notes = [
    'What courses do you run, and what do they cost? Acting course Rs 1500, starts 5 Jan',
    'Do you hold free workshops? Sunday 4–6 pm, Nehru Park, no registration',
    'How can people reach you? Call 98200 12345, 10 am to 6 pm',
  ].join('\n');

  it('cuts the owner notes into one passage a line, even without end punctuation', () => {
    const chunks = chunkDocument(doc({ text: notes }), undefined, {
      linePerFact: true,
    });
    expect(chunks.map((c) => c.text)).toEqual(notes.split('\n'));
    for (const c of chunks) {
      expect(notes.slice(c.charStart, c.charEnd)).toBe(c.text);
    }
  });

  it('keeps owner notes one passage a line when they are longer than one chunk', () => {
    const many = Array.from(
      { length: 60 },
      (_, i) => `Question ${i}? The answer to question number ${i} is here`,
    ).join('\n');
    expect(countTokens(many)).toBeGreaterThan(KB_CHUNK_TARGET_TOKENS);
    const chunks = chunkDocument(doc({ text: many }), undefined, {
      linePerFact: true,
    });
    expect(chunks).toHaveLength(60);
    expect(chunks[59].text).toBe(
      'Question 59? The answer to question number 59 is here',
    );
  });

  it('cuts a short page into its sentences, joining lines a PDF wrapped', () => {
    const page =
      'Volunteer handbook\n' +
      'Volunteers must sign in at the front desk before every\n' +
      'shift and sign out when they leave.\n' +
      'The safeguarding lead is Meera Shah; report any concern to her\n' +
      'within 24 hours.\n\n' +
      'Bring:\nan ID card\na water bottle.';
    const chunks = chunkDocument(doc({ text: page }));
    expect(chunks.map((c) => c.text)).toEqual([
      'Volunteer handbook\nVolunteers must sign in at the front desk before every\nshift and sign out when they leave.',
      'The safeguarding lead is Meera Shah; report any concern to her\nwithin 24 hours.',
      'Bring:\nan ID card\na water bottle.',
    ]);
    expect(chunks.map((c) => c.chunkIndex)).toEqual([0, 1, 2]);
  });

  it('joins a short last line to the fact before it', () => {
    const text =
      'The workshop is on Sunday from 4 to 6 pm at Nehru Park.\nThank you';
    const chunks = chunkDocument(doc({ text }));
    expect(chunks).toHaveLength(1);
    expect(chunks[0].text).toBe(text);
  });

  it('still keeps a short document in its sections and pages', () => {
    const text =
      'Fees\nThe acting course costs Rs 1500 and starts on 5 January.\n' +
      'Where\nThe Sunday workshop is in Nehru Park, from 4 to 6 pm.';
    const second = text.indexOf('Where');
    const chunks = chunkDocument(
      doc({
        text,
        sections: [
          { path: 'Fees', start: 0, end: second },
          { path: 'Where', start: second, end: text.length },
        ],
        pages: [{ number: 1, start: 0, end: text.length }],
      }),
    );
    expect(chunks.map((c) => c.sectionPath)).toEqual(['Fees', 'Where']);
    expect(chunks.every((c) => c.pageFrom === 1)).toBe(true);
  });

  it('packs a document longer than one chunk exactly as before', () => {
    const text = longProse(12);
    expect(countTokens(text)).toBeGreaterThan(KB_CHUNK_TARGET_TOKENS);
    const chunks = chunkDocument(doc({ text }));
    for (const c of chunks) expect(c.tokenCount).toBeGreaterThan(100);
  });
});
