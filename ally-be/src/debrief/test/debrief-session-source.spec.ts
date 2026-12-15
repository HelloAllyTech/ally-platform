import { BadRequestException, NotFoundException } from '@nestjs/common';
import {
  DEBRIEF_MODELS,
  DEBRIEF_SEED_BUNDLE,
  DEBRIEF_ORCHESTRATOR_PROMPT_CODES,
} from '../constants/debrief-release.constants';
import { defaultOwnerSettings } from '../constants/debrief-owner-settings.constants';
import { DebriefRunMode, DebriefRunStatus } from '../enum/debrief-run.enum';
import { DebriefContextRepository } from '../service/debrief-context.repository';
import { DebriefRunnerService } from '../service/debrief-runner.service';
import { DebriefSessionInputService } from '../service/debrief-session-input.service';
import {
  DebriefSessionInput,
  InvalidSessionInputError,
  SUPPLIED_LIMITS,
  learnerCounts,
  learnerTurnsSql,
  normaliseSessionInput,
  suppliedOverlay,
  suppliedTranscript,
} from '../util/debrief-session-source.util';

/**
 * A session played somewhere that keeps its own transcript (a Roleplay Lab
 * call) is supplied to the debrief through one entry point, and the debrief's
 * context and transcript read it; every other session reads the scenario
 * tables exactly as before.
 */
const labInput = (
  over: Partial<DebriefSessionInput> = {},
): DebriefSessionInput => ({
  source: 'roleplay_lab',
  language: 'en',
  turns: [
    { speaker: 'character', text: 'I cannot sleep before the exam.' },
    { speaker: 'learner', text: 'That sounds exhausting. What keeps you up?' },
    { speaker: 'character', text: '   ' },
    { speaker: 'learner', text: 'You feel the pressure building.' },
  ],
  skills: [
    {
      name: 'Reflecting',
      definition: 'Saying back what you heard.',
      good: ['Names a feeling'],
      poor: ['Interrupts'],
    },
  ],
  ...over,
});

