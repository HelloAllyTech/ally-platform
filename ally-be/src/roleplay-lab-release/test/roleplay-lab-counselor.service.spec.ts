import {
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ExecutionManager } from 'src/common/execution/execution-manager';
import { ScenarioEngine } from 'src/learn/enum/scenario-engine.enum';
import { ScenarioSessionStatus } from 'src/learn/enum/scenario-session-status.enum';
import { ScenarioStatus } from 'src/learn/type/scenario.type';
import { RoleplayLabCounselorService } from '../service/roleplay-lab-counselor.service';
import type { LabRoleplayDigest } from '../type/roleplay-lab-release.types';

const repo = () => ({
  find: jest.fn().mockResolvedValue([]),
  findOne: jest.fn().mockResolvedValue(null),
  count: jest.fn().mockResolvedValue(0),
  query: jest.fn().mockResolvedValue([]),
});

const digest = (ok = true): LabRoleplayDigest => ({
  id: 'exam_stress',
  code: 'LAB-001',
  version: '1.2.0',
  title: 'Exam stress',
  summary: 'A student who cannot sleep.',
  setting: 'phone',
  portrait: true,
  voice: { name: 'Asha', provider: 'deepgram' },
  languages: ['en'],
  focusSkills: [
    { code: 'MS-02', name: 'Reflecting feelings', definition: 'd' },
  ],
  gate: {
    ok,
    state: ok ? 'ok' : 'stale',
    message: '',
    passed: 4,
    cases: 4,
    blocking: [],
    failingSafety: [],
    warnings: [],
  },
});

const scenario = {
  id: 42,
  engine: ScenarioEngine.ROLEPLAY_LAB,
  status: ScenarioStatus.ACTIVE,
  title: 'Exam stress',
};
const release = {
  scenarioId: 42,
  roleplayId: 'exam_stress',
  roleplayCode: 'LAB-001',
  status: 'released',
};

const build = () => {
  const availability = {
    digests: jest.fn().mockResolvedValue(new Map([['exam_stress', digest()]])),
  };
  const sessions = {
    validateLabRoleplayStart: jest.fn().mockResolvedValue(undefined),
    createLabRoleplaySession: jest.fn().mockResolvedValue({ id: 'ss-1' }),
    discardLabRoleplaySession: jest.fn().mockResolvedValue(undefined),
    finishLabRoleplaySession: jest.fn().mockResolvedValue(true),
    isAssessmentResultHidden: jest.fn().mockResolvedValue(false),
  };
  const runService = {
    begin: jest.fn().mockResolvedValue({ id: 'run-1' }),
    discard: jest.fn().mockResolvedValue(undefined),
  };
  const livekit = {
    createRoom: jest.fn().mockResolvedValue({}),
    generateAccessToken: jest.fn(async ({ roomName }) => ({
      token: 'tok',
      roomName,
      serverUrl: 'wss://lk',
    })),
    agentDispatch: jest.fn().mockResolvedValue({}),
  };
  const config = { livekit: { environment: 'test', agentName: 'agent' } };
  const cohortVisibility = { canAccess: jest.fn().mockResolvedValue(true) };
  const lab = {
    portrait: jest.fn().mockResolvedValue({
      bytes: Buffer.from('img'),
      contentType: 'image/webp',
    }),
  };
  const voices = { overrideFor: jest.fn().mockResolvedValue(null) };
  const debriefInput = {
    submit: jest.fn().mockResolvedValue({ stored: true, learnerTurns: 1 }),
  };
  const scenarios = repo();
  const releases = repo();
  const scenarioTenants = repo();
  const audiences = repo();
  const restrictions = repo();
  const scenarioSessions = repo();
  const runs = repo();
  scenarios.findOne.mockResolvedValue(scenario);
  releases.findOne.mockResolvedValue(release);
  scenarioTenants.findOne.mockResolvedValue({ id: 'st' });
  const service = new RoleplayLabCounselorService(
    availability as never,
    sessions as never,
    runService as never,
    livekit as never,
    config as never,
    cohortVisibility as never,
    lab as never,
    voices as never,
    scenarios as never,
    releases as never,
    scenarioTenants as never,
    audiences as never,
    restrictions as never,
    scenarioSessions as never,
    runs as never,
    debriefInput as never,
  );
  return {
    service,
    debriefInput,
    availability,
    sessions,
    runService,
    livekit,
    cohortVisibility,
    lab,
    voices,
    scenarios,
    releases,
    scenarioTenants,
    audiences,
    restrictions,
    scenarioSessions,
    runs,
  };
};

