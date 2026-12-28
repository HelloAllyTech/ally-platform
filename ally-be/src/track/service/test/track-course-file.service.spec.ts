import { BadRequestException } from '@nestjs/common';
import {
  fillMissingContentIds,
  TrackCourseFileService,
} from '../track-course-file.service';
import { Scenarios } from 'src/learn/entity/scenarios.entity';
import { Competency } from 'src/learn/entity/competency.entity';
import { Case } from 'src/case/entity/case.entity';
import { Track } from '../../entity/track.entity';
import { ScenarioEngine } from 'src/learn/enum/scenario-engine.enum';
import { TrackItemType } from '../../type/track.type';
import { COURSE_FILE_FORMAT, CourseFile } from '../../type/course-file.type';

const LAB_SHELL = {
  id: 501,
  title: 'Rohit',
  engine: ScenarioEngine.ROLEPLAY_LAB,
  metadata: { labRoleplay: { id: 'rohit', code: 'LAB-011' } },
};
const CLASSIC = { id: 17, title: 'Quiet Student', engine: undefined };
const COMPETENCY = { id: 'c-1', name: 'Verbal Communication', isCustom: false };

const trackRepo = {
  update: jest.fn(async () => ({})),
  findOne: jest.fn(async (): Promise<any> => null),
  find: jest.fn(async () => [] as any[]),
};

function repoFor(entity: unknown) {
  if (entity === Track) return trackRepo;
  if (entity === Scenarios) {
    return {
      find: jest.fn(async ({ where }: any) => {
        if (where.engine === ScenarioEngine.ROLEPLAY_LAB) return [LAB_SHELL];
        if (where.id) return [LAB_SHELL, CLASSIC];
        return where.title === CLASSIC.title ? [CLASSIC] : [];
      }),
      findOne: jest.fn(async ({ where }: any) =>
        where.id === CLASSIC.id ? CLASSIC : null,
      ),
    };
  }
  if (entity === Competency) {
    return { find: jest.fn(async () => [COMPETENCY]) };
  }
  if (entity === Case) {
    return {
      find: jest.fn(async () => []),
      findOne: jest.fn(async () => null),
    };
  }
  throw new Error('unexpected repository');
}

function landing(sectionIds: string[]) {
  return {
    version: 1,
    arc: {
      enabled: true,
      chapters: sectionIds.map((sectionId) => ({
        sectionId,
        beat: null,
        teaser: 'Next',
      })),
      hardCallSectionId: sectionIds[1],
    },
  };
}

const SOURCE = {
  id: 't-1',
  title: 'Course',
  description: '<p>About</p>',
  coverImageUrl: 'https://img/cover.png',
  isGlobal: false,
  estimatedDurationMinutes: 30,
  imageStyleId: 'documentary_photo',
  competencyIds: ['c-1'],
  landingPage: landing(['sec-a', 'sec-b']),
  guideNotes: { notes: 'Be gentle', tension: { 'item-2': 'high' } },
  sections: [
    {
      id: 'sec-a',
      title: 'One',
      description: null,
      items: [
        {
          id: 'item-1',
          type: TrackItemType.ROLEPLAY,
          title: 'Lab practice',
          scenarioId: 501,
          content: null,
          completionCriteria: { minScore: 40 },
          hasDiscussion: false,
        },
      ],
    },
    {
      id: 'sec-b',
      title: 'Two',
      description: 'Second',
      items: [
        {
          id: 'item-2',
          type: TrackItemType.ROLEPLAY,
          title: 'Classic practice',
          scenarioId: 17,
          content: null,
          completionCriteria: null,
          hasDiscussion: true,
        },
      ],
    },
  ],
};

