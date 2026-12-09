import { ForbiddenException } from '@nestjs/common';
import {
  readComposerPlan,
  simpleRule,
  whatIDid,
  type ActionResult,
  type ComposerPlanContext,
} from '../front-door/composer-agent.rules';
import { ComposerAgentService } from '../front-door/composer-agent.service';
import type {
  ComposerAgentStorePort,
  ComposerTurnRow,
} from '../front-door/composer-agent.store';

// Chunk 10f: the composer agent. Every composer message comes here; the model proposes, code
// keeps only what it can carry out and does it through the Hub's own services.

const IDEA = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const Q = '33333333-3333-4333-8333-333333333333';
const OLD_Q = '44444444-4444-4444-8444-444444444444';
const NEW_IDEA = '55555555-5555-4555-8555-555555555555';

const ctx = (o: Partial<ComposerPlanContext> = {}): ComposerPlanContext => ({
  questionId: Q,
  ideaId: IDEA,
  answeredIds: new Set([OLD_Q]),
  otherIdeaIds: new Set([OTHER]),
  peopleIds: new Set([7]),
  hasPrevious: false,
  ...o,
});
const plan = (actions: unknown[], reply = '') =>
  JSON.stringify({ actions, reply });

describe('composer agent rules', () => {
  it('the simple rule: a waiting question means answer, otherwise a new idea', () => {
    expect(simpleRule({ questionId: Q }, 'Trainers')).toEqual([
      { kind: 'answer', target: Q, text: 'Trainers' },
    ]);
    expect(simpleRule({ questionId: null }, 'Dark mode')).toEqual([
      { kind: 'new_idea', target: '', text: 'Dark mode' },
    ]);
  });

  it('keeps only targets code sent, and falls back to the rule when nothing is left', () => {
    const out = readComposerPlan(
      plan([
        { kind: 'correction', target: 'made-up', text: 'x' },
        { kind: 'same_as', target: 'made-up' },
        { kind: 'pass', target: 99 },
        { kind: 'poem' },
      ]),
      ctx(),
      'Trainers',
    );
    expect(out.fromModel).toBe(false);
    expect(out.actions).toEqual([
      { kind: 'answer', target: Q, text: 'Trainers' },
    ]);
    expect(readComposerPlan('not json', ctx(), 'hi').fromModel).toBe(false);
  });

  it('one action on the open question, undo first, at most three', () => {
    const out = readComposerPlan(
      plan([
        { kind: 'answer', text: 'Trainers' },
        { kind: 'skip' },
        { kind: 'new_idea', text: 'Dark mode' },
        { kind: 'new_idea', text: 'Exports' },
        { kind: 'undo_previous' },
      ]),
      ctx({ hasPrevious: true }),
      'm',
    );
    expect(out.actions.map((a) => a.kind)).toEqual([
      'undo_previous',
      'answer',
      'new_idea',
    ]);
    expect(out.actions[1].target).toBe(Q);
  });

  it('answering needs an open question; linking needs an idea in view', () => {
    const out = readComposerPlan(
      plan([
        { kind: 'answer', text: 'x' },
        { kind: 'same_as', target: OTHER },
      ]),
      ctx({ questionId: null, ideaId: null }),
      'Dark mode',
    );
    expect(out.actions).toEqual([
      { kind: 'new_idea', target: '', text: 'Dark mode' },
    ]);
  });

  it('names what it did in one line when the model said nothing', () => {
    const r = (o: Partial<ActionResult>): ActionResult => ({
      kind: 'answer',
      target: '',
      text: '',
      status: 'done',
      undoable: false,
      ...o,
    });
    expect(whatIDid([r({ kind: 'new_idea', title: 'Dark mode' })])).toBe(
      "Started 'Dark mode' as its own idea.",
    );
    expect(whatIDid([r({}), r({ kind: 'new_idea', title: 'Dark mode' })])).toBe(
      "Saved your answer, and started 'Dark mode' as its own idea.",
    );
    expect(whatIDid([r({ kind: 'same_as', title: 'Openrouter' })])).toBe(
      "Linked this to 'Openrouter'.",
    );
    expect(whatIDid([r({})])).toBe('');
  });
});

// ── The service ────────────────────────────────────────────────────────────────

