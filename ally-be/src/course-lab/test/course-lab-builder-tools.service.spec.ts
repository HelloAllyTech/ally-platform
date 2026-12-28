import { CourseLabBuilderToolsService } from '../service/course-lab-builder-tools.service';
import { Scenarios } from 'src/learn/entity/scenarios.entity';
import { Competency } from 'src/learn/entity/competency.entity';
import { ScenarioEngine } from 'src/learn/enum/scenario-engine.enum';

const READY = {
  ready: true,
  estimatedMinutes: 20,
  checks: [
    {
      id: 1,
      name: 'Loads cleanly',
      status: 'pass',
      blocking: true,
      problems: [],
    },
  ],
};
const NOT_READY = {
  ready: false,
  estimatedMinutes: 90,
  checks: [
    {
      id: 3,
      name: 'Length fits',
      status: 'fail',
      blocking: true,
      problems: ['About 90 min; the budget is 20 min'],
    },
  ],
};

function setup(report: any = READY) {
  const scenarios = {
    find: jest.fn(async () => [
      {
        title: 'Rohit',
        description: '<p>A student who <b>hides</b> his stress</p>',
        engine: ScenarioEngine.ROLEPLAY_LAB,
        metadata: { labRoleplay: { code: 'LAB-011' } },
      },
      { title: 'Quiet Student', description: null, engine: undefined },
    ]),
  };
  const competencies = {
    find: jest.fn(async () => [{ name: 'Verbal Communication' }]),
  };
  const courseFiles = {
    checkCourse: jest.fn(async () => report),
    importCourse: jest.fn(async () => ({ id: 'track-1', title: 'Listening' })),
    updateCourse: jest.fn(async () => ({ id: 'track-1', title: 'Listening' })),
    draftFingerprint: jest.fn(async () => 'fp-1'),
  };
  const guidance = {
    runSearch: jest.fn(async () => ({
      modelResult: { results: [{ code: 'LD-0091' }] },
    })),
  };
  const service = new CourseLabBuilderToolsService(
    {
      getRepository: (e: unknown) =>
        e === Scenarios ? scenarios : e === Competency ? competencies : null,
    } as any,
    courseFiles as any,
    guidance as any,
  );
  return { service, courseFiles, guidance };
}

const build = (over: any = {}) =>
  ({
    id: 'b1',
    file: { title: 'Listening', sections: [{ key: 's1', items: [] }] },
    trackId: null,
    ...over,
  }) as any;

