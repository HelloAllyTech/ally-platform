import { ListFieldType } from '../../enum/list.enum';
import { installAbilities, listPurpose } from '../list-purpose';
import { validatePart } from '../../../shelf/validate-part';

/** FX20 D1/D2 guard (T20-6): a list arrives able to do what it's for, and says whose entry it is. */
describe('FX20 D1: a list installs with the abilities its purpose needs', () => {
  const registrations = {
    key: 'registrations',
    name: 'Registrations',
    agent_read: true,
    fields: [{ key: 'event', agent_write: true }],
  };
  const events = {
    key: 'events',
    name: 'Events',
    agent_read: true,
    fields: [],
  };
  const staff = { key: 'notes', name: 'Notes', fields: [] };

  it('reads each list’s purpose from its definition', () => {
    expect(listPurpose(registrations)).toBe('fills');
    expect(listPurpose(events)).toBe('looks_up');
    expect(listPurpose(staff)).toBe('staff_only');
  });

  it('a list the bot fills can be added to and changed; a lookup list only read', () => {
    expect(installAbilities([registrations, events, staff])).toEqual({
      find_registrations: 'do_it',
      create_registrations: 'do_it',
      update_registrations: 'do_it',
      find_events: 'do_it',
      create_events: 'never',
      update_events: 'never',
      find_notes: 'never',
      create_notes: 'never',
      update_notes: 'never',
    });
  });
});

describe('FX20 D2: a list the bot fills needs a column for the person', () => {
  const part = (settings: Record<string, unknown>) => ({
    v: 1,
    title: 'Crop-loss reports',
    description: '',
    languages: ['en'],
    tests: [],
    body: {
      kind: 'list',
      lists: [
        {
          key: 'crop_loss_reports',
          name: 'Crop-loss reports',
          settings,
          fields: [
            {
              key: 'crop',
              label: 'Crop',
              type: ListFieldType.TEXT,
              agent_write: true,
            },
            {
              key: 'farmer',
              label: 'Farmer',
              type: ListFieldType.RELATION,
              options: { to: 'contact' },
            },
          ],
        },
      ],
    },
  });

  it('refuses it without one, and passes with one', () => {
    const without = validatePart(part({}), { by: 'designer' } as never);
    expect(without.map((p) => p.path)).toContain(
      'lists[0].settings.person_field',
    );
    const withIt = validatePart(part({ person_field: 'farmer' }), {
      by: 'designer',
    } as never);
    expect(withIt.map((p) => p.path)).not.toContain(
      'lists[0].settings.person_field',
    );
  });
});
