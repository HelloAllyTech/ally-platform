import { TokenUser } from 'src/auth/type/auth.types';
import { Track } from 'src/track/entity/track.entity';
import { ImageStudioService } from 'src/image-studio/service/image-studio.service';
import {
  GeneratedImage,
  GeneratedImageStatus,
} from 'src/image-studio/entity/generated-image.entity';
import {
  ImageSlotKind,
  getSlotProfile,
} from 'src/image-studio/constants/image-slots.constants';
import { GenerateImageRequestDto } from 'src/image-studio/dto/image-studio.dto';
import { Injectable } from '@nestjs/common';
import { DataSource, ILike, In } from 'typeorm';
import { Scenarios } from 'src/learn/entity/scenarios.entity';
import { ScenarioEngine } from 'src/learn/enum/scenario-engine.enum';
import { ScenarioStatus } from 'src/learn/type/scenario.type';
import { Competency } from 'src/learn/entity/competency.entity';
import { ContextToolsService } from 'src/context-library/service/context-tools.service';
import { ClUseCase } from 'src/context-library/enum/context-library.enum';
import { ClCollectionId } from 'src/context-library/enum/context-library.enum';
import { COURSE_COPILOT_GUIDANCE_TOOLS } from 'src/course-copilot/constants/course-copilot-guidance.constants';
import { TrackCourseFileService } from 'src/track/service/track-course-file.service';
import {
  COURSE_FILE_FORMAT,
  CourseCheckReport,
  CourseFile,
} from 'src/track/type/course-file.type';
import { AgentToolDefinition } from 'src/llm-agent/type/agent-llm.type';
import { CourseLabBuild } from '../entity/course-lab-build.entity';
import { fillMissingContentIds } from 'src/track/service/track-course-file.service';
import { RoleplayLabAvailabilityService } from 'src/roleplay-lab-release/service/roleplay-lab-availability.service';
import {
  AnswerKeyCheckSpecialist,
  AnswerKeyDispute,
} from 'src/course-copilot/service/specialists/answer-key-check.specialist';
import { CourseReviewSpecialist } from 'src/course-copilot/service/specialists/course-review.specialist';
import { QuizContent } from 'src/track/type/quiz.type';
import {
  LabRoleplayFacts,
  answerKeyResult,
  builderReport,
  checkRoleplayFit,
  courseFileDigest,
  designReviewResult,
  keyedQuizzes,
} from '../util/course-lab-checks.util';
import { courseBriefOf } from '../util/course-lab-brief.util';

/** What a tool did, for the model and for the person watching. */
export interface CourseLabToolOutcome {
  /** What the model reads back. */
  result: string;
  isError?: boolean;
  /** One line for the person ("Ran the checks: 2 to fix"). */
  summary: string;
  /** Changes to keep on the build. */
  patch?: Partial<
    Pick<CourseLabBuild, 'file' | 'report' | 'trackId' | 'draftFingerprint'>
  >;
}

