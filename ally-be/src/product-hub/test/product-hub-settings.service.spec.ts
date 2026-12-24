import { PLATFORM_TIER_ROLES } from 'src/common/constants/user.constants';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { FindOperator } from 'typeorm';
import {
  ProductHubCriteriaSet,
  ProductHubCriterion,
  ProductHubDecisionRow,
  ProductHubExpertiseTag,
  ProductHubMatrixCell,
  ProductHubMatrixVersion,
  ProductHubPersonExpertise,
  ProductHubPiece,
  ProductHubPieceExpertise,
  ProductHubSettings,
  ProductHubSettingsAudit,
  ProductHubType,
} from '../entity';
import { ProductHubAccessService } from '../service/product-hub-access.service';
import { ProductHubSettingsService } from '../service/product-hub-settings.service';
import type { CriterionInput } from '../service/product-hub-settings.rules';

type Row = Record<string, any>;

/**
 * A tiny in-memory stand-in for the TypeORM calls the service makes: equality and In() filters,
 * one-key ordering, take. Enough to prove the version and audit behaviour without Postgres; the
 * SQL constraints themselves were checked against local Postgres (CHUNK-01-NOTES.md).
 */
class FakeStore {
  tables = new Map<unknown, Row[]>();
  queries: string[] = [];

  rows(entity: unknown): Row[] {
    if (!this.tables.has(entity)) this.tables.set(entity, []);
    return this.tables.get(entity)!;
  }

  repo(entity: unknown) {
    const rows = () => this.rows(entity);
    const matches = (row: Row, where: Row = {}) =>
      Object.entries(where).every(([k, v]) =>
        v instanceof FindOperator
          ? (v.value as unknown[]).includes(row[k])
          : row[k] === v,
      );
    const pk = entity === ProductHubDecisionRow ? 'key' : 'id';
    const fill = (obj: Row) => {
      if (entity !== ProductHubSettings && obj[pk] === undefined)
        obj[pk] = randomUUID();
      obj.createdAt ??= new Date();
      obj.updatedAt = new Date();
      return obj;
    };
    return {
      create: (obj: Row) => ({ ...obj }),
      find: async (opts: Row = {}) => {
        let out = rows().filter((r) => matches(r, opts.where));
        const [key, dir] = Object.entries(opts.order ?? {})[0] ?? [];
        if (key) {
          out = [...out].sort(
            (a, b) =>
              (a[key] > b[key] ? 1 : a[key] < b[key] ? -1 : 0) *
              (dir === 'DESC' ? -1 : 1),
          );
        }
        return (opts.take ? out.slice(0, opts.take) : out).map((r) => ({
          ...r,
        }));
      },
      findOne: async (opts: Row) => {
        const row = rows().find((r) => matches(r, opts.where));
        return row ? { ...row } : null;
      },
      findOneOrFail: async (opts: Row) => ({
        ...rows().find((r) => matches(r, opts.where))!,
      }),
      count: async (opts: Row = {}) =>
        rows().filter((r) => matches(r, opts.where)).length,
      save: async (obj: Row) => {
        const existing =
          obj[pk] !== undefined && rows().find((r) => r[pk] === obj[pk]);
        if (existing) Object.assign(existing, obj, { updatedAt: new Date() });
        else rows().push(fill({ ...obj }));
        return { ...(existing || rows()[rows().length - 1]) };
      },
      insert: async (input: Row | Row[]) => {
        for (const obj of Array.isArray(input) ? input : [input]) {
          if (entity === ProductHubSettings && rows().length)
            throw new Error('duplicate');
          rows().push(fill({ ...obj }));
        }
      },
      update: async (where: Row, patch: Row) => {
        rows()
          .filter((r) => matches(r, where))
          .forEach((r) => Object.assign(r, patch));
      },
      delete: async (where: Row) => {
        this.tables.set(
          entity,
          rows().filter((r) => !matches(r, where)),
        );
      },
    };
  }

  manager() {
    return {
      getRepository: (entity: unknown) => this.repo(entity),
      query: async (sql: string, params?: unknown[]) => {
        this.queries.push(sql);
        if (sql.includes('FROM "users"')) {
          return ((params?.[0] as number[]) ?? []).map((id) => ({
            id,
            name: `User ${id}`,
          }));
        }
        return [];
      },
    };
  }
}

