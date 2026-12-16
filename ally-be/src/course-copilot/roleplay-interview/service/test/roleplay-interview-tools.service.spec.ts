import {
  characterChoiceProblem,
  describesSomeoneElse,
  goalNamesSetAsideClient,
  goalQuestionWithoutField,
  keptCharacterPlanProblems,
  matchLanguage,
  statedBasics,
  trainerNamedMode,
  libraryIdentity,
  RoleplayInterviewToolContext,
  RoleplayInterviewToolsService,
} from '../roleplay-interview-tools.service';
import { RoleplayInterviewStatus } from '../../type/roleplay-interview.type';
import { COMPLETE_BRIEF, PLAN_INPUT } from './roleplay-interview-fixtures';

describe('RoleplayInterviewToolsService', () => {
  let update: jest.Mock;
  let library: Record<string, jest.Mock>;
  let fitCheck: { suggest: jest.Mock };
  let service: RoleplayInterviewToolsService;

  const context = (session: Record<string, any> = {}) => ({
    session: {
      id: 's-1',
      tenantId: 't-1',
      status: RoleplayInterviewStatus.INTERVIEWING,
      brief: {},
      plan: null,
      planVersion: 0,
      ...session,
    } as any,
    userId: 7,
    changes: {
      briefFields: new Set<string>(),
      planVersion: null as number | null,
    },
    trainerWords: undefined as string | undefined,
    turnWords: undefined as string | undefined,
  });

  beforeEach(() => {
    update = jest.fn().mockResolvedValue(undefined);
    library = {
      competencyNames: jest
        .fn()
        .mockImplementation(
          async (ids: string[]) =>
            new Map(
              ids
                .filter((id) => id === '11111111-1111-4111-8111-111111111111')
                .map((id) => [id, 'Risk assessment']),
            ),
        ),
      usableCompetencyNames: jest
        .fn()
        .mockImplementation(
          async (ids: string[]) =>
            new Map(
              ids
                .filter((id) => id === '11111111-1111-4111-8111-111111111111')
                .map((id) => [id, 'Risk assessment']),
            ),
        ),
      characterProfiles: jest.fn().mockImplementation(async (ids: string[]) =>
        ids.includes('ch-1')
          ? [
              {
                id: 'ch-1',
                name: 'Asha',
                summary: '',
                profileText: '',
                hasVoices: true,
              },
            ]
          : [],
      ),
      listLanguages: jest
        .fn()
        .mockResolvedValue([
          { id: 'l-1', name: 'English (US)', code: 'en-US', voiceCount: 3 },
        ]),
      listTriggerWarnings: jest
        .fn()
        .mockResolvedValue([{ id: 'tw-1', name: 'Suicide' }]),
      listCompetencies: jest.fn().mockResolvedValue([]),
      getBehaviours: jest.fn(),
    };
    fitCheck = { suggest: jest.fn() };
    service = new RoleplayInterviewToolsService(
      { update } as any,
      library as any,
      {
        get: (id: string) =>
          id === 'helpline-responders'
            ? { id: 'helpline-responders', name: 'Helpline responders' }
            : null,
        list: () => [],
        match: () => [],
      } as any,
      fitCheck as any,
    );
  });

  it('offers the validated belt: ask_trainer with a message, finish_turn, edits and lookups', () => {
    const tools = service.getToolDefinitions();
    const names = tools.map((tool) => tool.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'ask_trainer',
        'finish_turn',
        'update_brief',
        'propose_plan',
        'list_competencies',
        'get_competency_behaviours',
        'list_learner_profiles',
        'get_learner_profile',
        'search_characters',
        'list_languages',
      ]),
    );
    // No ContextToolsService injected: no design guidance tool.
    expect(names).not.toContain('design_guidance_search');
    const ask = tools.find((tool) => tool.name === 'ask_trainer')!;
    expect(ask.input_schema.required).toContain('message');
  });

  describe('update_brief', () => {
    it('takes "en" or "English" for the one English language instead of refusing', async () => {
      for (const word of ['en', 'English']) {
        const out = await service.execute(
          'update_brief',
          { languages: [word] },
          context(),
        );
        expect(out.modelResult.ok).toBe(true);
      }
      const out = await service.execute(
        'update_brief',
        { languages: ['klingon'] },
        context(),
      );
      expect(out.modelResult.ok).toBe(false);
    });

    it('fills who the learners are from a learners card pick (prod test, 2026-12-15)', async () => {
      const ctx = context({ brief: {} });
      const out = await service.execute(
        'update_brief',
        { learnerProfileId: 'helpline-responders' },
        ctx,
      );
      expect(out.modelResult.brief.learners.who).toBe('Helpline responders');
      const typed = context({ brief: {} });
      const plain = await service.execute(
        'update_brief',
        { learners: 'Helpline volunteers' },
        typed,
      );
      expect(plain.modelResult.brief.learners.who).toBe('Helpline volunteers');
    });

    it('merges the patch, sets names from the library and emits a brief frame', async () => {
      const ctx = context({ brief: { goal: 'Old goal', notes: ['first'] } });
      const out = await service.execute(
        'update_brief',
        {
          learners: { who: 'Helpline volunteers' },
          competencyIds: ['11111111-1111-4111-8111-111111111111'],
          competencyNames: ['Made up by the model'],
          learnerProfileId: 'helpline-responders',
          client: { characterId: 'ch-1', characterName: 'Not Asha' },
          languages: ['en-US'],
          triggerWarningIds: ['tw-1'],
          notes: ['second'],
        },
        ctx,
      );
      expect(out.modelResult.ok).toBe(true);
      const brief = out.modelResult.brief;
      expect(brief.goal).toBe('Old goal');
      expect(brief.competencyNames).toEqual(['Risk assessment']);
      expect(brief.learnerProfileName).toBe('Helpline responders');
      expect(brief.client).toEqual({
        characterId: 'ch-1',
        characterName: 'Asha',
      });
      expect(brief.languages).toEqual([
        { languageId: 'l-1', label: 'English (US)', code: 'en-US' },
      ]);
      expect(brief.notes).toEqual(['first', 'second']);
      expect(out.modelResult.ignoredKeys).toEqual(['competencyNames']);
      expect(out.modelResult.stillNeeded).toEqual(['the mode']);
      expect(out.events).toEqual([
        {
          event: 'brief',
          data: { brief, stillNeeded: ['the mode'], planStale: false },
        },
      ]);
      expect(update).toHaveBeenCalledWith({ id: 's-1' }, { brief });
      expect(ctx.session.brief).toBe(brief);
      expect([...ctx.changes.briefFields]).toEqual(
        expect.arrayContaining([
          'learners',
          'competencyIds',
          'client',
          'notes',
        ]),
      );
    });

    it('records the good fields and reports an unknown id (prod test, 2026-12-15)', async () => {
      const ctx = context();
      const out = await service.execute(
        'update_brief',
        { goal: 'x', competencyIds: ['nope'] },
        ctx,
      );
      expect(out.modelResult.ok).toBe(true);
      expect(out.modelResult.notRecorded[0]).toContain('nope');
      expect(out.modelResult.brief.goal).toBe('x');
      expect(out.modelResult.brief.competencyIds).toBeUndefined();
      expect(out.summary).toContain('1 problem(s) not recorded');
    });

    it('records nothing when the only field is unknown', async () => {
      const ctx = context();
      const out = await service.execute(
        'update_brief',
        { competencyIds: ['nope'] },
        ctx,
      );
      expect(out.modelResult.ok).toBe(false);
      expect(update).not.toHaveBeenCalled();
      expect(ctx.changes.briefFields.size).toBe(0);
    });

    it('sends a ready plan back to interviewing when the brief changes', async () => {
      const ctx = context({
        brief: COMPLETE_BRIEF,
        plan: { version: 1 },
        planVersion: 1,
        status: RoleplayInterviewStatus.PLAN_READY,
      });
      const out = await service.execute(
        'update_brief',
        { difficulty: 'HARD' },
        ctx,
      );
      expect(out.modelResult.planStale).toEqual(expect.any(String));
      expect(ctx.session.status).toBe(RoleplayInterviewStatus.INTERVIEWING);
      // The chat is told, so the plan stays in view marked out of date.
      expect((out.events?.[0]?.data as any).planStale).toBe(true);
    });

    it('keeps a ready plan approvable when only a note is added', async () => {
      const ctx = context({
        brief: COMPLETE_BRIEF,
        plan: { version: 1 },
        planVersion: 1,
        status: RoleplayInterviewStatus.PLAN_READY,
      });
      const out = await service.execute(
        'update_brief',
        { notes: ['Trainer wants the guarded state renamed'] },
        ctx,
      );
      expect(out.modelResult.ok).toBe(true);
      expect(out.modelResult.planStale).toBeUndefined();
      expect(ctx.session.status).toBe(RoleplayInterviewStatus.PLAN_READY);
    });
  });

  describe('propose_plan', () => {
    it('is refused while the brief is incomplete', async () => {
      const ctx = context({ brief: { goal: 'x' } });
      const out = await service.execute('propose_plan', PLAN_INPUT, ctx);
      expect(out.modelResult).toEqual(
        expect.objectContaining({ ok: false, error: 'brief_incomplete' }),
      );
      expect(out.modelResult.stillNeeded).toContain('a competency');
      expect(update).not.toHaveBeenCalled();
    });

    it('stores the plan with supports from the mode and ends the turn', async () => {
      const ctx = context({
        brief: { ...COMPLETE_BRIEF, mode: 'learning' },
        planVersion: 2,
      });
      const out = await service.execute('propose_plan', PLAN_INPUT, ctx);
      expect(out.modelResult).toEqual({ ok: true, planVersion: 3 });
      expect(out.endTurn).toBe(true);
      const plan = out.events![0].data.plan;
      expect(out.events![0]).toEqual({
        event: 'plan',
        data: { plan, planVersion: 3 },
      });
      expect(plan.supports.supervisorNotesEnabled).toBe(true);
      expect(ctx.session.status).toBe(RoleplayInterviewStatus.PLAN_READY);
      expect(ctx.changes.planVersion).toBe(3);
    });

    describe('the plan critic (Roleplay Pilot phase 3)', () => {
      const withCritic = (critique: jest.Mock) =>
        new RoleplayInterviewToolsService(
          { update } as any,
          library as any,
          { get: () => null, list: () => [], match: () => [] } as any,
          fitCheck as any,
          undefined,
          { critique } as any,
        );

      it('sends a plan with blocking findings back to the agent, unseen by the trainer', async () => {
        const critique = jest.fn().mockResolvedValue([
          {
            severity: 'blocking',
            problem: 'No moment calls for asking about suicide',
            fix: 'Add a moment where he hints at it',
          },
          { severity: 'advisory', problem: 'Title is long', fix: '' },
        ]);
        const critiqued = withCritic(critique);
        const ctx = context({ brief: COMPLETE_BRIEF });

        const first = await critiqued.execute('propose_plan', PLAN_INPUT, ctx);
        expect(first.modelResult).toEqual(
          expect.objectContaining({ ok: false, error: 'plan_critique' }),
        );
        expect(first.modelResult.findings).toEqual([
          {
            problem: 'No moment calls for asking about suicide',
            fix: 'Add a moment where he hints at it',
          },
        ]);
        expect(first.events).toBeUndefined();
        expect(update).not.toHaveBeenCalled();

        // The revision in the same turn goes to the trainer without a second critique.
        const second = await critiqued.execute('propose_plan', PLAN_INPUT, ctx);
        expect(second.modelResult).toEqual(
          expect.objectContaining({ ok: true }),
        );
        expect(critique).toHaveBeenCalledTimes(1);
      });

      it('leaves a revision of a proposed plan to the trainer: no hidden review (Ankita, 2026-12-15)', async () => {
        const critique = jest.fn().mockResolvedValue([
          {
            severity: 'blocking',
            problem: 'Too many states',
            fix: 'Merge two',
          },
        ]);
        const ctx = context({ brief: COMPLETE_BRIEF, planVersion: 1 });
        const out = await withCritic(critique).execute(
          'propose_plan',
          PLAN_INPUT,
          ctx,
        );
        expect(out.modelResult).toEqual(
          expect.objectContaining({ ok: true, planVersion: 2 }),
        );
        expect(critique).not.toHaveBeenCalled();
      });

      it('sends back a revision that renames states when the trainer asked to add one (Ankita, 2026-12-15)', async () => {
        const ctx = context({
          brief: COMPLETE_BRIEF,
          planVersion: 1,
          plan: { states: PLAN_INPUT.states } as any,
        });
        ctx.turnWords =
          'Add a state between state 3 and state 4 where she tests the helper.';
        const out = await service.execute('propose_plan', PLAN_INPUT, ctx);
        expect(out.modelResult).toEqual(
          expect.objectContaining({ ok: false, error: 'invalid_plan' }),
        );
        expect(out.summary).toContain('new state was missing');
        expect(ctx.session.planVersion).toBe(1);
      });

      it('saves a revision with the same states when the trainer did not ask for one more', async () => {
        const ctx = context({
          brief: COMPLETE_BRIEF,
          planVersion: 1,
          plan: { states: PLAN_INPUT.states } as any,
        });
        ctx.turnWords = 'Make the opening line warmer.';
        const out = await service.execute('propose_plan', PLAN_INPUT, ctx);
        expect(out.modelResult).toEqual(
          expect.objectContaining({ ok: true, planVersion: 2 }),
        );
      });

      it('keeps the plan when the critic finds nothing blocking or fails', async () => {
        for (const critique of [
          jest
            .fn()
            .mockResolvedValue([
              { severity: 'advisory', problem: 'Minor', fix: '' },
            ]),
          jest.fn().mockRejectedValue(new Error('model down')),
        ]) {
          const ctx = context({ brief: COMPLETE_BRIEF });
          const out = await withCritic(critique).execute(
            'propose_plan',
            PLAN_INPUT,
            ctx,
          );
          expect(out.modelResult).toEqual(
            expect.objectContaining({ ok: true }),
          );
        }
      });
    });

    it('lists what is wrong with an invalid plan', async () => {
      const ctx = context({ brief: COMPLETE_BRIEF });
      const out = await service.execute('propose_plan', { title: 'x' }, ctx);
      expect(out.modelResult.error).toBe('invalid_plan');
      expect(out.modelResult.errors.length).toBeGreaterThan(3);
    });
  });

  describe('the character rule', () => {
    const withChoice = (characterChoice?: Record<string, any>) => ({
      ...COMPLETE_BRIEF,
      characterChoice,
    });

    it('refuses a plan before the Character Library was searched', async () => {
      const outcome = await service.proposePlan(
        PLAN_INPUT,
        context({ brief: withChoice(undefined) }),
      );
      expect(outcome.modelResult).toMatchObject({
        ok: false,
        error: 'character_not_searched',
      });
      expect(update).not.toHaveBeenCalled();
    });

    it('refuses a new character over library matches until the trainer chooses new', async () => {
      const outcome = await service.proposePlan(
        PLAN_INPUT,
        context({ brief: withChoice({ searched: true, matches: 2 }) }),
      );
      expect(outcome.modelResult).toMatchObject({
        ok: false,
        error: 'character_not_chosen',
      });
      expect(String(outcome.modelResult.message)).toContain(
        'Create a new character',
      );
    });

    it('proposes once the trainer chose a new character', async () => {
      const outcome = await service.proposePlan(
        PLAN_INPUT,
        context({
          brief: withChoice({ searched: true, matches: 2, decision: 'new' }),
        }),
      );
      expect(outcome.modelResult.ok).toBe(true);
    });

    it('needs no search for a library character', async () => {
      const outcome = await service.proposePlan(
        PLAN_INPUT,
        context({
          brief: {
            ...withChoice(undefined),
            client: { characterId: 'ch-1', characterName: 'Asha' },
          },
        }),
      );
      expect(outcome.modelResult.ok).toBe(true);
    });

    it('refuses a new character the agent chose itself (Ankita, 2026-12-15)', async () => {
      const ctx = context({
        brief: withChoice({ searched: false, matches: 0 }),
      });
      ctx.trainerWords = 'a widow who lost her husband\nbrowse';
      const outcome = await service.updateBrief(
        { client: { characterId: 'new' } },
        ctx,
      );
      expect(outcome.modelResult.ok).toBe(false);
      expect(JSON.stringify(outcome.modelResult)).toContain(
        'trainer has not chosen one',
      );
      expect(ctx.session.brief.characterChoice?.decision).toBeUndefined();
    });

    it.each([
      'Please create a new character for this',
      'You decide the client',
    ])(
      'records a new character when the trainer said so: %s',
      async (words) => {
        const ctx = context({
          brief: withChoice({ searched: false, matches: 0 }),
        });
        ctx.trainerWords = words;
        const outcome = await service.updateBrief(
          { client: { characterId: 'new' } },
          ctx,
        );
        expect(outcome.modelResult.ok).toBe(true);
      },
    );

    it('records a new character picked on the card', async () => {
      const ctx = context({
        brief: withChoice({ searched: false, matches: 0 }),
      });
      ctx.trainerWords = 'browse';
      const outcome = await service.updateBrief(
        { client: { characterId: 'new' } },
        ctx,
        { fromTrainer: true },
      );
      expect(outcome.modelResult.ok).toBe(true);
    });

    it('records "Create a new character" as the trainer\'s choice', async () => {
      const ctx = context({
        brief: withChoice({ searched: true, matches: 2 }),
      });
      const outcome = await service.updateBrief(
        { client: { characterId: 'new' } },
        ctx,
      );
      expect(outcome.modelResult.ok).toBe(true);
      expect(ctx.session.brief.characterChoice).toEqual({
        searched: true,
        matches: 2,
        decision: 'new',
      });
      expect(ctx.session.brief.client.characterId).toBeUndefined();
      expect(ctx.session.brief.client.description).toBe(
        COMPLETE_BRIEF.client!.description,
      );
    });

    it("keeps a library character's whole story in the brief, and the plan waits until the model has read it", async () => {
      const story =
        'Kamakshi, 45, cares for her mother, who has dementia, in a peri-urban home near Madurai.';
      library.characterProfiles.mockImplementation(async () => [
        {
          id: 'ch-1',
          name: 'Kamakshi',
          summary: '45, female, caregiver',
          profileText: story,
          hasVoices: true,
        },
      ]);
      const picked = context({
        brief: withChoice({ searched: true, matches: 2 }),
      });
      const recorded = await service.updateBrief(
        { client: { characterId: 'ch-1' } },
        picked,
      );
      expect(picked.session.brief.client.characterStory).toBe(story);
      expect(recorded.modelResult.brief.client.characterStory).toBe(story);
      // The story survives a later change to the client description.
      await service.updateBrief(
        { client: { description: 'A tired caregiver' } },
        picked,
      );
      expect(picked.session.brief.client.characterStory).toBe(story);

      // A chat that picked its character before the story was kept: shown once, then planned.
      const older = context({
        brief: {
          ...withChoice(undefined),
          client: { characterId: 'ch-1', characterName: 'Kamakshi' },
        },
      });
      const first = await service.proposePlan(PLAN_INPUT, older);
      expect(first.modelResult).toEqual(
        expect.objectContaining({
          ok: false,
          error: 'read_character_story',
          characterStory: story,
        }),
      );
      expect(older.session.brief.client.characterStory).toBe(story);
      const second = await service.proposePlan(PLAN_INPUT, older);
      expect(second.modelResult.ok).toBe(true);
    });

    it('records a library pick as the choice', async () => {
      const ctx = context({
        brief: withChoice({ searched: true, matches: 2 }),
      });
      await service.updateBrief({ client: { characterId: 'ch-1' } }, ctx);
      expect(ctx.session.brief.characterChoice.decision).toBe('library');
      expect(ctx.session.brief.client.characterId).toBe('ch-1');
    });

    it('a search records its matches and shows the character card from code', async () => {
      fitCheck.suggest.mockResolvedValue({
        characters: [
          {
            id: 'ch-1',
            name: 'Asha',
            summary: 's',
            hasVoices: true,
            profileText: 'p',
          },
        ],
        recommendedId: 'ch-1',
        reason: 'fits',
      });
      const ctx = context({ brief: withChoice(undefined) });
      const outcome = await service.searchCharacters(
        { description: 'a student' },
        ctx,
      );
      expect(ctx.session.brief.characterChoice).toEqual({
        searched: true,
        matches: 1,
      });
      const card = outcome.events?.[0];
      expect(card?.event).toBe('question');
      expect(card?.data.field).toBe('characterId');
      expect(
        card?.data.options.map((o: any) => [o.label, o.value, !!o.recommended]),
      ).toEqual([
        ['Asha', 'ch-1', true],
        ['Browse the Character Library', 'browse', false],
        ['Create a new character', 'new', false],
      ]);
      expect(outcome.endTurn).toBe(true);
      expect(String(outcome.modelResult.next)).toContain(
        'Do not ask which character again',
      );
    });

    it('treats a question listing competencies as the competency card, field or not', async () => {
      const a = '11111111-1111-4111-8111-111111111111';
      const b = '22222222-2222-4222-8222-222222222222';
      library.usableCompetencyNames = jest.fn().mockResolvedValue(
        new Map([
          [a, 'Empathy'],
          [b, 'Verbal communication'],
        ]),
      );
      const outcome = await service.execute(
        'ask_trainer',
        {
          prompt: 'Which competency?',
          kind: 'singleSelect',
          options: [
            { id: 'o1', label: 'Empathy', value: a, recommended: true },
            { id: 'o2', label: 'Verbal communication', value: b },
          ],
        },
        context({ brief: COMPLETE_BRIEF }),
      );
      const question = outcome.events?.[0]?.data as any;
      expect(question.field).toBe('competencyIds');
      expect(question.options.map((o: any) => o.value)).toEqual([
        a,
        b,
        'browse',
        'create',
      ]); // Trainers tick more than one competency (Ankita, 2026-12-11), whatever kind the agent sent.
      expect(question.kind).toBe('multiSelect');
      expect(question.minSelections).toBe(1);
      expect(question.maxSelections).toBe(5);
    });

    // Ankita, 2026-12-11: the card offered made-up names, the trainer ticked three, and none
    // could be recorded.
    it('offers only library competencies: names matched to their ids, unknown ones sent back', async () => {
      const a = '11111111-1111-4111-8111-111111111111';
      const b = '22222222-2222-4222-8222-222222222222';
      library.usableCompetencyNames = jest.fn().mockResolvedValue(new Map());
      library.listCompetencies = jest.fn().mockResolvedValue([
        { id: a, name: 'Empathy, Warmth & Genuineness' },
        { id: b, name: 'Psychoeducation with Local Terminology' },
      ]);
      const ask = (labels: string[]) =>
        service.execute(
          'ask_trainer',
          {
            prompt: 'Which competencies?',
            kind: 'multiSelect',
            field: 'competencyIds',
            options: labels.map((label, i) => ({
              id: `o${i}`,
              label,
              recommended: i === 0,
            })),
          },
          context({ brief: COMPLETE_BRIEF }),
        );
      const matched = await ask([
        'empathy, warmth and genuineness',
        'Psychoeducation with local terminology',
      ]);
      expect(matched.modelResult).toMatchObject({ ok: true });
      const question = matched.events?.[0]?.data as any;
      expect(question.options.map((o: any) => o.value)).toEqual([
        a,
        b,
        'browse',
        'create',
      ]);
      expect(question.options[0].label).toBe('Empathy, Warmth & Genuineness');

      const refused = await ask([
        'Empathy, Warmth & Genuineness',
        'Managing resistance and ambivalence',
      ]);
      expect(refused.events).toBeUndefined();
      expect(refused.modelResult).toMatchObject({
        ok: false,
        error: 'unknown_competency',
      });
      expect(refused.modelResult.message).toContain(
        '"Managing resistance and ambivalence"',
      );
      expect(refused.modelResult.message).toContain(
        `Psychoeducation with Local Terminology (${b})`,
      );
    });

    it('leaves a question of other choices alone', async () => {
      library.usableCompetencyNames = jest.fn().mockResolvedValue(new Map());
      library.characterProfiles = jest.fn().mockResolvedValue([]);
      const outcome = await service.execute(
        'ask_trainer',
        {
          prompt: 'Which goal?',
          kind: 'singleSelect',
          options: [
            { id: 'o1', label: 'Reflect feelings', recommended: true },
            { id: 'o2', label: 'Assess risk' },
          ],
        },
        context({ brief: COMPLETE_BRIEF }),
      );
      const question = outcome.events?.[0]?.data as any;
      expect(question.field).toBeUndefined();
      expect(question.options).toHaveLength(2);
    });

    it("reads a library character's age and gender from its summary", () => {
      expect(libraryIdentity('34, female, ASHA worker, Mandya')).toEqual({
        age: 34,
        gender: 'female',
      });
      expect(libraryIdentity('Teacher in Pune')).toEqual({});
    });

    it('lists the roleplay types and lays one out for this brief (IDEA-0964)', async () => {
      const list = await service.execute(
        'list_roleplay_types',
        {},
        context({ brief: COMPLETE_BRIEF }),
      );
      expect(list.modelResult.types).toHaveLength(17);
      const one = await service.execute(
        'get_roleplay_type',
        { id: 'risk_disclosure' },
        context({
          brief: { ...COMPLETE_BRIEF, difficulty: 'EASY', lengthMinutes: 4 },
        }),
      );
      expect(one.modelResult.stateWidth).toBe(50);
      expect(one.modelResult.moments).toEqual({ min: 2, max: 3 });
      expect(
        one.modelResult.ladderForThisRoleplay.map((s: any) => s.name),
      ).toEqual([
        'Rupture',
        'Hinting',
        'Partly disclosing',
        'Fully disclosing',
        'Ready to end',
      ]);
      const unknown = await service.execute(
        'get_roleplay_type',
        { id: 'nope' },
        context({ brief: COMPLETE_BRIEF }),
      );
      expect(unknown.modelResult.ok).toBe(false);
    });

    it('refuses a pass mark question: roleplays have none (IDEA-0968)', async () => {
      for (const input of [
        { prompt: 'What pass mark?', field: 'minScore' },
        { prompt: 'What should the passing score be?' },
      ]) {
        const outcome = await service.execute(
          'ask_trainer',
          {
            kind: 'singleSelect',
            options: [
              { id: 'a', label: '60', recommended: true },
              { id: 'b', label: '70' },
            ],
            ...input,
          },
          context({ brief: COMPLETE_BRIEF }),
        );
        expect(outcome.modelResult).toMatchObject({
          ok: false,
          error: 'no_pass_mark',
        });
        expect(outcome.events ?? []).toHaveLength(0);
      }
    });

    it('gives a competency question a recommended pick, browsing and creating', async () => {
      const outcome = await service.execute(
        'ask_trainer',
        {
          prompt: 'Which competency?',
          kind: 'singleSelect',
          field: 'competencyIds',
          options: [
            { id: 'a', label: 'Empathy', value: 'comp-1' },
            { id: 'b', label: 'Active listening', value: 'comp-2' },
          ],
        },
        context({ brief: COMPLETE_BRIEF }),
      );
      const question = outcome.events?.[0]?.data as any;
      expect(
        question.options.map((o: any) => [o.value, !!o.recommended]),
      ).toEqual([
        ['comp-1', true],
        ['comp-2', false],
        ['browse', false],
        ['create', false],
      ]);
    });

    it('adds browsing and a new character to a character question the agent writes', async () => {
      const outcome = await service.execute(
        'ask_trainer',
        {
          prompt: 'Which Asha?',
          kind: 'singleSelect',
          field: 'characterId',
          options: [
            { id: 'a1', label: 'Asha (teacher)', value: 'ch-1' },
            { id: 'a2', label: 'Asha (nurse)', value: 'ch-2' },
            { id: 'n', label: 'Create a new character', value: 'new' },
          ],
        },
        context({ brief: COMPLETE_BRIEF }),
      );
      const question = outcome.events?.[0]?.data as any;
      expect(question.options.map((o: any) => o.value)).toEqual([
        'ch-1',
        'ch-2',
        'browse',
        'new',
      ]);
    });
  });

  describe('search_characters', () => {
    const kamakshi = {
      id: 'ch-9',
      name: 'Kamakshi',
      summary: '52, homemaker',
      profileText: 'Kamakshi is a homemaker in Madurai.',
      hasVoices: true,
    };

    it('looks a named character up by name and records the choice without asking again', async () => {
      library.characterProfilesByName = jest.fn().mockResolvedValue([kamakshi]);
      const ctx = context({ brief: COMPLETE_BRIEF });
      const out = await service.execute(
        'search_characters',
        { name: 'kamakshi' },
        ctx,
      );
      expect(library.characterProfilesByName).toHaveBeenCalledWith('kamakshi');
      expect(fitCheck.suggest).not.toHaveBeenCalled();
      expect(out.modelResult).toMatchObject({
        ok: true,
        recommendedId: 'ch-9',
        reason: 'The trainer asked for Kamakshi by name.',
      });
      expect(out.modelResult.next).toContain('client.characterId = "ch-9"');
      expect(out.modelResult.next).toContain(
        'do not ask again which character',
      );
      expect(out.modelResult.next).toContain('Create a new character');
      expect(ctx.session.brief.characterChoice).toMatchObject({
        searched: true,
        matches: 1,
      });
    });

    it('looks up a character the trainer named even when the agent searched by description (Ankita test, 2026-12-15)', async () => {
      library.characterProfilesByName = jest
        .fn()
        .mockImplementation(async (word: string) =>
          word === 'Kamakshi' ? [kamakshi] : [],
        );
      const ctx = context({ brief: COMPLETE_BRIEF });
      ctx.trainerWords =
        'I want a roleplay for helpline volunteers. Use Kamakshi as the client.';
      const out = await service.execute(
        'search_characters',
        { description: 'a 22-year-old engineering student' },
        ctx,
      );
      expect(fitCheck.suggest).not.toHaveBeenCalled();
      expect(out.modelResult.recommendedId).toBe('ch-9');
    });

    it('needs the trainer to confirm a named library character when they also described the client', async () => {
      library.characterProfiles = jest.fn().mockResolvedValue([kamakshi]);
      const ctx = context({ brief: COMPLETE_BRIEF });
      ctx.trainerWords =
        'Use Kamakshi as the client. She is a 22-year-old engineering student.';
      const out = await service.updateBrief(
        { client: { characterId: 'ch-9' } },
        ctx,
      );
      expect(out.modelResult.ok).toBe(true);
      expect(ctx.session.brief.characterChoice?.confirmPending).toBe(true);
      expect(characterChoiceProblem(ctx.session.brief)?.error).toBe(
        'character_not_confirmed',
      );
      ctx.session.brief.setting = 'Campus hostel room after exam results';
      ctx.session.brief.client.description =
        'A 22-year-old engineering student';
      await service.updateBrief({ client: { characterId: 'ch-9' } }, ctx, {
        fromTrainer: true,
      });
      expect(characterChoiceProblem(ctx.session.brief)).toBeNull();
      // Kept the library character: the story replaces the clashing description and setting.
      expect(ctx.session.brief.client.description).toContain('52, homemaker');
      expect(ctx.session.brief.setting).toBeUndefined();
    });

    it('turns the clash question the agent wrote without a field into the client card (prod test, 2026-12-15)', async () => {
      const ctx = context({
        brief: {
          ...COMPLETE_BRIEF,
          client: { characterId: 'ch-9', characterName: 'Kamakshi' },
          characterChoice: {
            searched: true,
            matches: 1,
            decision: 'library',
            confirmPending: true,
          },
        },
      });
      const { input, refusal } = await service.questionRefusal(
        {
          kind: 'singleSelect',
          prompt: 'Use the library Kamakshi, or create a new client?',
          options: [
            { id: 'a', label: 'Use the library Kamakshi', value: 'library' },
            {
              id: 'b',
              label: 'Create a new client who matches your description',
              value: 'new_client',
            },
          ],
        },
        ctx,
      );
      expect(refusal).toBeNull();
      expect(input.field).toBe('characterId');
      expect(input.options.map((o: any) => o.value)).toEqual(['ch-9', 'new']);
    });

    it('asks the confirmation even when the client stage is out of questions', async () => {
      const ctx = context({
        brief: {
          ...COMPLETE_BRIEF,
          client: { characterId: 'ch-9', characterName: 'Kamakshi' },
          characterChoice: {
            searched: true,
            matches: 1,
            decision: 'library',
            confirmPending: true,
          },
        },
      });
      (ctx as RoleplayInterviewToolContext).pilot = {
        asked: { client: 9 },
        competencyCardShown: true,
      };
      const { refusal } = await service.questionRefusal(
        {
          kind: 'singleSelect',
          field: 'characterId',
          prompt: 'Use Kamakshi or create a new client?',
          options: [
            { id: 'ch-9', label: 'Use Kamakshi', value: 'ch-9' },
            { id: 'new', label: 'Create a new character', value: 'new' },
          ],
        },
        ctx,
      );
      expect(refusal?.error).not.toBe('question_limit');
    });

    it('takes "Keep the library Kamakshi" in the trainer\'s words as their choice', async () => {
      library.characterProfiles = jest.fn().mockResolvedValue([kamakshi]);
      const ctx = context({
        brief: {
          ...COMPLETE_BRIEF,
          client: { characterId: 'ch-9', characterName: 'Kamakshi' },
          characterChoice: {
            searched: true,
            matches: 1,
            decision: 'library',
            confirmPending: true,
          },
        },
      });
      ctx.trainerWords = 'Use Kamakshi. She is a 22-year-old student.';
      ctx.turnWords = 'Keep the library Kamakshi';
      await service.updateBrief({ client: { characterId: 'ch-9' } }, ctx);
      expect(characterChoiceProblem(ctx.session.brief)).toBeNull();
      expect(ctx.session.brief.characterChoice?.trainerChose).toBe(true);
    });

    it('clears a goal written for the set-aside description when the library character is kept', async () => {
      library.characterProfiles = jest.fn().mockResolvedValue([
        {
          id: 'ch-9',
          name: 'Kamakshi',
          summary: '43, female, farmer, Poondi',
          profileText:
            'Kamakshi farms paddy in Poondi and worries about the failed harvest.',
          hasVoices: true,
        },
      ]);
      const ctx = context({
        brief: {
          ...COMPLETE_BRIEF,
          goal: 'Support a panicking student who fears failing exams',
          client: {
            characterId: 'ch-9',
            characterName: 'Kamakshi',
            description:
              'A 22-year-old engineering student panicking about failing her exams',
          },
          characterChoice: {
            searched: true,
            matches: 1,
            decision: 'library',
            confirmPending: true,
          },
        },
      });
      await service.updateBrief({ client: { characterId: 'ch-9' } }, ctx, {
        fromTrainer: true,
      });
      expect(ctx.session.brief.goal).toBeUndefined();
      expect(ctx.session.brief.characterChoice?.setAsideDescription).toContain(
        'engineering student',
      );
      // The agent then reaching for a new character is told why not.
      ctx.trainerWords =
        'Use Kamakshi. She is a 22-year-old student.\nKeep Kamakshi from the library';
      const out = await service.updateBrief(
        { client: { characterId: 'new' } },
        ctx,
      );
      expect(out.modelResult.ok).toBe(false);
      expect(out.modelResult.errors[0]).toContain('chose to keep Kamakshi');
    });

    it('treats a card pick of a library character over a different description as kept', async () => {
      expect(
        describesSomeoneElse(
          'Suresh Bhandari, a 22-year-old engineering student panicking before exams',
          '61, male, retired bank manager. Suresh Bhandari, 61, lives in Pune.',
          'Suresh Bhandari',
        ),
      ).toBe(true);
      expect(
        describesSomeoneElse(
          'A widow farmer grieving her husband',
          '43, female, farmer, Poondi. A widow farmer grieving her husband after the harvest failed.',
          'Kamakshi',
        ),
      ).toBe(false);
      library.characterProfiles = jest.fn().mockResolvedValue([
        {
          id: 'ch-9',
          name: 'Suresh Bhandari',
          summary: '61, male, retired bank manager',
          profileText:
            'Suresh Bhandari, 61, retired from the bank and feels lost at home.',
          hasVoices: true,
        },
      ]);
      // Straight from a search by name: no clash recorded before the card.
      const ctx = context({
        brief: {
          ...COMPLETE_BRIEF,
          goal: 'Assess and normalise exam panic',
          client: {
            description:
              'Suresh Bhandari, a 22-year-old engineering student panicking before exams',
          },
          characterChoice: { searched: true, matches: 1 },
          notes: [
            'The library Suresh does not match: use a new character for the student',
            'Keep it in English',
          ],
        },
      });
      await service.updateBrief({ client: { characterId: 'ch-9' } }, ctx, {
        fromTrainer: true,
      });
      const brief = ctx.session.brief;
      expect(brief.notes).toEqual(['Keep it in English']);
      expect(brief.client?.description).toContain(
        'as in the Character Library',
      );
      expect(brief.characterChoice?.setAsideDescription).toContain(
        'engineering student',
      );
      expect(brief.goal).toBeUndefined();
      // The agent writing the student back in is refused.
      ctx.trainerWords = 'Go ahead and show the plan.';
      const back = await service.updateBrief(
        {
          client: {
            description:
              'Suresh, a 22-year-old engineering student before exams',
          },
        },
        ctx,
      );
      expect(back.modelResult.ok).toBe(false);
      expect(ctx.session.brief.client?.description).toContain(
        'as in the Character Library',
      );
    });

    it('lets the goal question through when it was asked on a later stage card', () => {
      const asked = {
        kind: 'singleSelect',
        field: 'competencyIds',
        prompt: 'What should the learner be able to do after this roleplay?',
        options: [],
      };
      expect(
        goalQuestionWithoutField(asked, {}, 'learners').field,
      ).toBeUndefined();
      expect(
        goalQuestionWithoutField(asked, { goal: 'x' }, 'learners').field,
      ).toBe('competencyIds');
      expect(goalQuestionWithoutField(asked, {}, 'skill').field).toBe(
        'competencyIds',
      );
      expect(
        goalQuestionWithoutField(
          { ...asked, prompt: 'Which competency should this train?' },
          {},
          'learners',
        ).field,
      ).toBe('competencyIds');
    });

    it('sends back a new character that reuses a library character', async () => {
      library.characterProfilesByName = jest.fn().mockResolvedValue([
        {
          id: 'ch-s',
          name: 'Sheetal Verma',
          summary: '32, female, lawyer, Bhopal',
          profileText: '',
          hasVoices: true,
        },
      ]);
      const brief = {
        ...COMPLETE_BRIEF,
        client: { description: 'A caller angry about a delayed refund' },
        characterChoice: {
          searched: true,
          matches: 1,
          decision: 'new' as const,
          trainerChose: true,
        },
      };
      const sheet = {
        ...PLAN_INPUT.characterSheet,
        name: 'Sheetal',
        age: 32,
        gender: 'female',
      };
      const ctx = context({ brief });
      ctx.trainerWords = 'For new helpline volunteers. Create a new character';
      const out = await service.proposePlan(
        { ...PLAN_INPUT, characterSheet: sheet },
        ctx,
      );
      expect(out.modelResult.ok).toBe(false);
      expect(out.modelResult.errors[0]).toContain(
        'Sheetal Verma is from the Character Library',
      );
      // A name the trainer gave the new client is theirs.
      const named = context({
        brief: {
          ...brief,
          client: {
            description: 'Sheetal, a caller angry about a delayed refund',
          },
        },
      });
      named.trainerWords = 'The caller is Sheetal';
      const ok = await service.proposePlan(
        { ...PLAN_INPUT, characterSheet: sheet },
        named,
      );
      expect(ok.modelResult.error).not.toBe('invalid_plan');
    });

    it('records the mode only from the trainer while questions are left', async () => {
      expect(trainerNamedMode('practise staying calm with a caller')).toBe(
        false,
      );
      expect(trainerNamedMode('Make it an assessment')).toBe(true);
      expect(trainerNamedMode('use practice mode')).toBe(true);
      const ctx = context({ brief: { goal: 'x' } });
      ctx.trainerWords = 'Goal: practise staying calm with an angry caller';
      const out = await service.updateBrief(
        { mode: 'learning', lengthMinutes: 15 },
        ctx,
      );
      expect(ctx.session.brief.lengthMinutes).toBe(15);
      if (out.modelResult.ok) {
        // Stages off in this fixture: no question budget, so the default is kept.
        expect(ctx.session.brief.mode).toBe('learning');
      } else {
        expect(ctx.session.brief.mode).toBeUndefined();
      }
      const fromCard = context({ brief: { goal: 'x' } });
      await service.updateBrief({ mode: 'practice' }, fromCard, {
        fromTrainer: true,
      });
      expect(fromCard.session.brief.mode).toBe('practice');
    });

    it('matches "panic" in a goal to "panicking" in the set-aside description', () => {
      expect(
        goalNamesSetAsideClient(
          "Explore what's driving the panic",
          'Kamakshi, a 22-year-old engineering student panicking before exams',
          '43, female, farmer, Poondi. Worries about the failed harvest and her loan.',
        ),
      ).toBe(true);
    });

    it('sends back a plan for a kept library character that still describes the set-aside client', () => {
      const brief = {
        ...COMPLETE_BRIEF,
        client: {
          characterId: 'ch-9',
          characterName: 'Kamakshi',
          characterStory:
            'Kamakshi is a 43-year-old farmer in Poondi who worries about the failed harvest.',
        },
        characterChoice: {
          searched: true,
          matches: 1,
          decision: 'library' as const,
          trainerChose: true,
          setAsideDescription:
            'A 22-year-old engineering student panicking before exams',
        },
      };
      const wrong = keptCharacterPlanProblems(
        {
          characterSheet: {
            name: 'Kamakshi',
            summary:
              'You are a 22-year-old engineering student panicking before your exams.',
            hides: 'Fear of failing',
            opensUpWhen: 'Heard',
            speaks: 'Fast',
          },
          scenario: 'A college counselling room',
          openingLine: 'I cannot sleep before exams.',
        },
        brief,
      );
      expect(wrong.join(' ')).toContain('age 22');
      expect(wrong.join(' ')).toContain('exam');
      expect(
        keptCharacterPlanProblems(
          {
            characterSheet: {
              name: 'Kamakshi',
              summary:
                'You are a 43-year-old farmer worried about the failed harvest.',
              hides: 'The loan',
              opensUpWhen: 'Heard',
              speaks: 'Slowly',
            },
            scenario: 'A village health camp',
            openingLine: 'The rains did not come.',
          },
          brief,
        ),
      ).toEqual([]);
    });

    it('refuses a goal for the set-aside client once the library character is kept', async () => {
      const ctx = context({
        brief: {
          ...COMPLETE_BRIEF,
          goal: 'Help the farmer talk about the failed harvest',
          client: {
            characterId: 'ch-9',
            characterName: 'Kamakshi',
            characterStory: 'Kamakshi, 43, farmer in Poondi; failed harvest.',
          },
          characterChoice: {
            searched: true,
            matches: 1,
            decision: 'library',
            trainerChose: true,
            setAsideDescription:
              'A 22-year-old engineering student panicking before exams',
          },
        },
      });
      ctx.trainerWords = 'Go ahead and show the plan.';
      const out = await service.updateBrief(
        { goal: 'Explore what is driving her exam panic', lengthMinutes: 12 },
        ctx,
      );
      expect(out.modelResult.ok).toBe(true);
      expect(out.modelResult.notRecorded?.[0]).toContain('goal: not changed');
      expect(ctx.session.brief.goal).toBe(
        'Help the farmer talk about the failed harvest',
      );
      expect(ctx.session.brief.lengthMinutes).toBe(12);
      // The trainer asking for it in their own words is theirs to ask.
      ctx.trainerWords = 'Make it about her exam panic instead';
      const theirs = await service.updateBrief(
        { goal: 'Explore what is driving her exam panic' },
        ctx,
      );
      expect(theirs.modelResult.ok).toBe(true);
      expect(ctx.session.brief.goal).toBe(
        'Explore what is driving her exam panic',
      );
    });

    it('records the language card by id, and does not ask for the language again', async () => {
      const languages = [
        { id: 'l-1', name: 'English (US)', code: 'en-US' },
        { id: 'l-2', name: 'English (India)', code: 'en-IN' },
        { id: 'l-3', name: 'Hindi', code: 'hi-IN' },
      ];
      expect(matchLanguage(languages, 'English (India)')?.id).toBe('l-2');
      expect(matchLanguage(languages, 'en-IN')?.id).toBe('l-2');
      expect(matchLanguage(languages, 'English')).toBeUndefined();
      expect(matchLanguage(languages, 'hindi')?.id).toBe('l-3');
      library.listLanguages.mockResolvedValue(languages);
      const ctx = context({ brief: { goal: 'x' } });
      const { input, refusal } = await service.questionRefusal(
        {
          kind: 'singleSelect',
          prompt: 'Which language should the roleplay be in?',
          options: [
            {
              id: 'a',
              label: 'English (India)',
              value: 'english_india',
              recommended: true,
            },
            { id: 'b', label: 'Hindi', value: 'hindi' },
          ],
        },
        ctx,
      );
      expect(refusal?.error).not.toBe('already_answered');
      expect(input.field).toBe('languageIds');
      expect(input.options.map((o: { value: string }) => o.value)).toEqual([
        'l-2',
        'l-3',
      ]);
      const held = context({
        brief: {
          goal: 'x',
          languages: [
            { languageId: 'l-2', label: 'English (India)', code: 'en-IN' },
          ],
        },
      });
      const again = await service.questionRefusal(
        {
          kind: 'singleSelect',
          field: 'languageIds',
          prompt: 'Which language?',
          options: [{ id: 'a', label: 'English (India)', value: 'l-2' }],
        },
        held,
      );
      expect(again.refusal?.error).toBe('already_answered');
    });

    it('reads a stated length and difficulty, and does not ask for them again', async () => {
      expect(
        statedBasics(
          'I want a 10 minute roleplay for helpline volunteers, medium difficulty, in English.',
        ),
      ).toEqual({ lengthMinutes: 10, difficulty: 'medium' });
      expect(statedBasics('Make it 15 mins, difficulty: hard')).toEqual({
        lengthMinutes: 15,
        difficulty: 'hard',
      });
      expect(statedBasics('A widow who is struggling to cope')).toEqual({});
      const ctx = context({ brief: { ...COMPLETE_BRIEF, lengthMinutes: 10 } });
      const { refusal } = await service.questionRefusal(
        {
          kind: 'singleSelect',
          field: 'lengthMinutes',
          prompt: 'How long should it be?',
          options: [{ id: '5', label: '5', value: '5' }],
        },
        ctx,
      );
      expect(refusal?.error).toBe('already_answered');
    });

    it('keeps a goal that fits the library story', () => {
      expect(
        goalNamesSetAsideClient(
          'Help the caller feel heard and agree one next step',
          'A 22-year-old engineering student panicking about failing her exams',
          '43, farmer, failed harvest',
        ),
      ).toBe(false);
      expect(
        goalNamesSetAsideClient(
          'Support a panicking student who fears failing exams',
          'A 22-year-old engineering student panicking about failing her exams',
          '43, farmer, failed harvest',
        ),
      ).toBe(true);
    });

    it('drops notes about the library character when the trainer picks a new one', async () => {
      const ctx = context({
        brief: {
          ...COMPLETE_BRIEF,
          notes: [
            'Kamakshi exists in the library: will use that character unless the trainer asks for a new one',
            'Keep it gentle',
          ],
          client: { characterId: 'ch-9', characterName: 'Kamakshi' },
          characterChoice: {
            searched: true,
            matches: 1,
            decision: 'library',
            confirmPending: true,
          },
        },
      });
      await service.updateBrief({ client: { characterId: 'new' } }, ctx, {
        fromTrainer: true,
      });
      expect(ctx.session.brief.notes).toEqual(['Keep it gentle']);
      expect(ctx.session.brief.characterChoice?.decision).toBe('new');
    });

    it('records a library character the agent saved by name instead of id', async () => {
      library.characterProfiles = jest
        .fn()
        .mockImplementation(async (ids: string[]) =>
          ids[0] === 'ch-9' ? [kamakshi] : [],
        );
      library.characterProfilesByName = jest.fn().mockResolvedValue([kamakshi]);
      const ctx = context({ brief: COMPLETE_BRIEF });
      ctx.trainerWords = 'Use Kamakshi for this one.';
      const out = await service.updateBrief(
        { client: { characterId: 'Kamakshi' } },
        ctx,
      );
      expect(out.modelResult.ok).toBe(true);
      expect(ctx.session.brief.client.characterId).toBe('ch-9');
    });

    it('records a named library character without a question when the trainer only named them', async () => {
      library.characterProfiles = jest.fn().mockResolvedValue([kamakshi]);
      const ctx = context({ brief: COMPLETE_BRIEF });
      ctx.trainerWords = 'Use Kamakshi for this one.';
      await service.updateBrief({ client: { characterId: 'ch-9' } }, ctx);
      expect(characterChoiceProblem(ctx.session.brief)).toBeNull();
    });

    it('refuses to ask the client question again once the trainer answered it', async () => {
      const ctx = context({
        brief: {
          ...COMPLETE_BRIEF,
          client: { characterId: 'ch-9', characterName: 'Kamakshi' },
          characterChoice: {
            searched: true,
            matches: 1,
            decision: 'library',
            trainerChose: true,
          },
        },
      });
      ctx.turnWords = 'English (India)';
      const { refusal } = await service.questionRefusal(
        {
          kind: 'singleSelect',
          field: 'characterId',
          prompt: 'Use Kamakshi or create a new client?',
          options: [],
        },
        ctx,
      );
      expect(refusal?.error).toBe('already_answered');
      expect(refusal?.message).toContain('follow the story');
      ctx.turnWords = 'Actually, use a different character please';
      const again = await service.questionRefusal(
        {
          kind: 'singleSelect',
          field: 'characterId',
          prompt: 'Which character?',
          options: [],
        },
        ctx,
      );
      expect(again.refusal?.error).not.toBe('already_answered');
    });

    it('shows a card from code when several characters match the name', async () => {
      library.characterProfilesByName = jest.fn().mockResolvedValue([
        { ...kamakshi, id: 'ch-9', name: 'Kamakshi R' },
        { ...kamakshi, id: 'ch-10', name: 'Kamakshi S' },
      ]);
      const out = await service.execute(
        'search_characters',
        { name: 'Kamakshi' },
        context({ brief: COMPLETE_BRIEF }),
      );
      expect(out.modelResult.characters).toHaveLength(2);
      const card = out.events?.[0]?.data as any;
      expect(card.prompt).toBe('Which Kamakshi should play the client?');
      expect(card.options.map((o: any) => o.value)).toEqual([
        'ch-9',
        'ch-10',
        'browse',
        'new',
      ]);
      expect(out.endTurn).toBe(true);
    });

    it('holds the card back until a staged interview reaches the client', async () => {
      library.characterProfilesByName = jest.fn().mockResolvedValue([
        { ...kamakshi, id: 'ch-9', name: 'Kamakshi R' },
        { ...kamakshi, id: 'ch-10', name: 'Kamakshi S' },
      ]);
      const early = {
        ...context({ brief: { learners: { who: 'Volunteers' } } }),
        pilot: { asked: {} },
      };
      const out = await service.execute(
        'search_characters',
        { name: 'Kamakshi' },
        early,
      );
      expect(out.events ?? []).toHaveLength(0);
      expect(out.endTurn).toBeFalsy();
      expect(String(out.modelResult.next)).toContain('Do not ask which yet');
    });

    it('says plainly when no library character has that name', async () => {
      library.characterProfilesByName = jest.fn().mockResolvedValue([]);
      const out = await service.execute(
        'search_characters',
        { name: 'Zed' },
        context({ brief: COMPLETE_BRIEF }),
      );
      expect(out.modelResult.characters).toEqual([]);
      expect(out.modelResult.next).toContain('No character named "Zed"');
      expect(out.summary).toBe('No library character named "Zed"');
    });

    it('builds a structured brief for the fit check', async () => {
      fitCheck.suggest.mockResolvedValue({
        characters: [
          {
            id: 'ch-1',
            name: 'Asha',
            summary: '34',
            profileText: 'p',
            hasVoices: true,
          },
        ],
        recommendedId: 'ch-1',
        reason: 'fits',
        searchFailed: false,
      });
      const ctx = context({ brief: COMPLETE_BRIEF });
      const out = await service.execute(
        'search_characters',
        { description: 'a tired student' },
        ctx,
      );
      expect(out.modelResult.recommendedId).toBe('ch-1');
      const [brief, scope] = fitCheck.suggest.mock.calls[0];
      expect(brief.character.personaBrief).toBe('a tired student');
      expect(brief.mode).toBe('practice');
      expect(scope).toEqual(
        expect.objectContaining({
          sessionId: 's-1',
          tenantId: 't-1',
          competencyIds: ['11111111-1111-4111-8111-111111111111'],
        }),
      );
    });

    it('never fails the turn when the search throws', async () => {
      fitCheck.suggest.mockRejectedValue(new Error('boom'));
      const out = await service.execute(
        'search_characters',
        { description: 'x' },
        context(),
      );
      expect(out.modelResult.ok).toBe(true);
      expect(out.modelResult.searchFailed).toBe(true);
    });

    it('after a failed search the plan waits for the trainer to choose the client (Ankita, 2026-12-15)', async () => {
      fitCheck.suggest.mockRejectedValue(new Error('ally-ai down'));
      const brief = { ...COMPLETE_BRIEF, client: { description: 'A widow' } };
      const ctx = context({ brief });
      const search = await service.execute(
        'search_characters',
        { description: 'A widow' },
        ctx,
      );
      expect(search.modelResult.message).toContain(
        'Browse the Character Library',
      );
      expect(ctx.session.brief.characterChoice).toMatchObject({
        searched: true,
        searchFailed: true,
      });
      expect(characterChoiceProblem(ctx.session.brief)?.error).toBe(
        'character_not_chosen',
      );
      ctx.session.brief.characterChoice.decision = 'new';
      expect(characterChoiceProblem(ctx.session.brief)).toBeNull();
    });
  });

  it('returns every competency when a search matches none, so the model never sees an empty library', async () => {
    library.listCompetencies = jest
      .fn()
      .mockImplementation(async (query?: string) =>
        query
          ? []
          : [
              {
                id: '11111111-1111-4111-8111-111111111111',
                name: 'Assessment of Harm & Response Planning',
              },
            ],
      );
    const out = await service.execute(
      'list_competencies',
      { query: 'risk assessment' },
      context(),
    );
    expect(out.modelResult.competencies).toHaveLength(1);
    expect(out.modelResult.note).toMatch(/Nothing is named "risk assessment"/);
  });

  it('answers a non-id competency with a clear miss, not a database error', async () => {
    const out = await service.execute(
      'get_competency_behaviours',
      { competencyId: 'risk_assessment_placeholder' },
      context(),
    );
    expect(out.modelResult).toMatchObject({
      ok: false,
      error: 'unknown_competency',
    });
    expect(library.competencyNames).not.toHaveBeenCalledWith([
      'risk_assessment_placeholder',
    ]);
  });

  describe('a library character needs the trainer (Ankita, 2026-12-15)', () => {
    it('refuses a character the agent picked on its own, and records one the trainer named', async () => {
      const unchosen = context({ brief: {} });
      unchosen.trainerWords = 'a widow in her sixties who calls at night';
      const refused = await service.execute(
        'update_brief',
        { client: { characterId: 'ch-1' } },
        unchosen,
      );
      expect(refused.modelResult.ok).toBe(false);
      expect(JSON.stringify(refused.modelResult)).toMatch(
        /Asha is not recorded because the trainer has not chosen them/,
      );
      expect(unchosen.session.brief.client?.characterId).toBeUndefined();

      const named = context({ brief: {} });
      named.trainerWords = 'Use Asha for this one';
      const recorded = await service.execute(
        'update_brief',
        { client: { characterId: 'ch-1' } },
        named,
      );
      expect(recorded.modelResult.ok).toBe(true);
    });

    it('records a character picked on the card', async () => {
      const ctx = context({ brief: {} });
      ctx.trainerWords = 'a widow in her sixties';
      const out = await service.updateBrief(
        { client: { characterId: 'ch-1' } },
        ctx,
        { fromTrainer: true },
      );
      expect(out.modelResult.ok).toBe(true);
    });
  });
});
