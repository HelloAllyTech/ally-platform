import {
  APPROVED_PLAN_HEADER,
  applyBriefPatch,
  buildQuestion,
  composeGeneration,
  withCharacterChoices,
  withFixedChoices,
  shapeBriefPatch,
  stillNeeded,
  validatePlan,
} from '../../util/roleplay-interview-brief.util';
import {
  ROLEPLAY_INTERVIEW_RECEIPT_VOCABULARY,
  roleplayInterviewPlanEditProblems,
  roleplayInterviewProseQuestionProblems,
  roleplayInterviewQuestionProblems,
  roleplayInterviewThirdPersonProblems,
} from '../../util/roleplay-interview-turn.util';
import { COMPLETE_BRIEF, PLAN_INPUT } from './roleplay-interview-fixtures';
import { refusedQuestionReply } from '../roleplay-interview-orchestrator.service';

describe('roleplay interview brief', () => {
  describe('stillNeeded', () => {
    it('lists every required field of an empty brief', () => {
      expect(stillNeeded({})).toEqual([
        'who the learners are',
        'what the learner should be able to do',
        'a competency',
        'the mode',
        'the client',
      ]);
    });

    it('is empty for a complete brief', () => {
      expect(stillNeeded(COMPLETE_BRIEF)).toEqual([]);
    });

    it('does not count a competency id the server has not named', () => {
      expect(
        stillNeeded({
          ...COMPLETE_BRIEF,
          competencyIds: ['x'],
          competencyNames: [],
        }),
      ).toEqual(['a competency']);
    });

    it('accepts a library character as the client', () => {
      expect(
        stillNeeded({ ...COMPLETE_BRIEF, client: { characterId: 'ch-1' } }),
      ).toEqual([]);
    });
  });

  describe('shapeBriefPatch', () => {
    it('merges learners and keeps the current character when only the description changes', () => {
      const current = {
        learners: { who: 'Nurses', priorExperience: 'some' },
        client: {
          description: 'old',
          characterId: 'ch-1',
          characterName: 'Asha',
        },
      };
      const shaped = shapeBriefPatch(
        { learners: { who: 'ASHA workers' }, client: { description: 'new' } },
        current,
      );
      expect(shaped.errors).toEqual([]);
      expect(shaped.fields.learners).toEqual({
        who: 'ASHA workers',
        priorExperience: 'some',
      });
      expect(shaped.fields.client).toEqual({
        description: 'new',
        characterId: 'ch-1',
        characterName: 'Asha',
      });
    });

    it('rejects a bad mode and a bad score, and reports unknown keys', () => {
      const shaped = shapeBriefPatch(
        { mode: 'expert', minScore: 140, colour: 'blue' },
        {},
      );
      // No pass mark any more: minScore is an unknown key, like colour.
      expect(shaped.errors).toHaveLength(1);
      expect(shaped.ignoredKeys).toEqual(['minScore', 'colour']);
    });

    it('appends notes and clears a field set to null', () => {
      const current = { notes: ['a'], setting: 'clinic' };
      const shaped = shapeBriefPatch(
        { notes: ['b', 'a'], setting: null },
        current,
      );
      const next = applyBriefPatch(current, shaped.fields, shaped.clear);
      expect(next.notes).toEqual(['a', 'b']);
      expect(next.setting).toBeUndefined();
    });
  });

  describe('validatePlan', () => {
    it('refuses placeholder state names, naming the type ladder (Ankita, 2026-12-15)', () => {
      const states = PLAN_INPUT.states.map((state, index) =>
        index === 1 ? { ...state, name: 'Starting' } : state,
      );
      const moments = PLAN_INPUT.moments.map((m: any) =>
        m.state === 'Hinting' ? { ...m, state: 'Starting' } : m,
      );
      const result = validatePlan(
        { ...PLAN_INPUT, states, moments },
        COMPLETE_BRIEF,
        3,
      );
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.errors.join(' ')).toMatch(
          /state names "Starting" are placeholders.*Risk disclosure ladder/,
        );
      }
    });

    it('refuses a name that opens with its position, like "Middle check-in"', () => {
      const states = PLAN_INPUT.states.map((state, index) =>
        index === 1 ? { ...state, name: 'Middle check-in' } : state,
      );
      const moments = PLAN_INPUT.moments.map((m: any) =>
        m.state === 'Hinting' ? { ...m, state: 'Middle check-in' } : m,
      );
      const result = validatePlan(
        { ...PLAN_INPUT, states, moments },
        COMPLETE_BRIEF,
        3,
      );
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.errors.join(' ')).toContain(
          'state names "Middle check-in" are placeholders',
        );
      }
    });

    it('lays out a ladder whose ranges were left out, instead of refusing it', () => {
      const states = PLAN_INPUT.states.map((state) => ({
        name: state.name,
        guidelines: state.guidelines,
      }));
      const result = validatePlan({ ...PLAN_INPUT, states }, COMPLETE_BRIEF, 3);
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.plan.states[0].scoreUpper).toBe(0);
        expect(result.plan.states[1]).toMatchObject({
          scoreLower: 0,
          starting: true,
        });
        expect(result.repairs.length).toBeGreaterThan(0);
      }
    });

    it('accepts a complete plan and derives supports from the mode', () => {
      const result = validatePlan(PLAN_INPUT, COMPLETE_BRIEF, 3);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.plan.version).toBe(3);
      expect(result.plan.supports).toEqual({
        experienceMode: 'FEEDBACK',
        remindersEnabled: true,
        currentState: true,
        supervisorNotesEnabled: false,
      });
    });

    it('sends back a moment whose opening is longer than one short line', () => {
      const long =
        'She talks for a long time about the harvest, the loan, the bank and her husband, and then goes quiet.'.repeat(
          2,
        );
      const result = validatePlan(
        {
          ...PLAN_INPUT,
          moments: PLAN_INPUT.moments.map((m: any, i: number) =>
            i === 0 ? { ...m, opening: long } : m,
          ),
        },
        COMPLETE_BRIEF,
        1,
      );
      expect(result.ok).toBe(false);
      expect(!result.ok && result.errors.join(' ')).toContain(
        `moments[0].opening is ${long.length} characters`,
      );
    });

    it('gives an assessment no supports', () => {
      const result = validatePlan(
        PLAN_INPUT,
        { ...COMPLETE_BRIEF, mode: 'post_assessment' },
        1,
      );
      expect(result.ok && result.plan.supports.experienceMode).toBe('NONE');
    });

    it('uses the library character name over the model one', () => {
      const result = validatePlan(
        PLAN_INPUT,
        {
          ...COMPLETE_BRIEF,
          client: { characterId: 'ch-1', characterName: 'Asha' },
        },
        1,
      );
      expect(result.ok && result.plan.characterSheet.name).toBe('Asha');
    });

    it('lists what is wrong with a thin plan', () => {
      const result = validatePlan(
        { ...PLAN_INPUT, moments: ['one'], states: [], openingLine: '' },
        COMPLETE_BRIEF,
        1,
      );
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.errors).toEqual(
        expect.arrayContaining([
          'states needs at least Rupture, a starting state and Ready to end',
          "moments needs 2-3 entries for this roleplay's length",
          'openingLine is required',
        ]),
      );
    });
  });

  describe('the plan the build follows (IDEA-0963)', () => {
    it('asks a new character for an age and a gender, and every moment for its temptation', () => {
      const { age, gender, ...sheet } = PLAN_INPUT.characterSheet as any;
      void age;
      void gender;
      const result = validatePlan(
        {
          ...PLAN_INPUT,
          characterSheet: sheet,
          moments: PLAN_INPUT.moments.map((m) => ({ ...m, temptation: '' })),
        },
        COMPLETE_BRIEF,
        1,
      );
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.errors).toEqual(
        expect.arrayContaining([
          'characterSheet.age is required: a whole number of years',
          'characterSheet.gender is required: one of female, male, non-binary',
          'moments[0].temptation is required',
        ]),
      );
    });

    it('asks a library character for no age or gender', () => {
      const { age, gender, ...sheet } = PLAN_INPUT.characterSheet as any;
      void age;
      void gender;
      const result = validatePlan(
        { ...PLAN_INPUT, characterSheet: sheet },
        {
          ...COMPLETE_BRIEF,
          client: { characterId: 'ch-1', characterName: 'Asha' },
        },
        1,
      );
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.plan.characterSheet.age).toBeUndefined();
    });

    it('hands the build the title, opening line, persona, moments and temptations', () => {
      const result = validatePlan(PLAN_INPUT, COMPLETE_BRIEF, 1);
      if (!result.ok) throw new Error(result.errors.join('; '));
      const generation = composeGeneration(COMPLETE_BRIEF, result.plan);
      expect(generation.title).toBe(result.plan.title);
      expect(generation.openingLine).toBe("I don't really know why I called.");
      expect(generation.persona).toEqual({
        name: result.plan.characterSheet.name,
        age: 34,
        gender: 'female',
      });
      // Each learning moment carries its state, temptation and target behaviour.
      expect(generation.moments).toEqual([
        'Mentions not sleeping (bring it in once you are "Hinting"; it tempts the helper to give sleep tips, and calls for Reflects the feeling behind it)',
        'Hints at not wanting to wake up (bring it in once you are "Partly disclosing"; it tempts the helper to change the subject, and calls for Asks directly about suicide)',
      ]);
      expect(generation.temptations).toBeUndefined();
      expect(generation.actorDescription.startsWith(APPROVED_PLAN_HEADER)).toBe(
        true,
      );
      expect(generation.actorDescription).toContain(
        'Age and gender: 34, female',
      );
      expect(generation.actorDescription).toContain(
        'Roleplay type: Risk disclosure (the competency is asking directly about suicide)',
      );
    });

    it('sends no persona for a library character', () => {
      const brief = {
        ...COMPLETE_BRIEF,
        client: { characterId: 'ch-1', characterName: 'Asha' },
      };
      const result = validatePlan(PLAN_INPUT, brief, 1);
      if (!result.ok) throw new Error(result.errors.join('; '));
      expect(composeGeneration(brief, result.plan).persona).toBeUndefined();
    });
  });

  describe('composeGeneration', () => {
    it('composes the actor description and test cases from the brief and plan', () => {
      const result = validatePlan(PLAN_INPUT, COMPLETE_BRIEF, 1);
      if (!result.ok) throw new Error('plan invalid');
      const generation = composeGeneration(COMPLETE_BRIEF, result.plan);
      expect(generation.competencyId).toBe(
        '11111111-1111-4111-8111-111111111111',
      );
      expect(generation.competencyName).toBe('Risk assessment');
      expect(generation.competencyNames).toEqual(
        COMPLETE_BRIEF.competencyIds!.map(
          (_, i) => COMPLETE_BRIEF.competencyNames?.[i] ?? '',
        ),
      );
      expect(generation.mode).toBe('practice');
      expect(generation.minScore).toBeUndefined();
      // The plan's own ladder, Rupture to Ready to end, with its ranges.
      expect(generation.states).toHaveLength(4);
      expect(generation.states[1]).toMatchObject({
        name: 'Hinting',
        scoreLower: 0,
        starting: true,
      });
      expect(generation.languages).toEqual(COMPLETE_BRIEF.languages);
      expect(generation.actorDescription).toContain(
        'A student who hints at not wanting to wake up',
      );
      expect(generation.actorDescription).toContain(
        'Setting: A late-night helpline call',
      );
      expect(generation.actorDescription).toContain(
        '- Hints at not wanting to wake up',
      );
      expect(generation.actorDescription).toContain(
        `Opening line: "I don't really know why I called."`,
      );
      expect(generation.actorDescription).toContain(
        '- Keep it under ten minutes',
      );
      expect(generation.agentTestCases).toBe(
        'Helpful behaviours:\n- Asks directly about suicide\n\nUnhelpful behaviours:\n- Changes the subject',
      );
    });
  });

  describe('question cards', () => {
    it('keeps one recommendation, drops duplicate ids and always allows a typed answer', () => {
      const question = buildQuestion({
        prompt: 'Which mode?',
        kind: 'singleSelect',
        allowCustom: false,
        options: [
          { id: 'learning', label: 'Learning', recommended: true },
          { id: 'practice', label: 'Practice', recommended: true },
          { id: 'practice', label: 'Duplicate' },
          'Performance',
        ],
      });
      expect(question.id).toEqual(expect.any(String));
      expect(question.allowCustom).toBe(true);
      expect(question.options).toEqual([
        { id: 'learning', label: 'Learning', recommended: true },
        { id: 'practice', label: 'Practice' },
        { id: 'Performance', label: 'Performance' },
      ]);
    });

    it('turns a select with no usable options into free text', () => {
      expect(
        buildQuestion({ prompt: 'x', kind: 'singleSelect', options: [] }).kind,
      ).toBe('freeText');
    });

    it('sends back an open question, too many options and a missing recommendation', () => {
      const keys = (input: Record<string, any>) =>
        roleplayInterviewQuestionProblems({
          name: 'ask_trainer',
          input,
          message: '',
        }).map((p) => p.key);
      expect(keys({ prompt: 'Who?', kind: 'freeText' })).toContain(
        'choice_only',
      );
      expect(
        keys({
          prompt: 'Which?',
          kind: 'singleSelect',
          options: [1, 2, 3, 4, 5].map((n) => ({ id: `${n}`, label: `${n}` })),
        }),
      ).toEqual(
        expect.arrayContaining(['too_many_options', 'no_recommendation']),
      );
      expect(
        keys({
          prompt: 'Which?',
          kind: 'singleSelect',
          options: [
            { id: 'a', label: 'A', recommended: true },
            { id: 'b', label: 'B' },
          ],
        }),
      ).toEqual([]);
      expect(
        roleplayInterviewQuestionProblems({
          name: 'finish_turn',
          input: {},
          message: 'x',
        }),
      ).toEqual([]);
    });
  });
});

