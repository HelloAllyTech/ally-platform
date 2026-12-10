import { readFileSync } from 'fs';
import { join } from 'path';
import { STRATEGY_TARGETS } from '../constants/strategy-agent.constants';
import {
  cleanSortTags,
  cleanTargetFit,
  cleanTargetFocus,
  focusWhere,
  inTargetFocus,
  safeSourceUrl,
} from '../engine/strategy-targets';
import {
  StrategyBudgetLevel,
  StrategyRunKind,
  StrategyRunStatus,
  StrategyRunTrigger,
  StrategyTargetOrgType,
  StrategyTargetRegion,
  StrategyTargetResearchStatus,
  StrategyTargetTrains,
} from '../enum/strategy-agent.enum';
import { StrategyAgentBudgetService } from '../service/strategy-agent-budget.service';
import { StrategyBudgetStop } from '../service/strategy-run.service';
import { StrategyTargetsService } from '../service/strategy-targets.service';
import { StrategyRunLedger } from '../util/strategy-ledger';
import {
  buildTargetRows,
  classifyTargetColumns,
  foldTargetName,
  parseTargetCsv,
  TargetImportError,
  targetHost,
  targetWebsite,
} from '../util/strategy-targets.util';

/** Target organisations (chunk 12): the import, the cleaners and the runs. */

const csv = (text: string) => parseTargetCsv(Buffer.from(text, 'utf-8'));

describe('target import: reading the CSV', () => {
  it('reads a BOM, trims, and makes repeated headers unique', () => {
    const parsed = csv('﻿Organisation, Country,Country\nMind , UK, GB\n');
    expect(parsed.headers).toEqual(['Organisation', 'Country', 'Country (2)']);
    expect(parsed.rows).toEqual([
      { Organisation: 'Mind', Country: 'UK', 'Country (2)': 'GB' },
    ]);
  });

  it('refuses an empty file, a header with no rows, and too many rows', () => {
    expect(() => parseTargetCsv(Buffer.alloc(0))).toThrow(TargetImportError);
    expect(() => csv('Organisation\n')).toThrow(/at least one organisation/);
    const many = `Organisation\n${'x\n'.repeat(STRATEGY_TARGETS.MAX_ROWS + 1)}`;
    expect(() => csv(many)).toThrow(/at most/);
  });
});

describe('target import: columns', () => {
  it('takes the organisation column, and drops a plain Name beside it as a person', () => {
    const columns = classifyTargetColumns(
      csv(
        'Name,Organization Name,Website,Country,Staff count,Focus\nAsha,Helpline A,helpa.org,India,40,crisis\n',
      ),
    );
    expect(columns.name).toBe('Organization Name');
    expect(columns.website).toBe('Website');
    expect(columns.country).toBe('Country');
    expect(columns.dropped).toContain('Name');
    expect(columns.kept).toEqual(['Staff count', 'Focus']);
  });

  it('drops columns about people by header and by what they hold', () => {
    const columns = classifyTargetColumns(
      csv(
        [
          'Organisation,Contact email,Executive Director,LinkedIn,Notes,Phone,Description',
          'A,a@x.org,Jo Bloggs,linkedin.com/in/jo,write to b@y.org,+44 20 7946 0000,Runs a helpline',
          'B,c@x.org,Sam Lee,linkedin.com/in/sam,call 020 7946 0001,+44 20 7946 0002,Peer groups',
        ].join('\n'),
      ),
    );
    expect(columns.dropped).toEqual(
      expect.arrayContaining([
        'Contact email',
        'Executive Director',
        'LinkedIn',
        'Phone',
        'Notes',
      ]),
    );
    expect(columns.kept).toEqual(['Description']);
  });

  it('uses Name when there is no organisation column, and needs one of them', () => {
    expect(classifyTargetColumns(csv('Name,Region\nA,EU\n')).name).toBe('Name');
    expect(() => classifyTargetColumns(csv('Region,Size\nEU,1\n'))).toThrow(
      /Organisation/,
    );
  });

  it('keeps at most 12 other columns', () => {
    const headers = [
      'Organisation',
      ...Array.from({ length: 15 }, (_, i) => `Field ${i}`),
    ];
    const columns = classifyTargetColumns(
      csv(`${headers.join(',')}\n${headers.map(() => 'v').join(',')}\n`),
    );
    expect(columns.kept).toHaveLength(STRATEGY_TARGETS.MAX_DETAIL_COLUMNS);
    expect(columns.dropped).toHaveLength(3);
  });
});

