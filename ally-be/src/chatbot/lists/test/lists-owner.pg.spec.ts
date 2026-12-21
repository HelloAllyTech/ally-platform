import { listToolDefinitions } from '../../agent-tools/list-tools';
import { installAbilities } from '../list-purpose';
import { listsNamedBy } from '../../sentences/rules-naming';
import { DataSource } from 'typeorm';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
  resetTables,
  seedChatbot,
} from 'src/whatsapp/shared-store/test/shared-store.pg';
import { ListConstraintKind } from '../../enum/list.enum';
import { ListDefinitionsService } from '../list-definitions.service';
import { LIST_ENTITIES } from '../list-entities';
import { ListOwnerService } from '../list-owner.service';
import { ListRecordsService } from '../list-records.service';
import { ListRefusal, ListRefusalException } from '../list-refusals';
import { seedLists } from '../list-seed';
import type { ListActor } from '../list-types';
import { READY_MADE } from '../ready-made-lists';

const OWNER: ListActor = { kind: 'user', userId: 1 };
const AGENT: ListActor = { kind: 'agent', runId: 'run-5b' };

async function refusal(work: Promise<unknown>): Promise<ListRefusal> {
  try {
    await work;
  } catch (err) {
    if (err instanceof ListRefusalException) return err.refusal;
    throw err;
  }
  throw new Error('expected a refusal');
}

/**
 * The owner's Lists section on real Postgres (chunk 5b): ready-made lists, the assistant's
 * switches, Repeat weekly until, `in_use` on delete, search, people and "Created by".
 */