describe('checks found in local test runs', () => {
  it('records no pass mark: roleplays have none (IDEA-0968)', () => {
    const shaped = shapeBriefPatch({ minScore: 60 }, {});
    expect(shaped.fields.minScore).toBeUndefined();
    expect(shaped.ignoredKeys).toEqual(['minScore']);
  });

  it('refuses a character who is more than one person', () => {
    for (const name of [
      'Anita / Adit',
      'Anita or Adit',
      'Anita (gender-flexible)',
    ]) {
      const result = validatePlan(
        {
          ...PLAN_INPUT,
          characterSheet: { ...PLAN_INPUT.characterSheet, name },
        },
        { ...COMPLETE_BRIEF, client: { description: 'a caller' } },
        1,
      );
      expect(result.ok).toBe(false);
    }
  });

  it('refuses a summary posing as a moment, and keeps no pass mark on a plan', () => {
    const summary = validatePlan(
      {
        ...PLAN_INPUT,
        moments: [...PLAN_INPUT.moments.slice(0, 2), 'Practises: asking'],
      },
      COMPLETE_BRIEF,
      1,
    );
    expect(summary.ok).toBe(false);
    const outOfTen = validatePlan(
      {
        ...PLAN_INPUT,
        passCriteria: { ...PLAN_INPUT.passCriteria, minScore: 7 },
      },
      COMPLETE_BRIEF,
      1,
    );
    expect(outOfTen.ok).toBe(true);
    if (outOfTen.ok)
      expect(outOfTen.plan.passCriteria.minScore).toBeUndefined();
  });
});

