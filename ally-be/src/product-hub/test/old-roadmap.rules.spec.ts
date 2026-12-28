import {
  applyGrades,
  buildSources,
  decideLanding,
  decideVerdict,
  hubTypeKey,
  ItemSource,
  LandingFacts,
  OldItemMaterial,
  parseModelVerdicts,
  pendingQuestions,
  PieceDef,
  piecesToGrade,
  ruleMet,
  skipReason,
  verifyQuote,
  publicLanding,
  publicSkipReason,
} from '../old-roadmap/old-roadmap.rules';
import type {
  OldRoadmapLanding,
  OldRoadmapLandingReason,
} from '../old-roadmap/old-roadmap.constants';

const NOW = new Date('2026-12-07T00:00:00Z');
const DAY = 24 * 60 * 60 * 1000;

const facts = (over: Partial<LandingFacts> = {}): LandingFacts => ({
  stage: 'new',
  planStage: null,
  reviewState: 'accepted',
  hasBrief: false,
  hasPrd: false,
  hasInterviewTranscript: false,
  hasInterviewNotes: false,
  lastTouchedAt: new Date(NOW.getTime() - 10 * DAY),
  ...over,
});

const material = (over: Partial<OldItemMaterial> = {}): OldItemMaterial => ({
  description: 'Bulk assign roleplays to a whole batch of trainees at once',
  interviewTurns: [],
  ideaChecks: [],
  brief: null,
  interviewNotes: [],
  prd: null,
  planPrd: null,
  successMeasure: null,
  planChecks: [],
  technicalDesign: null,
  linkedPrs: [],
  releases: [],
  outcomeReviews: [],
  ...over,
});

describe('Old Roadmap landing rules', () => {
  it('archived or declined → a Closed idea, before anything else (HP10)', () => {
    expect(decideLanding(facts({ stage: 'archived' }), NOW)).toMatchObject({
      landing: 'closed',
      reason: 'archived',
    });
    expect(
      decideLanding(facts({ reviewState: 'declined' }), NOW),
    ).toMatchObject({ landing: 'closed', reason: 'declined' });
  });

  it('released, or a plan stage of building or later → Opportunity', () => {
    expect(decideLanding(facts({ stage: 'released' }), NOW)).toMatchObject({
      landing: 'opportunity',
      reason: 'released',
    });
    for (const planStage of [
      'building',
      'launching',
      'measuring',
      'learned',
      'closed',
    ]) {
      expect(decideLanding(facts({ planStage }), NOW)).toMatchObject({
        landing: 'opportunity',
        reason: 'building_or_later',
      });
    }
    expect(decideLanding(facts({ planStage: 'ready' }), NOW).landing).toBe(
      'idea',
    );
  });

  it('a stage set by hand wins over the row, its review and its plan', () => {
    for (const [stageOverride, landing] of [
      ['released', 'opportunity'],
      ['building', 'opportunity'],
      ['not_pursuing', 'closed'],
      ['archived', 'closed'],
    ])
      expect(decideLanding(facts({ stageOverride }), NOW).landing).toBe(
        landing,
      );
    expect(
      decideLanding(
        facts({ stage: 'archived', stageOverride: 'released' }),
        NOW,
      ).landing,
    ).toBe('opportunity');
    // Put back to an open stage by hand: open work again, whatever it was before.
    for (const was of [
      { stage: 'released' },
      { stage: 'archived' },
      { reviewState: 'declined' },
      { planStage: 'building' },
    ])
      expect(
        decideLanding(facts({ ...was, stageOverride: 'planned' }), NOW).landing,
      ).toBe('idea');
    expect(
      decideLanding(facts({ stageOverride: 'nonsense' }), NOW).landing,
    ).toBe('idea');
  });

  it('description-only and untouched for 90+ days → a Not started idea; touched recently → idea', () => {
    const old = new Date(NOW.getTime() - 91 * DAY);
    expect(decideLanding(facts({ lastTouchedAt: old }), NOW)).toMatchObject({
      landing: 'not_started',
      reason: 'thin_and_stale',
    });
    expect(decideLanding(facts(), NOW)).toMatchObject({
      landing: 'idea',
      reason: 'everything_else',
    });
    // Anything beyond a description keeps an old item an idea.
    for (const has of [
      { hasBrief: true },
      { hasPrd: true },
      { hasInterviewTranscript: true },
      { hasInterviewNotes: true },
    ]) {
      expect(
        decideLanding(facts({ ...has, lastTouchedAt: old }), NOW).landing,
      ).toBe('idea');
    }
  });

  it('the first rule wins, and a conflicting later rule is reported', () => {
    const decision = decideLanding(
      facts({ stage: 'released', reviewState: 'declined' }),
      NOW,
    );
    expect(decision).toEqual({
      landing: 'closed',
      reason: 'declined',
      alsoMatched: ['released'],
    });
    // Archived (Closed) and stale (Not started): neither is pursued, so no conflict.
    expect(
      decideLanding(
        facts({
          stage: 'archived',
          lastTouchedAt: new Date(NOW.getTime() - 200 * DAY),
        }),
        NOW,
      ).alsoMatched,
    ).toEqual([]);
  });

  it('never grades Closed or Not started ideas, built or released work, or end-person text', () => {
    const d = (
      landing: OldRoadmapLanding,
      reason: OldRoadmapLandingReason,
    ) => ({ landing, reason });
    expect(skipReason(d('closed', 'archived'), 'staff')).toBe('closed');
    expect(skipReason(d('not_started', 'thin_and_stale'), 'staff')).toBe(
      'not_started',
    );
    expect(skipReason(d('idea', 'everything_else'), 'consumer')).toBe(
      'end_person_text',
    );
    expect(skipReason(d('opportunity', 'released'), 'staff')).toBe('built');
    expect(skipReason(d('opportunity', 'building_or_later'), 'staff')).toBe(
      'built',
    );
    // Built wins over end-person text: neither is graded, and built is why it lands as it does.
    expect(skipReason(d('opportunity', 'released'), 'debrief')).toBe('built');
    expect(skipReason(d('idea', 'everything_else'), 'staff')).toBeNull();
    expect(skipReason(d('idea', 'everything_else'), 'pm_agent')).toBeNull();
  });

  it('maps old types onto Hub types', () => {
    expect(hubTypeKey('bug')).toBe('bug');
    expect(hubTypeKey('idea')).toBe('feature');
  });
});