describe('target import: rows', () => {
  it('folds duplicates by website host or by name and country, filling gaps', () => {
    const parsed = csv(
      [
        'Organisation,Website,Country,Focus',
        'Helpline A,https://www.helpa.org,India,',
        'Helpline A (dup by site),helpa.org/about,,crisis',
        'Peer Group,,Kenya,peer',
        'peer group!,,kenya,',
        'Peer Group,,Uganda,',
        ',,India,',
      ].join('\n'),
    );
    const { rows, skipped } = buildTargetRows(
      parsed,
      classifyTargetColumns(parsed),
    );
    expect(skipped).toBe(1);
    expect(rows.map((r) => [r.name, r.country])).toEqual([
      ['Helpline A', 'India'],
      ['Peer Group', 'Kenya'],
      ['Peer Group', 'Uganda'],
    ]);
    expect(rows[0].host).toBe('helpa.org');
    expect(rows[0].details).toEqual({ Focus: 'crisis' });
  });

  it('scrubs contact details out of kept values', () => {
    // One email in six rows: the column is kept (under the 20% bar), the email is not.
    const parsed = csv(
      [
        'Organisation,Description',
        'Org A,Email us at hello@a.org today',
        ...['B', 'C', 'D', 'E', 'F'].map((x) => `Org ${x},Runs a helpline`),
      ].join('\n'),
    );
    const columns = classifyTargetColumns(parsed);
    expect(columns.kept).toEqual(['Description']);
    const { rows } = buildTargetRows(parsed, columns);
    expect(rows[0].details.Description).not.toContain('hello@a.org');
    expect(rows[1].details.Description).toBe('Runs a helpline');
  });

  it('normalises names and websites', () => {
    expect(foldTargetName('  Médecins Sans-Frontières & Co. ')).toBe(
      'medecins sans frontieres and co',
    );
    expect(targetHost('WWW.Example.org/path')).toBe('example.org');
    expect(targetHost('mailto:a@b.org')).toBeNull();
    expect(targetHost('not a site')).toBeNull();
    expect(targetWebsite('example.org')).toBe('https://example.org');
    expect(targetWebsite('javascript:alert(1)')).toBeNull();
  });

  it('never matches two organisations by a shared host such as a Facebook page', () => {
    expect(targetHost('https://www.facebook.com/helpline.a')).toBeNull();
    expect(targetHost('m.facebook.com/helpline.a')).toBeNull();
    expect(targetHost('sites.google.com/view/peer-b')).toBeNull();
    expect(targetHost('linktr.ee/peer-b')).toBeNull();
    expect(targetHost('medium.com/@group-c')).toBeNull();
    expect(targetHost('group-c.substack.com')).toBe('group-c.substack.com');
    // The page is still kept as the website a person can open; a person's profile is not.
    expect(targetWebsite('facebook.com/helpline.a')).toBe(
      'https://facebook.com/helpline.a',
    );
    expect(targetWebsite('https://www.linkedin.com/in/someone')).toBeNull();

    const parsed = csv(
      [
        'Organisation,Website,Country',
        'Helpline A,https://facebook.com/helpline.a,Kenya',
        'Peer Group B,https://facebook.com/peer.b,Kenya',
        'Helpline A,https://helpa.org,Kenya',
        'Mind Works,https://mindworks.org,India',
        'Mind Works,https://mindworks.in,India',
        'Linked Org,https://www.linkedin.com/in/someone,India',
      ].join('\n'),
    );
    const { rows } = buildTargetRows(parsed, classifyTargetColumns(parsed));
    expect(rows.map((r) => [r.name, r.website, r.host, r.country])).toEqual([
      // The second row for Helpline A brings its own website, which replaces the Facebook page.
      ['Helpline A', 'https://helpa.org', 'helpa.org', 'Kenya'],
      ['Peer Group B', 'https://facebook.com/peer.b', null, 'Kenya'],
      // Same name and country but two different websites: two organisations.
      ['Mind Works', 'https://mindworks.org', 'mindworks.org', 'India'],
      ['Mind Works', 'https://mindworks.in', 'mindworks.in', 'India'],
      ['Linked Org', null, null, 'India'],
    ]);
  });
});

