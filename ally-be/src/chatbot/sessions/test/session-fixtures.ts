import type { SessionScript } from '../session-script';

/** A small session in the shape the templates use: say, rating, ask, plan, rating, safety. */
export function sampleScript(
  overrides: Partial<SessionScript> = {},
): SessionScript {
  return {
    version: 1,
    key: 'sample',
    title: 'A short session',
    language: 'en',
    steps: [
      {
        id: 'welcome',
        kind: 'say',
        text: 'Welcome. This takes about 8 minutes.',
      },
      {
        id: 'before',
        kind: 'rating',
        text: 'How hopeful do you feel right now, from 1 to 5?',
        measure: 'before',
      },
      {
        id: 'idea',
        kind: 'say',
        text: 'Small steps can change how we feel.',
        important: true,
      },
      {
        id: 'hard',
        kind: 'ask',
        text: 'What has felt hard lately?',
        choices: ['Work', 'Family', 'Something else'],
      },
      {
        id: 'plan',
        kind: 'plan',
        text: 'What is one small thing you could do this week, and when?',
        fields: ['what', 'when'],
      },
      {
        id: 'after',
        kind: 'rating',
        text: 'How hopeful do you feel now, from 1 to 5?',
        measure: 'after',
      },
      {
        id: 'safety',
        kind: 'safety',
        text: 'If you need more help, call Tele-MANAS on 14416.',
      },
    ],
    ...overrides,
  };
}

/** Good Bots phase 5: say, practice (3 turns), rating, safety. */
export function practiceScript(): SessionScript {
  return {
    version: 1,
    key: 'practice',
    title: 'Asking for time off',
    language: 'en',
    steps: [
      { id: 'welcome', kind: 'say', text: 'Welcome. Let’s get you ready.' },
      {
        id: 'practice',
        kind: 'practice',
        text: 'Let’s practise asking your manager for a day off.',
        character: {
          name: 'Ravi, your manager',
          brief: 'Busy and a little impatient, but fair.',
          snags: ['He says the team is short-staffed that week.'],
        },
        difficulty: 'realistic',
        turns: 3,
      },
      {
        id: 'after',
        kind: 'rating',
        text: 'How did that feel, from 1 to 5?',
        measure: 'after',
      },
      {
        id: 'safety',
        kind: 'safety',
        text: 'If you need more help, call Tele-MANAS on 14416.',
      },
    ],
  };
}
