import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import { plainToInstance } from 'class-transformer';
import { validate, ValidationError } from 'class-validator';
import { DataSource, In, IsNull, Not } from 'typeorm';
import { ExecutionManager } from 'src/common/execution/execution-manager';
import { ContentAccessService } from 'src/authorization/service/content-access.service';
import { Track } from '../entity/track.entity';
import { LoggerService } from 'src/logger/logger.service';
import { Scenarios } from 'src/learn/entity/scenarios.entity';
import { ScenarioEngine } from 'src/learn/enum/scenario-engine.enum';
import { ScenarioStatus } from 'src/learn/type/scenario.type';
import { Competency } from 'src/learn/entity/competency.entity';
import { Case } from 'src/case/entity/case.entity';
import { CaseStatus } from 'src/case/type/cases.type';
import { UpsertTrackStructureDto } from '../dto/upsert-track-structure.dto';
import { TrackSummaryResponseDto } from '../dto/create-track.dto';
import { TrackItemType, TrackStatus } from '../type/track.type';
import {
  COURSE_FILE_FORMAT,
  CourseCheckReport,
  CourseCheckResult,
  CourseFile,
  CourseFileItem,
  CourseFileRoleplayRef,
  CourseLabListEntry,
  TrackCourseLab,
} from '../type/course-file.type';
import { remapLandingPageSections } from '../util/track-landing-page.util';
import { validateTrackStructure } from './track-structure.validator';
import {
  checkLength,
  checkPublishReady,
  checkPassMarks,
  checkSafety,
  checkSkillCoverage,
  LATER_CHECKS,
} from '../util/course-file-checks.util';
import { TrackService } from './track.service';
import { TrackSharedService } from './track-shared.service';
import { TrackGuideNotesService } from './track-guide-notes.service';

/** What an import resolved each named reference to. */
interface ResolvedRefs {
  scenarioIds: Map<string, number>;
  caseIds: Map<string, string>;
  competencyIds: string[] | null;
}

/**
 * Course Lab's round trip: a course to one file and a file to a new draft.
 *
 * The import goes through the same doors as the course builder — create, save
 * the structure, save the guide notes — so a file is cleaned, checked and
 * refused exactly as an admin's own save would be. It always makes a new DRAFT:
 * a file never edits or publishes a course somebody may be taking.
 */
@Injectable()
export class TrackCourseFileService {
  private readonly logger = LoggerService.getInstance(
    TrackCourseFileService.name,
  );

  constructor(
    private readonly dataSource: DataSource,
    private readonly trackService: TrackService,
    private readonly trackSharedService: TrackSharedService,
    private readonly trackGuideNotesService: TrackGuideNotesService,
    private readonly contentAccessService: ContentAccessService,
  ) {}

