import { AnalyzeService } from '../analyze.service';
import type { Dataset } from '../analyze.types';
import { Masker } from '../masking';

/**
 * AF3-X step 3 (chunk-af3 §5): seeded names, phones, emails and IDs never appear in what the
 * sandbox receives; tokens are stable within an org and differ across orgs.
 */
const SEEDED = {
  names: [
    'Priya Deshmukh',
    'Rahul Kulkarni',
    'अनिता पाटील',
    'Mohammed Siddiqui',
  ],
  phones: ['+91 98220 11223', '9876543210', '(022) 2345-6789-01'],
  emails: ['priya.d@example.org', 'RAHUL.K@Example.com'],
  ids: ['MU2024CS117', 'VJTI-2023-0456', '123456789012'],
  texts: [
    'I feel very low since my exam, call me on 9876543210',
    'मला खूप एकटं वाटतं',
  ],
};

function dataset(): Dataset {
  return {
    name: 'conversations',
    columns: [
      { key: 'bot', kind: 'keep' },
      { key: 'day', kind: 'keep' },
      { key: 'visitor', kind: 'name' },
      { key: 'phone', kind: 'phone' },
      { key: 'email', kind: 'email' },
      { key: 'roll', kind: 'id' },
      { key: 'first_message', kind: 'text' },
      { key: 'note', kind: 'keep' },
      { key: 'secret', kind: 'drop' },
      { key: 'flags', kind: 'keep' },
    ],
    rows: SEEDED.names.map((name, i) => ({
      bot: 'Covid19 helpline',
      day: `2026-12-0${i + 1}`,
      visitor: name,
      phone: SEEDED.phones[i % SEEDED.phones.length],
      email: SEEDED.emails[i % SEEDED.emails.length],
      roll: SEEDED.ids[i % SEEDED.ids.length],
      first_message: SEEDED.texts[i % SEEDED.texts.length],
      // A kept column that still carries a phone, an email and an ID inside its words.
      note: `called back ${SEEDED.phones[1]}, wrote to ${SEEDED.emails[0]}, roll ${SEEDED.ids[0]}, id ${SEEDED.ids[2]}`,
      secret: 'never sent',
      flags: i,
    })),
  };
}

describe('AF3-X masking', () => {
  const service = new AnalyzeService(null, 'test-secret');

  it('never puts a seeded name, phone, email, ID or free text into the sandbox', () => {
    const { payload } = service.payloadOf('org-a', 'out.number("x", 1)', [
      dataset(),
    ]);
    const sent = JSON.stringify(payload);
    const digitsSent = sent.replace(/\D/g, ' ');
    for (const v of [
      ...SEEDED.names,
      ...SEEDED.emails,
      ...SEEDED.ids,
      ...SEEDED.texts,
      'never sent',
    ]) {
      expect(sent.toLowerCase()).not.toContain(v.toLowerCase());
    }
    for (const p of SEEDED.phones) {
      const d = p.replace(/\D/g, '');
      expect(sent).not.toContain(p);
      expect(digitsSent).not.toContain(d.slice(-10));
    }
    expect(sent).not.toContain('123456789012');
    // What stays: counts, dates, categories.
    expect(sent).toContain('Covid19 helpline');
    expect(sent).toContain('2026-12-01');
    expect(sent).toMatch(/PERSON_[0-9a-f]{10}/);
  });

  it('gives the same value the same token in one org, and a different one in another', () => {
    const a1 = new Masker('s', 'org-a');
    const a2 = new Masker('s', 'org-a');
    const b = new Masker('s', 'org-b');
    expect(a1.token('name', 'Priya Deshmukh')).toBe(
      a2.token('name', ' priya  deshmukh '),
    );
    expect(a1.token('phone', '+91 98765 43210')).toBe(
      a1.token('phone', '9876543210'),
    );
    expect(a1.token('name', 'Priya Deshmukh')).not.toBe(
      b.token('name', 'Priya Deshmukh'),
    );
  });

  it('unmasks only through its own map', () => {
    const m = new Masker('s', 'org-a');
    const t = m.token('name', 'Priya Deshmukh');
    expect(m.unmaskText(`Top visitor: ${t}`)).toBe(
      'Top visitor: Priya Deshmukh',
    );
    expect(new Masker('s', 'org-b').unmaskText(`Top visitor: ${t}`)).toBe(
      `Top visitor: ${t}`,
    );
  });

  it('keeps dates, small numbers and names with a few digits', () => {
    const m = new Masker('s', 'org-a');
    expect(m.scrub('2026-12-01T10:00:00Z')).toBe('2026-12-01T10:00:00Z');
    expect(m.scrub('slot 10am, Covid19, 42 seats')).toBe(
      'slot 10am, Covid19, 42 seats',
    );
  });
});
