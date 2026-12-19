import { ManualImpactService } from '../service/manual-impact.service';
import { ManualFreshnessService } from '../service/manual-freshness.service';
import {
  anchorMatches,
  effectiveAnchors,
  isUserFacingPath,
  mapImpact,
} from '../util/manual-impact.util';

describe('anchorMatches', () => {
  it('treats a plain anchor as a folder or file prefix, never a partial name', () => {
    expect(
      anchorMatches(
        'ally-be/src/chatbot',
        'ally-be/src/chatbot/a.controller.ts',
      ),
    ).toBe(true);
    expect(
      anchorMatches('ally-be/src/chatbot/', 'ally-be/src/chatbot/a.ts'),
    ).toBe(true);
    expect(anchorMatches('ally-be/src/chat', 'ally-be/src/chatbot/a.ts')).toBe(
      false,
    );
    expect(anchorMatches('ally-be/src/x.ts', 'ally-be/src/x.ts')).toBe(true);
  });
  it('supports globs', () => {
    expect(
      anchorMatches(
        'ally-be/src/**/*.controller.ts',
        'ally-be/src/a/b/c.controller.ts',
      ),
    ).toBe(true);
    expect(anchorMatches('ally-be/src/*/x.ts', 'ally-be/src/a/b/x.ts')).toBe(
      false,
    );
    expect(anchorMatches('', 'a')).toBe(false);
  });
});

describe('effectiveAnchors', () => {
  it("prefers a page's own anchors, else its surface folders", () => {
    expect(
      effectiveAnchors({ codeAnchors: ['a/b'], surfaces: ['mobile'] }),
    ).toEqual(['a/b']);
    expect(
      effectiveAnchors({ codeAnchors: [], surfaces: ['mobile', 'nope'] }),
    ).toEqual(['ally-mobile']);
  });
});

describe('isUserFacingPath', () => {
  it.each([
    ['ally-be/src/x/y.controller.ts', true],
    ['ally-web/apps/ally-admin-dashboard/src/pages/A.tsx', true],
    ['ally-mobile/lib/screens/home.dart', true],
    ['ally-ai-learn/app/prompts/p.txt', true],
    ['ally-be/src/x/y.service.ts', false],
    ['ally-be/src/x/y.controller.spec.ts', false],
    ['ally-be/src/database/migrations/1-A.ts', false],
    ['docs/a.md', false],
    ['.github/workflows/a.yml', false],
    ['ally-mobile/test/x_test.dart', false],
  ])('%s -> %s', (path, expected) => {
    expect(isUserFacingPath(path)).toBe(expected);
  });
});

describe('mapImpact', () => {
  const pages = [
    { slug: 'roleplay', codeAnchors: ['ally-be/src/roleplay'], surfaces: [] },
    { slug: 'mobile-home', codeAnchors: [], surfaces: ['mobile'] },
  ];
  it('names affected pages and uncovered user-facing files, ignoring noise', () => {
    const impact = mapImpact(
      [
        'ally-be/src/roleplay/a.controller.ts',
        'ally-mobile/lib/home.dart',
        'ally-web/apps/ally-admin-dashboard/src/pages/New.tsx',
        'ally-be/src/other/b.service.ts',
        'README.md',
      ],
      pages,
    );
    expect(impact.affected).toEqual(['mobile-home', 'roleplay']);
    expect(impact.gaps).toEqual([
      'ally-web/apps/ally-admin-dashboard/src/pages/New.tsx',
    ]);
  });
});

describe('ManualImpactService', () => {
  function make(
    commitFiles: jest.Mock,
    pending = [{ id: '1', sha: 'a'.repeat(40) }],
  ) {
    const update = jest.fn();
    const qb: Record<string, jest.Mock> = {};
    for (const m of ['select', 'where', 'andWhere'])
      qb[m] = jest.fn().mockReturnValue(qb);
    qb.getMany = jest.fn().mockResolvedValue([
      {
        slug: 'roleplay',
        codeAnchors: ['ally-be/src/roleplay'],
        surfaces: [],
      },
    ]);
    const svc = new ManualImpactService(
      { find: jest.fn().mockResolvedValue(pending), update } as never,
      { createQueryBuilder: () => qb } as never,
      { configured: true, commitFiles } as never,
    );
    return { svc, update };
  }

  it('records files, affected pages and gaps, and sets impact_at', async () => {
    const { svc, update } = make(
      jest.fn().mockResolvedValue(['ally-be/src/roleplay/a.controller.ts']),
    );
    await expect(svc.analysePending()).resolves.toBe(1);
    expect(update).toHaveBeenCalledWith(
      '1',
      expect.objectContaining({
        affectedPages: ['roleplay'],
        gapFiles: [],
        impactAt: expect.any(Date),
      }),
    );
  });

  it('leaves a commit for the next tick when GitHub fails', async () => {
    const { svc, update } = make(
      jest.fn().mockRejectedValue(new Error('down')),
    );
    await expect(svc.analysePending()).resolves.toBe(0);
    expect(update).not.toHaveBeenCalled();
  });
});

describe('ManualFreshnessService.setAnchors', () => {
  it('cleans, dedupes and refuses path tricks; 404 for a missing page', async () => {
    const execute = jest.fn().mockResolvedValue({ affected: 1 });
    const set = jest.fn().mockReturnThis();
    const qb = {
      update: jest.fn().mockReturnThis(),
      set,
      where: jest.fn().mockReturnThis(),
      execute,
    };
    const svc = new ManualFreshnessService(
      {} as never,
      { createQueryBuilder: () => qb } as never,
      {} as never,
      {} as never,
    );
    await expect(
      svc.setAnchors('roleplay', ['/a/b', 'a/b', ' c ', '../x', '']),
    ).resolves.toEqual(['a/b', 'c']);
    execute.mockResolvedValue({ affected: 0 });
    await expect(svc.setAnchors('roleplay', ['a'])).rejects.toThrow(
      'No such page',
    );
    await expect(svc.setAnchors('Bad Slug', ['a'])).rejects.toThrow(
      'No such page',
    );
  });
});
