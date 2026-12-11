import type {
  CoursePilotStageRow,
  ModelUse,
  StageAgent,
  StageCheck,
  StageEvent,
  StageStatus,
} from '../../service/course-pilot-stages-report.service';
import { characterChoiceProblem } from '../service/roleplay-interview-tools.service';
import {
  RoleplayInterviewBrief,
  RoleplayInterviewPlan,
  RoleplayInterviewStatus,
} from '../type/roleplay-interview.type';
import {
  competencyCardShown,
  countStageQuestions,
  isRoleplayPilotStageId,
  resolveRoleplayPilotStage,
  ROLEPLAY_PILOT_MAX_QUESTIONS,
  ROLEPLAY_PILOT_STAGES,
  RoleplayPilotStageId,
} from './roleplay-pilot-stages.util';

/**
 * The Roleplay Agent's Stages tab (platform admins): every stage of one roleplay chat — the four
 * interview stages, the plan, the build and review-and-publish — with what happens there, what
 * code checked and why it passed or is waiting. Course Copilot's Stages tab for one roleplay,
 * in the same shape (CoursePilotStageRow) so the web draws both with one component.
 *
 * Pure and read-only: computed from what the chat already keeps (the brief, the plan, the
 * transcript's question cards and tool results) and the roleplay it built, with the same
 * functions the interview runs, so the tab cannot disagree with the agent.
 */

export interface RoleplayReportMessage {
  role: string;
  createdAt: Date | string;
  metadata: Record<string, any> | null;
  toolCalls?: { id?: string; name: string; input?: any }[] | null;
  toolResults?: { toolUseId?: string; name: string; result?: any }[] | null;
}

/** The saved roleplay, as far as the report reads it. */
export interface RoleplayReportScenario {
  id: number;
  title: string | null;
  status: string;
  competencyId: string | null;
  hasPrompt: boolean;
  languageVoices: number;
  helpful: number;
  unhelpful: number;
  events: number;
  timer: string | null;
  safetyBlocking: string[] | null;
}

export interface RoleplayStagesReport {
  /** Whether the stage machine is on (ROLEPLAY_PILOT_STAGES). */
  staged: boolean;
  sessionStatus: RoleplayInterviewStatus;
  stages: CoursePilotStageRow[];
  models?: ModelUse[];
}

const STAGE_WHAT: Record<RoleplayPilotStageId, string> = {
  learners:
    'Who the learners are and what they should be able to do after the roleplay; a learner ' +
    'profile from the library can fill who they are.',
  skill:
    'The competencies it practises (1–5, from the library). The trainer always picks them on ' +
    'the competency card, so this stage stays open until the card has been shown.',
  client:
    'Who the learner talks to. The agent searches the Character Library; when it finds ' +
    'characters who could play the client, the trainer picks one of them or a new character.',
  practice:
    'Mode, difficulty and duration, then the languages last as a card. Words the trainer ' +
    'already used ("practice", "ten minutes", "in Hindi") are recorded without asking.',
  plan: '',
};

const AGENT_NAME: Record<string, string> = {
  roleplay_interview: 'Interviewer',
  course_copilot_roleplay_plan_critic: 'Plan critic',
  course_copilot_roleplay_fit_check: 'Character fit check',
};

/** Usage rows of this chat, under the helper names the tab shows. */
export function roleplayModelsByAgent(
  usage: {
    task: string;
    provider: string;
    model: string;
    calls: number;
    costUsd: number;
  }[],
): ModelUse[] {
  return usage.map((row) => ({
    agent: AGENT_NAME[row.task] ?? row.task,
    provider: row.provider,
    model: row.model,
    calls: row.calls,
    costUsd: row.costUsd,
  }));
}

const filled = (text: unknown) =>
  typeof text === 'string' && text.trim().length > 0;
const iso = (value: Date | string | null | undefined) =>
  value ? new Date(value).toISOString() : null;
const check = (
  label: string,
  ok: boolean,
  detail?: string,
  whenNot: StageCheck['result'] = 'fail',
): StageCheck => ({
  label,
  result: ok ? 'pass' : whenNot,
  ...(detail ? { detail } : {}),
});

const DIFFICULTY: Record<string, string> = {
  EASY: 'Beginner',
  MEDIUM: 'Intermediate',
  HARD: 'Advanced',
};