const crit = (over: Partial<CriterionInput> = {}): CriterionInput => ({
  label: 'Names the user group',
  check: 'Which users, not users in general.',
  answeredBy: 'idea_owner',
  evidenceRule: 'answer',
  required: true,
  ...over,
});

const EDITOR = 1;
const READER = 2;

describe('ProductHubSettingsService', () => {
  let store: FakeStore;
  let service: ProductHubSettingsService;
  let access: jest.Mocked<
    Pick<ProductHubAccessService, 'canEdit' | 'assertEdit' | 'isEligiblePerson'>
  >;
  let ids: {
    tag: string;
    piece: string;
    piece2: string;
    feature: string;
    bug: string;
  };

  const audit = () => store.rows(ProductHubSettingsAudit);

  beforeEach(async () => {
    store = new FakeStore();
    const dataSource = {
      manager: store.manager(),
      // Like Postgres: a transaction that throws leaves nothing behind.
      transaction: jest.fn(async (fn: (m: unknown) => unknown) => {
        const snapshot = new Map(
          [...store.tables].map(([k, rows]) => [
            k,
            rows.map((r) => ({ ...r })),
          ]),
        );
        try {
          return await fn(store.manager());
        } catch (error) {
          store.tables = snapshot;
          throw error;
        }
      }),
    };
    access = {
      canEdit: jest.fn(async (id: number) => id === EDITOR),
      assertEdit: jest.fn(async (id: number) => {
        if (id !== EDITOR) throw new ForbiddenException('read only');
      }),
      isEligiblePerson: jest.fn(async (id: number) => id < 100),
    };
    service = new ProductHubSettingsService(
      dataSource as never,
      access as unknown as ProductHubAccessService,
    );

    // The seed's shape, small.
    store
      .rows(ProductHubSettings)
      .push({ id: 1, ownerAssignsLeaders: false, reminderWorkingDays: 2 });
    store.rows(ProductHubDecisionRow).push(
      { key: 'assign_leader', holderKind: 'role', holderRole: 'idea_owner' },
      {
        key: 'edit_settings',
        holderKind: 'role',
        holderRole: 'product_owner',
      },
    );
    ids = {
      tag: randomUUID(),
      piece: randomUUID(),
      piece2: randomUUID(),
      feature: randomUUID(),
      bug: randomUUID(),
    };
    store
      .rows(ProductHubExpertiseTag)
      .push({ id: ids.tag, key: 'product', name: 'Product', position: 0 });
    store.rows(ProductHubPiece).push(
      {
        id: ids.piece,
        key: 'opportunity_case',
        name: 'Opportunity case',
        agent: 'idea',
        position: 0,
        ideaOwnerAnswers: true,
      },
      {
        id: ids.piece2,
        key: 'design_doc',
        name: 'Design doc',
        agent: 'design',
        position: 1,
        ideaOwnerAnswers: false,
      },
    );
    const setId = randomUUID();
    store.rows(ProductHubCriteriaSet).push({
      id: setId,
      pieceId: ids.piece,
      version: 1,
      isCurrent: true,
      createdAt: new Date(),
    });
    store.rows(ProductHubCriterion).push({
      id: randomUUID(),
      criteriaSetId: setId,
      key: 'who_it_affects',
      label: 'Names the user group',
      check: 'Which users, not users in general.',
      answeredBy: 'idea_owner',
      expertiseTagId: null,
      evidenceRule: 'answer',
      required: true,
      position: 0,
    });
    store
      .rows(ProductHubType)
      .push(
        { id: ids.feature, key: 'feature', name: 'Feature', position: 0 },
        { id: ids.bug, key: 'bug', name: 'Bug', position: 1 },
      );
    const mv = randomUUID();
    store
      .rows(ProductHubMatrixVersion)
      .push({ id: mv, version: 1, isCurrent: true, createdAt: new Date() });
    store.rows(ProductHubMatrixCell).push(
      {
        matrixVersionId: mv,
        typeId: ids.feature,
        pieceId: ids.piece,
        requirement: 'required',
      },
      {
        matrixVersionId: mv,
        typeId: ids.feature,
        pieceId: ids.piece2,
        requirement: 'required_if_ui',
      },
      {
        matrixVersionId: mv,
        typeId: ids.bug,
        pieceId: ids.piece,
        requirement: 'required',
      },
    );
  });

  describe('criteria versioning', () => {
    it('an edit makes a new version and leaves the old one unchanged', async () => {
      const before = JSON.parse(
        JSON.stringify(await service.criteriaVersion(ids.piece, 1)),
      );

      const result = await service.saveCriteria(
        ids.piece,
        {
          baseVersion: 1,
          criteria: [
            crit({ key: 'who_it_affects' }),
            crit({
              label: 'Draws the scope line',
              check: 'What is in and out.',
            }),
          ],
        },
        EDITOR,
      );

      expect(result).toEqual({ version: 2, created: true });
      const v1 = await service.criteriaVersion(ids.piece, 1);
      expect(JSON.parse(JSON.stringify(v1))).toEqual({
        ...before,
        isCurrent: false,
      });
      expect(v1.items).toHaveLength(1);
      const v2 = await service.criteriaVersion(ids.piece, 2);
      expect(v2.isCurrent).toBe(true);
      expect(v2.items.map((c) => c.key)).toEqual([
        'who_it_affects',
        'draws_the_scope_line',
      ]);
      expect(
        store.rows(ProductHubCriteriaSet).filter((s) => s.isCurrent),
      ).toHaveLength(1);
    });

    it('saving an unchanged list makes no version and no audit row', async () => {
      const result = await service.saveCriteria(
        ids.piece,
        { baseVersion: 1, criteria: [crit({ key: 'who_it_affects' })] },
        EDITOR,
      );
      expect(result).toEqual({ version: 1, created: false });
      expect(store.rows(ProductHubCriteriaSet)).toHaveLength(1);
      expect(audit()).toHaveLength(0);
    });

    it('refuses an edit started from an older version', async () => {
      await service.saveCriteria(
        ids.piece,
        {
          baseVersion: 1,
          criteria: [
            crit({ key: 'who_it_affects', required: true }),
            crit({ label: 'Other' }),
          ],
        },
        EDITOR,
      );
      await expect(
        service.saveCriteria(
          ids.piece,
          { baseVersion: 1, criteria: [crit()] },
          EDITOR,
        ),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(store.rows(ProductHubCriteriaSet)).toHaveLength(2);
    });

    it('turns a rule failure into a 400 and writes nothing', async () => {
      await expect(
        service.saveCriteria(
          ids.piece,
          { baseVersion: 1, criteria: [crit({ required: false })] },
          EDITOR,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(store.rows(ProductHubCriteriaSet)).toHaveLength(1);
      expect(audit()).toHaveLength(0);
    });
  });

  describe('matrix', () => {
    const fullGrid = (over: Record<string, string> = {}) =>
      [
        { typeId: ids.feature, pieceId: ids.piece, requirement: 'required' },
        { typeId: ids.feature, pieceId: ids.piece2, requirement: 'optional' },
        {
          typeId: ids.bug,
          pieceId: ids.piece,
          requirement: over.bug ?? 'required',
        },
        { typeId: ids.bug, pieceId: ids.piece2, requirement: 'not_used' },
      ] as never;

    it('a change makes a new matrix version and the old one is unchanged', async () => {
      const result = await service.saveMatrix(
        { baseVersion: 1, cells: fullGrid() },
        EDITOR,
      );
      expect(result).toEqual({ version: 2, created: true });
      const v1 = await service.matrixVersion(1);
      expect(v1.isCurrent).toBe(false);
      expect(v1.cells.find((c) => c.pieceId === ids.piece2)?.requirement).toBe(
        'required_if_ui',
      );
      const v2 = await service.matrixVersion(2);
      expect(v2.cells).toHaveLength(3);
      expect(audit().map((a) => [a.area, a.action, a.version])).toEqual([
        ['matrix', 'create_version', 2],
      ]);
    });

    it('refuses a type left with zero required pieces', async () => {
      await expect(
        service.saveMatrix(
          { baseVersion: 1, cells: fullGrid({ bug: 'optional' }) },
          EDITOR,
        ),
      ).rejects.toThrow('Bug needs at least one required piece');
      expect(store.rows(ProductHubMatrixVersion)).toHaveLength(1);
    });

    it('adding a type needs its required piece and makes a new matrix version', async () => {
      await expect(
        service.createType(
          {
            key: 'research',
            name: 'Research',
            baseMatrixVersion: 1,
            cells: [{ pieceId: ids.piece, requirement: 'optional' }],
          },
          EDITOR,
        ),
      ).rejects.toThrow('Research needs at least one required piece');
      const made = await service.createType(
        {
          key: 'research',
          name: 'Research',
          baseMatrixVersion: 1,
          cells: [{ pieceId: ids.piece, requirement: 'required' }],
        },
        EDITOR,
      );
      expect(made.matrixVersion).toBe(2);
      expect((await service.matrixVersion(2)).cells).toHaveLength(4);
    });
  });

  describe('pieces', () => {
    it("can't archive a piece a type still uses, or delete one a type ever used", async () => {
      await expect(
        service.updatePiece(ids.piece2, { archived: true }, EDITOR),
      ).rejects.toThrow('still used by 1 type');
      await expect(service.deletePiece(ids.piece2, EDITOR)).rejects.toThrow(
        'Archive it instead',
      );
    });

    it('archives once no type uses it, and old matrix versions still name it', async () => {
      await service.saveMatrix(
        {
          baseVersion: 1,
          cells: [
            {
              typeId: ids.feature,
              pieceId: ids.piece,
              requirement: 'required',
            },
            { typeId: ids.bug, pieceId: ids.piece, requirement: 'required' },
          ] as never,
        },
        EDITOR,
      );
      await service.updatePiece(ids.piece2, { archived: true }, EDITOR);
      expect(
        store.rows(ProductHubPiece).find((p) => p.id === ids.piece2)
          ?.archivedAt,
      ).toBeInstanceOf(Date);
      await expect(service.deletePiece(ids.piece2, EDITOR)).rejects.toThrow(
        'Archive it instead',
      );
      expect(
        (await service.matrixVersion(1)).cells.some(
          (c) => c.pieceId === ids.piece2,
        ),
      ).toBe(true);
    });

    it('a new piece starts at criteria version 1 and can be deleted while unused', async () => {
      const made = await service.createPiece(
        {
          key: 'measurement_plan',
          name: 'Measurement plan',
          agent: 'prd',
          criteria: [crit()],
          defaultExpertiseTagIds: [ids.tag],
        },
        EDITOR,
      );
      expect(made.criteriaVersion).toBe(1);
      expect(store.rows(ProductHubPieceExpertise)).toEqual([
        expect.objectContaining({
          pieceId: made.id,
          tagId: ids.tag,
          position: 0,
        }),
      ]);
      await service.deletePiece(made.id, EDITOR);
      expect(store.rows(ProductHubPiece).some((p) => p.id === made.id)).toBe(
        false,
      );
    });
  });

  describe('permissions', () => {
    it('anyone with Hub access reads, and sees whether they can edit', async () => {
      const view = await service.getAll(READER);
      expect(view.canEdit).toBe(false);
      expect(view.pieces[0].criteria).toEqual(
        expect.objectContaining({ version: 1, count: 1 }),
      );
      expect(view.matrix?.cells).toHaveLength(4);
      expect(
        view.matrix?.cells.filter((c) => c.requirement === 'not_used'),
      ).toHaveLength(1);
      expect((await service.getAll(EDITOR)).canEdit).toBe(true);
    });

    it.each([
      [
        'general',
        (s: ProductHubSettingsService) =>
          s.updateGeneral({ reminderWorkingDays: 3 }, READER),
      ],
      [
        'criteria',
        (s: ProductHubSettingsService) =>
          s.saveCriteria(
            ids.piece,
            { baseVersion: 1, criteria: [crit()] },
            READER,
          ),
      ],
      [
        'matrix',
        (s: ProductHubSettingsService) =>
          s.saveMatrix({ baseVersion: 1, cells: [] }, READER),
      ],
      [
        'decision',
        (s: ProductHubSettingsService) =>
          s.updateDecision(
            'drop_idea',
            { holder: { kind: 'role', role: 'product_owner' } },
            READER,
          ),
      ],
      [
        'tag',
        (s: ProductHubSettingsService) =>
          s.createTag({ key: 'qa', name: 'QA' }, READER),
      ],
    ])(
      'refuses a %s edit without the Settings permission, writing nothing',
      async (_, call) => {
        await expect(call(service)).rejects.toBeInstanceOf(ForbiddenException);
        expect(audit()).toHaveLength(0);
        expect(store.rows(ProductHubCriteriaSet)).toHaveLength(1);
        expect(store.rows(ProductHubMatrixVersion)).toHaveLength(1);
      },
    );
  });

  describe('audit', () => {
    it('records who changed what, in the same transaction as the edit', async () => {
      await service.updateGeneral(
        { reminderWorkingDays: 3, ownerAssignsLeaders: true },
        EDITOR,
      );
      await service.updateDecision(
        'edit_settings',
        {
          holder: { kind: 'person', userId: 5 },
          backup: { kind: 'role', role: 'product_owner' },
        },
        EDITOR,
      );
      await service.setTagPeople(
        ids.tag,
        [{ userId: 5, areas: ['Learn'] }, { userId: 6 }],
        EDITOR,
      );

      expect(audit().map((a) => [a.area, a.action, a.actorUserId])).toEqual([
        ['general', 'update', EDITOR],
        ['decision', 'update', EDITOR],
        ['people', 'set', EDITOR],
      ]);
      expect(audit()[0].detail).toEqual({
        before: {
          productOwnerUserId: null,
          ownerAssignsLeaders: false,
          reminderWorkingDays: 2,
          composerAgent: false,
          composerReportsBugs: false,
          researchWebSearch: true,
        },
        after: {
          productOwnerUserId: null,
          ownerAssignsLeaders: true,
          reminderWorkingDays: 3,
          composerAgent: false,
          composerReportsBugs: false,
          researchWebSearch: true,
        },
      });
      expect(store.rows(ProductHubSettings)[0].updatedBy).toBe(EDITOR);
      expect(
        store.queries.filter((q) => q.includes('pg_advisory_xact_lock')),
      ).toHaveLength(3);

      const listed = await service.audit();
      expect(listed[0].actor).toEqual({
        userId: EDITOR,
        name: `User ${EDITOR}`,
      });
    });

    it('refuses a person who is not an Ally admin', async () => {
      await expect(
        service.setTagPeople(ids.tag, [{ userId: 500 }], EDITOR),
      ).rejects.toThrow('must be an Ally admin');
      expect(store.rows(ProductHubPersonExpertise)).toHaveLength(0);
    });
  });

  describe('models (12-17)', () => {
    const withModels = () =>
      new ProductHubSettingsService(
        (service as unknown as { dataSource: never }).dataSource,
        access as unknown as ProductHubAccessService,
        {
          choices: async () => [
            {
              model: 'gpt-4.1-mini',
              label: 'GPT-4.1 mini',
              provider: 'openai',
            },
            {
              model: 'gemini-2.5-pro',
              label: 'Gemini 2.5 Pro',
              provider: 'gemini',
            },
          ],
        } as never,
      );

    it('saves a listed model for a role, audits it, and clears it back to the default', async () => {
      const svc = withModels();
      const view = await svc.updateModels({ drafter: 'gpt-4.1-mini' }, EDITOR);
      expect(view).toMatchObject({
        drafter: 'gpt-4.1-mini',
        critic: 'gemini-2.5-flash',
        picked: ['drafter'],
        defaults: { drafter: 'gemini-3-flash-preview' },
      });
      expect(view.choices.map((c) => c.model)).toEqual([
        'gpt-4.1-mini',
        'gemini-2.5-pro',
      ]);
      expect(store.rows(ProductHubSettings)[0].models).toEqual({
        drafter: 'gpt-4.1-mini',
      });
      expect(audit().map((a) => [a.area, a.action])).toEqual([
        ['general', 'models'],
      ]);
      expect(audit()[0].detail).toEqual({
        before: {},
        after: { drafter: 'gpt-4.1-mini' },
      });

      const cleared = await svc.updateModels({ drafter: null }, EDITOR);
      expect(cleared.drafter).toBe('gemini-3-flash-preview');
      expect(cleared.picked).toEqual([]);
    });

    it('refuses an unlisted model, a critic equal to the drafter, and a reader', async () => {
      const svc = withModels();
      await expect(
        svc.updateModels({ drafter: 'claude-sonnet-4-5' }, EDITOR),
      ).rejects.toThrow('Language Models list');
      await expect(
        svc.updateModels(
          { drafter: 'gpt-4.1-mini', critic: 'gpt-4.1-mini' },
          EDITOR,
        ),
      ).rejects.toThrow('critic must be a different model');
      await expect(
        svc.updateModels({ drafter: 'gpt-4.1-mini' }, READER),
      ).rejects.toThrow(ForbiddenException);
      expect(audit()).toHaveLength(0);
    });

    it("an unchanged save writes no audit row; getAll shows today's models", async () => {
      const svc = withModels();
      await svc.updateModels({}, EDITOR);
      expect(audit()).toHaveLength(0);
      const all = await svc.getAll(EDITOR);
      expect(all.models).toMatchObject({
        drafter: 'gemini-3-flash-preview',
        critic: 'gemini-2.5-flash',
        backup: 'gemini-2.5-flash',
        picked: [],
      });
    });
  });

  describe('decisions', () => {
    it('"product owner assigns leaders" moves the leader decision to the product owner', async () => {
      const row = store.rows(ProductHubDecisionRow)[0] as ProductHubDecisionRow;
      expect(
        service.effectiveHolder('assign_leader', row, {
          ownerAssignsLeaders: false,
        }),
      ).toEqual({
        kind: 'role',
        role: 'idea_owner',
        userId: null,
      });
      expect(
        service.effectiveHolder('assign_leader', row, {
          ownerAssignsLeaders: true,
        }).role,
      ).toBe('product_owner');
      expect(
        service.effectiveHolder('drop_idea', row, { ownerAssignsLeaders: true })
          .role,
      ).toBe('idea_owner');
    });

    it('setting who picks a leader turns the old overruling switch off (12-23)', async () => {
      const settings = store.rows(ProductHubSettings)[0];
      settings.ownerAssignsLeaders = true;
      // The row already says the idea owner: naming them again must still take effect.
      await service.updateDecision(
        'assign_leader',
        { holder: { kind: 'role', role: 'idea_owner' } },
        EDITOR,
      );
      expect(store.rows(ProductHubSettings)[0].ownerAssignsLeaders).toBe(false);
    });

    it('refuses a role the decision cannot move to, and a backup equal to the holder', async () => {
      await expect(
        service.updateDecision(
          'reassign_agent_idea',
          { holder: { kind: 'role', role: 'idea_owner' } },
          EDITOR,
        ),
      ).rejects.toThrow("can't make this decision");
      await expect(
        service.updateDecision(
          'drop_idea',
          {
            holder: { kind: 'person', userId: 5 },
            backup: { kind: 'person', userId: 5 },
          },
          EDITOR,
        ),
      ).rejects.toThrow('someone other than the holder');
    });
  });
});

describe('ProductHubSettingsService.peopleOptions', () => {
  it('lists platform-tier admins by id and name, with an email only for one with no name', async () => {
    const query = jest.fn(async () => [
      { id: '7', name: ' Zoe ', email: 'z@example.com' },
      { id: 3, name: 'Asha' },
      { id: 9, name: null },
    ]);
    const emailsOf = jest
      .spyOn(ProductHubSettingsService.prototype, 'emailsOf')
      .mockResolvedValue(new Map([[9, 'nine@example.com']]));
    const service = new ProductHubSettingsService(
      { manager: { query } } as never,
      {} as never,
    );
    const options = await service.peopleOptions();
    expect(options).toEqual([
      { userId: 3, name: 'Asha' },
      { userId: 7, name: 'Zoe' },
      { userId: 9, name: null, email: 'nine@example.com' },
    ]);
    expect(emailsOf).toHaveBeenCalledWith([9]);
    emailsOf.mockRestore();
    const [sql, params] = query.mock.calls[0] as unknown as [string, unknown[]];
    expect(sql).not.toMatch(/email|phone/i);
    expect(params).toEqual([PLATFORM_TIER_ROLES]);
  });
});
