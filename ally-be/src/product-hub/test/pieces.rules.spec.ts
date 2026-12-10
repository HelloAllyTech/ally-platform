import {
  answererAllowed,
  criterionVerdict,
  holdsReopen,
  meetsLock,
  neededFor,
  pieceOutcomes,
  planPins,
  quoteIsIn,
  type CriterionRule,
  type EvidenceFact,
} from '../pieces/pieces.rules';

const rule = (
  over: Partial<CriterionRule> & Pick<CriterionRule, 'evidenceRule'>,
): CriterionRule => ({
  key: 'c1',
  label: 'Who it affects',
  required: true,
  answeredBy: 'idea_owner',
  expertiseTagId: null,
  ...over,
});

let n = 0;
const ev = (over: Partial<EvidenceFact>): EvidenceFact => ({
  id: `e${++n}`,
  criterionKey: 'c1',
  kind: 'answer',
  grade: 'met',
  recordedBy: 'person',
  counts: true,
  sourceRef: null,
  linkedIdeaId: null,
  quote: 'some words',
  withdrawnAt: null,
  ...over,
});

describe('Product Hub piece rules (chunk 05)', () => {
  describe('criterion verdicts follow the evidence rule (HP3)', () => {
    it('is missing with no evidence', () => {
      expect(
        criterionVerdict(rule({ evidenceRule: 'answer' }), []).verdict,
      ).toBe('missing');
    });

    it('answer: one counted answer graded met', () => {
      const c = rule({ evidenceRule: 'answer' });
      expect(criterionVerdict(c, [ev({})]).verdict).toBe('met');
      expect(criterionVerdict(c, [ev({ grade: 'partly_met' })]).verdict).toBe(
        'partly_met',
      );
    });

    it("answer: an answer from someone who doesn't answer it is kept but doesn't count", () => {
      const out = criterionVerdict(rule({ evidenceRule: 'answer' }), [
        ev({ counts: false }),
      ]);
      expect(out.verdict).toBe('partly_met');
      expect(out.shortfall).toMatch(/doesn't count yet/);
    });

    it('source: needs a source, not an answer', () => {
      const c = rule({ evidenceRule: 'source' });
      expect(criterionVerdict(c, [ev({})]).verdict).toBe('partly_met');
      expect(
        criterionVerdict(c, [ev({ kind: 'source', sourceRef: 'docs/a.md' })])
          .verdict,
      ).toBe('met');
    });

    it('answer_and_source: both', () => {
      const c = rule({ evidenceRule: 'answer_and_source' });
      expect(criterionVerdict(c, [ev({})]).verdict).toBe('partly_met');
      expect(
        criterionVerdict(c, [
          ev({}),
          ev({ kind: 'source', sourceRef: 'https://x' }),
        ]).verdict,
      ).toBe('met');
    });

    it('two_sources: one checkable source meets it; an answer alone never does', () => {
      const c = rule({ evidenceRule: 'two_sources' });
      expect(criterionVerdict(c, [ev({})]).verdict).toBe('partly_met');
      expect(
        criterionVerdict(c, [ev({ kind: 'source', sourceRef: 'docs/a.md' })])
          .verdict,
      ).toBe('met');
    });

    it('withdrawn evidence and evidence graded missing are not evidence', () => {
      const c = rule({ evidenceRule: 'answer' });
      expect(
        criterionVerdict(c, [
          ev({ withdrawnAt: new Date() }),
          ev({ grade: 'missing' }),
        ]).verdict,
      ).toBe('missing');
    });

    it("only reads its own criterion's evidence", () => {
      expect(
        criterionVerdict(rule({ evidenceRule: 'answer' }), [
          ev({ criterionKey: 'other' }),
        ]).verdict,
      ).toBe('missing');
    });

    it('chunk 10q: an accepted "outside the bets" decision meets the check with the answer saying so', () => {
      const c = rule({ evidenceRule: 'answer_and_source' });
      const answer = ev({
        grade: 'partly_met',
        quote: 'Outside the current bets',
      });
      expect(criterionVerdict(c, [answer]).verdict).toBe('partly_met');
      expect(
        criterionVerdict(c, [
          answer,
          ev({ kind: 'source', sourceRef: 'bet_decision:d1' }),
        ]).verdict,
      ).toBe('met');
    });

    it("chunk 10q: an answer check is met by Ally's own source, never by the web alone", () => {
      const c = rule({ evidenceRule: 'answer' });
      expect(
        criterionVerdict(c, [
          ev({
            kind: 'source',
            sourceRef: 'analytics:prompt-editors last 90 days',
          }),
        ]).verdict,
      ).toBe('met');
      expect(
        criterionVerdict(c, [
          ev({ kind: 'source', sourceRef: 'web:https://example.com/a' }),
        ]).verdict,
      ).toBe('partly_met');
    });
  });

  describe('the lock rule', () => {
    const criteria = [
      rule({ key: 'a', evidenceRule: 'answer' }),
      rule({ key: 'b', evidenceRule: 'answer' }),
      rule({ key: 'opt', evidenceRule: 'source', required: false }),
    ];

    it('locks when every required criterion is met; optional ones never block', () => {
      const evidence = [ev({ criterionKey: 'a' }), ev({ criterionKey: 'b' })];
      expect(meetsLock(criteria, pieceOutcomes(criteria, evidence))).toBe(true);
    });

    it('does not lock while one required criterion is short', () => {
      const evidence = [
        ev({ criterionKey: 'a' }),
        ev({ criterionKey: 'b', grade: 'partly_met' }),
      ];
      expect(meetsLock(criteria, pieceOutcomes(criteria, evidence))).toBe(
        false,
      );
    });

    it('never locks a set with no required criterion', () => {
      const none = [
        rule({ key: 'a', evidenceRule: 'answer', required: false }),
      ];
      expect(
        meetsLock(none, pieceOutcomes(none, [ev({ criterionKey: 'a' })])),
      ).toBe(false);
    });
  });

  describe('who may answer', () => {
    const who = {
      userId: 1,
      ideaOwnerId: 1,
      userTagIds: new Set(['eng']),
      pieceTagIds: ['eng', 'design'],
    };

    it('idea owner criteria: the idea owner only', () => {
      expect(
        answererAllowed(
          { answeredBy: 'idea_owner', expertiseTagId: null },
          who,
        ),
      ).toBe(true);
      expect(
        answererAllowed(
          { answeredBy: 'idea_owner', expertiseTagId: null },
          { ...who, ideaOwnerId: 2 },
        ),
      ).toBe(false);
    });

    it("expertise criteria: a holder of the criterion's tag", () => {
      expect(
        answererAllowed(
          { answeredBy: 'expertise', expertiseTagId: 'eng' },
          who,
        ),
      ).toBe(true);
      expect(
        answererAllowed(
          { answeredBy: 'expertise', expertiseTagId: 'strategy' },
          who,
        ),
      ).toBe(false);
    });

    it("piece expertise: a holder of one of the piece's tags", () => {
      expect(
        answererAllowed(
          { answeredBy: 'piece_expertise', expertiseTagId: null },
          who,
        ),
      ).toBe(true);
      expect(
        answererAllowed(
          { answeredBy: 'piece_expertise', expertiseTagId: null },
          { ...who, userTagIds: new Set() },
        ),
      ).toBe(false);
    });
  });

  describe('who may reopen (the reopen_piece decision)', () => {
    const base = {
      userId: 1,
      ideaOwnerId: 1,
      productOwnerUserId: 9,
      userTagIds: new Set<string>(),
      pieceTagIds: ['eng'],
    };

    it('defaults to the idea owner or the piece expertise when no row exists', () => {
      expect(holdsReopen(null, base)).toBe(true);
      expect(holdsReopen(null, { ...base, ideaOwnerId: 2 })).toBe(false);
      expect(
        holdsReopen(null, {
          ...base,
          ideaOwnerId: 2,
          userTagIds: new Set(['eng']),
        }),
      ).toBe(true);
    });

    it('moved to the product owner: only they reopen', () => {
      const holder = {
        holderKind: 'role' as const,
        holderRole: 'product_owner' as const,
        holderUserId: null,
      };
      expect(holdsReopen(holder, base)).toBe(false);
      expect(holdsReopen(holder, { ...base, userId: 9 })).toBe(true);
    });

    it('a named person', () => {
      const holder = {
        holderKind: 'person' as const,
        holderRole: null,
        holderUserId: 5,
      };
      expect(holdsReopen(holder, base)).toBe(false);
      expect(holdsReopen(holder, { ...base, userId: 5 })).toBe(true);
    });
  });

  describe('pinning (HP5)', () => {
    it('pins every piece the type uses at its current set, once', () => {
      const rows = planPins(
        [
          { pieceId: 'p1', requirement: 'required' },
          { pieceId: 'p2', requirement: 'required_if_ui' },
          { pieceId: 'p3', requirement: 'optional' },
          { pieceId: 'p4', requirement: 'required' },
        ],
        [
          { pieceId: 'p1', criteriaSetId: 's1' },
          { pieceId: 'p2', criteriaSetId: 's2' },
          { pieceId: 'p3', criteriaSetId: 's3' },
        ],
        new Set(['p3']),
      );
      expect(rows).toEqual([
        {
          pieceId: 'p1',
          criteriaSetId: 's1',
          requirement: 'required',
          needed: true,
        },
        {
          pieceId: 'p2',
          criteriaSetId: 's2',
          requirement: 'required_if_ui',
          needed: null,
        },
      ]);
      expect(neededFor('optional')).toBe(false);
    });
  });

  it('quotes must be word for word (case and punctuation aside)', () => {
    const note =
      'Counsellors lose about ten minutes a session re-typing notes.';
    expect(quoteIsIn('lose about TEN minutes, a session', note)).toBe(true);
    expect(quoteIsIn('lose about twenty minutes', note)).toBe(false);
  });
});
