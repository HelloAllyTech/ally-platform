import { ShelfService } from '../shelf.service';

/** MESH5: what "Save this part" offers; never a safety or sending rule, never a list's own rule. */
describe('ShelfService.savable', () => {
  const rule = (key: string, definition: unknown, scope: unknown = {}) => ({
    key,
    definition,
    scope,
    deletedAt: null,
  });

  it('offers lists, the session, plain rules and the exact answers', async () => {
    const sentences = [
      rule('short_answers', { when: { id: 'always' }, then: [] }),
      rule(
        'about_shifts',
        { when: { id: 'always' }, then: [] },
        { list: 'volunteer_shifts' },
      ),
      rule('tell_the_team', {
        when: { id: 'always' },
        then: [{ id: 'then.tell_staff' }],
      }),
      {
        ...rule('gone', { when: { id: 'always' }, then: [] }),
        deletedAt: new Date(),
      },
    ];
    const ds = {
      getRepository: () => ({ find: jest.fn().mockResolvedValue(sentences) }),
      query: jest
        .fn()
        .mockResolvedValue([{ items: [{ id: 'a' }, { id: 'b' }] }]),
    };
    const lists = {
      listLists: jest
        .fn()
        .mockResolvedValue([
          { key: 'volunteer_shifts', name: 'Volunteer shifts' },
        ]),
    };
    const shelf = new ShelfService(ds as never, lists as never);
    const out = await shelf.savable({
      id: 'b1',
      settings: { session: { title: 'Worry time' } },
    } as never);
    expect(out).toEqual({
      lists: [{ key: 'volunteer_shifts', name: 'Volunteer shifts' }],
      session: 'Worry time',
      rules: ['short_answers'],
      exactAnswers: 2,
    });
  });
});