describe('Old Roadmap field mapping', () => {
  it('sends only the filer’s interview turns, and maps each field to its pieces', () => {
    const sources = buildSources(
      material({
        interviewTurns: ['Trainers running cohorts of 30 or more'],
        brief: {
          strategicFit: [{ goal: 'Scale', why: 'Bigger cohorts' }],
          evidence: [
            {
              source: 'analytics',
              claim: 'Twelve tickets since September',
              ref: 'q1',
            },
            { source: 'admin', claim: 'People keep asking', ref: null },
          ],
          successMetric: 'Time to assign drops below five minutes',
        },
        prd: 'Users: trainers. Non-goals: grading.',
        technicalDesign: { designMd: 'Add a batch endpoint' },
        linkedPrs: [
          {
            repo: 'ally-be',
            prNumber: 12,
            title: 'Batch assign',
            state: 'merged',
          },
        ],
      }),
    );
    const byId = Object.fromEntries(sources.map((s) => [s.id, s]));
    expect(byId.description.pieces).toEqual(['opportunity_case']);
    expect(byId.interview.text).toBe('Trainers running cohorts of 30 or more');
    expect(byId['brief.fit'].pieces).toContain('strategy_fit');
    expect(byId['brief.evidence:1'].kind).toBe('source');
    // A claim with nowhere to check it is the filer's word.
    expect(byId['brief.evidence:2'].kind).toBe('answer');
    expect(byId.prd.pieces).toEqual(['prd']);
    expect(byId.technical_design.pieces).toEqual(['engineering_doc']);
    expect(byId.linked_prs.pieces).toEqual([]);
    expect(byId.linked_prs.kind).toBe('source');
  });

  it('leaves out empty fields and caps the item', () => {
    const sources = buildSources(
      material({ prd: '   ', description: 'x'.repeat(50_000) }),
    );
    expect(sources.map((s) => s.id)).toEqual(['description']);
    expect(sources[0].text.length).toBeLessThanOrEqual(4001);
  });
});

