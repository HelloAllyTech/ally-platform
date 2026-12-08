import { CodeToolsService } from '../code-tools.service';

function build(over: { maps?: any[]; hits?: any[] } = {}) {
  const github = {
    isConfigured: true,
    searchCode: jest.fn().mockResolvedValue({ ok: true, results: [] }),
    readFile: jest.fn().mockResolvedValue({ ok: true, content: 'x' }),
    repoTree: jest.fn().mockResolvedValue({ ok: true, files: [] }),
  };
  const catalog = { search: jest.fn().mockResolvedValue(over.hits ?? []) };
  const maps = over.maps ?? [];
  const repoMaps = {
    listAll: jest.fn().mockResolvedValue(maps),
    findByRepo: jest
      .fn()
      .mockImplementation(
        async (repo: string) => maps.find((m) => m.repo === repo) ?? null,
      ),
  };
  const service = new CodeToolsService(
    github as any,
    catalog as any,
    repoMaps as any,
  );
  return { service, github, catalog, repoMaps };
}

describe('CodeToolsService: the one set of code tools', () => {
  it('passes search, read and tree through with the exact arguments it was given', async () => {
    const { service, github } = build();
    await service.searchCode('offline', 'ally-be');
    await service.searchCode('offline', undefined, { lineNumbers: true });
    await service.readFile('ally-be', 'README.md');
    await service.readFile('ally-be', 'a.ts', 'main', { startLine: 3 });
    await service.repoTree('ally-be');
    await service.repoTree('ally-be', 'src', 'main');
    expect(github.searchCode.mock.calls).toEqual([
      ['offline', 'ally-be'],
      ['offline', undefined, { lineNumbers: true }],
    ]);
    expect(github.readFile.mock.calls).toEqual([
      ['ally-be', 'README.md'],
      ['ally-be', 'a.ts', 'main', { startLine: 3 }],
    ]);
    expect(github.repoTree.mock.calls).toEqual([
      ['ally-be'],
      ['ally-be', 'src', 'main'],
    ]);
    expect(service.isConfigured).toBe(true);
  });

  it('reads the wiki from its own repo', async () => {
    const { service, github } = build();
    await service.wikiSearch('overview');
    await service.wikiRead('wiki/platform/overview.md');
    expect(github.searchCode).toHaveBeenCalledWith(
      'overview',
      'helloallytech.github.io',
    );
    expect(github.readFile).toHaveBeenCalledWith(
      'helloallytech.github.io',
      'wiki/platform/overview.md',
    );
  });

  describe('knowledge: the quick "does X exist" lookup', () => {
    const maps = [
      {
        repo: 'ally-be',
        commitSha: 'abc',
        generatedAt: new Date('2026-12-01T00:00:00Z'),
        mapMd:
          '# ally-be\n- src/strategy-agent: the Strategy Agent\n- src/debrief: Debrief',
      },
      {
        repo: 'ally-web',
        commitSha: null,
        generatedAt: null,
        mapMd: '- pages/Roadmap/strategy: the Strategy tab',
      },
    ];

    it('answers from the catalogue and the knowledge packs, without GitHub', async () => {
      const { service, github } = build({
        maps,
        hits: [
          {
            kind: 'module',
            repo: 'ally-be',
            name: 'StrategyAgentModule',
            path: 'src/strategy-agent',
          },
        ],
      });
      const out = await service.knowledge('strategy agent');
      expect(out.ok).toBe(true);
      expect(out.catalog).toEqual([
        {
          kind: 'module',
          repo: 'ally-be',
          name: 'StrategyAgentModule',
          path: 'src/strategy-agent',
        },
      ]);
      expect(out.repoMaps).toEqual([
        {
          repo: 'ally-be',
          commitSha: 'abc',
          generatedAt: '2026-12-01T00:00:00.000Z',
          lines: ['- src/strategy-agent: the Strategy Agent'],
        },
        {
          repo: 'ally-web',
          commitSha: null,
          generatedAt: null,
          lines: ['- pages/Roadmap/strategy: the Strategy tab'],
        },
      ]);
      expect(github.searchCode).not.toHaveBeenCalled();
      expect(out.note).toBeUndefined();
    });

    it('narrows to one repo', async () => {
      const { service, repoMaps } = build({ maps });
      const out = await service.knowledge('strategy', 'ally-web');
      expect(repoMaps.findByRepo).toHaveBeenCalledWith('ally-web');
      expect(out.repoMaps.map((m: any) => m.repo)).toEqual(['ally-web']);
    });

    it('says when nothing is stored, so the caller searches before concluding', async () => {
      const { service } = build({ maps });
      const out = await service.knowledge('telepathy');
      expect(out).toMatchObject({ ok: true, catalog: [], repoMaps: [] });
      expect(out.note).toMatch(/Search the code/);
    });

    it('fails soft on an empty query or an unknown repo', async () => {
      const { service } = build();
      expect(await service.knowledge('  ')).toMatchObject({ ok: false });
      expect(await service.knowledge('x', 'not-a-repo')).toMatchObject({
        ok: false,
        error: 'unknown_repo',
      });
    });
  });
});
