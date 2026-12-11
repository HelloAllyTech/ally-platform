import { DataSource } from 'typeorm';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
  resetTables,
  seedChatbot,
} from 'src/whatsapp/shared-store/test/shared-store.pg';
import { ListFieldType } from '../../enum/list.enum';
import { ListDefinitionsService } from '../../lists/list-definitions.service';
import { LIST_ENTITIES } from '../../lists/list-entities';
import { ListRecordsService } from '../../lists/list-records.service';
import { ListRefusalException } from '../../lists/list-refusals';
import { loadList } from '../../lists/list-store';
import type { ListActor } from '../../lists/list-types';
import { PEOPLE_KEY } from '../lists-only';
import { PeopleService } from '../people.service';

const OWNER: ListActor = { kind: 'user', userId: 1 };
const AGENT: ListActor = { kind: 'agent', runId: 'run-te1' };
const IMPORT: ListActor = { kind: 'import', userId: 1 };

async function refused(work: Promise<unknown>): Promise<string> {
  try {
    await work;
  } catch (err) {
    if (err instanceof ListRefusalException) return err.refusal.message;
    throw err;
  }
  throw new Error('expected a refusal');
}

/**
 * TE1 phase 1 step 2 on real Postgres: counted columns kept true on every linked write, owners
 * can't type into them, People created lazily and only ever read one person at a time, and no
 * list read ever returns People.
 */
