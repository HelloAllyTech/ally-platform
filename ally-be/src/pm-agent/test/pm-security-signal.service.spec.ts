import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import {
  IngestSecurityCheckDto,
  SecurityFindingDto,
  WeakPackageDto,
} from '../dto/pm-security-signal.dto';
import {
  codeNotes,
  MAX_CODE_NOTES,
  packagesNote,
  PmSecuritySignalService,
} from '../service/pm-security-signal.service';

const NOW = new Date('2026-12-27T21:30:00Z');

const finding = (
  over: Partial<SecurityFindingDto> = {},
): SecurityFindingDto => ({
  severity: 'high',
  title: 'Tenant check missing on export endpoint',
  service: 'ally-be',
  file: 'src/export/export.controller.ts',
  line: 42,
  what: 'The export route reads by id without a tenant filter.',
  impact: 'One tenant can read another tenant export.',
  fix: 'Filter by the caller tenant.',
  ...over,
});
const pkg = (over: Partial<WeakPackageDto> = {}): WeakPackageDto => ({
  name: 'left-pad',
  severity: 'high',
  fix: 'available',
  ...over,
});

interface Row {
  body: string;
  sourceRef: string;
  live: boolean;
  cited?: boolean;
}

/** The two statements the service runs, over rows in memory. */
function fakeDb(rows: Row[] = []) {
  const query = jest.fn(async (sql: string, p: any[]) => {
    if (sql.includes('INSERT INTO "product_hub_notes"')) {
      const had = rows.find((r) => r.sourceRef === p[1]);
      if (had?.live) return [];
      if (had) had.live = true;
      else rows.push({ body: p[0], sourceRef: p[1], live: true });
      return [{ id: p[1] }];
    }
    const gone = rows.filter(
      (r) =>
        r.live &&
        !r.cited &&
        r.sourceRef.startsWith(p[0]) &&
        r.sourceRef !== p[1],
    );
    gone.forEach((r) => (r.live = false));
    return [gone.map((r) => ({ id: r.sourceRef })), gone.length];
  });
  const db = { transaction: (fn: any) => fn({ query }) };
  return { rows, svc: new PmSecuritySignalService(db as any) };
}
const live = (rows: Row[]) => rows.filter((r) => r.live);
const body = (
  over: Partial<IngestSecurityCheckDto>,
): IngestSecurityCheckDto => ({
  service: 'ally-be',
  findings: [],
  ...over,
});

describe('packagesNote', () => {
  it('says the source and the counts first, then the packages, worst first', () => {
    const n = packagesNote(
      'ally-be',
      [
        pkg({ name: 'b' }),
        pkg({ name: 'c', severity: 'unrated', fix: 'none' }),
        pkg({
          name: 'a',
          severity: 'critical',
          fix: 'breaking',
          version: '1.2.3',
          advisory: 'GHSA-aaaa-bbbb-cccc',
        }),
      ],
      NOW,
    )!;
    expect(n.sourceRef).toMatch(
      /^security_check:ally-be:packages:[0-9a-f]{24}$/,
    );
    expect(n.body.split('\n')).toEqual([
      'From the weekly security check: ally-be uses 3 outside packages with known serious weaknesses (1 critical, 1 high, 1 not rated). 1 can be fixed without a major upgrade.',
      'Critical: a 1.2.3 (GHSA-aaaa-bbbb-cccc, fix needs a major upgrade).',
      'High: b (fix available).',
      'Not rated: c (no fix yet).',
    ]);
  });

  it('is the same note whatever order the scanner lists them in', () => {
    const [a, b] = [pkg({ name: 'a' }), pkg({ name: 'b' })];
    const ref = (p: WeakPackageDto[], at = NOW) =>
      packagesNote('ally-be', p, at)!.sourceRef;
    expect(ref([a, b])).toBe(ref([b, a]));
    expect(ref([a, b])).not.toBe(ref([a]));
    // Still open next quarter: said again before the agent's lookback loses it.
    expect(ref([a])).not.toBe(ref([a], new Date('2027-01-03T21:30:00Z')));
  });

  it('fits what the Hub agent reads, however many packages there are', () => {
    const many = Array.from({ length: 500 }, (_, i) =>
      pkg({ name: `package-${i}` }),
    );
    const { body: long } = packagesNote('ally-be', many, NOW)!;
    expect(long).toHaveLength(4000);
    expect(long).toMatch(/uses 500 outside packages/);
    expect(long).toMatch(/the rest is left out\)$/);
  });
});