  async exportCourse(trackId: string): Promise<CourseFile> {
    const track = await this.trackSharedService.getTrackWithStructure(trackId);
    const items = track.sections.flatMap((s) => s.items);

    const scenarioIds = [
      ...new Set(
        items
          .filter((i) => i.type === TrackItemType.ROLEPLAY && i.scenarioId)
          .map((i) => i.scenarioId!),
      ),
    ];
    const scenarios = scenarioIds.length
      ? await this.dataSource
          .getRepository(Scenarios)
          .find({ where: { id: In(scenarioIds) }, withDeleted: true })
      : [];
    const scenarioById = new Map(scenarios.map((s) => [s.id, s]));

    const caseIds = [
      ...new Set(
        items
          .filter((i) => i.type === TrackItemType.CASE && i.caseId)
          .map((i) => i.caseId!),
      ),
    ];
    const cases = caseIds.length
      ? await this.dataSource
          .getRepository(Case)
          .find({ where: { id: In(caseIds) }, withDeleted: true })
      : [];
    const caseById = new Map(cases.map((c) => [c.id, c]));

    const competencyIds = track.competencyIds ?? [];
    const competencies = competencyIds.length
      ? await this.dataSource
          .getRepository(Competency)
          .find({ where: { id: In(competencyIds) } })
      : [];
    const competencyName = new Map(competencies.map((c) => [c.id, c.name]));

    const sectionKey = new Map<string, string>();
    const itemKey = new Map<string, string>();
    const sections = track.sections.map((section, si) => {
      const sKey = `s${si + 1}`;
      sectionKey.set(section.id, sKey);
      return {
        key: sKey,
        title: section.title,
        description: section.description ?? null,
        items: section.items.map((item, ii): CourseFileItem => {
          const iKey = `${sKey}-i${ii + 1}`;
          itemKey.set(item.id, iKey);
          const out: CourseFileItem = {
            key: iKey,
            type: item.type,
            title: item.title,
            description: item.description ?? null,
          };
          if (item.type === TrackItemType.ROLEPLAY && item.scenarioId) {
            out.roleplay = this.roleplayRef(
              item.scenarioId,
              scenarioById.get(item.scenarioId),
            );
          }
          if (item.type === TrackItemType.CASE && item.caseId) {
            out.case = {
              id: item.caseId,
              title: caseById.get(item.caseId)?.title ?? '',
            };
          }
          out.content = item.content ?? null;
          out.completionCriteria = item.completionCriteria ?? null;
          out.hasDiscussion = item.hasDiscussion;
          const itemLab = track.courseLab?.items?.[item.id];
          if (itemLab) out.lab = itemLab;
          return out;
        }),
      };
    });

    const notes = track.guideNotes ?? null;
    return {
      format: COURSE_FILE_FORMAT,
      title: track.title,
      description: track.description ?? null,
      coverImageUrl: track.coverImageUrl ?? null,
      isGlobal: track.isGlobal,
      estimatedDurationMinutes: track.estimatedDurationMinutes ?? null,
      imageStyle: track.imageStyleId ?? null,
      competencies: competencyIds
        .map((id) => competencyName.get(id))
        .filter((name): name is string => !!name),
      landingPage: remapLandingPageSections(track.landingPage, sectionKey),
      guideNotes: notes
        ? {
            notes: notes.notes ?? null,
            tension: Object.fromEntries(
              Object.entries(notes.tension ?? {})
                .filter(([id]) => itemKey.has(id))
                .map(([id, level]) => [itemKey.get(id)!, level]),
            ),
          }
        : null,
      sections,
      ...(track.courseLab?.lab ? { lab: track.courseLab.lab } : {}),
    };
  }

  /**
   * Everything an import does before it writes: shape, references, ids, and
   * the builder's own validation. Shared with the check report so "loads
   * cleanly" means exactly what a real import would do.
   */
  private async prepare(
    file: CourseFile,
  ): Promise<{ refs: ResolvedRefs; structure: UpsertTrackStructureDto }> {
    this.assertShape(file);
    const refs = await this.resolveRefs(file);
    for (const item of file.sections.flatMap((s) => s.items)) {
      fillMissingContentIds(item.content);
    }

    const structure = plainToInstance(UpsertTrackStructureDto, {
      sections: file.sections.map((section, si) => ({
        title: section.title,
        description: section.description ?? undefined,
        order: si + 1,
        items: section.items.map((item, ii) => ({
          type: item.type,
          order: ii + 1,
          title: item.title,
          description: item.description ?? undefined,
          scenarioId: refs.scenarioIds.get(item.key),
          caseId: refs.caseIds.get(item.key),
          content: item.content ?? undefined,
          completionCriteria: item.completionCriteria ?? undefined,
          hasDiscussion: item.hasDiscussion,
        })),
      })),
    });
    const errors = await validate(structure);
    if (errors.length > 0) {
      throw new BadRequestException(
        `The course file's sections are not valid: ${flattenErrors(errors).join('; ')}`,
      );
    }

    // The structure rules the course builder's save applies, on a copy so
    // nothing here is changed by them.
    try {
      validateTrackStructure(structuredClone(structure.sections));
    } catch (err) {
      throw new BadRequestException((err as Error).message);
    }
    return { refs, structure };
  }

