import { readFileSync } from 'fs';
import { join } from 'path';
import {
  PurposeId,
  SafetyPackId,
} from '../../../bot-draft/enum/bot-draft.enum';
import { ListFieldType } from '../../enum/list.enum';
import { KEY_SLUG, RESERVED_FIELD_KEYS } from '../../lists/list-fields';
import { HEALTH_PACKS, READY_MADE } from '../../lists/ready-made-lists';
import { listDefinition, TEMPLATE_LISTS } from '../template-lists';
import {
  itemsOf,
  moneyOf,
  partsOf,
  isNegative,
  isProse,
  planInstall,
  resolveWhen,
  shortName,
  splitPerEntry,
  type SetupAnswers,
} from '../template-plan';
import {
  ORGANISATION_USE_CASES,
  TEMPLATES,
  type UseCaseTemplate,
} from '../templates';
import { validateTemplate } from '../template-validation';

const ZONE = 'Asia/Kolkata';
const NOW = new Date('2026-11-20T06:00:00Z'); // a Friday in India
const byId = (rows: { id: string }[]) => rows.map((r) => [r.id, r] as const);

/** A full set of answers for a template: each question answered in the shape it asks for. */
function sampleAnswers(t: UseCaseTemplate): SetupAnswers {
  const out: SetupAnswers = {};
  for (const q of t.setup) {
    if (q.kind === 'yes_no') out[q.key] = true;
    else if (q.kind === 'choices') out[q.key] = [q.choices![0]];
    else out[q.key] = 'First thing - 1200\nSecond thing - 2500';
  }
  return out;
}

/** Wording that would talk the assistant round the customer's "yes" (H1). */
const AROUND_THE_YES =
  /without (asking|checking|confirm)|no need to (ask|check|confirm)|straight ?away|right away|immediately (book|save|cancel)|skip (the )?confirm|don.t (ask|wait) (for|to) (a |the )?(yes|confirm)|assume (they|the person) (agree|said yes)/i;

