import { fenceScrubDeep } from 'src/strategy-agent/util/strategy-fence.util';
import { ClUseCase } from 'src/context-library/enum/context-library.enum';
import {
  contextLabel,
  sourceClassOf,
  twoSourcesWay,
  WEAK_SOURCE_CLASSES,
} from '../old-roadmap/old-roadmap.rules';
import {
  criterionVerdict,
  type CriterionRule,
  type EvidenceFact,
} from '../pieces/pieces.rules';
import { cleanFindings, sourceHits } from '../interview/interview.rules';
import {
  CONTEXT_RESULTS_LIMIT,
  CONTEXT_SEARCHES_PER_RUN,
  contextItems,
  contextQueries,
  refClass,
  type ContextHit,
} from '../interview/research-sources';
import {
  HubResearchSources,
  RetrievalContextLibrary,
} from '../interview/research-sources.service';
import { HUB_SOURCE_TOOLS } from '../interview/interview.constants';
import { HUB_SOURCE_TOOL_DEFS } from '../interview/interview-gateway-tools.service';
import { endStep, hasStepLine } from '../interview/research-steps';
import { sourceOf, type DocEvidence } from '../prd-document/prd-document.rules';

const hit = (code: string, over: Partial<ContextHit> = {}): ContextHit => ({
  code,
  statement:
    'Measure adoption by the share of target users who return in week two',
  card: `[${code} · must · metrics · strong] Measure adoption by the share of target users who return in week two`,
  band: 'strong',
  ...over,
});

/**
 * Chunk 10r: the Context Library as a research source. Its items are general best practice: they
 * may back findings and proposed answers, never the evidence check (`two_sources`) on their own.
 */
describe('chunk 10r: Context Library source class', () => {
  it('classifies context: refs as context, a weak class like web', () => {
    expect(sourceClassOf({ sourceRef: 'context:FP-0142' })).toBe('context');
    expect(sourceClassOf({ sourceRef: 'CONTEXT:LD-0004' })).toBe('context');
    expect(refClass('context:FP-0142')).toBe('context');
    expect(WEAK_SOURCE_CLASSES).toEqual(['web', 'context']);
    for (const item of contextItems([hit('FP-0142'), hit('BL-0007')])) {
      expect(sourceClassOf({ sourceRef: item.sourceRef })).toBe('context');
    }
  });

  it('reads a context ref as "Context Library · CODE"', () => {
    expect(contextLabel('context:fp-0142')).toBe('Context Library · FP-0142');
    expect(contextLabel('web:https://a.example')).toBeNull();
    expect(contextLabel('context:not a code')).toBeNull();
  });
});

describe('chunk 10r: two_sources never met by the Context Library alone', () => {
  const rule: CriterionRule = {
    key: 'independent_evidence',
    label: 'Backed by evidence, or a plan to gather it',
    required: true,
    answeredBy: 'piece_expertise',
    expertiseTagId: null,
    evidenceRule: 'two_sources',
  };
  let n = 0;
  const ev = (over: Partial<EvidenceFact>): EvidenceFact => ({
    id: `e${++n}`,
    criterionKey: 'independent_evidence',
    kind: 'source',
    grade: 'met',
    recordedBy: 'judge',
    counts: true,
    sourceRef: null,
    sourceLabel: null,
    linkedIdeaId: null,
    quote: 'some words',
    withdrawnAt: null,
    ...over,
  });
  const answer = (over: Partial<EvidenceFact> = {}) =>
    ev({ kind: 'answer', recordedBy: 'person', ...over });
  const verdict = (evidence: EvidenceFact[]) =>
    criterionVerdict(rule, evidence);

  it('context sources alone do not meet it', () => {
    const out = verdict([
      ev({ sourceRef: 'context:FP-0142' }),
      ev({ sourceRef: 'context:LD-0004' }),
    ]);
    expect(out.verdict).toBe('partly_met');
    expect(out.settledBy).toBeUndefined();
  });

  it("a person's answer plus context does not meet it", () => {
    expect(
      verdict([answer(), ev({ sourceRef: 'context:FP-0142' })]).verdict,
    ).toBe('partly_met');
  });

  it('context plus web does not meet it', () => {
    expect(
      verdict([
        ev({ sourceRef: 'context:FP-0142' }),
        ev({ sourceRef: 'web:https://example.org' }),
      ]).verdict,
    ).toBe('partly_met');
    expect(
      twoSourcesWay([
        {
          sourceId: 'ref:context:fp-0142',
          kind: 'source',
          label: 'x',
          quote: 'q',
          sourceClass: 'context',
        },
      ]),
    ).toBeNull();
  });

  it('beside an internal source it is fine, and "Backed by" names it readably', () => {
    const out = verdict([
      answer(),
      ev({ sourceRef: 'context:FP-0142', sourceLabel: 'FP-0142' }),
      ev({ sourceRef: 'bugs:B1', sourceLabel: 'Bug reports' }),
    ]);
    expect(out.verdict).toBe('met');
    expect(out.settledBy).toEqual({
      by: 'evidence',
      sources: ['Context Library · FP-0142', 'Bug reports'],
    });
  });

  it('a plain source rule still counts a context item as a source', () => {
    const sourceRule: CriterionRule = { ...rule, evidenceRule: 'source' };
    expect(
      criterionVerdict(sourceRule, [ev({ sourceRef: 'context:FP-0142' })])
        .verdict,
    ).toBe('met');
  });
});

