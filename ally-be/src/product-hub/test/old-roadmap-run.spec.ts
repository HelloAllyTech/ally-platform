import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { OldRoadmapRunService } from '../old-roadmap/old-roadmap-run.service';
import { OldRoadmapReader } from '../old-roadmap/old-roadmap.reader';
import type { OldRoadmapGraderPort } from '../old-roadmap/old-roadmap.grader';

/**
 * The dry run end to end over a fake database that answers the real SQL and records every
 * statement. The real reader runs on it too, so the write check below sees everything the run
 * sends to Postgres.
 */
const NOW = Date.now();
const DAY = 24 * 60 * 60 * 1000;
const ago = (days: number) => new Date(NOW - days * DAY).toISOString();

interface Fixture {
  id: string;
  code: string;
  type?: string;
  stage?: string;
  planStage?: string | null;
  reviewState?: string | null;
  source?: string;
  updatedAt?: string;
  hasBrief?: boolean;
  description: string;
  brief?: unknown;
}

const FIXTURES: Fixture[] = [
  {
    id: 'a',
    code: 'OPP-0001',
    stage: 'archived',
    description: 'Archived idea',
  },
  {
    id: 'b',
    code: 'OPP-0002',
    reviewState: 'declined',
    description: 'Declined idea',
  },
  {
    id: 'c',
    code: 'OPP-0003',
    stage: 'released',
    description: 'Trainers can resume an unfinished roleplay',
  },
  {
    id: 'd',
    code: 'OPP-0004',
    planStage: 'building',
    description: 'Supervisor coaching notes for trainers',
  },
  {
    id: 'e',
    code: 'OPP-0005',
    updatedAt: ago(120),
    description: 'Old one-liner',
  },
  {
    id: 'f',
    code: 'OPP-0006',
    hasBrief: true,
    description:
      'Trainers running cohorts of 30 or more assign roleplays one by one',
    brief: {
      strategicFit: [{ goal: 'Scale', why: 'Bigger cohorts' }],
      evidence: [],
      successMetric: 'Time to assign a batch drops below five minutes',
    },
  },
  {
    id: 'g',
    code: 'OPP-0007',
    type: 'bug',
    source: 'consumer',
    description: 'App crashed on my phone',
  },
  {
    id: 'h',
    code: 'OPP-0008',
    description: 'A fresh idea with only a description',
  },
];

const PIECES = [
  {
    id: 'set-oc',
    version: 1,
    key: 'opportunity_case',
    name: 'Opportunity case',
    pieceId: 'p-oc',
    position: 0,
  },
  {
    id: 'set-sf',
    version: 1,
    key: 'strategy_fit',
    name: 'Strategy fit',
    pieceId: 'p-sf',
    position: 1,
  },
];
const CRITERIA = [
  {
    criteriaSetId: 'set-oc',
    key: 'who_it_affects',
    label: 'Names the user group',
    check: 'Which users',
    answeredBy: 'idea_owner',
    evidenceRule: 'answer',
    required: true,
    tagName: null,
  },
  {
    criteriaSetId: 'set-oc',
    key: 'success_signal',
    label: 'Says how we would know',
    check: 'A signal',
    answeredBy: 'idea_owner',
    evidenceRule: 'answer',
    required: true,
    tagName: null,
  },
  {
    criteriaSetId: 'set-sf',
    key: 'wont_do_check',
    label: "Checked against what Ally won't do",
    check: 'No conflict',
    answeredBy: 'expertise',
    evidenceRule: 'source',
    required: true,
    tagName: 'Strategy',
  },
];
const CELLS = [
  { typeKey: 'feature', pieceKey: 'opportunity_case', requirement: 'required' },
  { typeKey: 'feature', pieceKey: 'strategy_fit', requirement: 'required' },
  { typeKey: 'bug', pieceKey: 'opportunity_case', requirement: 'required' },
];

/** An earlier run, as the latest row in the runs table, with its items. */
interface Previous {
  run: Record<string, any>;
  items: Record<string, any>[];
}

