import { ListFieldType } from '../enum/list.enum';
import {
  listBuilders as b,
  READY_MADE,
  type ReadyMadeList,
} from '../lists/ready-made-lists';

/**
 * The lists only a use-case template installs (T1, `docs/agents-v2/T1-TEMPLATE-TEXTS.md`, "New
 * lists"). Same field types and rules as the ready-made catalogue; they don't appear in its picker.
 */
const { field, text, select, examples, relation, status, money } = b;
const { unique, perPerson, capacity, moves, required, agent } = b;
const long = (key: string, label: string, extra = {}) =>
  field(key, label, ListFieldType.LONG_TEXT, extra);
const phone = (key: string, label: string, extra = {}) =>
  field(key, label, ListFieldType.PHONE, extra);

export const TEMPLATE_LISTS: ReadyMadeList[] = [
  {
    key: 'services',
    name: 'Services',
    agent_read: true,
    settings: { title_field: 'name', default_sort: 'name' },
    fields: [
      text('name', 'Name', required),
      text('who_its_for', 'Who it’s for', required),
      long('documents_to_bring', 'Documents to bring'),
      text('where', 'Where'),
      text('hours', 'Hours'),
      text('cost', 'Cost'),
    ],
    rules: [unique(['name'])],
  },
  {
    key: 'service_locations',
    name: 'Service locations',
    agent_read: true,
    settings: { title_field: 'name', default_sort: 'name' },
    fields: [
      text('name', 'Name', required),
      text('address', 'Address', required),
      text('area', 'Area'),
      text('hours', 'Hours'),
      phone('phone', 'Phone'),
    ],
    rules: [unique(['name'])],
  },
  {
    key: 'applications',
    name: 'Applications',
    agent_read: true,
    settings: { title_field: 'name', person_field: 'applicant' },
    fields: [
      // TF1 round 2 (Sahyog P2): "Name" and "Applicant" showed the same value. The person the
      // service is for is the Applicant; the person chatting (who may apply for a parent) is the
      // Contact. COPY: needs approval (TF1 round 2)
      text('name', 'Applicant', { ...required, ...agent }),
      phone('phone', 'Phone', { ...required, ...agent }),
      relation('applicant', 'Contact', 'contact', required),
      examples('service', 'Service', ['Service 1', 'Service 2'], agent),
      text('preferred_centre', 'Preferred centre', agent),
      status(
        ['received', 'in review', 'completed', 'closed', 'withdrawn'],
        agent,
      ), // TF1 B4: the withdraw-only change sets it
    ],
    rules: [
      perPerson('applicant', 3, ['received', 'in review']),
      moves(
        {
          // TF1 B4: the person may withdraw their own open application.
          received: ['in review', 'closed', 'withdrawn'],
          'in review': ['completed', 'closed', 'withdrawn'],
        },
        'received',
      ),
    ],
  },
  {
    key: 'volunteer_signups',
    name: 'Volunteer sign-ups',
    agent_read: true,
    settings: { title_field: 'name', person_field: 'volunteer' },
    fields: [
      text('name', 'Name', { ...required, ...agent }),
      phone('phone', 'Phone', { ...required, ...agent }),
      relation('volunteer', 'Volunteer', 'contact', required),
      field('email', 'Email', ListFieldType.EMAIL, agent),
      examples(
        'interests',
        'Interests',
        ['Events', 'Teaching', 'Office help'],
        agent,
      ),
      select(
        'availability',
        'Availability',
        ['weekdays', 'weekends', 'evenings', 'any time'],
        agent,
      ),
      status(['new', 'contacted', 'active', 'not now', 'withdrawn'], agent), // TF1 B4: the withdraw-only change sets it
    ],
    rules: [
      perPerson('volunteer', 1, ['new', 'contacted']),
      moves(
        // TF1 B4: the person may withdraw their own sign-up while it's open.
        {
          new: ['contacted', 'not now', 'withdrawn'],
          contacted: ['active', 'not now', 'withdrawn'],
        },
        'new',
      ),
    ],
  },
  {
    key: 'volunteer_shifts',
    name: 'Volunteer shifts',
    agent_read: true,
    settings: { title_field: 'name', default_sort: 'starts_at' },
    fields: [
      text('name', 'Name', required),
      field('starts_at', 'Time', ListFieldType.DATETIME, required),
      text('place', 'Place'),
      field('places', 'Places', ListFieldType.NUMBER, { default: 10 }),
    ],
  },
  {
    key: 'shift_bookings',
    name: 'Shift bookings',
    agent_read: true,
    settings: { title_field: 'shift', person_field: 'volunteer' },
    fields: [
      relation('shift', 'Shift', 'volunteer_shifts', {
        ...required,
        ...agent,
      }),
      relation('volunteer', 'Volunteer', 'contact', required),
      status(['booked', 'attended', 'cancelled'], agent),
    ],
    rules: [
      capacity('shift', 'places', ['cancelled']),
      unique(['shift', 'volunteer'], ['cancelled']),
      moves({ booked: ['attended', 'cancelled'] }, 'booked'),
    ],
  },
  {
    key: 'donor_enquiries',
    name: 'Donor enquiries',
    agent_read: true,
    settings: { title_field: 'question', person_field: 'donor' },
    fields: [
      text('name', 'Name', { ...required, ...agent }),
      text('contact', 'Phone or email', { ...required, ...agent }),
      relation('donor', 'Donor', 'contact', required),
      long('question', 'Question', { ...required, ...agent }),
      select(
        'about',
        'About',
        ['a receipt', 'how to give', 'a regular gift', 'something else'],
        agent,
      ),
      status(['new', 'answered', 'closed', 'withdrawn'], agent), // TF1 B4: the withdraw-only change sets it
    ],
    rules: [
      perPerson('donor', 3, ['new']),
      // TF1 B4: the person may withdraw their own open enquiry.
      moves(
        { new: ['answered', 'closed', 'withdrawn'], answered: ['closed'] },
        'new',
      ),
    ],
  },
  {
    key: 'ways_to_give',
    name: 'Ways to give',
    agent_read: true,
    settings: { title_field: 'method', default_sort: 'method' },
    fields: [
      text('method', 'Method', required),
      long('how', 'How'),
      long('tax_exemption', 'Tax exemption'),
      money('minimum', 'Minimum'),
    ],
    rules: [unique(['method'])],
  },
  {
    key: 'team_questions',
    name: 'Questions for the team',
    agent_read: true,
    settings: { title_field: 'question', person_field: 'asker' },
    fields: [
      long('question', 'Question', { ...required, ...agent }),
      relation('asker', 'Asked by', 'contact', required),
      text('topic', 'Topic', agent),
      status(['new', 'answered', 'withdrawn'], agent), // TF1 B4: the withdraw-only change sets it
    ],
    rules: [
      perPerson('asker', 5, ['new']),
      // TF1 B4: the person may withdraw their own open question.
      moves({ new: ['answered', 'withdrawn'] }, 'new'),
    ],
  },
  {
    key: 'updates',
    name: 'Updates',
    agent_read: true,
    settings: { title_field: 'title', default_sort: '-date' },
    fields: [
      text('title', 'Title', required),
      field('date', 'Date', ListFieldType.DATE, required),
      long('what_changed', 'What changed', required),
      text('who_it_affects', 'Who it affects'),
      field('until', 'Until', ListFieldType.DATE),
    ],
  },
  // WP1 (Team wellbeing pulse): who staff can turn to. Read only; `hours` so setup's "weekdays 10
  // to 6" lands there. COPY: needs approval (WP1)
  {
    key: 'support_contacts',
    name: 'Support contacts',
    agent_read: true,
    settings: { title_field: 'name', default_sort: 'name' },
    fields: [
      text('name', 'Name', required),
      text('helps_with', 'Helps with'),
      phone('phone', 'Phone'),
      text('hours', 'When'),
      long('how_to_reach', 'How to reach them'),
    ],
    rules: [unique(['name'])],
  },
  // Mental health resource directory: the services the assistant may point people to. Read only
  // and never written from chat; `phone`, `hours` and `cost` are where setup's one-line answers
  // land. `last_checked` lets the assistant say how fresh a detail is. COPY: needs approval
  {
    key: 'mh_resources',
    name: 'Mental health resources',
    agent_read: true,
    settings: { title_field: 'name', default_sort: 'name' },
    fields: [
      text('name', 'Name', required),
      select('kind', 'Kind', [
        'Helpline',
        'Counselling',
        'Psychiatry',
        'Support group',
        'Peer support',
        'Online service',
        'Hospital',
      ]),
      text('helps_with', 'Helps with'),
      text('who_its_for', 'Who it’s for'),
      text('area', 'City or area'),
      text('address', 'Address'),
      phone('phone', 'Phone'),
      phone('whatsapp', 'WhatsApp'),
      field('website', 'Website', ListFieldType.URL),
      text('hours', 'Hours'),
      text('languages', 'Languages'),
      text('cost', 'Cost'),
      long('how_to_reach', 'How to reach them'),
      field('last_checked', 'Last checked', ListFieldType.DATE),
    ],
    rules: [unique(['name', 'area'])],
  },
  // NP1 (five more organisation templates, `docs/agents-v2/NP1-TEMPLATE-TEXTS.md`). No example
  // entries anywhere: a made-up meeting time or place must never reach someone looking for help.
  // `hours` is labelled "When" so a setup line's days and times land there.
  // COPY: needs approval (NP1)
  {
    key: 'support_groups',
    name: 'Support groups',
    agent_read: true,
    settings: { title_field: 'name', default_sort: 'name' },
    fields: [
      text('name', 'Name', required),
      text('who_its_for', 'Who it’s for'),
      text('hours', 'When'),
      text('where', 'Where'),
      field('places', 'Places', ListFieldType.NUMBER, { default: 12 }),
      long('good_to_know', 'Good to know'),
    ],
    rules: [unique(['name'])],
  },
  {
    key: 'group_signups',
    name: 'Group sign-ups',
    agent_read: true,
    settings: { title_field: 'name', person_field: 'member' },
    fields: [
      relation('group', 'Group', 'support_groups', { ...required, ...agent }),
      relation('member', 'Member', 'contact', required),
      text('name', 'Name they’d like to use', { ...required, ...agent }),
      status(['new', 'welcomed', 'not now', 'withdrawn'], agent),
    ],
    rules: [
      capacity('group', 'places', ['not now', 'withdrawn']),
      unique(['group', 'member'], ['not now', 'withdrawn']),
      perPerson('member', 3, ['new']),
      moves(
        {
          new: ['welcomed', 'not now', 'withdrawn'],
          welcomed: ['withdrawn'],
        },
        'new',
      ),
    ],
  },
  {
    // No reason, symptoms or story: the team asks that in private, never the assistant.
    key: 'appointment_requests',
    name: 'Appointment requests',
    agent_read: true,
    settings: { title_field: 'name', person_field: 'requester' },
    fields: [
      text('name', 'Name', { ...required, ...agent }),
      phone('phone', 'Phone', { ...required, ...agent }),
      relation('requester', 'Requester', 'contact', required),
      select(
        'best_time',
        'Best time to call',
        ['morning', 'afternoon', 'evening', 'any time'],
        agent,
      ),
      select(
        'seen_by',
        'Would like to be seen',
        ['in person', 'online', 'by phone', 'no preference'],
        agent,
      ),
      text('language', 'Language', agent),
      status(
        ['received', 'contacted', 'offered', 'closed', 'withdrawn'],
        agent,
      ),
    ],
    rules: [
      perPerson('requester', 1, ['received', 'contacted', 'offered']),
      moves(
        {
          received: ['contacted', 'closed', 'withdrawn'],
          contacted: ['offered', 'closed', 'withdrawn'],
          offered: ['closed', 'withdrawn'],
        },
        'received',
      ),
    ],
  },
  {
    key: 'partner_enquiries',
    name: 'Partner enquiries',
    agent_read: true,
    settings: { title_field: 'organisation', person_field: 'partner' },
    fields: [
      text('name', 'Name', { ...required, ...agent }),
      text('organisation', 'Organisation', { ...required, ...agent }),
      text('contact', 'Phone or email', { ...required, ...agent }),
      relation('partner', 'Partner', 'contact', required),
      select(
        'interest',
        'Interested in',
        [
          'funding a programme',
          'employee volunteering',
          'working together',
          'something else',
        ],
        agent,
      ),
      long('message', 'Message', agent),
      status(['new', 'contacted', 'closed', 'withdrawn'], agent),
    ],
    rules: [
      perPerson('partner', 3, ['new']),
      moves(
        { new: ['contacted', 'closed', 'withdrawn'], contacted: ['closed'] },
        'new',
      ),
    ],
  },
];

/** A list's definition by key: a ready-made one or a template-only one. */
export function listDefinition(key: string): ReadyMadeList | undefined {
  return (
    READY_MADE.flatMap((item) => item.lists).find((l) => l.key === key) ??
    TEMPLATE_LISTS.find((l) => l.key === key)
  );
}
