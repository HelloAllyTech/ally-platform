import { RoleplayInterviewBrief } from '../../type/roleplay-interview.type';

export const COMPLETE_BRIEF: RoleplayInterviewBrief = {
  learners: { who: 'Helpline volunteers', priorExperience: 'none' },
  goal: 'Ask directly about suicide when a caller hints at it',
  competencyIds: ['11111111-1111-4111-8111-111111111111'],
  competencyNames: ['Risk assessment'],
  mode: 'practice',
  difficulty: 'MEDIUM',
  client: { description: 'A student who hints at not wanting to wake up' },
  // The library was searched and nothing fits: a new character may be written.
  characterChoice: { searched: true, matches: 0 },
  setting: 'A late-night helpline call',
  languages: [{ languageId: 'l-1', label: 'English', code: 'en-US' }],
  lengthMinutes: 10,
  notes: ['Keep it under ten minutes'],
};

export const PLAN_INPUT = {
  title: 'Asking about suicide',
  scenario:
    'A late-night call to a student helpline. Riya called after her roommate urged her to; the ' +
    'volunteer has never spoken to her before.',
  characterSheet: {
    name: 'Riya',
    summary: 'A 20-year-old student, exhausted by exams.',
    hides: 'She has thought about not waking up.',
    opensUpWhen: 'The helper asks gently and directly.',
    speaks: 'Short, flat sentences.',
    age: 34,
    gender: 'female',
  },
  roleplayType: {
    id: 'risk_disclosure',
    reason: 'the competency is asking directly about suicide',
  },
  moments: [
    {
      opening: 'Mentions not sleeping',
      targetBehaviour: 'Reflects the feeling behind it',
      temptation: 'give sleep tips',
      state: 'Hinting',
    },
    {
      opening: 'Hints at not wanting to wake up',
      targetBehaviour: 'Asks directly about suicide',
      temptation: 'change the subject',
      state: 'Partly disclosing',
    },
  ],
  states: [
    {
      name: 'Rupture',
      guidelines: 'Goes quiet.',
      scoreLower: -70,
      scoreUpper: 0,
    },
    {
      name: 'Hinting',
      guidelines: 'Deflects.',
      scoreLower: 0,
      scoreUpper: 70,
      starting: true,
    },
    {
      name: 'Partly disclosing',
      guidelines: 'Drops a hint.',
      scoreLower: 70,
      scoreUpper: 140,
    },
    {
      name: 'Ready to end',
      guidelines: 'Says it plainly, then agrees a next step.',
      scoreLower: 140,
      scoreUpper: 210,
    },
  ],
  passCriteria: {
    helpful: ['Asks directly about suicide'],
    unhelpful: ['Changes the subject'],
    minScore: 60,
  },
  openingLine: "I don't really know why I called.",
};