function fakeDb(fixtures: Fixture[], previous?: Previous) {
  const statements: string[] = [];
  const items: Record<string, any>[] = [];
  const run: Record<string, any> = { status: 'running', costUsd: 0 };
  const has = (sql: string, s: string) => sql.includes(s);

  const query = jest.fn(async (sql: string, params: any[] = []) => {
    statements.push(sql);
    // ── Hub Settings ──
    if (has(sql, 'FROM "product_hub_criteria_sets"')) return PIECES;
    if (has(sql, 'FROM "product_hub_criteria" c')) return CRITERIA;
    if (has(sql, 'FROM "product_hub_piece_expertise"'))
      return [{ pieceId: 'p-sf', name: 'Strategy' }];
    if (has(sql, 'FROM "product_hub_matrix_cells"')) return CELLS;
    if (has(sql, 'FROM "product_hub_matrix_versions"')) return [{ version: 1 }];
    if (has(sql, 'FROM "users"')) return [{ id: 1, name: 'Filer' }];
    // ── The old Roadmap ──
    if (has(sql, 'FROM "roadmap_opportunities" o')) {
      return fixtures.map((f) => ({
        id: f.id,
        code: f.code,
        type: f.type ?? 'idea',
        stage: f.stage ?? 'new',
        planStage: f.planStage ?? null,
        reviewState: f.reviewState ?? 'accepted',
        source: f.source ?? 'staff',
        ownerUserId: null,
        createdBy: 1,
        updatedAt: f.updatedAt ?? ago(5),
        title: f.description,
        hasBrief: !!f.hasBrief,
        hasPrdText: false,
        hasTranscript: false,
        citesInterviews: false,
        sessionId: null,
        sessionUpdatedAt: null,
        hasPrdDoc: false,
        lastCommentAt: null,
      }));
    }
    if (
      has(sql, 'SELECT "description", "prd", "brief", "interviewTranscript"')
    ) {
      const f = fixtures.find((x) => x.id === params[0])!;
      return [
        {
          description: f.description,
          prd: null,
          brief: f.brief ?? null,
          interviewTranscript: null,
        },
      ];
    }
    if (has(sql, 'FROM "item_linked_prs"') || has(sql, 'FROM "item_releases"'))
      return [];
    // ── The assessment tables ──
    if (has(sql, `WHERE "status" = 'running' LIMIT 1`)) return [];
    if (has(sql, `"updatedAt" < now()`)) return [];
    if (
      has(sql, 'ORDER BY "createdAt" DESC LIMIT 1') &&
      !has(sql, '"createdAt" <')
    )
      return previous ? [previous.run] : [];
    if (has(sql, 'AND ("graded" OR "overrideLanding"'))
      return previous?.items ?? [];
    if (has(sql, 'INSERT INTO "product_hub_assessment_runs"')) {
      Object.assign(run, {
        toGradeCount: params[6],
        costUsd: Number(params[8]),
        gradedCount: params[9],
      });
      return [{ id: 'run-1' }];
    }
    if (has(sql, 'INSERT INTO "product_hub_assessment_items"')) {
      items.push({
        id: `item-${params[1]}`,
        opportunityId: params[1],
        typeKey: params[9],
        landing: params[10],
        landingReason: params[11],
        requirements: JSON.parse(params[13]),
        skipReason: params[14],
        ownerUserId: params[8],
        graded: params[15],
        verdicts: JSON.parse(params[16]),
        pendingQuestions: JSON.parse(params[17]),
        costUsd: params[19],
        overrideLanding: params[20],
        leftOut: params[21],
        looksRight: params[22],
      });
      return [];
    }
    if (has(sql, 'SELECT "id", "opportunityId", "typeKey"')) {
      return items.filter((i) => !i.skipReason && !i.graded);
    }
    if (has(sql, 'SELECT "status" FROM "product_hub_assessment_runs"')) {
      return [{ status: run.status }];
    }
    if (has(sql, 'SET "graded" = true')) {
      const item = items.find((i) => i.id === params[0])!;
      Object.assign(item, {
        graded: true,
        verdicts: JSON.parse(params[1]),
        pendingQuestions: JSON.parse(params[2]),
      });
      return [];
    }
    if (has(sql, `SET "skipReason" = 'grading_failed'`)) {
      items.find((i) => i.id === params[0])!.skipReason = 'grading_failed';
      return [];
    }
    if (has(sql, `SET "skipReason" = 'not_reached'`)) {
      for (const i of items)
        if (!i.skipReason && !i.graded) i.skipReason = 'not_reached';
      return [];
    }
    if (has(sql, 'SET "overrideLanding"')) {
      const item = items.find((i) => i.id === params[0]);
      if (!item) return [];
      if (params[2]) item.overrideLanding = params[3];
      if (params[4] !== null) item.leftOut = params[4];
      return [{ id: item.id }];
    }
    if (has(sql, 'SELECT i.*, r."criteriaVersions"')) {
      const item = items.find((i) => i.id === params[0]);
      return item
        ? [
            {
              ...item,
              criteriaVersions: {
                opportunity_case: { criteriaSetId: 'set-oc', version: 1 },
              },
            },
          ]
        : [];
    }
    if (has(sql, 'SET "costUsd" = "costUsd" +')) {
      run.costUsd += Number(params[1]);
      return [];
    }
    if (has(sql, 'SET "status" = $2')) {
      run.status = params[1];
      return [];
    }
    return [];
  });

  const dataSource = {
    query,
    transaction: async (fn: (m: { query: typeof query }) => unknown) =>
      fn({ query }),
  };
  return { dataSource, statements, items, run };
}