describe('target cleaners', () => {
  it('keeps sorter tags inside the batch and the enums', () => {
    const tags = cleanSortTags(
      {
        orgs: [
          {
            index: 0,
            orgType: 'crisis_line',
            region: 'south_asia',
            sizeBand: 'large',
            trainsCounsellors: 'yes',
            note: 'A line',
          },
          { index: 0, orgType: 'funder' },
          {
            index: 1,
            orgType: 'spaceship',
            region: 'mars',
            sizeBand: 'huge',
            trainsCounsellors: 'maybe',
          },
          { index: 7, orgType: 'training' },
        ],
      },
      2,
    );
    expect(tags.size).toBe(2);
    expect(tags.get(0)?.orgType).toBe(StrategyTargetOrgType.CRISIS_LINE);
    expect(tags.get(1)).toMatchObject({
      orgType: 'other',
      region: 'unknown',
      sizeBand: 'unknown',
      trainsCounsellors: 'unknown',
    });
  });

  it('drops focus values outside the enums, and an empty focus', () => {
    expect(
      cleanTargetFocus({ orgType: 'crisis_line', region: 'unknown', x: 1 }),
    ).toEqual({
      orgType: 'crisis_line',
    });
    expect(cleanTargetFocus({ region: 'mars' })).toBeNull();
    expect(cleanTargetFocus(null)).toBeNull();
  });

  it('stores a score only when found, clamps it, and keeps only safe links', () => {
    const fit = cleanTargetFit({
      found: true,
      fitScore: 140,
      note: 'Trains volunteers. Call +44 20 7946 0000.',
      sources: [
        { title: 'Home', url: 'https://helpa.org' },
        { url: 'javascript:alert(1)' },
        { url: 'https://user:pw@evil.example' },
        { url: 'https://helpa.org' },
      ],
    });
    expect(fit.status).toBe(StrategyTargetResearchStatus.DONE);
    expect(fit.fitScore).toBe(100);
    expect(fit.note).not.toContain('7946');
    expect(fit.sources).toEqual([{ title: 'Home', url: 'https://helpa.org/' }]);
    const missing = cleanTargetFit({
      found: false,
      fitScore: 80,
      note: 'Nothing found',
    });
    expect(missing.status).toBe(StrategyTargetResearchStatus.NOT_FOUND);
    expect(missing.fitScore).toBeNull();
    expect(safeSourceUrl('ftp://x.org')).toBeNull();
  });

  it('builds focus SQL with numbered parameters and matches tags', () => {
    expect(
      focusWhere(
        {
          orgType: StrategyTargetOrgType.CRISIS_LINE,
          trainsCounsellors: StrategyTargetTrains.YES,
        },
        3,
      ),
    ).toEqual({
      sql: '"orgType" = $3 AND "trainsCounsellors" = $4',
      params: ['crisis_line', 'yes'],
    });
    expect(focusWhere(null).sql).toBe('TRUE');
    const focus = { region: StrategyTargetRegion.AFRICA };
    expect(inTargetFocus({ region: 'africa', orgType: 'funder' }, focus)).toBe(
      true,
    );
    expect(inTargetFocus({ region: 'europe' }, focus)).toBe(false);
    expect(inTargetFocus({ region: 'africa' }, null)).toBe(false);
  });
});

describe('target research budget', () => {
  function budgetWith(opts: {
    share: string;
    usedUsd: number;
    limit?: string;
  }) {
    const settings = {
      get: jest.fn(async () => ({
        monthlyBudgetUsd: opts.limit ?? '200.00',
        targetResearchShare: opts.share,
      })),
    };
    const dataSource = {
      query: jest.fn(async (sql: string) => {
        if (sql.includes('"kind" = $1'))
          return [{ used: String(opts.usedUsd) }];
        if (sql.includes('FROM llm_usage')) return [];
        if (sql.includes('externalSpentUsd"), 0) AS external'))
          return [{ external: '0' }];
        if (sql.includes('AS reserved')) return [{ reserved: '0' }];
        return [{ n: 0 }];
      }),
    };
    return new StrategyAgentBudgetService(dataSource as any, settings as any);
  }

  it("is the share of the month's limit, less what research used", async () => {
    const state = await budgetWith({
      share: '0.25',
      usedUsd: 12.5,
    }).targetResearch();
    expect(state).toEqual({
      share: 0.25,
      capUsd: 50,
      spentUsd: 12.5,
      leftUsd: 37.5,
    });
  });

  it('caps a research run at what is left, and refuses one when too little is', async () => {
    const some = await budgetWith({ share: '0.25', usedUsd: 48 }).admit(
      'research' as any,
      StrategyRunKind.TARGETS_RESEARCH,
    );
    expect(some).toMatchObject({ allowed: true, capUsd: 2 });
    const none = await budgetWith({ share: '0.25', usedUsd: 49.8 }).admit(
      'research' as any,
      StrategyRunKind.TARGETS_RESEARCH,
    );
    expect(none.allowed).toBe(false);
    // A sort run is capped by its own share only.
    const sort = await budgetWith({ share: '0', usedUsd: 0 }).admit(
      'research' as any,
      StrategyRunKind.TARGETS_SORT,
    );
    expect(sort).toMatchObject({ allowed: true, capUsd: 4 });
  });
});