export const COURSE_LAB_TOOL_DEFINITIONS: AgentToolDefinition[] = [
  {
    name: 'write_course_file',
    description:
      'Save the whole course file (format ally-course/1), replacing what was there. ' +
      'Returns its size, or what is wrong with it.',
    input_schema: {
      type: 'object',
      properties: {
        file: { type: 'object', description: 'The whole course file' },
      },
      required: ['file'],
    },
  },
  {
    name: 'read_course_file',
    description: 'Read the course file as it is saved now.',
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'run_checks',
    description:
      "Run Course Lab's checks on the saved course file: loads cleanly, skill coverage, " +
      'length, roleplay fit, pass marks, safety. Writes nothing. Answer keys (4) and the ' +
      'design review (9) count only after check_answer_keys and review_course ran on this ' +
      'same version of the file.',
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'check_answer_keys',
    description:
      'Check 4: a second model answers every choice and true/false quiz question without ' +
      'the key, and code compares. Lists each question whose key it disputes or calls ' +
      'ambiguous. Run it once the quizzes are final; any edit to the file means running ' +
      'it again before load_draft. Costs a model call per quiz.',
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'review_course',
    description:
      "Check 9: Course Pilot's reviewer reads the whole course against the brief (outcome " +
      'coverage, difficulty progression, quiz facts, trigger warnings) and lists what to fix ' +
      'or consider. Report only: it never blocks loading. It runs once per build, so call ' +
      'it when the content is final; a second call returns the same findings. Make one ' +
      'round of fixes for what it marks Fix, then load. Costs one model call.',
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'find_roleplays',
    description:
      'Search the live roleplays a course can use, by words in their title or description. ' +
      "Returns each one's Lab code (when it is a Lab roleplay) and exact title.",
    input_schema: {
      type: 'object',
      properties: { query: { type: 'string' } },
      required: ['query'],
    },
  },
  {
    name: 'list_competencies',
    description: 'The competency names a course may list under `competencies`.',
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'search_guidance',
    description:
      "Search the team's learning-design principles for a design choice (sequence, practice, " +
      'feedback, assessment, length). Short situational queries work best.',
    input_schema: {
      type: 'object',
      properties: {
        queries: { type: 'array', items: { type: 'string' }, maxItems: 4 },
      },
      required: ['queries'],
    },
  },
  {
    name: 'load_draft',
    description:
      'Load the saved course file into Ally as a draft course for a person to review. ' +
      'The first time it creates the draft; after that it updates the same draft with the ' +
      'file as it is now. Refused while a blocking check fails, once the course has left ' +
      'draft, and when a person has edited the draft since you last loaded it.',
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'suggest_cover_images',
    description:
      'After the draft is loaded and has no cover: queue two cover image candidates for it in ' +
      'Image Studio. A person picks one in the course builder; you never choose. Describe one ' +
      'calm, concrete scene for the course card in a sentence or two (no words in the image, ' +
      'no real people). Once per draft.',
    input_schema: {
      type: 'object',
      properties: { description: { type: 'string' } },
      required: ['description'],
    },
  },
];

const MAX_ROLEPLAY_RESULTS = 12;
/** Words too common in a roleplay search to narrow it. */
const SEARCH_STOP_WORDS = new Set([
  'and',
  'the',
  'for',
  'with',
  'about',
  'roleplay',
  'roleplays',
  'practice',
  'practise',
  'short',
  'course',
  'helpline',
  'caller',
  'call',
  'volunteer',
  'volunteers',
  'new',
]);

/** The checks, as short lines the model and the person both read. */
export function reportText(report: CourseCheckReport): string {
  const lines = [
    `ready for review: ${report.ready ? 'yes' : 'no'}; about ${report.estimatedMinutes ?? '?'} min`,
  ];
  for (const c of report.checks) {
    if (c.status === 'not_run') continue;
    lines.push(`${c.status === 'pass' ? 'PASS' : 'FAIL'} ${c.id}. ${c.name}`);
    for (const p of c.problems) lines.push(`  - ${p}`);
  }
  return lines.join('\n');
}

const failing = (report: CourseCheckReport) =>
  report.checks.filter((c) => c.blocking && c.status === 'fail').length;

const itemCount = (file: CourseFile) =>
  (file.sections ?? []).reduce((n, s) => n + (s.items?.length ?? 0), 0);

/**
 * Course Lab's build agent's tools. Each reads or writes only its own build's
 * file, or reads the platform; the one that writes to the platform
 * (`load_draft`) creates, then updates, one draft course through the course
 * file import, so it passes the same checks as the course builder.
 */