describePg('Lists, the owner’s section (Postgres)', () => {
  let ds: DataSource;
  let definitions: ListDefinitionsService;
  let records: ListRecordsService;
  let owner: ListOwnerService;
  let bot: string;

  /** The settings service as the lists see it: the bot's hand-over zone, if it set one. */
  const settings = {
    getForChatbot: async (chatbot: { settings?: Record<string, unknown> }) =>
      chatbot.settings ?? {},
  };
  const chatbot = async (id = bot) => {
    const [row] = await ds.query(
      `SELECT id, settings, safety_pack AS "safetyPack" FROM chatbots WHERE id = $1`,
      [id],
    );
    return row;
  };
  const abilities = async (id = bot) =>
    (await chatbot(id)).settings?.abilities ?? {};

  beforeAll(async () => {
    ds = await openTestDataSource(LIST_ENTITIES);
    definitions = new ListDefinitionsService(ds);
    records = new ListRecordsService(ds);
    owner = new ListOwnerService(ds, definitions, records, settings as never);
  });
  afterAll(async () => closeTestDataSource(ds));
  beforeEach(async () => {
    await resetTables(ds);
    bot = await seedChatbot(ds, 'A');
  });

  describe('ready-made lists', () => {
    it.each(READY_MADE.map((item) => [item.name]))(
      // FX20 D1 (T20-6): Add and Change follow what the list is for (`installAbilities`), no
      // longer always Never.
      '%s installs with its rules and no entries, its abilities matching its purpose',
      async (name) => {
        const item = READY_MADE.find((i) => i.name === name)!;
        const { lists } = await owner.install(await chatbot(), name);
        expect(lists.map((l) => l.key)).toEqual(item.lists.map((l) => l.key));
        for (const [i, list] of lists.entries()) {
          expect(list.rules).toHaveLength(item.lists[i].rules?.length ?? 0);
          expect(list.record_count).toBe(0);
          const want = installAbilities([item.lists[i]]);
          expect(list.abilities.create).toBe(want[`create_${list.key}`]);
          expect(list.abilities.update).toBe(want[`update_${list.key}`]);
          expect(list.abilities.find).toBe(want[`find_${list.key}`]);
          expect(list.time_zone).toBe('Asia/Kolkata');
          // FX20 D8 guard: what the screen says is what the bot gets. The tools come from the
          // list's own switches, the screen from the bot's; an install must set both.
          const offered = listToolDefinitions(list).map((t) => t.kind);
          expect(offered.includes('create')).toBe(
            list.abilities.create === 'do_it',
          );
          expect(offered.includes('find')).toBe(
            list.abilities.find === 'do_it',
          );
        }
        const stored = await abilities();
        const want = installAbilities(item.lists);
        for (const list of item.lists) {
          expect(stored[`create_${list.key}`]).toBe(want[`create_${list.key}`]);
          expect(stored[`update_${list.key}`]).toBe(want[`update_${list.key}`]);
        }
      },
    );

    it('refuses a second install, and installs a pair all or nothing', async () => {
      await owner.install(await chatbot(), 'appointments');
      expect(
        await refusal(owner.install(await chatbot(), 'appointments')),
      ).toMatchObject({ code: 'invalid_value', field: 'key' });

      // Classes already there: Bookings needs it, and nothing of the pair is added.
      await definitions.createList(bot, { key: 'classes', name: 'Classes' });
      expect(
        await refusal(owner.install(await chatbot(), 'classes')),
      ).toMatchObject({ code: 'invalid_value' });
      const keys = (await definitions.listLists(bot)).map((l) => l.key);
      expect(keys).not.toContain('bookings');
    });

    it('rolls back the first list when a later step fails', async () => {
      const failing = new ListOwnerService(
        ds,
        {
          createList: definitions.createList.bind(definitions),
          getListIn: definitions.getListIn.bind(definitions),
          addRule: async () => {
            throw new Error('boom');
          },
        } as never,
        records,
        settings as never,
      );
      await expect(
        failing.install(await chatbot(), 'appointments'),
      ).rejects.toThrow('boom');
      expect(await definitions.listLists(bot)).toEqual([]);
    });

    it('installs the owner’s own options, and on a health pack keeps symptoms out', async () => {
      await ds.query(
        `UPDATE chatbots SET safety_pack = 'medical' WHERE id = $1`,
        [bot],
      );
      const { lists } = await owner.install(await chatbot(), 'appointments', {
        appointments: { service: ['Haircut', 'Colour'] },
      });
      const service = lists[1].fields.find((f) => f.key === 'service')!;
      expect(service.options).toEqual({ values: ['Haircut', 'Colour'] });
      const { lists: callbacks } = await owner.install(
        await chatbot(),
        'callback_requests',
      );
      const reason = callbacks[0].fields.find((f) => f.key === 'reason')!;
      expect(reason.privacy).toMatchObject({ never_store: true });
      expect(reason.required).toBe(false);
    });

    it('Appointments installs with examples that fit the business (Q3d; prod 18 Nov)', async () => {
      const draft = async (industry: string, name: string, about = '') => {
        await ds.query(`DELETE FROM bot_drafts WHERE chatbot_id = $1`, [bot]);
        await ds.query(
          `INSERT INTO bot_drafts (owner_user_id, industry, draft_config, learned, chatbot_id)
           VALUES (1, $1, $2, $3, $4)`,
          [
            industry,
            JSON.stringify({ name }),
            JSON.stringify({
              facts: about ? [{ section: 'about', text: about }] : [],
              dropped: 0,
            }),
            bot,
          ],
        );
      };
      const services = async () => {
        const { lists } = await owner.install(await chatbot(), 'appointments');
        const list = lists.find((l) => l.key === 'appointments')!;
        await ds.query(`DELETE FROM collections WHERE chatbot_id = $1`, [bot]);
        return list.fields.find((f) => f.key === 'service')!.options.values;
      };

      await draft('gp_clinic', 'Centre for Sight', 'An eye hospital in Delhi.');
      expect(await owner.businessKindOf(await chatbot())).toBe('eye');
      expect(await services()).toEqual([
        'Eye check-up',
        'LASIK consultation',
        'Cataract consultation',
      ]);
      const { groups } = owner.catalogue('eye');
      expect(groups[0].items[0].needs_options[0].examples).toEqual([
        'Eye check-up',
        'LASIK consultation',
        'Cataract consultation',
      ]);

      await draft('wellness', 'Looks Salon');
      expect(await services()).toEqual(['Haircut', 'Hair colour', 'Facial']);

      await draft('other', 'BHIVE Workspace');
      expect(await services()).toEqual([
        'Space tour',
        'Meeting room',
        'Day pass',
      ]);

      await ds.query(`DELETE FROM bot_drafts WHERE chatbot_id = $1`, [bot]);
      expect(await services()).toEqual([
        'Consultation',
        'Follow-up',
        'Something else',
      ]);

      // The owner's own choices still win.
      const { lists } = await owner.install(await chatbot(), 'appointments', {
        appointments: { service: ['Root canal'] },
      });
      expect(
        lists
          .find((l) => l.key === 'appointments')!
          .fields.find((f) => f.key === 'service')!.options.values,
      ).toEqual(['Root canal']);
    });

    it('lists the catalogue grouped, with the options to fill in', () => {
      const { groups } = owner.catalogue();
      expect(groups.flatMap((g) => g.items)).toHaveLength(15);
      const appointments = groups[0].items[0];
      expect(appointments).toMatchObject({
        name: 'appointments',
        title: 'Appointments',
        needs_options: [
          {
            list: 'appointments',
            field: 'service',
            label: 'Service',
            // Neutral in the catalogue, never therapy services (Q3-fast).
            examples: ['Consultation', 'Follow-up', 'Something else'],
          },
        ],
      });
    });
  });

  describe('the assistant’s switches', () => {
    beforeEach(async () => {
      await owner.install(await chatbot(), 'appointments');
      await ds.query(
        `UPDATE chatbots SET settings = jsonb_set(settings, '{abilities}', (settings->'abilities') || '{"hand_over":"never","find_other":"do_it"}') WHERE id = $1`,
        [bot],
      );
    });

    it('sets only this list’s keys and its agent switches', async () => {
      const view = await owner.setAbilities(bot, 'appointments', {
        create: 'do_it',
      });
      // FX20 D1: Change comes from the install, which follows what the list is for (a list the bot
      // fills gets Change too); only Add was set here.
      expect(view.abilities).toEqual({
        find: 'do_it',
        create: 'do_it',
        update: 'do_it',
      });
      expect(view.agent_read).toBe(true);
      expect(view.agent_write).toBe(true);
      const stored = await abilities();
      expect(stored).toMatchObject({
        create_appointments: 'do_it',
        update_appointments: 'do_it',
        hand_over: 'never',
        find_other: 'do_it',
      });

      // Every switch off (Change too, which the install turned on): the agent switches go off.
      const off = await owner.setAbilities(bot, 'appointments', {
        create: 'never',
        find: 'never',
        update: 'never',
      });
      expect(off.agent_read).toBe(false);
      expect(off.agent_write).toBe(false);
      expect((await abilities()).hand_over).toBe('never');
    });

    it('stores the owner’s line for the list, trimmed to 300 characters; blank removes it (Q3-fast 2b)', async () => {
      const line = async () =>
        (
          await ds.query(
            `SELECT settings->>'instruction' AS line FROM collections WHERE chatbot_id = $1 AND key = 'appointments'`,
            [bot],
          )
        )[0].line;
      await owner.setAbilities(
        bot,
        'appointments',
        {},
        `  Ask for the pet's name. ${'x'.repeat(400)}`,
      );
      expect(await line()).toHaveLength(300);
      expect((await line()).startsWith("Ask for the pet's name.")).toBe(true);
      // Leaving it out keeps it; an empty line removes it.
      await owner.setAbilities(bot, 'appointments', { create: 'do_it' });
      expect(await line()).toHaveLength(300);
      await owner.setAbilities(bot, 'appointments', {}, '   ');
      expect(await line()).toBeNull();
    });

    it('refuses Add on a list with nothing the assistant may fill in', async () => {
      expect(
        await refusal(owner.setAbilities(bot, 'slots', { create: 'do_it' })),
      ).toMatchObject({ code: 'invalid_value' });
      expect(
        await refusal(owner.setAbilities(bot, 'nothing', { find: 'never' })),
      ).toMatchObject({ code: 'not_found' });
    });
  });

  it('deletes a list another links to only with them, in one go; Undo brings both back', async () => {
    await owner.install(await chatbot(), 'appointments');
    const refused = await refusal(definitions.deleteList(bot, 'slots'));
    expect(refused).toMatchObject({
      code: 'in_use',
      message:
        'Appointments links to this list. Delete Appointments first, or remove that detail.',
    });
    const deleted = await definitions.deleteList(bot, 'slots', {
      withLinked: true,
    });
    expect(deleted.deleted_at).toBeTruthy();
    expect(deleted.also_deleted.map((l) => l.key)).toEqual(['appointments']);
    expect(
      (await definitions.listLists(bot)).filter((l) => !l.deleted_at),
    ).toEqual([]);

    await definitions.restoreList(bot, deleted.id);
    await definitions.restoreList(bot, deleted.also_deleted[0].id);
    expect(
      (await definitions.listLists(bot))
        .filter((l) => !l.deleted_at)
        .map((l) => l.key)
        .sort(),
    ).toEqual(['appointments', 'slots']);
  });

  it('deletes a list nothing links to straight away', async () => {
    await owner.install(await chatbot(), 'appointments');
    const deleted = await definitions.deleteList(bot, 'appointments');
    expect(deleted.also_deleted).toEqual([]);
  });

  // FX20 D5 guard (T20-6): deleting a list leaves no rule pointing to it; restoring brings them back.
  it('deleting a list removes every rule that names it, and a restore brings them back', async () => {
    await owner.install(await chatbot(), 'appointments');
    const rule = (key: string, scope: object, definition: object) =>
      ds.query(
        `INSERT INTO assistant_sentences (chatbot_id, key, scope, definition, hard, "on", position, mode)
         VALUES ($1, $2, $3, $4, false, true, 0, 'live')`,
        [bot, key, JSON.stringify(scope), JSON.stringify(definition)],
      );
    await rule('scoped', { list: 'appointments' }, { when: { id: 'always' } });
    await rule(
      'named',
      { bot: true },
      { when: { id: 'row_added', settings: { list: 'appointments' } } },
    );
    await rule('other', { bot: true }, { when: { id: 'always' } });
    const live = async () =>
      (await ds.query(
        `SELECT key, scope, definition FROM assistant_sentences
            WHERE chatbot_id = $1 AND deleted_at IS NULL ORDER BY key`,
        [bot],
      )) as { key: string; scope: never; definition: never }[];

    const deleted = await definitions.deleteList(bot, 'appointments');
    const left = await live();
    expect(left.map((r) => r.key)).toEqual(['other']);
    expect(
      left.flatMap((r) => listsNamedBy(r)).filter((k) => k === 'appointments'),
    ).toEqual([]);

    await definitions.restoreList(bot, deleted.id);
    expect((await live()).map((r) => r.key)).toEqual([
      'named',
      'other',
      'scoped',
    ]);
  });

  describe('Repeat weekly until', () => {
    const NOW = new Date('2026-11-14T06:00:00Z'); // Saturday, 11:30 in India
    const week = {
      field: 'starts_at',
      days: [1, 2, 3, 4, 5],
      start: '10:00',
      end: '17:00',
      every_minutes: 60,
      from: '2026-11-16',
      until: '2026-11-20',
    };

    beforeEach(async () => {
      await owner.install(await chatbot(), 'appointments');
    });

    it('counts first, then adds them; times already there are skipped', async () => {
      const dry = await owner.repeat(
        await chatbot(),
        'slots',
        OWNER,
        { ...week, dry_run: true },
        NOW,
      );
      expect(dry).toEqual({
        count: 35,
        skipped: 0,
        first: [
          'Mon 16 Nov 2026, 10:00',
          'Mon 16 Nov 2026, 11:00',
          'Mon 16 Nov 2026, 12:00',
          'Mon 16 Nov 2026, 13:00',
          'Mon 16 Nov 2026, 14:00',
        ],
        dry_run: true,
      });
      expect(
        (await records.query(bot, 'slots', OWNER, { aggregate: 'count' }))
          .total,
      ).toBe(0);

      await records.create(bot, 'slots', OWNER, {
        starts_at: '2026-11-17T04:30:00Z', // Tue 10:00 in India, written in UTC
        practitioner: 'Dr Mehta',
      });
      const done = await owner.repeat(
        await chatbot(),
        'slots',
        OWNER,
        { ...week, values: { practitioner: 'Dr Mehta' } },
        NOW,
      );
      expect(done).toMatchObject({ count: 34, skipped: 1, dry_run: false });
      const all = await records.query(bot, 'slots', OWNER, { limit: 100 });
      expect(all.total).toBe(35);
      expect(
        all.records.filter((r) => r.data.practitioner === 'Dr Mehta'),
      ).toHaveLength(35);
      expect(all.records[0].data.starts_at).toBe('2026-11-16T10:00:00+05:30');

      const again = await owner.repeat(
        await chatbot(),
        'slots',
        OWNER,
        { ...week, values: { practitioner: 'Dr Mehta' } },
        NOW,
      );
      expect(again).toMatchObject({ count: 0, skipped: 35 });
    });

    it("skips only times with the same details: Dr Rao's 10:00 isn't Dr Mehta's", async () => {
      await owner.repeat(
        await chatbot(),
        'slots',
        OWNER,
        { ...week, values: { practitioner: 'Dr Mehta' } },
        NOW,
      );
      const rao = await owner.repeat(
        await chatbot(),
        'slots',
        OWNER,
        { ...week, values: { practitioner: 'Dr Rao' }, dry_run: true },
        NOW,
      );
      expect(rao).toMatchObject({ count: 35, skipped: 0 });
    });

    it('counts a time as already there by its text and choice details, not its numbers', async () => {
      await records.create(bot, 'slots', OWNER, {
        starts_at: '2026-11-16T04:30:00Z', // Mon 10:00 in India
        practitioner: 'Dr Mehta',
        duration: 30,
      });
      const mehta = await owner.repeat(
        await chatbot(),
        'slots',
        OWNER,
        {
          ...week,
          values: { practitioner: 'Dr Mehta', duration: 50, open: true },
          dry_run: true,
        },
        NOW,
      );
      expect(mehta).toMatchObject({ count: 34, skipped: 1 });
      expect(mehta.first[0]).toBe('Mon 16 Nov 2026, 11:00');

      const rao = await owner.repeat(
        await chatbot(),
        'slots',
        OWNER,
        {
          ...week,
          values: { practitioner: 'Dr Rao', duration: 50 },
          dry_run: true,
        },
        NOW,
      );
      expect(rao).toMatchObject({ count: 35, skipped: 0 });
    });

    it('needs every needed detail before it adds anything', async () => {
      await owner.install(await chatbot(), 'table_reservations');
      const refused = await refusal(
        owner.repeat(
          await chatbot(),
          'tables',
          OWNER,
          { ...week, dry_run: true },
          NOW,
        ),
      );
      expect(refused).toMatchObject({
        code: 'required_missing',
        field: 'table',
      });
      const ok = await owner.repeat(
        await chatbot(),
        'tables',
        OWNER,
        { ...week, values: { table: 'T1' }, dry_run: true },
        NOW,
      );
      expect(ok).toMatchObject({ count: 35, skipped: 0 });
    });

    it('adds every time once for each table, in one go; a time already there is skipped for that table only', async () => {
      await owner.install(await chatbot(), 'table_reservations');
      const dry = await owner.repeat(
        await chatbot(),
        'tables',
        OWNER,
        {
          ...week,
          each: { field: 'table', values: ['T1', 'T2', ' T2 ', 'T3'] },
          dry_run: true,
        },
        NOW,
      );
      expect(dry).toMatchObject({ count: 105, skipped: 0 });
      expect(dry.first.slice(0, 3)).toEqual([
        'Mon 16 Nov 2026, 10:00 · T1',
        'Mon 16 Nov 2026, 10:00 · T2',
        'Mon 16 Nov 2026, 10:00 · T3',
      ]);

      await records.create(bot, 'tables', OWNER, {
        starts_at: '2026-11-16T04:30:00Z',
        table: 'T2',
      });
      const done = await owner.repeat(
        await chatbot(),
        'tables',
        OWNER,
        { ...week, each: { field: 'table', values: ['T1', 'T2', 'T3'] } },
        NOW,
      );
      expect(done).toMatchObject({ count: 104, skipped: 1, dry_run: false });
    });

    it('a booked table is no longer free, and the reservation names its table (Q3-fast 0b)', async () => {
      await owner.install(await chatbot(), 'table_reservations');
      const at = '2026-11-21T14:30:00Z';
      const t1 = await records.create(bot, 'tables', OWNER, {
        starts_at: at,
        table: 'Table 1',
        open: true,
      });
      const t2 = await records.create(bot, 'tables', OWNER, {
        starts_at: at,
        table: 'Table 2',
        open: true,
      });
      const [{ id: guest }] = await ds.query(
        `INSERT INTO chatbot_contacts (chatbot_id, display_name) VALUES ($1, 'Priya') RETURNING id`,
        [bot],
      );
      const { record } = await records.create(bot, 'reservations', OWNER, {
        table_slot: t1.record.id,
        guest,
        party_size: 4,
        status: 'booked',
      });
      // The test bot has no time zone, so its times read in UTC.
      expect(record.title).toBe('Sat 21 Nov 2026, 14:30 · Table 1');

      const ids = [t1.record.id, t2.record.id];
      expect([...(await records.takenOf(bot, 'tables', ids))]).toEqual([
        t1.record.id,
      ]);
      // Cancelled, it is free again: the rule's own `where`.
      await records.update(
        bot,
        'reservations',
        OWNER,
        record.id,
        { status: 'cancelled' },
        record.version,
      );
      expect((await records.takenOf(bot, 'tables', ids)).size).toBe(0);
    });

    it("sessions that share a name show their time on people's screens (FX1 N24)", async () => {
      await owner.install(await chatbot(), 'classes');
      const at = (iso: string) =>
        records.create(bot, 'classes', OWNER, {
          name: 'Calm Minds circle',
          starts_at: iso,
          seats: 8,
        });
      const first = await at('2026-12-09T11:30:00Z');
      await at('2026-12-16T11:30:00Z');
      const yoga = await records.create(bot, 'classes', OWNER, {
        name: 'Yoga',
        starts_at: '2026-12-10T04:30:00Z',
        seats: 8,
      });
      const [{ id: member }] = await ds.query(
        `INSERT INTO chatbot_contacts (chatbot_id, display_name) VALUES ($1, 'Priya') RETURNING id`,
        [bot],
      );
      const calm = await records.create(bot, 'bookings', OWNER, {
        class: first.record.id,
        member,
        status: 'booked',
      });
      const one = await records.create(bot, 'bookings', OWNER, {
        class: yoga.record.id,
        member,
        status: 'booked',
      });
      // The test bot has no time zone, so its times read in UTC.
      expect(calm.record.display.class).toBe(
        'Calm Minds circle · Wed 9 Dec 2026, 11:30',
      );
      expect(one.record.display.class).toBe('Yoga');
    });

    it('an edited template example is a real entry in the data too (FX1 N16)', async () => {
      await owner.install(await chatbot(), 'classes');
      const { record } = await records.create(
        bot,
        'classes',
        { kind: 'template', templateId: 'gym', example: true },
        { name: 'Weekend shift', starts_at: '2026-12-05T04:30:00Z', seats: 10 },
      );
      await records.update(
        bot,
        'classes',
        OWNER,
        record.id,
        { name: 'Malviya Nagar drive' },
        1,
      );
      const [row] = await ds.query(
        `SELECT created_by FROM collection_records WHERE id = $1`,
        [record.id],
      );
      expect(row.created_by).toEqual({ kind: 'template', template_id: 'gym' });
    });

    it('a class with a seat left says how many, and is full only when they are taken (FX1 N19)', async () => {
      await owner.install(await chatbot(), 'classes');
      const yoga = await records.create(bot, 'classes', OWNER, {
        name: 'Yoga',
        starts_at: '2026-12-05T04:30:00Z',
        seats: 2,
      });
      const guest = async (name: string): Promise<string> =>
        (
          await ds.query(
            `INSERT INTO chatbot_contacts (chatbot_id, display_name) VALUES ($1, $2) RETURNING id`,
            [bot, name],
          )
        )[0].id;
      await records.create(bot, 'bookings', OWNER, {
        class: yoga.record.id,
        member: await guest('Priya'),
        status: 'booked',
      });
      const ids = [yoga.record.id];
      expect((await records.bookedOf(bot, 'classes', ids)).get(ids[0])).toEqual(
        {
          booked: 1,
          max: 2,
          capacity: true,
        },
      );
      expect((await records.takenOf(bot, 'classes', ids)).size).toBe(0);
      await records.create(bot, 'bookings', OWNER, {
        class: yoga.record.id,
        member: await guest('Neha'),
        status: 'booked',
      });
      expect([...(await records.takenOf(bot, 'classes', ids))]).toEqual(ids);
    });

    it("refuses each on a detail that isn't text or a choice, or with no values", async () => {
      await owner.install(await chatbot(), 'table_reservations');
      for (const each of [
        { field: 'seats', values: ['2'] },
        { field: 'table', values: [] },
      ]) {
        expect(
          await refusal(
            owner.repeat(
              await chatbot(),
              'tables',
              OWNER,
              { ...week, each, dry_run: true },
              NOW,
            ),
          ),
        ).toMatchObject({ code: 'invalid_value' });
      }
    });

    it('leaves out times already past', async () => {
      const today = await owner.repeat(
        await chatbot(),
        'slots',
        OWNER,
        {
          ...week,
          days: [6],
          from: '2026-11-14',
          until: '2026-11-14',
          dry_run: true,
        },
        NOW,
      );
      // 10:00 and 11:00 have gone; 12:00 to 16:00 are left.
      expect(today.count).toBe(5);
    });

    it('refuses more than 500 at a time, and adds none', async () => {
      expect(
        await refusal(
          owner.repeat(
            await chatbot(),
            'slots',
            OWNER,
            {
              ...week,
              days: [1, 2, 3, 4, 5, 6, 7],
              start: '00:00',
              end: '23:55',
              every_minutes: 5,
              until: '2026-11-30',
            },
            NOW,
          ),
        ),
      ).toMatchObject({
        code: 'limit_exceeded',
        message: 'This would go over the limit of 500 entries at a time.',
      });
      expect(
        (await records.query(bot, 'slots', OWNER, { aggregate: 'count' }))
          .total,
      ).toBe(0);
    });

    it('applies the list’s rules: one refusal and none are added', async () => {
      await definitions.addRule(bot, 'slots', {
        kind: ListConstraintKind.UNIQUE,
        config: { fields: ['practitioner'] },
      });
      expect(
        await refusal(
          owner.repeat(
            await chatbot(),
            'slots',
            OWNER,
            { ...week, values: { practitioner: 'Dr Mehta' } },
            NOW,
          ),
        ),
      ).toMatchObject({ code: 'unique_taken' });
      expect(
        (await records.query(bot, 'slots', OWNER, { aggregate: 'count' }))
          .total,
      ).toBe(0);
    });

    it('refuses a field that isn’t a date and time, and a bad week', async () => {
      expect(
        await refusal(
          owner.repeat(await chatbot(), 'slots', OWNER, {
            ...week,
            field: 'practitioner',
          }),
        ),
      ).toMatchObject({ code: 'invalid_value', field: 'practitioner' });
      expect(
        await refusal(
          owner.repeat(await chatbot(), 'slots', OWNER, { ...week, days: [] }),
        ),
      ).toMatchObject({ code: 'invalid_value', field: 'days' });
      expect(
        await refusal(
          owner.repeat(await chatbot(), 'slots', OWNER, {
            ...week,
            start: '17:00',
            end: '10:00',
          }),
        ),
      ).toMatchObject({ code: 'invalid_value', field: 'end' });
    });
  });

  describe('deleting an entry others use', () => {
    let person: string;
    let slot: string;

    beforeEach(async () => {
      person = (await seedLists(ds, bot)).testPersonId;
      slot = (await records.query(bot, 'slots', OWNER, { limit: 1 })).records[0]
        .id;
    });

    it('refuses while live bookings point at it, with the count; cancelled ones don’t count', async () => {
      const other = (
        await ds.query(
          `INSERT INTO chatbot_contacts (chatbot_id, display_name) VALUES ($1, 'Asha') RETURNING id`,
          [bot],
        )
      )[0].id;
      const { record: booking } = await records.create(
        bot,
        'appointments',
        OWNER,
        { slot, client: person },
      );
      const cancelled = await records.update(
        bot,
        'appointments',
        OWNER,
        booking.id,
        { status: 'cancelled' },
        booking.version,
      );
      await records.create(bot, 'appointments', OWNER, {
        slot,
        client: other,
      });

      const refused = await refusal(records.delete(bot, 'slots', OWNER, slot));
      expect(refused).toMatchObject({
        code: 'in_use',
        message: '1 entry in Appointments uses this. Cancel or move it first.',
      });
      expect(refused.conflict!.records).toHaveLength(1);
      expect(refused.conflict!.records![0].id).not.toBe(cancelled.record.id);

      // Cancelled as well: now nothing live uses it.
      const live = (
        await records.query(bot, 'appointments', OWNER, {
          filters: [{ field: 'status', op: 'eq', value: 'booked' }],
        })
      ).records[0];
      await records.update(
        bot,
        'appointments',
        OWNER,
        live.id,
        { status: 'cancelled' },
        live.version,
      );
      await expect(
        records.delete(bot, 'slots', OWNER, slot),
      ).resolves.toBeDefined();
    });

    it('counts every live entry when no rule says otherwise, and says how many', async () => {
      await definitions.removeRule(
        bot,
        'appointments',
        (await definitions.getList(bot, 'appointments')).rules.find(
          (r) => r.kind === ListConstraintKind.UNIQUE,
        )!.id,
      );
      for (const name of ['A', 'B', 'C']) {
        const client = (
          await ds.query(
            `INSERT INTO chatbot_contacts (chatbot_id, display_name) VALUES ($1, $2) RETURNING id`,
            [bot, name],
          )
        )[0].id;
        await records.create(bot, 'appointments', OWNER, { slot, client });
      }
      expect(
        (await refusal(records.delete(bot, 'slots', OWNER, slot))).message,
      ).toBe('3 entries in Appointments use this. Cancel or move them first.');
    });
  });

  describe('search, people and Created by', () => {
    let person: string;

    beforeEach(async () => {
      person = (await seedLists(ds, bot)).testPersonId;
    });

    it('searches every text detail, ignoring case, with the filters', async () => {
      await records.create(bot, 'slots', OWNER, {
        starts_at: '2030-01-01T10:00:00+05:30',
        practitioner: 'Dr MEHTA_x',
      });
      const found = await records.query(bot, 'slots', OWNER, {
        search: 'mehta_',
      });
      expect(found.total).toBe(1);
      expect(
        (
          await records.query(bot, 'slots', OWNER, {
            search: 'mehta',
            filters: [{ field: 'open', op: 'eq', value: false }],
          })
        ).total,
      ).toBe(0);
      // A wildcard is a character, not a pattern.
      expect(
        (await records.query(bot, 'slots', OWNER, { search: '%' })).total,
      ).toBe(0);
    });

    it('finds people by name or number, showing the inbox label', async () => {
      const [wa] = await ds.query(
        `INSERT INTO chatbot_contacts (chatbot_id) VALUES ($1) RETURNING id`,
        [bot],
      );
      await ds.query(
        `INSERT INTO chatbot_contact_identities (contact_id, chatbot_id, channel, external_id)
         VALUES ($1, $2, 'whatsapp', '919876504821')`,
        [wa.id, bot],
      );
      const byNumber = await owner.contacts(bot, '98765');
      // TF1 round 2 (Saathi B-4): the owner reads the same label as the inbox, the number itself.
      expect(byNumber.contacts).toEqual([
        { id: wa.id, name: '+919876504821', hint: 'WhatsApp' },
      ]);
      const byName = await owner.contacts(bot, 'test PER');
      expect(byName.contacts).toEqual([
        { id: person, name: 'Test person', hint: 'Bot page' },
      ]);
      const other = await seedChatbot(ds, 'B');
      expect((await owner.contacts(other, '')).contacts).toEqual([]);
    });

    it('shows a linked person by that label, and who made each entry', async () => {
      const slot = (await records.query(bot, 'slots', OWNER, { limit: 1 }))
        .records[0].id;
      const { record } = await records.create(bot, 'appointments', OWNER, {
        slot,
        client: person,
      });
      expect(record.display.client).toBe('Test person');
      expect(record.created_by).toMatchObject({ kind: 'user', you: true });

      await ds.query(
        `INSERT INTO tool_runs (chatbot_id, conversation_id, run_id, step, tool, input, status)
         VALUES ($1, 'conv-9', 'run-5b', 1, 'create_appointments', '{}', 'ok')`,
        [bot],
      );
      await ds.query(
        `UPDATE collections SET agent_write = true WHERE key = 'appointments'`,
      );
      const slot2 = (await records.query(bot, 'slots', OWNER, { limit: 2 }))
        .records[1].id;
      const { record: made } = await records.create(
        bot,
        'appointments',
        AGENT,
        { slot: slot2 },
        { contactId: person },
      );
      expect(made.created_by).toBeUndefined();
      const seen = await records.get(bot, 'appointments', OWNER, made.id);
      expect(seen.created_by).toEqual({
        kind: 'agent',
        conversation_id: 'conv-9',
      });
    });
  });
});
