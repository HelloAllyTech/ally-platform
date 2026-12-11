import { ListFieldType } from '../../enum/list.enum';
import { cardTitle, oneOf } from '../card-title';

const callbacks = {
  key: 'callback_requests',
  name: 'Callback requests',
  settings: { title_field: 'requester', person_field: 'requester' },
  fields: [
    { key: 'phone', label: 'Phone', type: ListFieldType.PHONE },
    {
      key: 'requester',
      label: 'Requester',
      type: ListFieldType.RELATION,
      options: { to: 'contact' },
    },
  ],
} as never;

const applications = {
  key: 'applications',
  name: 'Applications',
  settings: { title_field: 'name' },
  fields: [{ key: 'name', label: 'Name', type: ListFieldType.TEXT }],
} as never;

describe('cardTitle (TE1 findings #20)', () => {
  it.each([
    ['their name, when known', 'Faiz Khan', 'Faiz Khan'],
    [
      '"Callback request" for an email',
      'mt.faiz@example.org',
      'Callback request',
    ],
    [
      '"Callback request" for a phone number',
      '+919822012345',
      'Callback request',
    ],
    [
      '"Callback request" for an unnamed visitor',
      'Visitor · 4821',
      'Callback request',
    ],
    ['"Callback request" for nothing', '', 'Callback request'],
  ])('a callback card says %s', (_, title, expected) => {
    expect(cardTitle(callbacks, title)).toBe(expected);
  });

  it('leaves a list titled by anything but a person as it is', () => {
    expect(cardTitle(applications, 'mt.faiz@example.org')).toBe(
      'mt.faiz@example.org',
    );
  });

  it.each([
    ['Callback requests', 'Callback request'],
    ['Admissions enquiries', 'Admissions enquiry'],
    ['Class', 'Class'],
  ])('one of "%s" is "%s"', (name, expected) => {
    expect(oneOf(name)).toBe(expected);
  });
});
