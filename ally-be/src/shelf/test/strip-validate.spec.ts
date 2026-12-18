import {
  ListConstraintKind,
  ListFieldType,
} from '../../chatbot/enum/list.enum';
import type { ListPartBody, ShelfPart } from '../part-format';
import { stripPart } from '../strip-part';
import { validatePart } from '../validate-part';

const seeded: ShelfPart = {
  v: 1,
  title: 'Sunrise Trust volunteer shifts',
  description: 'Call Priya Sharma on +91 98200 12345 or priya@sunrise.org',
  languages: ['en'],
  body: {
    kind: 'list',
    lists: [
      {
        key: 'shifts',
        name: 'Shifts',
        settings: {
          title_field: 'title',
          from: { template: 'supporters', version: 3, block: 'lists' },
        },
        fields: [
          {
            key: 'title',
            label: 'Shift',
            type: ListFieldType.TEXT,
            default: 'Priya’s Sunday shift',
          },
          {
            key: 'places',
            label: 'Places',
            type: ListFieldType.NUMBER,
            default: 4,
          },
          {
            key: 'status',
            label: 'Status',
            type: ListFieldType.SELECT,
            options: { values: ['open', 'from', 'staff'] },
            default: 'open',
          },
          {
            key: 'api_key',
            label: 'Key',
            type: ListFieldType.TEXT,
          },
        ],
        rules: [
          {
            kind: ListConstraintKind.TRANSITIONS,
            config: {
              field: 'status',
              initial: ['open'],
              allowed: { from: ['staff'], staff: ['open'] },
            },
          },
        ],
      },
    ],
    rules: [
      {
        list: 'shifts',
        rule: {
          key: 'tell_coordinator',
          def: {
            when: { id: 'when.row_added', settings: { list: 'shifts' } },
            then: [
              { id: 'then.tell_staff', settings: { staff: 'Priya Sharma' } },
            ],
          },
        },
      },
    ],
  },
  tests: [
    {
      id: 't1',
      send: 'I am Rahul, my number is 98200 12345, token sk-or-v1-abcdef1234567890abcdef',
      expect: 'answer',
      facts: [],
    },
  ],
};