class MemoryStore implements ComposerAgentStorePort {
  on = true;
  turns: ComposerTurnRow[] = [];
  async composerAgentOn() {
    return this.on;
  }
  async agentCallsSince() {
    return 0;
  }
  async insertTurn(row: Omit<ComposerTurnRow, 'id' | 'createdAt'>) {
    const id = `t${this.turns.length + 1}`;
    this.turns.push({
      ...row,
      actions: JSON.parse(JSON.stringify(row.actions)),
      id,
      createdAt: new Date(),
    });
    return id;
  }
  async turn(id: string) {
    return this.turns.find((t) => t.id === id) ?? null;
  }
  async setActions(id: string, actions: ActionResult[]) {
    this.turns.find((t) => t.id === id)!.actions = actions;
  }
  async previousTurn(_u: number, ideaId: string | null) {
    return (
      [...this.turns].reverse().find((t) => !ideaId || t.ideaId === ideaId) ??
      null
    );
  }
  async turnsForIdea(_u: number, ideaId: string) {
    return this.turns.filter((t) => t.ideaId === ideaId);
  }
  async otherIdeas() {
    return [{ id: OTHER, title: 'Integrate openrouter', words: 'More models' }];
  }
}

function setup(
  opts: { modelSays?: string; hub?: boolean; current?: boolean } = {},
) {
  const store = new MemoryStore();
  const calls: string[] = [];
  const frontDoor = {
    idea: jest.fn(async (id: string) => ({
      id,
      title: id === OTHER ? 'Integrate openrouter' : 'Quiz score exports',
      words: 'Trainers screenshot scores',
    })),
    archiveCapture: jest.fn(async (id: string) => {
      calls.push(`archive:${id}`);
      return true;
    }),
  };
  const captures = {
    capture: jest.fn(async (_u: number, i: { words: string }) => {
      calls.push(`capture:${i.words}`);
      return {
        idea: { id: NEW_IDEA, title: 'Dark mode' },
        understood: {},
        similar: [],
      };
    }),
    link: jest.fn(async (_u: number, a: string, b: string) => {
      calls.push(`link:${a}->${b}`);
    }),
    unlink: jest.fn(async (_u: number, a: string, b: string) => {
      calls.push(`unlink:${a}->${b}`);
    }),
    keepAsNote: jest.fn(async (_u: number, id: string) => {
      calls.push(`keepAsNote:${id}`);
    }),
  };
  const interviews = {
    view: jest.fn(async () => ({
      current: opts.current === false ? null : { id: Q, text: 'Who benefits?' },
      history: [
        {
          id: OLD_Q,
          text: 'What do funders need?',
          status: 'answered',
          answer: 'Scores',
        },
      ],
      research: [{ text: '14 tickets', sourceLabel: 'support' }],
    })),
    answer: jest.fn(async (_u: number, _i: string, q: string, w: string) => {
      calls.push(`answer:${q}:${w}`);
    }),
    notSure: jest.fn(async (_u: number, _i: string, q: string) => {
      calls.push(`notSure:${q}`);
    }),
    skip: jest.fn(async (_u: number, _i: string, q: string) => {
      calls.push(`skip:${q}`);
    }),
    correct: jest.fn(async (_u: number, _i: string, q: string, w: string) => {
      calls.push(`correct:${q}:${w}`);
    }),
  };
  const needsYou = {
    people: jest.fn(async () => ({ people: [{ userId: 7, name: 'Priya' }] })),
    pass: jest.fn(async (_u: number, q: string, to: number) => {
      calls.push(`pass:${q}:${to}`);
    }),
  };
  const toggles = { hasToggle: jest.fn(async () => opts.hub !== false) };
  const prompts = { getPromptByCode: jest.fn(async () => '{{words}}') };
  const completion = {
    complete: jest.fn(async () => ({
      text: opts.modelSays ?? plan([]),
      model: 'gpt-4o-mini',
    })),
  };
  const service = new ComposerAgentService(
    store,
    frontDoor as never,
    captures as never,
    interviews as never,
    needsYou as never,
    toggles as never,
    prompts as never,
    completion as never,
  );
  return { service, store, calls, completion };
}