// ---------------------------------------------------------------------------------------------
// The service, with fakes for every dependency

interface FakeOrg {
  id: string;
  name: string;
  nameKey: string;
  host: string | null;
  country: string | null;
  website: string | null;
  details: Record<string, string>;
  sortedAt: Date | null;
  createdAt: Date;
  [key: string]: unknown;
}

function serviceWith(opts: {
  orgs?: FakeOrg[];
  focus?: Record<string, string> | null;
  paused?: boolean;
  activeTargets?: unknown;
  latest?: Partial<Record<StrategyRunKind, unknown>>;
  structured?: jest.Mock;
  research?: jest.Mock;
  webSearch?: boolean;
  researchLeftUsd?: number;
  focusCounts?: { focusCount: number; focusResearched: number };
}) {
  const orgs: FakeOrg[] = opts.orgs ?? [];
  const updates: Array<{ id: string; patch: Record<string, unknown> }> = [];
  const orgRepo = {
    find: jest.fn(async (q?: any) => {
      if (q?.where?.sortedAt) {
        return orgs.filter((o) => !o.sortedAt).slice(0, q.take ?? 1000);
      }
      return orgs;
    }),
    count: jest.fn(async (q?: any) =>
      q?.where?.sortedAt ? orgs.filter((o) => !o.sortedAt).length : orgs.length,
    ),
    update: jest.fn(
      async (where: { id: string }, patch: Record<string, unknown>) => {
        updates.push({ id: where.id, patch });
        const org = orgs.find((o) => o.id === where.id);
        if (org) Object.assign(org, patch);
      },
    ),
  };
  const inserted: any[] = [];
  const manager = {
    getRepository: () => ({
      create: (v: any) => v,
      save: async (v: any) => ({ ...v, id: 'import-1' }),
      insert: async (rows: any[]) => inserted.push(...rows),
      update: async () => undefined,
    }),
    query: jest.fn(),
  };
  const dataSource = {
    transaction: jest.fn(async (fn: any) => fn(manager)),
    query: jest.fn(async (sql: string) => {
      if (sql.includes('"focusCount"')) {
        return [
          {
            total: orgs.length,
            sorted: orgs.filter((o) => o.sortedAt).length,
            researched: 0,
            ...(opts.focusCounts ?? { focusCount: 0, focusResearched: 0 }),
          },
        ];
      }
      if (sql.includes('"researchStatus" IS NULL AND')) {
        return orgs.filter((o) => !o.researchStatus);
      }
      return [];
    }),
  };
  const settingsRow = {
    paused: opts.paused ?? false,
    models: {},
    targetFocus: opts.focus ?? null,
    targetRecommendation: null,
  };
  const settings = {
    get: jest.fn(async () => settingsRow),
    patchInternal: jest.fn(async (patch: any) =>
      Object.assign(settingsRow, patch),
    ),
  };
  const budget = {
    targetResearch: jest.fn(async () => ({
      share: 0.25,
      capUsd: 50,
      spentUsd: 0,
      leftUsd: opts.researchLeftUsd ?? 50,
    })),
    state: jest.fn(async () => ({ level: StrategyBudgetLevel.NORMAL })),
  };
  const runs = {
    request: jest.fn(async () => ({ queued: true, runId: 'run-1' })),
    activeTargets: jest.fn(async () => opts.activeTargets ?? null),
    latest: jest.fn(
      async (kind: StrategyRunKind) => opts.latest?.[kind] ?? null,
    ),
  };
  const llm = {
    resolveTarget: jest.fn(async () => ({ provider: 'openai', model: 'm' })),
    loadPrompt: jest.fn(async () => 'system'),
    structured: opts.structured ?? jest.fn(),
    research: opts.research ?? jest.fn(),
    webSearchAvailable: jest.fn(() => opts.webSearch ?? true),
    webResearchTarget: jest.fn(() =>
      opts.webSearch === false ? null : { provider: 'anthropic', model: 'h' },
    ),
  };
  const model = { snapshot: jest.fn(async () => ({ sections: [] })) };
  const events = { emit: jest.fn() };
  const toggles = { hasToggle: jest.fn(async () => false) };
  const service = new StrategyTargetsService(
    dataSource as any,
    orgRepo as any,
    { findOne: jest.fn(async () => null) } as any,
    { findOne: jest.fn(async () => null) } as any,
    settings as any,
    budget as any,
    runs as any,
    llm as any,
    model as any,
    events as any,
    toggles as any,
  );
  return { service, orgs, updates, inserted, runs, llm, settings, dataSource };
}