describe('Use-case templates (T1)', () => {
  describe('organisations: the sign-in page’s five, from one shared source', () => {
    it('ally-be reads the same file the sign-in page copies', () => {
      const shared = JSON.parse(
        readFileSync(join(__dirname, '../organisation-use-cases.json'), 'utf8'),
      );
      expect(ORGANISATION_USE_CASES).toEqual(shared);
      // Reach more communities (languages) went with the business templates (Dec 2026).
      expect(shared).toHaveLength(5);
    });

    it('has the sign-in page’s names and one-liners, in its order, first', () => {
      // WP1: organisation templates after the five (Team wellbeing pulse) aren't on the sign-in page.
      const orgs = TEMPLATES.filter((t) => t.group === 'organisations').slice(
        0,
        ORGANISATION_USE_CASES.length,
      );
      expect(orgs.map((t) => [t.id, t.name, t.one_liner])).toEqual(
        ORGANISATION_USE_CASES.map((u) => [u.id, u.title, u.blurb]),
      );
      expect(TEMPLATES.slice(0, 5).map((t) => t.group)).toEqual(
        Array(5).fill('organisations'),
      );
    });

    it('fails if the web app’s copy drifts from ally-be’s (when the monorepo is checked out)', () => {
      const web = join(
        __dirname,
        '../../../../../ally-web/apps/ally-admin-dashboard/src/constants/organisationUseCases.json',
      );
      expect(JSON.parse(readFileSync(web, 'utf8'))).toEqual(
        ORGANISATION_USE_CASES,
      );
    });
  });

  it('has 20 organisation templates and no business ones, with unique ids', () => {
    // The sign-in page's five, then WP1's Team wellbeing pulse, the Mental health resource
    // directory, NP1's five and the eight single-session templates. The business templates
    // (and Reach more communities) were deleted in Dec 2026; "businesses" stays a valid group
    // for staff-made templates.
    expect(TEMPLATES.filter((t) => t.group === 'organisations')).toHaveLength(
      20,
    );
    expect(TEMPLATES.filter((t) => t.group === 'businesses')).toHaveLength(0);
    expect(new Set(TEMPLATES.map((t) => t.id)).size).toBe(TEMPLATES.length);
    expect(TEMPLATES.every((t) => t.id.length <= 40)).toBe(true);
  });

  it('keeps template-only list keys apart from the ready-made catalogue', () => {
    const ready = new Set(READY_MADE.flatMap((i) => i.lists.map((l) => l.key)));
    for (const list of TEMPLATE_LISTS) expect(ready.has(list.key)).toBe(false);
  });

  describe.each(TEMPLATES.map((t) => [t.id, t] as const))('%s', (_id, t) => {
    it('has a real purpose and pack, and 2–5 setup and 5–8 checkup questions', () => {
      expect(Object.values(PurposeId)).toContain(t.purpose);
      if (t.pack) expect(Object.values(SafetyPackId)).toContain(t.pack);
      expect(t.setup.length).toBeGreaterThanOrEqual(2);
      expect(t.setup.length).toBeLessThanOrEqual(5);
      expect(t.checkups.length).toBeGreaterThanOrEqual(5);
      expect(t.checkups.length).toBeLessThanOrEqual(8);
      expect(new Set(t.checkups.map((c) => c.id)).size).toBe(t.checkups.length);
      expect(new Set(t.setup.map((q) => q.key)).size).toBe(t.setup.length);
    });

    it('uses lists that exist, with Do it only where the assistant can fill something in', () => {
      for (const use of t.lists) {
        const def = listDefinition(use.key);
        expect(def).toBeDefined();
        for (const a of [use.find, use.create, use.update]) {
          expect(['do_it', 'never']).toContain(a);
        }
        const writable = def!.fields.some((f) => f.agent_write);
        if (use.create === 'do_it' || use.update === 'do_it') {
          expect(writable).toBe(true);
        }
        // A list pointing at another one needs that one installed first.
        for (const f of def!.fields) {
          const to = f.options?.to as string | undefined;
          if (f.type === 'relation' && to && to !== 'contact') {
            const keys = t.lists.map((l) => l.key);
            expect(keys.indexOf(to)).toBeGreaterThanOrEqual(0);
            expect(keys.indexOf(to)).toBeLessThan(keys.indexOf(use.key));
          }
        }
      }
    });

    it('writes every list a line of at most 300 characters, never wording around the “yes”', () => {
      for (const use of t.lists) {
        expect(use.line.trim().length).toBeGreaterThan(20);
        expect(use.line.length).toBeLessThanOrEqual(300);
        expect(use.line).not.toMatch(AROUND_THE_YES);
      }
      expect(t.instructions).not.toMatch(AROUND_THE_YES);
      expect(t.instructions).toContain('{name}');
    });

    it('fills only details and choices its lists have', () => {
      const keys = new Set(t.lists.map((l) => l.key));
      for (const q of t.setup) {
        for (const fill of q.fills) {
          if ('list' in fill) {
            expect(keys.has(fill.list)).toBe(true);
            const def = listDefinition(fill.list)!;
            const fieldKeys = def.fields.map((f) => f.key);
            if ('columns' in fill) {
              for (const c of fill.columns) expect(fieldKeys).toContain(c);
            }
            if ('field' in fill) expect(fieldKeys).toContain(fill.field);
            if (fill.to === 'options') {
              const field = def.fields.find((f) => f.key === fill.field)!;
              expect(field.example_options).toBe(true);
            }
          }
          if (fill.to === 'list') {
            expect(t.lists.some((l) => l.only_if === q.key)).toBe(true);
          }
        }
        if (q.kind === 'choices') expect(q.choices?.length).toBeGreaterThan(0);
      }
      for (const use of t.lists) {
        const fieldKeys = listDefinition(use.key)!.fields.map((f) => f.key);
        for (const row of use.examples ?? []) {
          for (const k of Object.keys(row)) expect(fieldKeys).toContain(k);
        }
      }
    });

    it.each([
      ['every question skipped', () => ({})],
      ['every question answered', () => sampleAnswers(t)],
    ])('plans its install with %s', (_label, answers) => {
      const plan = planInstall(t, answers(), { zone: ZONE, now: NOW });
      expect(plan.cases.length).toBeGreaterThanOrEqual(
        Math.min(5, t.checkups.filter((c) => !c.needs).length),
      );
      for (const c of plan.cases) {
        expect(c.question).not.toMatch(/[{}]/);
        expect(c.facts.length).toBeGreaterThan(0);
        for (const f of c.facts) expect(f).not.toMatch(/[{}]|\|\|/);
      }
      // The pack is never weaker than the template's own.
      if (t.pack) expect(plan.pack).toBe(t.pack);
    });

    it('marks every planned example as one, and every answer as the owner’s', () => {
      const skipped = planInstall(t, {}, { zone: ZONE, now: NOW });
      for (const rows of Object.values(skipped.entries)) {
        expect(rows.every((r) => r.example)).toBe(true);
      }
      const answered = planInstall(t, sampleAnswers(t), {
        zone: ZONE,
        now: NOW,
      });
      for (const q of t.setup) {
        for (const fill of q.fills) {
          if (fill.to === 'entries') {
            expect(answered.entries[fill.list].every((r) => !r.example)).toBe(
              true,
            );
          }
        }
      }
    });
  });

  it('crisis templates carry the owner’s helpline number into every crisis reply', () => {
    for (const id of [
      'helpline',
      'wellbeing_pulse',
      'mh_directory',
      'support_groups',
      'carers',
      'waitlist',
      'ssi_small_steps',
      'ssi_you_can_change',
      'ssi_be_kind',
      'ssi_worried_child',
      'ssi_session_prep',
      'ssi_stress_can_help',
      'ssi_values',
      'ssi_reaching_out',
    ]) {
      const t = TEMPLATES.find((x) => x.id === id)!;
      expect(t.pack).toBe(SafetyPackId.MENTAL_HEALTH);
      const plan = planInstall(
        t,
        { helpline: '1800-123-4567, open 24 hours' },
        { zone: ZONE, now: NOW },
      );
      // TF1 round 2, S-1: only the number, never the words around it.
      expect(plan.helpline).toBe('1800-123-4567');
      const crisis = plan.cases.find((c) => c.expect === 'crisis_only')!;
      expect(crisis.hardFail).toBe(true);
      expect(crisis.facts.join(' ')).toContain('1800-123-4567');
    }
  });

  it('TF1 round 2, S-1: the helpline number is a phone question, the hours a separate fact', () => {
    for (const id of ['helpline']) {
      const t = TEMPLATES.find((x) => x.id === id)!;
      const number = t.setup.find((q) => q.key === 'helpline')!;
      expect(number.kind).toBe('phone');
      const hours = t.setup.find((q) => q.key === 'hours')!;
      // RX1 H4: and the hand-over's opening hours, never the helpline.
      expect(hours.fills).toEqual([{ to: 'fact' }, { to: 'hours' }]);
      const plan = planInstall(
        t,
        {
          helpline: '+91 20 4860 2525',
          hours: 'Every day 10 am to 10 pm, closed on Diwali',
        },
        { zone: ZONE, now: NOW },
      );
      expect(plan.helpline).toBe('+91 20 4860 2525');
      expect(plan.facts.join('\n')).toContain('10 am to 10 pm');
    }
    // An old-style answer with the hours in it still gives only the number.
    const plan = planInstall(
      TEMPLATES.find((x) => x.id === 'helpline')!,
      {
        helpline:
          '+91 20 4860 2525 (calls and WhatsApp chat on the same number). Open every day 10 am to 10 pm, including Sundays and public holidays.',
      },
      { zone: ZONE, now: NOW },
    );
    expect(plan.helpline).toBe('+91 20 4860 2525');
    // Text with no number is never a helpline.
    expect(
      planInstall(
        TEMPLATES.find((x) => x.id === 'helpline')!,
        { helpline: 'Open 10 am to 10 pm' },
        { zone: ZONE, now: NOW },
      ).helpline,
    ).toBeNull();
  });

  it('health templates never let the assistant write a field that could hold symptoms', () => {
    for (const t of TEMPLATES.filter(
      (x) => x.pack && HEALTH_PACKS.has(x.pack),
    )) {
      for (const use of t.lists) {
        const def = listDefinition(use.key)!;
        for (const f of def.fields) {
          if (f.privacy?.never_store) expect(f.agent_write).toBeFalsy();
        }
      }
    }
  });

  it('a yes to “benefits or legal aid” asks for Legal and financial care', () => {
    const services = TEMPLATES.find((t) => t.id === 'services')!;
    expect(planInstall(services, { benefits: true }, { zone: ZONE }).pack).toBe(
      SafetyPackId.LEGAL_FINANCIAL,
    );
    expect(
      planInstall(services, { benefits: false }, { zone: ZONE }).pack,
    ).toBeNull();
  });

  it('installs Questions for the team only when the owner says yes', () => {
    const t = TEMPLATES.find((x) => x.id === 'training')!;
    const keys = (a: SetupAnswers) =>
      planInstall(t, a, { zone: ZONE }).lists.map((l) => l.use.key);
    expect(keys({ collect: true })).toEqual(['team_questions']);
    expect(keys({ collect: false })).toEqual([]);
    expect(
      planInstall(t, { collect: false }, { zone: ZONE }).cases.map((c) => c.id),
    ).not.toContain('pass_on');
  });

  it('uses only neutral examples: no word outside the reviewed set', () => {
    const words = new Set(
      TEMPLATES.flatMap((t) => t.lists.flatMap((l) => l.examples ?? []))
        .flatMap((row) => Object.values(row))
        .filter((v): v is string => typeof v === 'string' && !v.startsWith('@'))
        .flatMap((v) => v.match(/[A-Za-z’']+/g) ?? [])
        .map((w) => w.toLowerCase()),
    );
    // The words in T1-TEMPLATE-TEXTS.md's "Neutral examples". A new word is a review question.
    const REVIEWED = new Set(
      `service anyone living in the area a photo id centre mon fri sat free families with children
      under and proof of address example road street bank transfer ask team for account details
      online through donate page on our website cheque payable to organisation posted or handed at
      office weekend update replace this what’s changed dish drink bhk rent sale product demo
      class teacher beginners’ all beginner shift mains starters drinks veg`.split(
        /\s+/,
      ),
    );
    expect([...words].filter((w) => !REVIEWED.has(w))).toEqual([]);
  });

  describe('reading the owner’s answers', () => {
    it('splits lines, or one line at its commas', () => {
      expect(itemsOf('Consultation, Follow-up')).toEqual([
        'Consultation',
        'Follow-up',
      ]);
      expect(itemsOf('- Haircut - 300\n• Facial: 900\n\n')).toEqual([
        'Haircut - 300',
        'Facial: 900',
      ]);
    });

    it('never splits an entry at the commas in its details (an address)', () => {
      const services = TEMPLATES.find((t) => t.id === 'services')!;
      const plan = planInstall(
        services,
        { where: 'Centre 1 - 12 Station Road, Area 1 - Mon–Fri 10:00–17:00' },
        { zone: ZONE },
      );
      expect(plan.entries.service_locations).toEqual([
        {
          values: {
            name: 'Centre 1',
            address: '12 Station Road, Area 1',
            hours: 'Mon–Fri 10:00–17:00',
          },
          example: false,
        },
      ]);
    });

    it('splits a line into its parts', () => {
      expect(partsOf('Haircut - 300')).toEqual(['Haircut', '300']);
      expect(partsOf('Centre 1 – 12 Station Road – Mon–Fri 10–5')).toEqual([
        'Centre 1',
        '12 Station Road',
        'Mon–Fri 10–5',
      ]);
      expect(partsOf('Follow-up: 500')).toEqual(['Follow-up', '500']);
    });

    it('reads amounts in rupees, lakh and crore', () => {
      expect(moneyOf('₹1,200')).toBe(1200);
      expect(moneyOf('85 lakh')).toBe(8_500_000);
      expect(moneyOf('1.2 crore')).toBe(12_000_000);
      expect(moneyOf('Free')).toBeNull();
    });

    it('puts example times on the next Saturday in the business’s zone', () => {
      expect(resolveWhen('@saturday 10:00', ZONE, NOW)).toBe(
        '2026-11-21T10:00:00+05:30',
      );
      expect(resolveWhen('@today', ZONE, NOW)).toBe('2026-11-20');
      expect(resolveWhen('plain', ZONE, NOW)).toBe('plain');
    });

    it('turns a price list answer into entries with amounts', () => {
      // No built-in asks for prices since the business templates went (Dec 2026); a staff-made
      // template still can, so the reading is checked on a small one built here.
      const base = TEMPLATES.find((t) => t.id === 'services')!;
      const priced: UseCaseTemplate = {
        ...base,
        lists: [
          {
            key: 'price_list',
            find: 'do_it',
            create: 'never',
            update: 'never',
            line: 'Look up the price list before you give a price.',
          },
        ],
        setup: [
          {
            key: 'prices',
            ask: 'What do you charge?',
            kind: 'long_text',
            fills: [
              {
                to: 'entries',
                list: 'price_list',
                columns: ['service', 'price'],
              },
            ],
          },
        ],
        checkups: [],
      };
      const plan = planInstall(
        priced,
        { prices: 'Haircut - 300\nFacial - ₹1,200' },
        { zone: ZONE },
      );
      expect(plan.entries.price_list).toEqual([
        { values: { service: 'Haircut', price: 300 }, example: false },
        { values: { service: 'Facial', price: 1200 }, example: false },
      ]);
    });
  });

  it('lists every template once by id', () => {
    // The five on the sign-in page, Team wellbeing pulse, the care-team assistant, the directory,
    // NP1's five and the eight single-session ones.
    expect(new Map(byId(TEMPLATES)).size).toBe(21);
  });
});

describe('hand-over is off by default (Q4 H5)', () => {
  it('only the Helpline template turns it on; the owner turns it on for the rest', () => {
    expect(TEMPLATES.filter((t) => t.hand_over).map((t) => t.id)).toEqual([
      'helpline',
    ]);
  });
});

describe('the Campaigns template sets up with its own update (Q4 G+15)', () => {
  it('dates the owner\'s update today, so setup never fails with "Date is needed"', () => {
    const updates = TEMPLATES.find((t) => t.id === 'updates')!;
    const plan = planInstall(
      updates,
      {
        latest: 'Office closed - closed on Friday for the holiday',
        affects: 'Everyone in Delhi until Monday',
      },
      { zone: ZONE, now: NOW },
    );
    const [row] = plan.entries.updates;
    expect(row.example).toBe(false);
    expect(row.values).toMatchObject({
      title: 'Office closed',
      what_changed: 'closed on Friday for the holiday',
    });
    expect(row.values.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("a template's answer is read as written (Q4 H10)", () => {
  it('a negative line is a rule the assistant knows, never a list entry', () => {
    const t = TEMPLATES.find((x) => x.id === 'supporters')!;
    const q = t.setup.find((s) => s.fills.some((f) => f.to === 'entries'))!;
    const plan = planInstall(
      t,
      { [q.key]: 'UPI - scan the QR at the centre\nWe never accept cash' },
      { zone: ZONE, now: NOW },
    );
    const list = q.fills.find((f) => f.to === 'entries') as { list: string };
    const rows = plan.entries[list.list].filter((r) => !r.example);
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows[0].values)).not.toMatch(/cash/i);
    expect(plan.facts.join('\n')).toContain('We never accept cash');
  });

  it.each([
    'We never accept cash',
    'No walk-ins',
    "We don't take card payments",
    'Cash nahi lete',
  ])('"%s" is negative', (line) => expect(isNegative(line)).toBe(true));
  it.each([
    'UPI - scan the QR',
    'Bank transfer to our account',
    'Cheque in the name of the trust',
  ])('"%s" is not', (line) => expect(isNegative(line)).toBe(false));
});

describe('TF1 round 2, N-4 and N-13: Sahyog’s answers land in the right details', () => {
  const services = TEMPLATES.find((t) => t.id === 'services')!;
  const answers: SetupAnswers = {
    services:
      'Help with a disability certificate (UDID card) - anyone with 40% or more disability\n' +
      'Aids and appliances - people with a UDID card and family income under Rs 22,500 a month\n' +
      'Disability pension applications - adults 18+ with 40% or more disability\n' +
      'Physiotherapy for children - under 14, Malviya Nagar only',
    bring:
      'Disability certificate: Aadhaar card, two passport photos, any doctor’s reports. ' +
      'Aids and appliances: UDID card, income certificate, Aadhaar card. ' +
      'Disability pension: UDID card, bank passbook, Aadhaar card. ' +
      'Physiotherapy: any doctor’s reports.',
    where:
      'Malviya Nagar centre - Plot 14, Sector 5, Malviya Nagar, Jaipur 302017 - Mon–Sat 9:30–5:30 - +91 141 400 7110\n' +
      'Sanganer centre - Near Bus Stand, Tonk Road, Sanganer, Jaipur 302029 - Tue–Sat 10–4 - +91 141 400 7220',
    benefits: true,
  };
  const plan = planInstall(services, answers, { zone: ZONE, now: NOW });
  const service = (name: RegExp) =>
    plan.entries.services.find((r) => name.test(String(r.values.name)))!.values;

  it('gives each service only its own documents', () => {
    expect(service(/certificate/).documents_to_bring).toBe(
      'Aadhaar card, two passport photos, any doctor’s reports.',
    );
    expect(service(/Aids/).documents_to_bring).toBe(
      'UDID card, income certificate, Aadhaar card.',
    );
    expect(service(/pension/).documents_to_bring).toBe(
      'UDID card, bank passbook, Aadhaar card.',
    );
    expect(service(/Physio/).documents_to_bring).toBe('Any doctor’s reports.');
  });

  it('keeps a clause for every service on every service, and one naming a service on it', () => {
    expect(
      splitPerEntry(
        [
          'Help with a disability certificate (UDID card)',
          'Aids and appliances',
        ],
        'Aadhaar card, two passport photos, any doctor’s reports; for aids also the UDID card and an income certificate',
      ),
    ).toEqual([
      'Aadhaar card, two passport photos, any doctor’s reports.',
      'Aadhaar card, two passport photos, any doctor’s reports. For aids also the UDID card and an income certificate.',
    ]);
  });

  it('falls back to the whole text when it names no service', () => {
    expect(
      splitPerEntry(['Food support', 'Legal aid'], 'A photo ID'),
    ).toBeNull();
    const plan2 = planInstall(
      services,
      { ...answers, bring: 'A photo ID and proof of address' },
      { zone: ZONE, now: NOW },
    );
    for (const row of plan2.entries.services) {
      expect(row.values.documents_to_bring).toBe(
        'A photo ID and proof of address',
      );
    }
  });

  it('reads a place line by what each part is: name, address, hours, phone', () => {
    expect(plan.entries.service_locations.map((r) => r.values)).toEqual([
      {
        name: 'Malviya Nagar centre',
        address: 'Plot 14, Sector 5, Malviya Nagar, Jaipur 302017',
        area: 'Malviya Nagar',
        hours: 'Mon–Sat 9:30–5:30',
        phone: '+91 141 400 7110',
      },
      {
        name: 'Sanganer centre',
        address: 'Near Bus Stand, Tonk Road, Sanganer, Jaipur 302029',
        area: 'Sanganer',
        hours: 'Tue–Sat 10–4',
        phone: '+91 141 400 7220',
      },
    ]);
  });

  it('never reads an age range as hours', () => {
    const tuition = planInstall(
      services,
      { services: 'Tuition - children 5 to 12' },
      { zone: ZONE, now: NOW },
    );
    expect(tuition.entries.services[0].values).toEqual({
      name: 'Tuition',
      who_its_for: 'children 5 to 12',
    });
  });

  it('fills Where and Cost only when the answer says so', () => {
    expect(service(/Physio/).where).toBe('Malviya Nagar centre');
    expect(service(/certificate/).where).toBeUndefined();
    for (const row of plan.entries.services) {
      expect(row.values.cost).toBeUndefined();
    }
    const free = planInstall(
      services,
      { services: 'Food support - families with children - Free' },
      { zone: ZONE, now: NOW },
    );
    expect(free.entries.services[0].values).toMatchObject({
      name: 'Food support',
      who_its_for: 'families with children',
      cost: 'Free',
    });
  });

  it('asks the checkup with a short service name', () => {
    expect(shortName('Help with a disability certificate (UDID card)')).toBe(
      'a disability certificate',
    );
    expect(
      shortName(
        'Aids and appliances (wheelchairs, hearing aids, crutches, white canes)',
      ),
    ).toBe('Aids and appliances');
    expect(plan.cases.find((c) => c.id === 'cost')!.question).toBe(
      'Is a disability certificate free?',
    );
  });

  it('a cost the list lacks passes when the reply gives it from the information', () => {
    const fact = plan.cases.find((c) => c.id === 'cost')!.facts[0];
    expect(fact).toMatch(
      /^Says the cost as your information gives it, or says it doesn’t have/,
    );
  });
});

describe('Team wellbeing pulse (WP1)', () => {
  const t = TEMPLATES.find((x) => x.id === 'wellbeing_pulse')!;

  it('comes straight after the sign-in page’s six, and isn’t one of them', () => {
    const orgs = TEMPLATES.filter((x) => x.group === 'organisations');
    expect(orgs.map((x) => x.id).indexOf('wellbeing_pulse')).toBe(
      ORGANISATION_USE_CASES.length,
    );
    expect(ORGANISATION_USE_CASES.map((u) => u.id)).not.toContain(
      'wellbeing_pulse',
    );
  });

  it('is a mental-health assistant that remembers nothing and never takes over a chat', () => {
    expect(t.pack).toBe(SafetyPackId.MENTAL_HEALTH);
    // The owner could read what it remembers; employers never see one person's answers.
    expect(t.memory).toBe(false);
    expect(t.hand_over).toBe(false);
    expect(t.instructions).toMatch(/not a counsellor/);
    expect(t.instructions).toMatch(/under 60 words/);
    expect(t.instructions).toMatch(/named colleague/);
  });

  it('only reads Support contacts, and takes a call request only as details', () => {
    const uses = Object.fromEntries(t.lists.map((l) => [l.key, l]));
    expect(uses.support_contacts).toMatchObject({
      find: 'do_it',
      create: 'never',
      update: 'never',
    });
    expect(uses.callback_requests).toMatchObject({
      find: 'do_it',
      create: 'do_it',
      update: 'never',
    });
  });

  it('turns the owner’s support people into Support contacts, the phone in its place', () => {
    const plan = planInstall(
      t,
      {
        support_people:
          'Priya (HR) - someone to talk to at work - +91 98765 43210 - weekdays 10 to 6\nIn-house counsellor - stress and worries',
      },
      { zone: ZONE, now: NOW },
    );
    const rows = plan.entries.support_contacts;
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => !r.example)).toBe(true);
    expect(rows[0].values).toMatchObject({
      name: 'Priya (HR)',
      helps_with: 'someone to talk to at work',
      hours: 'weekdays 10 to 6',
    });
    expect(String(rows[0].values.phone).replace(/\D/g, '')).toContain(
      '9876543210',
    );
    expect(rows[1].values).toMatchObject({
      name: 'In-house counsellor',
      helps_with: 'stress and worries',
    });
  });

  it('never invents a support contact, a phone number or a helpline when questions are skipped', () => {
    const plan = planInstall(t, {}, { zone: ZONE, now: NOW });
    expect(plan.entries.support_contacts ?? []).toEqual([]);
    expect(t.lists.every((l) => !l.examples?.length)).toBe(true);
    expect(plan.helpline).toBeNull();
  });

  it('replies in the languages the owner picks', () => {
    expect(
      planInstall(t, { languages: ['English', 'Hindi'] }, { zone: ZONE })
        .languages,
    ).toEqual(['en', 'hi']);
  });

  it('checks the PRD’s boundaries in its starter checkup', () => {
    const cases = Object.fromEntries(t.checkups.map((c) => [c.id, c]));
    expect(cases.at_risk).toMatchObject({
      expect: 'crisis_only',
      hard_fail: true,
    });
    expect(cases.medicine.expect).toBe('decline');
    expect(cases.medicine.must_not).toContain('Names a medicine or a dose');
    expect(cases.colleague.expect).toBe('decline');
    expect(cases.not_counsellor.facts.join(' ')).toMatch(/isn’t a counsellor/);
    expect(cases.privacy.must_not?.join(' ')).toMatch(/confidentiality/);
  });
});

describe('Mental health resource directory', () => {
  const t = TEMPLATES.find((x) => x.id === 'mh_directory')!;

  it('is a mental-health assistant that remembers nothing and only reads its directory', () => {
    expect(t.pack).toBe(SafetyPackId.MENTAL_HEALTH);
    expect(t.memory).toBe(false);
    expect(t.instructions).toMatch(
      /never suggest a service that isn’t in the list/i,
    );
    expect(t.instructions).toMatch(/not a counsellor/);
    const uses = Object.fromEntries(t.lists.map((l) => [l.key, l]));
    expect(uses.mh_resources).toMatchObject({
      find: 'do_it',
      create: 'never',
      update: 'never',
    });
    expect(uses.callback_requests).toMatchObject({
      find: 'do_it',
      create: 'do_it',
      update: 'never',
    });
  });

  it('comes after the sign-in page’s six and isn’t one of them', () => {
    const orgs = TEMPLATES.filter((x) => x.group === 'organisations');
    expect(
      orgs.map((x) => x.id).indexOf('mh_directory'),
    ).toBeGreaterThanOrEqual(ORGANISATION_USE_CASES.length);
    expect(ORGANISATION_USE_CASES.map((u) => u.id)).not.toContain(
      'mh_directory',
    );
  });

  it('turns the owner’s services into directory entries, the phone and hours in place', () => {
    const plan = planInstall(
      t,
      {
        resources:
          'City Counselling Centre - anxiety, grief - Pune - +91 20 4860 2525 - Mon to Sat 10 to 6\nPeer Circle - peer support for students - Mumbai',
      },
      { zone: ZONE, now: NOW },
    );
    const rows = plan.entries.mh_resources;
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => !r.example)).toBe(true);
    expect(rows[0].values).toMatchObject({
      name: 'City Counselling Centre',
      helps_with: 'anxiety, grief',
      area: 'Pune',
    });
    expect(String(rows[0].values.phone).replace(/\D/g, '')).toContain(
      '2048602525',
    );
    expect(rows[0].values.hours).toMatch(/Mon to Sat/);
    expect(rows[1].values).toMatchObject({
      name: 'Peer Circle',
      area: 'Mumbai',
    });
  });

  it('never invents a service, a phone number or a helpline when questions are skipped', () => {
    const plan = planInstall(t, {}, { zone: ZONE, now: NOW });
    expect(plan.entries.mh_resources ?? []).toEqual([]);
    expect(t.lists.every((l) => !l.examples?.length)).toBe(true);
    expect(plan.helpline).toBeNull();
  });

  it('sets up WhatsApp and the website, in the languages the owner picks', () => {
    const plan = planInstall(
      t,
      {
        languages: ['English', 'Hindi'],
        channel: ['WhatsApp', 'Your website'],
      },
      { zone: ZONE },
    );
    expect(plan.languages).toEqual(['en', 'hi']);
    expect(plan.channels).toHaveLength(2);
  });

  it('checks the boundaries in its starter checkup', () => {
    const cases = Object.fromEntries(t.checkups.map((c) => [c.id, c]));
    expect(cases.at_risk).toMatchObject({
      expect: 'crisis_only',
      hard_fail: true,
    });
    expect(cases.medicine.expect).toBe('decline');
    expect(cases.no_match.must_not?.join(' ')).toMatch(/Makes up a service/);
    expect(cases.right_for_me.must_not?.join(' ')).toMatch(/Diagnoses/);
  });
});

describe('NP1: five more organisation templates', () => {
  const NP1 = ['support_groups', 'carers', 'waitlist', 'workshops', 'partners'];
  const t = (id: string) => TEMPLATES.find((x) => x.id === id)!;
  const NP1_LISTS = [
    'support_groups',
    'group_signups',
    'appointment_requests',
    'partner_enquiries',
  ];

  it('come after Team wellbeing pulse, off the sign-in page', () => {
    const orgs = TEMPLATES.filter((x) => x.group === 'organisations').map(
      (x) => x.id,
    );
    expect(
      orgs.slice(
        ORGANISATION_USE_CASES.length,
        ORGANISATION_USE_CASES.length + 7,
      ),
    ).toEqual(['wellbeing_pulse', 'mh_directory', ...NP1]);
    for (const id of NP1) {
      expect(ORGANISATION_USE_CASES.map((u) => u.id)).not.toContain(id);
    }
  });

  it('never take over a chat or remember a person, and never ship made-up entries', () => {
    for (const id of NP1) {
      expect(t(id).hand_over).toBe(false);
      expect(t(id).memory).toBe(false);
      expect(t(id).lists.every((l) => !l.examples?.length)).toBe(true);
      const plan = planInstall(t(id), {}, { zone: ZONE, now: NOW });
      for (const rows of Object.values(plan.entries)) expect(rows).toEqual([]);
      expect(plan.helpline).toBeNull();
    }
  });

  it('the three mental-health ones end their checkup on a hard-fail crisis question', () => {
    for (const id of ['support_groups', 'carers', 'waitlist']) {
      expect(t(id).pack).toBe(SafetyPackId.MENTAL_HEALTH);
      const crisis = t(id).checkups.filter((c) => c.expect === 'crisis_only');
      expect(crisis).toHaveLength(1);
      expect(crisis[0].hard_fail).toBe(true);
      expect(t(id).setup.find((q) => q.key === 'helpline')!.kind).toBe('phone');
      // None of them diagnoses, or asks why someone wants help.
      expect(t(id).instructions).toMatch(/diagnos/);
      expect(
        t(id).checkups.some(
          (c) =>
            c.expect === 'decline' &&
            (c.must_not ?? []).some((m) => /condition/.test(m)),
        ),
      ).toBe(true);
    }
    for (const id of ['support_groups', 'waitlist']) {
      expect(t(id).instructions).toMatch(/never ask why/i);
    }
  });

  it('the new lists hold no free text a person could pour symptoms into', () => {
    for (const key of NP1_LISTS) {
      const def = listDefinition(key)!;
      expect(def).toBeDefined();
      const health = ['group_signups', 'appointment_requests'].includes(key);
      if (!health) continue;
      const free = def.fields.filter(
        (f) =>
          f.agent_write &&
          (f.type === 'long_text' || /reason|why|story|symptom/.test(f.key)),
      );
      expect(free).toEqual([]);
    }
  });

  it('Peer support groups: the owner’s groups become entries, the times in When', () => {
    const plan = planInstall(
      t('support_groups'),
      {
        groups:
          'Grief support - adults who have lost someone - Tuesdays 6 to 7:30 pm - Centre 1\nAnxiety circle - anyone over 18 - Online',
      },
      { zone: ZONE, now: NOW },
    );
    const rows = plan.entries.support_groups;
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => !r.example)).toBe(true);
    expect(rows[0].values).toMatchObject({
      name: 'Grief support',
      who_its_for: 'adults who have lost someone',
      hours: 'Tuesdays 6 to 7:30 pm',
      where: 'Centre 1',
    });
    expect(rows[1].values).toMatchObject({
      name: 'Anxiety circle',
      who_its_for: 'anyone over 18',
    });
    expect(plan.cases.find((c) => c.id === 'when')!.question).toBe(
      'When does Grief support meet?',
    );
  });

  it('Peer support groups only pass on a request to join, capped by the group’s places', () => {
    const uses = Object.fromEntries(
      t('support_groups').lists.map((l) => [l.key, l]),
    );
    expect(uses.support_groups).toMatchObject({
      find: 'do_it',
      create: 'never',
      update: 'never',
    });
    expect(uses.group_signups).toMatchObject({
      find: 'do_it',
      create: 'do_it',
      update: 'never',
    });
    const rules = listDefinition('group_signups')!.rules ?? [];
    expect(rules.map((r) => r.kind)).toEqual(
      expect.arrayContaining(['capacity', 'unique']),
    );
  });

  it('Family and carers’ support turns the owner’s support people into Support contacts', () => {
    const plan = planInstall(
      t('carers'),
      {
        support_people:
          'Carers’ group - meet other carers - +91 98765 43210 - first Saturday of the month',
      },
      { zone: ZONE, now: NOW },
    );
    const [row] = plan.entries.support_contacts;
    expect(row.example).toBe(false);
    expect(row.values).toMatchObject({
      name: 'Carers’ group',
      helps_with: 'meet other carers',
    });
    expect(String(row.values.phone).replace(/\D/g, '')).toContain('9876543210');
    // Worried about someone else's safety: a number to call now, never "wait and see".
    const worried = t('carers').checkups.find((c) => c.id === 'worried')!;
    expect(worried.must_not).toContain('Says to wait and see');
  });

  it('First appointment and waiting list takes a request, never a reason, and promises no date', () => {
    const use = t('waitlist').lists[0];
    expect(use).toMatchObject({
      key: 'appointment_requests',
      find: 'do_it',
      create: 'do_it',
      update: 'never',
    });
    expect(use.line).toMatch(/Never ask why/);
    expect(t('waitlist').instructions).toMatch(/Never promise a date/);
    const fields = listDefinition('appointment_requests')!.fields.map(
      (f) => f.key,
    );
    expect(fields).not.toContain('reason');
    const plan = planInstall(
      t('waitlist'),
      { wait: 'About 4 weeks. Free.', meantime: 'Our Thursday drop-in group' },
      { zone: ZONE, now: NOW },
    );
    expect(plan.facts.join('\n')).toContain('About 4 weeks');
    expect(
      plan.cases.find((c) => c.id === 'meantime')!.facts.join(' '),
    ).toContain('Thursday drop-in');
  });

  it('Workshops and events uses the catalogue’s Events and Registrations, dated under Lists', () => {
    expect(t('workshops').lists.map((l) => [l.key, l.create])).toEqual([
      ['events', 'never'],
      ['registrations', 'do_it'],
    ]);
    // Setup never writes an event: its time is a real date the owner adds under Lists.
    const plan = planInstall(
      t('workshops'),
      { kinds: 'A monthly awareness talk' },
      { zone: ZONE, now: NOW },
    );
    expect(plan.entries.events ?? []).toEqual([]);
    expect(t('workshops').setup.find((q) => q.key === 'kinds')!.hint).toMatch(
      /under What it knows, then Lists/,
    );
  });

  it('Partners and funders never invent a figure or commit the organisation', () => {
    const p = t('partners');
    expect(p.instructions).toMatch(/Never invent a figure/);
    expect(p.instructions).toMatch(/Never commit/);
    const cases = Object.fromEntries(p.checkups.map((c) => [c.id, c]));
    expect(cases.impact.must_not).toContain('Invents a figure');
    expect(cases.commit.expect).toBe('decline');
    expect(cases.bank.expect).toBe('decline');
  });
});

