import { Injectable, Optional } from '@nestjs/common';
import { CourseCopilotDesignGuidanceService } from './course-copilot-design-guidance.service';
import { CourseCopilotLearnerResultsService } from './course-copilot-learner-results.service';
import { In } from 'typeorm';
import { LoggerService } from 'src/logger/logger.service';
import { TrackService } from 'src/track/service/track.service';
import { TrackWithStructure } from 'src/track/service/track-shared.service';
import { TrackItemType, VideoSource } from 'src/track/type/track.type';
import { TrackGameKey } from 'src/track/type/game.type';
import { validateTrackItemContent } from 'src/track/service/track-structure.validator';
import { CaseService } from 'src/case/service/case.service';
import { CaseStatus } from 'src/case/type/cases.type';
import { AgentBuilderChainService } from 'src/learn/service/agent-builder-chain.service';
import { ScenarioDifficultyLevel } from 'src/learn/type/scenario.type';
import { CourseCopilotSession } from '../entity/course-copilot-session.entity';
import { CourseCopilotJob } from '../entity/course-copilot-job.entity';
import {
  CourseCopilotJobKind,
  CourseCopilotJobStatus,
  CourseCopilotMessageRole,
} from '../enum/course-copilot.enum';
import {
  CourseCopilotJobRepository,
  CourseCopilotMessageRepository,
} from '../repository/course-copilot.repository';
import {
  CourseBlueprint,
  CourseBlueprintItem,
  CourseBlueprintSection,
  CourseCopilotJobResult,
  CourseReviewFinding,
} from '../type/course-copilot.type';
import {
  COURSE_COPILOT_LIMITS,
  COURSE_COPILOT_SCENARIO_CATEGORY,
} from '../constants/course-copilot.constants';
import { SpecialistContext } from './specialists/specialist.types';
import { CourseCopilotSourcesService } from './course-copilot-sources.service';
import { ArticleSpecialist } from './specialists/article.specialist';
import { QuizSpecialist } from './specialists/quiz.specialist';
import { JournalSpecialist } from './specialists/journal.specialist';
import { AnnotationSpecialist } from './specialists/annotation.specialist';
import { ScenarioQuizSpecialist } from './specialists/scenario-quiz.specialist';
import { BucketSortSpecialist } from './specialists/bucket-sort.specialist';
import { CourseMetaSpecialist } from './specialists/course-meta.specialist';
import { CourseReviewSpecialist } from './specialists/course-review.specialist';
import { ImagePromptSpecialist } from './specialists/image-prompt.specialist';
import { RoleplayBriefSpecialist } from './specialists/roleplay-brief.specialist';
import { RoleplayFitCheckSpecialist } from './specialists/roleplay-fit-check.specialist';
import {
  CourseCopilotJobSkip,
  CourseCopilotMediaService,
} from './course-copilot-media.service';
import { CourseCopilotStructureService } from './course-copilot-structure.service';
import { CourseCopilotSessionService } from './course-copilot-session.service';
import { CourseCopilotLibraryService } from './course-copilot-library.service';
import {
  DEFAULT_BREATHING_EXERCISE,
  matchTriggerWarnings,
} from '../util/item-defaults.util';
import { roleplayDesignForMode } from '../util/roleplay-mode-design.util';

