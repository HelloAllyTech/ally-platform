import { ListFieldType } from '../../enum/list.enum';
import { MAX_START_CARDS, startCards } from '../start-cards';

const field = (key: string, type: ListFieldType, options?: unknown) =>
  ({ key, label: key, type, options, position: 0, archived_at: null }) as never;

const slots = {
  key: 'slots',
  name: 'Slots',
  fields: [field('starts_at', ListFieldType.DATETIME)],
};
const appointments = {
  key: 'appointments',
  name: 'Appointments',
  fields: [
    field('slot', ListFieldType.RELATION, { to: 'slots' }),
    field('client', ListFieldType.TEXT),
  ],
};
const callbacks = {
  key: 'callback_requests',
  name: 'Callback requests',
  fields: [field('phone', ListFieldType.TEXT)],
};
const services = {
  key: 'services',
  name: 'Services',
  fields: [field('name', ListFieldType.TEXT)],
};

const tool = (
  name: string,
  kind: 'find' | 'create' | 'update',
  extra: Record<string, unknown> = {},
) => ({ name, kind, ...extra }) as never;

describe('start cards', () => {
  it("offers booking, a call back and browsing from the lists it's given, never the times list", () => {
    const cards = startCards({
      lists: [slots, appointments, callbacks, services],
      offered: [
        tool('find_slots', 'find', { list_name: 'Slots' }),
        tool('find_appointments', 'find', { list_name: 'Appointments' }),
        tool('create_appointments', 'create', { list_name: 'Appointments' }),
        tool('update_appointments', 'update', { list_name: 'Appointments' }),
        tool('create_callback_requests', 'create', {
          list_name: 'Callback requests',
          takes_details: true,
        }),
        tool('find_services', 'find', { list_name: 'Services' }),
      ],
      media: [],
    });
    expect(cards).toEqual([
      { kind: 'book', list: 'Appointments', key: 'appointments' },
      { kind: 'callback', list: 'Callback requests', key: 'callback_requests' },
      { kind: 'browse', list: 'Services', key: 'services' },
    ]);
  });

  it('offers nothing for a list whose tools are off', () => {
    expect(
      startCards({ lists: [appointments, slots], offered: [], media: [] }),
    ).toEqual([]);
  });

  it('offers one card per kind of file, named when there is only one', () => {
    const cards = startCards({
      lists: [],
      offered: [],
      media: [
        { kind: 'image', title: 'Clinic' },
        { kind: 'image', title: 'Waiting room' },
        { kind: 'document', title: 'Price list' },
      ],
    });
    expect(cards).toEqual([
      { kind: 'media', media: 'image', title: null },
      { kind: 'media', media: 'document', title: 'Price list' },
    ]);
  });

  it(`shows at most ${MAX_START_CARDS}, what it can do first`, () => {
    const lists = Array.from({ length: 6 }, (_, i) => ({
      key: `l${i}`,
      name: `List ${i}`,
      fields: [field('name', ListFieldType.TEXT)],
    }));
    const cards = startCards({
      lists,
      offered: lists.map((l) => tool(`create_${l.key}`, 'create')),
      media: [{ kind: 'video', title: 'Tour' }],
    });
    expect(cards).toHaveLength(MAX_START_CARDS);
    expect(cards.every((c) => c.kind === 'request')).toBe(true);
  });
});

describe("the owner's choice of start cards", () => {
  const { parseStartCardsChoice, START_CARD_BOUNDS } =
    jest.requireActual<typeof import('../start-cards')>('../start-cards');
  const MEDIA_ID = '0f005fd7-8862-4f7d-8936-eb6a0b14d4ec';

  it('is automatic when absent', () => {
    expect(parseStartCardsChoice(undefined)).toBeNull();
    expect(parseStartCardsChoice(null)).toBeNull();
  });

  it('keeps list, file and own cards in order, trimmed, with Talk to a person on unless turned off', () => {
    expect(
      parseStartCardsChoice({
        cards: [
          { type: 'file', mediaId: MEDIA_ID },
          { type: 'list', key: ' appointments ' },
          {
            type: 'own',
            title: ' Our offers ',
            sub: '',
            send: 'What offers do you have?',
            icon: 'nope',
          },
        ],
      }),
    ).toEqual({
      cards: [
        { type: 'file', mediaId: MEDIA_ID },
        { type: 'list', key: 'appointments' },
        {
          type: 'own',
          title: 'Our offers',
          sub: '',
          send: 'What offers do you have?',
          icon: 'chat',
        },
      ],
      person: true,
    });
    expect(parseStartCardsChoice({ cards: [], person: false })).toEqual({
      cards: [],
      person: false,
    });
  });

  it.each([
    [{ cards: 'x' }, 'Start cards need a list of cards.'],
    [
      {
        cards: Array(START_CARD_BOUNDS.maxCards + 1).fill({
          type: 'list',
          key: 'a',
        }),
      },
      `Choose at most ${START_CARD_BOUNDS.maxCards} cards.`,
    ],
    [
      { cards: [{ type: 'own', title: '', send: 'Hi' }] },
      "Add the card's title.",
    ],
    [
      { cards: [{ type: 'own', title: 'Hi', send: '' }] },
      "Add the card's message.",
    ],
    [
      { cards: [{ type: 'file', mediaId: 'not-an-id' }] },
      "One of the cards isn't valid.",
    ],
  ])('refuses %j', (value, message) => {
    expect(() => parseStartCardsChoice(value)).toThrow(message);
  });
});
