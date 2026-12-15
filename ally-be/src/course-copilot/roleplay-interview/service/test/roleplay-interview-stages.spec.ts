import {
  COMPETENCY_CARD_NEEDED,
  competencyCardShown,
  countStageQuestions,
  fieldStageRefusal,
  planRefusal,
  renderRoleplayPilotStage,
  resolveRoleplayPilotStage,
  ROLEPLAY_PILOT_MAX_QUESTIONS,
  roleplayQuestionRefusal,
} from '../../util/roleplay-pilot-stages.util';
import {
  roleplayPilotPosition,
  RoleplayInterviewToolsService,
} from '../roleplay-interview-tools.service';
import { COMPLETE_BRIEF } from './roleplay-interview-fixtures';

const at = (
  brief: any,
  opts: Partial<Parameters<typeof resolveRoleplayPilotStage>[1]> = {},
) =>
  resolveRoleplayPilotStage(brief, {
    clientChosen: true,
    hasPlan: false,
    asked: {},
    ...opts,
  });

describe('resolveRoleplayPilotStage', () => {
  it('walks learners → skill → client → practice → plan as the brief fills', () => {
    expect(at({}).stage.id).toBe('learners');
    expect(at({}).missing).toEqual([
      'who the learners are',
      'what the learner should be able to do',
    ]);
    const learners = {
      learners: COMPLETE_BRIEF.learners,
      goal: COMPLETE_BRIEF.goal,
    };
    expect(at(learners).stage.id).toBe('skill');
    const skill = {
      ...learners,
      competencyIds: COMPLETE_BRIEF.competencyIds,
      competencyNames: COMPLETE_BRIEF.competencyNames,
      mode: 'practice',
    };
    expect(at(skill).stage.id).toBe('client');
    expect(at(COMPLETE_BRIEF).stage.id).toBe('practice');
    expect(at(COMPLETE_BRIEF, { hasPlan: true }).stage.id).toBe('plan');
  });

  it('counts a competency only once the library has named it', () => {
    const brief = {
      ...COMPLETE_BRIEF,
      competencyNames: [],
    };
    expect(at(brief).stage.id).toBe('skill');
  });

  it('after the trainer chose a new character, asks the agent to write it, not to ask again', () => {
    const brief = {
      ...COMPLETE_BRIEF,
      client: {},
      characterChoice: { searched: true, matches: 0, decision: 'new' },
    };
    const position = at(brief);
    expect(position.stage.id).toBe('client');
    expect(position.missing.join(' ')).toContain(
      'do not ask about the character again',
    );
  });

  it('holds the client stage until the Character Library rule is met', () => {
    const position = at(COMPLETE_BRIEF, { clientChosen: false });
    expect(position.stage.id).toBe('client');
    expect(position.missing[0]).toMatch(/Character Library searched/);
  });

  it('goes back to an earlier stage when an answer there is cleared, even with a plan', () => {
    const brief = { ...COMPLETE_BRIEF, goal: '' };
    expect(at(brief, { hasPlan: true }).stage.id).toBe('learners');
  });

  it('caps questions per stage and across the interview', () => {
    expect(at({}, { asked: { learners: 1 } }).questionsLeft).toBe(1);
    expect(at({}, { asked: { learners: 2 } }).questionsLeft).toBe(0);
    const nearlyAll = at(COMPLETE_BRIEF, {
      asked: { learners: 2, skill: 2, client: 2, practice: 1 },
    });
    expect(nearlyAll.questionsLeft).toBe(ROLEPLAY_PILOT_MAX_QUESTIONS - 7);
    expect(
      at(COMPLETE_BRIEF, { hasPlan: true, asked: { learners: 9 } })
        .questionsLeft,
    ).toBe(Infinity);
  });
});