  /**
   * Course Lab's check report for a file, without writing anything. Check 1
   * runs the import's own preparation; the rest are the code checks.
   */
  async checkCourse(input: CourseFile): Promise<CourseCheckReport> {
    const file = structuredClone(input);
    const problems: string[] = [];
    try {
      await this.prepare(file);
    } catch (err) {
      problems.push((err as Error).message);
    }
    const loads: CourseCheckResult = {
      id: 1,
      name: 'Loads cleanly',
      status: problems.length ? 'fail' : 'pass',
      blocking: true,
      problems,
    };
    const readable = Array.isArray(file?.sections);
    const length = readable ? checkLength(file) : null;
    const checks = [
      loads,
      ...(readable
        ? [
            checkSkillCoverage(file),
            length!.result,
            checkPassMarks(file),
            checkSafety(file),
            checkPublishReady(file),
          ]
        : []),
      ...LATER_CHECKS,
    ].sort((a, b) => a.id - b.id);
    return {
      ready: !checks.some((c) => c.blocking && c.status === 'fail'),
      estimatedMinutes: length?.minutes ?? null,
      checks,
    };
  }

  /**
   * The Course Lab page: every course loaded from a file that the caller may
   * see (an organization-restricted admin sees only their own), newest first,
   * each with its check report run fresh from the course as it is now.
   */
  async listCourseLab(): Promise<CourseLabListEntry[]> {
    const createdBy = await this.contentAccessService.ownerFilterFor();
    const tracks = await this.dataSource.getRepository(Track).find({
      where: {
        courseLab: Not(IsNull()),
        ...(createdBy !== null ? { createdBy } : {}),
      },
      order: { updatedAt: 'DESC' },
      take: 200,
    });
    const entries: CourseLabListEntry[] = [];
    for (const track of tracks) {
      const report = await this.checkCourse(await this.exportCourse(track.id));
      entries.push({
        id: track.id,
        title: track.title,
        status: track.status,
        updatedAt: track.updatedAt,
        loadedAt: track.courseLab!.loadedAt,
        totalItems: track.totalItems,
        report,
      });
    }
    return entries;
  }

  /**
   * A new draft course from a file. Every unresolved reference is reported at
   * once, before anything is written. If the structure is then refused, the
   * half-made draft is deleted again so a failed import leaves nothing behind.
   */
  async importCourse(file: CourseFile): Promise<TrackSummaryResponseDto> {
    const { refs, structure } = await this.prepare(file);

    const created = await this.trackService.createTrack({
      title: file.title,
      description: file.description ?? undefined,
      coverImageUrl: file.coverImageUrl ?? undefined,
      isGlobal: file.isGlobal ?? false,
      estimatedDurationMinutes: file.estimatedDurationMinutes ?? undefined,
      imageStyleId: file.imageStyle ?? undefined,
      competencyIds: refs.competencyIds,
      status: TrackStatus.DRAFT,
    });

    try {
      await this.trackService.upsertStructure(created.id, structure);
      await this.applyCourseExtras(created.id, file, false);
    } catch (err) {
      await this.trackService
        .deleteTrack(created.id)
        .catch((cleanupErr) =>
          this.logger.error(
            `Course file import: could not delete the failed draft ${created.id}: ${(cleanupErr as Error).message}`,
          ),
        );
      throw err;
    }

    this.logger.info(`Course file imported as draft ${created.id}`);
    return created;
  }

