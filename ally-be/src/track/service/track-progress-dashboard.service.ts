import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ExecutionManager } from 'src/common/execution/execution-manager';
import { SessionItemStatus } from 'src/common/type/common.type';
import { TrackEnrollmentRepository } from '../repository/track-enrollment.repository';
import { TrackItemProgressRepository } from '../repository/track-item-progress.repository';
import {
  RoleplayFeedbackRow,
  TrackProgressDashboardRepository,
} from '../repository/track-progress-dashboard.repository';
import { TrackSharedService } from './track-shared.service';
import {
  TRACK_PROGRESS_MIN_SKILL_SAMPLE,
  TRACK_PROGRESS_SKILL_DEMONSTRATED_PCT,
  TRACK_PROGRESS_LAB_SKILL_DEMONSTRATED_LEVEL,
} from '../constants/track.constant';
import {
  SkillFeedbackClassification,
  TrackProgressDashboard,
  TrackSkillCategoryFeedback,
  TrackLabSkillFeedback,
} from '../type/track-progress-dashboard.type';

/**
 * A learner's progress-and-feedback dashboard for one course: percent
 * complete plus consolidated skill feedback across every ROLEPLAY session
 * evaluated so far. A new sibling to TrackEnrollmentService rather than a
 * method on it — the track module already splits by concern
 * (TrackProgressService, TrackQuizService, TrackJournalService,
 * TrackAnnotationService, TrackGameService, TrackEnrollmentService), and this
 * is a distinct read-model composition, not enrollment/progression logic.
 */
@Injectable()
export class TrackProgressDashboardService {
  constructor(
    private readonly trackEnrollmentRepository: TrackEnrollmentRepository,
    private readonly trackItemProgressRepository: TrackItemProgressRepository,
    private readonly trackSharedService: TrackSharedService,
    private readonly trackProgressDashboardRepository: TrackProgressDashboardRepository,
  ) {}

  async getDashboard(trackId: string): Promise<TrackProgressDashboard> {
    const userId = this.requireUserId();
    const structure =
      await this.trackSharedService.getTrackWithStructure(trackId);

    // Unlike getTrackDetailForLearner, which lets a non-enrolled learner
    // browse a course, progress with no enrollment is meaningless — always
    // require it here.
    const enrollment = await this.trackEnrollmentRepository.findByTrackAndUser(
      trackId,
      userId,
    );
    if (!enrollment) {
      throw new ForbiddenException('You are not enrolled in this track');
    }

    const progressRows =
      await this.trackItemProgressRepository.findByEnrollmentId(enrollment.id);
    const progressByItemId = new Map(
      progressRows.map((row) => [row.trackItemId, row]),
    );
    const localizedTrackTitle =
      enrollment.languageCode === 'hi'
        ? 'तनाव कम करने की बुनियाद'
        : structure.title;
    const localizedSectionTitleById = new Map(
      structure.sections.map((section) => [
        section.id,
        enrollment.languageCode === 'hi' && section.title === 'Section 1'
          ? 'खंड 1'
          : section.title,
      ]),
    );
    const localizedItemTitleById = new Map(
      structure.sections.flatMap((section) =>
        section.items.map((item) => [
          item.id,
          enrollment.languageCode === 'hi' && item.id === 'item-1'
            ? 'अभ्यास: नाराज़ ग्राहक'
            : undefined,
        ]),
      ),
    );

    const sections = structure.sections.map((section) => {
      const totalItems = section.items.length;
      const completedItems = section.items.filter(
        (item) =>
          progressByItemId.get(item.id)?.status === SessionItemStatus.COMPLETED,
      ).length;
      return {
        id: section.id,
        title: localizedSectionTitleById.get(section.id) ?? section.title,
        order: section.order,
        completedItems,
        totalItems,
      };
    });

    const [judgedRows, labRows] = await Promise.all([
      this.trackProgressDashboardRepository.getRoleplayFeedback(enrollment.id),
      this.trackProgressDashboardRepository.getLabRoleplayFeedback(
        enrollment.id,
      ),
    ]);
    // Lab calls join the session list and the average score, oldest first like
    // the judged ones. Their skills are the Lab's levels, shown on their own
    // (labSkills), never mixed into the judged percentage categories.
    const roleplayRows = [...judgedRows, ...labRows].sort((a, b) =>
      (a.occurredAt ?? '').localeCompare(b.occurredAt ?? ''),
    );

    const evaluatedScores = roleplayRows
      .map((row) => row.sessionScore)
      .filter((score): score is number => score !== null);

    return {
      trackId: structure.id,
      title: localizedTrackTitle,
      trackEnrollmentId: enrollment.id,
      totalItems: structure.totalItems,
      completedItems: enrollment.completedItems,
      completionPct:
        structure.totalItems > 0
          ? Math.round((enrollment.completedItems / structure.totalItems) * 100)
          : 0,
      startedAt: enrollment.startedAt?.toISOString() ?? null,
      completedAt: enrollment.completedAt?.toISOString() ?? null,
      lastActivityAt: enrollment.lastActivityAt?.toISOString() ?? null,
      sections,
      // A Lab call that rated skills counts as evaluated, like a judged one.
      evaluatedRoleplaySessionCount:
        judgedRows.length +
        labRows.filter((row) => (row.labSkills?.length ?? 0) > 0).length,
      // `averageCompositeScore` / `compositeScore` keep their wire names — a
      // released ally-web build reads both keys verbatim — but now carry the
      // learner's own roleplay score (see RoleplayFeedbackRow.sessionScore),
      // so this dashboard agrees with Roleplay Logs, Track Overview and the
      // score that gated the item instead of reporting the actor-evaluation
      // composite as the learner's score.
      averageCompositeScore: evaluatedScores.length
        ? Math.round(
            evaluatedScores.reduce((sum, score) => sum + score, 0) /
              evaluatedScores.length,
          )
        : null,
      skillCategories: this.aggregateSkillCategories(judgedRows),
      labSkills: this.aggregateLabSkills(labRows),
      roleplaySessions: roleplayRows.map((row) => ({
        trackItemId: row.trackItemId,
        trackItemTitle:
          localizedItemTitleById.get(row.trackItemId) ?? row.trackItemTitle,
        scenarioSessionId: row.scenarioSessionId,
        compositeScore: row.sessionScore,
        occurredAt: row.occurredAt,
        evaluationMarkdown: row.evaluationMarkdown,
        isLabRoleplay: row.isLabRoleplay === true,
      })),
    };
  }