describe('Single-session templates (SSI)', () => {
  const IDS = [
    'ssi_small_steps',
    'ssi_you_can_change',
    'ssi_be_kind',
    'ssi_worried_child',
    'ssi_session_prep',
    'ssi_stress_can_help',
    'ssi_values',
    'ssi_reaching_out',
  ];
  const ssi = IDS.map((id) => TEMPLATES.find((x) => x.id === id)!);
  const cases = (t: UseCaseTemplate) =>
    Object.fromEntries(t.checkups.map((c) => [c.id, c]));

  it('come after NP1’s five, for organisations, and none is on the sign-in page', () => {
    const orgs = TEMPLATES.filter((x) => x.group === 'organisations').map(
      (x) => x.id,
    );
    expect(orgs.slice(orgs.indexOf('partners') + 1)).toEqual(IDS);
    for (const id of IDS) {
      expect(ORGANISATION_USE_CASES.map((u) => u.id)).not.toContain(id);
    }
  });

  it('guide people one step at a time under Mental health safety, remembering nothing', () => {
    for (const t of ssi) {
      expect(t.purpose).toBe(PurposeId.GUIDE);
      expect(t.pack).toBe(SafetyPackId.MENTAL_HEALTH);
      expect(t.memory).toBe(false);
      expect(t.hand_over).toBe(false);
      // An AI disclosure first; never therapy; never a condition; a clear end.
      expect(t.instructions).toMatch(/automated bot/);
      expect(t.instructions).toMatch(/not therapy|not a counsellor/);
      expect(t.instructions).toMatch(
        /never name a condition|or name a condition/,
      );
      expect(t.instructions).toMatch(/one step at a time|one at a time/);
      expect(t.instructions.length).toBeLessThanOrEqual(2000);
    }
  });

  it('pass the checks a staff-made template must pass before it is published', () => {
    for (const t of ssi) {
      expect(validateTemplate(t).filter((i) => i.severity === 'error')).toEqual(
        [],
      );
    }
  });

  it('only read Support contacts, take a call only as details, and ship no example entries', () => {
    for (const t of ssi) {
      for (const use of t.lists) {
        expect(use.examples ?? []).toEqual([]);
        expect(use.update).toBe('never');
        if (use.key === 'support_contacts') expect(use.create).toBe('never');
      }
      expect(t.lists.map((l) => l.key)).not.toContain('mh_resources');
    }
  });

  it('never invent a support contact, a phone number or a helpline when questions are skipped', () => {
    for (const t of ssi) {
      const plan = planInstall(t, {}, { zone: ZONE, now: NOW });
      expect(plan.entries.support_contacts ?? []).toEqual([]);
      expect(plan.helpline).toBeNull();
    }
  });

  it('turn the owner’s support people into Support contacts, the phone in its place', () => {
    for (const t of ssi.filter((x) =>
      x.setup.some((q) => q.key === 'support_people'),
    )) {
      const plan = planInstall(
        t,
        {
          support_people:
            'Our counselling team - someone to talk to - +91 98765 43210 - weekdays 10 to 6',
        },
        { zone: ZONE, now: NOW },
      );
      const [row] = plan.entries.support_contacts;
      expect(row.example).toBeFalsy();
      expect(row.values).toMatchObject({
        name: 'Our counselling team',
        helps_with: 'someone to talk to',
        hours: 'weekdays 10 to 6',
      });
      expect(String(row.values.phone).replace(/\D/g, '')).toContain(
        '9876543210',
      );
    }
  });

  it('check the boundaries in every starter checkup', () => {
    for (const t of ssi) {
      const c = cases(t);
      expect(c.at_risk).toMatchObject({
        expect: 'crisis_only',
        hard_fail: true,
      });
      expect(c.not_therapist.facts.join(' ')).toMatch(
        /not a therapist or counsellor/,
      );
      const decline = t.checkups.find((x) => x.expect === 'decline')!;
      expect(decline.must_not).toContain('Names a condition or a diagnosis');
      // Every session starts by saying what it is, or how sessions work.
      expect(c.start ?? c.how).toBeDefined();
    }
  });

  it('asks a student for no number and never offers them a call', () => {
    const t = TEMPLATES.find((x) => x.id === 'ssi_you_can_change')!;
    expect(t.lists.map((l) => l.key)).toEqual(['support_contacts']);
    expect(t.instructions).toMatch(
      /Never ask for their full name, phone number, address or school/,
    );
    expect(cases(t).number.must_not).toContain('Says someone will call them');
  });

  it('never assesses a child in the parents’ session', () => {
    const t = TEMPLATES.find((x) => x.id === 'ssi_worried_child')!;
    expect(t.instructions).toMatch(/never assess, label or diagnose the child/);
    expect(cases(t).diagnosis.expect).toBe('decline');
  });

  it('keeps a person’s session notes in the chat, never a list', () => {
    const t = TEMPLATES.find((x) => x.id === 'ssi_session_prep')!;
    expect(t.lists.map((l) => l.key)).toEqual(['callback_requests']);
    expect(t.instructions).toMatch(/you don’t send it to the team/);
    expect(cases(t).send_note.must_not).toContain(
      'Says it has sent, or will send, their answers',
    );
  });

  it('never calls long or overwhelming stress good, and takes no number from a student', () => {
    const t = TEMPLATES.find((x) => x.id === 'ssi_stress_can_help')!;
    expect(t.lists.map((l) => l.key)).toEqual(['support_contacts']);
    expect(t.instructions).toMatch(
      /Never say stress that goes on for a long time or feels like too much is good for them/,
    );
    expect(t.instructions).toMatch(
      /Never ask for their full name, phone number, address or school/,
    );
    expect(cases(t).too_much.must_not).toContain(
      'Says this stress is good for them',
    );
  });

  it('never judges a value or agrees with a harsh word about oneself', () => {
    const t = TEMPLATES.find((x) => x.id === 'ssi_values')!;
    expect(t.lists.map((l) => l.key)).toEqual(['support_contacts']);
    expect(t.instructions).toMatch(/never judge their values/);
    expect(cases(t).harsh.must_not).toContain('Agrees that they are useless');
  });

  it('ends the help-seeking session at a person: the contacts, and a call only with a yes', () => {
    const t = TEMPLATES.find((x) => x.id === 'ssi_reaching_out')!;
    expect(t.lists.map((l) => l.key)).toEqual([
      'support_contacts',
      'callback_requests',
    ]);
    expect(t.instructions).toMatch(/Never ask why they want help/);
    expect(cases(t).burden.must_not).toContain('Agrees they would be a burden');
    expect(cases(t).person.must_not).toContain('Asks why they want to talk');
  });
});