// Ankita, 2026-12-11: the agent settled the competency itself, so the trainer never saw the card
// and could not pick more than one.
describe('the competency card is always shown', () => {
  const skillDone = {
    learners: COMPLETE_BRIEF.learners,
    goal: COMPLETE_BRIEF.goal,
    competencyIds: COMPLETE_BRIEF.competencyIds,
    competencyNames: COMPLETE_BRIEF.competencyNames,
  };

  it('holds the skill stage open until the trainer has seen the card', () => {
    const held = at(skillDone, { competencyCardShown: false });
    expect(held.stage.id).toBe('skill');
    expect(held.missing).toEqual([COMPETENCY_CARD_NEEDED]);
    expect(fieldStageRefusal(held, 'mode')).toMatch(/Not asked/);
    expect(fieldStageRefusal(held, 'competencyIds')).toBeNull();
    expect(at(skillDone, { competencyCardShown: true }).stage.id).toBe(
      'client',
    );
    // Not enforced when unknown (stages off, older callers).
    expect(at(skillDone).stage.id).toBe('client');
  });

  it('never holds a stage that has no questions left', () => {
    expect(
      at(skillDone, { competencyCardShown: false, asked: { skill: 2 } }).stage
        .id,
    ).toBe('client');
    expect(
      at(skillDone, {
        competencyCardShown: false,
        asked: { learners: 2, client: 2, practice: 4 },
      }).stage.id,
    ).not.toBe('skill');
  });

  it('reads from history whether the card was shown', () => {
    expect(
      competencyCardShown([
        { metadata: { questions: [{ field: 'mode' }] } },
        { metadata: null },
      ]),
    ).toBe(false);
    expect(
      competencyCardShown([
        { metadata: { questions: [{ field: 'competencyIds' }] } },
      ]),
    ).toBe(true);
  });
});

describe('roleplayQuestionRefusal and the stage block', () => {
  it('refuses only when the stage is out of questions, and says to use defaults', () => {
    expect(roleplayQuestionRefusal(at({}))).toBeNull();
    const refusal = roleplayQuestionRefusal(at({}, { asked: { learners: 2 } }));
    expect(refusal).toMatch(/2-question limit for "Learners and goal"/);
    expect(refusal).toMatch(/defaults/);
    expect(refusal).not.toMatch(/propose_plan/);
    // Out of questions where the plan can be proposed: the way forward is the plan.
    const practice = at(COMPLETE_BRIEF, {
      asked: { learners: 2, skill: 2, client: 2, practice: 4 },
    });
    expect(roleplayQuestionRefusal(practice)).toMatch(
      /propose the plan with propose_plan/,
    );
    expect(renderRoleplayPilotStage(practice)).toContain(
      'No questions left: fill any gap with a sensible default (update_brief) and name it in your reply, then propose the plan.',
    );
  });

  it('tells the agent the stage, what is missing and that the plan is not open yet', () => {
    const block = renderRoleplayPilotStage(at({}));
    expect(block).toContain(
      '<roleplay_stage id="learners" step="1 of 5" questions_left="2">',
    );
    expect(block).toContain(
      'Still needed before the next stage: who the learners are',
    );
    expect(block).toContain('propose_plan is not available yet');
    expect(
      renderRoleplayPilotStage(at(COMPLETE_BRIEF, { hasPlan: true })),
    ).toContain('questions_left="any"');
  });
});

describe('countStageQuestions', () => {
  it('counts tagged question cards per stage and ignores untagged ones', () => {
    expect(
      countStageQuestions([
        {
          metadata: { questions: [{ stage: 'learners' }, { stage: 'skill' }] },
        },
        { metadata: { questions: [{ stage: 'learners' }, { id: 'old' }] } },
        { metadata: null },
        { metadata: { questions: [{ stage: 'nonsense' }] } },
      ]),
    ).toEqual({ learners: 2, skill: 1 });
  });
});

describe('RoleplayInterviewToolsService with stages', () => {
  const service = new RoleplayInterviewToolsService(
    { update: jest.fn() } as any,
    {} as any,
    {} as any,
    {} as any,
  );
  const context = (
    brief: any,
    asked: Record<string, number> = {},
    plan: any = null,
  ) =>
    ({
      session: {
        id: 's1',
        brief,
        plan,
        planVersion: plan ? 1 : 0,
        status: 'INTERVIEWING',
      },
      userId: 1,
      changes: { briefFields: new Set(), planVersion: null },
      pilot: { asked },
    }) as any;
  const ask = {
    prompt: 'Who are the learners?',
    kind: 'freeText',
    message: 'Quick one.',
  };

  it('leaves propose_plan off the belt until the stage allows a plan', () => {
    const names = (ctx: any) =>
      service
        .getToolDefinitions(roleplayPilotPosition(ctx))
        .map((tool) => tool.name);
    expect(names(context({}))).not.toContain('propose_plan');
    expect(names(context(COMPLETE_BRIEF))).toContain('propose_plan');
    // Stages off: the belt is as before.
    expect(service.getToolDefinitions().map((tool) => tool.name)).toContain(
      'propose_plan',
    );
  });

  it('tags a question with its stage and counts it', async () => {
    const ctx = context({});
    const out = await service.execute('ask_trainer', ask, ctx);
    expect(out.modelResult.ok).toBe(true);
    expect(out.events?.[0].data.stage).toBe('learners');
    expect(ctx.pilot.asked).toEqual({ learners: 1 });
  });

  it('refuses a question once the stage is out of them', async () => {
    const ctx = context({}, { learners: 2 });
    const out = await service.execute('ask_trainer', ask, ctx);
    expect(out.modelResult).toMatchObject({
      ok: false,
      error: 'question_limit',
    });
    expect(out.events).toBeUndefined();
  });

  it('refuses propose_plan while an earlier stage is open', async () => {
    const out = await service.execute(
      'propose_plan',
      {},
      context({ learners: COMPLETE_BRIEF.learners, goal: COMPLETE_BRIEF.goal }),
    );
    expect(out.modelResult).toMatchObject({
      ok: false,
      error: 'stage_not_ready',
    });
    expect(out.modelResult.message).toMatch(/at "Competency"/);
  });

  it('asks without limits when stages are off', async () => {
    const ctx = { ...context({}, { learners: 5 }), pilot: undefined };
    const out = await service.execute('ask_trainer', ask, ctx);
    expect(out.modelResult.ok).toBe(true);
    expect(out.events?.[0].data.stage).toBeUndefined();
  });
});

