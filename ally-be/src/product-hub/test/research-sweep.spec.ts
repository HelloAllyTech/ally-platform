import {
  InterviewGatewayTools,
  sweepCalls,
  sweepQuery,
} from '../interview/interview-gateway-tools.service';
import {
  HUB_RECENT_CHANGES_TOOL,
  HUB_TOOLS,
} from '../interview/interview.constants';

/**
 * 12-15 (owner: "is actual research happening?"): every deep pass looks up each source in code
 * before its researcher starts, and research can see recent merged pull requests.
 */
describe('Product Hub research sweep (12-15)', () => {
  it('builds its keyword query from the title first, without filler words', () => {
    expect(
      sweepQuery(
        'Let admins export the roleplay report',
        'so that supervisors can review',
        5,
      ),
    ).toBe('admins export roleplay report supervisors');
    expect(sweepQuery('a to of', '', 5)).toBe('');
  });

  it('reads every kind of source, recent changes included', () => {
    const names = sweepCalls('roleplay report export', 'Export').map(
      ([n]) => n,
    );
    expect(names).toEqual([
      'roadmap_search',
      'bug_reports',
      'user_interviews',
      'manual_search',
      'ux_friction',
      'analytics_usage',
      'context_library_search',
      'code_knowledge',
      'search_code',
      HUB_RECENT_CHANGES_TOOL,
    ]);
    // Every one is on the run token's allowlist.
    for (const n of names) expect(HUB_TOOLS as readonly string[]).toContain(n);
  });

  const make = () => {
    const calls: string[] = [];
    const seen: { source: string; text: string; ref?: string }[] = [];
    const toolCalls: Record<string, unknown>[] = [];
    const store = {
      appendToolCall: async (_run: string, call: Record<string, unknown>) => {
        toolCalls.push(call);
        if (call.tool === 'seen') seen.push(...(call.hits as typeof seen));
      },
      seenSources: async () => seen,
    };
    const item = (name: string) => ({
      ok: true,
      items: [
        { title: `${name} hit`, text: 'words', sourceRef: 'roadmap:OPP-1' },
      ],
    });
    const code = {
      knowledge: async () => {
        calls.push('code_knowledge');
        return { ok: true, results: [{ path: 'catalog.md', text: 'x' }] };
      },
      searchCode: async () => {
        calls.push('search_code');
        return { ok: true, results: [{ repo: 'ally-be', path: 'a.ts' }] };
      },
      searchMergedPulls: async (q: string, days: number) => {
        calls.push(`recent_changes:${q}:${days}`);
        return {
          ok: true,
          totalCount: 1,
          results: [
            {
              number: 42,
              title: 'Roleplay report export',
              mergedAt: '2026-12-01',
              summary: 'Adds CSV.',
            },
          ],
        };
      },
    };
    const sources = {
      run: async (name: string) => {
        calls.push(name);
        if (name === 'ux_friction') throw new Error('down');
        return item(name);
      },
    };
    const tools = new InterviewGatewayTools(
      { register: () => undefined } as never,
      store as never,
      {} as never,
      code as never,
      {} as never,
      {} as never,
      undefined,
      sources as never,
    );
    return { tools: tools as any, calls, seen, toolCalls };
  };
  const ctx = { agent: 'hub', runId: 'run-1', tool: 'hub_interview_context' };
  const idea = {
    title: 'Export the roleplay report',
    words: 'for supervisors',
  };

  it('a deep pass sweeps once, skipping a source that fails, and the context can cite it', async () => {
    const w = make();
    const run = { id: 'run-1', pass: 'deep' };
    await Promise.all([
      w.tools.sweep(ctx, run, idea),
      w.tools.sweep(ctx, run, idea),
    ]);
    await w.tools.sweep(ctx, run, idea);
    // Each source once, though the context was read three times.
    expect(w.calls.filter((c) => c === 'roadmap_search')).toHaveLength(1);
    expect(w.calls).toContain('analytics_usage');
    expect(w.calls).toContain('recent_changes:export roleplay report:120');
    const marker = w.toolCalls.find((c) => c.tool === 'sweep');
    expect(marker?.ran).not.toContain('ux_friction');
    expect(marker?.ran).toContain(HUB_RECENT_CHANGES_TOOL);
    const looked = await w.tools.lookedUp('run-1');
    expect(looked.map((h: { source: string }) => h.source)).toContain(
      'Pull request #42: Roleplay report export',
    );
    expect(
      looked.find((h: { source: string }) => h.source === 'roadmap_search hit'),
    ).toEqual({
      source: 'roadmap_search hit',
      text: 'words',
      sourceRef: 'roadmap:OPP-1',
    });
  });

  it('a fast pass does not sweep', async () => {
    const w = make();
    await w.tools.sweep(ctx, { id: 'run-2', pass: 'fast' }, idea);
    expect(w.calls).toEqual([]);
  });

  it('recent changes says when a pull request merged, and passes a failure through', async () => {
    const w = make();
    const tool = w.tools
      .tools()
      .find((t: { name: string }) => t.name === HUB_RECENT_CHANGES_TOOL);
    const out = await tool.run({ query: 'report' }, ctx);
    expect(out.items).toEqual([
      {
        title: 'Pull request #42: Roleplay report export',
        text: 'Merged 2026-12-01. Adds CSV.',
      },
    ]);
    w.tools.code.searchMergedPulls = async () => ({
      ok: false,
      error: 'not_configured',
    });
    await expect(tool.run({ query: 'report' }, ctx)).resolves.toEqual({
      ok: false,
      error: 'not_configured',
    });
  });
});