function interviewChecks(
  id: RoleplayPilotStageId,
  brief: RoleplayInterviewBrief,
  cardShown: boolean,
): StageCheck[] {
  switch (id) {
    case 'learners':
      return [
        check(
          'Who the learners are',
          filled(brief.learners?.who),
          brief.learnerProfileName
            ? `${brief.learners?.who ?? ''} (profile: ${brief.learnerProfileName})`
            : brief.learners?.who,
        ),
        check('What they should be able to do', filled(brief.goal), brief.goal),
      ];
    case 'skill': {
      const names = brief.competencyNames ?? [];
      const ids = brief.competencyIds ?? [];
      return [
        check(
          'Competencies from the library',
          ids.length > 0 && names.length === ids.length,
          names.join(', ') || undefined,
        ),
        check(
          'The trainer saw the competency card',
          cardShown,
          cardShown ? undefined : 'Held open until the card is shown',
        ),
      ];
    }
    case 'client': {
      const choice = brief.characterChoice;
      const libraryPick = Boolean(brief.client?.characterId);
      const problem = characterChoiceProblem(brief);
      return [
        check(
          'The client is described',
          filled(brief.client?.description) || libraryPick,
          brief.client?.characterName ?? brief.client?.description,
        ),
        check(
          'Character Library searched',
          libraryPick || Boolean(choice?.searched),
          choice?.searched
            ? `${choice.matches} possible match(es)`
            : libraryPick
              ? 'Picked from the library'
              : undefined,
        ),
        check(
          "The trainer's choice",
          problem === null,
          libraryPick
            ? `Library character: ${brief.client?.characterName ?? brief.client?.characterId}`
            : choice?.decision === 'new'
              ? 'A new character'
              : choice?.searched && !choice.matches
                ? 'No match in the library: a new character'
                : problem?.message,
        ),
      ];
    }
    case 'practice':
      return [
        check('Mode', Boolean(brief.mode), brief.mode),
        check(
          'Difficulty',
          Boolean(brief.difficulty),
          brief.difficulty ? DIFFICULTY[brief.difficulty] : undefined,
        ),
        check(
          'Duration',
          typeof brief.lengthMinutes === 'number',
          typeof brief.lengthMinutes === 'number'
            ? `${brief.lengthMinutes} min`
            : undefined,
        ),
        check(
          'Languages',
          Boolean(brief.languages?.length),
          brief.languages?.map((l) => l.label).join(', '),
        ),
      ];
    default:
      return [];
  }
}

/** Why a passed interview stage passed, in one line. */
function passedWhy(
  id: RoleplayPilotStageId,
  brief: RoleplayInterviewBrief,
): string {
  switch (id) {
    case 'learners':
      return `Learners and goal recorded: ${brief.learners?.who ?? ''}.`;
    case 'skill':
      return `Competencies picked on the card: ${(brief.competencyNames ?? []).join(', ')}.`;
    case 'client':
      return brief.client?.characterId
        ? `Library character chosen: ${brief.client?.characterName ?? 'from the library'}.`
        : 'New character, after the Character Library was searched.';
    case 'practice':
      return (
        [
          brief.mode,
          brief.difficulty ? DIFFICULTY[brief.difficulty] : null,
          typeof brief.lengthMinutes === 'number'
            ? `${brief.lengthMinutes} min`
            : null,
          brief.languages?.map((l) => l.label).join(', '),
        ]
          .filter(Boolean)
          .join(' · ') + ' recorded.'
      );
    default:
      return '';
  }
}

interface TurnRecord {
  at: string;
  stage: RoleplayPilotStageId;
  message: RoleplayReportMessage;
}

/**
 * Each assistant turn with the stage it belongs to: the turn's own pilotStage if a future turn
 * records one, else the stage of its own question card (or the plan stage once it carries a
 * plan), else the last stage seen.
 */
function placeTurns(messages: RoleplayReportMessage[]): TurnRecord[] {
  let last: RoleplayPilotStageId = 'learners';
  const out: TurnRecord[] = [];
  for (const message of messages) {
    if (message.role !== 'assistant') continue;
    const meta = message.metadata ?? {};
    const asked = (meta.questions ?? [])
      .map((q: any) => q?.stage)
      .find(isRoleplayPilotStageId);
    const stage: RoleplayPilotStageId = isRoleplayPilotStageId(meta.pilotStage)
      ? meta.pilotStage
      : meta.plan
        ? 'plan'
        : (asked ?? last);
    last = stage;
    out.push({ at: iso(message.createdAt) ?? '', stage, message });
  }
  return out;
}

