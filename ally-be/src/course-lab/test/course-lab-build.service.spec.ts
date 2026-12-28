import { BadRequestException, ConflictException } from '@nestjs/common';
import { CourseLabBuildService } from '../service/course-lab-build.service';
import {
  CourseLabBuild,
  CourseLabBuildStatus,
} from '../entity/course-lab-build.entity';
import { COURSE_LAB_BUILDER } from '../constants/course-lab-builder.constants';

jest.mock('src/common/execution/execution-manager', () => ({
  ExecutionManager: { getUserId: () => '7' },
}));

/** An in-memory `course_lab_builds`. */
function memoryRepo() {
  const rows = new Map<string, CourseLabBuild>();
  let n = 0;
  return {
    rows,
    create: (data: Partial<CourseLabBuild>) =>
      ({
        passes: 0,
        inputTokens: 0,
        outputTokens: 0,
        file: null,
        report: null,
        trackId: null,
        error: null,
        model: null,
        ...data,
      }) as CourseLabBuild,
    save: jest.fn(async (b: CourseLabBuild) => {
      const row = {
        ...b,
        id: b.id ?? `b${++n}`,
        createdAt: b.createdAt ?? new Date(),
        updatedAt: new Date(),
      };
      rows.set(row.id, structuredClone(row));
      return structuredClone(row);
    }),
    findOne: jest.fn(async ({ where }: any) => {
      const row = rows.get(where.id);
      return row ? structuredClone(row) : null;
    }),
    find: jest.fn(async () => [...rows.values()]),
    update: jest.fn(async ({ id }: any, patch: any) => {
      rows.set(id, { ...rows.get(id)!, ...patch });
    }),
  };
}

/** A model that answers with the given turns, one per pass. */
function fakeModel(turns: any[]) {
  const calls: any[] = [];
  return {
    calls,
    provider: {
      name: 'openai',
      async *stream(request: any) {
        calls.push(structuredClone(request));
        const content = turns.shift() ?? [{ type: 'text', text: 'Done.' }];
        yield {
          type: 'final',
          message: {
            content,
            stopReason: 'end_turn',
            usage: { inputTokens: 100, outputTokens: 20 },
          },
        };
      },
    },
  };
}

const use = (id: string, name: string, input: any = {}) => ({
  type: 'tool_use',
  id,
  name,
  input,
});

function setup(turns: any[], toolRun?: jest.Mock) {
  const repo = memoryRepo();
  const model = fakeModel(turns);
  const tools = {
    run:
      toolRun ??
      jest.fn(async (_b: any, name: string) =>
        name === 'write_course_file'
          ? {
              result: 'Saved',
              summary: 'Wrote the course file: 1 sections, 2 items',
              patch: { file: { title: 'Listening', sections: [] } },
            }
          : {
              result: 'PASS',
              summary: 'Ran the checks: ready for review, about 20 min',
              patch: {
                report: { ready: true, estimatedMinutes: 20, checks: [] },
              },
            },
      ),
  };
  const llmUsage = { record: jest.fn(async () => undefined) };
  const service = new CourseLabBuildService(
    { getRepository: () => repo } as any,
    tools as any,
    {
      create: jest.fn(() => model.provider),
      isConfigured: jest.fn(() => true),
    } as any,
    {
      getPromptByCode: jest.fn(async () => 'Build. Types: {{item_types}}'),
      getPromptLlmConfig: jest.fn(async () => ({})),
    } as any,
    llmUsage as any,
    {
      courseLabBuilder: { model: 'gpt-5.4', fallbackModel: 'gemini-2.5-pro' },
    } as any,
  );
  return { service, repo, model, tools, llmUsage };
}

const settle = () => new Promise((r) => setTimeout(r, 0));
async function untilIdle(service: CourseLabBuildService, id: string) {
  for (let i = 0; i < 50; i++) {
    await settle();
    if ((service as any).running.size === 0) break;
  }
  return service.get(id);
}

