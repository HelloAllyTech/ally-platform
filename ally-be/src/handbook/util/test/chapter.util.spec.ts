import { HandbookGateCode } from '../../enum/handbook.enum';
import {
  bodyWordCount,
  countViews,
  fenceAttrs,
  hasRawHtml,
  chapterReferencesSource,
  checkChapter,
  checkDiagram,
  copiesNotes,
  gateCodes,
  normaliseChapter,
  parseJsonObject,
  readingMinutes,
  WrittenChapter,
} from '../chapter.util';

/** Synthetic prose of `n` distinct-ish words (no real text). */
function prose(n: number, seed = 'alpha'): string {
  const vocab = [
    'models',
    'learn',
    'patterns',
    'from',
    'examples',
    'people',
    'teach',
    'with',
    'stories',
    'and',
    'practice',
    'over',
    'time',
    'carefully',
  ];
  const words: string[] = [];
  for (let i = 0; i < n; i++)
    words.push(i % 13 === 0 ? `${seed}${i}` : vocab[(i * 7) % vocab.length]);
  return words.join(' ') + '.';
}

const DIAGRAM = [
  '```mermaid alt="Three boxes show data flowing into a model and out as a prediction" caption="From examples to a prediction"',
  'flowchart LR',
  '  A[Examples] --> B[Model]',
  '  B -->|makes| C[Prediction]',
  '```',
].join('\n');

function good(extra = ''): WrittenChapter {
  return {
    inShort:
      'Models learn from many examples. They spot patterns and use them to make guesses about new cases.',
    bodyMd: [
      '## Why it matters',
      prose(150, 'w'),
      '## How it works',
      prose(450, 'h'),
      DIAGRAM,
      '## A worked example',
      prose(250, 'e'),
      ':::deeper',
      prose(150, 'd'),
      ':::',
      extra,
    ].join('\n\n'),
    takeaways: ['One.', 'Two.', 'Three.'],
    glossary: [
      { term: 'Model', definition: 'A program that learned from examples.' },
    ],
  };
}

const ctx = {
  bookSlug: 'ai',
  linkablePaths: new Set(['basics/learning/how-models-learn']),
  noteTexts: [
    'A model improves its guesses by comparing them with the right answers many times over.',
  ],
};