describe('ComposerAgentService', () => {
  it.each([
    [
      'answer',
      [{ kind: 'answer', text: 'Ally team' }],
      [`answer:${Q}:Ally team`],
    ],
    [
      'new idea',
      [{ kind: 'new_idea', text: 'Dark mode' }],
      ['capture:Dark mode'],
    ],
    ['question back', [{ kind: 'question_back' }], []],
    [
      'correction',
      [{ kind: 'correction', target: OLD_Q, text: 'Completion rates' }],
      [`correct:${OLD_Q}:Completion rates`],
    ],
    ['pass', [{ kind: 'pass', target: '7' }], [`pass:${Q}:7`]],
    ['not sure', [{ kind: 'not_sure' }], [`notSure:${Q}`]],
    ['skip', [{ kind: 'skip' }], [`skip:${Q}`]],
    [
      'same as',
      [{ kind: 'same_as', target: OTHER }],
      [`link:${IDEA}->${OTHER}`],
    ],
  ])('%s goes to the right Hub service', async (_n, actions, expected) => {
    const { service, calls } = setup({ modelSays: plan(actions, 'ok') });
    const out = await service.send(1, { ideaId: IDEA, words: 'msg' });
    expect(calls).toEqual(expected);
    expect(out.turn.mode).toBe('agent');
  });

  it('a mixed message is two actions, and the reply says what it did', async () => {
    const { service, calls } = setup({
      modelSays: plan([
        { kind: 'answer', text: 'Trainers' },
        { kind: 'new_idea', text: 'We need dark mode' },
      ]),
    });
    const out = await service.send(1, {
      ideaId: IDEA,
      words: 'Trainers. Also we need dark mode.',
    });
    expect(calls).toEqual([
      `answer:${Q}:Trainers`,
      'capture:We need dark mode',
    ]);
    expect(out.turn.actions.map((a) => a.kind)).toEqual(['answer', 'new_idea']);
    expect(out.turn.reply).toBe(
      "Saved your answer, and started 'Dark mode' as its own idea.",
    );
    expect(out.captures).toHaveLength(1);
  });

  it('Undo puts away a created idea and removes a link', async () => {
    const { service, calls } = setup({
      modelSays: plan([
        { kind: 'new_idea', text: 'Dark mode' },
        { kind: 'same_as', target: OTHER },
      ]),
    });
    const out = await service.send(1, { ideaId: IDEA, words: 'm' });
    calls.length = 0;
    await service.undo(1, out.turn.id, 0);
    const after = await service.undo(1, out.turn.id, 1);
    expect(calls).toEqual([
      `keepAsNote:${NEW_IDEA}`,
      `archive:${NEW_IDEA}`,
      `unlink:${IDEA}->${OTHER}`,
    ]);
    expect(after.turn.actions.every((a) => a.undone)).toBe(true);
    await expect(service.undo(2, out.turn.id, 0)).rejects.toThrow();
  });

  it('"no, that was a new idea" undoes the previous action and redoes it', async () => {
    const first = setup({ modelSays: plan([{ kind: 'new_idea', text: 'x' }]) });
    await first.service.send(1, { ideaId: IDEA, words: 'x' });
    first.calls.length = 0;
    first.completion.complete.mockResolvedValueOnce({
      text: plan([{ kind: 'undo_previous' }, { kind: 'answer', text: 'x' }]),
      model: 'gpt-4o-mini',
    } as never);
    await first.service.send(1, {
      ideaId: IDEA,
      words: 'no, that was my answer',
    });
    expect(first.calls).toEqual([
      `keepAsNote:${NEW_IDEA}`,
      `archive:${NEW_IDEA}`,
      `answer:${Q}:x`,
    ]);
  });

  it('with the setting off, the simple rule applies and no model is called', async () => {
    const { service, store, calls, completion } = setup();
    store.on = false;
    const a = await service.send(1, { ideaId: IDEA, words: 'Trainers' });
    expect(calls).toEqual([`answer:${Q}:Trainers`]);
    expect(a.turn.mode).toBe('rule');
    calls.length = 0;
    await service.send(1, { words: 'Dark mode' });
    expect(calls).toEqual(['capture:Dark mode']);
    expect(completion.complete).not.toHaveBeenCalled();
  });

  it('an unreadable or failed model answer falls back to the simple rule', async () => {
    const { service, calls, completion } = setup({ modelSays: 'nope' });
    const a = await service.send(1, { ideaId: IDEA, words: 'Trainers' });
    expect(calls).toEqual([`answer:${Q}:Trainers`]);
    expect(a.turn.mode).toBe('rule');
    completion.complete.mockRejectedValueOnce(new Error('down'));
    calls.length = 0;
    await service.send(1, { ideaId: IDEA, words: 'Again' });
    expect(calls).toEqual([`answer:${Q}:Again`]);
  });

  it('toggle off: refused, nothing done', async () => {
    const { service, calls } = setup({ hub: false });
    await expect(
      service.send(1, { ideaId: IDEA, words: 'x' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.turns(1, IDEA)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(calls).toEqual([]);
  });
});