describe('CourseLabBuildService', () => {
  it('refuses a brief too short to build from', async () => {
    const { service } = setup([]);
    await expect(service.create('a course')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('runs the tool loop until the model answers in words, then waits for the person', async () => {
    const { service, model, tools, llmUsage } = setup([
      [
        { type: 'text', text: 'Outlining first.' },
        use('t1', 'write_course_file', { file: {} }),
      ],
      [use('t2', 'run_checks')],
      [
        {
          type: 'text',
          text: 'The outline passes. Shall I write the content?',
        },
      ],
    ]);
    const started = await service.create(
      'A short course on reflecting feelings for new helpline volunteers.',
    );
    expect(started.status).toBe(CourseLabBuildStatus.WORKING);

    const view = await untilIdle(service, started.id);
    expect(view.status).toBe(CourseLabBuildStatus.WAITING);
    expect(view.passes).toBe(3);
    expect(view.title).toBe('Listening');
    expect(view.report?.ready).toBe(true);
    expect(view.turns).toEqual([
      { who: 'builder', text: 'Outlining first.' },
      { who: 'tool', text: 'Wrote the course file: 1 sections, 2 items' },
      { who: 'tool', text: 'Ran the checks: ready for review, about 20 min' },
      {
        who: 'builder',
        text: 'The outline passes. Shall I write the content?',
      },
    ]);
    expect(tools.run).toHaveBeenCalledTimes(2);
    expect(llmUsage.record).toHaveBeenCalledTimes(3);
    expect(view.inputTokens).toBe(300);

    // The model's system prompt is the rendered prompt, and it never sees the notes for the person.
    expect(model.calls[0].system[0].text).toContain(
      'ARTICLE, QUIZ, ROLEPLAY, JOURNAL',
    );
    const replay = JSON.stringify(model.calls[2].messages);
    expect(replay).toContain('tool_result');
    expect(replay).not.toContain('[[course-lab-tool]]');
  });

  it('marks the build loaded once a draft exists', async () => {
    const run = jest.fn(async () => ({
      result: 'Loaded',
      summary: 'Loaded the draft: X',
      patch: { trackId: 'track-1' },
    }));
    const { service } = setup(
      [[use('t1', 'load_draft')], [{ type: 'text', text: 'Loaded.' }]],
      run,
    );
    const started = await service.create(
      'A short course on reflecting feelings for new helpline volunteers.',
    );
    const view = await untilIdle(service, started.id);
    expect(view.status).toBe(CourseLabBuildStatus.LOADED);
    expect(view.trackId).toBe('track-1');
  });

  it('does not take a message while the builder is working', async () => {
    const { service, repo } = setup([]);
    const row = await repo.save(
      repo.create({
        brief: 'b',
        status: CourseLabBuildStatus.WORKING,
        messages: [],
      }) as any,
    );
    (service as any).running.add(row.id);
    await expect(service.say(row.id, 'hello')).rejects.toThrow(
      ConflictException,
    );
  });

  it('stops part-way when the person stops the build', async () => {
    let stopNow: () => Promise<unknown> = async () => undefined;
    const run = jest.fn(async () => {
      await stopNow();
      return { result: 'Saved', summary: 'Wrote the course file' };
    });
    const { service, model } = setup(
      [
        [use('t1', 'write_course_file')],
        [use('t2', 'run_checks')],
        [{ type: 'text', text: 'never' }],
      ],
      run,
    );
    const started = await service.create(
      'A short course on reflecting feelings for new helpline volunteers.',
    );
    stopNow = () => service.stop(started.id);
    const view = await untilIdle(service, started.id);
    expect(view.status).toBe(CourseLabBuildStatus.STOPPED);
    expect(model.calls).toHaveLength(1);
  });

  it('marks a turn left working by a restart as failed, so the person can carry on', async () => {
    const { service, repo } = setup([]);
    const row = await repo.save(
      repo.create({
        brief: 'b',
        status: CourseLabBuildStatus.WORKING,
        messages: [],
      }) as any,
    );
    repo.rows.get(row.id)!.updatedAt = new Date(
      Date.now() - COURSE_LAB_BUILDER.STALE_AFTER_MS - 1000,
    );
    const view = await service.get(row.id);
    expect(view.status).toBe(CourseLabBuildStatus.FAILED);
    expect(view.error).toMatch(/restarted/);
  });

  it('refuses a message once the build has used its allowance', async () => {
    const { service, repo } = setup([]);
    const row = await repo.save(
      repo.create({
        brief: 'b',
        status: CourseLabBuildStatus.WAITING,
        messages: [],
        passes: COURSE_LAB_BUILDER.MAX_PASSES_PER_BUILD,
      }) as any,
    );
    await expect(service.say(row.id, 'carry on')).rejects.toThrow(/allowance/);
  });
});