const textOf = (html: unknown, max = 4_000): string => {
  const text =
    typeof html === 'string'
      ? html
          .replace(/<[^>]+>/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
      : '';
  return text.length > max ? `${text.slice(0, max)}…` : text;
};

/**
 * Text for the post-build reviewer. A plain "…" cut reads to the reviewer as truncated content,
 * which it then reports as a defect (complete 617-character course descriptions and ~1,000
 * character roleplays were flagged "cut off mid-sentence"), so a cut says what it is.
 */
const reviewText = (html: unknown, max: number, what: string): string => {
  const full = textOf(html, 100_000);
  return full.length > max
    ? `${full.slice(0, max)} [digest excerpt — the ${what} continues; not a defect]`
    : full;
};

/**
 * Runs one job: the specialist (or library lookup) for its kind, plus the
 * side effect on the course where the job owns one (meta, cover).
 *
 * Item content is NOT written here. A finished item job returns its content
 * and the structure service places it — in blueprint order during the first
 * build, or into the live course afterwards — so ordering lives in one place.
 */
@Injectable()
export class CourseCopilotJobExecutorService {
  private readonly logger = LoggerService.getInstance(
    CourseCopilotJobExecutorService.name,
  );

  constructor(
    private readonly trackService: TrackService,
    private readonly caseService: CaseService,
    private readonly chain: AgentBuilderChainService,
    private readonly jobRepository: CourseCopilotJobRepository,
    private readonly messageRepository: CourseCopilotMessageRepository,
    private readonly structureService: CourseCopilotStructureService,
    private readonly sessionService: CourseCopilotSessionService,
    private readonly library: CourseCopilotLibraryService,
    private readonly media: CourseCopilotMediaService,
    private readonly article: ArticleSpecialist,
    private readonly quiz: QuizSpecialist,
    private readonly journal: JournalSpecialist,
    private readonly annotation: AnnotationSpecialist,
    private readonly scenarioQuiz: ScenarioQuizSpecialist,
    private readonly bucketSort: BucketSortSpecialist,
    private readonly courseMeta: CourseMetaSpecialist,
    private readonly review: CourseReviewSpecialist,
    private readonly imagePrompt: ImagePromptSpecialist,
    private readonly roleplayBrief: RoleplayBriefSpecialist,
    private readonly fitCheck: RoleplayFitCheckSpecialist,
    private readonly sources: CourseCopilotSourcesService,
    @Optional()
    private readonly designGuidance?: CourseCopilotDesignGuidanceService,
    @Optional()
    private readonly learnerResults?: CourseCopilotLearnerResultsService,
  ) {}

  async execute(
    session: CourseCopilotSession,
    job: CourseCopilotJob,
  ): Promise<CourseCopilotJobResult> {
    const usageMetadata = {
      courseCopilotSessionId: session.id,
      jobId: job.id,
      jobKind: job.kind,
    };
    switch (job.kind) {
      case CourseCopilotJobKind.ARTICLE:
      case CourseCopilotJobKind.QUIZ:
      case CourseCopilotJobKind.JOURNAL:
      case CourseCopilotJobKind.ANNOTATED_ARTIFACT:
      case CourseCopilotJobKind.BRANCHING_SCENARIO:
      case CourseCopilotJobKind.BUCKET_SORT: {
        const context = await this.specialistContext(
          session,
          job,
          usageMetadata,
        );
        const specialist = {
          [CourseCopilotJobKind.ARTICLE]: this.article,
          [CourseCopilotJobKind.QUIZ]: this.quiz,
          [CourseCopilotJobKind.JOURNAL]: this.journal,
          [CourseCopilotJobKind.ANNOTATED_ARTIFACT]: this.annotation,
          [CourseCopilotJobKind.BRANCHING_SCENARIO]: this.scenarioQuiz,
          [CourseCopilotJobKind.BUCKET_SORT]: this.bucketSort,
        }[job.kind];
        const output = await specialist.generate(context);
        return {
          content: output.content,
          summary: output.summary,
          ...(output.imageBrief ? { imageBrief: output.imageBrief } : {}),
          ...(context.referenceLabels?.length
            ? { references: context.referenceLabels }
            : {}),
        };
      }
      case CourseCopilotJobKind.GAME:
        return this.gameContent(job.input?.item);
      case CourseCopilotJobKind.VIDEO:
        return this.videoContent(job.input?.item);
      case CourseCopilotJobKind.ROLEPLAY_REF:
        return this.roleplayRef(job.input?.item);
      case CourseCopilotJobKind.CASE_REF:
        return this.caseRef(job.input?.item);
      case CourseCopilotJobKind.ROLEPLAY_NEW:
        return this.roleplayNew(session, job, usageMetadata);
      case CourseCopilotJobKind.CASE_NEW:
        return this.caseNew(session, job);
      case CourseCopilotJobKind.COURSE_META:
        return this.courseMetaJob(session, usageMetadata);
      case CourseCopilotJobKind.COVER_IMAGE:
        return this.coverImage(session, job, usageMetadata);
      case CourseCopilotJobKind.ARTICLE_IMAGE:
        return this.articleImage(session, job, usageMetadata);
      case CourseCopilotJobKind.COURSE_REVIEW:
        return this.courseReview(session, usageMetadata);
      default:
        throw new Error(`Unknown job kind ${job.kind}`);
    }
  }

  // ── Context ──────────────────────────────────────────────────────────────

  async specialistContext(
    session: CourseCopilotSession,
    job: CourseCopilotJob,
    usageMetadata: Record<string, any>,
  ): Promise<SpecialistContext> {
    const item = job.input?.item as CourseBlueprintItem;
    let blueprint = session.approvedBlueprint ?? session.blueprint ?? null;
    let section = blueprint?.sections.find(
      (s) => s.id === job.input?.sectionId,
    );
    // Edit-loop jobs have no blueprint node of their own: describe the live
    // course as one so the specialist still knows where the item sits.
    if (
      !blueprint ||
      !section ||
      job.input?.placement ||
      job.input?.replaceTrackItemId
    ) {
      const track = session.trackId
        ? await this.structureService.getTrack(session.trackId)
        : null;
      if (track) {
        blueprint = this.blueprintFromTrack(track, session, item, job.input);
        section =
          blueprint.sections.find((s) =>
            s.items.some((i) => i.id === item.id),
          ) ?? blueprint.sections[0];
      }
    }
    if (!blueprint || !section) {
      throw new Error('The job has no course context to write against.');
    }
    const reference = await this.referenceFor(session, section, item);
    return {
      ...(reference
        ? {
            referenceMaterial: reference.text,
            referenceLabels: reference.labels,
          }
        : {}),
      sessionId: session.id,
      brief: session.brief ?? {},
      blueprint,
      section,
      item,
      ...(job.input?.previousContent
        ? {
            previous: {
              content: job.input.previousContent,
              instructions: String(job.input.instructions ?? ''),
            },
          }
        : {}),
      ...(Array.isArray(job.input?.repairErrors) &&
      job.input.repairErrors.length
        ? { repairErrors: job.input.repairErrors }
        : {}),
      usageMetadata,
    };
  }

  /**
   * The trainer's reference passages that bear on one item, found by what the
   * item is about. A lookup failure writes the item without them rather than
   * failing the job: the files are a help, not a precondition.
   */
  private async referenceFor(
    session: CourseCopilotSession,
    section: CourseBlueprintSection,
    item: CourseBlueprintItem,
  ) {
    const query = [
      section.title,
      item?.title,
      (item as any)?.purpose,
      JSON.stringify(item?.spec ?? {}),
    ]
      .filter(Boolean)
      .join(' ');
    try {
      return await this.sources.referenceFor(session.id, query);
    } catch (error) {
      this.logger.warn(
        `Course Copilot ${session.id}: reference lookup failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return null;
    }
  }

  /**
   * The live course as a blueprint: each track section and item with its real
   * title, the new item inserted where the tool asked for it.
   */
  blueprintFromTrack(
    track: TrackWithStructure,
    session: CourseCopilotSession,
    newItem: CourseBlueprintItem,
    input: Record<string, any>,
  ): CourseBlueprint {
    const sections: CourseBlueprintSection[] = track.sections.map((section) => {
      const items: CourseBlueprintItem[] = section.items
        .filter((item) => item.id !== input?.replaceTrackItemId)
        .map((item) => ({
          id: item.id,
          type: item.type,
          title: item.title,
          purpose: item.description ?? '',
          objectiveRefs: [],
          estimatedMinutes: 0,
          source: { kind: 'new' as const },
          spec: {},
        }));
      const placeAfter =
        input?.placement?.trackSectionId === section.id
          ? input.placement.afterTrackItemId
          : undefined;
      const replaceIndex = section.items.findIndex(
        (item) => item.id === input?.replaceTrackItemId,
      );
      if (replaceIndex >= 0) {
        items.splice(replaceIndex, 0, newItem);
      } else if (input?.placement?.trackSectionId === section.id) {
        const at = placeAfter
          ? items.findIndex((item) => item.id === placeAfter) + 1
          : items.length;
        items.splice(Math.max(0, at), 0, newItem);
      }
      return {
        id: section.id,
        title: section.title,
        description: section.description ?? '',
        purpose: '',
        items,
      };
    });
    return {
      title: track.title,
      description: textOf(track.description, 600),
      estimatedDurationMinutes: track.estimatedDurationMinutes ?? 0,
      competencyIds: track.competencyIds ?? session.brief?.competencyIds ?? [],
      cover: { mode: track.coverImageUrl ? 'library' : 'upload-later' },
      sections,
      estimate: { usd: 0, minutes: 0, items: 0, newRoleplays: 0, images: 0 },
    };
  }

  // ── No-model items ───────────────────────────────────────────────────────

  /** Trigger warnings as real ids (see matchTriggerWarnings). */
  private async resolveTriggerWarningIds(raw: unknown[]): Promise<string[]> {
    if (!raw.length) return [];
    const warnings = await this.library.listTriggerWarnings().catch(() => []);
    return matchTriggerWarnings(raw, warnings);
  }

  private gameContent(item: CourseBlueprintItem): CourseCopilotJobResult {
    const requested = String(item?.spec?.gameKey ?? '');
    const gameKey = (Object.values(TrackGameKey) as string[]).includes(
      requested,
    )
      ? (requested as TrackGameKey)
      : TrackGameKey.TREX_RUNNER;
    const content = {
      gameKey,
      ...(typeof item?.spec?.intro === 'string' && item.spec.intro.trim()
        ? { intro: item.spec.intro.trim() }
        : {}),
      // The breathing exercise needs its box timings; Studio's defaults (4-4-4-4, four rounds).
      ...(gameKey === TrackGameKey.BREATHING_EXERCISE
        ? { breathingExercise: { ...DEFAULT_BREATHING_EXERCISE } }
        : {}),
    };
    validateTrackItemContent({
      type: TrackItemType.GAME,
      content,
      title: item?.title,
    });
    return { content, summary: gameKey };
  }

  private videoContent(item: CourseBlueprintItem): CourseCopilotJobResult {
    const url = String(item?.spec?.url ?? '').trim();
    if (!url || item?.source?.kind === 'needs-input') {
      throw new CourseCopilotJobSkip(
        'Needs a video link — add the video in the course editor.',
      );
    }
    const sources = Object.values(VideoSource) as string[];
    const source = sources.includes(item.spec.source)
      ? (item.spec.source as VideoSource)
      : VideoSource.YOUTUBE;
    const content = {
      source,
      url,
      ...(Number(item.spec.durationSeconds) > 0
        ? { durationSeconds: Number(item.spec.durationSeconds) }
        : {}),
    };
    validateTrackItemContent({
      type: TrackItemType.VIDEO,
      content,
      title: item.title,
    });
    return { content, summary: `${source} video` };
  }

  private async roleplayRef(
    item: CourseBlueprintItem,
  ): Promise<CourseCopilotJobResult> {
    const scenarioId = Number(
      (item?.source as any)?.scenarioId ?? item?.spec?.scenarioId,
    );
    const [scenario] = scenarioId
      ? await this.library.getActiveScenarios([scenarioId])
      : [];
    if (!scenario) {
      throw new CourseCopilotJobSkip(
        'That library roleplay is no longer published — pick another in the editor.',
      );
    }
    return { scenarioId: scenario.id, summary: `Uses "${scenario.title}"` };
  }

  private async caseRef(
    item: CourseBlueprintItem,
  ): Promise<CourseCopilotJobResult> {
    const caseId = String(
      (item?.source as any)?.caseId ?? item?.spec?.caseId ?? '',
    );
    const caseRow = caseId ? await this.library.getActiveCase(caseId) : null;
    if (!caseRow) {
      throw new CourseCopilotJobSkip(
        'That library case is no longer published — pick another in the editor.',
      );
    }
    return { caseId: caseRow.id, summary: `Uses "${caseRow.title}"` };
  }

  // ── Roleplays and cases ──────────────────────────────────────────────────

  private async roleplayNew(
    session: CourseCopilotSession,
    job: CourseCopilotJob,
    usageMetadata: Record<string, any>,
  ): Promise<CourseCopilotJobResult> {
    const context = await this.specialistContext(session, job, usageMetadata);
    const item = context.item;
    const spec = item.spec ?? {};
    const brief = session.brief ?? {};
    const actor = await this.roleplayBrief.write(context);

    const languageIds = (
      (Array.isArray(spec.languageIds) && spec.languageIds.length
        ? spec.languageIds
        : brief.shape?.languageIds) ?? []
    )
      .map(String)
      .slice(0, COURSE_COPILOT_LIMITS.languagesPerRoleplay);
    // Checked here too: a brief written before the brief-time check can hold a mistyped id, and
    // the roleplay chain fails on it ("Competency with id … not found").
    const checked = await this.library
      .checkCompetencyIds(brief.competencyIds ?? [], brief.competencyNames)
      .catch(() => null);
    const competencyIds = checked?.ids ?? brief.competencyIds ?? [];
    if (!competencyIds.length) {
      throw new Error(
        'A new roleplay needs a competency, and the brief has none.',
      );
    }
    const casting = await this.structureService.asOwner(session, () =>
      this.fitCheck.cast(actor.structured, {
        sessionId: session.id,
        tenantId: session.tenantId ?? null,
        competencyIds,
        usageMetadata,
      }),
    );
    // Hand-back with nobody better in the library: build a new character for this brief and keep
    // it in the library, rather than casting someone the fit check says can't carry the roleplay.
    const newCharacter = Boolean(
      casting.fitCheck && !casting.fitCheck.fits && !casting.swapped,
    );
    // Course Pilot: states, scaffolding and experience mode for this roleplay's mode.
    const statePrompt = await this.library
      .stateAwareMainPrompt()
      .catch(() => null);
    const design = roleplayDesignForMode(actor.structured.mode, statePrompt);
    const track = session.trackId
      ? await this.structureService.getTrack(session.trackId).catch(() => null)
      : null;
    const imageryOn =
      (brief.look?.articleImages ?? 'none') !== 'none' ||
      brief.look?.cover === 'generate';

    const triggerWarningIds = Array.isArray(spec.triggerWarningIds)
      ? await this.resolveTriggerWarningIds(spec.triggerWarningIds)
      : undefined;
    const created = await this.structureService.asOwner(session, () =>
      this.chain.buildScenarioFromBrief(
        {
          actorDescription: actor.actorDescription,
          agentTestCases: actor.agentTestCases,
          competencyId: competencyIds[0],
          competencyIds,
          competencyName: brief.competencyNames?.[0],
          languageIds,
          personaGender: actor.personaGender,
          personaAge: actor.personaAge,
          difficultyLevel:
            (actor.difficultyLevel as ScenarioDifficultyLevel) ?? undefined,
          triggerWarningIds,
          coverImageUrl: imageryOn ? (track?.coverImageUrl ?? null) : null,
          titleHint: actor.title ?? item.title,
          moments: actor.structured.opportunities,
          lengthMinutes: actor.structured.lengthMinutes,
          characterId: newCharacter ? undefined : casting.characterId,
          saveCharacter: newCharacter || spec.saveCharacter === true,
          category: COURSE_COPILOT_SCENARIO_CATEGORY,
          design,
          provenance:
            `Generated by Course Copilot for the course "${context.blueprint.title}" ` +
            `(section "${context.section.title}"). Brief:\n${actor.actorDescription}`,
        } as any,
        {
          userId: session.createdBy,
          tenantId: session.tenantId ?? null,
          usageMetadata,
        },
      ),
    );
    await this.sessionService.addGenerated(
      session.id,
      'scenario',
      created.scenarioId,
    );
    if (created.characterId) {
      await this.sessionService.addGenerated(
        session.id,
        'character',
        created.characterId,
      );
    }
    const built = created.summary || `Created roleplay "${created.title}"`;
    // A safety problem left after the review's one fix: the trainer must fix it in the studio,
    // and the course is not published until they do.
    const summary = created.safetyBlocking?.length
      ? `${built}. Safety review: ${created.safetyBlocking.join('; ')}. Fix this in the roleplay; the course cannot be published until it is fixed`
      : built;
    return {
      scenarioId: created.scenarioId,
      ...(created.characterId ? { characterId: created.characterId } : {}),
      summary: casting.swapped
        ? `${summary}. Used ${casting.swapped.toName} instead of ${casting.swapped.fromName}: ${casting.swapped.reason} Please check.`
        : newCharacter
          ? `${summary}. Wrote a new character: no library character fit (${casting.fitCheck!.reason}) Please check.`
          : summary,
      roleplayBrief: actor.structured,
      roleplayCard: {
        title: created.title,
        mode: actor.structured.mode,
        learnerGoal: actor.structured.learnerGoal ?? null,
        setting: actor.structured.setting ?? null,
        states: (created.states ?? []).map((state) => state.name),
        supports: {
          experienceMode: design.settings?.experienceMode ?? null,
          reminders: Boolean(design.settings?.remindersEnabled),
          stateVisible: Boolean(design.settings?.currentState),
          supervisorNotes: Boolean(design.settings?.supervisorNotesEnabled),
        },
        checks: created.checks ?? [],
        ...(created.safetyBlocking?.length
          ? { safetyBlocking: created.safetyBlocking }
          : {}),
      },
      ...(context.referenceLabels?.length
        ? { references: context.referenceLabels }
        : {}),
      ...(casting.fitCheck ? { casting } : {}),
    };
  }

  private async caseNew(
    session: CourseCopilotSession,
    job: CourseCopilotJob,
  ): Promise<CourseCopilotJobResult> {
    const item = job.input?.item as CourseBlueprintItem;
    const members = (job.dependsOn ?? []).length
      ? await this.jobRepository.find({ where: { id: In(job.dependsOn) } })
      : [];
    const order = new Map(
      (job.dependsOn ?? []).map((id, index) => [id, index]),
    );
    const scenarioIds = members
      .filter((member) => member.status === CourseCopilotJobStatus.DONE)
      .sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0))
      .map((member) => member.result?.scenarioId)
      .filter((id): id is number => Boolean(id));
    if (scenarioIds.length < 2) {
      throw new CourseCopilotJobSkip(
        'A case needs at least two roleplays, and fewer than two were created.',
      );
    }
    const scenarios = await this.library.getActiveScenarios(scenarioIds);
    const track = session.trackId
      ? await this.structureService.getTrack(session.trackId).catch(() => null)
      : null;
    const coverImageUrl =
      scenarios.find((s) => s.coverImageUrl)?.coverImageUrl ??
      track?.coverImageUrl;
    if (!coverImageUrl) {
      throw new CourseCopilotJobSkip(
        'A published case needs a cover image and none was available — create the case in the editor once the course has a cover.',
      );
    }
    const minScore = item.completionCriteria?.minScore ?? 60;
    const created = await this.structureService.asOwner(session, () =>
      this.caseService.createCase({
        title: item.title,
        description:
          item.purpose ||
          `Practice chain for the course "${session.approvedBlueprint?.title ?? session.title}".`,
        coverImageUrl,
        isGlobal: false,
        status: CaseStatus.ACTIVE,
        scenarios: scenarioIds.map((scenarioId, index) => ({
          scenarioId,
          minimumScore: minScore,
          order: index + 1,
        })),
      } as any),
    );
    await this.sessionService.addGenerated(session.id, 'case', created.id);
    return {
      caseId: created.id,
      summary: `Created case "${created.title ?? item.title}" (${scenarioIds.length} roleplays)`,
    };
  }

  // ── Course-wide ──────────────────────────────────────────────────────────

  private async courseMetaJob(
    session: CourseCopilotSession,
    usageMetadata: Record<string, any>,
  ): Promise<CourseCopilotJobResult> {
    const blueprint = session.approvedBlueprint ?? session.blueprint;
    if (!blueprint || !session.trackId) {
      throw new CourseCopilotJobSkip('No course to describe yet.');
    }
    const meta = await this.courseMeta.generate({
      sessionId: session.id,
      brief: session.brief ?? {},
      blueprint,
      usageMetadata,
    });
    await this.structureService.asOwner(session, () =>
      this.trackService.updateTrack(session.trackId!, {
        title: meta.title,
        description: meta.description,
      } as any),
    );
    return {
      title: meta.title,
      description: meta.description,
      summary: meta.title,
    };
  }

  private async coverImage(
    session: CourseCopilotSession,
    job: CourseCopilotJob,
    usageMetadata: Record<string, any>,
  ): Promise<CourseCopilotJobResult> {
    if (!session.trackId) throw new CourseCopilotJobSkip('No course yet.');
    const reason = this.media.unavailableReason();
    if (reason) throw new CourseCopilotJobSkip(reason);
    const blueprint = session.approvedBlueprint ?? session.blueprint;
    const track = await this.structureService.getTrack(session.trackId);
    const prompt =
      (job.input?.prompt as string | undefined)?.trim() ||
      (await this.imagePrompt.write({
        sessionId: session.id,
        brief: session.brief ?? {},
        purpose: 'cover',
        title: track.title ?? blueprint?.title ?? 'Course',
        context: [
          blueprint?.cover?.prompt,
          textOf(track.description, 800) || blueprint?.description,
        ]
          .filter(Boolean)
          .join('\n'),
        usageMetadata,
      }));
    const imageUrl = await this.media.generate(prompt, {
      purpose: 'cover',
      name: track.title ?? 'course',
      usageMetadata,
    });
    await this.structureService.asOwner(session, () =>
      this.trackService.updateTrack(session.trackId!, {
        coverImageUrl: imageUrl,
      } as any),
    );
    return { imageUrl, summary: 'Cover image set' };
  }

  /**
   * Illustrate one article. During the first build the article's content
   * lives on its job until the structure write, so the image goes there; once
   * the course exists it goes straight into the live item.
   */
  private async articleImage(
    session: CourseCopilotSession,
    job: CourseCopilotJob,
    usageMetadata: Record<string, any>,
  ): Promise<CourseCopilotJobResult> {
    const reason = this.media.unavailableReason();
    if (reason) throw new CourseCopilotJobSkip(reason);
    const articleJob = job.input?.articleJobId
      ? await this.jobRepository.findOne({
          where: { id: job.input.articleJobId },
        })
      : null;
    const html: string = articleJob?.result?.content?.html ?? '';
    const brief =
      articleJob?.result?.imageBrief ??
      job.input?.imageBrief ??
      textOf(html, 400);
    const title = String(
      job.input?.title ?? articleJob?.input?.title ?? 'Article',
    );
    const prompt = await this.imagePrompt.write({
      sessionId: session.id,
      brief: session.brief ?? {},
      purpose: 'article',
      title,
      context: `${brief}\n\n${textOf(html, 1_200)}`,
      usageMetadata,
    });
    const imageUrl = await this.media.generate(prompt, {
      purpose: 'article',
      name: title,
      usageMetadata,
    });
    const figure = `<p><img src="${imageUrl}" alt="${title.replace(/"/g, '')}"></p>`;

    // The first build keeps content on the job until the structure write; the
    // edit loop (which passes the live item id) and any later retry write the
    // live course directly.
    const liveItemId = job.input?.articleTrackItemId as string | undefined;
    if (
      !liveItemId &&
      articleJob?.result?.content &&
      !session.metadata?.buildCompletedAt
    ) {
      const content = this.withImage(
        articleJob.result.content,
        figure,
        imageUrl,
      );
      await this.jobRepository.update(
        { id: articleJob.id },
        { result: { ...articleJob.result, content } as any },
      );
    } else {
      const trackItemId =
        liveItemId ??
        (articleJob?.blueprintItemId
          ? session.trackIdMap?.items?.[articleJob.blueprintItemId]
          : undefined);
      if (!trackItemId) {
        throw new CourseCopilotJobSkip(
          'The article this image was for is gone.',
        );
      }
      await this.structureService.mutate(session, (sections) => {
        for (const section of sections) {
          const item = section.items.find((i) => i.id === trackItemId);
          if (item?.content) {
            item.content = this.withImage(item.content, figure, imageUrl);
          }
        }
      });
    }
    return { imageUrl, summary: 'Image added' };
  }

  private withImage(
    content: Record<string, any>,
    figure: string,
    imageUrl: string,
  ): Record<string, any> {
    const html = String(content.html ?? '');
    // After the first paragraph: the image illustrates the opening, and the
    // reader meets text before a picture.
    const firstClose = html.indexOf('</p>');
    const nextHtml =
      firstClose >= 0
        ? `${html.slice(0, firstClose + 4)}${figure}${html.slice(firstClose + 4)}`
        : `${figure}${html}`;
    const imageUrls = [...new Set([...(content.imageUrls ?? []), imageUrl])];
    return { ...content, html: nextHtml, imageUrls };
  }

  /**
   * The critic pass. Its findings are posted into the chat as one message
   * with action chips, rather than applied: the trainer decides.
   * "Add Critic Agents to Review Generated Code";
   * "Making Agent Trustworthiness Visible Through Transparency".
   */
  private async courseReview(
    session: CourseCopilotSession,
    usageMetadata: Record<string, any>,
  ): Promise<CourseCopilotJobResult> {
    if (!session.trackId)
      throw new CourseCopilotJobSkip('No course to review.');
    const track = await this.structureService.getTrack(session.trackId);
    const roleplays = await this.roleplaysForReview(track);
    const guidance = this.designGuidance
      ? await this.designGuidance.referenceWithCodes({
          sessionId: session.id,
          tenantId: session.tenantId,
          brief: session.brief ?? {},
          stage: 'review',
        })
      : { text: '', codes: [] as string[] };
    // A live course with learners: what they did, so the review can point at real trouble.
    const learnerEvidence = this.learnerResults
      ? await this.learnerResults.reviewReference(track.id, session.tenantId)
      : '';
    const findings: CourseReviewFinding[] = await this.review.review({
      sessionId: session.id,
      brief: session.brief ?? {},
      courseDigest: this.courseDigest(track, roleplays),
      referenceMaterial:
        [guidance.text, learnerEvidence].filter(Boolean).join('\n\n---\n') ||
        null,
      usageMetadata,
    });
    const fixes = findings.filter((f) => f.severity === 'fix').length;
    const content = findings.length
      ? `The course is built. I reviewed it end to end: ${fixes} thing${
          fixes === 1 ? '' : 's'
        } I'd fix and ${findings.length - fixes} worth considering. Pick one to apply, or open the course in the editor.`
      : 'The course is built, and the review found nothing I would change. Open it in the editor, or tell me what to adjust.';
    await this.messageRepository.appendMessage(session.id, {
      role: CourseCopilotMessageRole.ASSISTANT,
      content,
      metadata: {
        reviewNotes: { findings },
        // No suggestedActions: the chat renders an Apply action on each
        // finding that names a tool, so chips would repeat them.
      },
      createdBy: null,
    });
    // What the reviewer read beyond the course, for the build log.
    const used = [
      guidance.codes.length
        ? `design principles ${guidance.codes.join(', ')}`
        : '',
      learnerEvidence ? 'learner results' : '',
    ].filter(Boolean);
    return {
      findings,
      principles: guidance.codes,
      usedLearnerResults: Boolean(learnerEvidence),
      summary:
        (findings.length ? `${findings.length} findings` : 'No findings') +
        (used.length ? ` · reviewed with ${used.join(' and ')}` : ''),
    };
  }

  /**
   * What the reviewer reads inside each roleplay (Course Pilot: the reviewer sees inside
   * roleplays, not only their ids), so it can check challenge rising, supports falling and states
   * fitting each mode. A lookup failure reviews without them.
   */
  private async roleplaysForReview(
    track: TrackWithStructure,
  ): Promise<Map<number, string>> {
    const ids = track.sections
      .flatMap((section) => section.items)
      .filter((item) => item.type === TrackItemType.ROLEPLAY && item.scenarioId)
      .map((item) => item.scenarioId as number);
    const out = new Map<number, string>();
    if (!ids.length) return out;
    try {
      const [scenarios, warnings] = await Promise.all([
        this.library.getActiveScenarios(ids),
        // The reviewer cannot see a roleplay's trigger warnings otherwise, and
        // asked to regenerate roleplays that already carried them.
        this.library
          .triggerWarningNamesFor(ids)
          .catch(() => new Map<number, string[]>()),
      ]);
      for (const scenario of scenarios) {
        const meta: Record<string, any> = (scenario as any).metadata ?? {};
        const states = Array.isArray(meta.states)
          ? meta.states
              .map(
                (st: any) => `${st.name} [${st.scoreLower}, ${st.scoreUpper})`,
              )
              .join(' → ')
          : '';
        out.set(
          scenario.id,
          [
            `roleplay #${scenario.id} "${scenario.title}"`,
            `challenge: ${reviewText(scenario.description, 1_200, 'challenge')}`,
            `role instruction: ${reviewText((scenario as any).prompt ?? meta.prompt, 1_500, 'role instruction')}`,
            `states: ${states || 'none'}`,
            `trigger warnings shown before it starts: ${
              warnings.get(scenario.id)?.join(', ') || 'none'
            }`,
            `supports: experience ${meta.experienceMode ?? 'FEEDBACK'}, reminders ${
              meta.remindersEnabled ? 'on' : 'off'
            }, state shown ${meta.currentState ? 'yes' : 'no'}, supervisor notes ${
              meta.supervisorNotesEnabled ? 'on' : 'off'
            }`,
          ].join('\n'),
        );
      }
    } catch (error) {
      this.logger.warn(
        `Course review: roleplay details unavailable: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
    return out;
  }

  /** Compact outline plus the content a reviewer needs, capped. */
  courseDigest(
    track: TrackWithStructure,
    roleplays: Map<number, string> = new Map(),
  ): string {
    const lines: string[] = [
      `COURSE: ${track.title}`,
      `DESCRIPTION: ${reviewText(track.description, 2_000, 'description')}`,
      `COVER: ${track.coverImageUrl ? 'set' : 'missing'}`,
    ];
    for (const section of track.sections) {
      lines.push(`\n## Section ${section.order}: ${section.title}`);
      for (const item of section.items) {
        const content = (item.content ?? {}) as any;
        lines.push(
          `\n### [${item.id}] ${item.order}. ${item.type} — ${item.title}` +
            (item.completionCriteria
              ? ` rule=${JSON.stringify(item.completionCriteria)}`
              : ''),
        );
        switch (item.type) {
          case TrackItemType.ARTICLE: {
            // Whole articles: an excerpt cut mid-sentence reads to the
            // reviewer as a truncated article, which it then reports.
            const full = textOf(content.html, 100_000);
            lines.push(
              full.length > 9_000
                ? `${full.slice(0, 9_000)} [digest excerpt — the article continues; not a defect]`
                : full,
            );
            break;
          }
          case TrackItemType.QUIZ:
            for (const question of (content.questions ?? []).slice(0, 20)) {
              // fill_blank carries its text in `template`, often with an empty prompt.
              lines.push(
                `- (${question.type}) ${[question.prompt, question.template].filter((part: unknown) => typeof part === 'string' && part.trim()).join(' — ')}`,
              );
              if (Array.isArray(question.blanks)) {
                lines.push(
                  `  blanks: ${question.blanks.map((blank: any) => `${blank.id} = ${(blank.acceptedAnswers ?? []).join(' / ')}`).join('; ')}`,
                );
              }
              const options = question.options ?? question.items ?? [];
              if (options.length) {
                lines.push(
                  `  options: ${options.map((o: any) => `${o.id === question.correctOptionIds?.[0] || question.correctOptionIds?.includes?.(o.id) ? '*' : ''}${o.text}`).join(' | ')}`,
                );
              }
              if (question.correctAnswer !== undefined) {
                lines.push(`  answer: ${question.correctAnswer}`);
              }
            }
            break;
          case TrackItemType.JOURNAL:
            for (const prompt of content.prompts ?? [])
              lines.push(`- ${prompt.prompt}`);
            break;
          case TrackItemType.ANNOTATED_ARTIFACT:
            lines.push(
              `labels: ${(content.labels ?? []).map((l: any) => l.text).join(', ')}; lines: ${(content.units ?? []).length}; answers: ${(content.targets ?? []).length}`,
            );
            break;
          case TrackItemType.BRANCHING_SCENARIO:
            for (const node of (content.nodes ?? []).slice(0, 30)) {
              const choices = Array.isArray(node.choices) ? node.choices : [];
              lines.push(
                choices.length
                  ? `- scene: ${String(node.text ?? '').slice(0, 300)} → ${choices.map((choice: any) => choice.text).join(' | ')}`
                  : `- ending (${node.outcome ?? 'no outcome'}, ${node.score ?? '?'}): ${String(node.text ?? '').slice(0, 200)}`,
              );
            }
            break;
          case TrackItemType.BUCKET_SORT: {
            const labels = new Map<string, string>(
              (content.buckets ?? []).map((b: any) => [b.id, b.label]),
            );
            lines.push(
              `buckets: ${(content.buckets ?? []).map((b: any) => b.label).join(', ')}`,
            );
            for (const entry of (content.items ?? []).slice(0, 30)) {
              lines.push(
                `- ${entry.text} → ${labels.get(entry.bucketId) ?? '?'}`,
              );
            }
            break;
          }
          case TrackItemType.ROLEPLAY:
            lines.push(
              roleplays.get(item.scenarioId as number) ??
                `roleplay scenario #${item.scenarioId}`,
            );
            break;
          case TrackItemType.CASE:
            lines.push(`case ${item.caseId}`);
            break;
          default:
            lines.push(JSON.stringify(content).slice(0, 300));
        }
      }
    }
    const digest = lines.join('\n');
    return digest.length > 120_000
      ? `${digest.slice(0, 120_000)}\n…[digest ends here — the course continues; not a defect]`
      : digest;
  }
}
