import { KbChapteringService } from '../kb-chaptering.service';

/**
 * The chaptering step with its model mocked: masked input, code assignment, the title check,
 * boilerplate, the retry and the fallback.
 */
describe('KbChapteringService', () => {
  const rows = Array.from({ length: 6 }, (_, i) => ({
    id: `c${i}`,
    chunkIndex: i,
    text:
      i === 5
        ? 'Join our mailing list'
        : `Passage ${i} about opening hours. Ask Sunita Verma on 9876543210.`,
    textHash: `h${i}`,
  }));
  const doc = {
    id: 'doc-1',
    title: 'Clinic page',
    language: null,
    sourceUrl: 'https://x.test/a',
  };

  const build = (answers: Array<unknown | Error>) => {
    const saved: any[] = [];
    const repo = {
      find: jest.fn().mockResolvedValue([]),
      create: jest.fn((v) => v),
      save: jest.fn(async (v) => {
        const row = { ...v, id: `ch-${saved.length}` };
        saved.push(row);
        return row;
      }),
    };
    const queries: Array<[string, unknown[]]> = [];
    const dataSource = {
      getRepository: jest.fn(() => repo),
      query: jest.fn(async (sql: string, params: unknown[]) => {
        queries.push([sql, params]);
        return [];
      }),
    };
    const llm = {
      complete: jest.fn(async () => {
        const next = answers.shift();
        if (next instanceof Error) throw next;
        return { text: JSON.stringify(next) };
      }),
    };
    const prompts = {
      getPromptByCode: jest
        .fn()
        .mockResolvedValue('Language {{language}}. Map: {{existing_chapters}}'),
    };
    const review = { findNames: jest.fn().mockResolvedValue(['Sunita Verma']) };
    const service = new KbChapteringService(
      dataSource as never,
      llm as never,
      prompts as never,
      review as never,
    );
    return { service, llm, saved, queries };
  };

  it('masks names and numbers before the model sees a passage', async () => {
    const { service, llm } = build([
      {
        chapters: [
          {
            title: 'Opening hours',
            description: 'What this covers: hours.',
            passages: [0, 1, 2, 3, 4],
          },
        ],
      },
    ]);
    await service.chapterDocument('bot-1', doc, rows);
    const call = (llm.complete.mock.calls as any[])[0][0];
    expect(call.prompt).not.toMatch(/Sunita|9876543210/);
    expect(call.prompt).toContain('[name]');
    expect(call.taskId).toBe('knowledge-book-chaptering');
    expect(call.system).toContain('Language en');
  });

  it('refuses a title carrying a found name', async () => {
    const { service, saved } = build([
      {
        chapters: [
          {
            title: 'Sunita Verma’s clinic',
            description: 'x',
            passages: [0, 1, 2, 3, 4],
          },
        ],
      },
    ]);
    const summary = await service.chapterDocument('bot-1', doc, rows);
    expect(saved[0].title).toBe('Part 1');
    expect(summary.titlesRefused).toBe(1);
  });

  it('keeps website chrome out of chapters and out of answers', async () => {
    const { service, queries } = build([
      {
        chapters: [
          {
            title: 'Opening hours',
            description: '',
            passages: [0, 1, 2, 3, 4],
          },
        ],
      },
    ]);
    const summary = await service.chapterDocument('bot-1', doc, rows);
    expect(summary.boilerplate).toBe(1);
    const boiler = queries.find(([sql]) => sql.includes('SET state'));
    expect(boiler?.[1]).toEqual([['c5'], 'boilerplate']);
  });

  it('retries once when more than 10% of passages are left out', async () => {
    const { service, llm } = build([
      {
        chapters: [{ title: 'Opening hours', description: '', passages: [0] }],
      },
      {
        chapters: [
          {
            title: 'Opening hours',
            description: '',
            passages: [0, 1, 2, 3, 4],
          },
        ],
      },
    ]);
    const summary = await service.chapterDocument('bot-1', doc, rows);
    expect(llm.complete).toHaveBeenCalledTimes(2);
    expect(summary.chunks).toBe(5);
  });

  it('files the document under one chapter when the model fails', async () => {
    const { service, saved } = build([new Error('down')]);
    const summary = await service.chapterDocument('bot-1', doc, rows);
    expect(summary.fallback).toBe(true);
    expect(saved).toHaveLength(1);
    expect(saved[0].title).toBe('Clinic page');
  });

  it('writes a chapter on every chunk, boilerplate included', async () => {
    const { service, queries } = build([
      {
        chapters: [
          { title: 'Opening hours', description: '', passages: [0, 1, 2] },
          { title: 'Fees', description: '', passages: [3, 4] },
        ],
      },
    ]);
    await service.chapterDocument('bot-1', doc, rows);
    const write = queries.find(([sql]) => sql.includes('SET chapter_id'));
    const [ids, chapters] = write![1] as [string[], string[]];
    expect(new Set(ids)).toEqual(new Set(rows.map((r) => r.id)));
    expect(chapters.every(Boolean)).toBe(true);
  });
});