describe('the language question', () => {
  it('may list the whole catalog and recommend several languages', () => {
    const options = Array.from({ length: 13 }, (_, i) => ({
      id: `l${i + 1}`,
      label: `Language ${i + 1}`,
      value: String(i + 1),
      recommended: i < 2,
    }));
    const question = buildQuestion({
      kind: 'multiSelect',
      prompt: 'Choose the languages and a voice for each',
      field: 'languageIds',
      options,
    });
    expect(question.field).toBe('languageIds');
    expect(question.options).toHaveLength(13);
    expect(question.options!.filter((o) => o.recommended)).toHaveLength(2);
    expect(
      roleplayInterviewQuestionProblems({
        name: 'ask_trainer',
        input: {
          kind: 'multiSelect',
          prompt: 'Choose',
          field: 'languageIds',
          options,
        },
        message: 'Pick the languages.',
      }).map((p) => p.key),
    ).not.toContain('too_many_options');
  });

  it('leaves a character card with many matches to code: trimmed to four, Browse and Create added', () => {
    const many = Array.from({ length: 6 }, (_, i) => ({
      id: `m${i}`,
      label: `Meera ${i}`,
      value: `ch-${i}`,
    }));
    const keys = roleplayInterviewQuestionProblems({
      name: 'ask_trainer',
      input: {
        kind: 'singleSelect',
        prompt: 'Which Meera?',
        field: 'characterId',
        options: many,
      },
      message: 'Which Meera?',
    }).map((p) => p.key);
    expect(keys).not.toContain('too_many_options');
    expect(keys).not.toContain('no_recommendation');
    const card = withCharacterChoices(
      buildQuestion({
        prompt: 'Which Meera?',
        kind: 'singleSelect',
        field: 'characterId',
        options: many,
      }),
    );
    expect(card.options!.map((o) => o.value)).toEqual([
      'ch-0',
      'ch-1',
      'ch-2',
      'ch-3',
      'browse',
      'new',
    ]);
  });
});

