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
      'length, pass marks, safety. Writes nothing.',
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
    const report = await this.courseFiles.checkCourse(build.file);
    const toFix = failing(report);
    return {
      result: reportText(report),
      summary: report.ready
        ? `Ran the checks: ready for review, about ${report.estimatedMinutes} min`
        : `Ran the checks: ${toFix} to fix`,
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
    const report = await this.courseFiles.checkCourse(build.file);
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
