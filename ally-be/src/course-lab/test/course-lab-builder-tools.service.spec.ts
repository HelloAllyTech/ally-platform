import { CourseLabBuilderToolsService } from '../service/course-lab-builder-tools.service';
import { Scenarios } from 'src/learn/entity/scenarios.entity';
import { Competency } from 'src/learn/entity/competency.entity';
import { ScenarioEngine } from 'src/learn/enum/scenario-engine.enum';
import { Track } from 'src/track/entity/track.entity';
import { GeneratedImage } from 'src/image-studio/entity/generated-image.entity';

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
  const tracks = {
    findOne: jest.fn(
      async (): Promise<any> => ({
        id: 'track-1',
        coverImageUrl: null,
        imageStyleId: 'watercolour',
      }),
    ),
  };
  const images = { count: jest.fn(async () => 0) };
  const imageStudio = {
    generate: jest.fn(async () => ({ batchId: 'x', images: [{}, {}] })),
  };
  const repos = new Map<unknown, unknown>([
    [Scenarios, scenarios],
    [Competency, competencies],
    [Track, tracks],
    [GeneratedImage, images],
  ]);
  const labAvailability = {
    digests: jest.fn(
      async () =>
        new Map<string, any>([
          [
            'r11',
            {
              id: 'r11',
              code: 'LAB-011',
              gate: { ok: true },
              languages: ['en', 'hi'],
              focusSkills: [{ code: 'MS-02' }],
            },
          ],
          [
            'r12',
            {
              id: 'r12',
              code: 'LAB-012',
              gate: { ok: false },
              languages: ['hi'],
              focusSkills: [{ code: 'MS-05' }],
            },
          ],
        ]),
    ),
  };
  const answerKeys = { check: jest.fn(async (): Promise<any[]> => []) };
  const reviewer = { review: jest.fn(async (): Promise<any[]> => []) };
  const service = new CourseLabBuilderToolsService(
    { getRepository: (e: unknown) => repos.get(e) ?? null } as any,
    courseFiles as any,
    guidance as any,
    imageStudio as any,
    labAvailability as any,
    answerKeys as any,
    reviewer as any,
  );
  return {
    service,
    courseFiles,
    guidance,
    tracks,
    images,
    imageStudio,
    labAvailability,
    answerKeys,
    reviewer,
  };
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
    expect(out.patch?.report).toMatchObject({ ready: false });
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

  describe('suggest_cover_images', () => {
    const user = { id: 7, tenantId: null } as any;
    const ask = (
      service: CourseLabBuilderToolsService,
      over: any = {},
      who = user,
    ) =>
      service.run(
        build({ trackId: 'track-1', ...over }),
        'suggest_cover_images',
        {
          description: 'A quiet desk with a headset and a cup of tea at dusk.',
        },
        { user: who ?? undefined },
      );

    it("queues candidates in the draft's cover slot, in its style, as the person", async () => {
      const { service, imageStudio } = setup();
      const out = await ask(service);
      expect(out.summary).toBe('Started 2 cover images to pick from');
      expect(imageStudio.generate).toHaveBeenCalledWith(
        user,
        expect.objectContaining({
          slotKind: 'course_cover',
          slotKey: 'track:track-1:cover',
          styleId: 'watercolour',
        }),
      );
    });

    it('does nothing before the draft is loaded, or once it has a cover', async () => {
      const first = setup();
      expect((await ask(first.service, { trackId: null })).isError).toBe(true);

      const covered = setup();
      covered.tracks.findOne.mockResolvedValueOnce({
        id: 'track-1',
        coverImageUrl: 'https://x',
      });
      expect((await ask(covered.service)).summary).toBe(
        'Did not suggest covers: the course has one',
      );
      expect(covered.imageStudio.generate).not.toHaveBeenCalled();
    });

    it('asks only once per draft', async () => {
      const { service, images, imageStudio } = setup();
      images.count.mockResolvedValueOnce(2);
      const out = await ask(service);
      expect(out.summary).toBe(
        'Did not suggest covers: candidates are already waiting',
      );
      expect(imageStudio.generate).not.toHaveBeenCalled();
    });

    it('tells the person to generate one themselves when Image Studio refuses', async () => {
      const { service, imageStudio } = setup();
      imageStudio.generate.mockRejectedValueOnce(
        new Error('AI image generation is turned off.'),
      );
      const out = await ask(service);
      expect(out.isError).toBe(true);
      expect(out.result).toContain('generate a cover in the course builder');
    });

    it('needs a person to act as', async () => {
      const { service, imageStudio } = setup();
      expect((await ask(service, {}, null)).isError).toBe(true);
      expect(imageStudio.generate).not.toHaveBeenCalled();
    });
  });

  const quizFile = (keyed = 'B') => ({
    title: 'Listening',
    sections: [
      {
        key: 's1',
        items: [
          {
            key: 's1-q',
            type: 'QUIZ',
            title: 'Check',
            content: {
              questions: [
                {
                  type: 'mcq_single',
                  prompt: 'Which reflects a feeling?',
                  options: [
                    { text: 'A', correct: keyed === 'A' },
                    { text: 'B', correct: keyed === 'B' },
                  ],
                },
              ],
            },
          },
        ],
      },
    ],
  });

  it('holds a course with quizzes back until its answer keys were checked on this version', async () => {
    const { service, answerKeys } = setup(READY);
    const b = build({ file: quizFile() });
    const before = await service.run(b, 'run_checks', {});
    expect(before.patch?.report?.ready).toBe(false);
    expect(before.result).toContain('call check_answer_keys');

    const checked = await service.run(b, 'check_answer_keys', {});
    expect(checked.summary).toBe('Checked answer keys: all agree');
    // The solver got ids made from `correct: true`, never the flag itself.
    const content = (answerKeys.check.mock.calls[0] as any[])[0];
    expect(content.questions[0].correctOptionIds).toHaveLength(1);
    expect(content.questions[0].options[0].correct).toBeUndefined();

    b.report = checked.patch!.report;
    const after = await service.run(b, 'run_checks', {});
    expect(after.patch?.report?.ready).toBe(true);

    // Any edit to the file makes the old answer-key result count for nothing.
    b.file = quizFile('A');
    const edited = await service.run(b, 'run_checks', {});
    expect(edited.patch?.report?.ready).toBe(false);
  });

  it('fails check 4 on a disputed key and says which question', async () => {
    const { service, answerKeys } = setup(READY);
    answerKeys.check.mockResolvedValueOnce([
      {
        questionId: 'x',
        number: 1,
        prompt: 'Which reflects a feeling?',
        keyed: 'B',
        answered: 'A',
        ambiguous: false,
        reason: 'A names the feeling',
      },
    ]);
    const out = await service.run(
      build({ file: quizFile() }),
      'check_answer_keys',
      {},
    );
    expect(out.summary).toBe('Checked answer keys: 1 disputed');
    expect(out.result).toContain(
      's1-q Q1: keyed "B", a blind solver chose "A" (A names the feeling)',
    );
    expect(out.patch?.report?.ready).toBe(false);
  });

  it('keeps the design review as a note that never blocks loading', async () => {
    const { service, reviewer } = setup(READY);
    reviewer.review.mockResolvedValueOnce([
      { severity: 'fix', note: 'The quiz tests recall, not the skill' },
      { severity: 'consider', note: 'Shorten section 2' },
    ]);
    const out = await service.run(build(), 'review_course', {});
    expect(out.summary).toBe('Reviewed the course: 1 to fix, 1 to consider');
    expect(out.result).toContain('Fix: The quiz tests recall, not the skill');
    expect(out.patch?.report?.ready).toBe(true);
    const nine = out.patch!.report!.checks.find((c: any) => c.id === 9);
    expect(nine).toMatchObject({ blocking: false, status: 'fail' });
  });

  it('runs the design review once per build: a second call repeats the findings without a model call', async () => {
    const { service, reviewer } = setup(READY);
    reviewer.review.mockResolvedValue([
      { severity: 'fix', note: 'The quiz tests recall, not the skill' },
    ]);
    const b = build();
    const first = await service.run(b, 'review_course', {});
    expect(first.result).toContain('Do not review again');
    b.report = first.patch!.report;

    // The builder fixes what the review marked, which changes the file.
    b.file = { title: 'Listening, revised', sections: b.file.sections };
    const second = await service.run(b, 'review_course', {});
    expect(reviewer.review).toHaveBeenCalledTimes(1);
    expect(second.isError).toBeFalsy();
    expect(second.patch).toBeUndefined();
    expect(second.summary).toBe(
      'Asked for a second review (it runs once per build)',
    );
    expect(second.result).toContain(
      'Fix: The quiz tests recall, not the skill',
    );
    expect(second.result).toContain('Do not call review_course again');
  });

  it('keeps the review findings on the report after an edit, and never asks for another review', async () => {
    const { service, reviewer } = setup(READY);
    reviewer.review.mockResolvedValueOnce([
      { severity: 'fix', note: 'The quiz tests recall, not the skill' },
      { severity: 'consider', note: 'Shorten section 2' },
    ]);
    const b = build();
    b.report = (await service.run(b, 'review_course', {})).patch!.report;

    b.file = { title: 'Listening, revised', sections: b.file.sections };
    const edited = await service.run(b, 'run_checks', {});
    const nine = edited.patch!.report!.checks.find((c: any) => c.id === 9);
    expect(nine).toMatchObject({
      status: 'fail',
      blocking: false,
      note: 'From the one design review, on an earlier version of the file: 1 to fix, 1 to consider',
    });
    expect(nine!.problems).toHaveLength(2);
    expect(edited.result).not.toContain('call review_course');
    expect(edited.patch!.report!.ready).toBe(true);
  });

  it('lets the review run again after it failed, since nothing was reviewed', async () => {
    const { service, reviewer } = setup(READY);
    reviewer.review.mockRejectedValueOnce(new Error('model timeout'));
    const b = build();
    const failed = await service.run(b, 'review_course', {});
    expect(failed.isError).toBe(true);
    expect(failed.patch).toBeUndefined();
    const again = await service.run(b, 'review_course', {});
    expect(reviewer.review).toHaveBeenCalledTimes(2);
    expect(again.summary).toBe(
      'Reviewed the course: The reviewer found nothing to change',
    );
  });

  it('fails roleplay fit for a Lab roleplay that cannot be played, speaks no English, or trains other skills', async () => {
    const { service } = setup(READY);
    const roleplay = (key: string, lab: string, skills: string[]) => ({
      key,
      type: 'ROLEPLAY',
      title: key,
      roleplay: { lab },
      lab: { skills },
    });
    const out = await service.run(
      build({
        file: {
          title: 'Listening',
          sections: [
            {
              key: 's1',
              items: [
                roleplay('good', 'LAB-011', ['MS-02']),
                roleplay('wrong-skill', 'LAB-011', ['MS-09']),
                roleplay('blocked', 'LAB-012', ['MS-05']),
                roleplay('missing', 'LAB-099', []),
              ],
            },
          ],
        },
      }),
      'run_checks',
      {},
    );
    expect(out.result).toContain('FAIL 5. Roleplay fit');
    expect(out.result).toContain(
      'wrong-skill: LAB-011 practises MS-02, not MS-09',
    );
    expect(out.result).toContain('blocked: LAB-012 cannot be played now');
    expect(out.result).toContain('blocked: LAB-012 does not speak English');
    expect(out.result).toContain(
      'missing: LAB-099 is not in the Roleplay Lab catalog',
    );
    expect(out.result).not.toContain('good:');
  });

  it('does not fail roleplay fit when the Lab catalog cannot be read', async () => {
    const { service, labAvailability } = setup(READY);
    labAvailability.digests.mockResolvedValueOnce(null as any);
    const out = await service.run(
      build({
        file: {
          title: 'Listening',
          sections: [
            {
              key: 's1',
              items: [
                {
                  key: 'r',
                  type: 'ROLEPLAY',
                  title: 'r',
                  roleplay: { lab: 'LAB-011' },
                },
              ],
            },
          ],
        },
      }),
      'run_checks',
      {},
    );
    expect(out.patch?.report?.ready).toBe(true);
    expect(out.patch!.report!.checks.find((c: any) => c.id === 5)?.status).toBe(
      'not_run',
    );
  });

  it('answers an unknown tool with an error, not a throw', async () => {
    const { service } = setup();
    expect((await service.run(build(), 'publish', {})).isError).toBe(true);
  });
});
