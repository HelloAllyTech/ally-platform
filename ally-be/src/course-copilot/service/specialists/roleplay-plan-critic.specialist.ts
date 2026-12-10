import { Injectable } from '@nestjs/common';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import {
  COURSE_COPILOT_AI_TASKS,
  COURSE_COPILOT_PROMPTS,
} from '../../constants/course-copilot.constants';
import {
  RoleplayInterviewBrief,
  RoleplayInterviewPlan,
} from '../../roleplay-interview/type/roleplay-interview.type';
import { SpecialistLlmService } from './specialist-llm.service';
import { asArray, asText, isRecord } from './specialist.util';

/** At most this many findings: few enough for the agent to act on in one revision. */
export const ROLEPLAY_PLAN_CRITIC_MAX_FINDINGS = 6;
/** Findings only: room for reasoning over one plan. */
const ROLEPLAY_PLAN_CRITIC_MAX_TOKENS = 8_000;

export interface RoleplayPlanFinding {
  severity: 'blocking' | 'advisory';
  problem: string;
  fix: string;
}

/**
 * Roleplay Pilot phase 3, the plan's critic: reads the Roleplay Agent's proposed plan against
 * the trainer's brief before the trainer sees it. It finds problems and never writes; the agent
 * revises from the blocking ones (RoleplayInterviewToolsService.proposePlan). The plan's code
 * checks (validatePlan) already ran: this judges what code cannot.
 */
@Injectable()
export class RoleplayPlanCriticSpecialist {
  constructor(private readonly llm: SpecialistLlmService) {}

  async critique(input: {
    brief: RoleplayInterviewBrief;
    plan: RoleplayInterviewPlan;
    usageMetadata?: Record<string, any>;
  }): Promise<RoleplayPlanFinding[]> {
    const { data } = await this.llm.runJson({
      specialist: 'roleplay_plan_critic',
      promptCode: COURSE_COPILOT_PROMPTS.ROLEPLAY_PLAN_CRITIC,
      taskId: COURSE_COPILOT_AI_TASKS.ROLEPLAY_PLAN_CRITIC,
      task: LlmTask.COURSE_COPILOT_ROLEPLAY_PLAN_CRITIC,
      maxTokens: ROLEPLAY_PLAN_CRITIC_MAX_TOKENS,
      usageMetadata: input.usageMetadata ?? {},
      variables: {
        brief: JSON.stringify(compactBriefForCritic(input.brief)),
        plan: JSON.stringify(compactPlanForCritic(input.plan)),
        maxFindings: String(ROLEPLAY_PLAN_CRITIC_MAX_FINDINGS),
      },
    });
    return normaliseRoleplayPlanFindings(data);
  }
}

/** What the critic needs of the brief: who learns, what, in which mode, how hard, how long. */
export function compactBriefForCritic(brief: RoleplayInterviewBrief) {
  return {
    learners: brief.learners,
    learnerProfile: brief.learnerProfileName,
    goal: brief.goal,
    competencies: brief.competencyNames,
    behaviours: brief.behaviours,
    client: brief.client?.description ?? brief.client?.characterName,
    mode: brief.mode,
    difficulty: brief.difficulty,
    lengthMinutes: brief.lengthMinutes,
    setting: brief.setting,
    notes: brief.notes,
  };
}

/** The plan without its derived parts (supports, version). */
export function compactPlanForCritic(plan: RoleplayInterviewPlan) {
  return {
    title: plan.title,
    characterSheet: plan.characterSheet,
    scenario: plan.scenario,
    learningMoments: plan.learningMoments ?? plan.moments,
    temptations: plan.temptations,
    states: plan.states,
    passCriteria: {
      helpful: plan.passCriteria?.helpful ?? [],
      unhelpful: plan.passCriteria?.unhelpful ?? [],
    },
    openingLine: plan.openingLine,
  };
}

/** Pure: raw model JSON → findings, blocking first, capped. Exported for tests. */
export function normaliseRoleplayPlanFindings(
  raw: Record<string, any>,
): RoleplayPlanFinding[] {
  const findings: RoleplayPlanFinding[] = [];
  const seen = new Set<string>();
  for (const entry of asArray(raw?.findings ?? raw?.problems).filter(
    isRecord,
  )) {
    const problem = asText(entry.problem).trim().slice(0, 300);
    if (!problem || seen.has(problem.toLowerCase())) continue;
    seen.add(problem.toLowerCase());
    findings.push({
      severity:
        asText(entry.severity).toLowerCase() === 'blocking'
          ? 'blocking'
          : 'advisory',
      problem,
      fix: asText(entry.fix).trim().slice(0, 300),
    });
  }
  return findings
    .sort((a, b) =>
      a.severity === b.severity ? 0 : a.severity === 'blocking' ? -1 : 1,
    )
    .slice(0, ROLEPLAY_PLAN_CRITIC_MAX_FINDINGS);
}