describe('round 2 of the plan (IDEA-0964, Ankita 2026-12-01)', () => {
  it('records beginner / intermediate / advanced as the stored difficulty', () => {
    expect(
      shapeBriefPatch({ difficulty: 'beginner' }, {}).fields.difficulty,
    ).toBe('EASY');
    expect(
      shapeBriefPatch({ difficulty: 'Advanced' }, {}).fields.difficulty,
    ).toBe('HARD');
  });

  it("offers Ankita's options on the mode, difficulty and duration cards, keeping the recommendation", () => {
    const difficulty = withFixedChoices(
      buildQuestion({
        prompt: 'How hard?',
        kind: 'singleSelect',
        field: 'difficulty',
        options: [
          { id: 'a', label: 'Easy', value: 'EASY' },
          { id: 'b', label: 'Hard', value: 'HARD', recommended: true },
        ],
      }),
    );
    expect(
      difficulty.options!.map((o) => [o.label, o.value, !!o.recommended]),
    ).toEqual([
      ['Beginner', 'EASY', false],
      ['Intermediate', 'MEDIUM', false],
      ['Advanced', 'HARD', true],
    ]);
    const length = withFixedChoices(
      buildQuestion({
        prompt: 'How long?',
        kind: 'singleSelect',
        field: 'lengthMinutes',
        options: [
          { id: 'a', label: '8 minutes', value: '8', recommended: true },
          { id: 'b', label: '20 minutes', value: '20' },
        ],
      }),
    );
    expect(length.options!.map((o) => [o.label, !!o.recommended])).toEqual([
      ['Brief (2-5 min)', false],
      ['Short (5-10 min)', true],
      ['Medium (10-15 min)', false],
      ['Extended (15-25 min)', false],
    ]);
    const mode = withFixedChoices(
      buildQuestion({
        prompt: 'Which mode?',
        kind: 'singleSelect',
        field: 'mode',
        options: [
          { id: 'a', label: 'Practice', value: 'practice', recommended: true },
          { id: 'b', label: 'Learning', value: 'learning' },
        ],
      }),
    );
    expect(mode.options!.map((o) => o.value)).toEqual([
      'learning',
      'practice',
      'performance',
    ]);
  });

  it('asks every plan for a scenario and puts it in the brief the build reads', () => {
    const { scenario, ...rest } = PLAN_INPUT as any;
    void scenario;
    const missing = validatePlan(rest, COMPLETE_BRIEF, 1);
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.errors).toContain('scenario is required');
    const result = validatePlan(PLAN_INPUT, COMPLETE_BRIEF, 1);
    if (!result.ok) throw new Error(result.errors.join('; '));
    expect(
      composeGeneration(COMPLETE_BRIEF, result.plan).actorDescription,
    ).toContain('Scenario: A late-night call to a student helpline.');
  });
});

