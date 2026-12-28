import { ConflictException, NotFoundException } from '@nestjs/common';
import type {
  AgentGatewayAgent,
  AgentGatewayCallContext,
} from 'src/agent-gateway/agent-gateway.types';
import { AgentGatewayRefusal } from 'src/agent-gateway/agent-gateway.types';
import { InterviewGatewayTools } from '../interview/interview-gateway-tools.service';
import { InterviewService } from '../interview/interview.service';
import type { InterviewWriterCall } from '../interview/interview-writer';
import {
  readWriter,
  writerSources,
  type WriterCheck,
} from '../interview/short-interview.rules';
import { PieceStateService } from '../pieces/piece-state.service';
import { criterionVerdict, type EvidenceFact } from '../pieces/pieces.rules';
import { sourceOf, withAgentOpen } from '../prd-document/prd-document.rules';
import { FakeAi, MemoryInterviewStore } from './interview-world';
import {
  crit,
  FakeJudge,
  IDEA,
  ME,
  MemoryStore,
  OTHER,
  World,
} from './piece-world';

/**
 * 12-22 (owner): a manual Opportunity asks its person only who it affects, the pain or gain, and
 * why it matters. The interview's agent writes the rest, marked as its own; what it can't work out
 * is left open, and a conflict with the strategy is marked, not blocked.
 */
const WORDS =
  'Trainers cannot tell which learners are stuck, so learners drop out.';
const WONT = '11111111-1111-4111-8111-111111111111';
const GUESS = '22222222-2222-4222-8222-222222222222';
const flush = async () => {
  for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r));
};

type Part = {
  key: string;
  answer: string | null;
  openQuestion?: string;
  sources?: string[];
};

