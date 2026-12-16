import { ListFieldType } from '../enum/list.enum';
import { LANGUAGE_REGISTRY } from '../languages/language-registry';
import {
  CALL_TIME_NOTE,
  CALL_TIMES,
  listBuilders as b,
  READY_MADE,
  type ReadyMadeList,
} from '../lists/ready-made-lists';

/**
 * The lists only a use-case template installs (T1, `docs/agents-v2/T1-TEMPLATE-TEXTS.md`, "New
 * lists"). Same field types and rules as the ready-made catalogue; they don't appear in its picker.
 */
const { field, text, select, examples, relation, status, money } = b;
const { timeWithWords } = b;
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
      ...timeWithWords(
        'availability',
        'Availability',
        ['weekdays', 'weekends', 'evenings', 'any time'],
        {
          key: 'availability_note',
          label: 'When they can help, in their words',
        },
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
    // FX15 B-C9: after a request, "This isn't an appointment yet", as the template promises.
    settings: {
      title_field: 'name',
      person_field: 'requester',
      next_step: 'call_not_appointment',
    },
    fields: [
      text('name', 'Name', { ...required, ...agent }),
      phone('phone', 'Phone', { ...required, ...agent }),
      relation('requester', 'Requester', 'contact', required),
      ...timeWithWords(
        'best_time',
        'Best time to call',
        CALL_TIMES,
        CALL_TIME_NOTE,
        agent,
      ),
      select(
        'seen_by',
        'Would like to be seen',
        ['in person', 'online', 'by phone', 'no preference'],
        agent,
      ),
      // FX15 B-C6: a choice of the languages it knows, never the agent's tag ("hi").
      select(
        'language',
        'Language',
        LANGUAGE_REGISTRY.map((e) => e.label),
        agent,
      ),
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
  // ---- Good Bots template library (2026-12) ----------------------------------------------------
  // Generic lists the nonprofit templates share. Unlike Callback requests (one open request per
  // person), a person here may have several open at once: a field worker asks for many families, a
  // volunteer reports for many households. The organisation names the kinds in setup (`options`).
  {
    key: 'help_requests',
    name: 'Requests for help',
    agent_read: true,
    settings: { title_field: 'name', person_field: 'requester' },
    fields: [
      text('name', 'Name', { ...required, ...agent }),
      phone('phone', 'Phone', { ...required, ...agent }),
      relation('requester', 'Asked by', 'contact', required),
      examples('help_with', 'Help with', ['Help 1', 'Help 2'], agent),
      text('place', 'Area or village', agent),
      long('details', 'Short note', agent),
      ...timeWithWords(
        'best_time',
        'Best time to call',
        CALL_TIMES,
        CALL_TIME_NOTE,
        agent,
      ),
      status(['new', 'in progress', 'done', 'closed', 'withdrawn'], agent),
    ],
    rules: [
      perPerson('requester', 50, ['new', 'in progress']),
      moves(
        {
          new: ['in progress', 'closed', 'withdrawn'],
          'in progress': ['done', 'closed', 'withdrawn'],
        },
        'new',
      ),
    ],
  },
  {
    // A professional refers someone with their agreement. Never the person's story or diagnosis.
    key: 'referrals',
    name: 'Referrals',
    agent_read: true,
    settings: { title_field: 'person_name', person_field: 'referrer' },
    fields: [
      text('referrer_name', 'Referred by', { ...required, ...agent }),
      text('organisation', 'Organisation', { ...required, ...agent }),
      phone('referrer_phone', 'Referrer’s phone', { ...required, ...agent }),
      relation('referrer', 'Referrer', 'contact', required),
      text('person_name', 'Person’s first name', { ...required, ...agent }),
      phone('person_phone', 'Person’s phone', agent),
      select(
        'agreed',
        'They agreed to be contacted',
        ['yes', 'not yet'],
        agent,
      ),
      ...timeWithWords(
        'best_time',
        'Best time to call them',
        CALL_TIMES,
        CALL_TIME_NOTE,
        agent,
      ),
      status(['new', 'contacted', 'booked', 'closed', 'withdrawn'], agent),
    ],
    rules: [
      perPerson('referrer', 20, ['new']),
      moves(
        {
          new: ['contacted', 'closed', 'withdrawn'],
          contacted: ['booked', 'closed'],
          booked: ['closed'],
        },
        'new',
      ),
    ],
  },
  {
    // Field and community reports: a day's activity, damage and needs after a disaster, an animal
    // to rescue. One person may send many.
    key: 'reports',
    name: 'Reports',
    agent_read: true,
    settings: { title_field: 'kind', person_field: 'reporter' },
    fields: [
      relation('reporter', 'Sent by', 'contact', required),
      text('name', 'Name', agent),
      examples('kind', 'Kind', ['Report 1', 'Report 2'], {
        ...required,
        ...agent,
      }),
      text('place', 'Place', { ...required, ...agent }),
      field('count', 'How many', ListFieldType.NUMBER, agent),
      long('details', 'What they said', agent),
      status(['new', 'seen', 'acted on', 'closed'], agent),
    ],
    rules: [
      perPerson('reporter', 50, ['new']),
      moves({ new: ['seen', 'closed'], seen: ['acted on', 'closed'] }, 'new'),
    ],
  },
  {
    key: 'feedback',
    name: 'Feedback',
    agent_read: true,
    settings: { title_field: 'kind', person_field: 'giver' },
    fields: [
      relation('giver', 'From', 'contact', required),
      select(
        'kind',
        'Kind',
        ['thanks', 'a suggestion', 'a complaint', 'a view'],
        { ...required, ...agent },
      ),
      examples('about', 'About', ['Service 1', 'Service 2'], agent),
      long('message', 'Message', { ...required, ...agent }),
      select('wants_reply', 'Wants a reply', ['yes', 'no'], agent),
      text('contact', 'Phone or email for a reply', agent),
      status(['new', 'read', 'acted on', 'closed'], agent),
    ],
    rules: [
      perPerson('giver', 10, ['new']),
      moves({ new: ['read', 'closed'], read: ['acted on', 'closed'] }, 'new'),
    ],
  },
  {
    // Lived-experience stories, shared only on the storyteller's terms; they may withdraw any time.
    key: 'stories',
    name: 'Stories',
    agent_read: true,
    settings: { title_field: 'title', person_field: 'storyteller' },
    fields: [
      relation('storyteller', 'Shared by', 'contact', required),
      text('title', 'Title', agent),
      long('story', 'Story', { ...required, ...agent }),
      select(
        'share_as',
        'Share as',
        ['my name', 'first name only', 'anonymous'],
        { ...required, ...agent },
      ),
      select(
        'use_for',
        'May be used for',
        ['website and social media', 'reports and talks', 'staff only'],
        { ...required, ...agent },
      ),
      text('contact', 'Phone or email', agent),
      status(['received', 'reviewed', 'published', 'withdrawn'], agent),
    ],
    rules: [
      perPerson('storyteller', 5, ['received']),
      moves(
        {
          received: ['reviewed', 'withdrawn'],
          reviewed: ['published', 'withdrawn'],
          published: ['withdrawn'],
        },
        'received',
      ),
    ],
  },
  {
    key: 'opportunities',
    name: 'Opportunities',
    agent_read: true,
    settings: { title_field: 'title', default_sort: 'closes_on' },
    fields: [
      text('title', 'Title', required),
      select('kind', 'Kind', [
        'job',
        'internship',
        'placement drive',
        'scholarship',
        'course',
      ]),
      text('organisation', 'Organisation'),
      text('place', 'Place'),
      long('who_can_apply', 'Who can apply'),
      long('how_to_apply', 'How to apply'),
      field('closes_on', 'Closes on', ListFieldType.DATE),
      field('open', 'Open', ListFieldType.BOOLEAN, { default: true }),
    ],
    rules: [unique(['title'])],
  },
  {
    key: 'interest',
    name: 'Interest and applications',
    agent_read: true,
    settings: { title_field: 'name', person_field: 'person' },
    fields: [
      relation('opportunity', 'Opportunity', 'opportunities', {
        ...required,
        ...agent,
      }),
      relation('person', 'Contact', 'contact', required),
      text('name', 'Name', { ...required, ...agent }),
      phone('phone', 'Phone', { ...required, ...agent }),
      long('about_them', 'About them', agent),
      status(
        ['interested', 'applied', 'selected', 'not selected', 'withdrawn'],
        agent,
      ),
    ],
    rules: [
      unique(['opportunity', 'person'], ['withdrawn']),
      moves(
        {
          interested: ['applied', 'withdrawn'],
          applied: ['selected', 'not selected', 'withdrawn'],
        },
        'interested',
      ),
    ],
  },
  {
    // Alumni and graduates say what they are doing now, for the programme's follow-up.
    key: 'alumni_updates',
    name: 'Alumni updates',
    agent_read: true,
    settings: { title_field: 'name', person_field: 'person' },
    fields: [
      relation('person', 'Contact', 'contact', required),
      text('name', 'Name', { ...required, ...agent }),
      examples('batch', 'Batch or course', ['Batch 1', 'Batch 2'], agent),
      select(
        'doing_now',
        'Doing now',
        [
          'working',
          'studying',
          'looking for work',
          'running a business',
          'something else',
        ],
        { ...required, ...agent },
      ),
      text('where', 'Where', agent),
      status(['new', 'seen'], agent),
    ],
    rules: [perPerson('person', 3, ['new']), moves({ new: ['seen'] }, 'new')],
  },
];

/** A list's definition by key: a ready-made one or a template-only one. */
export function listDefinition(key: string): ReadyMadeList | undefined {
  return (
    READY_MADE.flatMap((item) => item.lists).find((l) => l.key === key) ??
    TEMPLATE_LISTS.find((l) => l.key === key)
  );
}