  /**
   * Overwrites a Course Lab draft with a course file: the build agent's
   * changes after it loaded. Only a draft loaded from a course file, and
   * only while it is still a draft; the structure is replaced through the
   * course builder's own save, so the same rules hold.
   */
  async updateCourse(
    trackId: string,
    file: CourseFile,
  ): Promise<TrackSummaryResponseDto> {
    const track = await this.dataSource.getRepository(Track).findOne({
      where: { id: trackId },
      select: ['id', 'status', 'courseLab'],
    });
    if (!track) throw new NotFoundException('The draft course is gone.');
    if (!track.courseLab) {
      throw new BadRequestException(
        'Only a course loaded from a course file can be updated from one.',
      );
    }
    if (track.status !== TrackStatus.DRAFT) {
      throw new ConflictException(
        'The course is no longer a draft, so it cannot be overwritten.',
      );
    }
    const { refs, structure } = await this.prepare(file);
    // Keep the draft's ids where the file keeps its shape (same position, and
    // for an item the same type), so it is edited in place, not rebuilt.
    const existing =
      await this.trackSharedService.getTrackWithStructure(trackId);
    structure.sections.forEach((section, si) => {
      const old = existing.sections[si];
      if (!old) return;
      section.id = old.id;
      section.items.forEach((item, ii) => {
        const oldItem = old.items[ii];
        if (oldItem && oldItem.type === item.type) item.id = oldItem.id;
      });
    });
    // Structure first: it is the step most likely to refuse, and refusing
    // before anything is written leaves the draft as it was.
    await this.trackService.upsertStructure(trackId, structure);
    const updated = await this.trackService.updateTrack(trackId, {
      title: file.title,
      description: file.description ?? '',
      ...(file.coverImageUrl ? { coverImageUrl: file.coverImageUrl } : {}),
      ...(file.estimatedDurationMinutes
        ? { estimatedDurationMinutes: file.estimatedDurationMinutes }
        : {}),
      imageStyleId: file.imageStyle ?? null,
      competencyIds: refs.competencyIds,
    });
    await this.applyCourseExtras(trackId, file, true);
    this.logger.info(`Course file updated draft ${trackId}`);
    return updated;
  }

  /**
   * A fingerprint of the course as it is now, from its course file. It
   * changes whenever anyone edits the course, so the build agent can tell a
   * person's edits apart from its own before it overwrites the draft.
   */
  async draftFingerprint(trackId: string): Promise<string> {
    const file = await this.exportCourse(trackId);
    return createHash('sha256').update(JSON.stringify(file)).digest('hex');
  }

  /**
   * What a course file sets beyond its structure: landing page, guide notes
   * and the Lab notes. `replace` clears what the file leaves out.
   */
  private async applyCourseExtras(
    trackId: string,
    file: CourseFile,
    replace: boolean,
  ): Promise<void> {
    const saved = await this.trackSharedService.getTrackWithStructure(trackId);
    const sectionIdByKey = new Map<string, string>();
    const itemIdByKey = new Map<string, string>();
    file.sections.forEach((section, si) => {
      const savedSection = saved.sections[si];
      sectionIdByKey.set(section.key, savedSection.id);
      section.items.forEach((item, ii) =>
        itemIdByKey.set(item.key, savedSection.items[ii].id),
      );
    });

    if (file.landingPage || replace) {
      await this.trackService.updateTrack(trackId, {
        landingPage: file.landingPage
          ? (remapLandingPageSections(file.landingPage, sectionIdByKey) as any)
          : null,
      });
    }
    const notes = file.guideNotes;
    if (
      replace ||
      (notes && (notes.notes || Object.keys(notes.tension ?? {}).length))
    ) {
      const unknown = Object.keys(notes?.tension ?? {}).filter(
        (key) => !itemIdByKey.has(key),
      );
      if (unknown.length > 0) {
        throw new BadRequestException(
          `Guide notes name items that are not in the file: ${unknown.join(', ')}`,
        );
      }
      await this.trackGuideNotesService.save(trackId, {
        notes: notes?.notes ?? null,
        tension: Object.fromEntries(
          Object.entries(notes?.tension ?? {}).map(([key, level]) => [
            itemIdByKey.get(key)!,
            level,
          ]),
        ),
      });
    }
    const itemLabs = Object.fromEntries(
      file.sections
        .flatMap((section) => section.items)
        .filter((item) => item.lab)
        .map((item) => [itemIdByKey.get(item.key)!, item.lab!]),
    );
    const courseLab: TrackCourseLab = {
      loadedAt: new Date().toISOString(),
      loadedBy: Number(ExecutionManager.getUserId()) || null,
      lab: file.lab ?? null,
      items: itemLabs,
    };
    await this.dataSource
      .getRepository(Track)
      .update({ id: trackId }, { courseLab: courseLab as any });
  }

