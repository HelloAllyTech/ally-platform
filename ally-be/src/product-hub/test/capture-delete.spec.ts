import {
  ConflictException,
  ExecutionContext,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import * as fs from 'fs';
import * as path from 'path';
import { FeatureToggleGuard } from 'src/auth/guards/feature-toggle.guard';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { FeatureToggleService } from 'src/authorization/service/feature-toggle.service';
import { UserRole } from 'src/common/constants/user.constants';
import { LoggerService } from 'src/logger/logger.service';
import { deleteBlocker } from '../capture/capture.rules';
import { CaptureService } from '../capture/capture.service';
import { CaptureStore, DELETE_CASCADE_TABLES } from '../capture/capture.store';
import { ProductHubIdeasController } from '../controller/product-hub-ideas.controller';

/**
 * Chunk 10i: the owner of a Hub idea deletes it for good. The store's SQL runs against a recording
 * fake here; capture-delete.pg.spec.ts runs it against Postgres (every child row gone, the old
 * Roadmap unchanged). The migrations scan below keeps the cascade list true in CI.
 */

const OWNER = 7;
const SOMEONE_ELSE = 8;
const ID = '00000000-0000-4000-8000-000000000001';

interface IdeaFixture {
  ownerUserId: number;
  state: string;
  oldRoadmapCode: string | null;
  title: string;
}

/** A DataSource whose transaction records every statement, answering the two reads. */
function fakeDataSource(
  idea: IdeaFixture | null,
  facts = { opportunity: false, imported: false },
) {
  const sql: { text: string; inTx: boolean }[] = [];
  let inTx = false;
  const query = jest.fn(async (text: string) => {
    sql.push({ text, inTx });
    if (
      /FROM "product_hub_ideas" WHERE "id" = \$1 AND "archivedAt" IS NULL FOR UPDATE/.test(
        text,
      )
    )
      return idea ? [{ id: ID, ...idea }] : [];
    if (/EXISTS \(SELECT 1 FROM "product_hub_opportunities"/.test(text))
      return [facts];
    return [];
  });
  const ds = {
    query,
    transaction: async (cb: (m: unknown) => Promise<unknown>) => {
      inTx = true;
      try {
        return await cb({ query });
      } finally {
        inTx = false;
      }
    },
  };
  return { ds, sql };
}

function serviceOn(ds: unknown) {
  const store = new CaptureStore(ds as never);
  return new CaptureService(store, { understand: jest.fn() });
}

const deletes = (sql: { text: string }[]) =>
  sql.filter((s) => /^\s*DELETE FROM/.test(s.text));

const NOT_STARTED: IdeaFixture = {
  ownerUserId: OWNER,
  state: 'not_started',
  oldRoadmapCode: null,
  title: 'Quiz export',
};

describe('Deleting a Hub idea (chunk 10i)', () => {
  it('the owner deletes their idea in one transaction, re-checked on the locked row, and the log names who, which id and which title', async () => {
    const info = jest.fn();
    const spy = jest
      .spyOn(LoggerService, 'getInstance')
      .mockReturnValue({ info } as never);
    try {
      for (const state of ['not_started', 'in_interview', 'closed']) {
        const { ds, sql } = fakeDataSource({ ...NOT_STARTED, state });
        await serviceOn(ds).remove(OWNER, ID);
        expect(sql.every((s) => s.inTx)).toBe(true);
        expect(sql[0].text).toMatch(/FOR UPDATE/);
        expect(
          deletes(sql).map((s) => s.text.replace(/\s+/g, ' ').trim()),
        ).toEqual([
          'DELETE FROM "product_hub_criterion_evidence" WHERE "linkedIdeaId" = $1 AND "ideaId" <> $1 AND "quote" IS NULL AND "sourceRef" IS NULL',
          'DELETE FROM "product_hub_ideas" WHERE "id" = $1',
        ]);
        // Never an old Roadmap table.
        expect(sql.some((s) => /"roadmap_/.test(s.text))).toBe(false);
      }
      expect(info).toHaveBeenCalledWith(
        `[PRODUCT_HUB_IDEA] deleted: user ${OWNER} deleted idea ${ID} "Quiz export"`,
      );
    } finally {
      spy.mockRestore();
    }
  });

  it("refuses someone else's idea with 403 and deletes nothing", async () => {
    const { ds, sql } = fakeDataSource(NOT_STARTED);
    await expect(serviceOn(ds).remove(SOMEONE_ELSE, ID)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(deletes(sql)).toEqual([]);
  });

  it('refuses an Opportunity with 409: its state, or an Opportunity row behind any state', async () => {
    for (const [idea, facts] of [
      [
        { ...NOT_STARTED, state: 'opportunity' },
        { opportunity: false, imported: false },
      ],
      [
        { ...NOT_STARTED, state: 'closed' },
        { opportunity: true, imported: false },
      ],
    ] as const) {
      const { ds, sql } = fakeDataSource(idea, facts);
      const err = await serviceOn(ds)
        .remove(OWNER, ID)
        .catch((e: unknown) => e);
      expect(err).toBeInstanceOf(ConflictException);
      expect((err as Error).message).toBe(
        "This note became an Opportunity, so it can't be deleted.",
      );
      expect(deletes(sql)).toEqual([]);
    }
  });

  it('refuses an old Roadmap import with 409: its old code, or an import row', async () => {
    for (const [idea, facts] of [
      [
        { ...NOT_STARTED, oldRoadmapCode: 'OPP-0823' },
        { opportunity: false, imported: false },
      ],
      [NOT_STARTED, { opportunity: false, imported: true }],
    ] as const) {
      const { ds, sql } = fakeDataSource(idea, facts);
      const err = await serviceOn(ds)
        .remove(OWNER, ID)
        .catch((e: unknown) => e);
      expect(err).toBeInstanceOf(ConflictException);
      expect((err as Error).message).toBe(
        "This note came from the old Roadmap, so it can't be deleted.",
      );
      expect(deletes(sql)).toEqual([]);
    }
  });

  it('says 404 for an idea that is gone', async () => {
    const { ds, sql } = fakeDataSource(null);
    await expect(serviceOn(ds).remove(OWNER, ID)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(deletes(sql)).toEqual([]);
  });

  it("the idea page's canDelete follows the same rule", () => {
    const none = { opportunity: false, imported: false };
    expect(deleteBlocker(NOT_STARTED, none, OWNER)).toBeNull();
    expect(deleteBlocker(NOT_STARTED, none, SOMEONE_ELSE)).toBe('not_owner');
    expect(
      deleteBlocker(NOT_STARTED, { ...none, opportunity: true }, OWNER),
    ).toBe('opportunity');
    expect(deleteBlocker(NOT_STARTED, { ...none, imported: true }, OWNER)).toBe(
      'imported',
    );
  });

  it('every FK to an idea, its pieces, runs or questions cascades, except the one the store handles; and the cascade list names every table', () => {
    const dir = path.join(__dirname, '..', '..', 'database', 'migrations');
    const parents = new Set([
      'product_hub_ideas',
      'product_hub_idea_pieces',
      'product_hub_interview_runs',
      'product_hub_interview_questions',
    ]);
    const refs: {
      table: string;
      column: string;
      parent: string;
      onDelete: string;
    }[] = [];
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.ts'))) {
      const src = fs.readFileSync(path.join(dir, f), 'utf8');
      const up = src.split(/public async down/)[0];
      // One statement per queryRunner.query call.
      for (const stmt of up.split(/queryRunner\.query\(/)) {
        const table =
          /(?:CREATE TABLE(?: IF NOT EXISTS)?|ALTER TABLE)\s+"([a-z_]+)"/.exec(
            stmt,
          )?.[1];
        if (!table) continue;
        const re =
          /"(\w+)"\s+(?:uuid|int|integer)[^,]*?REFERENCES\s+"([a-z_]+)"\("id"\)\s+ON DELETE (CASCADE|SET NULL|RESTRICT)|FOREIGN KEY \("(\w+)"\)\s+REFERENCES\s+"([a-z_]+)"\("id"\)\s+ON DELETE (CASCADE|SET NULL|RESTRICT)/g;
        for (const m of stmt.matchAll(re)) {
          const parent = m[2] ?? m[5];
          if (!parents.has(parent)) continue;
          refs.push({
            table,
            column: m[1] ?? m[4],
            parent,
            onDelete: m[3] ?? m[6],
          });
        }
      }
    }
    expect(refs.length).toBeGreaterThan(20);
    // No RESTRICT would block a delete.
    expect(refs.filter((r) => r.onDelete === 'RESTRICT')).toEqual([]);
    // SET NULL only where the row also cascades from the idea itself, or the store handles it.
    const cascadesFromIdea = new Set(
      refs
        .filter(
          (r) => r.parent === 'product_hub_ideas' && r.onDelete === 'CASCADE',
        )
        .map((r) => r.table),
    );
    const setNull = refs.filter((r) => r.onDelete === 'SET NULL');
    expect(
      setNull
        .filter(
          (r) =>
            !(
              r.parent !== 'product_hub_ideas' && cascadesFromIdea.has(r.table)
            ),
        )
        .map((r) => `${r.table}.${r.column}`)
        .sort(),
    ).toEqual(['product_hub_criterion_evidence.linkedIdeaId']);
    // The cascade list: every table that cascades, but an Opportunity's and an import's rows,
    // which never exist on a deletable idea.
    const cascading = new Set(
      refs.filter((r) => r.onDelete === 'CASCADE').map((r) => r.table),
    );
    cascading.delete('product_hub_opportunities');
    cascading.delete('product_hub_old_roadmap_imports');
    expect([...cascading].sort()).toEqual([...DELETE_CASCADE_TABLES].sort());
  });

  it('refuses DELETE /product-hub/ideas/:id with the toggle off, and opens it with PRODUCT_HUB', async () => {
    const guardFor = (rows: Record<string, boolean>) =>
      new FeatureToggleGuard(
        new Reflector(),
        new FeatureToggleService(
          {
            findByUserId: jest.fn(async () =>
              Object.entries(rows).map(([featureKey, enabled]) => ({
                featureKey,
                enabled,
              })),
            ),
          } as never,
          {
            get: jest.fn(async () => null),
            set: jest.fn(async () => undefined),
          } as never,
          { isRestricted: jest.fn(async () => false) } as never,
          {
            getUserRoles: jest.fn(async () => [UserRole.PLATFORM_ADMIN]),
          } as never,
        ),
        { isEnabledForTenant: jest.fn(async () => false) } as never,
        {} as never,
        { getUserPermissions: jest.fn(async () => []) } as never,
      );
    const context = {
      getHandler: () => ProductHubIdeasController.prototype.remove,
      getClass: () => ProductHubIdeasController,
      switchToHttp: () => ({
        getRequest: () => ({ user: { id: OWNER, tenantId: 'tenant-1' } }),
      }),
    } as unknown as ExecutionContext;
    await expect(
      guardFor({ [FeatureToggleKey.PRODUCT_HUB]: false }).canActivate(context),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(guardFor({}).canActivate(context)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(
      guardFor({ [FeatureToggleKey.PRODUCT_HUB]: true }).canActivate(context),
    ).resolves.toBe(true);
  });
});
