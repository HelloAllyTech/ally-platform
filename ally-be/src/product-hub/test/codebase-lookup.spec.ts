import {
  excerpt,
  lookUpCodebase,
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