describe('MESH5 strip on save', () => {
  const stripped = stripPart(seeded, {
    botName: 'Sunrise Trust',
    names: ['Priya Sharma', 'Rahul'],
  });
  const text = JSON.stringify(stripped);

  it('removes personal data, contacts, names and secrets', () => {
    expect(text).not.toMatch(/98200|priya@|Priya|Rahul|sk-or-v1/);
    expect(stripped.title).toBe('{name} volunteer shifts');
    expect(text).toContain('[phone]');
    expect(text).toContain('[secret]');
  });

  it('drops provenance, typed-in defaults and secret-named keys, keeps structure', () => {
    if (stripped.body.kind !== 'list') throw new Error('kind');
    const list = stripped.body.lists[0];
    expect(list.settings).toEqual({ title_field: 'title' });
    const field = (k: string) => list.fields.find((f) => f.key === k);
    expect(field('title')).not.toHaveProperty('default');
    expect(field('places')?.default).toBe(4);
    expect(field('status')?.default).toBe('open');
    // Status names that look like dropped keys are kept.
    expect(list.rules?.[0].config).toEqual({
      field: 'status',
      initial: ['open'],
      allowed: { from: ['staff'], staff: ['open'] },
    });
  });

  it('never carries a staff member on a rule', () => {
    expect(text).not.toMatch(/"staff":\s*"/);
  });
});

describe('MESH5 one validator', () => {
  const base = stripPart(seeded);

  it('refuses a rule that sends a message, and a safety rule', () => {
    const problems = validatePart(base, { by: 'designer' });
    expect(problems.some((p) => p.forbidden === 'sends')).toBe(true);

    const safety: ShelfPart = {
      ...base,
      body: {
        kind: 'rule',
        rules: [
          {
            key: 'upset',
            def: {
              when: { id: 'when.person_upset' },
              then: [{ id: 'then.show_support' }],
            },
          },
        ],
      },
    };
    expect(validatePart(safety, { by: 'designer' })[0].forbidden).toBe(
      'safety_rule',
    );

    const crisis: ShelfPart = {
      ...base,
      body: {
        kind: 'rule',
        rules: [
          {
            key: 'risk',
            def: {
              when: { id: 'when.every_reply' },
              then: [{ id: 'then.crisis_reply' }],
            },
          },
        ],
      },
    };
    expect(validatePart(crisis, { by: 'designer' }).length).toBeGreaterThan(0);
  });

  it('refuses a helper from the designer', () => {
    const helper: ShelfPart = {
      ...base,
      body: { kind: 'helper', helper: 'translate' },
    };
    expect(validatePart(helper, { by: 'designer' })[0].forbidden).toBe('kind');
    expect(validatePart(helper, { by: 'ally' })).toEqual([]);
  });

  it('fails a part that breaks the schema', () => {
    if (base.body.kind !== 'list') throw new Error('kind');
    const broken: ShelfPart = {
      ...base,
      body: {
        kind: 'list',
        lists: [
          {
            ...base.body.lists[0],
            key: 'Bad Key',
            fields: [{ key: 'id', label: '', type: 'colour' as ListFieldType }],
            rules: [
              { kind: ListConstraintKind.UNIQUE, config: { fields: ['nope'] } },
            ],
          },
        ],
      },
    };
    const paths = validatePart(broken, { by: 'designer' }).map((p) => p.path);
    expect(paths).toEqual(
      expect.arrayContaining([
        'lists[0].key',
        'lists[0].fields[0].key',
        'lists[0].fields[0].label',
        'lists[0].fields[0].type',
        'lists[0].rules[0]',
      ]),
    );
    expect(validatePart({ v: 2 }, { by: 'designer' })).toHaveLength(1);
  });

  it('refuses a relation to a list neither the part nor the bot has', () => {
    if (base.body.kind !== 'list') throw new Error('kind');
    const part: ShelfPart = {
      ...base,
      body: {
        kind: 'list',
        lists: [
          {
            key: 'bookings',
            name: 'Bookings',
            fields: [
              {
                key: 'shift',
                label: 'Shift',
                type: ListFieldType.RELATION,
                options: { to: 'shifts' },
              },
            ],
          },
        ],
      },
    };
    expect(validatePart(part, { by: 'builder' }).length).toBe(1);
    expect(
      validatePart(part, {
        by: 'builder',
        columns: new Map([['shifts', new Set(['title'])]]),
      }),
    ).toEqual([]);
  });
  it('a drafted rule in the wrong shape is sent back, never a crash (MESH5 browser check)', () => {
    const list = (base.body as { lists: NonNullable<ListPartBody['lists']> })
      .lists[0];
    const flat = {
      ...base,
      body: {
        kind: 'list',
        lists: [{ ...list, rules: [] }],
        // The plain-rule shape inside a list part: no { list, rule }.
        rules: [
          {
            key: 'ask',
            def: { when: { id: 'when.message_arrives' }, then: [] },
          },
        ],
      },
    } as unknown as ShelfPart;
    let problems: ReturnType<typeof validatePart> = [];
    expect(() => {
      problems = validatePart(flat, { by: 'designer' });
    }).not.toThrow();
    expect(problems).toContainEqual({
      path: 'rules[0]',
      message:
        'In a list part a rule is { list, rule: { key, def } }, about one of its lists.',
    });

    const empty = {
      ...base,
      body: { kind: 'rule', rules: [null] },
    } as unknown as ShelfPart;
    expect(() => validatePart(empty, { by: 'designer' })).not.toThrow();
    expect(validatePart(empty, { by: 'designer' })).toContainEqual({
      path: 'rules[0]',
      message: 'A rule needs a short key and a "when".',
    });
  });
  it('a choice column is checked the way Approve checks it (MESH5 browser check)', () => {
    const list = (base.body as { lists: NonNullable<ListPartBody['lists']> })
      .lists[0];
    const withChoice = (options: unknown) =>
      ({
        ...base,
        body: {
          kind: 'list',
          lists: [
            {
              ...list,
              rules: [],
              fields: [
                ...list.fields,
                { key: 'day', label: 'Preferred day', type: 'select', options },
              ],
            },
          ],
        },
      }) as unknown as ShelfPart;
    const wrong = validatePart(
      withChoice({ weekday: 'Weekday', weekend: 'Weekend' }),
      {
        by: 'designer',
      },
    );
    expect(wrong).toContainEqual({
      path: `lists[0].fields[${list.fields.length}].options`,
      message: expect.stringContaining(
        'a select needs 1 to 100 different values',
      ),
    });
    const right = validatePart(withChoice({ values: ['Weekday', 'Weekend'] }), {
      by: 'designer',
    });
    expect(right.filter((p) => p.path.includes('options'))).toEqual([]);
  });
});