describePg('TE1 tables (Postgres)', () => {
  let ds: DataSource;
  let definitions: ListDefinitionsService;
  let records: ListRecordsService;
  let people: PeopleService;
  let bot: string;

  const contact = async (name: string): Promise<string> =>
    (
      await ds.query(
        `INSERT INTO chatbot_contacts (chatbot_id, display_name) VALUES ($1, $2) RETURNING id`,
        [bot, name],
      )
    )[0].id;

  const seatsLeft = async (id: string) =>
    (await records.get(bot, 'events', OWNER, id)).data.seats_left;

  beforeAll(async () => {
    ds = await openTestDataSource(LIST_ENTITIES);
    definitions = new ListDefinitionsService(ds);
    records = new ListRecordsService(ds);
    people = new PeopleService(ds, definitions, records, {
      get: () => undefined,
    } as never);
  });
  afterAll(async () => closeTestDataSource(ds));
  beforeEach(async () => {
    await resetTables(ds);
    bot = await seedChatbot(ds, 'Workshops');
    await definitions.createList(bot, {
      key: 'events',
      name: 'Events',
      agent_read: true,
      fields: [
        {
          key: 'name',
          label: 'Name',
          type: ListFieldType.TEXT,
          required: true,
        },
        { key: 'places', label: 'Places', type: ListFieldType.NUMBER },
      ],
    });
    await definitions.createList(bot, {
      key: 'registrations',
      name: 'Registrations',
      agent_write: true,
      fields: [
        {
          key: 'event',
          label: 'Event',
          type: ListFieldType.RELATION,
          options: { to: 'events' },
          required: true,
          agent_write: true,
        },
        {
          key: 'status',
          label: 'Status',
          type: ListFieldType.SELECT,
          options: { values: ['confirmed', 'cancelled'] },
          agent_write: true,
        },
      ],
    });
    await definitions.addField(bot, 'events', {
      key: 'seats_left',
      label: 'Seats left',
      type: ListFieldType.NUMBER,
      summary: {
        fn: 'count',
        of: { list: 'registrations', via: 'event' },
        where: { column: 'status', op: 'is_not', value: 'cancelled' },
        subtract_from: 'places',
      },
    });
  });

  it('seats left stays true on every linked write: add, change, delete, restore', async () => {
    const yoga = (
      await records.create(bot, 'events', OWNER, { name: 'Yoga', places: 3 })
    ).record.id;
    expect(await seatsLeft(yoga)).toBe(3);
    const a = (
      await records.create(bot, 'registrations', OWNER, {
        event: yoga,
        status: 'confirmed',
      })
    ).record;
    await records.create(bot, 'registrations', OWNER, {
      event: yoga,
      status: 'confirmed',
    });
    expect(await seatsLeft(yoga)).toBe(1);
    await records.update(
      bot,
      'registrations',
      OWNER,
      a.id,
      { status: 'cancelled' },
      undefined,
    );
    expect(await seatsLeft(yoga)).toBe(2);
    await records.delete(bot, 'registrations', OWNER, a.id);
    expect(await seatsLeft(yoga)).toBe(2);
    await records.restore(bot, 'registrations', OWNER, a.id);
    expect(await seatsLeft(yoga)).toBe(2);
    // Moving a registration to another event works out both events again.
    const art = (
      await records.create(bot, 'events', OWNER, { name: 'Art', places: 5 })
    ).record.id;
    await records.update(
      bot,
      'registrations',
      OWNER,
      a.id,
      { event: art, status: 'confirmed' },
      undefined,
    );
    expect([await seatsLeft(yoga), await seatsLeft(art)]).toEqual([2, 4]);
    // The owner changing Places works it out again too.
    await records.update(bot, 'events', OWNER, art, { places: 10 }, undefined);
    expect(await seatsLeft(art)).toBe(9);
  });

  it('a worked-out column is never typed in: refused for owners and the agent, skipped on import', async () => {
    const yoga = (
      await records.create(bot, 'events', OWNER, { name: 'Yoga', places: 3 })
    ).record.id;
    expect(
      await refused(
        records.update(
          bot,
          'events',
          OWNER,
          yoga,
          { seats_left: 99 },
          undefined,
        ),
      ),
    ).toMatch(/worked out by Ally/);
    await records.update(
      bot,
      'events',
      IMPORT,
      yoga,
      { seats_left: 99, places: 4 },
      undefined,
    );
    expect(await seatsLeft(yoga)).toBe(4);
    expect(
      await refused(
        definitions.updateField(bot, 'events', 'seats_left', {
          required: true,
        }),
      ),
    ).toMatch(/worked out by Ally/);
  });

  it('a counted column naming a list, link or column that does not exist is refused at save', async () => {
    expect(
      await refused(
        definitions.addField(bot, 'events', {
          key: 'bad',
          label: 'Bad',
          type: ListFieldType.NUMBER,
          summary: {
            fn: 'count',
            of: { list: 'registrations', via: 'status' },
          },
        }),
      ),
    ).toMatch(/doesn't point at this list/);
    expect(
      await refused(
        definitions.addField(bot, 'events', {
          key: 'bad2',
          label: 'Bad',
          type: ListFieldType.TEXT,
          formula: { fn: 'is_empty', column: 'name' },
        }),
      ),
    ).toMatch(/number, yes\/no or date/);
  });

  it('People is created only when first needed, and a person reads only their own row', async () => {
    expect(
      await loadList(ds.manager, bot, PEOPLE_KEY, undefined, {
        internal: true,
      }),
    ).toBeNull();
    const asha = await contact('Asha');
    const ravi = await contact('Ravi');
    // A contact with no row reads as the fixed columns alone; nothing is created by reading.
    expect(await people.rowOf(bot, asha)).toEqual({
      fixed: { name: 'Asha', whatsapp: null, last_message_at: null },
      values: {},
    });
    expect(
      await loadList(ds.manager, bot, PEOPLE_KEY, undefined, {
        internal: true,
      }),
    ).toBeNull();

    // From a conversation it waits for the switch (off).
    expect(await people.setFor(bot, asha, {}, 'conversation')).toBe(
      'switched_off',
    );
    expect(
      await loadList(ds.manager, bot, PEOPLE_KEY, undefined, {
        internal: true,
      }),
    ).toBeNull();

    await people.addColumn(bot, {
      key: 'preferred_time',
      label: 'Preferred time',
      type: ListFieldType.TEXT,
    });
    await people.setFor(bot, asha, { preferred_time: 'evenings' }, 'owner');
    await people.setFor(bot, ravi, { preferred_time: 'mornings' }, 'owner');
    await people.setFor(bot, asha, { preferred_time: 'after 6' }, 'owner');
    expect((await people.rowOf(bot, asha))!.values).toEqual({
      preferred_time: 'after 6',
    });
    expect((await people.rowOf(bot, ravi))!.values).toEqual({
      preferred_time: 'mornings',
    });
    const [{ n }] = await ds.query(
      `SELECT count(*)::int AS n FROM collection_records r JOIN collections c ON c.id = r.collection_id
        WHERE c.chatbot_id = $1 AND c.key = $2`,
      [bot, PEOPLE_KEY],
    );
    expect(n).toBe(2);
  });

  it('no list read, owner path or agent path ever reaches People, and "_" keys are refused', async () => {
    const asha = await contact('Asha');
    await people.addColumn(bot, {
      key: 'note',
      label: 'Note',
      type: ListFieldType.TEXT,
    });
    await people.setFor(bot, asha, { note: 'x' }, 'owner');

    expect((await definitions.listLists(bot)).map((l) => l.key)).toEqual([
      'events',
      'registrations',
    ]);
    await expect(definitions.getList(bot, PEOPLE_KEY)).rejects.toBeInstanceOf(
      ListRefusalException,
    );
    await expect(records.query(bot, PEOPLE_KEY, OWNER)).rejects.toBeInstanceOf(
      ListRefusalException,
    );
    await expect(
      records.query(bot, PEOPLE_KEY, AGENT, {}, { contactId: asha }),
    ).rejects.toBeInstanceOf(ListRefusalException);
    await expect(
      records.create(bot, PEOPLE_KEY, OWNER, { contact: asha }),
    ).rejects.toBeInstanceOf(ListRefusalException);
    expect(
      await refused(
        definitions.createList(bot, { key: '_mine', name: 'Mine' }),
      ),
    ).toBe('Names starting with "_" are kept for Ally. Choose another.');
  });
});