  private roleplayRef(
    scenarioId: number,
    scenario: Scenarios | undefined,
  ): CourseFileRoleplayRef {
    const labCode = scenario?.metadata?.labRoleplay?.code;
    if (scenario?.engine === ScenarioEngine.ROLEPLAY_LAB && labCode) {
      return { lab: labCode };
    }
    return { scenarioId, title: scenario?.title ?? '' };
  }

  private assertShape(file: CourseFile): void {
    if (!file || file.format !== COURSE_FILE_FORMAT) {
      throw new BadRequestException(
        `Not a course file: "format" must be "${COURSE_FILE_FORMAT}"`,
      );
    }
    if (typeof file.title !== 'string' || !file.title.trim()) {
      throw new BadRequestException('The course file needs a title');
    }
    if (!Array.isArray(file.sections) || file.sections.length === 0) {
      throw new BadRequestException(
        'The course file needs at least one section',
      );
    }
    const keys = new Set<string>();
    for (const section of file.sections) {
      if (!Array.isArray(section?.items)) {
        throw new BadRequestException(
          `Section "${section?.key ?? '?'}" needs an items list`,
        );
      }
      for (const key of [section.key, ...section.items.map((i) => i?.key)]) {
        if (typeof key !== 'string' || !key.trim()) {
          throw new BadRequestException(
            'Every section and item in a course file needs a key',
          );
        }
        if (keys.has(key)) {
          throw new BadRequestException(
            `Key "${key}" is used twice in the course file`,
          );
        }
        keys.add(key);
      }
    }
  }

  /** Every named reference, resolved; all failures reported together. */
  private async resolveRefs(file: CourseFile): Promise<ResolvedRefs> {
    const problems: string[] = [];
    const items = file.sections.flatMap((s) => s.items);
    const scenarioIds = new Map<string, number>();
    const caseIds = new Map<string, string>();

    const roleplayItems = items.filter(
      (i) => i.type === TrackItemType.ROLEPLAY && i.roleplay,
    );
    if (roleplayItems.length > 0) {
      const scenarioRepo = this.dataSource.getRepository(Scenarios);
      const labShells = await scenarioRepo.find({
        where: {
          engine: ScenarioEngine.ROLEPLAY_LAB,
          status: ScenarioStatus.ACTIVE,
        },
      });
      const labByCode = new Map<string, number>();
      for (const shell of labShells) {
        const code = shell.metadata?.labRoleplay?.code;
        if (code) labByCode.set(String(code).toUpperCase(), shell.id);
      }
      for (const item of roleplayItems) {
        const ref = item.roleplay!;
        if ('lab' in ref) {
          const id = labByCode.get(String(ref.lab).toUpperCase());
          if (id) scenarioIds.set(item.key, id);
          else
            problems.push(
              `${item.key}: no released Roleplay Lab roleplay ${ref.lab}`,
            );
          continue;
        }
        const byId = ref.scenarioId
          ? await scenarioRepo.findOne({
              where: { id: ref.scenarioId, status: ScenarioStatus.ACTIVE },
            })
          : null;
        if (byId && (!ref.title || byId.title === ref.title)) {
          scenarioIds.set(item.key, byId.id);
          continue;
        }
        const byTitle = ref.title
          ? await scenarioRepo.find({
              where: { title: ref.title, status: ScenarioStatus.ACTIVE },
              take: 2,
            })
          : [];
        if (byTitle.length === 1) scenarioIds.set(item.key, byTitle[0].id);
        else
          problems.push(
            byTitle.length > 1
              ? `${item.key}: more than one published roleplay is called "${ref.title}"`
              : `${item.key}: no published roleplay "${ref.title || ref.scenarioId}"`,
          );
      }
    }

    for (const item of items.filter(
      (i) => i.type === TrackItemType.CASE && i.case,
    )) {
      const ref = item.case!;
      const caseRepo = this.dataSource.getRepository(Case);
      const byId = ref.id
        ? await caseRepo.findOne({
            where: { id: ref.id, status: CaseStatus.ACTIVE },
          })
        : null;
      if (byId && (!ref.title || byId.title === ref.title)) {
        caseIds.set(item.key, byId.id);
        continue;
      }
      const byTitle = ref.title
        ? await caseRepo.find({
            where: { title: ref.title, status: CaseStatus.ACTIVE },
            take: 2,
          })
        : [];
      if (byTitle.length === 1) caseIds.set(item.key, byTitle[0].id);
      else
        problems.push(
          `${item.key}: no single published case "${ref.title || ref.id}"`,
        );
    }

    let competencyIds: string[] | null = null;
    const names = file.competencies ?? [];
    if (names.length > 0) {
      const shared = await this.dataSource
        .getRepository(Competency)
        .find({ where: { isCustom: false } });
      const idByName = new Map(
        shared.map((c) => [c.name.trim().toLowerCase(), c.id]),
      );
      competencyIds = [];
      for (const name of names) {
        const id = idByName.get(String(name).trim().toLowerCase());
        if (id) competencyIds.push(id);
        else problems.push(`competency "${name}" does not exist`);
      }
    }

    if (problems.length > 0) {
      throw new BadRequestException(
        `The course file names things this environment doesn't have: ${problems.join('; ')}`,
      );
    }
    return { scenarioIds, caseIds, competencyIds };
  }
}

