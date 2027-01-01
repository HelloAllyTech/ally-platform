import {
  excerpt,
  lookUpCodebase,
  lookUpManual,
  type CodebaseReader,
} from '../generator/codebase-lookup';

/** The Hub agent's look at what Ally already has (12-23). */
const reader = (over: Partial<Record<keyof CodebaseReader, jest.Mock>>) =>
  over as unknown as CodebaseReader;

describe('codebase lookup', () => {
  it('reads the wiki pages that match, only the parts about the words', async () => {
    // Two parts, as the reader answers a page over its size limit.
    const parts: Record<number, string> = {
      1: '# Reports\nNothing here.',
      3: `## Weekly report\n${'Filler text. '.repeat(400)}It goes to supervisors as a report. Tail.`,
    };
    const wikiRead = jest.fn(
      async (_path: string, range: { startLine?: number } = {}) => ({
        ok: true,
        content: parts[range.startLine ?? 1],
        endLine: range.startLine === 3 ? 4 : 2,
        totalLines: 4,
      }),
    );
    const out = await lookUpCodebase(
      reader({
        wikiSearch: jest.fn(async () => ({
          ok: true,
          results: [
            { path: 'wiki/ROUTING.md' },
            { path: 'scripts/x.py' },
            { path: 'wiki/platform/reports.md' },
          ],
        })),
        wikiRead,
      }),
      'wiki',
      'weekly report',
    );
    expect(wikiRead).toHaveBeenCalledTimes(2);
    if (!out.ok) throw new Error('not ok');
    expect(out.items).toHaveLength(1);
    expect(out.items[0].sourceRef).toBe(
      'codebase:wiki/wiki/platform/reports.md',
    );
    expect(out.items[0].text).toBe(
      'Weekly report: It goes to supervisors as a report.',
    );
  });

  it('says it could not look when the pages could not be read', async () => {
    const out = await lookUpCodebase(
      reader({
        wikiSearch: jest.fn(async () => ({
          ok: true,
          results: [{ path: 'wiki/a.md' }],
        })),
        wikiRead: jest.fn(async () => ({ ok: false, error: 'read_failed' })),
      }),
      'wiki',
      'weekly report',
    );
    expect(out).toEqual({ ok: false, error: 'read_failed' });
  });

  it('cites a merged pull request by its number and date', async () => {
    const out = await lookUpCodebase(
      reader({
        searchMergedPulls: jest.fn(async () => ({
          ok: true,
          results: [
            {
              number: 12,
              title: 'Weekly report',
              mergedAt: '2026-12-01',
              summary: 'Adds it.',
            },
            { number: null, title: 'x', mergedAt: null, summary: '' },
          ],
        })),
      }),
      'changes',
      'weekly report',
    );
    expect(out).toEqual({
      ok: true,
      items: [
        {
          sourceRef: 'codebase:change/12',
          title: 'Pull request #12: Weekly report',
          text: 'Weekly report. Merged 2026-12-01. Adds it.',
          seenAt: '2026-12-01',
        },
      ],
    });
  });

  it('puts the lines that match most words first', () => {
    expect(excerpt('a report\nthe weekly report\nother', 'weekly report')).toBe(
      'the weekly report\na report',
    );
    expect(excerpt('anything', 'a of')).toBe('');
  });
});

describe('the Product Manual (12-31)', () => {
  it('gives the parts of the best pages that name the words, under their own refs', async () => {
    const read = jest.fn(
      async (tool: string, input: Record<string, string>) => {
        if (tool === 'manual_search')
          return {
            ok: true,
            items: [
              { sourceRef: 'manual:sharing', title: 'Sharing', text: 'Short.' },
              { sourceRef: 'manual:down', title: 'Down', text: 'A summary.' },
            ],
          };
        if (input.slug === 'down') throw new Error('gone');
        return {
          ok: true,
          items: [
            { text: '# Sharing\nLearners share a session from its last page.' },
          ],
        };
      },
    );
    const out = await lookUpManual(read, 'share session', 'now');
    if (!out.ok) throw new Error('not ok');
    expect(out.items.map((i) => i.sourceRef)).toEqual([
      'codebase:manual/sharing',
      'codebase:manual/down',
    ]);
    expect(out.items[0].text).toContain('share a session from its last page');
    // A page that can't be read still gives what the search said.
    expect(out.items[1].text).toBe('A summary.');
  });

  it('a search that failed is a failure, never an empty manual', async () => {
    const out = await lookUpManual(async () => ({ ok: false }), 'x');
    expect(out.ok).toBe(false);
  });
});

it('shows the lines of code that matched, and says when it has only a name', async () => {
  const code = await lookUpCodebase(
    reader({
      searchCode: jest.fn(async () => ({
        ok: true,
        results: [
          {
            repo: 'ally-be',
            path: 'src/share.ts',
            lines: [{ line: 7, text: '  const MAX = 3;' }],
          },
          { repo: 'ally-be', path: 'src/other.ts' },
        ],
      })),
    }),
    'code',
    'share',
  );
  if (!code.ok) throw new Error('not ok');
  expect(code.items[0].text).toContain('7: const MAX = 3;');
  expect(code.items[1].text).toContain('was not read');
});

it('reads a part of one file, never a settings file or a path that climbs out', async () => {
  const readFile = jest.fn(async () => ({
    ok: true,
    content: '120: const a = 1;',
    startLine: 120,
    endLine: 279,
    totalLines: 400,
  }));
  const look = (path: string) =>
    lookUpCodebase(reader({ readFile }), 'file', path);
  const out = await look('ally-be/src/user/user.service.ts:120');
  expect(readFile).toHaveBeenCalledWith(
    'ally-be',
    'src/user/user.service.ts',
    undefined,
    { startLine: 120, endLine: 279 },
  );
  expect(out).toMatchObject({
    ok: true,
    items: [
      {
        sourceRef: 'codebase:code/ally-be/src/user/user.service.ts',
        text: '120: const a = 1;',
      },
    ],
  });
  for (const path of ['ally-be/.env', 'ally-be/../infra/x.ts', 'weekly report'])
    expect(await look(path)).toEqual({
      ok: false,
      error: 'file_path_required',
    });
  expect(readFile).toHaveBeenCalledTimes(1);
});