const org = (id: string, extra: Partial<FakeOrg> = {}): FakeOrg => ({
  id,
  name: `Org ${id}`,
  nameKey: `org ${id}`,
  host: null,
  country: null,
  website: null,
  details: {},
  sortedAt: null,
  createdAt: new Date(),
  ...extra,
});

function ctxFor(capUsd = 5) {
  const checkpoints: any[] = [];
  return {
    checkpoints,
    ctx: {
      run: { id: 'run-1' },
      ledger: new StrategyRunLedger(capUsd),
      level: StrategyBudgetLevel.NORMAL,
      step: async (_name: string, fn: (log: () => void) => Promise<unknown>) =>
        fn(() => undefined),
      checkpoint: async (patch: any) => checkpoints.push(patch),
    } as any,
  };
}

describe('target import service', () => {
  const file = Buffer.from(
    'Organisation,Website,Contact email\nHelpline A,helpa.org,a@helpa.org\nNew Org,new.org,b@new.org\n',
  );

  it('previews without writing anything', async () => {
    const { service, dataSource, runs } = serviceWith({
      orgs: [
        org('1', {
          name: 'Helpline A',
          nameKey: 'helpline a',
          host: 'helpa.org',
        }),
      ],
    });
    const result = await service.importCsv({
      buffer: file,
      fileName: 'list.csv',
      dryRun: true,
      userId: 7,
    });
    expect(result).toMatchObject({
      dryRun: true,
      rowCount: 2,
      added: 1,
      merged: 1,
      skipped: 0,
    });
    expect(result.columns.dropped).toEqual(['Contact email']);
    expect(dataSource.transaction).not.toHaveBeenCalled();
    expect(runs.request).not.toHaveBeenCalled();
  });

  it('saves new organisations without the people columns and queues the sorter', async () => {
    const { service, inserted, runs } = serviceWith({});
    const result = await service.importCsv({
      buffer: file,
      fileName: 'list.csv',
      dryRun: false,
      userId: 7,
    });
    expect(result).toMatchObject({
      importId: 'import-1',
      added: 2,
      sortQueued: true,
    });
    expect(JSON.stringify(inserted)).not.toContain('@');
    expect(runs.request).toHaveBeenCalledWith(
      StrategyRunKind.TARGETS_SORT,
      StrategyRunTrigger.MANUAL,
    );
  });

  it('matches the list by own website only: not by a shared page, nor across two websites', async () => {
    const { service } = serviceWith({
      orgs: [
        org('1', {
          name: 'Helpline A',
          nameKey: 'helpline a',
          website: 'https://facebook.com/helpline.a',
          host: null,
          country: 'Kenya',
        }),
        org('2', {
          name: 'Mind Works',
          nameKey: 'mind works',
          website: 'https://mindworks.org',
          host: 'mindworks.org',
          country: 'India',
        }),
      ],
    });
    const result = await service.importCsv({
      buffer: Buffer.from(
        [
          'Organisation,Website,Country',
          'Peer Group B,https://facebook.com/peer.b,Kenya',
          'Helpline A,https://helpa.org,Kenya',
          'Mind Works,https://mindworks.in,India',
        ].join('\n'),
      ),
      fileName: 'list.csv',
      dryRun: true,
      userId: 7,
    });
    // Helpline A merges by name and gets its own website; Peer Group B (the same shared host)
    // and the second Mind Works (another website) are new.
    expect(result).toMatchObject({ added: 2, merged: 1 });
  });

  it('turns an unreadable file into a 400', async () => {
    const { service } = serviceWith({});
    await expect(
      service.importCsv({
        buffer: Buffer.from('Region\nEU\n'),
        fileName: 'x.csv',
        dryRun: true,
        userId: 7,
      }),
    ).rejects.toThrow(/Organisation/);
  });
});