@Injectable()
export class CourseLabBuilderToolsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly courseFiles: TrackCourseFileService,
    private readonly guidance: ContextToolsService,
    private readonly imageStudio: ImageStudioService,
    private readonly labAvailability: RoleplayLabAvailabilityService,
    private readonly answerKeys: AnswerKeyCheckSpecialist,
    private readonly reviewer: CourseReviewSpecialist,
  ) {}

  async run(
    build: CourseLabBuild,
    name: string,
    input: Record<string, any>,
    context: { user?: TokenUser } = {},
  ): Promise<CourseLabToolOutcome> {
    switch (name) {
      case 'write_course_file':
        return this.write(input?.file);
      case 'read_course_file':
        return build.file
          ? {
              result: JSON.stringify(build.file),
              summary: 'Read the course file',
            }
          : {
              result:
                'There is no course file yet. Write one with write_course_file.',
              summary: 'Read the course file (none yet)',
            };
      case 'run_checks':
        return this.check(build);
      case 'check_answer_keys':
        return this.checkAnswerKeys(build);
      case 'review_course':
        return this.reviewCourse(build);
      case 'find_roleplays':
        return this.findRoleplays(String(input?.query ?? ''));
      case 'list_competencies':
        return this.competencies();
      case 'search_guidance':
        return this.searchGuidance(build, input);
      case 'load_draft':
        return this.load(build);
      case 'suggest_cover_images':
        return this.suggestCovers(build, input?.description, context.user);
      default:
        return {
          result: `There is no tool called ${name}.`,
          isError: true,
          summary: `Asked for an unknown tool (${name})`,
        };
    }
  }

  private write(input: unknown): CourseLabToolOutcome {
    // A model sometimes sends the file as a JSON string rather than an object.
    let file = input as CourseFile;
    if (typeof input === 'string') {
      try {
        file = JSON.parse(input);
      } catch (err) {
        return {
          result: `The file is not valid JSON: ${(err as Error).message}`,
          isError: true,
          summary: 'Wrote a course file that does not parse',
        };
      }
    }
    if (!file || typeof file !== 'object' || !Array.isArray(file.sections)) {
      return {
        result: 'A course file is an object with `sections` (a list).',
        isError: true,
        summary: 'Wrote a course file without sections',
      };
    }
    file.format = file.format ?? COURSE_FILE_FORMAT;
    const items = itemCount(file);
    return {
      result: `Saved: ${file.sections.length} sections, ${items} items. Run the checks next.`,
      summary: `Wrote the course file: ${file.sections.length} sections, ${items} items`,
      patch: { file },
    };
  }

  private async check(build: CourseLabBuild): Promise<CourseLabToolOutcome> {
    if (!build.file) {
      return {
        result: 'There is no course file to check yet.',
        isError: true,
        summary: 'Ran the checks (no file yet)',
      };
    }
    const report = await this.report(build);
    const toFix = failing(report);
    return {
      result: reportText(report),
      summary: report.ready
        ? `Ran the checks: ready for review, about ${report.estimatedMinutes} min`
        : `Ran the checks: ${toFix} to fix`,
      patch: { report },
    };
  }

  /**
   * The builder's report on its file: the code checks, roleplay fit (5), and
   * the model checks (4, 9) kept from an earlier run on this same file, plus
   * any `fresh` ones just run.
   */
  private async report(
    build: CourseLabBuild,
    fresh: CourseCheckReport['checks'] = [],
  ): Promise<CourseCheckReport> {
    const file = build.file!;
    const code = await this.courseFiles.checkCourse(file);
    const fit = checkRoleplayFit(file, await this.labCatalog());
    return builderReport(code, file, build.report, fit, fresh);
  }

  /** The Lab catalog by roleplay code, for check 5; null when it can't be read. */
  private async labCatalog(): Promise<Map<string, LabRoleplayFacts> | null> {
    const digests = await this.labAvailability.digests().catch(() => null);
    if (!digests) return null;
    const out = new Map<string, LabRoleplayFacts>();
    for (const d of digests.values()) {
      if (!d.code) continue;
      out.set(d.code.toUpperCase(), {
        code: d.code,
        playable: !!d.gate?.ok,
        languages: d.languages ?? [],
        focusSkills: (d.focusSkills ?? []).map((f) => f.code),
      });
    }
    return out;
  }

  private usage(build: CourseLabBuild) {
    return { feature: 'course-lab', buildId: build.id };
  }

  /** Check 4: every keyed quiz answered blind, disputes listed. */
  private async checkAnswerKeys(
    build: CourseLabBuild,
  ): Promise<CourseLabToolOutcome> {
    if (!build.file) {
      return {
        result: 'There is no course file to check yet.',
        isError: true,
        summary: 'Checked answer keys (no file yet)',
      };
    }
    const quizzes = keyedQuizzes(build.file);
    const brief = courseBriefOf(build.brief);
    const disputes: { itemKey: string; dispute: AnswerKeyDispute }[] = [];
    for (const item of quizzes) {
      // The file marks right answers with `correct: true`; the solver reads ids.
      const content = structuredClone(item.content) as QuizContent;
      fillMissingContentIds(content);
      const found = await this.answerKeys.check(content, brief, {
        ...this.usage(build),
        itemKey: item.key,
      });
      for (const dispute of found)
        disputes.push({ itemKey: item.key, dispute });
    }
    const four = answerKeyResult(disputes, quizzes.length);
    const report = await this.report(build, [four]);
    return {
      result: quizzes.length
        ? disputes.length
          ? `Answer keys: ${disputes.length} disputed. Fix each key, or reword the question so only the keyed answer is right, then run check_answer_keys again.\n${four.problems.map((p) => `- ${p}`).join('\n')}`
          : `Answer keys: all ${quizzes.length} quizzes agree with a blind solver.`
        : 'There are no quizzes with answer keys to check.',
      summary: quizzes.length
        ? `Checked answer keys: ${disputes.length ? `${disputes.length} disputed` : 'all agree'}`
        : 'Checked answer keys: no quizzes',
      patch: { report },
    };
  }

  /** Check 9: Course Pilot's reviewer on the whole course; report only. */
  private async reviewCourse(
    build: CourseLabBuild,
  ): Promise<CourseLabToolOutcome> {
    if (!build.file) {
      return {
        result: 'There is no course file to review yet.',
        isError: true,
        summary: 'Asked for a review (no file yet)',
      };
    }
    // Once per build. The reviewer finds something new on every read, so a
    // builder that may review again after each fix never loads: three
    // production builds ran 50 to 60 passes this way (29 Dec 2026).
    const earlier = build.report?.reviewedFileHash
      ? build.report.checks.find((c) => c.id === 9)
      : undefined;
    if (earlier) {
      return {
        result: [
          'The design review has already run for this build, and it runs once. Its findings:',
          ...(earlier.problems.length
            ? earlier.problems.map((p) => `- ${p}`)
            : ['- nothing to change']),
          'Do not call review_course again. Finish any fix you already started, run the checks ' +
            '(and check_answer_keys if a quiz changed), then call load_draft. A person reviews the draft.',
        ].join('\n'),
        summary: 'Asked for a second review (it runs once per build)',
      };
    }
    let nine;
    try {
      const findings = await this.reviewer.review({
        sessionId: `course-lab:${build.id}`,
        brief: courseBriefOf(build.brief),
        courseDigest: courseFileDigest(build.file),
        referenceMaterial: null,
        usageMetadata: this.usage(build),
      });
      nine = designReviewResult(findings);
    } catch (err) {
      return {
        result: `The review failed (${(err as Error).message}); carry on without it.`,
        isError: true,
        summary: 'Asked for a review (it failed)',
      };
    }
    const report = await this.report(build, [nine]);
    return {
      result: [
        `Design review (report only, once per build): ${nine.note}`,
        ...nine.problems.map((p) => `- ${p}`),
        'Make one round of fixes for what is marked Fix, run the checks (and check_answer_keys ' +
          'if a quiz changed), then call load_draft. Do not review again.',
      ].join('\n'),
      summary: `Reviewed the course: ${nine.note}`,
      patch: { report },
    };
  }

  private async findRoleplays(query: string): Promise<CourseLabToolOutcome> {
    const words = query.trim();
    // Any of the words, ranked by how many each roleplay matches: the agent
    // searches in phrases ("helpline empathy practice"), which as one
    // substring match almost nothing.
    const terms = [
      ...new Set(
        words
          .toLowerCase()
          .split(/[^\p{L}\p{N}-]+/u)
          .filter((w) => w.length >= 3 && !SEARCH_STOP_WORDS.has(w)),
      ),
    ].slice(0, 6);
    const like = (w: string) => ILike(`%${w.replace(/[%_\\]/g, '\\$&')}%`);
    const where = terms.length
      ? terms.flatMap((w) => [
          { status: ScenarioStatus.ACTIVE, title: like(w) },
          { status: ScenarioStatus.ACTIVE, description: like(w) },
        ])
      : [{ status: ScenarioStatus.ACTIVE }];
    const candidates = await this.dataSource.getRepository(Scenarios).find({
      where: where as any,
      take: 100,
      order: { updatedAt: 'DESC' } as any,
    });
    const hits = (s: Scenarios) => {
      const text = `${s.title ?? ''} ${s.description ?? ''}`.toLowerCase();
      return terms.filter((w) => text.includes(w)).length;
    };
    const found = candidates
      .map((s) => ({ s, n: hits(s) }))
      .sort((a, b) => b.n - a.n)
      .slice(0, MAX_ROLEPLAY_RESULTS)
      .map(({ s }) => s);
    if (found.length === 0) {
      return {
        result: `No live roleplay matches "${words}". Try other words, or a broader one.`,
        summary: `Looked for roleplays: "${words}" (none)`,
      };
    }
    const lines = found.map((s: any) => {
      const code =
        s.engine === ScenarioEngine.ROLEPLAY_LAB
          ? s.metadata?.labRoleplay?.code
          : null;
      const about = String(s.description ?? '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 160);
      return `- ${code ? `{lab: ${code}}` : `{title: "${s.title}"}`} — ${s.title}${about ? `: ${about}` : ''}`;
    });
    return {
      result: lines.join('\n'),
      summary: `Looked for roleplays: "${words}" (${found.length} found)`,
    };
  }

  private async competencies(): Promise<CourseLabToolOutcome> {
    const rows = await this.dataSource.getRepository(Competency).find({
      where: { isCustom: false } as any,
      order: { name: 'ASC' } as any,
    });
    return {
      result: rows.map((c) => `- ${c.name}`).join('\n') || '(none)',
      summary: `Listed the competencies (${rows.length})`,
    };
  }

  private async searchGuidance(
    build: CourseLabBuild,
    input: Record<string, any>,
  ): Promise<CourseLabToolOutcome> {
    const queries = Array.isArray(input?.queries)
      ? input.queries.map(String).slice(0, 4)
      : [];
    if (queries.length === 0) {
      return {
        result: 'Send one to four short queries in `queries`.',
        isError: true,
        summary: 'Searched the design principles (no query)',
      };
    }
    try {
      const out = await this.guidance.runSearch(
        ClUseCase.COURSE_COPILOT,
        COURSE_COPILOT_GUIDANCE_TOOLS,
        { queries, limit: 6 },
        {
          sessionId: build.id,
          audience: { tenantId: null },
          collections: [ClCollectionId.LEARNING_DESIGN],
        },
      );
      // The search reports its own failure as a result, not a throw.
      const failed = (out.modelResult as { ok?: boolean } | null)?.ok === false;
      return {
        result: JSON.stringify(out.modelResult),
        isError: failed || undefined,
        summary: failed
          ? 'Searched the design principles (the search failed)'
          : `Searched the design principles: ${queries.join('; ')}`,
      };
    } catch (err) {
      return {
        result: `The search failed (${(err as Error).message}); carry on without it.`,
        isError: true,
        summary: 'Searched the design principles (failed)',
      };
    }
  }

  private async load(build: CourseLabBuild): Promise<CourseLabToolOutcome> {
    if (!build.file) {
      return {
        result: 'There is no course file to load.',
        isError: true,
        summary: 'Tried to load with no file',
      };
    }
    const report = await this.report(build);
    if (!report.ready) {
      return {
        result: `Not loaded: fix the blocking checks first.\n${reportText(report)}`,
        isError: true,
        summary: `Tried to load: ${failing(report)} checks still to fix`,
        patch: { report },
      };
    }
    if (build.trackId) return this.update(build, build.trackId, report);
    try {
      const created = await this.courseFiles.importCourse(
        structuredClone(build.file),
      );
      return {
        result: `Loaded as draft course ${created.id} ("${created.title}").`,
        summary: `Loaded the draft: ${created.title}`,
        patch: {
          trackId: created.id,
          report,
          draftFingerprint: await this.courseFiles.draftFingerprint(created.id),
        },
      };
    } catch (err) {
      return {
        result: `Not loaded: ${(err as Error).message}`,
        isError: true,
        summary: 'Tried to load the draft (refused)',
      };
    }
  }

  /** The build's draft, overwritten with its file, unless a person edited it. */
  private async update(
    build: CourseLabBuild,
    trackId: string,
    report: CourseCheckReport,
  ): Promise<CourseLabToolOutcome> {
    try {
      const now = await this.courseFiles.draftFingerprint(trackId);
      if (build.draftFingerprint && now !== build.draftFingerprint) {
        return {
          result:
            'Not updated: a person has edited the draft in the course builder since you ' +
            'loaded it, and updating would overwrite their edits. Tell the person what you ' +
            'would change, and ask them to make the change there or to start a new build.',
          isError: true,
          summary: 'Did not update the draft: a person has edited it',
          patch: { report },
        };
      }
      const updated = await this.courseFiles.updateCourse(
        trackId,
        structuredClone(build.file!),
      );
      return {
        result: `Updated draft course ${trackId} ("${updated.title}").`,
        summary: `Updated the draft: ${updated.title}`,
        patch: {
          report,
          draftFingerprint: await this.courseFiles.draftFingerprint(trackId),
        },
      };
    } catch (err) {
      return {
        result: `Not updated: ${(err as Error).message}`,
        isError: true,
        summary: 'Tried to update the draft (refused)',
        patch: { report },
      };
    }
  }

  /**
   * Cover candidates queued in the draft's cover slot (`track:<id>:cover`, the
   * slot the course builder's cover field reads), so the reviewer picks one
   * there. Never sets the cover itself, and asks only once per draft.
   */
  private async suggestCovers(
    build: CourseLabBuild,
    description: unknown,
    user: TokenUser | undefined,
  ): Promise<CourseLabToolOutcome> {
    const refuse = (result: string, summary: string) => ({
      result,
      isError: true,
      summary,
    });
    if (!build.trackId) {
      return refuse(
        'Load the draft first; cover candidates are made for the loaded draft.',
        'Tried to suggest covers before loading',
      );
    }
    const text = typeof description === 'string' ? description.trim() : '';
    if (text.length < 10) {
      return refuse(
        'Describe the cover scene in a sentence or two.',
        'Tried to suggest covers without a description',
      );
    }
    if (!user) {
      return refuse(
        'Cover images are made as the person who sent the message, and none is known for this turn. Tell the person to generate a cover in the course builder.',
        'Could not suggest covers (no person to act as)',
      );
    }
    const track = await this.dataSource.getRepository(Track).findOne({
      where: { id: build.trackId },
      select: ['id', 'coverImageUrl', 'imageStyleId'],
    });
    if (track?.coverImageUrl) {
      return refuse(
        'The course already has a cover image.',
        'Did not suggest covers: the course has one',
      );
    }
    const slotKey = `track:${build.trackId}:cover`;
    const already = await this.dataSource.getRepository(GeneratedImage).count({
      where: {
        slotKey,
        status: In([
          GeneratedImageStatus.QUEUED,
          GeneratedImageStatus.RUNNING,
          GeneratedImageStatus.SUCCEEDED,
        ]),
      },
    });
    if (already > 0) {
      return refuse(
        'Cover candidates for this draft already exist; the person picks one in the course builder.',
        'Did not suggest covers: candidates are already waiting',
      );
    }
    try {
      const out = await this.imageStudio.generate(user, {
        slotKind: ImageSlotKind.COURSE_COVER,
        slotKey,
        styleId:
          track?.imageStyleId ??
          getSlotProfile(ImageSlotKind.COURSE_COVER).defaultStyleId,
        description: text.slice(0, 1000),
      } as GenerateImageRequestDto);
      return {
        result:
          `Queued ${out.images.length} cover candidates. They appear under the cover field in the ` +
          'course builder in a minute or two; tell the person to pick one there.',
        summary: `Started ${out.images.length} cover images to pick from`,
      };
    } catch (err) {
      return refuse(
        `Cover images could not be started (${(err as Error).message}). Tell the person to generate a cover in the course builder.`,
        'Could not start cover images',
      );
    }
  }
}
