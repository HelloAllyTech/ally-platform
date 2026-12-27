import {
  INTERVIEW_LIMITS,
  INTERVIEW_TOPICS,
  essentialTopics,
} from '../config/interview.config';
import {
  claimsInterviewReady,
  computeInterviewState,
  emptyInterviewMeta,
  InterviewMeta,
  isFilled,
  questionProblem,
  readInterviewMeta,
  renderInterviewBlock,
} from '../util/interview-state.util';

const blank = {
  name: 'Your new Ally Chatbot 2911261',
  purposeNote: '',
  purpose: null,
  audience: '',
  languages: ['en'],
  tone: 'warm',
  introduction: '',
};

const scratch = (patch: Partial<InterviewMeta> = {}): InterviewMeta => ({
  ...emptyInterviewMeta('scratch', new Date('2026-11-29T00:00:00Z')),
  ...patch,
});

describe('interview config', () => {
  it('has the five essentials of story B3, in order, and every topic id is unique', () => {
    expect(essentialTopics().map((t) => t.id)).toEqual([
      'purpose',
      'audience',
      'name',
      'language',
      'knowledge',
    ]);
    const ids = INTERVIEW_TOPICS.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('only the knowledge essential can be put off ("add later")', () => {
    expect(
      INTERVIEW_TOPICS.filter((t) => t.dontKnow === 'later').map((t) => t.id),
    ).toEqual(['knowledge']);
    expect(
      INTERVIEW_TOPICS.filter((t) => t.stage === 'deeper').every(
        (t) => t.dontKnow === 'todo',
      ),
    ).toBe(true);
  });
});

describe('isFilled', () => {
  it('treats empty text, placeholders and the default name as not filled', () => {
    expect(isFilled('name', '')).toBe(false);
    expect(isFilled('name', 'unchanged')).toBe(false);
    expect(isFilled('name', 'Your assistant')).toBe(false);
    expect(isFilled('name', 'Your new Ally Chatbot 2911261')).toBe(false);
    expect(isFilled('name', 'Sunrise Helper')).toBe(true);
    expect(isFilled('languages', [])).toBe(false);
    expect(isFilled('languages', ['hi'])).toBe(true);
  });
});

describe('computeInterviewState', () => {
  it('no interview started: nothing is locked (an existing assistant)', () => {
    const state = computeInterviewState({
      values: blank,
      hasSources: false,
      meta: null,
    });
    expect(state.started).toBe(false);
    expect(state.unlocked).toBe(true);
    expect(state.next).toBeNull();
  });

  it('a new scratch interview starts at the first essential, locked', () => {
    const state = computeInterviewState({
      values: blank,
      hasSources: false,
      meta: scratch(),
    });
    expect(state.stage).toBe('essentials');
    expect(state.unlocked).toBe(false);
    expect(state.essentialsDone).toBe(0);
    expect(state.next).toMatchObject({
      id: 'purpose',
      position: 1,
      total: 5,
      answerStyle: 'typed',
    });
  });

  it('numbers only what is asked: an essential set before the start is not a step (FX15 B-C15)', () => {
    const values = {
      ...blank,
      purposeNote: 'Workshops and events',
      purpose: 'enquiries',
    };
    const state = computeInterviewState({
      values,
      hasSources: false,
      meta: { ...scratch(), before: ['purpose'] },
    });
    expect(state.next).toMatchObject({ id: 'audience', position: 1, total: 4 });
    // An old interview with no record of it numbers as before.
    const old = computeInterviewState({
      values,
      hasSources: false,
      meta: scratch(),
    });
    expect(old.next).toMatchObject({ id: 'audience', position: 2, total: 5 });
  });

  // FX20 D7 guard (B-C15): the pill and "question N of M" count the same steps, so "question 2
  // of 9" can't sit beside "1 of 8 done".
  it('the pill counts the same steps as the question it shows (FX20 D7)', () => {
    const values = {
      ...blank,
      purposeNote: 'Workshops and events',
      purpose: 'enquiries',
    };
    for (const meta of [{ ...scratch(), before: ['purpose'] }, scratch()]) {
      const state = computeInterviewState({ values, hasSources: false, meta });
      expect(state.essentialsTotal).toBe(state.next?.total);
      expect(state.essentialsDone).toBe((state.next?.position ?? 1) - 1);
    }
  });

  it('with the knowledge book, the facts given are knowledge (FX15 D-1)', () => {
    const state = computeInterviewState({
      values: blank,
      hasSources: false,
      meta: scratch(),
    });
    expect(renderInterviewBlock(state, blank, { book: true })).toContain(
      'add_passage',
    );
    expect(renderInterviewBlock(state, blank)).not.toContain('FACTS:');
  });

  it('the default English is not an answer until confirmed; confirming it counts', () => {
    const values = {
      ...blank,
      purposeNote: 'Helps volunteers',
      audience: 'Volunteers',
      name: 'Shift Buddy',
    };
    const before = computeInterviewState({
      values,
      hasSources: false,
      meta: scratch(),
    });
    expect(before.next).toMatchObject({
      id: 'language',
      position: 4,
      hasDefault: true,
    });
    expect(before.next?.current).toEqual(['en']);
    const after = computeInterviewState({
      values,
      hasSources: false,
      meta: scratch({ covered: ['language'] }),
    });
    expect(after.next).toMatchObject({ id: 'knowledge', position: 5 });
  });

  it('unlocks when the five essentials are in; "add later" counts for knowledge', () => {
    const values = { ...blank, purposeNote: 'x', audience: 'y', name: 'Z' };
    const state = computeInterviewState({
      values,
      hasSources: false,
      meta: scratch({ covered: ['language'], later: ['knowledge'] }),
    });
    expect(state.essentialsDone).toBe(5);
    expect(state.unlocked).toBe(true);
    expect(state.unlockReason).toBe('essentials');
    expect(state.stage).toBe('deeper');
    expect(state.next).toMatchObject({ id: 'tone', stage: 'deeper' });
    expect(state.todo).toEqual([
      { id: 'knowledge', label: 'Something it knows' },
    ]);
    expect(state.canFinish).toBe(true);
  });

  it('a form edit that empties an essential sends the interview back, but never relocks', () => {
    const meta = scratch({
      covered: ['language'],
      unlockedAt: '2026-11-29T01:00:00Z',
      unlockReason: 'essentials',
    });
    const state = computeInterviewState({
      values: { ...blank, purposeNote: '', audience: 'y', name: 'Z' },
      hasSources: true,
      meta,
    });
    expect(state.stage).toBe('essentials');
    expect(state.next?.id).toBe('purpose');
    expect(state.unlocked).toBe(true);
  });

  it('revisit asks an answered topic again, citing its value', () => {
    const state = computeInterviewState({
      values: { ...blank, purposeNote: 'x', audience: 'Volunteers', name: 'Z' },
      hasSources: true,
      meta: scratch({ covered: ['language'], revisit: 'audience' }),
    });
    expect(state.next).toMatchObject({
      id: 'audience',
      revisit: true,
      current: 'Volunteers',
    });
  });

  it('skipped deeper topics go to the to-do list and are not asked', () => {
    const state = computeInterviewState({
      values: { ...blank, purposeNote: 'x', audience: 'y', name: 'Z' },
      hasSources: true,
      meta: scratch({ covered: ['language'], skipped: ['tone'] }),
    });
    expect(state.next?.id).toBe('answerMode');
    expect(state.todo).toEqual([{ id: 'tone', label: 'Tone' }]);
  });

  it('stops asking at the stage limit, and says so', () => {
    const state = computeInterviewState({
      values: blank,
      hasSources: false,
      meta: scratch({
        asked: {
          essentials: INTERVIEW_LIMITS.essentials.maxQuestions,
          deeper: 0,
        },
      }),
    });
    expect(state.next).toBeNull();
    expect(state.limitReached).toBe(true);
    expect(renderInterviewBlock(state, blank)).toContain('question limit');
  });

  it('FX15 F8: a stage with as many topics as its flat limit still asks its last topic after a re-ask', () => {
    const many = Array.from({ length: 6 }, (_, i) => ({
      key: `q${i}`,
      ask: `Question ${i}?`,
      kind: 'text',
      answered: i < 5,
    }));
    const state = computeInterviewState({
      values: { ...blank, purposeNote: 'x', audience: 'y', name: 'Z' },
      hasSources: true,
      meta: {
        ...emptyInterviewMeta('template'),
        unlockReason: 'template',
        unlockedAt: 'x',
        covered: ['language'],
        // The flat limit, used up by 5 answers and one re-ask.
        asked: { essentials: 0, deeper: INTERVIEW_LIMITS.deeper.maxQuestions },
      },
      templateQuestions: many,
    });
    expect(state.limitReached).toBe(false);
    expect(state.next?.id).toBe('template:q5');
  });

  it('a template start unlocks at once and asks only the open template questions first', () => {
    const state = computeInterviewState({
      values: blank,
      hasSources: false,
      meta: {
        ...emptyInterviewMeta('template'),
        unlockReason: 'template',
        unlockedAt: 'x',
      },
      templateQuestions: [
        {
          key: 'helpline',
          ask: 'Your helpline number?',
          kind: 'phone',
          answered: true,
        },
        {
          key: 'hours',
          ask: 'When are you open?',
          kind: 'text',
          answered: false,
        },
      ],
    });
    expect(state.unlocked).toBe(true);
    expect(state.unlockReason).toBe('template');
    expect(state.templateQuestions.map((q) => q.done)).toEqual([true, false]);
    // Build lane (25 Dec, approved): on a template start its own open questions come first, then
    // the essentials still missing.
    expect(state.next?.id).toBe('template:hours');
  });

  it('emergency exit is reported as such', () => {
    const state = computeInterviewState({
      values: blank,
      hasSources: false,
      meta: scratch({ unlockedAt: 'x', unlockReason: 'credits' }),
    });
    expect(state.unlocked).toBe(true);
    expect(state.emergency).toBe(true);
  });

  it('"Finish for now" stops the questions', () => {
    const state = computeInterviewState({
      values: { ...blank, purposeNote: 'x', audience: 'y', name: 'Z' },
      hasSources: true,
      meta: scratch({ covered: ['language'], finishedAt: 'x' }),
    });
    expect(state.finished).toBe(true);
    expect(state.next).toBeNull();
  });

  it('FX15 F8: a finished interview with nothing put off ends on "All done — try it now."', () => {
    const state = computeInterviewState({
      values: { ...blank, purposeNote: 'x', audience: 'y', name: 'Z' },
      hasSources: true,
      meta: scratch({ covered: ['language'], finishedAt: 'x' }),
    });
    const block = renderInterviewBlock({ ...state, todo: [] }, blank);
    expect(block).toContain('ends with exactly: "All done — try it now."');
    // As the reply, not bare prose (donors at 390: the working-notes warning).
    expect(block).toContain('Call finish_turn');
    expect(block).toContain('Do not mention cards');
    const later = renderInterviewBlock(
      { ...state, todo: [{ id: 'tone', label: 'Tone' }] },
      blank,
    );
    expect(later).toContain('Put off for later, in the form: Tone');
    expect(later).toContain('as the message of finish_turn');
  });
});

describe('readInterviewMeta', () => {
  it('reads a stored record leniently, and nothing from garbage', () => {
    expect(readInterviewMeta(null)).toBeNull();
    expect(readInterviewMeta({ mode: 'other' })).toBeNull();
    expect(
      readInterviewMeta({
        mode: 'scratch',
        later: 'x',
        asked: { essentials: '2' },
      }),
    ).toMatchObject({
      later: [],
      asked: { essentials: 2, deeper: 0 },
    });
  });
});

describe('renderInterviewBlock', () => {
  it('tells the copilot the next topic, its style and what is known', () => {
    const state = computeInterviewState({
      values: blank,
      hasSources: false,
      meta: scratch(),
    });
    const block = renderInterviewBlock(state, blank);
    expect(block).toContain('NEXT: ask about "purpose"');
    expect(block).toContain('Essentials 1 of 5');
    expect(block).toContain('formUnlocked="false"');
  });

  it("FX15 F8: cites the current value in the owner's words, never the stored one", () => {
    const state = computeInterviewState({
      values: blank,
      hasSources: false,
      meta: scratch(),
    });
    const block = renderInterviewBlock(
      {
        ...state,
        next: {
          ...state.next!,
          id: 'answerMode',
          current: 'documents_only',
        },
      },
      blank,
    );
    expect(block).toContain('Current value: Only its documents');
    expect(block).not.toContain('documents_only');
  });
});

describe('questionProblem and claimsInterviewReady (the turn checks)', () => {
  const values = { ...blank, purposeNote: 'x' };
  const state = computeInterviewState({
    values,
    hasSources: false,
    meta: scratch(),
  });

  it('allows the next essential, refuses an answered one, a missing topic and deeper-first', () => {
    expect(questionProblem(state, 'audience')).toBeNull();
    expect(questionProblem(state, 'purpose')).toContain('already answered');
    expect(questionProblem(state, '')).toContain('Pass the interview topic');
    expect(questionProblem(state, 'tone')).toContain('essentials come first');
    expect(questionProblem(state, 'nope')).toContain('No interview topic');
  });

  it('says nothing when no interview runs', () => {
    const none = computeInterviewState({
      values,
      hasSources: false,
      meta: null,
    });
    expect(questionProblem(none, undefined)).toBeNull();
  });

  it('spots a reply that says the assistant is ready, not one about a document', () => {
    expect(claimsInterviewReady('Your assistant is ready to try!')).toBe(true);
    expect(claimsInterviewReady("It's ready — try it now.")).toBe(true);
    expect(
      claimsInterviewReady('Your handbook is ready. What should we call it?'),
    ).toBe(false);
  });
});

describe('the name step and the draft a new bot starts with', () => {
  it('"Untitled good bot" is not a name, so the step isn\'t ticked', () => {
    expect(isFilled('name', 'Untitled good bot')).toBe(false);
    expect(isFilled('name', 'Untitled assistant')).toBe(false);
    expect(isFilled('name', 'Your good bot')).toBe(false);
    expect(isFilled('name', 'Your new Ally Chatbot 1012261')).toBe(false);
    expect(isFilled('name', 'Umeed Helpline')).toBe(true);
  });
});