const short = (text: unknown, max = 220) => {
  const value = String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
};

/** Questions, refused tool calls, replies sent back and critic reviews, by stage. */
function turnEvents(turns: TurnRecord[]): {
  events: Map<RoleplayPilotStageId, StageEvent[]>;
  critic: { at: string; findings: string[] }[];
  toolUse: Map<RoleplayPilotStageId, Map<string, number>>;
} {
  const events = new Map<RoleplayPilotStageId, StageEvent[]>();
  const toolUse = new Map<RoleplayPilotStageId, Map<string, number>>();
  const critic: { at: string; findings: string[] }[] = [];
  const add = (stage: RoleplayPilotStageId, event: StageEvent) =>
    events.set(stage, [...(events.get(stage) ?? []), event]);
  for (const { at, stage, message } of turns) {
    const meta = message.metadata ?? {};
    for (const q of meta.questions ?? []) {
      add(isRoleplayPilotStageId(q?.stage) ? q.stage : stage, {
        at,
        kind: 'question',
        text: short(q?.prompt),
      });
    }
    const uses = toolUse.get(stage) ?? new Map<string, number>();
    for (const call of message.toolCalls ?? []) {
      uses.set(call.name, (uses.get(call.name) ?? 0) + 1);
    }
    toolUse.set(stage, uses);
    for (const entry of message.toolResults ?? []) {
      const result = entry?.result;
      if (!result || result.ok !== false) continue;
      if (result.error === 'not_delivered') {
        add(stage, {
          at,
          kind: 'sent_back',
          text: short(
            (Array.isArray(result.reasons) ? result.reasons : []).join(' ') ||
              result.message,
          ),
        });
      } else if (result.error === 'plan_critique') {
        const findings = (Array.isArray(result.findings) ? result.findings : [])
          .map((f: any) => short(f?.problem, 160))
          .filter(Boolean);
        critic.push({ at, findings });
        add('plan', {
          at,
          kind: 'sent_back',
          text: `Plan critic sent the plan back: ${findings.join('; ')}`,
        });
      } else {
        add(stage, {
          at,
          kind: 'refused',
          text: short(
            `${entry.name} refused (${result.error ?? 'error'})${result.message ? `: ${result.message}` : ''}`,
          ),
        });
      }
    }
  }
  return { events, critic, toolUse };
}

const ran = (status: StageStatus): StageAgent['state'] =>
  status === 'not_reached'
    ? 'not_run'
    : status === 'current'
      ? 'running'
      : 'ran';