describe('TrackCourseFileService', () => {
  let trackService: any;
  let trackSharedService: any;
  let guideNotes: any;
  let service: TrackCourseFileService;
  let contentAccess: any;

  beforeEach(() => {
    jest.clearAllMocks();
    contentAccess = { ownerFilterFor: jest.fn(async () => null) };
    trackService = {
      createTrack: jest.fn(async () => ({ id: 'new-track' })),
      upsertStructure: jest.fn(async () => ({ success: true })),
      updateTrack: jest.fn(async () => ({})),
      deleteTrack: jest.fn(async () => ({ success: true })),
    };
    trackSharedService = {
      getTrackWithStructure: jest.fn(async (id: string) =>
        id === 't-1'
          ? SOURCE
          : {
              id,
              sections: [
                { id: 'new-a', items: [{ id: 'new-1' }] },
                { id: 'new-b', items: [{ id: 'new-2' }] },
              ],
            },
      ),
    };
    guideNotes = { save: jest.fn(async () => ({})) };
    service = new TrackCourseFileService(
      { getRepository: jest.fn(repoFor) } as any,
      trackService,
      trackSharedService,
      guideNotes,
      contentAccess,
    );
  });

  it('exports with keys and names instead of ids', async () => {
    const file = await service.exportCourse('t-1');

    expect(file.format).toBe(COURSE_FILE_FORMAT);
    expect(file.competencies).toEqual(['Verbal Communication']);
    expect(file.sections.map((s) => s.key)).toEqual(['s1', 's2']);
    expect(file.sections[0].items[0]).toMatchObject({
      key: 's1-i1',
      roleplay: { lab: 'LAB-011' },
    });
    expect(file.sections[1].items[0].roleplay).toEqual({
      scenarioId: 17,
      title: 'Quiet Student',
    });
    expect(file.landingPage?.arc.chapters.map((c) => c.sectionId)).toEqual([
      's1',
      's2',
    ]);
    expect(file.landingPage?.arc.hardCallSectionId).toBe('s2');
    expect(file.guideNotes).toEqual({
      notes: 'Be gentle',
      tension: { 's2-i1': 'high' },
    });
    expect(JSON.stringify(file)).not.toMatch(/sec-a|item-1|c-1/);
  });

  it('imports as a new draft, resolving names and re-pointing keys', async () => {
    const file = await service.exportCourse('t-1');
    await service.importCourse(file);

    expect(trackService.createTrack).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'DRAFT', competencyIds: ['c-1'] }),
    );
    const structure = trackService.upsertStructure.mock.calls[0][1];
    expect(structure.sections[0].items[0].scenarioId).toBe(501);
    expect(structure.sections[1].items[0].scenarioId).toBe(17);
    expect(structure.sections[1].order).toBe(2);

    const page = trackService.updateTrack.mock.calls[0][1].landingPage;
    expect(page.arc.chapters.map((c: any) => c.sectionId)).toEqual([
      'new-a',
      'new-b',
    ]);
    expect(page.arc.hardCallSectionId).toBe('new-b');
    expect(guideNotes.save).toHaveBeenCalledWith('new-track', {
      notes: 'Be gentle',
      tension: { 'new-2': 'high' },
    });
  });

  it('lists every missing reference before writing anything', async () => {
    const file: CourseFile = await service.exportCourse('t-1');
    file.sections[0].items[0].roleplay = { lab: 'LAB-999' };
    file.competencies = ['Mind reading'];

    await expect(service.importCourse(file)).rejects.toThrow(
      /LAB-999.*Mind reading/,
    );
    expect(trackService.createTrack).not.toHaveBeenCalled();
  });

  it('refuses a repeated key', async () => {
    const file = await service.exportCourse('t-1');
    file.sections[1].items[0].key = 's1-i1';

    await expect(service.importCourse(file)).rejects.toThrow(
      BadRequestException,
    );
    expect(trackService.createTrack).not.toHaveBeenCalled();
  });

  it('deletes the draft again when the structure is refused', async () => {
    trackService.upsertStructure.mockRejectedValue(
      new BadRequestException('bad quiz'),
    );
    const file = await service.exportCourse('t-1');

    await expect(service.importCourse(file)).rejects.toThrow('bad quiz');
    expect(trackService.deleteTrack).toHaveBeenCalledWith('new-track');
  });

  describe('updateCourse', () => {
    const labDraft = { id: 't-1', status: 'DRAFT', courseLab: { lab: null } };

    it('overwrites a Lab draft in place, keeping ids where the shape holds', async () => {
      trackRepo.findOne.mockResolvedValueOnce(labDraft);
      const file = await service.exportCourse('t-1');
      file.title = 'New title';
      file.guideNotes = null;

      await service.updateCourse('t-1', file);

      expect(trackService.createTrack).not.toHaveBeenCalled();
      const structure = trackService.upsertStructure.mock.calls[0][1];
      expect(trackService.upsertStructure.mock.calls[0][0]).toBe('t-1');
      expect(structure.sections.map((x: any) => x.id)).toEqual([
        'sec-a',
        'sec-b',
      ]);
      expect(structure.sections[0].items[0].id).toBe('item-1');
      expect(trackService.updateTrack).toHaveBeenCalledWith(
        't-1',
        expect.objectContaining({ title: 'New title', competencyIds: ['c-1'] }),
      );
      // Notes the file no longer has are cleared, not left behind.
      expect(guideNotes.save).toHaveBeenCalledWith('t-1', {
        notes: null,
        tension: {},
      });
    });

    it('gives an item a new id when its type changed', async () => {
      trackRepo.findOne.mockResolvedValueOnce(labDraft);
      const file = await service.exportCourse('t-1');
      file.sections[0].items[0] = {
        key: 's1-i1',
        type: TrackItemType.JOURNAL,
        title: 'Reflect',
        content: { prompts: [{ prompt: 'What did you notice?' }] },
      } as any;

      await service.updateCourse('t-1', file);

      const structure = trackService.upsertStructure.mock.calls[0][1];
      expect(structure.sections[0].id).toBe('sec-a');
      expect(structure.sections[0].items[0].id).toBeUndefined();
    });

    it('refuses a course that has left draft, before writing anything', async () => {
      trackRepo.findOne.mockResolvedValueOnce({
        ...labDraft,
        status: 'IN_REVIEW',
      });
      const file = await service.exportCourse('t-1');
      await expect(service.updateCourse('t-1', file)).rejects.toThrow(
        /no longer a draft/,
      );
      expect(trackService.upsertStructure).not.toHaveBeenCalled();
    });

    it('refuses a course that was not loaded from a course file', async () => {
      trackRepo.findOne.mockResolvedValueOnce({ ...labDraft, courseLab: null });
      const file = await service.exportCourse('t-1');
      await expect(service.updateCourse('t-1', file)).rejects.toThrow(
        /course file/,
      );
    });
  });

  it('fingerprints a course the same way until it changes', async () => {
    const first = await service.draftFingerprint('t-1');
    expect(await service.draftFingerprint('t-1')).toBe(first);
    expect(first).toMatch(/^[0-9a-f]{64}$/);
  });

  it('carries the image style both ways', async () => {
    const file = await service.exportCourse('t-1');
    expect(file.imageStyle).toBe('documentary_photo');

    await service.importCourse(file);
    expect(trackService.createTrack).toHaveBeenCalledWith(
      expect.objectContaining({ imageStyleId: 'documentary_photo' }),
    );
  });

  it('checks a file without writing anything', async () => {
    const file = await service.exportCourse('t-1');
    const report = await service.checkCourse(file);

    expect(report.checks.map((c) => c.id)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
    ]);
    expect(report.checks[0]).toMatchObject({
      name: 'Loads cleanly',
      status: 'pass',
    });
    expect(report.estimatedMinutes).toBeGreaterThan(0);
    expect(trackService.createTrack).not.toHaveBeenCalled();
    expect(trackService.upsertStructure).not.toHaveBeenCalled();
  });

  it('reports a file that would not load as not ready', async () => {
    const file = await service.exportCourse('t-1');
    file.sections[0].items[0].roleplay = { lab: 'LAB-999' };

    const report = await service.checkCourse(file);
    expect(report.ready).toBe(false);
    expect(report.checks[0].status).toBe('fail');
    expect(report.checks[0].problems[0]).toMatch(/LAB-999/);
  });

  it("leaves the caller's file untouched when checking", async () => {
    const file = await service.exportCourse('t-1');
    file.sections[0].items[0].type = TrackItemType.QUIZ;
    file.sections[0].items[0].content = { questions: [{ prompt: 'Q' }] };
    const before = JSON.stringify(file);

    await service.checkCourse(file);
    expect(JSON.stringify(file)).toBe(before);
  });

  it("keeps the file's lab notes and gives them back on export", async () => {
    const file = await service.exportCourse('t-1');
    file.lab = { skills: [{ code: 'MS-02' }], timeBudgetMinutes: 30 };
    file.sections[1].items[0].lab = { purpose: 'practise', skills: ['MS-02'] };
    await service.importCourse(file);

    const [where, patch] = trackRepo.update.mock.calls[0] as any[];
    expect(where).toEqual({ id: 'new-track' });
    expect(patch.courseLab).toMatchObject({
      lab: { skills: [{ code: 'MS-02' }], timeBudgetMinutes: 30 },
      items: { 'new-2': { purpose: 'practise', skills: ['MS-02'] } },
    });

    trackSharedService.getTrackWithStructure.mockResolvedValueOnce({
      ...SOURCE,
      courseLab: {
        ...patch.courseLab,
        items: { 'item-2': { purpose: 'practise' } },
      },
    });
    const again = await service.exportCourse('t-1');
    expect(again.lab).toEqual(file.lab);
    expect(again.sections[1].items[0].lab).toEqual({ purpose: 'practise' });
    expect(again.sections[0].items[0].lab).toBeUndefined();
  });

  it('lists Lab courses only for the creator when the caller is restricted', async () => {
    contentAccess.ownerFilterFor.mockResolvedValue(42);
    trackRepo.find.mockResolvedValueOnce([
      {
        id: 't-1',
        title: 'Course',
        status: 'DRAFT',
        totalItems: 2,
        updatedAt: new Date(),
        courseLab: { loadedAt: '2026-12-28T00:00:00Z' },
      },
    ]);
    const list = await service.listCourseLab();

    expect((trackRepo.find.mock.calls[0] as any[])[0].where.createdBy).toBe(42);
    expect(list).toHaveLength(1);
    expect(list[0].report.checks[0].status).toBe('pass');
  });
});