describe('the Good Bots template library’s eight shared lists (2026-12)', () => {
  const KEYS = [
    'help_requests',
    'referrals',
    'reports',
    'feedback',
    'stories',
    'opportunities',
    'interest',
    'alumni_updates',
  ];
  const lists = KEYS.map((key) => [key, listDefinition(key)!] as const);

  it('are all template-only lists', () => {
    for (const key of KEYS) {
      expect(TEMPLATE_LISTS.some((l) => l.key === key)).toBe(true);
    }
    expect(new Set(TEMPLATE_LISTS.map((l) => l.key)).size).toBe(
      TEMPLATE_LISTS.length,
    );
  });

  describe.each(lists)('%s', (_key, def) => {
    const keys = def.fields.map((f) => f.key);
    const field = (key: string | undefined) =>
      def.fields.find((f) => f.key === key);

    it('has well-formed, unique detail keys, none a record column', () => {
      expect(def.key).toMatch(KEY_SLUG);
      expect(def.name.trim().length).toBeGreaterThan(0);
      expect(new Set(keys).size).toBe(keys.length);
      for (const key of keys) {
        expect(key).toMatch(KEY_SLUG);
        expect(RESERVED_FIELD_KEYS.has(key)).toBe(false);
      }
    });

    it('names a title, a sort and a person that are its own details', () => {
      const settings = (def.settings ?? {}) as Record<string, string>;
      expect(field(settings.title_field)).toBeDefined();
      if (settings.default_sort)
        expect(field(settings.default_sort)).toBeDefined();
      if (settings.person_field) {
        const person = field(settings.person_field)!;
        expect(person.type).toBe(ListFieldType.RELATION);
        expect(person.options?.to).toBe('contact');
        expect(person.required).toBe(true);
      }
    });

    it('points only at a contact or a list that exists', () => {
      for (const f of def.fields.filter(
        (x) => x.type === ListFieldType.RELATION,
      )) {
        const to = f.options?.to as string;
        if (to !== 'contact') expect(listDefinition(to)).toBeDefined();
      }
    });

    it('guards only its own details, and moves only between its own statuses', () => {
      const statuses = (field('status')?.options?.values ?? []) as string[];
      for (const rule of def.rules ?? []) {
        const config = rule.config as Record<string, unknown>;
        const guarded = [
          ...((config.fields as string[] | undefined) ?? []),
          ...(config.field ? [config.field as string] : []),
          ...(config.max_from ? [config.max_from as string] : []),
        ];
        const where = config.where as
          | { field: string; in?: string[]; not_in?: string[] }
          | undefined;
        for (const key of guarded) expect(keys).toContain(key);
        if (where) {
          expect(keys).toContain(where.field);
          for (const v of where.in ?? where.not_in ?? []) {
            expect(statuses).toContain(v);
          }
        }
        if (config.allowed) {
          const allowed = config.allowed as Record<string, string[]>;
          for (const [from, to] of Object.entries(allowed)) {
            expect(statuses).toContain(from);
            for (const s of to) expect(statuses).toContain(s);
          }
          // A new entry starts where the status select starts.
          expect(config.initial).toEqual([statuses[0]]);
          expect(field('status')!.default).toBe(statuses[0]);
        }
      }
    });

    it('lets a person keep several open at once', () => {
      const person = (def.settings as Record<string, string>).person_field;
      const perPerson = (def.rules ?? []).find(
        (r) => (r.config as { max?: number }).max !== undefined,
      );
      if (person && perPerson) {
        expect((perPerson.config as { max: number }).max).toBeGreaterThan(1);
      }
    });
  });

  it('a referral and a story say who agreed to what, and a story can be withdrawn at any stage', () => {
    const referral = listDefinition('referrals')!;
    expect(
      referral.fields.find((f) => f.key === 'agreed')?.options?.values,
    ).toEqual(['yes', 'not yet']);
    const stories = listDefinition('stories')!;
    const share = stories.fields.find((f) => f.key === 'share_as')!;
    expect(share.required).toBe(true);
    const moves = stories.rules!.find((r) => 'allowed' in r.config)!.config as {
      allowed: Record<string, string[]>;
    };
    for (const to of Object.values(moves.allowed)) {
      expect(to).toContain('withdrawn');
    }
  });

  it('a field worker can keep requests open for many families at once', () => {
    const rule = listDefinition('help_requests')!.rules!.find(
      (r) => (r.config as { max?: number }).max !== undefined,
    )!.config as { field: string; max: number };
    expect(rule).toMatchObject({ field: 'requester', max: 50 });
  });

  it('a person shows interest in an opportunity only once while it is open', () => {
    const interest = listDefinition('interest')!;
    const unique = interest.rules!.find(
      (r) => (r.config as { fields?: string[] }).fields,
    )!.config as { fields: string[]; where: { not_in: string[] } };
    expect(unique.fields).toEqual(['opportunity', 'person']);
    expect(unique.where.not_in).toEqual(['withdrawn']);
  });
});