/** Pure: the whole report from what the chat keeps. */
export function buildRoleplayStagesReport(input: {
  session: {
    status: RoleplayInterviewStatus;
    brief: RoleplayInterviewBrief | null;
    plan: RoleplayInterviewPlan | null;
    planVersion: number;
    approvedAt: Date | string | null;
    createdAt: Date | string;
  };
  messages: RoleplayReportMessage[];
  scenario: RoleplayReportScenario | null;
  stagesSwitch: boolean;
  criticSwitch: boolean;
  models?: ModelUse[];
}): RoleplayStagesReport {
  const { session, messages, scenario } = input;
  const brief = session.brief ?? {};
  const plan = session.plan ?? null;
  const approved =
    session.status === RoleplayInterviewStatus.APPROVED ||
    Boolean(session.approvedAt);
  const asked = countStageQuestions(messages);
  const cardShown = competencyCardShown(messages);
  const position = resolveRoleplayPilotStage(brief, {
    clientChosen: characterChoiceProblem(brief) === null,
    hasPlan: Boolean(plan),
    asked,
    competencyCardShown: cardShown,
  });
  const turns = placeTurns(messages);
  const { events, critic, toolUse } = turnEvents(turns);
  const firstAt = (stage: RoleplayPilotStageId) =>
    turns.find((t) => t.stage === stage)?.at ?? null;
  const lastAt = (stage: RoleplayPilotStageId) =>
    [...turns].reverse().find((t) => t.stage === stage)?.at ?? null;
  const currentIndex = ROLEPLAY_PILOT_STAGES.findIndex(
    (s) => s.id === position.stage.id,
  );
  const totalAsked = Object.values(asked).reduce((sum, n) => sum + (n ?? 0), 0);

  const stages: CoursePilotStageRow[] = [];

  // ── The interview ─────────────────────────────────────────────────────
  ROLEPLAY_PILOT_STAGES.filter((s) => s.id !== 'plan').forEach(
    (stage, index) => {
      const status: StageStatus =
        index < currentIndex
          ? 'passed'
          : index === currentIndex
            ? 'current'
            : 'not_reached';
      const tools = toolUse.get(stage.id);
      const agents: StageAgent[] = [
        {
          name: 'Interviewer',
          role: 'Asks one choice question at a time and records the answers in the brief',
          state: ran(status),
          ...(tools?.size
            ? {
                detail: [...tools.entries()]
                  .map(([name, n]) => `${name}${n > 1 ? ` ×${n}` : ''}`)
                  .join(', '),
              }
            : {}),
        },
      ];
      if (stage.id === 'client') {
        const searches = [...toolUse.values()].reduce(
          (sum, m) => sum + (m.get('search_characters') ?? 0),
          0,
        );
        agents.push({
          name: 'Character fit check',
          role: 'Ranks library characters against the client description',
          state: searches ? 'ran' : 'not_run',
          ...(searches ? { detail: `${searches} search(es)` } : {}),
        });
      }
      stages.push({
        id: `interview.${stage.id}`,
        title: stage.title,
        group: 'interview',
        status,
        why:
          status === 'passed'
            ? passedWhy(stage.id, brief)
            : status === 'current'
              ? position.missing.length
                ? `Waiting for: ${position.missing.join('; ')}.`
                : 'Everything recorded; the agent proposes the plan next.'
              : 'Not reached yet.',
        what: STAGE_WHAT[stage.id],
        enteredAt: firstAt(stage.id),
        leftAt: status === 'passed' ? lastAt(stage.id) : null,
        questions: {
          asked: asked[stage.id] ?? 0,
          limit: stage.questions ?? 0,
        },
        checks: interviewChecks(stage.id, brief, cardShown),
        agents,
        events: events.get(stage.id) ?? [],
      });
    },
  );

  // ── The plan ──────────────────────────────────────────────────────────
  const planStatus: StageStatus = approved
    ? 'passed'
    : plan
      ? 'current'
      : 'not_reached';
  const planChecks: StageCheck[] = [];
  if (plan) {
    // A plan is only saved once it passes validatePlan, so a stored plan has passed it.
    planChecks.push(
      check(
        'Passed the code checks when proposed',
        true,
        'Character sheet, scenario, roleplay type, 2–5 moments, 3–8 states with score ranges',
      ),
      check(
        'Roleplay type',
        Boolean(plan.roleplayType?.id),
        plan.roleplayType?.name,
        'warn',
      ),
      check(
        'Learning moments',
        (plan.learningMoments?.length ?? plan.moments?.length ?? 0) > 0,
        String(plan.learningMoments?.length ?? plan.moments?.length ?? 0),
      ),
      check(
        'States',
        (plan.states?.length ?? 0) > 0,
        (plan.states ?? [])
          .map((s: any) => s?.name)
          .filter(Boolean)
          .join(' → '),
      ),
      check(
        'Opening line',
        filled(plan.openingLine),
        short(plan.openingLine, 160),
      ),
    );
  }
  planChecks.push(
    check(
      'Interview questions within the limit',
      totalAsked <= ROLEPLAY_PILOT_MAX_QUESTIONS,
      `${totalAsked} of ${ROLEPLAY_PILOT_MAX_QUESTIONS}`,
      'warn',
    ),
  );
  stages.push({
    id: 'plan',
    title: 'The plan',
    group: 'plan',
    status: planStatus,
    why: approved
      ? `Plan v${session.planVersion} approved by the trainer.`
      : plan
        ? `Plan v${session.planVersion} is waiting for the trainer to approve it.`
        : 'No plan yet: the interview is still running.',
    what:
      'The agent proposes the plan: roleplay type, scenario, character sheet, learning moments, ' +
      'states ladder and opening line. Code checks it; the plan critic reads the first plan of ' +
      'each turn before the trainer sees it and sends it back once if it finds problems.',
    enteredAt: firstAt('plan'),
    leftAt: approved ? iso(session.approvedAt) : null,
    checks: planChecks,
    agents: [
      {
        name: 'Plan critic',
        role: 'Reads the plan against the brief before the trainer sees it; blocking problems go back to the agent',
        state: !input.criticSwitch ? 'off' : plan ? 'ran' : 'not_run',
        ...(input.criticSwitch && plan
          ? {
              detail: critic.length
                ? `Sent the plan back ${critic.length} time(s)`
                : 'Did not send the plan back',
            }
          : {}),
      },
    ],
    events: events.get('plan') ?? [],
  });

  // ── The build ─────────────────────────────────────────────────────────
  const built = approved && Boolean(scenario);
  const buildChecks: StageCheck[] = scenario
    ? [
        check('Title', filled(scenario.title), scenario.title ?? undefined),
        check('Competency', Boolean(scenario.competencyId)),
        check('Role instruction', scenario.hasPrompt),
        check(
          'Languages with a voice',
          scenario.languageVoices > 0,
          String(scenario.languageVoices),
        ),
        check(
          'Assessment rubric',
          scenario.helpful + scenario.unhelpful > 0,
          `${scenario.helpful} to do, ${scenario.unhelpful} to avoid`,
        ),
        check('Events', scenario.events > 0, String(scenario.events), 'info'),
        check(
          'Timer',
          Boolean(scenario.timer),
          scenario.timer ?? 'Off',
          'info',
        ),
      ]
    : [];
  const buildFailed = buildChecks.some((c) => c.result === 'fail');
  const buildStatus: StageStatus = !approved
    ? 'not_reached'
    : !scenario
      ? 'current'
      : buildFailed
        ? 'warning'
        : 'passed';
  stages.push({
    id: 'build',
    title: 'Build the roleplay',
    group: 'build',
    status: buildStatus,
    why: !approved
      ? 'Not reached yet.'
      : !scenario
        ? 'Approved; the roleplay has not been saved yet.'
        : buildFailed
          ? `Saved, but missing: ${buildChecks
              .filter((c) => c.result === 'fail')
              .map((c) => c.label.toLowerCase())
              .join(', ')}.`
          : `Built and saved as roleplay ${scenario.id}.`,
    what:
      'In the browser, each field is written from the approved plan (name, opening line and ' +
      'moments kept word for word). Code checks every field and repairs or shortens it once; ' +
      'the Assessment Designer turns the plan into the rubric and picks library events.',
    enteredAt: iso(session.approvedAt),
    leftAt: null,
    checks: buildChecks,
    agents: [
      {
        name: 'Field writers',
        role: 'One writer per field: description, persona, role instruction, backstory, knowledge, reminders, opening lines, voices, states',
        state: ran(buildStatus),
      },
      {
        name: 'Assessment Designer',
        role: 'Turns helpful and unhelpful behaviours into the rubric; picks library events',
        state: ran(buildStatus),
      },
      {
        name: 'Field check and repair',
        role: 'Code checks each field (length, completeness, item counts); one repair, then shortening',
        state: ran(buildStatus),
      },
    ],
    events: [],
  });

  // ── Review and publish ─────────────────────────────────────────────────
  const blocking = scenario?.safetyBlocking ?? [];
  const published = scenario?.status === 'ACTIVE';
  const publishStatus: StageStatus = !built
    ? 'not_reached'
    : published
      ? 'passed'
      : blocking.length
        ? 'failed'
        : 'current';
  stages.push({
    id: 'publish',
    title: 'Review and publish',
    group: 'publish',
    status: publishStatus,
    why: !built
      ? 'Not reached yet.'
      : published
        ? 'Published.'
        : blocking.length
          ? `Publish blocked: ${blocking.length} safety problem(s) on record.`
          : 'No safety problem on record; ready to publish.',
    what:
      'The consistency reviewer rewrites fields that contradict the plan once (never blocks). ' +
      'The safety reviewer and code checks flag real safety problems; those block Publish, on ' +
      'the server, until they are fixed and Check again passes.',
    enteredAt: null,
    leftAt: null,
    checks: built
      ? [
          ...(blocking.length
            ? blocking.map((line) => check('Safety problem', false, line))
            : [check('No open safety problems', true)]),
          check('Published', published, scenario?.status, 'info'),
        ]
      : [],
    agents: [
      {
        name: 'Consistency reviewer',
        role: 'Finds fields that contradict the plan; each is rewritten once',
        state: ran(publishStatus),
      },
      {
        name: 'Safety reviewer',
        role: 'Finds content that could harm a learner or teach unsafe practice; picks trigger warnings',
        state: ran(publishStatus),
        ...(blocking.length ? { detail: `${blocking.length} blocking` } : {}),
      },
    ],
    events: [],
  });

  return {
    staged: input.stagesSwitch,
    sessionStatus: session.status,
    stages,
    ...(input.models ? { models: input.models } : {}),
  };
}