describe('fillMissingContentIds', () => {
  it('gives ids to list entries that lack one, and keeps the rest', () => {
    const content: any = {
      questions: [
        { id: 'q1', options: [{ text: 'a' }, { id: 'kept', text: 'b' }] },
        { text: 'no id' },
      ],
      prompts: [{ id: '' }],
      buckets: [{ label: 'not an id list' }],
    };
    fillMissingContentIds(content);

    expect(content.questions[0].id).toBe('q1');
    expect(content.questions[0].options[0].id).toEqual(expect.any(String));
    expect(content.questions[0].options[1].id).toBe('kept');
    expect(content.questions[1].id).toEqual(expect.any(String));
    expect(content.prompts[0].id).not.toBe('');
    expect(content.buckets[0].id).toBeUndefined();
  });

  it('turns options marked correct into correctOptionIds', () => {
    const content: any = {
      questions: [
        {
          type: 'mcq_single',
          options: [{ text: 'a' }, { text: 'b', correct: true }],
        },
        {
          type: 'mcq_multi',
          correctOptionIds: ['x'],
          options: [{ id: 'x', text: 'kept', correct: false }],
        },
      ],
    };
    fillMissingContentIds(content);

    const [first, second] = content.questions;
    expect(first.correctOptionIds).toEqual([first.options[1].id]);
    expect(first.options[1]).not.toHaveProperty('correct');
    expect(second.correctOptionIds).toEqual(['x']);
    expect(second.options[0]).not.toHaveProperty('correct');
  });

  it('ignores content that is not an object', () => {
    expect(() => fillMissingContentIds(null)).not.toThrow();
    expect(() => fillMissingContentIds('text')).not.toThrow();
  });
});
