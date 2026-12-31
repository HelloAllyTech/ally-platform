import {
  acceptedDraftFacts,
  signalSource,
  signalText,
  type AcceptedDraft,
  type AcceptedDraftSignal,
} from '../prd-document/accepted-draft.rules';
import {
  emptyContent,
  guardEdits,
  needsEvidenceOf,
  prdDocumentMarkdown,
  type PrdDocBody,
} from '../prd-document/prd-document.rules';
import { isOutsideEvidence } from '../prd-document/prd-evidence.rules';
import { PrdDocumentService } from '../prd-document/prd-document.service';

const AT = '2026-12-22T06:00:00.000Z';
const signal = (over: Partial<AcceptedDraftSignal>): AcceptedDraftSignal => ({
  ref: 's1',
  source: 'roadmap_ideas',
  sourceRef: 'idea:1',
  quote: 'Daily votes are missing for admins',
  noteId: null,
  noteBody: null,
  noteAuthorUserId: null,
  noteAuthorName: null,
  seenAt: AT,
  ...over,
});
const draft = (over: Partial<AcceptedDraft> = {}): AcceptedDraft => ({
  id: 'draft-1',
  summary: 'Admins cannot vote each day.',
  prd: {
    problem: 'Daily votes are missing for admins.',
    goal: 'Admins can vote every day.',
    openQuestions: 'What is the root cause?',
  },
  miniPrd: null,
  caseCriteriaSetId: null,
  claims: [{ section: 'problem', text: 'c', signalRefs: ['s1', 's2'] }],
  questions: [],
  reviewer: null,
  createdAt: AT,
  signals: [
    signal({}),
    signal({ ref: 's2', source: 'bug_hunter', quote: 'Votes ran out at noon' }),
  ],
  ...over,
});

describe('an accepted Hub agent draft as the PRD writer reads it (12-24)', () => {
  it('an older draft: every section is a fact with what its claims cite, and thin ones are marked', () => {
    const out = acceptedDraftFacts(draft());
    const problem = out.facts.find((f) => f.sections[0] === 'problem')!;
    expect(problem.sources).toEqual(['roadmap:s1', 'bugs:s2']);
    // 2 different sources: it stands. The goal cites nothing: written, taken as true, marked.
    expect(out.needsEvidence).toEqual(['goal']);
    const goal = out.facts.find((f) => f.sections[0] === 'goal')!;
    expect(goal.assumed).toBe('unsourced');
    expect(out.sources['agent:draft'].label).toBe("Hub agent's draft");
    // What it cites is a fact of its own, for Evidence.
    expect(
      out.facts.find((f) => f.text === 'Votes ran out at noon')!.sections,
    ).toEqual(['problem', 'evidence']);
  });

  it('two signals from the same place are one source, and an answer its reviewer failed is marked', () => {
    const same = draft({
      signals: [signal({}), signal({ ref: 's2', quote: 'Another item' })],
    });
    expect(acceptedDraftFacts(same).needsEvidence).toContain('problem');
    const failed = draft({
      caseCriteriaSetId: 'set-1',
      prd: { pain_or_gain: 'Votes are missing.' },
      claims: [
        { section: 'pain_or_gain', text: 'c', signalRefs: ['s1', 's2'] },
      ],
      reviewer: { checklist: [{ key: 'pain_or_gain', met: false }] },
    });
    expect(acceptedDraftFacts(failed).needsEvidence).toEqual(['problem']);
    expect(
      acceptedDraftFacts({ ...failed, reviewer: null }).needsEvidence,
    ).toEqual([]);
  });

  it('a withdrawn note is not quoted, and repeated lines are said once', () => {
    expect(signalText(signal({ quote: 'Same\nSame' }))).toBe('Same');
    expect(signalText(signal({ noteId: 'n1', quote: 'Taken back' }))).toBe('');
    const out = acceptedDraftFacts(
      draft({ signals: [signal({ noteId: 'n1', quote: 'Taken back' })] }),
    );
    expect(JSON.stringify(out)).not.toContain('Taken back');
  });

  it("the writer replaces the agent's own text, never a person's, and keeps it where it had nothing", () => {
    const edit = (userId: number, markdown: string) => ({
      markdown,
      userId,
      name: 'x',
      at: AT,
    });
    const body = {
      content: emptyContent(),
      sources: {},
      evidenceToGather: [],
      checks: 0,
      pieces: 0,
      edits: {
        summary: edit(0, 'Agent summary'),
        scope: edit(0, 'Agent scope'),
        userStory: edit(7, 'My story'),
      },
    } as PrdDocBody;
    const item = { text: 'Written in full.', sources: [] };
    const written = {
      ...emptyContent(),
      summary: item,
      userStory: item,
      scope: { in: [], out: [] },
    };
    const out = guardEdits(
      body,
      written,
      written,
      ['summary', 'scope', 'userStory'],
      AT,
    );
    expect(Object.keys(out.edits!)).toEqual(['scope', 'userStory']);
    expect(out.content.summary).toEqual(item);
    expect(Object.keys(out.proposals!)).toEqual(['userStory']);
  });
});

