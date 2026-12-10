import { ListFieldType } from '../../enum/list.enum';
import { StartCardsService } from '../start-cards.service';

const field = (key: string, type: ListFieldType, options?: unknown) =>
  ({
    key,
    label: key,
    type,
    options,
    position: 0,
    archived_at: null,
    agent_write: true,
  }) as never;

const lists = [
  {
    key: 'appointments',
    name: 'Appointments',
    agent_read: true,
    agent_write: true,
    deleted_at: null,
    settings: {},
    rules: [],
    fields: [field('when', ListFieldType.DATETIME)],
  },
];
const bot = {
  id: 'b1',
  settings: {
    abilities: { create_appointments: 'do_it', find_appointments: 'do_it' },
  },
};
const PHOTO = '0f005fd7-8862-4f7d-8936-eb6a0b14d4ec';

function service({ photo = true }: { photo?: boolean } = {}) {
  const listTools = { lists: jest.fn().mockResolvedValue(lists) };
  const media = {
    offerFor: jest.fn().mockResolvedValue([{ kind: 'image', title: 'Clinic' }]),
    sendableById: jest.fn(async (_bot: string, id: string) =>
      photo && id === PHOTO
        ? {
            id,
            kind: 'image',
            title: 'Waiting room',
            bucket: 'b',
            keys: { main: 'k' },
          }
        : null,
    ),
    links: jest
      .fn()
      .mockResolvedValue({ main: 'https://s3/main', page: 'https://s3/page' }),
  };
  return new StartCardsService(listTools as never, media as never);
}

describe('StartCardsService', () => {
  it('shows the automatic cards with no choice', async () => {
    const page = await service().forPage(bot as never, null);
    expect(page).toEqual({
      cards: [
        { kind: 'book', list: 'Appointments', key: 'appointments' },
        { kind: 'media', media: 'image', title: 'Clinic' },
      ],
      person: true,
    });
  });

  it("shows the owner's cards in their order: a photo with its picture, a list, their own", async () => {
    const page = await service().forPage(bot as never, {
      person: false,
      cards: [
        { type: 'file', mediaId: PHOTO },
        {
          type: 'own',
          title: 'Offers',
          sub: 'This month',
          send: 'Any offers?',
          icon: 'tag',
        },
        { type: 'list', key: 'appointments' },
      ],
    });
    expect(page).toEqual({
      cards: [
        {
          kind: 'file',
          media: 'image',
          title: 'Waiting room',
          image: 'https://s3/page',
        },
        {
          kind: 'own',
          title: 'Offers',
          sub: 'This month',
          send: 'Any offers?',
          icon: 'tag',
        },
        { kind: 'book', list: 'Appointments', key: 'appointments' },
      ],
      person: false,
    });
  });

  it('leaves out a chosen file or list that is no longer available', async () => {
    const page = await service({ photo: false }).forPage(bot as never, {
      person: true,
      cards: [
        { type: 'file', mediaId: PHOTO },
        { type: 'list', key: 'gone' },
      ],
    });
    expect(page.cards).toEqual([]);
  });
});