describe('target scheduling', () => {
  it('sorts first, and backs off for half an hour after a failed sort', async () => {
    const fresh = serviceWith({ orgs: [org('1')] });
    await fresh.service.queueDue();
    expect(fresh.runs.request).toHaveBeenCalledWith(
      StrategyRunKind.TARGETS_SORT,
      StrategyRunTrigger.SCHEDULE,
    );

    const failed = serviceWith({
      orgs: [org('1')],
      latest: {
        [StrategyRunKind.TARGETS_SORT]: {
          status: StrategyRunStatus.FAILED,
          finishedAt: new Date(Date.now() - 5 * 60_000),
          createdAt: new Date(),
        },
      },
    });
    await failed.service.queueDue();
    expect(failed.runs.request).not.toHaveBeenCalled();
  });

  it('researches the focus at most hourly, and never without a focus or while paused', async () => {
    const sorted = [org('1', { sortedAt: new Date() })];
    const due = serviceWith({
      orgs: sorted,
      focus: { orgType: 'crisis_line' },
      focusCounts: { focusCount: 3, focusResearched: 0 },
    });
    await due.service.queueDue();
    expect(due.runs.request).toHaveBeenCalledWith(
      StrategyRunKind.TARGETS_RESEARCH,
      StrategyRunTrigger.SCHEDULE,
    );

    const recent = serviceWith({
      orgs: sorted,
      focus: { orgType: 'crisis_line' },
      focusCounts: { focusCount: 3, focusResearched: 0 },
      latest: {
        [StrategyRunKind.TARGETS_RESEARCH]: {
          createdAt: new Date(Date.now() - 10 * 60_000),
        },
      },
    });
    await recent.service.queueDue();
    expect(recent.runs.request).not.toHaveBeenCalled();

    const noFocus = serviceWith({ orgs: sorted });
    await noFocus.service.queueDue();
    expect(noFocus.runs.request).not.toHaveBeenCalled();

    const paused = serviceWith({ orgs: [org('1')], paused: true });
    await paused.service.queueDue();
    expect(paused.runs.request).not.toHaveBeenCalled();
  });

  it('says why research cannot start instead of queueing it', async () => {
    const noKey = serviceWith({
      focus: { orgType: 'crisis_line' },
      webSearch: false,
      focusCounts: { focusCount: 3, focusResearched: 0 },
    });
    expect(
      await noKey.service.queueResearch(StrategyRunTrigger.MANUAL),
    ).toMatchObject({
      queued: false,
      reason: expect.stringMatching(/Gemini key/),
    });
    const spent = serviceWith({
      focus: { orgType: 'crisis_line' },
      researchLeftUsd: 0.1,
      focusCounts: { focusCount: 3, focusResearched: 0 },
    });
    expect(
      await spent.service.queueResearch(StrategyRunTrigger.MANUAL),
    ).toMatchObject({
      queued: false,
      reason: expect.stringMatching(/allowance is used up/),
    });
    expect(spent.runs.request).not.toHaveBeenCalled();
  });
});

