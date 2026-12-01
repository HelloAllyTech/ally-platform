import {
  courseCopilotQuestionProblems,
  promisesBuildTime,
  asksAboutProcess,
  answersProcess,
  narratesNotes,
  withoutNotesNarration,
  PROCESS_ANSWER,
} from '../course-copilot-turn.util';

const option = (id: string) => ({ id, label: `Option ${id}` });
const ask = (input: Record<string, any>, message = '') => ({
  name: 'ask_trainer',
  input,
  message,
});
const keys = (problems: { key: string }[]) => problems.map((p) => p.key);

describe('courseCopilotQuestionProblems (Course Pilot: choice-only steps)', () => {
  it('passes a short choice with a short line above it', () => {
    expect(
      courseCopilotQuestionProblems(
        ask(
          {
            prompt: 'How long should the course be?',
            kind: 'singleSelect',
            options: [option('15'), option('20'), option('30')],
          },
          'Got it — volunteers on campus.',
        ),
      ),
    ).toEqual([]);
  });

  it('sends back an open question that could be a choice', () => {
    const problems = courseCopilotQuestionProblems(
      ask({ prompt: 'Who are the learners?', kind: 'freeText' }),
    );
    expect(keys(problems)).toEqual(['choice_only']);
    expect(problems[0].toModel).toContain('singleSelect');
  });

  it('treats a select with one option as an open question', () => {
    expect(
      keys(
        courseCopilotQuestionProblems(
          ask({
            prompt: 'Which audience?',
            kind: 'singleSelect',
            options: [option('a')],
          }),
        ),
      ),
    ).toEqual(['choice_only']);
  });

  it('allows free text for things only the trainer can type', () => {
    for (const prompt of [
      'Paste the YouTube link for the video',
      'What name should the course have?',
      'How many learners will take it?',
    ]) {
      expect(
        courseCopilotQuestionProblems(ask({ prompt, kind: 'freeText' })),
      ).toEqual([]);
    }
  });

  it('flags too many options, a long question and a long reply', () => {
    const problems = courseCopilotQuestionProblems(
      ask(
        {
          prompt: `Which of these ${'very '.repeat(40)}long options?`,
          kind: 'singleSelect',
          options: ['1', '2', '3', '4', '5', '6'].map(option),
        },
        'No brief fields are set yet; choosing a seed will set the terminal outcome and priorities. '.repeat(
          3,
        ),
      ),
    );
    expect(keys(problems)).toEqual([
      'too_many_options',
      'question_too_long',
      'reply_too_long',
    ]);
    expect(problems[2].toModel).toContain("don't describe what you looked up");
  });

  it('does not count the question itself as a reply above it', () => {
    const prompt = 'How long should the course be? '.repeat(5).trim();
    expect(
      keys(
        courseCopilotQuestionProblems(
          ask(
            {
              prompt,
              kind: 'singleSelect',
              options: [option('1'), option('2')],
            },
            prompt,
          ),
        ),
      ),
    ).not.toContain('reply_too_long');
  });

  it('checks only questions, not other endings', () => {
    expect(
      courseCopilotQuestionProblems({
        name: 'finish_turn',
        input: {},
        message: 'x'.repeat(500),
      }),
    ).toEqual([]);
  });
});

describe('describeCourseCopilotChanges: blueprint planning', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const {
    describeCourseCopilotChanges,
  } = require('../course-copilot-turn.util');

  it('appends what the planner had to the blueprint line', () => {
    expect(
      describeCourseCopilotChanges({
        before: { brief: {}, blueprintVersion: null },
        after: { brief: {}, blueprintVersion: 1 },
        coursePatches: [],
        queued: [],
        blueprintPlanning:
          'planned with example course "Supportive Listening" and design principles LD-0078',
      }),
    ).toEqual([
      'Blueprint drafted (v1) · planned with example course "Supportive Listening" and design principles LD-0078',
    ]);
  });
});

describe('invented timings (a trainer asked "how long does this take?")', () => {
  it('sends back a card that promises how long the work takes', () => {
    const problems = courseCopilotQuestionProblems(
      ask({
        prompt: 'How would you like me to proceed?',
        kind: 'singleSelect',
        options: [
          { id: 'quick', label: 'Quick: I build a draft in 1–2 hours' },
          {
            id: 'collab',
            label: 'Collaborative',
            description: 'I produce a complete blueprint in 1-2 days',
          },
          { id: 'hands_off', label: 'Hands-off' },
        ],
      }),
    );
    expect(keys(problems)).toContain('invented_timing');
  });

  it("leaves a course's own length and schedule alone", () => {
    for (const text of [
      '30 minutes, English',
      'Spread over 3 days',
      'Deliver across 2 weeks',
      'A 2-day workshop',
      'Build confidence in the first call',
    ]) {
      expect(promisesBuildTime(text)).toBe(false);
    }
    expect(promisesBuildTime('Draft ready in 2 hours')).toBe(true);
    expect(promisesBuildTime('Interview takes 1 to 2 days')).toBe(true);
  });
});

describe('process questions and notes bookkeeping', () => {
  it('spots a trainer asking how this works', () => {
    expect(
      asksAboutProcess(
        'Before we start, what will you need from me, and roughly how long does this take?',
      ),
    ).toBe(true);
    expect(asksAboutProcess('How does this work?')).toBe(true);
    expect(
      asksAboutProcess('A course on active listening for volunteers'),
    ).toBe(false);
  });

  it("counts code's own answer as an answer", () => {
    expect(answersProcess(PROCESS_ANSWER)).toBe(true);
    expect(answersProcess('Pick which workflow you prefer.')).toBe(false);
  });

  it('drops notes bookkeeping and keeps the rest', () => {
    const reply =
      'I recorded your opening question as a note. Now choose what the course is for.';
    expect(narratesNotes(reply)).toBe(true);
    expect(withoutNotesNarration(reply)).toBe(
      'Now choose what the course is for.',
    );
    expect(narratesNotes('I added an empty notes field.')).toBe(true);
    expect(narratesNotes('Here are the learner profiles that fit.')).toBe(
      false,
    );
  });
});

describe('notes bookkeeping: what counts', () => {
  it('flags notes about the chat itself, not about the trainer’s words', () => {
    expect(
      narratesNotes(
        'Recorded a brief note that intake started and that you asked how long.',
      ),
    ).toBe(true);
    expect(
      narratesNotes('I recorded your opening question; ten questions.'),
    ).toBe(true);
    expect(narratesNotes("I've added that to the notes.")).toBe(false);
    expect(
      withoutNotesNarration(
        'I recorded your opening question; about ten short questions. Pick one.',
      ),
    ).toBe('Pick one.');
  });
});
