import { DataSource } from 'typeorm';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
  resetTables,
} from '../../whatsapp/shared-store/test/shared-store.pg';
import { FX2_DEPLOY_NOTE, seatsFx2Deploy } from '../backfill/seats-fx2-deploy';
import { BillingAuditService } from '../service/billing-audit.service';
import { PlanService } from '../service/plan.service';
import { BILLING_ENTITIES } from './billing-entities';

/** FX2 D1 at deploy (Stop 3, answer 1): nobody who could chat yesterday is turned away today. */
describePg('Billing: the FX2 seat deploy (Postgres)', () => {
  let dataSource: DataSource;
  let plans: PlanService;
  let creator: number;

  beforeAll(async () => {
    dataSource = await openTestDataSource(BILLING_ENTITIES);
    plans = new PlanService(dataSource, new BillingAuditService(dataSource), {
      fire: async () => true,
    } as never);
  });
  afterAll(() => closeTestDataSource(dataSource));

  beforeEach(async () => {
    await resetTables(dataSource);
    await dataSource.query(
      `TRUNCATE seats, subscriptions, usage_counters, usage_counter_hits, billing_audit CASCADE`,
    );
    await dataSource.query(`DELETE FROM users WHERE email LIKE 'fx2-%'`);
    await dataSource.query(`DELETE FROM tenants WHERE code LIKE 'fx2-%'`);
    const [tenant] = await dataSource.query(
      `INSERT INTO tenants (name, code) SELECT 'FX2 org ' || x, 'fx2-' || x FROM (SELECT floor(random()*1e9)::text AS x) r RETURNING id`,
    );
    [{ id: creator }] = await dataSource.query(
      `INSERT INTO users (email, name, username, status, tenant_id) VALUES ('fx2-owner@test.local', 'Asha', 'fx2-owner', 'ACTIVE', $1) RETURNING id`,
      [tenant.id],
    );
    // A creator: they've started an assistant (a draft is never touched).
    await dataSource.query(
      `INSERT INTO chatbots (name, created_by, status) VALUES ('Draft', $1, 'draft')`,
      [creator],
    );
    await plans.setPlan(creator, { planKey: 'pro', note: 'Start' }, 9);
  });

  const liveBot = async (status = 'live') => {
    const [row] = await dataSource.query(
      `INSERT INTO chatbots (name, created_by, status) VALUES ('Sunrise', $1, $2) RETURNING id`,
      [creator, status],
    );
    await dataSource.query(
      `INSERT INTO chatbot_members (chatbot_id, user_id, role) VALUES ($1, $2, 'owner')`,
      [row.id, creator],
    );
    return row.id as string;
  };
  const list = async (chatbotId: string, ...emails: string[]) => {
    for (const email of emails) {
      await dataSource.query(
        `INSERT INTO chatbot_audience (chatbot_id, kind, value) VALUES ($1, 'email', $2)`,
        [chatbotId, email],
      );
    }
  };
  const holders = async (chatbotId: string) =>
    (await plans.seatsOf(chatbotId))
      .map((s) => s.assigneeEmail)
      .filter(Boolean)
      .sort();

  it('a live assistant published with no seats: the dry run lists it and writes nothing', async () => {
    const id = await liveBot();
    await list(id, 'a@x.test', 'b@x.test');
    const [line] = await seatsFx2Deploy(dataSource, { dryRun: true });
    const { plan } = await plans.planOf(creator);
    expect(line).toMatchObject({
      chatbotId: id,
      assistant: 'Sunrise',
      creator: 'fx2-owner@test.local',
      seatsBefore: 0,
      includedAdded: plan.includedSeats,
      extraAdded: 0,
      seatsAfter: plan.includedSeats,
    });
    expect(line.seated).toEqual([
      'fx2-owner@test.local',
      'a@x.test',
      'b@x.test',
    ]);
    expect(await plans.seatsOf(id)).toHaveLength(0);
  });

  it('more people than seats: extra seats noted "FX2 deploy", each person seated, and a second run adds nothing', async () => {
    const id = await liveBot();
    const { plan } = await plans.planOf(creator);
    const emails = Array.from(
      { length: plan.includedSeats + 2 },
      (_, i) => `p${i}@x.test`,
    );
    await list(id, ...emails);
    const [dry] = await seatsFx2Deploy(dataSource, { dryRun: true });
    // The owner and every listed person: the included seats, then 3 extra.
    expect(dry.extraAdded).toBe(3);

    const [done] = await seatsFx2Deploy(dataSource, { dryRun: false });
    expect(done).toMatchObject({ extraAdded: 3 });
    expect(await holders(id)).toEqual(
      ['fx2-owner@test.local', ...emails].sort(),
    );
    const extras = (await plans.seatsOf(id)).filter((s) => s.kind === 'extra');
    expect(extras).toHaveLength(3);
    expect(extras.every((s) => s.note === FX2_DEPLOY_NOTE)).toBe(true);

    expect(await seatsFx2Deploy(dataSource, { dryRun: false })).toEqual([]);
    expect(await plans.seatsOf(id)).toHaveLength(plan.includedSeats + 3);
  });

  it('frees the seat of someone no longer on it before adding any (R2)', async () => {
    const id = await liveBot();
    await list(id, 'stays@x.test', 'gone@x.test');
    await plans.ensureIncludedSeats(id);
    await dataSource.query(
      `DELETE FROM chatbot_audience WHERE chatbot_id = $1 AND value = 'gone@x.test'`,
      [id],
    );
    await list(id, 'new@x.test');
    const [line] = await seatsFx2Deploy(dataSource, { dryRun: false });
    expect(line.released).toEqual(['gone@x.test']);
    expect(line.extraAdded).toBe(0);
    expect(await holders(id)).toEqual(
      ['fx2-owner@test.local', 'new@x.test', 'stays@x.test'].sort(),
    );
  });

  it('leaves drafts, and plans that need no seats, alone', async () => {
    const draft = await liveBot('draft');
    await list(draft, 'a@x.test');
    await plans.setPlan(creator, { planKey: 'internal', note: 'Ally' }, 9);
    const live = await liveBot();
    await list(live, 'b@x.test');
    expect(await seatsFx2Deploy(dataSource, { dryRun: false })).toEqual([]);
  });
});