describe('codeNotes', () => {
  it('puts one file in one note, worst first, and leaves out low', () => {
    const notes = codeNotes(
      'ally-be',
      [
        finding({ severity: 'medium', file: 'a.ts' }),
        finding({ severity: 'low', file: 'b.ts' }),
        finding({ severity: 'medium' }),
        finding({ severity: 'critical', title: 'Worse' }),
      ],
      NOW,
    );
    expect(notes).toHaveLength(2);
    expect(notes[0].body).toMatch(
      /^From the weekly security check \(AI code review\): 2 problems in ally-be, src\/export/,
    );
    expect(notes[0].body.indexOf('Critical: Worse')).toBeLessThan(
      notes[0].body.indexOf('Medium: Tenant'),
    );
  });

  it('does not take new words or a moved line for a new problem', () => {
    const ref = (f: SecurityFindingDto) =>
      codeNotes('ally-be', [f], NOW)[0].sourceRef;
    expect(ref(finding({ line: 99, title: 'Exports skip the tenant' }))).toBe(
      ref(finding()),
    );
    expect(ref(finding({ severity: 'critical' }))).not.toBe(ref(finding()));
  });
});

describe('PmSecuritySignalService', () => {
  it('adds nothing when next week finds the same', async () => {
    const { svc, rows } = fakeDb();
    const dto = body({ packages: [pkg()], findings: [finding()] });
    expect((await svc.ingest(dto, NOW)).notes.created).toBe(2);
    expect((await svc.ingest(dto, NOW)).notes).toMatchObject({
      created: 0,
      unchanged: 2,
      withdrawn: 0,
    });
    expect(rows).toHaveLength(2);
  });

  it('replaces the older package note, and brings one back that holds again', async () => {
    const { svc, rows } = fakeDb();
    const first = body({ packages: [pkg()] });
    await svc.ingest(first, NOW);
    const res = await svc.ingest(
      body({ packages: [pkg(), pkg({ name: 'b' })] }),
      NOW,
    );
    expect(res.notes).toMatchObject({ created: 1, withdrawn: 1 });
    expect(live(rows)).toHaveLength(1);
    await svc.ingest(first, NOW);
    expect(live(rows).map((r) => r.body)).toEqual([rows[0].body]);
    expect(rows).toHaveLength(2);
  });

  it('withdraws the package note once the service is clean', async () => {
    const { svc, rows } = fakeDb();
    await svc.ingest(body({ packages: [pkg()], findings: [finding()] }), NOW);
    await svc.ingest(body({ packages: [] }), NOW);
    expect(live(rows).map((r) => r.sourceRef)).toEqual([
      expect.stringContaining(':code:'),
    ]);
  });

  it('leaves the package note alone when the scan failed', async () => {
    const { svc, rows } = fakeDb();
    await svc.ingest(body({ packages: [pkg()] }), NOW);
    await svc.ingest(body({ findings: [finding()], reviewed: true }), NOW);
    expect(live(rows)).toHaveLength(2);
  });

  it('never touches another service', async () => {
    const { svc, rows } = fakeDb();
    await svc.ingest(
      body({ service: 'ally-ai-learn', packages: [pkg()] }),
      NOW,
    );
    await svc.ingest(body({ service: 'ally-ai', packages: [] }), NOW);
    expect(live(rows)).toHaveLength(1);
  });

  it('adds a bounded number of code notes and says how many it left out', async () => {
    const { svc, rows } = fakeDb();
    const findings = Array.from({ length: MAX_CODE_NOTES + 3 }, (_, i) =>
      finding({ file: `f${i}.ts` }),
    );
    const res = await svc.ingest(body({ findings }), NOW);
    expect(rows).toHaveLength(MAX_CODE_NOTES);
    expect(res.notes.leftOut).toBe(3);
  });
});

describe('IngestSecurityCheckDto', () => {
  const errors = (v: object) =>
    validateSync(plainToInstance(IngestSecurityCheckDto, v)).map(
      (e) => e.property,
    );

  it('takes what the workflow sends and refuses a service that is not a folder', () => {
    const ok = {
      service: 'ally-be',
      reviewed: false,
      findings: [],
      packages: [pkg()],
      runUrl: 'https://example.com',
    };
    expect(errors(ok)).toEqual([]);
    expect(errors({ ...ok, service: 'ally-be:%' })).toEqual(['service']);
    expect(
      errors({ ...ok, packages: [pkg({ severity: 'low' as any })] }),
    ).toEqual(['packages']);
  });
});