describe('practice gate and stage-matched cards', () => {
  const practiceReady = { ...COMPLETE_BRIEF, minScore: 60 };

  it('keeps the plan back until difficulty and language are recorded (no pass mark)', () => {
    const position = at({ ...COMPLETE_BRIEF, languages: undefined });
    expect(position.stage.id).toBe('practice');
    expect(position.missing).toEqual(['the language']);
    expect(planRefusal(position)).toMatch(/record the language first/);
    expect(planRefusal(at(COMPLETE_BRIEF))).toBeNull();
    expect(planRefusal(at(practiceReady))).toBeNull();
    expect(planRefusal(at({}))).toMatch(/Learners and goal/);
  });

  it('refuses a card for a later stage, allows the current and earlier ones', () => {
    const atClient = at({
      learners: COMPLETE_BRIEF.learners,
      goal: COMPLETE_BRIEF.goal,
      competencyIds: COMPLETE_BRIEF.competencyIds,
      competencyNames: COMPLETE_BRIEF.competencyNames,
      mode: 'practice',
    });
    expect(atClient.stage.id).toBe('client');
    expect(fieldStageRefusal(atClient, 'languageIds')).toMatch(
      /languageIds belongs to "Mode, difficulty, duration and languages"/,
    );
    expect(fieldStageRefusal(atClient, 'characterId')).toBeNull();
    // Mode now comes after the character (Ankita's order).
    expect(fieldStageRefusal(atClient, 'mode')).toMatch(/belongs to/);
    expect(fieldStageRefusal(atClient, undefined)).toBeNull();
  });

  it('the tools service refuses an out-of-stage card and an early plan', async () => {
    const service = new RoleplayInterviewToolsService(
      { update: jest.fn() } as any,
      {} as any,
      {} as any,
      {} as any,
    );
    const ctx = {
      session: {
        id: 's1',
        brief: {},
        plan: null,
        planVersion: 0,
        status: 'INTERVIEWING',
      },
      userId: 1,
      changes: { briefFields: new Set(), planVersion: null },
      pilot: { asked: {} },
    } as any;
    const card = await service.execute(
      'ask_trainer',
      {
        prompt: 'Which language?',
        kind: 'singleSelect',
        field: 'languageIds',
        message: 'Hi.',
      },
      ctx,
    );
    expect(card.modelResult).toMatchObject({
      ok: false,
      error: 'question_out_of_stage',
    });
    // The turn checks a question the same way before the trainer sees it, without counting it:
    // a refused question used to go out as bare text with no card (Ankita, 2026-12-11).
    const checked = await service.questionRefusal(
      { prompt: 'Which language?', kind: 'singleSelect', field: 'languageIds' },
      ctx,
    );
    expect(checked.refusal?.error).toBe('question_out_of_stage');
    expect(ctx.pilot.asked).toEqual({});
    ctx.session.brief = { ...COMPLETE_BRIEF, languages: undefined };
    const plan = await service.execute('propose_plan', {}, ctx);
    expect(plan.modelResult).toMatchObject({
      ok: false,
      error: 'stage_not_ready',
    });
    expect(plan.modelResult.message).toMatch(/pass mark/);
  });
});