describe('CourseLabBuilderToolsService', () => {
  it('saves a course file sent as an object or as JSON text, and refuses one without sections', async () => {
    const { service } = setup();
    const file = {
      title: 'T',
      sections: [{ key: 's1', items: [{ key: 'i1' }, { key: 'i2' }] }],
    };

    const asObject = await service.run(build(), 'write_course_file', { file });
    expect(asObject.summary).toBe('Wrote the course file: 1 sections, 2 items');
    expect(asObject.patch?.file).toMatchObject({
      format: 'ally-course/1',
      title: 'T',
    });

    const asText = await service.run(build(), 'write_course_file', {
      file: JSON.stringify(file),
    });
    expect(asText.isError).toBeUndefined();

    const broken = await service.run(build(), 'write_course_file', {
      file: '{nope',
    });
    expect(broken.isError).toBe(true);
    expect(
      (
        await service.run(build(), 'write_course_file', {
          file: { title: 'x' },
        })
      ).isError,
    ).toBe(true);
  });

  it('reports the checks in lines the model can act on', async () => {
    const { service } = setup(NOT_READY);
    const out = await service.run(build(), 'run_checks', {});
    expect(out.summary).toBe('Ran the checks: 1 to fix');
    expect(out.result).toContain('FAIL 3. Length fits');
    expect(out.result).toContain('About 90 min; the budget is 20 min');
    expect(out.patch?.report).toBe(NOT_READY);
  });

  it('names Lab roleplays by code and others by title', async () => {
    const { service } = setup();
    const out = await service.run(build(), 'find_roleplays', {
      query: 'student',
    });
    expect(out.result).toContain(
      '{lab: LAB-011} — Rohit: A student who hides his stress',
    );
    expect(out.result).toContain('{title: "Quiet Student"}');
  });

  it('matches any word of a phrase and puts the closest roleplay first', async () => {
    const { service } = setup();
    const out = await service.run(build(), 'find_roleplays', {
      query: 'quiet student hides stress practice',
    });
    expect(out.summary).toBe(
      'Looked for roleplays: "quiet student hides stress practice" (2 found)',
    );
    // Rohit matches student, hides and stress; Quiet Student matches two words.
    expect(out.result.indexOf('LAB-011')).toBeLessThan(
      out.result.indexOf('Quiet Student'),
    );
  });

  it('loads only a course whose blocking checks pass, and records its fingerprint', async () => {
    const notReady = setup(NOT_READY);
    const refused = await notReady.service.run(build(), 'load_draft', {});
    expect(refused.isError).toBe(true);
    expect(notReady.courseFiles.importCourse).not.toHaveBeenCalled();

    const ready = setup(READY);
    const loaded = await ready.service.run(build(), 'load_draft', {});
    expect(loaded.patch).toMatchObject({
      trackId: 'track-1',
      draftFingerprint: 'fp-1',
    });
  });

  it('updates the same draft on a later load, and never creates a second', async () => {
    const { service, courseFiles } = setup(READY);
    courseFiles.draftFingerprint
      .mockResolvedValueOnce('fp-1') // before: unchanged since the build loaded it
      .mockResolvedValueOnce('fp-2'); // after the update
    const out = await service.run(
      build({ trackId: 'track-1', draftFingerprint: 'fp-1' }),
      'load_draft',
      {},
    );
    expect(out.summary).toBe('Updated the draft: Listening');
    expect(out.patch?.draftFingerprint).toBe('fp-2');
    expect(courseFiles.updateCourse).toHaveBeenCalledWith(
      'track-1',
      expect.any(Object),
    );
    expect(courseFiles.importCourse).not.toHaveBeenCalled();
  });

  it('does not overwrite a draft a person has edited since the build loaded it', async () => {
    const { service, courseFiles } = setup(READY);
    courseFiles.draftFingerprint.mockResolvedValueOnce('fp-edited');
    const out = await service.run(
      build({ trackId: 'track-1', draftFingerprint: 'fp-1' }),
      'load_draft',
      {},
    );
    expect(out.isError).toBe(true);
    expect(out.summary).toBe(
      'Did not update the draft: a person has edited it',
    );
    expect(courseFiles.updateCourse).not.toHaveBeenCalled();
  });

  it('says why an update was refused, such as a course sent for review', async () => {
    const { service, courseFiles } = setup(READY);
    courseFiles.updateCourse.mockRejectedValueOnce(
      new Error(
        'The course is no longer a draft, so it cannot be overwritten.',
      ),
    );
    const out = await service.run(
      build({ trackId: 'track-1', draftFingerprint: 'fp-1' }),
      'load_draft',
      {},
    );
    expect(out.isError).toBe(true);
    expect(out.result).toContain('no longer a draft');
  });

  it('searches only the learning-design principles', async () => {
    const { service, guidance } = setup();
    await service.run(build(), 'search_guidance', {
      queries: ['practice before assessment'],
    });
    const [, , , ctx] = guidance.runSearch.mock.calls[0] as any[];
    expect(ctx.collections).toEqual(['learning_design']);
  });

  it('says so when the guidance search reports a failure instead of throwing', async () => {
    const { service, guidance } = setup();
    guidance.runSearch.mockResolvedValueOnce({
      modelResult: { ok: false, error: 'library_unavailable' },
    } as any);
    const out = await service.run(build(), 'search_guidance', {
      queries: ['practice before assessment'],
    });
    expect(out.isError).toBe(true);
    expect(out.summary).toBe(
      'Searched the design principles (the search failed)',
    );
  });

  it('answers an unknown tool with an error, not a throw', async () => {
    const { service } = setup();
    expect((await service.run(build(), 'publish', {})).isError).toBe(true);
  });
});