function grader(
  over: Partial<OldRoadmapGraderPort> & { tokens?: number } = {},
): OldRoadmapGraderPort & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    model: over.model ?? (async () => 'gpt-4o-mini'),
    render: async (pieces, sources) =>
      `criteria: ${pieces.map((p) => p.key).join(',')}\n${sources.map((s) => `${s.id}: ${s.text}`).join('\n')}`,
    grade:
      over.grade ??
      (async (call) => {
        calls.push(call.opportunityId);
        return {
          text: JSON.stringify({
            verdicts: [
              {
                criterion: 'opportunity_case.who_it_affects',
                verdict: 'met',
                evidence: [
                  {
                    source: 'description',
                    quote: 'Trainers running cohorts of 30 or more',
                  },
                ],
                reason: 'Names trainers',
              },
              {
                criterion: 'opportunity_case.success_signal',
                verdict: 'met',
                // Invented: not in any source.
                evidence: [
                  {
                    source: 'description',
                    quote: 'Usage doubles within a month',
                  },
                ],
                reason: '',
              },
            ],
          }),
          model: 'gpt-4o-mini',
          inputTokens: over.tokens ?? 2000,
          outputTokens: 500,
          cachedTokens: 0,
        };
      }),
  };
}

const allowed = { assertEdit: jest.fn(async () => undefined) };

function service(
  db: ReturnType<typeof fakeDb>,
  g: OldRoadmapGraderPort,
  access: any = allowed,
) {
  return new OldRoadmapRunService(
    db.dataSource as never,
    access,
    new OldRoadmapReader(db.dataSource as never),
    g,
  );
}

/** Starts a run and waits for its background grading to finish. */
async function runToEnd(
  svc: OldRoadmapRunService,
  db: ReturnType<typeof fakeDb>,
) {
  const spy = jest.spyOn(svc, 'process');
  await svc.start(1);
  await spy.mock.results[0].value;
  return db;
}

