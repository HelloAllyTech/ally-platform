import 'reflect-metadata';
import { ForbiddenException } from '@nestjs/common';
import { DataSource, type QueryRunner } from 'typeorm';
import { AddProductHubSettingsAccess1996630000000 } from '../../database/migrations/1996630000000-AddProductHubSettingsAccess';
import { AddProductHubRoles1996620000000 } from 'src/database/migrations/1996620000000-AddProductHubRoles';
import { HubRolesService } from '../roles/hub-roles.service';
import { loadHubJobs } from '../roles/hub-roles.store';

/**
 * 12-25, against real Postgres: carrying today's settings over to roles, and every edit the People
 * page makes. All of it in one transaction that is rolled back. Runs only when
 * `PRODUCT_HUB_TEST_DB` names a migrated database; skipped in CI.
 */
const URL = process.env.PRODUCT_HUB_TEST_DB;
const describePg = URL ? describe : describe.skip;

describePg('Settings › People, in Postgres (12-25)', () => {
  let ds: DataSource;
  let qr: QueryRunner;
  let service: HubRolesService;
  let ids: number[];
  let editor: number;

  beforeAll(async () => {
    ds = new DataSource({ type: 'postgres', url: URL });
    await ds.initialize();
    qr = ds.createQueryRunner();
    await qr.startTransaction();
    ids = (
      await qr.query(`SELECT "id" FROM "users" ORDER BY "id" LIMIT 5`)
    ).map((r: { id: number }) => Number(r.id));
    editor = ids[0];
    const m = new AddProductHubRoles1996620000000();
    const access = new AddProductHubSettingsAccess1996630000000();
    await access.down(qr);
    await m.down(qr);
    await qr.query(
      `UPDATE "product_hub_settings" SET "productOwnerUserId" = $1,
         "decisionOwnerUserIds" = ARRAY[$2, $1]::int[], "buildWatcherUserIds" = ARRAY[$3]::int[],
         "ownerAssignsLeaders" = false WHERE "id" = 1`,
      [ids[1], ids[0], ids[2]],
    );
    await qr.query(`DELETE FROM "product_hub_person_expertise"`);
    await qr.query(
      `INSERT INTO "product_hub_person_expertise" ("tagId", "userId", "position")
       SELECT "id", $1, 0 FROM "product_hub_expertise_tags"
        WHERE "archivedAt" IS NULL ORDER BY "position" LIMIT 1`,
      [ids[3]],
    );
    await m.up(qr);
    await m.up(qr);
    // Someone who edits Settings today and isn't a product owner, and one the Hub is off for.
    await qr.query(
      `DELETE FROM "admin_feature_toggles" WHERE "featureKey" IN ('product_hub', 'product_hub_settings')`,
    );
    await qr.query(
      `INSERT INTO "admin_feature_toggles" ("userId", "featureKey", "enabled")
       VALUES ($1, 'product_hub', true), ($1, 'product_hub_settings', true),
              ($2, 'product_hub_settings', true), ($3, 'product_hub', true)`,
      [ids[2], ids[3], ids[4]],
    );
    await access.up(qr);
    await access.up(qr);
    service = new HubRolesService(
      qr.manager as unknown as DataSource,
      {
        people: async () => ids.slice(0, 4).map((id) => ({ id })),
        peopleIds: async () => new Set(ids.slice(0, 4)),
        assertSettings: async (u: number) => {
          if (u !== editor) throw new ForbiddenException();
        },
      } as never,
      { listEnabledHolderIds: async () => [ids[0], ids[1]] } as never,
    );
  }, 60_000);

  afterAll(async () => {
    await qr.rollbackTransaction();
    await qr.release();
    await ds.destroy();
  });

  const settings = async () =>
    (
      await qr.query(
        `SELECT "productOwnerUserId" AS po, "decisionOwnerUserIds" AS owners,
                "buildWatcherUserIds" AS watchers FROM "product_hub_settings" WHERE "id" = 1`,
      )
    )[0];
  const job = async (key: string) =>
    (await service.view(editor)).jobs.find((j) => j.key === key)!;
  const roleId = async (name: string) =>
    (await service.view(editor)).roles.find((r) => r.name === name)!.id;

  it("carries today's people over: the product owner first, a tag with people as a role", async () => {
    const v = await service.view(editor);
    expect(v.roles[0]).toMatchObject({
      name: 'Product owner',
      userIds: [ids[1], ids[0]],
    });
    expect(v.roles).toHaveLength(2);
    expect(v.roles[1].userIds).toEqual([ids[3]]);
    expect(v.jobs).toHaveLength(11);
    const jobs = await loadHubJobs(qr);
    for (const j of v.jobs) expect(jobs.covered(j.key)).toBe(true);
    expect(jobs.ids('told_build')).toEqual([ids[2]]);
    expect(v.people.find((p) => p.userId === ids[2])).toMatchObject({
      hubOn: false,
    });
  });

  it('adds a role with its jobs, after whoever does them already', async () => {
    await service.createRole(
      {
        name: ' Test   crew ',
        userIds: [ids[2], ids[3]],
        jobs: ['answers_prd', 'told_build', 'decide_opportunity'],
      },
      editor,
    );
    const id = await roleId('Test crew');
    expect((await job('answers_prd')).holders.slice(-1)).toEqual([
      { kind: 'role', roleId: id },
    ]);
    expect(await settings()).toEqual({
      po: ids[1],
      owners: [ids[1], ids[0], ids[2], ids[3]],
      watchers: [ids[2], ids[3]],
    });
    await expect(
      service.createRole({ name: 'test crew', userIds: [] }, editor),
    ).rejects.toThrow('already a role');
    await expect(
      service.createRole({ name: 'X', userIds: [ids[4]] }, editor),
    ).rejects.toThrow('Only platform admins');
    await expect(
      service.createRole({ name: 'X', userIds: [] }, ids[1]),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('sets who does a job: in order, fixed ones kept, never nobody', async () => {
    const crew = await roleId('Test crew');
    await service.setJob(
      'answers_prd',
      [
        { kind: 'person', userId: ids[0] },
        { kind: 'role', roleId: crew },
        { kind: 'person', userId: ids[0] },
      ],
      editor,
    );
    expect((await job('answers_prd')).holders).toEqual([
      { kind: 'person', userId: ids[0] },
      { kind: 'role', roleId: crew },
    ]);
    await service.setJob('told_build', [], editor);
    expect((await job('told_build')).holders).toEqual([
      { kind: 'auto', auto: 'idea_owner' },
      { kind: 'auto', auto: 'opportunity_leader' },
    ]);
    await expect(service.setJob('answers_prd', [], editor)).rejects.toThrow(
      'Someone has to do this',
    );
    await expect(
      service.setJob(
        'pick_leader',
        [{ kind: 'auto', auto: 'opportunity_leader' }],
        editor,
      ),
    ).rejects.toThrow('may not have a leader yet');
    await expect(
      service.setJob(
        'decide_opportunity',
        [{ kind: 'auto', auto: 'idea_owner' }],
        editor,
      ),
    ).rejects.toThrow("can't fill that in");
  });

  it('a role that does a job alone needs someone to take over before it empties or goes', async () => {
    const crew = await roleId('Test crew');
    const po = await roleId('Product owner');
    await service.setJob(
      'answers_prd',
      [{ kind: 'role', roleId: crew }],
      editor,
    );
    await expect(
      service.updateRole(crew, { name: 'Test crew', userIds: [] }, editor),
    ).rejects.toThrow('Choose who takes over first');
    await expect(service.deleteRole(crew, [], editor)).rejects.toThrow(
      'Choose who takes over first',
    );
    await expect(
      service.deleteRole(
        crew,
        [{ job: 'answers_prd', holder: { kind: 'role', roleId: crew } }],
        editor,
      ),
    ).rejects.toThrow();
    await service.updateRole(
      crew,
      {
        name: 'Crew',
        userIds: [],
        takeovers: [
          { job: 'answers_prd', holder: { kind: 'person', userId: ids[0] } },
        ],
      },
      editor,
    );
    expect((await job('answers_prd')).holders).toEqual([
      { kind: 'role', roleId: crew },
      { kind: 'person', userId: ids[0] },
    ]);
    await service.deleteRole(crew, [], editor);
    expect((await job('answers_prd')).holders).toEqual([
      { kind: 'person', userId: ids[0] },
    ]);
    // The product owner role does several jobs alone.
    await expect(service.deleteRole(po, [], editor)).rejects.toThrow(
      'Choose who takes over first',
    );
    expect((await settings()).owners).toEqual([ids[1], ids[0]]);
  });

  it('whoever can edit Settings today looks after Settings, once', async () => {
    const po = await roleId('Product owner');
    expect((await job('look_after_settings')).holders).toEqual([
      { kind: 'role', roleId: po },
      { kind: 'person', userId: ids[2] },
    ]);
  });

  it('Settings always keeps someone who can open the Hub', async () => {
    await expect(
      service.setJob(
        'look_after_settings',
        [{ kind: 'person', userId: ids[3] }],
        editor,
      ),
    ).rejects.toThrow('has to look after Settings');
    await service.setJob(
      'look_after_settings',
      [{ kind: 'person', userId: ids[0] }],
      editor,
    );
  });

  it('records each edit', async () => {
    const rows = await qr.query(
      `SELECT "action" FROM "product_hub_settings_audit" WHERE "area" = 'people'
          AND "action" IN ('role_create', 'role_update', 'role_delete', 'job_update')
          -- This run only: now() is when its transaction started.
          AND "createdAt" >= now()`,
    );
    expect(rows).toHaveLength(7);
  });
});