  /**
   * Groups by the raw category string (both skillCoverage label generations
   * can appear — see TrackProgressDashboardRepository), averages the
   * percentage per category, and classifies per TRACK_PROGRESS_MIN_SKILL_SAMPLE
   * / TRACK_PROGRESS_SKILL_DEMONSTRATED_PCT. Order is first-seen across
   * sessions (oldest first) — no hardcoded canonical ordering, since a
   * fixed 3-category grid would falsely imply every tenant's data uses the
   * current label generation.
   */
  /**
   * One entry per Lab skill code across the learner's Lab calls (oldest first,
   * so first-seen order and the latest level fall out of one pass). The name
   * is the most recent one the Lab gave. Classified like the judged categories:
   * too few calls reads `insufficient_data`, whatever the level.
   */
  private aggregateLabSkills(
    rows: RoleplayFeedbackRow[],
  ): TrackLabSkillFeedback[] {
    const bySkill = new Map<
      string,
      {
        name: string | null;
        sum: number;
        count: number;
        latestLevel: number;
        latestLevelName: string | null;
      }
    >();
    for (const row of rows) {
      for (const entry of row.labSkills ?? []) {
        const bucket = bySkill.get(entry.skill) ?? {
          name: null,
          sum: 0,
          count: 0,
          latestLevel: entry.level,
          latestLevelName: null,
        };
        bucket.sum += entry.level;
        bucket.count += 1;
        bucket.name = entry.name ?? bucket.name;
        bucket.latestLevel = entry.level;
        bucket.latestLevelName = entry.levelName;
        bySkill.set(entry.skill, bucket);
      }
    }

    return Array.from(bySkill.entries()).map(([skill, b]) => {
      const averageLevel = Math.round((b.sum / b.count) * 10) / 10;
      const classification: SkillFeedbackClassification =
        b.count < TRACK_PROGRESS_MIN_SKILL_SAMPLE
          ? 'insufficient_data'
          : averageLevel >= TRACK_PROGRESS_LAB_SKILL_DEMONSTRATED_LEVEL
            ? 'demonstrated'
            : 'needs_practice';
      return {
        skill,
        name: b.name ?? skill,
        averageLevel,
        latestLevel: b.latestLevel,
        latestLevelName: b.latestLevelName,
        sampleSize: b.count,
        classification,
      };
    });
  }

  private aggregateSkillCategories(
    rows: RoleplayFeedbackRow[],
  ): TrackSkillCategoryFeedback[] {
    const byCategory = new Map<string, { sum: number; count: number }>();
    for (const row of rows) {
      for (const entry of row.skillCoverage ?? []) {
        const bucket = byCategory.get(entry.category) ?? { sum: 0, count: 0 };
        bucket.sum += entry.percentage;
        bucket.count += 1;
        byCategory.set(entry.category, bucket);
      }
    }

    return Array.from(byCategory.entries()).map(
      ([category, { sum, count }]) => {
        const averagePercentage = Math.round(sum / count);
        const classification: SkillFeedbackClassification =
          count < TRACK_PROGRESS_MIN_SKILL_SAMPLE
            ? 'insufficient_data'
            : averagePercentage >= TRACK_PROGRESS_SKILL_DEMONSTRATED_PCT
              ? 'demonstrated'
              : 'needs_practice';
        return {
          category,
          averagePercentage,
          sampleSize: count,
          classification,
        };
      },
    );
  }

  private requireUserId(): number {
    const userIdStr = ExecutionManager.getUserId();
    if (!userIdStr) {
      throw new UnauthorizedException('Unauthorized access');
    }
    return Number(userIdStr);
  }
}