describe('Old Roadmap evidence rules (code, not the model)', () => {
  const sources: ItemSource[] = [
    {
      id: 'description',
      kind: 'answer',
      label: 'Description',
      text: 'Trainers running cohorts of 30+ spend “most of a morning” assigning.',
      pieces: ['opportunity_case'],
    },
    {
      id: 'brief.evidence:1',
      kind: 'source',
      label: 'Brief evidence',
      text: 'Twelve support tickets since September',
      pieces: ['prd'],
    },
    {
      id: 'interview_note:1',
      kind: 'source',
      label: 'Interview',
      text: 'Two trainers asked for bulk assignment',
      pieces: ['prd'],
    },
  ];

  it('accepts a quote only from the source it names, ignoring case and punctuation', () => {
    expect(
      verifyQuote('most of a morning assigning', 'description', sources)?.id,
    ).toBe('description');
    expect(
      verifyQuote('most of a morning', 'brief.evidence:1', sources),
    ).toBeNull();
    expect(
      verifyQuote('an invented quote here', 'description', sources),
    ).toBeNull();
    expect(verifyQuote('of', 'description', sources)).toBeNull();
  });

  const ev = (sourceId: string, kind: 'answer' | 'source') => ({
    sourceId,
    kind,
    label: sourceId,
    quote: 'q',
  });

  it.each([
    ['answer', [ev('a', 'answer')], true],
    ['answer', [ev('s', 'source')], false],
    ['source', [ev('s', 'source')], true],
    ['answer_and_source', [ev('a', 'answer')], false],
    ['answer_and_source', [ev('a', 'answer'), ev('s', 'source')], true],
    // Owner, 12-10: one checkable source meets it; an answer alone never does.
    ['two_sources', [ev('s', 'source'), ev('s', 'source')], true],
    ['two_sources', [ev('s', 'source'), ev('t', 'source')], true],
    ['two_sources', [ev('a', 'answer')], false],
  ] as const)('%s with %j → %s', (rule, evidence, expected) => {
    expect(ruleMet(rule, [...evidence])).toBe(expected);
  });

  it('never marks met on the model’s word alone', () => {
    expect(decideVerdict('met', 'answer', []).verdict).toBe('missing');
    expect(
      decideVerdict('met', 'two_sources', [ev('a', 'answer')]),
    ).toMatchObject({ verdict: 'partly_met' });
    expect(decideVerdict('met', 'answer', [ev('a', 'answer')]).verdict).toBe(
      'met',
    );
    expect(
      decideVerdict('partly_met', 'answer', [ev('a', 'answer')]).verdict,
    ).toBe('partly_met');
  });

  const pieces: PieceDef[] = [
    {
      key: 'opportunity_case',
      name: 'Opportunity case',
      expertiseNames: ['Product'],
      criteria: [
        {
          key: 'who_it_affects',
          label: 'Names the user group',
          check: '',
          answeredBy: 'idea_owner',
          evidenceRule: 'answer',
          required: true,
        },
        {
          key: 'success_signal',
          label: 'Says how we would know',
          check: '',
          answeredBy: 'idea_owner',
          evidenceRule: 'answer',
          required: true,
        },
      ],
    },
    {
      key: 'prd',
      name: 'PRD',
      expertiseNames: ['Product'],
      criteria: [
        {
          key: 'independent_evidence',
          label: 'Two sources',
          check: '',
          answeredBy: 'piece_expertise',
          evidenceRule: 'two_sources',
          required: true,
        },
      ],
    },
    {
      key: 'design_doc',
      name: 'Design doc',
      expertiseNames: ['Design'],
      criteria: [
        {
          key: 'screen_states',
          label: 'Five states',
          check: '',
          answeredBy: 'piece_expertise',
          evidenceRule: 'source',
          required: true,
        },
      ],
    },
  ];

  it('applies code to the grades: real quotes count, invented ones and other pieces’ sources don’t', () => {
    const verdicts = applyGrades(pieces.slice(0, 2), sources, [
      {
        criterion: 'opportunity_case.who_it_affects',
        verdict: 'met',
        evidence: [
          { source: 'description', quote: 'Trainers running cohorts of 30+' },
        ],
        reason: 'Names trainers',
      },
      {
        criterion: 'opportunity_case.success_signal',
        verdict: 'met',
        // Real text, but a PRD-only source: not allowed for this piece.
        evidence: [
          { source: 'brief.evidence:1', quote: 'Twelve support tickets' },
        ],
        reason: '',
      },
      {
        criterion: 'prd.independent_evidence',
        verdict: 'met',
        evidence: [
          {
            source: 'brief.evidence:1',
            quote: 'Twelve support tickets since September',
          },
          { source: 'interview_note:1', quote: 'asked for bulk assignment' },
        ],
        reason: '',
      },
    ]);
    const by = Object.fromEntries(verdicts.map((v) => [v.criterionKey, v]));
    expect(by.who_it_affects.verdict).toBe('met');
    expect(by.who_it_affects.evidence[0]).toMatchObject({
      sourceId: 'description',
    });
    expect(by.success_signal.verdict).toBe('missing');
    expect(by.independent_evidence.verdict).toBe('met');
  });

  it('raises questions only for ideas, on required pieces, to the right people', () => {
    const verdicts = applyGrades(pieces, sources, []);
    const requirements = {
      opportunity_case: 'required',
      prd: 'required',
      design_doc: 'required_if_ui',
    } as const;
    const owner = { userId: 7, name: 'Owner' };
    const questions = pendingQuestions(
      'idea',
      pieces,
      { ...requirements },
      verdicts,
      owner,
    );
    expect(questions.map((q) => q.criterionKey)).toEqual([
      'who_it_affects',
      'success_signal',
      'independent_evidence',
    ]);
    expect(questions[0].to).toEqual({
      kind: 'person',
      userId: 7,
      name: 'Owner',
    });
    expect(questions[2].to).toEqual({ kind: 'expertise', tags: ['Product'] });
    expect(
      pendingQuestions(
        'opportunity',
        pieces,
        { ...requirements },
        verdicts,
        owner,
      ),
    ).toEqual([]);
    expect(
      pendingQuestions(
        'not_started',
        pieces,
        { ...requirements },
        verdicts,
        owner,
      ),
    ).toEqual([]);
    expect(
      piecesToGrade(pieces, {
        opportunity_case: 'required',
        prd: 'not_used',
      }).map((p) => p.key),
    ).toEqual(['opportunity_case']);
  });

  it('parses the critic-shaped answer and drops anything off-shape', () => {
    expect(parseModelVerdicts('not json')).toBeNull();
    expect(parseModelVerdicts('{"nope": 1}')).toBeNull();
    expect(
      parseModelVerdicts(
        '```json\n{"verdicts":[{"criterion":"a.b","verdict":"weird","evidence":[{"source":"x"}],"reason":"r"},{"verdict":"met"}]}\n```',
      ),
    ).toEqual([
      { criterion: 'a.b', verdict: 'missing', evidence: [], reason: 'r' },
    ]);
  });
});

describe('stored runs from before HP10 read under the new names', () => {
  it('a stored note landing is a Closed idea when archived or declined, else Not started', () => {
    expect(publicLanding('note', 'archived')).toBe('closed');
    expect(publicLanding('note', 'declined')).toBe('closed');
    expect(publicLanding('note', 'thin_and_stale')).toBe('not_started');
    // An owner's override to note on an item the rules made an idea.
    expect(publicLanding('note', 'everything_else')).toBe('not_started');
    expect(publicLanding('idea', 'everything_else')).toBe('idea');
    expect(publicLanding(null, 'archived')).toBeNull();
    expect(publicSkipReason('note', 'declined')).toBe('closed');
    expect(publicSkipReason('note', 'thin_and_stale')).toBe('not_started');
    expect(publicSkipReason('built', 'released')).toBe('built');
    expect(publicSkipReason(null, 'everything_else')).toBeNull();
  });
});