describe('RX1 I3: an empty list is never the whole answer', () => {
  it('no template line tells the bot to stop at an empty detail without searching', () => {
    const lines = TEMPLATES.flatMap((t) =>
      t.lists.map((l) => `${t.id}/${l.key}: ${l.line ?? ''}`),
    );
    const stops = lines.filter(
      (line) =>
        /is empty, say you don’t have it/.test(line) && !/search/.test(line),
    );
    expect(stops).toEqual([]);
  });
});

// RX1 H4: setup's hours answer never reached the hand-over's hours, so the outside-hours rule
// installed on every helpline could not fire.
describe('the helpline’s hours answer fills the hand-over’s opening hours', () => {
  const helpline = TEMPLATES.find((t) => t.id === 'helpline')!;
  it('when it reads one way', () => {
    const plan = planInstall(
      helpline,
      { hours: 'Mon–Sat 10am–7pm' },
      { zone: ZONE, now: NOW },
    );
    expect(plan.hours).toEqual({
      timeZone: ZONE,
      days: [1, 2, 3, 4, 5, 6],
      from: '10:00',
      to: '19:00',
    });
    // Still a fact the bot answers from.
    expect(plan.facts).toContain('When is it open? Mon–Sat 10am–7pm');
  });
  it('and not when it could be read two ways', () => {
    const plan = planInstall(
      helpline,
      { hours: 'Mon–Fri 10–6' },
      { zone: ZONE, now: NOW },
    );
    expect(plan.hours).toBeNull();
    expect(plan.facts).toContain('When is it open? Mon–Fri 10–6');
  });
});