describe('debrief session source', () => {
  describe('the supplied input', () => {
    it('keeps what a debrief needs, trimmed, blank turns left out', () => {
      const n = normaliseSessionInput(labInput());
      expect(n.turns).toHaveLength(3);
      expect(n.skills).toEqual([
        {
          name: 'Reflecting',
          definition: 'Saying back what you heard.',
          good: ['Names a feeling'],
          poor: ['Interrupts'],
        },
      ]);
      expect(n).not.toHaveProperty('riskCueOption');
    });

    it('refuses a speaker that is neither, a source that is not a key, an unknown risk-cue option', () => {
      expect(() =>
        normaliseSessionInput({
          ...labInput(),
          turns: [{ speaker: 'coach', text: 'x' }],
        }),
      ).toThrow(InvalidSessionInputError);
      expect(() =>
        normaliseSessionInput({ ...labInput(), source: 'Roleplay Lab' }),
      ).toThrow(InvalidSessionInputError);
      expect(() =>
        normaliseSessionInput({ ...labInput(), riskCueOption: 'loud' }),
      ).toThrow(InvalidSessionInputError);
      expect(
        normaliseSessionInput({
          ...labInput(),
          riskCueOption: 'part_of_practice',
        }).riskCueOption,
      ).toBe('part_of_practice');
    });

    it('holds to its limits', () => {
      const many = Array.from(
        { length: SUPPLIED_LIMITS.TURNS_MAX + 5 },
        () => ({
          speaker: 'learner' as const,
          text: 'x'.repeat(SUPPLIED_LIMITS.TURN_CHARS + 10),
        }),
      );
      const n = normaliseSessionInput({ ...labInput(), turns: many });
      expect(n.turns).toHaveLength(SUPPLIED_LIMITS.TURNS_MAX);
      expect(n.turns[0].text).toHaveLength(SUPPLIED_LIMITS.TURN_CHARS);
    });

    it('counts the learner’s turns and words as a scenario session does', () => {
      expect(learnerCounts(labInput().turns)).toEqual({ turns: 2, words: 12 });
    });

    it('numbers the transcript from 1 over non-blank turns: learner is the counselor', () => {
      expect(suppliedTranscript(labInput())).toEqual([
        {
          turn_index: 1,
          role: 'client',
          text: 'I cannot sleep before the exam.',
        },
        {
          turn_index: 2,
          role: 'counselor',
          text: 'That sounds exhausting. What keeps you up?',
        },
        {
          turn_index: 3,
          role: 'counselor',
          text: 'You feel the pressure building.',
        },
      ]);
    });

    it('adds the supplied skills after the scenario’s own competencies, never twice', () => {
      const o = suppliedOverlay(labInput(), [
        { name: 'Open questions', helpful: ['Asks open'], unhelpful: [] },
        { name: 'reflecting', helpful: [], unhelpful: [] },
      ]);
      expect(o.competencies).toEqual([
        { name: 'Open questions', helpful: ['Asks open'], unhelpful: [] },
        {
          name: 'Reflecting',
          helpful: ['Names a feeling'],
          unhelpful: ['Interrupts'],
        },
      ]);
      expect(o).toMatchObject({
        source: 'supplied',
        suppliedBy: 'roleplay_lab',
        learnerTurns: 2,
        languageRecorded: true,
      });
      expect(o).not.toHaveProperty('riskCueOption');
    });

    it('reads learner turns for the learner view from a supplied input of the same organisation first', () => {
      const sql = learnerTurnsSql('s');
      expect(sql).toContain('debrief_session_inputs');
      expect(sql).toContain('di.tenant_id = s.tenant_id');
      expect(sql).toContain('scenario_session_messages');
    });
  });

  describe('DebriefContextRepository', () => {
    const sessionRow = (supplied: DebriefSessionInput | null) => ({
      id: 's1',
      tenant_id: 't1',
      counselor_id: 7,
      status: 'ENDED',
      language: 'en',
      language_recorded: false,
      user_metadata: null,
      scenario_id: 42,
      title: 'Exam stress',
      description: 'A student who cannot sleep.',
      competency_ids: [],
      in_case: false,
      debrief_tab_off: false,
      risk_cue_option: null,
      assessment: false,
      learner_turns: 0,
      learner_words: 0,
      supplied_input: supplied,
    });

    it('reads a supplied session: its language, the learner’s turns, its skills', async () => {
      const query = jest.fn(async (sql: string) =>
        sql.includes('FROM scenario_sessions s')
          ? [sessionRow(labInput())]
          : [],
      );
      const s = await new DebriefContextRepository({
        query,
      } as any).loadSession('s1');
      const sql = String(query.mock.calls[0][0]);
      expect(sql).toContain('LEFT JOIN debrief_session_inputs di');
      expect(sql).toContain('di.tenant_id = s.tenant_id');
      expect(s).toMatchObject({
        source: 'supplied',
        suppliedBy: 'roleplay_lab',
        language: 'en',
        languageRecorded: true,
        learnerTurns: 2,
        learnerWords: 12,
        scenario: { title: 'Exam stress' },
        expectedBehaviours: ['Reflecting'],
        competencies: [
          {
            name: 'Reflecting',
            helpful: ['Names a feeling'],
            unhelpful: ['Interrupts'],
          },
        ],
      });
    });

    it('reads every other session from the scenario tables, as before', async () => {
      const query = jest.fn(async (sql: string) =>
        sql.includes('FROM scenario_sessions s')
          ? [{ ...sessionRow(null), learner_turns: 5, learner_words: 40 }]
          : [],
      );
      const s = await new DebriefContextRepository({
        query,
      } as any).loadSession('s1');
      expect(s).toMatchObject({
        source: 'scenario',
        learnerTurns: 5,
        learnerWords: 40,
        languageRecorded: false,
        competencies: [],
      });
      expect(s).not.toHaveProperty('suppliedBy');
    });

    it('gives a supplied session’s transcript without reading scenario messages', async () => {
      const query = jest.fn(async (sql: string) =>
        sql.includes('FROM debrief_session_inputs di')
          ? [{ input: labInput() }]
          : [],
      );
      const turns = await new DebriefContextRepository({
        query,
      } as any).transcript('s1');
      expect(turns).toHaveLength(3);
      expect(String(query.mock.calls[0][0])).toContain(
        's.tenant_id = di.tenant_id',
      );
      expect(
        query.mock.calls.some((c) =>
          String(c[0]).includes('scenario_session_messages'),
        ),
      ).toBe(false);
    });

    it('reads scenario messages when nothing was supplied', async () => {
      const query = jest.fn(async (sql: string) =>
        sql.includes('scenario_session_messages')
          ? [{ id: 1, sender_id: 3, content: 'Hello' }]
          : [],
      );
      const turns = await new DebriefContextRepository({
        query,
      } as any).transcript('s1');
      expect(turns).toEqual([
        { role: 'counselor', text: 'Hello', turn_index: 1 },
      ]);
    });
  });

  describe('DebriefSessionInputService.submit', () => {
    const build = (opts: { session?: boolean; inserted?: boolean } = {}) => {
      const query = jest.fn(async (sql: string, _params?: unknown[]) => {
        void _params;
        if (sql.includes('FROM scenario_sessions')) {
          return opts.session === false ? [] : [{ ok: 1 }];
        }
        if (sql.includes('INSERT INTO debrief_session_inputs')) {
          return opts.inserted === false ? [] : [{ id: 'in-1' }];
        }
        return [];
      });
      return { query, svc: new DebriefSessionInputService({ query } as any) };
    };

    it('stores the normalised input once for the session in its organisation', async () => {
      const { svc, query } = build();
      await expect(svc.submit('s1', 't1', labInput())).resolves.toEqual({
        stored: true,
        learnerTurns: 2,
      });
      expect(query.mock.calls[0][1]).toEqual(['s1', 't1']);
      const insert = query.mock.calls[1] as unknown as [string, unknown[]];
      expect(insert[0]).toContain(
        'ON CONFLICT ("scenarioSessionId") DO NOTHING',
      );
      expect(insert[1].slice(0, 3)).toEqual(['t1', 's1', 'roleplay_lab']);
      expect(JSON.parse(insert[1][3] as string).turns).toHaveLength(3);
      expect(insert[1].slice(4)).toEqual([2, 12]);
    });

    it('changes nothing on a repeat (a run log that arrived twice)', async () => {
      const { svc } = build({ inserted: false });
      await expect(svc.submit('s1', 't1', labInput())).resolves.toMatchObject({
        stored: false,
      });
    });

    it('is a 404 for a session of another organisation, and a 400 for an input it cannot use', async () => {
      await expect(
        build({ session: false }).svc.submit('s1', 't2', labInput()),
      ).rejects.toBeInstanceOf(NotFoundException);
      const { svc, query } = build();
      await expect(
        svc.submit('s1', 't1', { ...labInput(), turns: 'no' as never }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(query).not.toHaveBeenCalled();
    });
  });

  describe('a run on a supplied session (a Roleplay Lab call)', () => {
    const FIXED_RECIPES = (() => {
      const b = JSON.parse(JSON.stringify(DEBRIEF_SEED_BUNDLE));
      delete b.orchestrator;
      for (const code of DEBRIEF_ORCHESTRATOR_PROMPT_CODES)
        delete b.prompts[code];
      return b;
    })();

    const build = (supplied: DebriefSessionInput | null) => {
      const saved: any[] = [];
      const runs = {
        query: jest.fn(async () => []),
        update: jest.fn(async () => undefined),
        create: (x: any) => ({ ...x }),
        save: jest.fn(async (x: any) => {
          saved.push({ ...x });
          return x;
        }),
        findOne: jest.fn(async () => null),
        findOneOrFail: jest.fn(async () => ({
          id: 'run-1',
          status: DebriefRunStatus.RUNNING,
          scenarioSessionId: 's1',
          fallbackRung: 0,
          workspace: {},
        })),
        createQueryBuilder: () => ({
          insert: () => ({
            into: () => ({
              values: () => ({
                orIgnore: () => ({
                  returning: () => ({
                    execute: async () => ({ raw: [{ id: 'run-1' }] }),
                  }),
                }),
              }),
            }),
          }),
        }),
      };
      // The real context repository on a database with one Lab session: no
      // scenario messages at all, as for every Lab call.
      const db = {
        query: jest.fn(async (sql: string) => {
          if (
            sql.includes('FROM scenario_sessions s') &&
            sql.includes('learner_turns')
          ) {
            return [
              {
                id: 's1',
                tenant_id: 't1',
                counselor_id: 7,
                status: 'ENDED',
                language: 'en',
                language_recorded: false,
                user_metadata: null,
                scenario_id: 42,
                title: 'Exam stress',
                description: 'A student who cannot sleep.',
                competency_ids: [],
                in_case: false,
                debrief_tab_off: false,
                risk_cue_option: null,
                assessment: false,
                learner_turns: 0,
                learner_words: 0,
                supplied_input: supplied,
              },
            ];
          }
          if (sql.includes('FROM debrief_session_inputs di')) {
            return supplied ? [{ input: supplied }] : [];
          }
          return [];
        }),
      };
      const context = new DebriefContextRepository(db as any);
      Object.assign(context, {
        providerAllowlist: async () => ['gemini', 'openai', 'anthropic'],
        monthToDate: async () => ({ sessions: 1, spentUsd: 0 }),
        promptText: async (code: string) => `live ${code}`,
        recordPromptPins: async () => undefined,
        currentPromptVersions: async (codes: string[]) =>
          Object.fromEntries(codes.map((c) => [c, 1])),
        liveDetections: async () => [],
        pastWorkOnThis: async () => [],
        cohortStats: async () => null,
        progressProfile: async () => null,
        availability: async () => null,
        caseMemory: async () => null,
      });
      const graph = {
        run: jest.fn(async () => ({
          status: 'published',
          skip_reason: null,
          recipe_key: 'short',
          cards: { opening: 'You stayed with her worry.' },
          steps: [],
          workspace: {},
          estimated_cost_usd: 0.01,
          fallback_rung: 1,
          has_risk_cue: false,
          learner_distress: false,
          revision_rounds: 0,
          evaluator_overall: 9,
          evaluator_hard_fails: [],
          check_failures: [],
          resumed: false,
        })),
      };
      const svc = new DebriefRunnerService(
        runs as any,
        context,
        graph as any,
        { sign: () => 'token' } as any,
        { publicApiBaseUrl: 'https://be.example/' } as any,
        {
          getGa: async () => ({ id: 'rel', version: 1, bundle: FIXED_RECIPES }),
        } as any,
        { optionsFor: jest.fn(async () => []) } as any,
        {
          getModels: async () =>
            Object.values(DEBRIEF_MODELS).map((model) => ({ model })),
        } as any,
        { record: jest.fn(async () => 0) } as any,
        { get: async () => defaultOwnerSettings() } as any,
        { insert: jest.fn(async () => ({})) } as any,
        undefined,
        undefined,
      );
      return { svc, graph, saved };
    };

    it('runs on the supplied transcript and skills instead of skipping as too short', async () => {
      const { svc, graph, saved } = build(labInput());
      const run = await svc.run('s1', { mode: DebriefRunMode.LIVE });
      expect(run.status).not.toBe(DebriefRunStatus.SKIPPED);
      const request = (graph.run.mock.calls as any[][])[0][0];
      expect(request.transcript).toHaveLength(3);
      expect(request.session).toMatchObject({
        learner_turns: 2,
        language_recorded: true,
        competencies: [
          {
            name: 'Reflecting',
            helpful: ['Names a feeling'],
            unhelpful: ['Interrupts'],
          },
        ],
      });
      // No second score: the session's own score is the learner's.
      expect(JSON.stringify(request.session)).not.toMatch(/"score"/);
      expect(
        saved.some((r) => r.workspace?.sessionSource === 'roleplay_lab'),
      ).toBe(true);
    });

    it('without a supplied input, a session with no messages is still too short', async () => {
      const { svc, graph } = build(null);
      const run = await svc.run('s1', { mode: DebriefRunMode.LIVE });
      expect(run.status).toBe(DebriefRunStatus.SKIPPED);
      expect(run.skipReason).toBe('too_short');
      expect(graph.run).not.toHaveBeenCalled();
    });
  });
});

describe('"Practise this next" after a Roleplay Lab call', () => {
  const build = (engine: string) => {
    const dataSource = {
      query: jest.fn(async (sql: string) =>
        sql.includes('sc.engine') ? [{ engine }] : [],
      ),
    };
    const scenarios = {
      getScenariosV2: jest.fn(async () => ({
        data: [{ id: 42, title: 'Exam stress (Lab)', engine: 'ROLEPLAY_LAB' }],
      })),
    };
    const { DebriefPracticeService } = jest.requireActual(
      '../service/debrief-practice.service',
    );
    return {
      svc: new DebriefPracticeService(dataSource as any, scenarios as any),
      scenarios,
    };
  };

  it('lists Lab roleplays for a Lab session, so the same roleplay stays a link the counselor can open', async () => {
    const { svc, scenarios } = build('ROLEPLAY_LAB');
    // Marked as a Lab roleplay, so the apps open it on the Lab call screen.
    await expect(svc.available(7, 't1', [42], 's1')).resolves.toEqual([
      { id: 42, title: 'Exam stress (Lab)', engine: 'ROLEPLAY_LAB' },
    ]);
    expect(scenarios.getScenariosV2).toHaveBeenCalledWith(undefined, {
      labRoleplays: true,
    });
  });

  it('leaves Lab roleplays out for any other session, as before', async () => {
    const { svc, scenarios } = build('LIVEKIT');
    await svc.available(7, 't1', [42], 's1');
    expect(scenarios.getScenariosV2).toHaveBeenCalledWith();
  });
});