describe('target runs', () => {
  it('tags every organisation in the batch, marking the ones the sorter skipped unknown', async () => {
    const structured = jest.fn(async () => ({
      status: 'ok',
      value: {
        orgs: [
          {
            index: 0,
            orgType: 'crisis_line',
            region: 'south_asia',
            sizeBand: 'large',
            trainsCounsellors: 'yes',
            note: 'A line',
          },
        ],
      },
      costUsd: 0.01,
      model: 'm',
    }));
    const { service, orgs } = serviceWith({
      orgs: [org('1'), org('2')],
      structured,
    });
    await service.sort(ctxFor().ctx);
    expect(orgs[0]).toMatchObject({
      orgType: 'crisis_line',
      trainsCounsellors: 'yes',
      sortNote: 'A line',
    });
    expect(orgs[1]).toMatchObject({ orgType: 'other', region: 'unknown' });
    expect(orgs.every((o) => o.sortedAt)).toBe(true);
    // The batch call, then the focus suggestion.
    expect(structured).toHaveBeenCalledTimes(2);
  });

  it('stops for the budget, keeping what was tagged', async () => {
    const structured = jest.fn(async () => ({ status: 'budget', costUsd: 0 }));
    const { service, orgs } = serviceWith({ orgs: [org('1')], structured });
    await expect(service.sort(ctxFor().ctx)).rejects.toBeInstanceOf(
      StrategyBudgetStop,
    );
    expect(orgs[0].sortedAt).toBeNull();
  });

  it("stores each organisation's fit, and marks a run without an answer failed", async () => {
    let call = 0;
    const research = jest.fn(async (req: any) => {
      call++;
      if (call === 1) {
        await req.execute('submit_fit', {
          found: true,
          fitScore: 82,
          note: 'Trains 300 helpline volunteers a year.',
          trainsCounsellors: 'yes',
          sources: [{ title: 'Site', url: 'https://helpa.org' }],
        });
      }
      return { status: 'done', text: '', iterations: 1, costUsd: 0.02 };
    });
    const { service, orgs } = serviceWith({
      orgs: [
        org('1', { sortedAt: new Date() }),
        org('2', { sortedAt: new Date() }),
      ],
      focus: { orgType: 'crisis_line' },
      research,
    });
    const { ctx, checkpoints } = ctxFor();
    await service.research(ctx);
    expect(orgs[0]).toMatchObject({
      researchStatus: 'done',
      fitScore: 82,
      trainsCounsellors: 'yes',
      researchRunId: 'run-1',
    });
    expect(orgs[1].researchStatus).toBe('failed');
    expect(research.mock.calls[0][0]).toMatchObject({
      webSearchUses: STRATEGY_TARGETS.SEARCHES_PER_ORG,
    });
    expect(checkpoints[checkpoints.length - 1]).toEqual({
      researched: 1,
      attempted: 2,
    });
  });

  it('charges nothing up front, and stops when the cap cannot take a search', async () => {
    // The grounded search reserves its fee with its tokens (StrategyLlmService.research) and
    // answers 'budget' when the cap can't take it; nothing is charged before it runs.
    const research = jest.fn(async () => ({
      status: 'budget',
      text: '',
      iterations: 0,
      costUsd: 0,
    }));
    const { service } = serviceWith({
      orgs: [org('1', { sortedAt: new Date() })],
      focus: { orgType: 'crisis_line' },
      research,
    });
    const { ctx } = ctxFor(0.001);
    await expect(service.research(ctx)).rejects.toBeInstanceOf(
      StrategyBudgetStop,
    );
    expect(research).toHaveBeenCalledTimes(1);
  });

  it('does nothing without a focus or a web search key', async () => {
    const research = jest.fn();
    const noFocus = serviceWith({ orgs: [org('1')], research });
    await noFocus.service.research(ctxFor().ctx);
    const noKey = serviceWith({
      orgs: [org('1')],
      focus: { orgType: 'crisis_line' },
      research,
      webSearch: false,
    });
    await noKey.service.research(ctxFor().ctx);
    expect(research).not.toHaveBeenCalled();
  });
});

describe('rule 1 for target organisations', () => {
  it('gives the agent organisation names and tags only: no contact cross-check, no uploaded columns', async () => {
    const { service, dataSource } = serviceWith({});
    dataSource.query.mockImplementation(async (sql: string) =>
      sql.includes('"fitScore" IS NOT NULL')
        ? [
            {
              ...org('1'),
              details: { Description: 'x' },
              fitScore: 80,
              fitNote: 'Good',
              orgType: 'crisis_line',
            },
          ]
        : [],
    );
    const result = (await service.forAgent('top', {})) as {
      organisations: object[];
    };
    expect(Object.keys(result.organisations[0]).sort()).toEqual(
      [
        'country',
        'fitNote',
        'fitScore',
        'name',
        'note',
        'orgType',
        'region',
        'sizeBand',
        'trainsCounsellors',
      ].sort(),
    );
    for (const call of dataSource.query.mock.calls) {
      expect(String(call[0])).not.toContain('crm_contacts');
    }
  });

  it('keeps Contacts out of the tools file', () => {
    const source = readFileSync(
      join(__dirname, '..', 'tools', 'strategy-tools.service.ts'),
      'utf-8',
    );
    expect(source).not.toMatch(
      /crm_contacts|knownContact|knownOrganisationKeys/,
    );
  });
});
