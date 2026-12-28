import { ListFieldType } from '../../enum/list.enum';
import type { ListDefinitionView } from '../../lists/list-definitions.service';
import type { ListRecordView } from '../../lists/list-types';
import { offerFor } from '../list-consent';

/**
 * FX20 J (T20-16): a booking's confirmation says each fact once. The 20 Dec farmers' bot asked
 * "…book Tue 22 Dec 2026, Niphad, 10:30, Ramesh Patil, Kherwadi on Tue 22 Dec 2026 (1 place) for
 * Ramesh Patil?": the slot's title carried the day that "on {when}" said again, and the list's own
 * Name field the person that "for {person}" said again.
 */
const list = {
  key: 'claim_help_bookings',
  name: 'Claim-help bookings',
  settings: { title_field: 'slot', person_field: 'contact' },
  fields: [
    {
      key: 'slot',
      label: 'Slot',
      type: ListFieldType.RELATION,
      options: { to: 'claim_help_days' },
    },
    {
      key: 'contact',
      label: 'Contact',
      type: ListFieldType.RELATION,
      options: { to: 'contact' },
    },
    { key: 'time_slot', label: 'Time slot', type: ListFieldType.TEXT },
    { key: 'name', label: 'Name', type: ListFieldType.TEXT },
    { key: 'village', label: 'Village', type: ListFieldType.TEXT },
    { key: 'status', label: 'Status', type: ListFieldType.SELECT },
  ],
} as unknown as ListDefinitionView;

const entry = {
  id: 'new',
  title: 'Tue 22 Dec 2026, Niphad',
  display: {
    slot: 'Tue 22 Dec 2026, Niphad',
    contact: 'Ramesh Patil',
    time_slot: '10:30',
    name: 'Ramesh Patil',
    village: 'Kherwadi',
    status: 'booked',
  },
  data: {},
} as unknown as ListRecordView;

const count = (text: string, part: string) => text.split(part).length - 1;

describe('a booking confirmation says each fact once (FX20 J)', () => {
  const offer = offerFor(list, 'create', entry, null, true, {
    when: 'Tue 22 Dec 2026',
  });

  it.each(['en', 'hi', 'hl'] as const)('in %s', (language) => {
    const question = offer.questions[language]!;
    expect(count(question, 'Tue 22 Dec 2026')).toBe(1);
    expect(count(question, 'Ramesh Patil')).toBe(1);
    // Nothing is lost: the place, the time and the village are still said.
    for (const fact of ['Niphad', '10:30', 'Kherwadi']) {
      expect(question).toContain(fact);
    }
  });

  it('reads as one question', () => {
    expect(offer.questions.en).toBe(
      'Shall I book Niphad, 10:30, Kherwadi on Tue 22 Dec 2026 for Ramesh Patil?',
    );
  });

  it('keeps a number that only looks like part of the day', () => {
    const seats = offerFor(
      list,
      'create',
      {
        ...entry,
        display: { ...entry.display, village: '2' },
      } as unknown as ListRecordView,
      null,
      true,
      { when: 'Tue 22 Dec 2026' },
    );
    expect(seats.questions.en).toContain(', 2 on Tue 22 Dec 2026');
  });
});