describe('Old Roadmap dry run', () => {
  it('produces every landing, grades only ideas, and keeps end-person text from the model', async () => {
    const db = fakeDb(FIXTURES);
    const g = grader();
    await runToEnd(service(db, g), db);

    const by = Object.fromEntries(db.items.map((i) => [i.opportunityId, i]));
    expect(by.a).toMatchObject({
      landing: 'closed',
      landingReason: 'archived',
      skipReason: 'closed',
    });
    expect(by.b).toMatchObject({
      landing: 'closed',
      landingReason: 'declined',
    });
    expect(by.c).toMatchObject({
      landing: 'opportunity',
      landingReason: 'released',
      skipReason: 'built',
      graded: false,
      costUsd: 0,
    });
    expect(by.d).toMatchObject({
      landing: 'opportunity',
      landingReason: 'building_or_later',
      skipReason: 'built',
      graded: false,
    });
    expect(by.e).toMatchObject({
      landing: 'not_started',
      landingReason: 'thin_and_stale',
      skipReason: 'not_started',
    });
    expect(by.f).toMatchObject({ landing: 'idea', graded: true });
    expect(by.g).toMatchObject({
      landing: 'idea',
      skipReason: 'end_person_text',
      graded: false,
    });
    expect(by.h).toMatchObject({ landing: 'idea', graded: true });

    // One call per graded item; never for notes, built or released work, or the app user's report.
    expect(g.calls.sort()).toEqual(['f', 'h']);
    expect(db.run.toGradeCount).toBe(2);
    expect(db.run.status).toBe('done');
    expect(db.run.costUsd).toBeGreaterThan(0);
  });

  it('marks met only with a real quote, and the idea raises the rest as questions', async () => {
    const db = fakeDb(FIXTURES);
    await runToEnd(service(db, grader()), db);
    const f = db.items.find((i) => i.opportunityId === 'f')!;
    const v = Object.fromEntries(
      f.verdicts.map((x: any) => [x.criterionKey, x]),
    );
    expect(v.who_it_affects.verdict).toBe('met');
    expect(v.who_it_affects.evidence[0].quote).toBe(
      'Trainers running cohorts of 30 or more',
    );
    // The model said met, but its quote is invented.
    expect(v.success_signal.verdict).toBe('missing');
    expect(f.pendingQuestions.map((q: any) => q.criterionKey)).toEqual([
      'success_signal',
      'wont_do_check',
    ]);
    expect(f.pendingQuestions[0].to).toMatchObject({
      kind: 'person',
      userId: 1,
      name: 'Filer',
    });
    expect(f.pendingQuestions[1].to).toEqual({
      kind: 'expertise',
      tags: ['Strategy'],
    });
    // Built work lands as an Opportunity as it is: not graded, nobody asked to justify it again.
    const c = db.items.find((i) => i.opportunityId === 'c')!;
    expect(c).toMatchObject({
      graded: false,
      verdicts: [],
      pendingQuestions: [],
    });
  });

  it('writes nothing outside its own assessment tables', async () => {
    const db = fakeDb(FIXTURES);
    const svc = service(db, grader());
    await runToEnd(svc, db);
    await svc.review('run-1', 'item-f', 1, {
      landsAs: 'closed',
      leftOut: true,
    });
    await svc.stopRun('run-1', 1).catch(() => undefined);

    const writes = db.statements.filter(
      (sql) => !/^\s*(SELECT|WITH)\b/i.test(sql.trim()),
    );
    expect(writes.length).toBeGreaterThan(5);
    for (const sql of writes) {
      const targets = [
        ...sql.matchAll(
          /(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM|TRUNCATE|ALTER\s+TABLE|DROP\s+TABLE)\s+"?([a-z_]+)"?/gi,
        ),
      ].map((m) => m[1]);
      expect(targets.length).toBeGreaterThan(0);
      for (const table of targets) {
        expect(table).toMatch(/^product_hub_assessment_(runs|items)$/);
      }
    }
    // And the reads never touch end-person columns.
    expect(db.statements.join('\n')).not.toMatch(
      /reporterContext|"interviewee"|"transcript"/,
    );
  });

  it('refuses to start when the estimate is over $10', async () => {
    // Many items on a model the price list doesn't know: priced high on purpose.
    const many = Array.from({ length: 400 }, (_, i) => ({
      id: `x${i}`,
      code: `OPP-${1000 + i}`,
      description: `Idea ${i}`,
    }));
    const big = fakeDb(many);
    await expect(
      service(big, grader({ model: async () => 'an-unpriced-model' })).start(1),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(big.statements.some((s) => s.includes('INSERT'))).toBe(false);
  });

  it('stops before the call that would pass the cap, keeping what it graded', async () => {
    const many = Array.from({ length: 30 }, (_, i) => ({
      id: `x${i}`,
      code: `OPP-${1000 + i}`,
      description: `Trainers running cohorts of 30 or more, case ${i}`,
    }));
    const db = fakeDb(many);
    // Each call reports a far bigger prompt than it sent: ~$1.50 a call on gpt-4o-mini.
    const g = grader({ tokens: 10_000_000 });
    await runToEnd(service(db, g), db);
    expect(db.run.status).toBe('stopped_at_cap');
    expect(db.run.costUsd).toBeLessThanOrEqual(10);
    const graded = db.items.filter((i) => i.graded).length;
    expect(graded).toBeGreaterThan(0);
    expect(graded).toBeLessThan(30);
    expect(db.items.filter((i) => i.skipReason === 'not_reached').length).toBe(
      30 - graded,
    );
  });

  it('a failed or unparseable call skips that item and carries on', async () => {
    const db = fakeDb(FIXTURES);
    let n = 0;
    const g = grader({
      grade: async () => {
        n += 1;
        if (n === 1) throw new Error('provider down');
        return {
          text: 'not json',
          model: 'gpt-4o-mini',
          inputTokens: 10,
          outputTokens: 10,
          cachedTokens: 0,
        };
      },
    });
    await runToEnd(service(db, g), db);
    expect(
      db.items.filter((i) => i.skipReason === 'grading_failed'),
    ).toHaveLength(2);
    expect(db.run.status).toBe('done');
  });

  describe('picking up an interrupted check', () => {
    const SAME = {
      opportunity_case: { criteriaSetId: 'set-oc', version: 1 },
      strategy_fit: { criteriaSetId: 'set-sf', version: 1 },
    };
    const graded = (
      opportunityId: string,
      landing: string,
      costUsd: number,
    ) => ({
      opportunityId,
      landing,
      typeKey: 'feature',
      graded: true,
      verdicts: [
        {
          pieceKey: 'opportunity_case',
          criterionKey: 'who_it_affects',
          verdict: 'met',
        },
      ],
      pendingQuestions: [],
      sources: [{ id: 'description', kind: 'answer', label: 'Description' }],
      costUsd,
      overrideLanding: null,
      leftOut: false,
      looksRight: false,
    });
    const previous = (
      criteriaVersions: unknown,
      costEach = 0.002,
    ): Previous => ({
      run: {
        id: 'run-0',
        status: 'interrupted',
        criteriaVersions,
        matrixVersion: 1,
      },
      items: [
        // Graded by a check from before built work stopped being graded; the owner had also
        // marked it as looking right.
        { ...graded('c', 'opportunity', costEach), looksRight: true },
        graded('f', 'idea', costEach),
        // Not graded yet, but the owner had already marked it.
        { ...graded('h', 'idea', 0), graded: false, leftOut: true },
      ],
    });

    it('takes over the graded items, their costs and the review, and grades only the rest', async () => {
      const db = fakeDb(FIXTURES, previous(SAME));
      const g = grader();
      const svc = service(db, g);
      const spy = jest.spyOn(svc, 'process');
      const started = await svc.start(1);
      await spy.mock.results[0].value;

      expect(started).toMatchObject({ resumedFrom: 'run-0', resumedCount: 1 });
      // f was graded before the restart: only h goes to the model.
      expect(g.calls.sort()).toEqual(['h']);
      const f = db.items.find((i) => i.opportunityId === 'f')!;
      expect(f).toMatchObject({ graded: true, costUsd: 0.002 });
      expect(f.verdicts[0].criterionKey).toBe('who_it_affects');
      expect(db.items.find((i) => i.opportunityId === 'h')!.leftOut).toBe(true);
      // The cap counts the carried cost: the run starts with it, and grading starts from it.
      expect(spy.mock.calls[0][4]).toBe(0.002);
      expect(db.run.costUsd).toBeGreaterThan(0.002);
      expect(db.run.status).toBe('done');
    });

    it('never carries an old grade for built or released work, but keeps the review', async () => {
      const db = fakeDb(FIXTURES, previous(SAME));
      const svc = service(db, grader());
      const spy = jest.spyOn(svc, 'process');
      await svc.start(1);
      await spy.mock.results[0].value;

      const c = db.items.find((i) => i.opportunityId === 'c')!;
      expect(c).toMatchObject({
        skipReason: 'built',
        graded: false,
        verdicts: [],
        costUsd: 0,
        looksRight: true,
      });
      // Only f's grade carries: the run starts with one graded of two to grade (f and h).
      expect(db.run.gradedCount).toBe(1);
      expect(db.run.toGradeCount).toBe(2);
    });

    it('starts fresh when the criteria changed since the interrupted check', async () => {
      const db = fakeDb(
        FIXTURES,
        previous({
          ...SAME,
          opportunity_case: { criteriaSetId: 'set-oc-old', version: 0 },
        }),
      );
      const g = grader();
      const svc = service(db, g);
      const spy = jest.spyOn(svc, 'process');
      const started = await svc.start(1);
      await spy.mock.results[0].value;

      expect(started).toMatchObject({ resumedFrom: null, resumedCount: 0 });
      expect(g.calls.sort()).toEqual(['f', 'h']);
      expect(db.items.find((i) => i.opportunityId === 'h')!.leftOut).toBe(
        false,
      );
      expect(spy.mock.calls[0][4]).toBe(0);
    });

    it('starts fresh after a check that finished, or was stopped by hand', async () => {
      for (const status of ['done', 'stopped']) {
        const prev = previous(SAME);
        prev.run.status = status;
        const db = fakeDb(FIXTURES, prev);
        const g = grader();
        const started = await service(db, g).start(1);
        expect(started.resumedFrom).toBeNull();
      }
    });

    it('keeps the $10 cap across both checks', async () => {
      // $10 already spent on f: grading h as well would pass $10.
      const db = fakeDb(FIXTURES, previous(SAME, 10));
      await expect(service(db, grader()).start(1)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(db.statements.some((sql) => sql.includes('INSERT'))).toBe(false);
    });
  });

  it('needs Settings access for every action', async () => {
    const db = fakeDb(FIXTURES);
    const denied = {
      assertEdit: jest.fn(async () => {
        throw new ForbiddenException('no');
      }),
    };
    const svc = service(db, grader(), denied);
    await expect(svc.start(2)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.runs(2)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.summary('run-1', 2)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(svc.items('run-1', 2, {})).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(svc.item('run-1', 'i', 2)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(svc.review('run-1', 'i', 2, {})).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(svc.stopRun('run-1', 2)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(db.statements).toEqual([]);
  });
});