/**
 * Lists whose entries need an id that nothing else in the content points at.
 * Ids that are referenced (branching scenes and choices, sort buckets and
 * items, annotation lines and labels) are left to the author on purpose: a
 * generated one could never be referenced. Ids need only be unique strings.
 */
const ID_LISTS = new Set([
  'questions',
  'options',
  'prompts',
  'blanks',
  'resources',
  'interjections',
]);

/**
 * Gives each entry of an `ID_LISTS` list without an id a new one, in place.
 * A question whose options mark the right ones with `correct: true` gets its
 * `correctOptionIds` from them, so a hand-written file never names an id.
 */
export function fillMissingContentIds(content: unknown): void {
  fillIds(content);
  markCorrectOptions(content);
}

function markCorrectOptions(content: unknown): void {
  if (Array.isArray(content)) {
    content.forEach(markCorrectOptions);
    return;
  }
  if (!content || typeof content !== 'object') return;
  const node = content as Record<string, any>;
  if (
    Array.isArray(node.options) &&
    node.options.some((o: any) => o && typeof o.correct === 'boolean')
  ) {
    if (!Array.isArray(node.correctOptionIds)) {
      node.correctOptionIds = node.options
        .filter((o: any) => o?.correct === true)
        .map((o: any) => o.id);
    }
    for (const option of node.options) {
      if (option && typeof option === 'object') delete option.correct;
    }
  }
  Object.values(node).forEach(markCorrectOptions);
}

function fillIds(content: unknown): void {
  if (Array.isArray(content)) {
    content.forEach(fillIds);
    return;
  }
  if (!content || typeof content !== 'object') return;
  for (const [key, value] of Object.entries(content)) {
    if (ID_LISTS.has(key) && Array.isArray(value)) {
      for (const entry of value) {
        if (
          entry &&
          typeof entry === 'object' &&
          !Array.isArray(entry) &&
          (typeof entry.id !== 'string' || !entry.id.trim())
        ) {
          entry.id = uuidv4();
        }
      }
    }
    fillIds(value);
  }
}

function flattenErrors(errors: ValidationError[], path = ''): string[] {
  return errors.flatMap((error) => {
    const here = path ? `${path}.${error.property}` : error.property;
    const own = Object.values(error.constraints ?? {}).map(
      (message) => `${here}: ${message}`,
    );
    return [...own, ...flattenErrors(error.children ?? [], here)];
  });
}