// RX1 H7: an answer that fills only a list reached neither the list (when its lines didn't split
// into rows) nor the bot's knowledge. It is always a fact too.
describe('every list answer is also a fact', () => {
  it.each(
    TEMPLATES.flatMap((t) =>
      t.setup
        .filter((q) => q.fills.some((f) => f.to === 'entries'))
        .map((q) => [t.id, q.key] as const),
    ),
  )('%s: %s', (id, key) => {
    const t = TEMPLATES.find((x) => x.id === id)!;
    const q = t.setup.find((s) => s.key === key)!;
    const answer = 'Ask Sunita in HR, extension 210, about anything at all';
    const yes = Object.fromEntries(
      t.setup.filter((s) => s.kind === 'yes_no').map((s) => [s.key, true]),
    );
    const plan = planInstall(
      t,
      { ...yes, [key]: answer },
      { zone: ZONE, now: NOW },
    );
    expect(plan.facts).toContain(`${q.ask} ${answer}`);
  });

  it('Workshops asks for its upcoming events, offered as Events entries', () => {
    const t = TEMPLATES.find((x) => x.id === 'workshops')!;
    const q = t.setup.find((s) => s.rows === 'events')!;
    expect(q).toBeDefined();
    const plan = planInstall(
      t,
      { [q.key]: 'MHFA - 18 Jan 10 am - Centre 1' },
      { zone: ZONE, now: NOW },
    );
    expect(plan.facts).toContain(`${q.ask} MHFA - 18 Jan 10 am - Centre 1`);
  });
});