describe('handbook chapter checks', () => {
  it('parses JSON through fences and prose', () => {
    expect(parseJsonObject('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(parseJsonObject('Sure! {"a":2} done')).toEqual({ a: 2 });
    expect(parseJsonObject('[1,2]')).toBeNull();
  });

  it('a good chapter has no problems', () => {
    expect(checkChapter(good(), ctx)).toEqual([]);
    expect(bodyWordCount(good().bodyMd)).toBeGreaterThan(800);
    expect(readingMinutes(1100)).toBe(5);
  });

  it('normalise strips external links, demotes h1, closes blocks, removes views without disagreement', () => {
    const { chapter, fixes } = normaliseChapter(
      {
        bodyMd:
          '# Title\n\nSee [this](https://example.org/x) and https://example.org/y now.\n\n:::views\n**One view:** a\n:::\n\n:::deeper\nopen',
        inShort: ' x ',
        takeaways: ['a', '', 3],
        glossary: [
          { term: 'T', definition: 'D' },
          { term: '', definition: 'x' },
        ],
      },
      1,
    );
    expect(chapter.bodyMd).not.toMatch(/example\.org/);
    expect(chapter.bodyMd).toMatch(/See this and/);
    expect(chapter.bodyMd).toMatch(/^## Title/);
    expect(chapter.bodyMd).not.toMatch(/:::views/);
    expect(chapter.bodyMd.trim().endsWith(':::')).toBe(true);
    expect(chapter.takeaways).toEqual(['a']);
    expect(chapter.glossary).toHaveLength(1);
    expect(fixes).toEqual(
      expect.arrayContaining([
        'external_links_removed',
        'h1_demoted',
        'block_closed',
        'views_removed',
      ]),
    );
  });

  it('keeps a views block when the key points really disagree', () => {
    const { chapter } = normaliseChapter(
      { bodyMd: 'x\n\n:::views\n**One view:** a\n\n**Another view:** b\n:::' },
      2,
    );
    expect(chapter.bodyMd).toMatch(/:::views/);
    expect(chapter.bodyMd).not.toMatch(/One view|Another view/);
    expect(chapter.bodyMd).toMatch(/^a$/m);
  });

  describe('diagrams (structural, mermaid is not a server dependency)', () => {
    const body = DIAGRAM.split('\n').slice(1, -1).join('\n');
    const info = DIAGRAM.split('\n')[0].replace('```mermaid', '');
    it('reads alt and caption from the fence info string', () => {
      expect(fenceAttrs(' alt="a b c" caption="d"')).toEqual({
        alt: 'a b c',
        caption: 'd',
      });
    });
    it('accepts a plain flowchart with alt and caption', () => {
      expect(checkDiagram(body, info)).toEqual({
        ok: true,
        hasAlt: true,
        hasCaption: true,
        nodes: 3,
      });
    });
    it.each([
      ['no header', 'A --> B'],
      ['sequence diagram', 'sequenceDiagram\n A->>B: hi'],
      ['styling', 'flowchart LR\nA --> B\nstyle A fill:#f00'],
      ['click handler', 'flowchart LR\nA --> B\nclick A callback'],
      ['html in label', 'flowchart LR\nA[<b>x</b>] --> B'],
      ['dangling edge', 'flowchart LR\nA -->'],
      ['unbalanced bracket', 'flowchart LR\nA[x --> B'],
      [
        'too many boxes',
        'flowchart LR\n' +
          'A-->B\nB-->C\nC-->D\nD-->E\nE-->F\nF-->G\nG-->H\nH-->I',
      ],
      ['unclosed subgraph', 'flowchart LR\nsubgraph X\nA --> B'],
    ])('rejects %s', (_label, src) => {
      expect(
        checkDiagram(src, ' alt="a full description here" caption="c"').ok,
      ).toBe(false);
    });
    it('needs alt text and a caption', () => {
      const r = checkDiagram('flowchart LR\nA --> B');
      expect(r.ok).toBe(true);
      expect(r.hasAlt).toBe(false);
      expect(r.hasCaption).toBe(false);
      expect(
        checkDiagram('flowchart LR\nA --> B', ' alt="three word alt"')
          .hasCaption,
      ).toBe(false);
      expect(checkDiagram('flowchart LR\nA --> B', ' caption="x"').hasAlt).toBe(
        false,
      );
    });
  });

  describe('each gate has a failing case', () => {
    const codes = (ch: WrittenChapter) => gateCodes(checkChapter(ch, ctx));

    it('word count', () => {
      expect(
        codes({ ...good(), bodyMd: '## Why it matters\n\n' + prose(200) }),
      ).toContain(HandbookGateCode.WORD_COUNT);
      expect(
        codes({ ...good(), bodyMd: good().bodyMd + '\n\n' + prose(1200) }),
      ).toContain(HandbookGateCode.WORD_COUNT);
    });
    it('in short and takeaways', () => {
      expect(codes({ ...good(), inShort: '' })).toContain(
        HandbookGateCode.MISSING_IN_SHORT,
      );
      expect(codes({ ...good(), takeaways: ['only one'] })).toContain(
        HandbookGateCode.MISSING_TAKEAWAYS,
      );
    });
    it('broken diagram and missing alt', () => {
      expect(
        codes(
          good(
            '```mermaid alt="a long enough alt text" caption="c"\npie title x\n```',
          ),
        ),
      ).toContain(HandbookGateCode.DIAGRAM_BROKEN);
      expect(codes(good('```mermaid\nflowchart LR\nA --> B\n```'))).toContain(
        HandbookGateCode.DIAGRAM_ALT_MISSING,
      );
      // caption without alt, and alt without caption, both hold
      expect(
        codes(good('```mermaid caption="x"\nflowchart LR\nA --> B\n```')),
      ).toContain(HandbookGateCode.DIAGRAM_ALT_MISSING);
      expect(
        codes(good('```mermaid alt="a b c d"\nflowchart LR\nA --> B\n```')),
      ).toContain(HandbookGateCode.DIAGRAM_ALT_MISSING);
      expect(codes(good('```mermaid\nflowchart LR\nA --> B'))).toContain(
        HandbookGateCode.DIAGRAM_BROKEN,
      );
    });
    it('views block with one view, or with written labels', () => {
      expect(
        codes(good(':::views Is it?\nOnly one side here.\n:::')),
      ).toContain(HandbookGateCode.VIEWS_FORMAT);
      expect(codes(good(':::views\nFirst side.\n\nSecond side.\n:::'))).toEqual(
        [],
      );
      expect(
        codes(good(':::views\n- First side.\n- Second side.\n:::')),
      ).toEqual([]);
      expect(
        codes(good(':::views\n**One view:** a\n\n**Another view:** b\n:::')),
      ).toContain(HandbookGateCode.VIEWS_FORMAT);
      expect(countViews('a\n\nb\n\nc')).toBe(3);
    });
    it('raw HTML', () => {
      expect(codes(good('A <div>box</div> here.'))).toContain(
        HandbookGateCode.RAW_HTML,
      );
      expect(codes(good('Use `<div>` in code spans freely.'))).toEqual([]);
      expect(hasRawHtml('a < b and c > d')).toBe(false);
    });
    it('dead internal link', () => {
      expect(
        codes(good('See [it](/book/ai/basics/learning/how-models-learn).')),
      ).toEqual([]);
      expect(codes(good('See [it](/book/ai/nowhere/at-all).'))).toContain(
        HandbookGateCode.DEAD_LINK,
      );
      expect(codes(good('See [it](relative/path).'))).toContain(
        HandbookGateCode.DEAD_LINK,
      );
    });
    it('copying a key point word for word', () => {
      expect(codes(good(ctx.noteTexts[0]))).toContain(
        HandbookGateCode.COPY_OVERLAP,
      );
    });
    it('naming or alluding to a source', () => {
      expect(codes(good('As the author explains, this is so.'))).toContain(
        HandbookGateCode.SOURCE_REFERENCE,
      );
      expect(codes(good('Jane Doe argues that it is so.'))).toContain(
        HandbookGateCode.SOURCE_REFERENCE,
      );
      expect(codes(good('Results vary (see Figure 3).'))).toContain(
        HandbookGateCode.SOURCE_REFERENCE,
      );
      expect(codes(good('Smith (2019) found this.'))).toContain(
        HandbookGateCode.SOURCE_REFERENCE,
      );
    });
    it('template and length target only ask for a retry, never hold', () => {
      const ch = {
        ...good(),
        bodyMd: good().bodyMd.replace('## A worked example', '## Example'),
      };
      const problems = checkChapter(ch, ctx);
      expect(problems.map((p) => p.code)).toContain('template');
      expect(gateCodes(problems)).toEqual([]);
    });
  });

  it('source-reference check allows the handbook to talk about itself and about views', () => {
    expect(
      chapterReferencesSource(
        'In this chapter you will see how the handbook is organised.',
      ),
    ).toBe(false);
    expect(
      chapterReferencesSource(
        'Some argue that more data always helps; others disagree.',
      ),
    ).toBe(false);
  });

  it('no-copy: a paraphrase passes, a lifted run fails, runs never span two notes', () => {
    const notes = [
      'alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu',
      'nu xi omicron pi rho sigma tau upsilon',
    ];
    expect(
      copiesNotes(
        'a completely different explanation of the same idea in other words',
        notes,
      ),
    ).toBe(false);
    expect(
      copiesNotes(
        'so alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu',
        notes,
      ),
    ).toBe(true);
    expect(
      copiesNotes('iota kappa lambda mu nu xi omicron pi rho', notes),
    ).toBe(false);
  });
});
