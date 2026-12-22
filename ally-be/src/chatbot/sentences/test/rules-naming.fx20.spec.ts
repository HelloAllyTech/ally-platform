import { listsNamedBy } from '../rules-naming';

describe('the lists a rule names (FX20 D5)', () => {
  it('finds a list in the scope and in any part', () => {
    expect(
      listsNamedBy({
        scope: { list: 'bookings' },
        definition: {
          when: { id: 'row_added', settings: { list: 'events' } },
          then: [{ id: 'send', settings: { list: 'registrations' } }],
        },
      }).sort(),
    ).toEqual(['bookings', 'events', 'registrations']);
  });

  it('names none for a bot-wide rule with no list part', () => {
    expect(
      listsNamedBy({
        scope: { bot: true },
        definition: { when: { id: 'always' } },
      }),
    ).toEqual([]);
  });
});