describe('chunk 10r: shaping and finding refs', () => {
  it('keeps real codes once each, capped, with the ref set by code', () => {
    const items = contextItems([
      hit('FP-0142'),
      hit('FP-0142'),
      hit('not-a-code'),
      hit('ld-0004', { band: 'good' }),
    ]);
    expect(items.map((i) => [i.sourceRef, i.band])).toEqual([
      ['context:FP-0142', 'strong'],
      ['context:LD-0004', 'good'],
    ]);
    expect(items[0].title).toMatch(
      /^Context Library FP-0142: Measure adoption/,
    );
    expect(
      contextItems(Array.from({ length: 20 }, (_, i) => hit(`FP-${1000 + i}`))),
    ).toHaveLength(CONTEXT_RESULTS_LIMIT);
  });

  it('reads queries as a list, one string, or query; capped at 4', () => {
    expect(contextQueries({ queries: ['a', 'a', ' b '] })).toEqual(['a', 'b']);
    expect(contextQueries({ queries: 'one' })).toEqual(['one']);
    expect(contextQueries({ query: 'q' })).toEqual(['q']);
    expect(contextQueries({ queries: ['1', '2', '3', '4', '5'] })).toHaveLength(
      4,
    );
    expect(contextQueries({})).toEqual([]);
  });

  it('a code survives the data fence, and a finding citing it keeps the context ref', () => {
    const answer = { ok: true, items: contextItems([hit('FP-0142')]) };
    const fenced = fenceScrubDeep(answer);
    expect(JSON.stringify(fenced)).toContain('context:FP-0142');
    const seen = sourceHits(answer);
    expect(seen[0].ref).toBe('context:FP-0142');
    for (const cited of [
      { sourceLabel: 'FP-0142', sourceRef: 'context:FP-0142' },
      { sourceLabel: (fenced.items[0] as { title: string }).title },
      { sourceLabel: 'Context Library FP-0142', sourceRef: 'FP-0142' },
    ]) {
      const { kept } = cleanFindings(
        'run',
        0,
        [
          {
            criterionKey: 'success_measure',
            text: 'Measure adoption by the share of target users who return in week two',
            outcome: 'answered',
            ...cited,
          },
        ],
        ['success_measure'],
        seen,
      );
      expect(kept).toHaveLength(1);
      expect(kept[0].sourceRef).toBe('context:FP-0142');
    }
  });

  it('is a source tool with a definition and a step line', () => {
    expect(HUB_SOURCE_TOOLS).toContain('context_library_search');
    expect(HUB_SOURCE_TOOL_DEFS.map((t) => t.name)).toContain(
      'context_library_search',
    );
    expect(hasStepLine('context_library_search')).toBe(true);
    const at = new Date('2026-12-11T10:00:00Z');
    expect(
      endStep(
        'context_library_search',
        { ok: true, items: contextItems([hit('FP-0142'), hit('BL-0007')]) },
        at,
      ),
    ).toMatchObject({
      status: 'done',
      label: 'Searched the Context Library',
      detail: '2 guidance items (FP-0142, BL-0007)',
    });
  });

  it('the PRD document reads a context ref as a Context Library link', () => {
    const e: DocEvidence = {
      id: 'e1',
      ideaPieceId: 'p1',
      criterionKey: 'success_measure',
      kind: 'source',
      grade: 'met',
      quote: 'q',
      sourceRef: 'context:FP-0142',
      sourceLabel: 'Context Library FP-0142: Measure adoption',
      linkedIdeaId: null,
      recordedBy: 'judge',
      recordedByUserId: null,
      recordedByName: null,
      counts: true,
      withdrawnAt: null,
      createdAt: '2026-12-11T10:00:00Z',
    } as DocEvidence;
    expect(sourceOf(e)).toMatchObject({
      label: 'Context Library · FP-0142',
      href: '/context-library?chunk=FP-0142',
    });
  });
});