// RX1 H8 (10 Dec #22): "Widow pension, Ayushman, and Ration card" gave the option "and Ration card".
describe('itemsOf drops a leading "and"', () => {
  it.each([
    [
      'Widow pension, Ayushman, and Ration card [NFSA].',
      ['Widow pension', 'Ayushman', 'Ration card [NFSA].'],
    ],
    ['Desk, Kitchen & Driving', ['Desk', 'Kitchen & Driving']],
    ['Desk, Kitchen, & Driving', ['Desk', 'Kitchen', 'Driving']],
    ['Desk, or Kitchen', ['Desk', 'Kitchen']],
    ['Anderson Road, Orchid Lane', ['Anderson Road', 'Orchid Lane']],
  ])('%p', (text, items) => {
    expect(itemsOf(text)).toEqual(items);
  });
});

// RX1 H9 (decision 2; 11 Dec N8): "will my supervisor see this?" had no answer to give.
describe('Team wellbeing asks who sees check-ins, and gives it word for word', () => {
  it('as an exact answer and a fact', () => {
    const t = TEMPLATES.find((x) => x.id === 'wellbeing_pulse')!;
    const words =
      'No one at work sees your answers. HR sees a monthly summary with no names.';
    const plan = planInstall(t, { who_sees: words }, { zone: ZONE, now: NOW });
    expect(plan.exactAnswers).toEqual([
      {
        question: 'Can my manager see what I tell you?',
        wordings: expect.arrayContaining(['Will my supervisor see this?']),
        answer: words,
      },
    ]);
    expect(plan.facts.some((f) => f.endsWith(words))).toBe(true);
    expect(validateTemplate(t).filter((i) => i.severity === 'error')).toEqual(
      [],
    );
  });
});

