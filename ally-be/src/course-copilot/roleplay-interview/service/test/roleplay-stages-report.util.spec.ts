import { buildRoleplayStagesReport } from '../../util/roleplay-pilot-stages-report.util';
import {
  RoleplayInterviewBrief,
  RoleplayInterviewStatus,
} from '../../type/roleplay-interview.type';

const at = (minute: number) => new Date(Date.UTC(2026, 11, 11, 10, minute));

const fullBrief: RoleplayInterviewBrief = {
  learners: { who: 'School counsellors' },
  goal: 'Explain counselling to a sceptical parent',
  competencyIds: ['c1', 'c2'],
  competencyNames: ['Building rapport', 'Involving family'],
  client: { description: 'A guarded mother', characterId: undefined },
  characterChoice: { searched: true, matches: 2, decision: 'new' },
  mode: 'practice' as any,
  difficulty: 'MEDIUM',
  lengthMinutes: 10,
  languages: [{ languageId: 'l1', label: 'English (India)', code: 'en-IN' }],
};

const competencyCard = {
  role: 'assistant',
  createdAt: at(2),
  metadata: {
    questions: [
      { field: 'competencyIds', stage: 'skill', prompt: 'Which competencies?' },
    ],
  },
};

const plan: any = {
  version: 2,
  title: 'Talking with a sceptical parent',
  roleplayType: { id: 't1', name: 'Resistant client', reason: 'r' },
  learningMoments: [{}, {}, {}],
  moments: ['a', 'b', 'c'],
  states: [{ name: 'Rupture' }, { name: 'Guarded' }, { name: 'Ready to end' }],
  openingLine: 'Why am I here?',
  passCriteria: { helpful: [], unhelpful: [] },
};

const scenario = {
  id: 176,
  title: 'Talking with a sceptical parent',
  status: 'DRAFT',
  competencyId: 'c1',
  hasPrompt: true,
  languageVoices: 1,
  helpful: 6,
  unhelpful: 4,
  events: 2,
  timer: '00:12:00',
  safetyBlocking: null as string[] | null,
};

describe('buildRoleplayStagesReport', () => {
  it('holds the competency stage open, with the reason, until the card has been shown', () => {
    const report = buildRoleplayStagesReport({
      session: {
        status: RoleplayInterviewStatus.INTERVIEWING,
        brief: { ...fullBrief, characterChoice: undefined },
        plan: null,
        planVersion: 0,
        approvedAt: null,
        createdAt: at(0),
      },
      messages: [],
      scenario: null,
      stagesSwitch: true,
      criticSwitch: true,
    });
    const byId = Object.fromEntries(report.stages.map((s) => [s.id, s]));
    expect(byId['interview.learners'].status).toBe('passed');
    expect(byId['interview.skill'].status).toBe('current');
    expect(byId['interview.skill'].why).toMatch(/competency card/);
    expect(
      byId['interview.skill'].checks.find((c) => c.label.includes('card'))
        ?.result,
    ).toBe('fail');
    expect(byId['interview.client'].status).toBe('not_reached');
    expect(byId.plan.status).toBe('not_reached');
  });

  it('says why each stage passed, and places refusals, send-backs and critic reviews', () => {
    const report = buildRoleplayStagesReport({
      session: {
        status: RoleplayInterviewStatus.APPROVED,
        brief: fullBrief,
        plan,
        planVersion: 2,
        approvedAt: at(9),
        createdAt: at(0),
      },
      messages: [
        competencyCard,
        {
          role: 'assistant',
          createdAt: at(4),
          metadata: { pilotStage: 'client' },
          toolCalls: [{ name: 'search_characters' }],
          toolResults: [
            {
              name: 'ask_trainer',
              result: {
                ok: false,
                error: 'out_of_stage',
                message: 'later stage',
              },
            },
            {
              name: 'finish_turn',
              result: {
                ok: false,
                error: 'not_delivered',
                reasons: ['Reply was empty'],
              },
            },
          ],
        },
        {
          role: 'assistant',
          createdAt: at(8),
          metadata: { plan },
          toolResults: [
            {
              name: 'propose_plan',
              result: {
                ok: false,
                error: 'plan_critique',
                findings: [{ problem: 'Mode does not match the brief' }],
              },
            },
          ],
        },
      ],
      scenario,
      stagesSwitch: true,
      criticSwitch: true,
      models: [],
    });
    const byId = Object.fromEntries(report.stages.map((s) => [s.id, s]));
    for (const id of [
      'interview.learners',
      'interview.skill',
      'interview.client',
      'interview.practice',
      'plan',
      'build',
    ]) {
      expect(byId[id].status).toBe('passed');
    }
    expect(byId['interview.skill'].why).toBe(
      'Competencies picked on the card: Building rapport, Involving family.',
    );
    expect(byId['interview.client'].why).toMatch(/New character/);
    expect(byId['interview.client'].events.map((e) => e.kind)).toEqual([
      'refused',
      'sent_back',
    ]);
    expect(
      byId['interview.client'].agents.find(
        (a) => a.name === 'Character fit check',
      )?.state,
    ).toBe('ran');
    expect(byId.plan.agents[0].detail).toBe('Sent the plan back 1 time(s)');
    expect(byId.plan.events[0].text).toMatch(/Mode does not match/);
    expect(byId.build.why).toBe('Built and saved as roleplay 176.');
    expect(byId.publish.status).toBe('current');
  });

  it('shows Publish blocked with each stored safety problem', () => {
    const report = buildRoleplayStagesReport({
      session: {
        status: RoleplayInterviewStatus.APPROVED,
        brief: fullBrief,
        plan,
        planVersion: 2,
        approvedAt: at(9),
        createdAt: at(0),
      },
      messages: [competencyCard],
      scenario: { ...scenario, safetyBlocking: ['Safety — scoring: x'] },
      stagesSwitch: true,
      criticSwitch: false,
    });
    const publish = report.stages.find((s) => s.id === 'publish')!;
    expect(publish.status).toBe('failed');
    expect(publish.checks[0]).toEqual({
      label: 'Safety problem',
      result: 'fail',
      detail: 'Safety — scoring: x',
    });
    expect(report.stages.find((s) => s.id === 'plan')!.agents[0].state).toBe(
      'off',
    );
  });
});
