import { Injectable, Optional } from '@nestjs/common';
import { LoggerService } from 'src/logger/logger.service';
import { LlmTask } from '../enum/llm-task.enum';
import { TriggerWarningsRepository } from '../repository/trigger-warnings.repository';
import {
  codeReviewProblems,
  MAX_CONSISTENCY_PROBLEMS,
  planForReview,
  MAX_REVIEW_PROBLEMS,
  parseReviewProblems,
  parseTriggerWarningIds,
  ReviewedRoleplay,
  reviewedRoleplayFromScenario,
  ReviewProblem,
  reviewProblemText,
  roleplayForReview,
  ReviewTriggerWarning,
} from '../util/agent-builder-review.util';
import { AutofillService } from './autofill.service';
import { ScenarioSharedService } from './scenario-shared.service';

const CONSISTENCY_PROMPT = 'agent_builder_consistency_review';
const SAFETY_PROMPT = 'agent_builder_safety_review';
const MAX_PLAN_CHARS = 8000;

export interface AgentBuilderReview {
  problems: ReviewProblem[];
  /** Every library trigger warning the roleplay needs, the ones already set included. */
  triggerWarnings: ReviewTriggerWarning[];
  /** A reviewer call failed: the review is incomplete, not clean. */
  incomplete: boolean;
}

/**
 * Roleplay Pilot phase 3: the Consistency and Safety reviewers of a built roleplay, run side by
 * side, plus the checks code makes itself (agent-builder-review.util). The reviewers find
 * problems; the wizard rewrites the named fields once and reviews again, and a safety problem
 * still blocking then disables Publish.
 */
@Injectable()
export class AgentBuilderReviewService {
  private readonly logger = LoggerService.getInstance(
    AgentBuilderReviewService.name,
  );

  constructor(
    private readonly autofillService: AutofillService,
    private readonly triggerWarningsRepository: TriggerWarningsRepository,
    @Optional()
    private readonly scenarioSharedService?: ScenarioSharedService,
  ) {}

  /**
   * The safety problems a saved roleplay still has (Course Copilot's publish gate: the build
   * flagged it, the trainer may have fixed it since). Null when it could not be checked, so the
   * caller keeps what the build found rather than taking silence for a pass.
   */
  async blockingForSavedScenario(scenarioId: number): Promise<string[] | null> {
    const saved = await this.scenarioSharedService
      ?.getAdminScenario(scenarioId)
      .catch(() => null);
    if (!saved) return null;
    const flat = { ...((saved as any).metadata ?? {}), ...(saved as any) };
    const result = await this.review({
      roleplay: reviewedRoleplayFromScenario(flat),
      consistency: false,
    }).catch(() => null);
    if (!result || result.incomplete) return null;
    return result.problems
      .filter((p) => p.severity === 'blocking')
      .map(reviewProblemText);
  }

  async review(input: {
    plan?: Record<string, any>;
    roleplay: ReviewedRoleplay;
    consistency?: boolean;
  }): Promise<AgentBuilderReview> {
    const { roleplay } = input;
    const plan = input.plan
      ? JSON.stringify(planForReview(input.plan)).slice(0, MAX_PLAN_CHARS)
      : '';
    const library = await this.triggerWarningLibrary();
    const roleplayJson = roleplayForReview(roleplay);
    let incomplete = false;
    const failed = (reviewer: string) => (error: unknown) => {
      incomplete = true;
      this.logger.warn(
        `[AGENT_BUILDER_REVIEW] ${reviewer} review failed: ${(error as Error)?.message}`,
      );
      return null;
    };

    const [consistencyRaw, safetyRaw] = await Promise.all([
      input.consistency !== false && plan
        ? this.autofillService
            .generateContentFromPrompt(
              CONSISTENCY_PROMPT,
              {
                plan,
                roleplay: roleplayJson,
                maxProblems: String(MAX_CONSISTENCY_PROBLEMS),
              },
              true,
              undefined,
              undefined,
              undefined,
              LlmTask.AGENT_BUILDER_CONSISTENCY_REVIEW,
            )
            .catch(failed('consistency'))
        : Promise.resolve(null),
      this.autofillService
        .generateContentFromPrompt(
          SAFETY_PROMPT,
          {
            plan: plan || '(no plan: the roleplay was written by hand)',
            roleplay: roleplayJson,
            triggerWarnings:
              library.map((w) => `${w.id} | ${w.name}`).join('\n') || '(empty)',
            maxProblems: String(MAX_REVIEW_PROBLEMS),
          },
          true,
          undefined,
          undefined,
          undefined,
          LlmTask.AGENT_BUILDER_SAFETY_REVIEW,
        )
        .catch(failed('safety')),
    ]);

    const needed = new Set([
      ...parseTriggerWarningIds(safetyRaw, library),
      ...(roleplay.triggerWarningIds ?? []).filter((id) =>
        library.some((w) => w.id === id),
      ),
    ]);
    const set = new Set(roleplay.triggerWarningIds ?? []);
    const missing = library.filter((w) => needed.has(w.id) && !set.has(w.id));
    const expectedName =
      typeof input.plan?.characterSheet?.name === 'string'
        ? input.plan.characterSheet.name
        : undefined;

    const problems = [
      ...codeReviewProblems(roleplay, {
        expectedName,
        missingTriggerWarnings: missing.map((w) => w.name),
      }),
      ...(safetyRaw ? parseReviewProblems(safetyRaw, 'safety') : []),
      ...(consistencyRaw
        ? parseReviewProblems(consistencyRaw, 'consistency').filter(
            // A roleplay without states stays on the default main prompt by design (Course
            // Copilot builds them when no states were planned): missing states are not a gap.
            (p) => p.field !== 'states' || Boolean(roleplay.states?.length),
          )
        : []),
    ].sort((a, b) =>
      a.severity === b.severity ? 0 : a.severity === 'blocking' ? -1 : 1,
    );

    return {
      problems,
      triggerWarnings: library.filter((w) => needed.has(w.id)),
      incomplete,
    };
  }

  private async triggerWarningLibrary(): Promise<ReviewTriggerWarning[]> {
    const rows = await this.triggerWarningsRepository
      .find({ select: ['id', 'name'], order: { name: 'ASC' } })
      .catch(() => []);
    return rows.map((r) => ({ id: r.id, name: r.name }));
  }
}