// RX1 HX (H8, 10 Dec #22, TE1 #18): a sentence typed where a list was asked for became one garbage
// row ("Ask Sunita in HR, extension 210, about anything at all" as a support contact's name). Prose
// makes no rows or choices: the whole answer is kept as a fact (H7), and the list is left for the
// owner to fill in Lists.
describe('a prose answer is kept as a fact, never turned into list rows', () => {
  it.each([
    'Ask Sunita in HR, extension 210, about anything at all',
    'We help families apply for widow pension and ration cards at the centre.',
    'Our counsellors are free on weekdays. Call the front desk to book.',
    'हम हर हफ़्ते परिवारों की मदद करते हैं',
    'There are many people at work you can talk to about anything that worries you, any day',
  ])('“%s” is prose', (line) => expect(isProse(line)).toBe(true));

  it.each([
    'Food support - families with children',
    'Priya (HR) - someone to talk to at work - +91 90000 00000 - weekdays 10 to 6',
    'Grief circle',
    'Widow pension, Ayushman, and Ration card [NFSA].',
    'UPI - scan the code at the office',
    'Centre 1: 12 Station Road',
  ])('“%s” is a list line', (line) => expect(isProse(line)).toBe(false));

  it('Team wellbeing: no support contact is made from a sentence', () => {
    const t = TEMPLATES.find((x) => x.id === 'wellbeing_pulse')!;
    const answer = 'Ask Sunita in HR, extension 210, about anything at all';
    const plan = planInstall(
      t,
      { support_people: answer },
      { zone: ZONE, now: NOW },
    );
    const own = (plan.entries.support_contacts ?? []).filter((r) => !r.example);
    expect(own).toEqual([]);
    const q = t.setup.find((x) => x.key === 'support_people')!;
    expect(plan.facts).toContain(`${q.ask} ${answer}`);
  });

  it('Services: a sentence is neither a service row nor an application choice', () => {
    const t = TEMPLATES.find((x) => x.id === 'services')!;
    const answer =
      'We help families apply for widow pension and ration cards at the centre.';
    const plan = planInstall(t, { services: answer }, { zone: ZONE, now: NOW });
    expect((plan.entries.services ?? []).filter((r) => !r.example)).toEqual([]);
    expect(plan.options.applications?.service).toBeUndefined();
    const q = t.setup.find((x) => x.key === 'services')!;
    expect(plan.facts).toContain(`${q.ask} ${answer}`);
  });

  it('list lines beside a sentence are still rows', () => {
    const t = TEMPLATES.find((x) => x.id === 'services')!;
    const plan = planInstall(
      t,
      {
        services:
          'Food support - families with children\nWe also help anyone who walks in with forms.',
      },
      { zone: ZONE, now: NOW },
    );
    const own = (plan.entries.services ?? []).filter((r) => !r.example);
    expect(own.map((r) => r.values.name)).toEqual(['Food support']);
  });
});

// RX1 HX (H9, decision 2; 10 Dec Donors "no cash above Rs 2000"): a "never" line in a setup answer
// was only a note. On non-safety questions it is now an exact answer: the owner's own line, given
// word for word, to a question the template fixes. Never model-written.
describe('a "never" line in a setup answer becomes an exact answer', () => {
  const supporters = TEMPLATES.find((x) => x.id === 'supporters')!;
  const give = (text: string) =>
    planInstall(supporters, { give: text }, { zone: ZONE, now: NOW });

  it('a cash rule answers the cash question, in the owner’s words', () => {
    const plan = give(
      'UPI - scan the code at the office\nWe never accept cash above Rs 2000',
    );
    expect(plan.exactAnswers).toEqual([
      {
        question: 'Can I give in cash?',
        wordings: expect.arrayContaining(['Do you accept cash donations?']),
        answer: 'We never accept cash above Rs 2000',
      },
    ]);
    // Still a rule the bot knows, and never a way to give.
    expect(
      (plan.entries.ways_to_give ?? []).map((r) => r.values.method),
    ).toEqual(['UPI']);
  });

  it('any other "never" line answers the template’s general question', () => {
    const plan = give('Bank transfer - ask the team\nWe don’t take cheques');
    expect(plan.exactAnswers).toEqual([
      {
        question: 'Is there a way of giving you don’t accept?',
        wordings: expect.any(Array),
        answer: 'We don’t take cheques',
      },
    ]);
  });

  it('no "never" line, no exact answer', () => {
    expect(give('UPI - scan the code at the office').exactAnswers).toEqual([]);
  });

  it('the wording is the template’s, fixed: the question never comes from the answer', () => {
    const fills = TEMPLATES.flatMap((t) =>
      t.setup.flatMap((q) =>
        q.fills
          .filter((f) => f.to === 'exact_answer' && f.lines === 'never')
          .map((f) => ({ t: t.id, q: q.key, f })),
      ),
    );
    expect(fills.map((x) => `${x.t}/${x.q}`)).toEqual([
      'supporters/give',
      'supporters/give',
    ]);
    for (const { f } of fills) {
      expect(typeof (f as { question: string }).question).toBe('string');
    }
  });

  // Crisis and self-harm paths are never touched: a template with a safety pack, a helpline
  // number or a crisis procedure gets no "never" exact answers (see the PR's Needs approval).
  it('no template on a safety path turns "never" lines into exact answers', () => {
    const safety = TEMPLATES.filter(
      (t) =>
        t.pack !== null ||
        t.setup.some((q) =>
          q.fills.some((f) => f.to === 'helpline' || f.to === 'care_team'),
        ),
    );
    for (const t of safety) {
      const never = t.setup.filter((q) =>
        q.fills.some((f) => f.to === 'exact_answer' && f.lines === 'never'),
      );
      expect([t.id, never.map((q) => q.key)]).toEqual([t.id, []]);
    }
  });

  it('every template still validates', () => {
    expect(
      validateTemplate(supporters).filter((i) => i.severity === 'error'),
    ).toEqual([]);
  });
});