describe('the short interview (12-22)', () => {
  let w: World;
  let store: MemoryInterviewStore;
  let pieces: PieceStateService;
  let ai: FakeAi;
  let agent: AgentGatewayAgent;
  let service: InterviewService;
  let calls: InterviewWriterCall[];
  let reply: (call: InterviewWriterCall) => string;
  const statements = [
    {
      id: WONT,
      section: "Won't do",
      status: 'decided' as const,
      statement: 'We will not build new dashboards.',
    },
    {
      id: GUESS,
      section: 'Bets',
      status: 'hypothesis' as const,
      statement: 'Trainers want fewer screens.',
    },
  ];

  const sourceId = (call: InterviewWriterCall, words: string) =>
    call.sources
      .split('\n')
      .find((l) => l.includes(words))!
      .match(/^S\d+/)![0];
  const everyPart = (
    call: InterviewWriterCall,
    over: Record<string, Partial<Part>> = {},
  ) =>
    [...call.parts.matchAll(/- (P\d+): (.+?)\. /g)].map(([, key, label]) => {
      const o = Object.entries(over).find(([k]) =>
        label.includes(k.replace(/_/g, ' ')),
      );
      return {
        key,
        answer: 'Trainers see who needs help.',
        sources: [],
        ...(o?.[1] ?? {}),
      };
    });

  const call = async (
    tool: string,
    input: Record<string, unknown>,
    runId: string,
  ): Promise<Record<string, any>> => {
    const ctx: AgentGatewayCallContext = {
      agent: 'product_hub_idea',
      runId,
      tool,
    };
    try {
      return (await agent.tools
        .find((t) => t.name === tool)!
        .run(input, ctx)) as Record<string, any>;
    } catch (e) {
      if (e instanceof AgentGatewayRefusal)
        return { refused: e.reason, ...e.extra };
      throw e;
    }
  };
  const lastRun = () => store.runRows[store.runRows.length - 1];
  const grade = (keys: string[]) =>
    call(
      'hub_submit_grades',
      {
        model: 'critic',
        verdicts: keys.map((criterion) => ({
          criterion,
          verdict: 'met',
          evidence: [
            {
              source: `idea:${IDEA}`,
              quote: 'Trainers cannot tell which learners are stuck',
            },
          ],
          reason: 'Said.',
        })),
      },
      lastRun().id,
    );
  const THREE = ['who_it_affects', 'pain_or_gain', 'clear_why'];
  const pieceOf = (id: string) => w.ideaPieces.find((p) => p.pieceId === id)!;
  const partOf = async (key: string) =>
    (await pieces.draftParts(IDEA)).find((p) => p.key === key);

  beforeEach(async () => {
    w = new World();
    w.pieces = [
      w.pieces[0],
      {
        id: 'p-strategy',
        key: 'strategy_fit',
        name: 'Strategy fit',
        agent: 'strategy',
        position: 2,
      },
      { id: 'p-prd', key: 'prd', name: 'PRD', agent: 'prd', position: 3 },
    ];
    w.sets = ['case', 'strategy', 'prd'].map((k) => ({
      id: `s-${k}-1`,
      pieceId: `p-${k}`,
      version: 1,
      isCurrent: true,
    }));
    w.criteria = [
      ...THREE.map((k) => crit('s-case-1', k, 'answer')),
      crit('s-case-1', 'outcome', 'answer'),
      crit('s-case-1', 'success_signal', 'answer'),
      crit('s-strategy-1', 'names_bet', 'answer_and_source'),
      crit('s-strategy-1', 'wont_do_check', 'source'),
      crit('s-prd-1', 'user_story', 'answer'),
      crit('s-prd-1', 'independent_evidence', 'two_sources'),
    ];
    w.matrix!.cells = ['case', 'strategy', 'prd'].map((k) => ({
      typeId: 't-feature',
      pieceId: `p-${k}`,
      requirement: 'required' as const,
    }));
    w.ideas.set(IDEA, {
      id: IDEA,
      ownerUserId: ME,
      state: 'in_interview',
      typeId: 't-feature',
    });
    pieces = new PieceStateService(new MemoryStore(w), new FakeJudge());
    await pieces.pin(ME, IDEA);
    store = new MemoryInterviewStore();
    store.ideas.set(IDEA, {
      id: IDEA,
      ownerUserId: ME,
      state: 'in_interview',
      title: 'See who is stuck',
      words: WORDS,
    });
    calls = [];
    reply = (c) => JSON.stringify({ parts: everyPart(c), conflicts: [] });
    const writer = {
      write: async (c: InterviewWriterCall) => {
        calls.push(c);
        return { text: reply(c), model: 'gemini-x', costUsd: 0.01 };
      },
    };
    const link = {
      statements: async () => ({ version: 1, statements }),
      element: async () => null,
      owner: async () => null,
      fileCard: async () => 'x',
      cardOutcome: async () => null,
    };
    const toggles = { hasToggle: async () => true };
    ai = new FakeAi();
    new InterviewGatewayTools(
      { register: (a: AgentGatewayAgent) => (agent = a) } as never,
      store,
      pieces,
      {} as never,
      toggles as never,
      link as never,
      undefined,
      undefined,
      undefined,
      undefined,
      writer,
    ).onModuleInit();
    service = new InterviewService(
      store,
      ai,
      pieces,
      toggles as never,
      { gatewayUrl: () => 'x', sign: () => 't' } as never,
      {} as never,
      { getPromptByCode: async (c: string) => `prompt ${c}` } as never,
      link as never,
      undefined,
      undefined,
      undefined,
      undefined,
      writer,
    );
  });

  it('asks nothing when the first message covers the three, and writes the rest itself', async () => {
    ai.script = async () => {
      await grade(THREE);
    };
    await service.start(ME, IDEA);
    await flush();
    // One research run, then the writer: no Strategy fit or PRD interview.
    expect(ai.requests).toHaveLength(1);
    expect(calls).toHaveLength(1);
    expect(store.questionRows).toHaveLength(0);
    expect(w.ideaPieces.every((p) => p.state === 'locked')).toBe(true);
    const outcome = await partOf('outcome');
    expect(outcome).toMatchObject({ by: 'agent', state: 'answer' });
    expect(await partOf('who_it_affects')).toMatchObject({ by: 'person' });
    // Never as the person's words.
    const row = w.evidence.find((e) => e.criterionKey === 'outcome')!;
    expect(row).toMatchObject({
      recordedBy: 'code_check',
      recordedByUserId: null,
      sourceLabel: 'Written by the agent',
    });
    const view = await service.view(ME, IDEA);
    expect(view.short).toMatchObject({ clear: 3, total: 3 });
    expect(view.checks.total).toBe(3);
  });

  const ask = (key: string) =>
    call(
      'hub_ask_question',
      {
        criterionKeys: [key],
        text: `What about ${key.replace(/_/g, ' ')}?`,
        why: 'It is not clear yet.',
        noOptionsReason: 'Only you know.',
      },
      lastRun().id,
    );

  it('12-25: at the most, asks no more; the last answer is graded, then the agent writes what is left', async () => {
    (store as any).questionLimits = async () => ({ min: 0, max: 1 });
    const second: Record<string, any>[] = [];
    ai.script = async (req) => {
      if (req.pass === 'fast') {
        await grade(['who_it_affects']);
        return;
      }
      await ask('who_it_affects');
      second.push(await ask('pain_or_gain'));
    };
    await service.start(ME, IDEA);
    await flush();
    expect(second[0]).toMatchObject({ refused: 'question_limit' });
    // One waits for its person: nothing is written over it.
    expect(calls).toHaveLength(0);
    const card = store.questionRows[0];
    await new Promise((r) => setTimeout(r, 5));
    await service.answer(ME, IDEA, card.id, 'Trainers cannot tell who.');
    await new Promise((r) => setTimeout(r, 5));
    await flush();
    expect(store.questionRows).toHaveLength(1);
    expect(calls).toHaveLength(1);
    expect(await partOf('pain_or_gain')).toMatchObject({ by: 'agent' });
    expect(await partOf('who_it_affects')).toMatchObject({ by: 'person' });
    expect(w.ideaPieces.every((p) => p.state === 'locked')).toBe(true);
  });

  it("12-25: the least hands the person the agent's next checks, never one only a source settles", async () => {
    (store as any).questionLimits = async () => ({ min: 1, max: 5 });
    ai.script = async () => {
      await grade(THREE);
      await ask('outcome');
    };
    await service.start(ME, IDEA);
    await flush();
    expect(store.questionRows.map((q) => q.criterionKeys)).toEqual([
      ['outcome'],
    ]);
    expect(calls).toHaveLength(0);
  });

  it('writes from the definitions the idea started with, and keeps how it does not fit', async () => {
    const asked: string[][] = [];
    (service as any).definitions = {
      forIdea: async (id: string, part: string) => {
        asked.push([id, part]);
        return { version: 4, text: 'DEFS' };
      },
    };
    const remarks: (string | null)[] = [];
    (store as any).setFitRemark = async (_id: string, r: string | null) => {
      remarks.push(r);
    };
    reply = (c) =>
      JSON.stringify({
        parts: everyPart(c),
        conflicts: [],
        fit: 'too_small',
        fitWhy: 'One click fixes it.',
      });
    ai.script = async () => {
      await grade(THREE);
    };
    await service.start(ME, IDEA);
    await flush();
    expect(asked).toEqual([
      [IDEA, 'opportunity'],
      [IDEA, 'opportunity'],
    ]);
    const roles = ai.requests[0].roles;
    for (const role of Object.values(roles))
      expect(role!.system.startsWith('DEFS\n\n---\n\n')).toBe(true);
    expect(calls[0].definitions).toBe('DEFS');
    expect(remarks).toEqual([
      'This looks too small, because one click fixes it.',
    ]);
    // It holds nothing: every part is written and the pieces settle.
    expect(w.ideaPieces.every((p) => p.state === 'locked')).toBe(true);
  });

  it('asks first, keeps looking behind the question, and an answer never waits for it (12-23)', async () => {
    let finishResearch = () => undefined as void;
    const looking = new Promise<void>((r) => (finishResearch = () => r()));
    ai.script = async (req) => {
      if (req.pass === 'fast') {
        await grade(['clear_why']);
        return;
      }
      const run = lastRun().id;
      expect(req.settings.ask_first).toBe(true);
      await call('hub_interview_context', { wordsOnly: true }, run);
      await grade(['who_it_affects', 'pain_or_gain']);
      await call(
        'hub_ask_question',
        {
          criterionKeys: ['clear_why'],
          text: 'Why does it matter now?',
          why: 'It is not clear yet.',
          noOptionsReason: 'Only you know.',
        },
        run,
      );
      await call('hub_keep_looking', {}, run);
      await looking;
    };
    await service.start(ME, IDEA);
    await flush();
    // The question is up and nobody waits, though the run still works.
    let view = await service.view(ME, IDEA);
    expect(view).toMatchObject({ working: false, stillLooking: true });
    expect(view.current?.text).toBe('Why does it matter now?');
    expect(view.current?.found).toBeNull();

    const card = store.questionRows[0];
    const finding = {
      id: 'x',
      criterionKey: 'clear_why',
      text: 'Two of five learners left last month.',
      sourceLabel: 'Analytics: usage',
      sourceRef: null,
      outcome: 'answered' as const,
      confidence: 0.8,
      ideaPieceId: card.ideaPieceId,
      at: new Date(Date.now() + 1000).toISOString(),
    };
    lastRun().research = [
      { ...finding, sourceRef: 'web:https://a.example', confidence: 0.9 },
      finding,
    ] as never;
    // Offered beside the card, and the card itself is untouched. Never a web page.
    view = await service.view(ME, IDEA);
    expect(view.current?.found).toEqual({
      text: 'Two of five learners left last month.',
      sourceLabel: 'Analytics: usage',
    });
    expect(view.current?.options).toEqual([]);

    await service.answer(ME, IDEA, card.id, 'Trainers cannot tell who.');
    await flush();
    // Its own pass graded the answer at once; research isn't started twice.
    expect(ai.requests).toHaveLength(2);
    expect(ai.requests[1].settings.research_under_way).toBe(true);
    // The draft waits for what research finds, and the page shows it working.
    expect(calls).toHaveLength(0);
    expect(await service.view(ME, IDEA)).toMatchObject({
      working: true,
      stillLooking: false,
    });
    finishResearch();
    await flush();
    expect(calls).toHaveLength(1);
    expect((await service.view(ME, IDEA)).working).toBe(false);
  });

  it('research that breaks behind a question is not a failed interview', async () => {
    ai.script = async () => {
      const run = lastRun().id;
      await call(
        'hub_ask_question',
        {
          criterionKeys: ['clear_why'],
          text: 'Why does it matter now?',
          why: 'It is not clear yet.',
          noOptionsReason: 'Only you know.',
        },
        run,
      );
      await call('hub_keep_looking', {}, run);
      throw new Error('cut by a release');
    };
    await service.start(ME, IDEA);
    await flush();
    expect(lastRun().status).toBe('finished');
    expect((await service.view(ME, IDEA)).current).not.toBeNull();
  });

  it('asks only about the three: a card on anything else is refused and never due', async () => {
    let context: Record<string, any> = {};
    let refused: Record<string, any> = {};
    ai.script = async () => {
      await grade(['who_it_affects', 'pain_or_gain']);
      context = await call('hub_interview_context', {}, lastRun().id);
      const ask = (key: string) =>
        call(
          'hub_ask_question',
          {
            criterionKeys: [key],
            text: `What about ${key}?`,
            why: 'It is not clear yet.',
            noOptionsReason: 'Only you know.',
          },
          lastRun().id,
        );
      refused = await ask('outcome');
      await ask('clear_why');
    };
    await service.start(ME, IDEA);
    await flush();
    expect(refused.refused).toBe('agent_writes');
    const askable = context.gaps.filter(
      (k: string) => !context.askedEnough.includes(k),
    );
    expect(askable).toEqual(['clear_why']);
    // Research still looks at everything.
    expect(context.gaps).toContain('success_signal');
    expect(store.questionRows.map((q) => q.criterionKeys)).toEqual([
      ['clear_why'],
    ]);
    // One of the three is still unclear: nothing is written for the person yet.
    expect(calls).toHaveLength(0);
    expect((await service.view(ME, IDEA)).short).toMatchObject({
      clear: 2,
      total: 3,
      parts: [],
    });
  });

  it('leaves open what it cannot work out, and never guesses a number', async () => {
    ai.script = async () => {
      await grade(THREE);
    };
    reply = (c) =>
      JSON.stringify({
        parts: everyPart(c, {
          success_signal: {
            answer: 'Drop-outs fall by 40%.',
            openQuestion: 'How many learners drop out today?',
          },
          user_story: {
            answer: null,
            openQuestion: 'Who opens it first?',
          },
        }),
      });
    await service.start(ME, IDEA);
    await flush();
    // The number has no source: one retry, told why, then an open question.
    expect(calls).toHaveLength(2);
    expect(calls[1].feedback).toContain('40');
    expect(await partOf('success_signal')).toMatchObject({
      state: 'open',
      text: 'How many learners drop out today?',
    });
    expect(await partOf('user_story')).toMatchObject({ state: 'open' });
    // Evidence is a source or nothing, never the agent's say-so.
    expect(await partOf('independent_evidence')).toMatchObject({
      state: 'open',
    });
    expect(pieceOf('p-prd').state).toBe('locked');
  });

  it('marks a conflict with a decided statement, first, and still lets it through', async () => {
    ai.script = async () => {
      await grade(THREE);
    };
    reply = (c) =>
      JSON.stringify({
        parts: everyPart(c),
        conflicts: [
          { source: sourceId(c, 'dashboards'), reason: 'It adds a dashboard.' },
          { source: sourceId(c, 'fewer screens'), reason: 'It adds a screen.' },
        ],
      });
    await service.start(ME, IDEA);
    await flush();
    const parts = await pieces.draftParts(IDEA);
    expect(parts[0]).toMatchObject({ key: 'wont_do_check', state: 'conflict' });
    expect(parts[0].text).toContain('It adds a dashboard.');
    // A hypothesis isn't decided, so it can't conflict.
    expect(parts[0].text).not.toContain('It adds a screen.');
    expect(pieceOf('p-strategy').state).toBe('locked');
    const view = await pieces.view(ME, IDEA);
    const check = view.pieces
      .flatMap((p) => p.criteria)
      .find((c) => c.key === 'wont_do_check')!;
    expect(check).toMatchObject({ verdict: 'partly_met', written: 'conflict' });
    // It isn't the person's to clear.
    await expect(
      service.correctWritten(
        ME,
        IDEA,
        pieceOf('p-strategy').id,
        'wont_do_check',
        'No it does not',
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('lets the owner put a part in their own words; nobody else', async () => {
    ai.script = async () => {
      await grade(THREE);
    };
    await service.start(ME, IDEA);
    await flush();
    const id = pieceOf('p-case').id;
    await expect(
      service.correctWritten(OTHER, IDEA, id, 'outcome', 'Mine'),
    ).rejects.toThrow(NotFoundException);
    const { parts } = await service.correctWritten(
      ME,
      IDEA,
      id,
      'outcome',
      'Fewer learners give up.',
    );
    expect(parts.find((p) => p.key === 'outcome')).toMatchObject({
      by: 'person',
      text: 'Fewer learners give up.',
    });
    // Again: the newest words stand.
    await service.correctWritten(ME, IDEA, id, 'outcome', 'Learners finish.');
    expect((await partOf('outcome'))!.text).toBe('Learners finish.');
    expect(pieceOf('p-case').state).toBe('locked');
  });

  it('shows what research settled too, in plain words, and the owner can correct it', async () => {
    ai.script = async () => {
      await grade(THREE);
    };
    await service.start(ME, IDEA);
    await flush();
    // As the live run: research, not the person, settled who it affects.
    const who = w.evidence.find((e) => e.criterionKey === 'who_it_affects')!;
    Object.assign(who, {
      kind: 'source',
      quote: 'It affects admins.',
      sourceRef: 'ally-be:src/cohort',
      sourceLabel: 'ally-be:src/cohort',
    });
    const cited = w.evidence.find((e) => e.criterionKey === 'user_story')!;
    const reused = {
      ...cited,
      id: 'reused',
      kind: 'source' as const,
      sourceRef: 'ally-be:src/cohort',
      quote: 'It affects admins.',
    };
    w.evidence.push(reused);
    expect(await partOf('who_it_affects')).toMatchObject({
      by: 'agent',
      state: 'answer',
      text: 'It affects admins.',
      sources: ['the code'],
    });
    await service.correctWritten(
      ME,
      IDEA,
      pieceOf('p-case').id,
      'who_it_affects',
      'Supervisors.',
    );
    expect(await partOf('who_it_affects')).toMatchObject({
      by: 'person',
      text: 'Supervisors.',
    });
    // The finding doesn't stay behind to contradict them in the PRD.
    expect(who.withdrawnAt).toBeTruthy();
    expect(reused.withdrawnAt).toBeTruthy();
  });

  it('a part the owner reopens is asked of them, not written again', async () => {
    ai.script = async () => {
      await grade(THREE);
    };
    await service.start(ME, IDEA);
    await flush();
    await pieces.reopen(ME, IDEA, pieceOf('p-case').id, {
      criterionKeys: ['outcome'],
      reason: 'That is not it.',
    });
    ai.script = () => new Promise(() => undefined);
    await service.start(ME, IDEA);
    const context = await call('hub_interview_context', {}, lastRun().id);
    expect(context.gaps).toEqual(['outcome']);
    expect(context.askedEnough).toEqual([]);
    expect(calls).toHaveLength(1);
  });

  it('an interview under way switches: the tick puts the old card away and writes the rest', async () => {
    ai.script = async () => {
      await grade(THREE);
    };
    // As before 12-22: the three are clear and a card about the outcome waits.
    await store.insertRun({
      ideaId: IDEA,
      ideaPieceId: pieceOf('p-case').id,
      pass: 'fast',
      trigger: 'start',
      startedByUserId: ME,
      capUsd: 0.1,
    });
    await grade(THREE);
    await store.insertQuestion({
      ideaId: IDEA,
      ideaPieceId: pieceOf('p-case').id,
      runId: lastRun().id,
      criterionKeys: ['outcome'],
      text: 'What changes?',
      why: '',
      researchNote: null,
      format: 'open',
      options: [],
    } as never);
    await store.finishRun(lastRun().id, { status: 'finished' } as never);
    await service.settleAllOpportunities();
    await flush();
    expect(store.questionRows[0].status).toBe('withdrawn');
    expect(calls).toHaveLength(1);
    expect(w.ideaPieces.every((p) => p.state === 'locked')).toBe(true);
    // Nothing is left: the next tick writes nothing.
    await service.settleAllOpportunities();
    await flush();
    expect(calls).toHaveLength(1);
  });

  it('a failed write changes nothing, and is restarted like any failed run', async () => {
    ai.script = async () => {
      await grade(THREE);
    };
    const good = reply;
    reply = () => 'not json';
    await service.start(ME, IDEA);
    await flush();
    expect(lastRun().status).toBe('failed');
    expect(await pieces.draftParts(IDEA)).toEqual([]);
    reply = good;
    expect(await service.restartFailedRuns()).toBe(1);
    await flush();
    expect(w.ideaPieces.every((p) => p.state === 'locked')).toBe(true);
  });

  it('tells the writer what each source is, and cites only what can be checked', () => {
    const sources = writerSources(
      [
        { id: 'idea:1', kind: 'answer', label: 'Your words', text: WORDS },
        {
          id: `strategy:${WONT}`,
          kind: 'source',
          label: "Strategy · Won't do",
          text: statements[0].statement,
          sourceRef: `strategy_element:${WONT}`,
        },
      ],
      [{ source: 'Analytics', text: '12 trainers', ref: 'analytics:x' }],
      statements,
    );
    const check: WriterCheck = {
      id: 'P1',
      ideaPieceId: 'a',
      criterionKey: 'evidence',
      agent: 'prd',
      label: 'Backed by evidence',
      check: '',
      evidenceRule: 'two_sources',
    };
    const analytics = sources.find((s) => s.label === 'Analytics')!;
    const read = (cited: string[]) =>
      readWriter(
        JSON.stringify({
          parts: [{ key: 'P1', answer: '12 trainers use it.', sources: cited }],
        }),
        [check],
        sources,
      )!.parts[0];
    expect(read([sources[0].id]).state).toBe('open');
    expect(read([analytics.id])).toMatchObject({
      state: 'answer',
      sources: [{ quote: '12 trainers', sourceRef: 'analytics:x' }],
    });
    expect(readWriter('{}', [check], sources)).toBeNull();
  });
});

describe('agent-written evidence', () => {
  const row = (over: Partial<EvidenceFact>): EvidenceFact => ({
    id: 'e',
    criterionKey: 'outcome',
    kind: 'answer',
    grade: 'met',
    recordedBy: 'code_check',
    counts: true,
    sourceRef: 'agent_written:answer',
    linkedIdeaId: null,
    quote: 'Fewer drop out.',
    withdrawnAt: null,
    ...over,
  });
  const rule = {
    key: 'outcome',
    label: 'Outcome',
    required: true,
    evidenceRule: 'answer' as const,
    answeredBy: 'idea_owner' as const,
    expertiseTagId: null,
  };

  it('never reads as the owner in the PRD', () => {
    const doc = {
      ...row({}),
      ideaPieceId: 'p',
      sourceLabel: 'Written by the agent',
      recordedByUserId: null,
      recordedByName: null,
      createdAt: '2026-12-22T10:00:00Z',
    };
    const owner = { userId: ME, name: 'Asha Rao' };
    expect(sourceOf(doc, owner).label).toMatch(/^Written by the agent, 22 Dec/);
    expect(sourceOf({ ...doc, sourceRef: null }, owner).label).toMatch(/^Asha/);
    const open = {
      ...doc,
      grade: 'partly_met' as const,
      sourceRef: 'agent_written:conflict',
    };
    const out = withAgentOpen({ openQuestions: null } as never, [open], {});
    expect(out.openQuestions![0].text).toBe(
      'Goes against the strategy: Fewer drop out.',
    );
  });

  it("a person's own answer wins, a conflict always shows, and only code can mark a row", () => {
    const mine = row({ id: 'm', recordedBy: 'person', sourceRef: null });
    const open = row({ sourceRef: 'agent_written:open', grade: 'partly_met' });
    expect(criterionVerdict(rule, [open])).toMatchObject({
      verdict: 'partly_met',
      written: 'open',
    });
    expect(criterionVerdict(rule, [open, mine]).written).toBeUndefined();
    expect(
      criterionVerdict(rule, [
        mine,
        row({ sourceRef: 'agent_written:conflict', grade: 'partly_met' }),
      ]),
    ).toMatchObject({ verdict: 'partly_met', written: 'conflict' });
    expect(
      criterionVerdict(rule, [row({ recordedBy: 'person' })]).written,
    ).toBeUndefined();
  });
});
