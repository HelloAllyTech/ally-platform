import {
  ruleMet,
  sourceClassOf,
  twoSourcesWay,
  type VerifiedEvidence,
} from '../old-roadmap/old-roadmap.rules';
import {
  criterionVerdict,
  meetsLock,
  pieceOutcomes,
  type CriterionRule,
  type EvidenceFact,
} from '../pieces/pieces.rules';
import {
  buildSources,
  checkQuestion,
  evidencePlanKeys,
  type QuestionFacts,
} from '../interview/interview.rules';
import {
  EVIDENCE_PLAN_QUESTION,
  HUB_EVIDENCE_PLAN_FORMAT,
} from '../interview/interview.constants';
import {
  documentMarkdown,
  settledLine,
} from '../opportunities/opportunities.rules';

/**
 * `two_sources` (owner, 12-09; PRD v2.0 §9.13, §14.3): two independent sources from different
 * classes, a person's answer being one weak source; or an evidence plan when there is no
 * evidence yet.
 */
describe('Product Hub two_sources: classes and evidence plans (chunk 10n)', () => {
  const rule: CriterionRule = {
    key: 'independent_evidence',
    label: 'Backed by at least 2 independent sources',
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

  describe('source classes', () => {
    it.each([
      [{ sourceRef: 'analytics:quiz_scores_weekly' }, 'analytics'],
      [{ sourceRef: 'WEB:https://example.org/report' }, 'web'],
      [{ sourceRef: 'interviews:note-1' }, 'interviews'],
      [{ sourceRef: 'bugs:BUG-12' }, 'bugs'],
      [{ sourceRef: 'manual:roleplays' }, 'manual'],
      [{ sourceRef: 'roadmap:OPP-0001' }, 'roadmap'],
      [{ linkedIdeaId: 'note-1' }, 'linked'],
      [{ sourceId: 'linked:x' }, 'linked'],
      [{ sourceRef: 'strategy_element:s1' }, 'strategy'],
      [{ sourceRef: 'strategy_answer:a1' }, 'strategy'],
      [{ sourceRef: 'bet_decision:d1' }, 'strategy'],
      [{ sourceRef: 'ally-be/src/product-hub/pieces/pieces.rules.ts' }, 'code'],
      [{ sourceRef: 'https://github.com/org/repo/pull/12' }, 'code'],
      [{ sourceRef: 'wiki/platform/overview.md' }, 'wiki'],
      [{ sourceRef: 'old-roadmap:RM-1:interview_note:2' }, 'interviews'],
      [{ sourceRef: 'old-roadmap:RM-1:linked_prs' }, 'code'],
      [{ sourceRef: 'Board minutes, March' }, 'ref:board minutes, march'],
      [{ sourceId: 'research:r1:0' }, 'research'],
    ])('%j is %s', (source, expected) => {
      expect(sourceClassOf(source)).toBe(expected);
    });
  });

  describe('evidence', () => {
    it('(a) a person’s answer plus a gathered source of an internal class meets it', () => {
      const out = verdict([
        answer({ quote: 'Supervisors tell me every week.' }),
        ev({
          sourceRef: 'analytics:supervisor_notes',
          sourceLabel: 'Analytics',
        }),
      ]);
      expect(out.verdict).toBe('met');
      expect(out.settledBy).toEqual({
        by: 'evidence',
        sources: ["A person's answer", 'Analytics'],
      });
    });

    it('(b) two gathered sources of different classes meet it', () => {
      expect(
        verdict([
          ev({ sourceRef: 'interviews:n1' }),
          ev({ linkedIdeaId: 'idea-2', sourceLabel: 'Linked idea' }),
        ]).verdict,
      ).toBe('met');
      // A web source beside an internal one is fine.
      expect(
        verdict([
          ev({ sourceRef: 'web:https://x' }),
          ev({ sourceRef: 'bugs:B1' }),
        ]).verdict,
      ).toBe('met');
    });

    it('two answers alone never meet it', () => {
      const out = verdict([
        answer({ quote: 'one' }),
        answer({ quote: 'two', recordedBy: 'judge' }),
      ]);
      expect(out.verdict).toBe('partly_met');
      expect(out.settledBy).toBeUndefined();
    });

    it('two sources of the same class count once', () => {
      expect(
        verdict([
          ev({ sourceRef: 'analytics:a' }),
          ev({ sourceRef: 'analytics:b' }),
        ]).verdict,
      ).toBe('partly_met');
      expect(
        verdict([
          ev({ sourceRef: 'ally-be/src/a.ts' }),
          ev({ sourceRef: 'ally-web/apps/b.tsx' }),
        ]).verdict,
      ).toBe('partly_met');
    });

    it('a person’s answer plus a single web source does not meet it', () => {
      expect(
        verdict([answer(), ev({ sourceRef: 'web:https://example.org' })])
          .verdict,
      ).toBe('partly_met');
      expect(
        verdict([
          answer(),
          ev({ sourceRef: 'web:https://example.org' }),
          ev({ sourceRef: 'roadmap:OPP-1' }),
        ]).verdict,
      ).toBe('met');
    });

    it('ruleMet reads old Roadmap item ids by their class', () => {
      const v = (sourceId: string, kind: 'answer' | 'source') =>
        ({ sourceId, kind, label: sourceId, quote: 'q' }) as VerifiedEvidence;
      expect(
        ruleMet('two_sources', [
          v('interview_note:1', 'source'),
          v('interview_note:2', 'source'),
        ]),
      ).toBe(false);
      expect(
        ruleMet('two_sources', [
          v('interview_note:1', 'source'),
          v('linked_prs', 'source'),
        ]),
      ).toBe(true);
      expect(
        ruleMet('two_sources', [
          v('description', 'answer'),
          v('releases', 'source'),
        ]),
      ).toBe(true);
    });
  });

  describe('an evidence plan', () => {
    const plan =
      'Try a weekly summary with 5 supervisors for a month; we expect them to open it weekly; if fewer than 2 do, we drop it.';

    it('(b) settles the check alone, and says the evidence is still to come', () => {
      const out = verdict([
        answer({ quote: plan, sourceRef: 'evidence_plan:q9' }),
      ]);
      expect(out.verdict).toBe('met');
      expect(out.settledBy).toEqual({ by: 'plan', plan });
      // Locking works the same for either way.
      expect(
        meetsLock(
          [rule],
          pieceOutcomes(
            [rule],
            [answer({ quote: plan, sourceRef: 'evidence_plan:q9' })],
          ),
        ),
      ).toBe(true);
    });

    it('a plan the judge graded partly met does not settle it', () => {
      expect(
        verdict([
          answer({
            quote: plan,
            sourceRef: 'evidence_plan:q9',
            grade: 'partly_met',
          }),
        ]).verdict,
      ).toBe('partly_met');
    });

    it('evidence wins over a plan when both are there', () => {
      expect(
        twoSourcesWay([
          {
            sourceId: 'answer:1',
            kind: 'answer',
            label: '',
            quote: plan,
            sourceClass: 'evidence_plan',
          },
          {
            sourceId: 'ref:a',
            kind: 'source',
            label: 'Bugs',
            quote: 'q',
            sourceClass: 'bugs',
          },
        ]),
      ).toBe('evidence');
    });

    it('a plan settles only two_sources checks', () => {
      expect(
        criterionVerdict({ ...rule, evidenceRule: 'source' }, [
          answer({ quote: plan, sourceRef: 'evidence_plan:q9' }),
        ]).verdict,
      ).toBe('partly_met');
    });
  });

  describe('the interview asks for the plan when research found nothing', () => {
    const criteria = [
      {
        key: 'independent_evidence',
        evidenceRule: 'two_sources',
        verdict: 'missing',
        evidence: [],
      },
      {
        key: 'user_story',
        evidenceRule: 'answer',
        verdict: 'missing',
        evidence: [],
      },
    ];

    it('names the two-sources checks with no finding and no source', () => {
      expect(evidencePlanKeys(criteria, [])).toEqual(['independent_evidence']);
      expect(
        evidencePlanKeys(criteria, [
          {
            id: 'r:0',
            criterionKey: 'independent_evidence',
            text: 't',
            sourceLabel: 's',
            sourceRef: null,
            outcome: 'partly',
          },
        ]),
      ).toEqual([]);
      expect(
        evidencePlanKeys(
          [{ ...criteria[0], evidence: [{ kind: 'source', withdrawn: null }] }],
          [],
        ),
      ).toEqual([]);
    });

    it('turns a card for it into the evidence-plan card, in plain words, asked once', () => {
      const out = checkQuestion(
        {
          criterionKeys: ['independent_evidence'],
          text: 'Where else have you seen this need?',
          why: 'w',
        },
        ['independent_evidence', 'user_story'],
        [],
        [],
        {},
        ['independent_evidence'],
      );
      expect(out).toEqual({
        ok: true,
        question: {
          criterionKeys: ['independent_evidence'],
          text: EVIDENCE_PLAN_QUESTION,
          why: expect.stringContaining('change your mind'),
          researchNote: null,
          format: HUB_EVIDENCE_PLAN_FORMAT,
          options: [],
        },
      });
      const asked: QuestionFacts = {
        id: 'q1',
        criterionKeys: ['independent_evidence'],
        text: EVIDENCE_PLAN_QUESTION,
        status: 'asked',
        answer: null,
        createdAt: new Date(),
        answeredAt: null,
        format: HUB_EVIDENCE_PLAN_FORMAT,
      };
      expect(
        checkQuestion(
          {
            criterionKeys: ['independent_evidence'],
            text: 'Any data at all?',
            why: 'w',
          },
          ['independent_evidence'],
          [asked],
          [],
          {},
          ['independent_evidence'],
        ),
      ).toMatchObject({ ok: false, refused: 'asked_before' });
    });

    it('a card for other checks too leaves the plan out', () => {
      const out = checkQuestion(
        {
          criterionKeys: ['independent_evidence', 'user_story'],
          text: 'Who wants this, and why?',
          why: 'w',
        },
        ['independent_evidence', 'user_story'],
        [],
        [],
        {},
        ['independent_evidence'],
      );
      expect(out).toMatchObject({
        ok: true,
        question: { criterionKeys: ['user_story'], format: 'open' },
      });
    });

    it('records the answer to the plan card as an evidence plan', () => {
      const sources = buildSources({
        idea: { id: 'i', title: 'T', words: 'W' },
        linked: [],
        questions: [
          {
            id: 'q1',
            criterionKeys: ['independent_evidence'],
            text: EVIDENCE_PLAN_QUESTION,
            status: 'answered',
            answer: 'We will try it with five supervisors.',
            createdAt: new Date(),
            answeredAt: null,
            format: HUB_EVIDENCE_PLAN_FORMAT,
          },
        ],
        research: [],
      });
      expect(sources.find((s) => s.id === 'answer:q1')).toMatchObject({
        kind: 'answer',
        sourceRef: 'evidence_plan:q1',
        label: expect.stringMatching(/^Evidence plan: /),
      });
    });
  });

  describe('the Opportunity’s PRD says which way it was settled', () => {
    const doc = (settledBy: Parameters<typeof settledLine>[0]) =>
      documentMarkdown({
        code: 'OPP-0200',
        title: 'Weekly supervisor summary',
        pieceKey: 'prd',
        pieceName: 'PRD',
        state: 'locked',
        lockedAt: new Date('2026-12-09T05:00:00Z'),
        criteriaVersion: 1,
        met: 1,
        total: 1,
        sections: [
          {
            key: 'independent_evidence',
            label: 'Backed by at least 2 independent sources',
            check: 'Two sources',
            required: true,
            verdict: 'met',
            settledBy,
            evidence: [],
          },
        ],
      });

    it('"Evidence to gather" for a plan, never as if the evidence exists', () => {
      const md = doc({ by: 'plan', plan: 'Try it with five supervisors.' });
      expect(md).toContain(
        '**Evidence to gather: Try it with five supervisors.**',
      );
      expect(md).not.toContain('Backed by:');
    });

    it('"Backed by" for evidence', () => {
      expect(
        doc({ by: 'evidence', sources: ['Analytics', 'Linked idea'] }),
      ).toContain('**Backed by: Analytics; Linked idea**');
    });
  });
});