describe('a question asked without a card (Ankita, 2026-12-11)', () => {
  const keys = (message: string, hasPlan = false, name = 'finish_turn') =>
    roleplayInterviewProseQuestionProblems({ name, message }, hasPlan).map(
      (p) => p.key,
    );

  it('sends back a reply that tells the trainer to choose, before there is a plan', () => {
    expect(
      keys(
        'Choose the mode now: learning is easiest with more support, practice is lighter support, and performance is no-support.',
      ),
    ).toEqual(['question_in_prose']);
    expect(keys("I've set the aim. Next, pick the competency.")).toEqual([
      'question_in_prose',
    ]);
    expect(keys('Which learners is this for?')).toEqual(['question_in_prose']);
  });

  it('sends back an update that asks nothing before there is a plan', () => {
    expect(
      keys(
        "I've got the learning mode, easy difficulty, short length, and the default language set.",
      ),
    ).toEqual(['no_next_step']);
  });

  it('lets through an answer to the trainer, and anything once a plan exists or on a card', () => {
    expect(
      roleplayInterviewProseQuestionProblems(
        {
          name: 'finish_turn',
          message: 'Practice mode gives lighter support than learning mode.',
        },
        false,
        'What is the difference between learning and practice?',
      ),
    ).toEqual([]);
    expect(keys('Does the plan look right?', true)).toEqual([]);
    expect(keys('Choose the mode now.', false, 'ask_trainer')).toEqual([]);
  });

  // 2026-12-11: out of questions, ask_trainer said "reply without asking" and this check said
  // "ask the next thing": the turn could do neither and ended on a misleading fallback.
  it('lets an update through once the stage has no questions left', () => {
    const outOfQuestions = (message: string) =>
      roleplayInterviewProseQuestionProblems(
        { name: 'finish_turn', message },
        false,
        null,
        false,
      ).map((p) => p.key);
    expect(
      outOfQuestions(
        "I'm using a worried parent and set the length to 10 minutes.",
      ),
    ).toEqual([]);
    expect(outOfQuestions('Which voice should the parent have?')).toEqual([
      'question_in_prose',
    ]);
  });

  it('does not warn that the agent stopped when a card goes out with the reply', () => {
    expect(
      roleplayInterviewProseQuestionProblems(
        {
          name: 'finish_turn',
          message: 'Here is the client.',
          holdsQuestion: true,
        },
        false,
      ),
    ).toEqual([]);
    const [ready] = roleplayInterviewProseQuestionProblems(
      { name: 'finish_turn', message: "I'm ready to draft the plan now." },
      false,
      null,
      true,
      true,
    );
    expect(ready.toModel).toContain('call propose_plan now');
    expect(ready.settledByRewrite).toBe(true);
  });

  it("shows the reviewer's findings, not its note to the model", () => {
    const line = ROLEPLAY_INTERVIEW_RECEIPT_VOCABULARY.describeFailure!({
      id: 'c1',
      name: 'propose_plan',
      input: {},
      result: {
        ok: false,
        error: 'plan_critique',
        message:
          'A reviewer read the plan before the trainer sees it and found problems. The trainer ' +
          'has not seen this plan. Revise it. Do not mention the review to the trainer.',
        findings: [
          { problem: 'The opening line gives the answer away', fix: 'x' },
        ],
      },
    } as any);
    expect(line).toBe(
      'a reviewer found 1 problem in the draft, so the agent is revising it: The opening ' +
        'line gives the answer away',
    );
    expect(line).not.toContain('Do not mention');
  });

  it('sends back an added state that never reached the plan', () => {
    expect(roleplayInterviewPlanEditProblems(true, true, false)[0].key).toBe(
      'state_not_added',
    );
    expect(roleplayInterviewPlanEditProblems(true, true, true)).toEqual([]);
    expect(roleplayInterviewPlanEditProblems(false, true, false)).toEqual([]);
    expect(roleplayInterviewPlanEditProblems(true, false, false)).toEqual([]);
  });

  it('sends back a card that calls the trainer "the trainer"', () => {
    expect(
      roleplayInterviewThirdPersonProblems({
        name: 'ask_trainer',
        message: 'The library Kamakshi is 43, so the trainer needs to choose.',
        input: { prompt: 'Keep her?', options: [] },
      })[0].key,
    ).toBe('third_person');
    expect(
      roleplayInterviewThirdPersonProblems({
        name: 'finish_turn',
        message: 'You can keep her or create a new character.',
        input: {},
      }),
    ).toEqual([]);
  });

  it('turns a stalled reply into a next step', () => {
    expect(refusedQuestionReply(['no_next_step'], [], true)).toContain(
      'show the plan',
    );
    expect(refusedQuestionReply(['no_next_step'], ['the competency'])).toBe(
      'Next, I need the competency. Tell me in your own words, or say ' +
        '"go with your recommendation".',
    );
    expect(refusedQuestionReply(['no_next_step'])).toBeNull();
  });

  it('replaces a still-refused question with a next step that fits why it was refused', () => {
    expect(refusedQuestionReply(['unread:x'])).toBeNull();
    expect(
      refusedQuestionReply(['unread:x', 'ask_refused:question_limit']),
    ).toContain('propose the plan');
    expect(refusedQuestionReply(['ask_refused:unknown_competency'])).toContain(
      'competency',
    );
    expect(
      refusedQuestionReply(['ask_refused:question_out_of_stage']),
    ).toContain('Brief tab');
    expect(
      refusedQuestionReply(
        ['ask_refused:question_out_of_stage'],
        ['what the learner should be able to do'],
      ),
    ).toBe(
      'Before that, I still need what the learner should be able to do. Tell me in your own ' +
        'words, or say "go with your recommendation".',
    );
  });
});
