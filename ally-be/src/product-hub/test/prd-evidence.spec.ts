import {
  type DocSource,
  labelFor,
  readWriterOutput,
  technicalSources,
  type WriterFact,
  type WriterInput,
} from '../prd-document/prd-document.rules';
import {
  CLAIMS_RESEARCH,
  isTechnical,
  NO_EVIDENCE_YET,
  plainSource,
} from '../prd-document/prd-evidence.rules';

const src = (over: Partial<DocSource> & { key: string }): DocSource => ({
  kind: 'finding',
  label: over.key,
  href: null,
  ...over,
});
const SOURCES: Record<string, DocSource> = Object.fromEntries(
  [
    src({ key: 'words:7:2026-12-01', kind: 'answer', name: 'Asha Rao' }),
    src({ key: 'agent:2026-12-01', kind: 'agent' }),
    src({ key: 'analytics:Usage', kind: 'analytics', label: 'Analytics' }),
    src({ key: 'interviews:Pilot', label: 'User interviews · Pilot' }),
    src({
      key: 'finding:src/invoices/invoice.service.ts',
      label: 'src/invoices/invoice.service.ts',
    }),
  ].map((s) => [s.key, s]),
);
const FACTS: [string, string][] = [
  ['words:7:2026-12-01', 'invoices get stuck and we redo them for days'],
  ['agent:2026-12-01', 'Invoices should send again on their own.'],
  ['analytics:Usage', '12 of 40 invoices failed last month.'],
  ['interviews:Pilot', 'Three clerks redo invoices by hand.'],
  ['finding:src/invoices/invoice.service.ts', 'Ally retries an invoice once.'],
];
const input: WriterInput = {
  title: 'Invoices stop',
  write: ['summary', 'evidence', 'existing'],
  facts: FACTS.map(
    ([key, text], i) =>
      ({
        id: `F${i + 1}`,
        text,
        context: [],
        sections: [],
        sources: [key],
        at: '2026-12-01',
        correction: false,
      }) as WriterFact,
  ),
  sources: SOURCES,
  decision: null,
  betStatement: null,
  evidenceToGather: [],
  checks: 1,
  pieces: 1,
};
const read = (answer: Record<string, unknown>) =>
  readWriterOutput(JSON.stringify({ existing: {}, ...answer }), input);

describe('PRD evidence is only what something outside backs (12-23)', () => {
  it("shows a person's claim in their own words, never as data", () => {
    const { content, problems } = read({
      evidence: {
        header: 'Support data and research back this.',
        items: [
          {
            text: 'Support data shows these failures lead to days of rework.',
            facts: ['F1'],
          },
        ],
      },
    });
    expect(content.evidence).toEqual({
      header: NO_EVIDENCE_YET,
      items: [
        {
          text: 'Asha says: “invoices get stuck and we redo them for days”. Not checked yet.',
          sources: ['words:7:2026-12-01'],
        },
      ],
    });
    expect(problems).toEqual([]);
  });

  it('drops a line only the agent backs, and code is not evidence of a need', () => {
    const { content } = read({
      evidence: {
        header: '',
        items: [
          { text: 'Support data shows days of manual work.', facts: ['F2'] },
          { text: 'Ally retries an invoice once.', facts: ['F5'] },
          { text: 'Everybody wants this change.', facts: [] },
        ],
      },
    });
    expect(content.evidence).toEqual({ header: NO_EVIDENCE_YET, items: [] });
  });

  it('keeps real evidence first, without the agent as a source', () => {
    const { content } = read({
      evidence: {
        header: 'Usage and interviews agree.',
        items: [
          { text: 'Invoices are a daily problem.', facts: ['F1'] },
          {
            text: 'Usage data shows 12 of 40 invoices failed.',
            facts: ['F3', 'F2'],
          },
        ],
      },
    });
    expect(content.evidence!.header).toBe('Usage and interviews agree.');
    expect(content.evidence!.items[0]).toEqual({
      text: 'Usage data shows 12 of 40 invoices failed.',
      sources: ['analytics:Usage'],
    });
    expect(content.evidence!.items[1].text).toMatch(/^Asha says: /);
  });

  it('refuses "research found" anywhere it cites no research', () => {
    const { content, problems } = read({
      summary: {
        text: 'Research found that invoices stop. Clerks redo invoices.',
        facts: ['F1'],
      },
    });
    expect(content.summary!.text).toBe('Clerks redo invoices.');
    expect(problems[0]).toMatch(/cites none/);
    expect(
      read({
        summary: { text: 'Interviews show clerks redo them.', facts: ['F4'] },
      }).content.summary,
    ).not.toBeNull();
  });

  it('keeps file names and pull requests out of the text, and names sources plainly', () => {
    const { content } = read({
      existing: {
        text: { text: 'Ally retries an invoice once.', facts: ['F5'] },
        items: [{ text: 'Retries live in src/invoices today.', facts: ['F5'] }],
      },
    });
    expect(content.existing!.text!.text).toBe('Ally retries an invoice once.');
    expect(content.existing!.items).toEqual([]);
    const code = SOURCES['finding:src/invoices/invoice.service.ts'];
    expect(labelFor(code, 7)).toBe('How Ally works today');
    expect(plainSource('Pull request #12: fix retries')).toEqual({
      label: 'Past changes to Ally',
      technical: 'Pull request #12: fix retries',
    });
    expect(
      technicalSources({
        content,
        sources: SOURCES,
        evidenceToGather: [],
        checks: 1,
        pieces: 1,
        layout: 2,
      }),
    ).toEqual(['src/invoices/invoice.service.ts']);
  });

  it('leaves ordinary words alone', () => {
    for (const t of [
      'Other apps/websites do this.',
      'Clerks need the data to be right.',
      'Reports are sent every week.',
      "Ally's roles",
    ]) {
      expect(isTechnical(t)).toBe(false);
      expect(CLAIMS_RESEARCH.test(t)).toBe(false);
    }
  });
});