describe('the full PRD after an accept (12-24)', () => {
  const world = (accepted: AcceptedDraft | null, answer: string) => {
    const rows: Record<string, unknown>[] = [
      {
        id: 'v1',
        ideaId: 'idea-1',
        version: 1,
        status: 'written',
        trigger: 'edited',
        basis: {},
        label: 'Draft from the Hub agent',
        createdAt: new Date(AT),
        writtenAt: new Date(AT),
        body: {
          content: emptyContent(),
          sources: {},
          evidenceToGather: [],
          checks: 0,
          pieces: 0,
          layout: 2,
          edits: {
            problem: { markdown: 'Agent text', userId: 0, name: 'a', at: AT },
          },
        },
      },
    ];
    const store = {
      passes: async () => [...rows].reverse(),
      start: async (p: Record<string, unknown>) => {
        rows.push({
          id: 'p2',
          status: 'writing',
          createdAt: new Date(),
          ...p,
        });
        return 'p2';
      },
      written: async (id: string, r: Record<string, unknown>) => {
        Object.assign(
          rows.find((x) => x.id === id)!,
          { status: 'written', version: 2, writtenAt: new Date() },
          r,
        );
        return 2;
      },
      failed: async (id: string, error: string) => {
        Object.assign(rows.find((x) => x.id === id)!, {
          status: 'failed',
          error,
        });
      },
      passesToday: async () => 1,
      acceptedDraft: async () => accepted,
    };
    const writes: { sections: string; facts: string }[] = [];
    const writer = {
      model: async () => 'gemini-2.5-flash',
      write: async (c: { sections: string; facts: string }) => {
        writes.push(c);
        return {
          text: answer,
          model: 'gemini-2.5-flash',
          inputTokens: 1,
          outputTokens: 1,
          costUsd: 0.001,
        };
      },
    };
    const tx = {
      idea: async () => ({ ownerUserId: 7, state: 'opportunity' }),
      pieces: async () => [],
      criteria: async () => [],
      evidence: async () => [],
      opportunity: () => ({
        ideaTitle: async () => 'Fix daily votes',
        find: async () => ({ id: 'o' }),
      }),
    };
    const service = new PrdDocumentService(
      store as never,
      {
        read: async (_: string, fn: (t: unknown) => unknown) => fn(tx),
      } as never,
      {
        answers: async () => [],
        names: async () => new Map([[7, 'Asha Rao']]),
      } as never,
      writer as never,
      { hasToggle: async () => true } as never,
    );
    return { service, rows, writes };
  };
  const answer = JSON.stringify({
    problem: {
      pain: { text: 'Admins lose their daily votes.', facts: ['F1'] },
    },
    goal: { text: { text: 'Admins can vote every day.', facts: ['F2'] } },
    requirements: [
      {
        title: 'Daily votes',
        text: { text: 'Admins must get their votes each day.', facts: ['F1'] },
        acceptance: [],
      },
    ],
  });

  it('writes every section for an older draft with no case, in place of the draft text, marked where thin', async () => {
    const w = world(draft(), answer);
    expect(await w.service.ensure('idea-1', { auto: true })).toBe(true);
    await Promise.all([...w.service.running]);
    expect(w.writes[0].sections).toContain('requirements');
    const v2 = w.rows[1] as { label: string; body: PrdDocBody };
    expect(v2.label).toBe('Full text from the approved PRD');
    expect(v2.body.edits).toEqual({});
    expect(v2.body.proposals).toEqual({});
    expect(v2.body.content.requirements).toHaveLength(1);
    expect(v2.body.needsEvidence).toEqual(['goal']);
    const md = prdDocumentMarkdown({
      code: 'OPP-0001',
      title: 'Fix daily votes',
      version: 2,
      writtenAt: AT,
      body: v2.body,
      viewerId: null,
    });
    expect(md.match(/Needs evidence:/g)).toHaveLength(1);
    expect(md).not.toContain('0 checks');
    // The agent's own text keeps the mark; a person's edit settles it.
    const edit = (userId: number) => ({
      markdown: 'x',
      userId,
      name: 'x',
      at: AT,
    });
    expect(
      needsEvidenceOf({ needsEvidence: ['goal'], edits: { goal: edit(0) } }),
    ).toEqual(['goal']);
    expect(
      needsEvidenceOf({ needsEvidence: ['goal'], edits: { goal: edit(7) } }),
    ).toEqual([]);
    // Once written, nothing changed: no second pass.
    expect(await w.service.ensure('idea-1', { auto: true })).toBe(false);
  });

  it('an Opportunity that came from no draft, with nothing locked, is left as it is', async () => {
    const w = world(null, answer);
    expect(await w.service.ensure('idea-1', { auto: true })).toBe(false);
    expect(w.writes).toHaveLength(0);
  });
});

describe('a Context Library item in a draft (12-31)', () => {
  it('opens by its code and is never evidence', () => {
    const s = signalSource(
      signal({
        ref: 'context:FP-0001',
        source: 'context_library',
        sourceRef: 'context:FP-0001',
        noteId: null,
        noteBody: null,
        noteAuthorUserId: null,
      }),
      '2026-12-31T00:00:00.000Z',
    );
    expect(s).toMatchObject({
      label: 'Context Library · FP-0001',
      href: '/context-library?chunk=FP-0001',
    });
    expect(isOutsideEvidence(s)).toBe(false);
  });
});