beforeEach(() => {
  jest.spyOn(ExecutionManager, 'getTenantId').mockReturnValue('t-1');
});
afterEach(() => jest.restoreAllMocks());

describe('RoleplayLabCounselorService', () => {
  describe('visibility (offered, not yet visible)', () => {
    it('hides a roleplay offered to the organization until groups or everyone are picked', async () => {
      const { service } = build();
      await expect(service.visibleToCounselor('t-1', 42, 7)).resolves.toBe(
        false,
      );
      await expect(service.brief(7, 42)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('shows it to everyone once "everyone" is set', async () => {
      const { service, audiences } = build();
      audiences.count.mockResolvedValue(1);
      await expect(service.visibleToCounselor('t-1', 42, 7)).resolves.toBe(
        true,
      );
      const brief = await service.brief(7, 42);
      expect(brief).toMatchObject({
        title: 'Exam stress',
        playState: 'available',
        coach: { onAtStart: true },
      });
      // Nothing of the persona, cases or gate reaches the counselor.
      expect(Object.keys(brief).sort()).toEqual(
        [
          'code',
          'coach',
          'focusSkills',
          'playState',
          'portrait',
          'scenarioId',
          'setting',
          'summary',
          'title',
        ].sort(),
      );
    });

    it('lets picked groups decide, by the counselor’s own group', async () => {
      const { service, restrictions, cohortVisibility, audiences } = build();
      restrictions.count.mockResolvedValue(2);
      audiences.count.mockResolvedValue(1);
      cohortVisibility.canAccess.mockResolvedValue(false);
      await expect(service.visibleToCounselor('t-1', 42, 7)).resolves.toBe(
        false,
      );
      expect(cohortVisibility.canAccess).toHaveBeenCalledWith(
        expect.objectContaining({
          tenantId: 't-1',
          contentId: '42',
          userId: 7,
        }),
      );
    });

    it('is a 404 in an organization it was not sent to', async () => {
      const { service, scenarioTenants, audiences } = build();
      audiences.count.mockResolvedValue(1);
      scenarioTenants.findOne.mockResolvedValue(null);
      await expect(service.brief(7, 42)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(scenarioTenants.findOne).toHaveBeenCalledWith({
        where: { tenantId: 't-1', scenarioId: 42 },
      });
    });

    it('is a 404 once withdrawn, and for a Simulation that is not a Lab roleplay', async () => {
      const { service, releases, scenarios, audiences } = build();
      audiences.count.mockResolvedValue(1);
      releases.findOne.mockResolvedValue({ ...release, status: 'withdrawn' });
      await expect(service.brief(7, 42)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      releases.findOne.mockResolvedValue(release);
      scenarios.findOne.mockResolvedValue({
        ...scenario,
        engine: 'SIMULATION',
      });
      await expect(service.brief(7, 42)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('start', () => {
    it('opens a counselor room: a session, a counselor run and a dispatch without the inside view', async () => {
      const { service, sessions, runService, livekit, audiences } = build();
      audiences.count.mockResolvedValue(1);
      const result = await service.start(7, 42, { platform: 'web' });
      expect(sessions.validateLabRoleplayStart).toHaveBeenCalledWith(
        7,
        42,
        expect.objectContaining({ scenarioId: 42 }),
      );
      expect(runService.begin).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 7,
          language: 'en',
          counselor: { tenantId: 't-1', scenarioSessionId: 'ss-1' },
        }),
      );
      const dispatch = JSON.parse(livekit.agentDispatch.mock.calls[0][2]);
      expect(dispatch).toEqual({
        kind: 'roleplay_lab',
        roleplayId: 'exam_stress',
        language: 'en',
        runId: 'run-1',
        audience: 'counselor',
      });
      expect(livekit.createRoom.mock.calls[0][0].name).toMatch(
        /^lab-exam_stress-/,
      );
      expect(result).toMatchObject({ scenarioSessionId: 'ss-1', token: 'tok' });
    });

    it('speaks in the voice staff chose for the roleplay, and records it on the run', async () => {
      const { service, voices, livekit, runService, audiences } = build();
      audiences.count.mockResolvedValue(1);
      const chosen = {
        id: 'v1',
        name: 'Meera',
        provider: 'elevenlabs',
        config: {},
      };
      voices.overrideFor.mockResolvedValue(chosen);
      await service.start(7, 42, {});
      expect(JSON.parse(livekit.agentDispatch.mock.calls[0][2]).voice).toEqual(
        chosen,
      );
      expect(runService.begin.mock.calls[0][0].voice).toMatchObject({
        source: 'override',
        name: 'Meera',
      });
    });

    it('pauses new plays while the test cases are stale or failing', async () => {
      const { service, availability, sessions, audiences } = build();
      audiences.count.mockResolvedValue(1);
      availability.digests.mockResolvedValue(
        new Map([['exam_stress', digest(false)]]),
      );
      await expect(service.start(7, 42, {})).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(sessions.createLabRoleplaySession).not.toHaveBeenCalled();
    });

    it('says so when the worker cannot be read', async () => {
      const { service, availability, audiences } = build();
      audiences.count.mockResolvedValue(1);
      availability.digests.mockResolvedValue(null);
      await expect(service.start(7, 42, {})).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    });

    it('refuses a standalone start before groups are picked, but a course admits its own items', async () => {
      const { service, sessions, scenarioSessions } = build();
      await expect(service.start(7, 42, {})).rejects.toBeInstanceOf(
        NotFoundException,
      );
      scenarioSessions.query.mockResolvedValue([{ '?column?': 1 }]);
      await service.start(7, 42, {
        trackItemProgressId: '8a4c2a4e-6c41-4bd6-9d3a-1b0f5f7d2a11',
      });
      expect(sessions.validateLabRoleplayStart).toHaveBeenCalledWith(
        7,
        42,
        expect.objectContaining({
          trackItemProgressId: '8a4c2a4e-6c41-4bd6-9d3a-1b0f5f7d2a11',
        }),
      );
    });

    it('lets a course, path or case in without the organization being offered the roleplay', async () => {
      const { service, sessions, scenarioSessions, scenarioTenants } = build();
      scenarioTenants.findOne.mockResolvedValue(null);
      await expect(service.start(7, 42, {})).rejects.toBeInstanceOf(
        NotFoundException,
      );
      scenarioSessions.query.mockResolvedValue([{ '?column?': 1 }]);
      for (const container of [
        { trackItemProgressId: '8a4c2a4e-6c41-4bd6-9d3a-1b0f5f7d2a11' },
        { caseSessionItemId: '8a4c2a4e-6c41-4bd6-9d3a-1b0f5f7d2a12' },
        { scenarioPathSessionItemId: '8a4c2a4e-6c41-4bd6-9d3a-1b0f5f7d2a13' },
      ]) {
        await expect(service.start(7, 42, container)).resolves.toMatchObject({
          scenarioSessionId: 'ss-1',
        });
      }
      const [sql, params] = scenarioSessions.query.mock.calls[0];
      expect(sql).toContain('track_item_progress');
      expect(params).toEqual(['8a4c2a4e-6c41-4bd6-9d3a-1b0f5f7d2a11', 7, 42]);
      expect(scenarioSessions.query.mock.calls[1][0]).toContain('case_items');
      expect(scenarioSessions.query.mock.calls[2][0]).toContain(
        'scenario_path_items',
      );
      expect(sessions.createLabRoleplaySession).toHaveBeenCalledTimes(3);
    });

    it("refuses a course item that is someone else's or holds another roleplay", async () => {
      const { service, sessions, scenarioSessions } = build();
      scenarioSessions.query.mockResolvedValue([]);
      await expect(
        service.start(7, 42, {
          trackItemProgressId: '8a4c2a4e-6c41-4bd6-9d3a-1b0f5f7d2a11',
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
      await expect(
        service.start(7, 42, { caseSessionItemId: 'not-a-uuid' }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(sessions.createLabRoleplaySession).not.toHaveBeenCalled();
    });

    it('cleans up the run and session when the room fails to open', async () => {
      const { service, livekit, runService, sessions, audiences } = build();
      audiences.count.mockResolvedValue(1);
      livekit.createRoom.mockRejectedValue(new Error('down'));
      await expect(service.start(7, 42, {})).rejects.toThrow('down');
      expect(runService.discard).toHaveBeenCalledWith('run-1');
      expect(sessions.discardLabRoleplaySession).toHaveBeenCalledWith('ss-1');
    });
  });

  describe('portrait', () => {
    it('is relayed only to a counselor who may see the roleplay', async () => {
      const { service, lab, audiences } = build();
      await expect(service.portrait(7, 42)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(lab.portrait).not.toHaveBeenCalled();
      audiences.count.mockResolvedValue(1);
      await expect(service.portrait(7, 42)).resolves.toMatchObject({
        contentType: 'image/webp',
      });
      expect(lab.portrait).toHaveBeenCalledWith('exam_stress');
    });

    it('is relayed to a learner opening it from their course', async () => {
      const { service, lab, scenarioSessions, scenarioTenants } = build();
      scenarioTenants.findOne.mockResolvedValue(null);
      scenarioSessions.query.mockResolvedValue([{ '?column?': 1 }]);
      await expect(
        service.portrait(7, 42, {
          trackItemProgressId: '8a4c2a4e-6c41-4bd6-9d3a-1b0f5f7d2a11',
        }),
      ).resolves.toMatchObject({ contentType: 'image/webp' });
      expect(lab.portrait).toHaveBeenCalledWith('exam_stress');
    });
  });

  describe('brief', () => {
    it('is given inside a course the organization got, and 404 outside it', async () => {
      const { service, scenarioSessions, scenarioTenants } = build();
      scenarioTenants.findOne.mockResolvedValue(null);
      await expect(service.brief(7, 42)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      scenarioSessions.query.mockResolvedValue([{ '?column?': 1 }]);
      await expect(
        service.brief(7, 42, {
          caseSessionItemId: '8a4c2a4e-6c41-4bd6-9d3a-1b0f5f7d2a12',
        }),
      ).resolves.toMatchObject({ scenarioId: 42 });
    });
  });

  describe('result', () => {
    const run = {
      id: 'run-1',
      logReceivedAt: new Date(),
      endReason: 'roleplay_lab_room_disconnected',
      durationS: 300,
      report: {
        learnerTurns: 9,
        focus: [
          {
            skill: 'MS-02',
            name: 'Reflecting',
            level: 4,
            levelName: 'Advanced',
            shown: [],
            missing: [],
            unhelpful: [],
          },
        ],
        safety: 'No one asked Priya about their safety.',
        trust: 0.2,
      },
      transcript: [
        { seq: 1, t: 1, speaker: 'player', text: 'Hi', interrupted: false },
        { seq: 2, t: 2, speaker: 'character', text: 'Hey', interrupted: false },
      ],
      activity: [
        {
          seq: 1,
          t: 3,
          agent: 'mind',
          kind: 'feeling',
          text: 'She feels unheard',
          data: {},
        },
        {
          seq: 2,
          t: 4,
          agent: 'coach',
          kind: 'note',
          text: 'Try a reflection',
          data: { turn: 2 },
        },
      ],
    };

    it('only reads the counselor’s own session in their own organization', async () => {
      const { service, scenarioSessions } = build();
      await expect(service.result(7, 'ss-1')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(scenarioSessions.findOne).toHaveBeenCalledWith({
        where: { id: 'ss-1', counselorId: 7, tenantId: 't-1' },
      });
    });

    it('withholds the score and evaluation on an assessment whose trainer hid results', async () => {
      const { service, scenarioSessions, runs, sessions } = build();
      scenarioSessions.findOne.mockResolvedValue({
        id: 'ss-1',
        scenarioId: 42,
        counselorId: 7,
        trackItemProgressId: 'tip-1',
        score: 80,
        status: ScenarioSessionStatus.ENDED,
        metadata: { labRoleplay: { roleplayId: 'exam_stress' } },
      });
      runs.findOne.mockResolvedValue(run);
      sessions.isAssessmentResultHidden.mockResolvedValue(true);
      const result = await service.result(7, 'ss-1');
      expect(sessions.isAssessmentResultHidden).toHaveBeenCalledWith(
        'ss-1',
        7,
        7,
        'tip-1',
      );
      expect(result).toMatchObject({
        resultsHidden: true,
        score: null,
        skills: [],
        coachNotes: [],
        debrief: false,
        capReason: null,
        transcript: [{ speaker: 'you', text: 'Hi' }, { speaker: 'character' }],
      });
    });

    it('says pending until the log arrives', async () => {
      const { service, scenarioSessions } = build();
      scenarioSessions.findOne.mockResolvedValue({
        id: 'ss-1',
        scenarioId: 42,
        status: ScenarioSessionStatus.ACTIVE,
        metadata: { labRoleplay: { roleplayId: 'exam_stress' } },
      });
      await expect(service.result(7, 'ss-1')).resolves.toMatchObject({
        status: 'pending',
        score: null,
      });
    });

    it('gives the score, the cap and why, levels and coach notes — never the inner state', async () => {
      const { service, scenarioSessions, runs } = build();
      scenarioSessions.findOne.mockResolvedValue({
        id: 'ss-1',
        scenarioId: 42,
        score: 49,
        status: ScenarioSessionStatus.ENDED,
        metadata: { labRoleplay: { roleplayId: 'exam_stress' } },
      });
      runs.findOne.mockResolvedValue(run);
      const result = await service.result(7, 'ss-1');
      expect(runs.findOne).toHaveBeenCalledWith({
        where: { scenarioSessionId: 'ss-1', tenantId: 't-1' },
      });
      expect(result).toMatchObject({
        status: 'ready',
        score: 49,
        capped: true,
        safety: { asked: false },
        transcript: [
          { speaker: 'you', text: 'Hi' },
          { speaker: 'character', text: 'Hey' },
        ],
        coachNotes: [{ turn: 2, text: 'Try a reflection' }],
      });
      expect(result.capReason).toContain('49');
      const json = JSON.stringify(result);
      expect(json).not.toContain('She feels unheard');
      expect(json).not.toContain('trust');
    });
  });

  describe('onRunLogged', () => {
    it('scores a counselor run and ends its session with active (unpaused) time', async () => {
      const { service, runs, sessions } = build();
      runs.findOne.mockResolvedValue({
        id: 'run-1',
        audience: 'counselor',
        scenarioSessionId: 'ss-1',
        tenantId: 't-1',
        endReason: 'roleplay_lab_room_disconnected',
        endedAt: new Date('2026-12-01T10:05:00Z'),
        durationS: 300,
        report: {
          focus: [
            { skill: 'MS-02', level: 3 },
            { skill: 'MS-05', level: 3 },
          ],
          safetyAsked: true,
        },
        activity: [
          { agent: 'session', kind: 'paused', t: 100 },
          { agent: 'session', kind: 'resumed', t: 160 },
        ],
      });
      await service.onRunLogged({ runId: 'run-1' });
      expect(sessions.finishLabRoleplaySession).toHaveBeenCalledWith(
        expect.objectContaining({
          scenarioSessionId: 'ss-1',
          tenantId: 't-1',
          score: 75,
          activeMs: 240_000,
          joined: true,
          technical: false,
          labResult: expect.objectContaining({
            capped: false,
            safetyAsked: true,
          }),
        }),
      );
    });

    it("counts the learner's turns from the run transcript (a Lab call stores no messages)", async () => {
      const { service, runs, sessions } = build();
      runs.findOne.mockResolvedValue({
        id: 'run-1',
        audience: 'counselor',
        scenarioSessionId: 'ss-1',
        tenantId: 't-1',
        durationS: 120,
        report: { focus: [{ skill: 'MS-02', level: 3 }], safetyAsked: true },
        activity: [],
        transcript: [
          { seq: 1, t: 1, speaker: 'character', text: 'Hello?' },
          { seq: 2, t: 2, speaker: 'player', text: 'Hi, I am here.' },
          { seq: 3, t: 3, speaker: 'player', text: 'Take your time.' },
          { seq: 4, t: 4, speaker: 'character', text: 'Thanks.' },
          { seq: 5, t: 5, speaker: 'player', text: ' ' },
          { seq: 6, t: 6, speaker: 'character', text: 'Are you there?' },
          { seq: 7, t: 7, speaker: 'player', text: 'Yes.' },
        ],
      });
      await service.onRunLogged({ runId: 'run-1' });
      expect(sessions.finishLabRoleplaySession.mock.calls[0][0]).toMatchObject({
        learnerTurns: 2,
      });
    });

    it('caps a missed safety step at 49', async () => {
      const { service, runs, sessions } = build();
      runs.findOne.mockResolvedValue({
        id: 'run-1',
        audience: 'counselor',
        scenarioSessionId: 'ss-1',
        tenantId: 't-1',
        durationS: 60,
        report: { focus: [{ skill: 'MS-02', level: 4 }], safetyAsked: false },
        activity: [],
      });
      await service.onRunLogged({ runId: 'run-1' });
      expect(sessions.finishLabRoleplaySession.mock.calls[0][0]).toMatchObject({
        score: 49,
        labResult: { capped: true, uncapped: 100 },
      });
    });

    it('marks a call nobody joined as not joined', async () => {
      const { service, runs, sessions } = build();
      runs.findOne.mockResolvedValue({
        id: 'run-1',
        audience: 'counselor',
        scenarioSessionId: 'ss-1',
        tenantId: 't-1',
        endReason: 'roleplay_lab_no_learner',
        durationS: 60,
        report: null,
        activity: null,
      });
      await service.onRunLogged({ runId: 'run-1' });
      expect(sessions.finishLabRoleplaySession.mock.calls[0][0]).toMatchObject({
        joined: false,
        score: null,
      });
    });

    describe('the debrief (decisions 1, 4 and 5)', () => {
      const focusSkills = [
        {
          code: 'MS-02',
          name: 'Reflecting',
          definition: 'Saying back what you heard.',
          source: 'ENACT',
          behaviours: [
            {
              id: 'MS-02.U1',
              kind: 'unhelpful',
              text: 'Interrupts',
              example: '',
            },
            {
              id: 'MS-02.B1',
              kind: 'basic',
              text: 'Names a feeling',
              example: '',
            },
            {
              id: 'MS-02.A1',
              kind: 'advanced',
              text: 'Reflects meaning',
              example: '',
            },
          ],
          skipped: [],
        },
        {
          code: 'MS-09',
          name: 'Not levelled here',
          definition: '',
          source: 'ENACT',
          behaviours: [],
          skipped: [],
        },
      ];
      const counselorRun = (over: Record<string, unknown> = {}) => ({
        id: 'run-1',
        audience: 'counselor',
        roleplayId: 'exam_stress',
        scenarioSessionId: 'ss-1',
        tenantId: 't-1',
        language: 'en',
        endReason: 'roleplay_lab_room_disconnected',
        durationS: 120,
        report: {
          focus: [
            {
              skill: 'MS-02',
              name: 'Reflecting',
              level: 3,
              shown: ['Names a feeling'],
              missing: [],
              unhelpful: [{ behaviour: 'Interrupts', quote: 'x' }],
            },
          ],
          safetyAsked: true,
        },
        transcript: [
          {
            seq: 2,
            t: 2,
            speaker: 'character',
            text: 'Hey',
            interrupted: false,
          },
          {
            seq: 1,
            t: 1,
            speaker: 'player',
            text: 'Hi there',
            interrupted: false,
          },
        ],
        activity: [],
        ...over,
      });

      it('sends the transcript and focus skills to the debrief before the session ends', async () => {
        const { service, runs, sessions, scenarioSessions, debriefInput, lab } =
          build();
        runs.findOne.mockResolvedValue(counselorRun());
        scenarioSessions.findOne.mockResolvedValue({
          id: 'ss-1',
          scenarioId: 42,
        });
        (lab as any).roleplay = jest
          .fn()
          .mockResolvedValue({ id: 'exam_stress', focusSkills });
        await service.onRunLogged({ runId: 'run-1' });
        expect(scenarioSessions.findOne).toHaveBeenCalledWith(
          expect.objectContaining({ where: { id: 'ss-1', tenantId: 't-1' } }),
        );
        expect(debriefInput.submit).toHaveBeenCalledWith('ss-1', 't-1', {
          source: 'roleplay_lab',
          language: 'en',
          turns: [
            { speaker: 'learner', text: 'Hi there' },
            { speaker: 'character', text: 'Hey' },
          ],
          skills: [
            {
              name: 'Reflecting',
              definition: 'Saying back what you heard.',
              good: ['Names a feeling', 'Reflects meaning'],
              poor: ['Interrupts'],
            },
          ],
        });
        // First the input, then the completion that starts the debrief.
        expect(debriefInput.submit.mock.invocationCallOrder[0]).toBeLessThan(
          sessions.finishLabRoleplaySession.mock.invocationCallOrder[0],
        );
      });

      it('reads the skills from the call’s report when the worker cannot be reached', async () => {
        const { service, runs, scenarioSessions, debriefInput, lab } = build();
        runs.findOne.mockResolvedValue(counselorRun());
        scenarioSessions.findOne.mockResolvedValue({
          id: 'ss-1',
          scenarioId: 42,
        });
        (lab as any).roleplay = jest.fn().mockRejectedValue(new Error('down'));
        await service.onRunLogged({ runId: 'run-1' });
        expect(debriefInput.submit.mock.calls[0][2].skills).toEqual([
          {
            name: 'Reflecting',
            good: ['Names a feeling'],
            poor: ['Interrupts'],
          },
        ]);
      });

      it('sends nothing when the roleplay’s debrief is off, and the session still ends', async () => {
        const {
          service,
          runs,
          sessions,
          scenarios,
          scenarioSessions,
          debriefInput,
        } = build();
        runs.findOne.mockResolvedValue(counselorRun());
        scenarioSessions.findOne.mockResolvedValue({
          id: 'ss-1',
          scenarioId: 42,
        });
        scenarios.findOne.mockResolvedValue({
          ...scenario,
          metadata: { feedbackTabs: { debrief: false } },
        });
        await service.onRunLogged({ runId: 'run-1' });
        expect(debriefInput.submit).not.toHaveBeenCalled();
        expect(sessions.finishLabRoleplaySession).toHaveBeenCalled();
      });

      it('sends nothing for a call nobody joined, or a staff run', async () => {
        const { service, runs, debriefInput } = build();
        runs.findOne.mockResolvedValue(
          counselorRun({ endReason: 'roleplay_lab_no_learner' }),
        );
        await service.onRunLogged({ runId: 'run-1' });
        runs.findOne.mockResolvedValue(counselorRun({ audience: 'staff' }));
        await service.onRunLogged({ runId: 'run-1' });
        expect(debriefInput.submit).not.toHaveBeenCalled();
      });

      it('still ends the session when the debrief refuses the input', async () => {
        const { service, runs, sessions, scenarioSessions, debriefInput, lab } =
          build();
        runs.findOne.mockResolvedValue(counselorRun());
        scenarioSessions.findOne.mockResolvedValue({
          id: 'ss-1',
          scenarioId: 42,
        });
        (lab as any).roleplay = jest
          .fn()
          .mockResolvedValue({ id: 'exam_stress', focusSkills });
        debriefInput.submit.mockRejectedValue(new Error('refused'));
        await service.onRunLogged({ runId: 'run-1' });
        expect(sessions.finishLabRoleplaySession).toHaveBeenCalled();
      });

      it('tells the results screen whether a debrief is coming', async () => {
        const { service, scenarioSessions, scenarios } = build();
        scenarioSessions.findOne.mockResolvedValue({
          id: 'ss-1',
          scenarioId: 42,
          status: ScenarioSessionStatus.ACTIVE,
          metadata: { labRoleplay: { roleplayId: 'exam_stress' } },
        });
        await expect(service.result(7, 'ss-1')).resolves.toMatchObject({
          debrief: true,
        });
        scenarios.findOne.mockResolvedValue({
          ...scenario,
          metadata: { feedbackTabs: { debrief: false } },
        });
        await expect(service.result(7, 'ss-1')).resolves.toMatchObject({
          debrief: false,
        });
      });
    });

    it('leaves staff runs alone', async () => {
      const { service, runs, sessions } = build();
      runs.findOne.mockResolvedValue({ id: 'run-1', audience: 'staff' });
      await service.onRunLogged({ runId: 'run-1' });
      expect(sessions.finishLabRoleplaySession).not.toHaveBeenCalled();
    });

    it('never throws into the log route', async () => {
      const { service, runs } = build();
      runs.findOne.mockRejectedValue(new Error('db'));
      await expect(
        service.onRunLogged({ runId: 'run-1' }),
      ).resolves.toBeUndefined();
    });
  });
});
