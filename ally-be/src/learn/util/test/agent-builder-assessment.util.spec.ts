import {
  assessmentMomentCount,
  assessmentPromptInputs,
  assessmentScore,
  checkAssessmentDesign,
  parseAssessmentDesign,
} from '../agent-builder-assessment.util';
import { voicesMatchingGender } from '../voice-casting.util';

const library = {
  helpful: [{ id: 'h1', name: 'Reflects feelings' }],
  unhelpful: [{ id: 'u1', name: 'Gives premature advice' }],
};
const events = [
  { id: 'e1', name: 'Risk disclosure', description: 'Client discloses risk' },
  { id: 'e2', name: 'Rupture', description: null },
];

describe('parseAssessmentDesign', () => {
  it('matches library names, keeps new ones, signs and bounds scores', () => {
    const design = parseAssessmentDesign(
      {
        shouldDo: [
          { behaviour: 'reflects FEELINGS', moment: 'She says', score: 50 },
          { behaviour: 'Asks directly about suicidal thoughts', moment: 'x' },
        ],
        shouldNotDo: [
          { behaviour: 'Gives premature advice', moment: 'y', score: 7 },
        ],
        events: [
          { id: 'e1', reason: 'the plan has a disclosure' },
          { id: 'nope', reason: 'made up' },
          { id: 'e1', reason: 'twice' },
        ],
      },
      library,
      events,
    );
    expect(design.behaviours).toEqual([
      {
        name: 'reflects FEELINGS',
        category: 'SHOULD_DO',
        score: 20,
        moment: 'She says',
        libraryId: 'h1',
      },
      {
        name: 'Asks directly about suicidal thoughts',
        category: 'SHOULD_DO',
        score: 10,
        moment: 'x',
      },
      {
        name: 'Gives premature advice',
        category: 'SHOULD_NOT_DO',
        score: -7,
        moment: 'y',
        libraryId: 'u1',
      },
    ]);
    expect(design.events).toEqual([
      {
        id: 'e1',
        name: 'Risk disclosure',
        reason: 'the plan has a disclosure',
      },
    ]);
  });

  it('keeps at most 10, with one should-not-do kept', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({
      behaviour: `Do ${i}`,
      moment: 'm',
    }));
    const design = parseAssessmentDesign(
      JSON.stringify({ shouldDo: many, shouldNotDo: [{ behaviour: 'Judge' }] }),
      library,
      events,
    );
    expect(design.behaviours).toHaveLength(10);
    expect(
      design.behaviours.filter((b) => b.category === 'SHOULD_NOT_DO'),
    ).toHaveLength(1);
  });

  it('reads a fenced answer and survives garbage', () => {
    expect(
      parseAssessmentDesign(
        '```json\n{"shouldDo":[{"behaviour":"A"}]}\n```',
        library,
        events,
      ).behaviours,
    ).toHaveLength(1);
    expect(parseAssessmentDesign('not json', library, events)).toEqual({
      behaviours: [],
      events: [],
    });
  });
});

describe('checkAssessmentDesign', () => {
  it('needs both kinds, each tied to a moment when the plan has moments', () => {
    const design = parseAssessmentDesign(
      { shouldDo: [{ behaviour: 'A' }] },
      library,
      events,
    );
    expect(checkAssessmentDesign(design, 2)).toEqual([
      'no should-not-do behaviour',
      '1 behaviour is not tied to a moment',
    ]);
    expect(checkAssessmentDesign(design, 0)).toEqual([
      'no should-not-do behaviour',
    ]);
  });
});

describe('assessment inputs', () => {
  it('writes the plan and libraries as lines', () => {
    const inputs = assessmentPromptInputs(
      {
        passCriteria: { helpful: ['Asks directly'], unhelpful: ['Rushes'] },
        learningMoments: [
          {
            opening: 'She jokes it would be easier not to wake up',
            targetBehaviour: 'Ask directly',
            temptation: 'Laugh it off',
            state: 'Guarded',
          },
        ],
      },
      library,
      events,
    );
    expect(inputs.passCriteria).toBe(
      '- helpful: Asks directly\n- unhelpful: Rushes',
    );
    expect(inputs.learningMoments).toContain('tempts: Laugh it off');
    expect(inputs.libraryBehaviours).toBe(
      'HELPFUL | Reflects feelings\nUNHELPFUL | Gives premature advice',
    );
    expect(inputs.libraryEvents).toContain('e2 | Rupture | -');
    expect(assessmentMomentCount({ moments: ['a', ' '] })).toBe(1);
  });

  it('bounds scores by category', () => {
    expect(assessmentScore('x', 'SHOULD_DO')).toBe(10);
    expect(assessmentScore(-3, 'SHOULD_DO')).toBe(5);
    expect(assessmentScore(15, 'SHOULD_NOT_DO')).toBe(-15);
  });
});

describe('voicesMatchingGender', () => {
  const catalog = [
    {
      id: 1,
      voices: [
        { id: 'a', gender: 'Female' },
        { id: 'b', gender: 'male' },
        { id: 'c', gender: '' },
      ],
    },
    { id: 2, voices: [{ id: 'd', gender: 'male' }, { id: 'e' }] },
    { id: 3, voices: [{ id: 'f', gender: 'male' }] },
  ];

  it('offers voices of the character gender, else unknown, else all', () => {
    const out = voicesMatchingGender(catalog, 'female');
    expect(out.map((l) => l.voices.map((v) => v.id))).toEqual([
      ['a'],
      ['e'],
      ['f'],
    ]);
  });

  it('leaves the catalog alone without a gender', () => {
    expect(voicesMatchingGender(catalog, '')).toBe(catalog);
  });
});