describe('chunk 10r: the context_library_search tool', () => {
  const make = (library?: { search: jest.Mock }) =>
    new HubResearchSources(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      undefined,
      library,
    );

  it('answers context items with the note that they are not evidence of need', async () => {
    const library = { search: jest.fn(async () => [hit('FP-0142')]) };
    const out = await make(library).run(
      'context_library_search',
      { queries: ['measuring adoption of an admin screen'] },
      'run-1',
    );
    expect(library.search).toHaveBeenCalledWith(
      ['measuring adoption of an admin screen'],
      'run-1',
    );
    expect(out).toMatchObject({ ok: true, class: 'context' });
    expect(out.note).toMatch(/never evidence that Ally's users need/);
    expect((out.items as { sourceRef: string }[])[0].sourceRef).toBe(
      'context:FP-0142',
    );
  });

  it('caps searches per run, and asks for queries', async () => {
    const library = { search: jest.fn(async () => [hit('FP-0142')]) };
    const s = make(library);
    for (let i = 0; i < CONTEXT_SEARCHES_PER_RUN; i++)
      await s.run('context_library_search', { queries: [`q${i}`] }, 'r');
    const over = await s.run('context_library_search', { queries: ['x'] }, 'r');
    expect(over).toMatchObject({ ok: true, items: [] });
    expect(library.search).toHaveBeenCalledTimes(CONTEXT_SEARCHES_PER_RUN);
    // Another run has its own allowance.
    await s.run('context_library_search', { queries: ['x'] }, 'r2');
    expect(library.search).toHaveBeenCalledTimes(CONTEXT_SEARCHES_PER_RUN + 1);
    expect(await s.run('context_library_search', {}, 'r3')).toMatchObject({
      ok: false,
      class: 'context',
    });
  });

  it('a failed search is a soft failure that says nothing about the library', async () => {
    const library = {
      search: jest.fn(async () => {
        throw new Error('down');
      }),
    };
    const out = await make(library).run(
      'context_library_search',
      { queries: ['x'] },
      'r',
    );
    expect(out.ok).toBe(false);
    expect(String(out.error)).toMatch(/says nothing about what it holds/);
    expect(
      (await make().run('context_library_search', { queries: ['x'] }, 'r')).ok,
    ).toBe(false);
  });

  it('searches as the product_hub use case: a fast search, 8 items, its own session', async () => {
    const retrieval = {
      search: jest.fn(async () => ({
        retrievalId: null,
        noConfidentMatch: false,
        block: '',
        results: [
          {
            chunk: { code: 'FP-0142', statement: 'S' },
            card: '[FP-0142] S',
            band: 'good',
            score: 1,
          },
        ],
      })),
    };
    const hits = await new RetrievalContextLibrary(retrieval as never).search(
      ['q'],
      'run-9',
    );
    expect(retrieval.search).toHaveBeenCalledWith({
      useCase: ClUseCase.PRODUCT_HUB,
      queries: ['q'],
      limit: CONTEXT_RESULTS_LIMIT,
      sessionId: 'product_hub:run-9',
      queryOrigin: 'agent_tool',
      fast: true,
    });
    expect(hits).toEqual([
      { code: 'FP-0142', statement: 'S', card: '[FP-0142] S', band: 'good' },
    ]);
  });
});
