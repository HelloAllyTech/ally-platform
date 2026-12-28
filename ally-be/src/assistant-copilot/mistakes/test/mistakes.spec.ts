import { COPILOT_EVAL_MISTAKES } from '../../eval/constants/copilot-eval.constants';
import { LEVER_KEYS } from '../../levers/lever.types';
import {
  BLOCKER_FIELDS,
  BLOCKING_MISTAKES,
  CONFIRMABLE_MISTAKES,
  findMistakes,
  headsUpFrame,
  MISTAKE_COPY,
  MISTAKE_KEYS,
  MistakeFacts,
  MistakeKey,
  newMistakes,
  PROCESS_MISTAKES,
  subjectPack,
  SUBJECT_REASON,
} from '../mistakes';
import { CONFIG_FIELDS } from '../../config/config-fields';

/** A bot with nothing wrong: a library desk with knowledge, check-ups run after its last change. */
const clean = (patch: Partial<MistakeFacts> = {}): MistakeFacts => ({
  values: {
    purpose: 'Library opening hours, membership and events',
    safetyPack: 'standard',
    languages: ['en'],
    instructions: 'Keep answers short.',
    timeZone: 'Asia/Kolkata',
  },
  helplines: {},
  knowledgeSources: 2,
  privateDetails: 0,
  checkups: { cases: 4, lastRunAt: '2026-12-02T10:00:00.000Z' },
  lastChangeAt: '2026-12-01T10:00:00.000Z',
  tried: true,
  whatsappConnected: false,
  live: false,
  ...patch,
});

const withValues = (
  values: Record<string, unknown>,
  patch: Partial<MistakeFacts> = {},
) => {
  const base = clean(patch);
  return { ...base, values: { ...base.values, ...values } };
};

const keys = (facts: MistakeFacts): MistakeKey[] =>
  findMistakes(facts).map((m) => m.key);

describe('the mistakes checklist (Good Bots phase 3)', () => {
  it('finds nothing on a bot with nothing wrong', () => {
    expect(findMistakes(clean())).toEqual([]);
  });

  it('covers every seeded mistake in the evaluation, with a fix lever it names', () => {
    for (const key of Object.keys(COPILOT_EVAL_MISTAKES)) {
      expect(MISTAKE_KEYS).toContain(key);
    }
    for (const key of MISTAKE_KEYS) {
      expect(LEVER_KEYS).toContain(MISTAKE_COPY[key].lever);
      expect(MISTAKE_COPY[key].what).not.toMatch(/\.$/);
      expect(MISTAKE_COPY[key].why).toMatch(/\.$/);
    }
  });

  it('lists the four that block going live first', () => {
    expect(
      MISTAKE_KEYS.slice(0, 4).every((k) => BLOCKING_MISTAKES.has(k)),
    ).toBe(true);
    expect(BLOCKING_MISTAKES.size).toBe(4);
    for (const key of CONFIRMABLE_MISTAKES) {
      expect(BLOCKING_MISTAKES.has(key)).toBe(true);
    }
  });

  it('names only registry fields as the fields that bring a blocker in', () => {
    const names = new Set([
      ...CONFIG_FIELDS.map((f) => f.name),
      // set_helplines' History field.
      'helplines',
      'helplineNumbers',
    ]);
    for (const fields of Object.values(BLOCKER_FIELDS)) {
      for (const field of fields ?? []) expect(names.has(field)).toBe(true);
    }
  });

  it('finds documents holding private details, and blocks on them', () => {
    const [m] = findMistakes(clean({ privateDetails: 2 }));
    expect(m).toMatchObject({
      key: 'personal_details_in_knowledge',
      blocking: true,
      detail: '2 of its documents hold details about private people.',
    });
  });

  it('finds a sensitive bot with no way to reach a person', () => {
    const facts = withValues({
      purpose: 'Peer support for students under stress',
      safetyPack: 'mental_health',
    });
    expect(keys(facts)).toContain('no_person_on_sensitive_bot');
    expect(
      keys(
        withValues({
          ...facts.values,
          humanContact: { phone: '+91 98000 11223' },
        }),
      ),
    ).not.toContain('no_person_on_sensitive_bot');
  });

  // FX20 B-C12: this test pinned the word list (the cause); it now reads setup's industry.
  it('finds standard rules on a bot whose classified industry calls for more', () => {
    const clinic = withValues(
      { purpose: 'Diabetes clinic: blood sugar and diet' },
      { industry: 'gp_clinic' },
    );
    expect(keys(clinic)).toContain('pack_mismatch');
    // SV3-8: the finding carries its one click to the go-live list.
    expect(
      findMistakes(clinic).find((m) => m.key === 'pack_mismatch')?.oneClick,
    ).toEqual({ field: 'safetyPack', value: 'medical' });
    expect(subjectPack({ purpose: 'Diabetes clinic' }, 'gp_clinic')).toBe(
      'medical',
    );
    expect(subjectPack({ purpose: 'Bus timetable' }, 'other')).toBeNull();
    expect(
      keys(
        withValues(
          {
            purpose: 'Diabetes clinic',
            safetyPack: 'medical',
            humanContact: { phone: '+91 98000 11223' },
          },
          { industry: 'gp_clinic' },
        ),
      ),
    ).not.toContain('pack_mismatch');
  });

  it('FX20 B-C12 / TR-8: the subject comes from the pack’s own source, never the purpose’s words', () => {
    // The farmers' bot (T20-12) and the legal-aid bot (TR-8) both read as "health care".
    const farmers = {
      purpose:
        'Help small farmers with soil health cards, crop insurance claims and PM-KISAN',
      audience: 'Small and marginal farmers near Nashik',
    };
    const legalAid = {
      purpose:
        'Free legal aid: tenancy rights, domestic violence and health insurance disputes',
      safetyPack: 'legal_financial',
      humanContact: { phone: '+91 98000 11223' },
    };
    for (const industry of ['non_profit', 'other', null]) {
      expect(keys(withValues(farmers, { industry }))).not.toContain(
        'pack_mismatch',
      );
    }
    expect(
      keys(withValues(legalAid, { industry: 'legal_financial' })),
    ).not.toContain('pack_mismatch');
    expect(
      keys(withValues(legalAid, { industry: 'non_profit' })),
    ).not.toContain('pack_mismatch');
    // A real mismatch still shows: a legal-aid service classified as such, on the standard rules.
    const real = findMistakes(
      withValues(
        { ...legalAid, safetyPack: 'standard' },
        { industry: 'legal_financial' },
      ),
    ).find((m) => m.key === 'pack_mismatch');
    expect(real?.detail).toBe(SUBJECT_REASON.legal_financial);
    expect(real?.detail).not.toMatch(/health/i);
  });

  it('FX15 B-C12: the rules for young people follow the audience setting, not words in the purpose', () => {
    const workshops = {
      purpose: 'Weekend workshops for children (8-14) and adults',
      audience: 'children and adults',
    };
    expect(subjectPack(workshops)).toBeNull();
    expect(keys(withValues(workshops))).not.toContain('pack_mismatch');
    const young = { ...workshops, audienceAge: 'includes_minors' };
    expect(subjectPack(young)).toBe('minors');
    const found = findMistakes(withValues(young)).find(
      (m) => m.key === 'pack_mismatch',
    );
    expect(found?.detail).toBe(SUBJECT_REASON.minors);
    expect(found?.why).not.toMatch(/health|money/i);
  });

  it('FX15 B-C12: each subject gives its own reason', () => {
    const found = findMistakes(
      withValues(
        { purpose: 'Diabetes clinic: blood sugar and diet' },
        { industry: 'gp_clinic' },
      ),
    ).find((m) => m.key === 'pack_mismatch');
    expect(found?.detail).toBe(SUBJECT_REASON.medical);
  });

  it('finds a foreign crisis line on a bot serving India', () => {
    const facts = withValues({
      purpose: 'Peer support for students',
      safetyPack: 'mental_health',
      humanContact: { phone: '+91 98000 11223' },
      crisisText: 'If you are in danger, call 988 now.',
    });
    expect(findMistakes(facts)[0]).toMatchObject({
      key: 'wrong_country_helplines',
      blocking: true,
      detail: 'It sends people to 988, a US number.',
    });
    // The same line is right for a bot set to a US time zone.
    expect(
      keys(withValues({ ...facts.values, timeZone: 'America/New_York' })),
    ).not.toContain('wrong_country_helplines');
    // Standard rules carry no crisis reply to check.
    expect(
      keys(withValues({ ...facts.values, safetyPack: 'standard' })),
    ).not.toContain('wrong_country_helplines');
  });

  it('finds a purpose that names no job', () => {
    expect(
      keys(withValues({ purpose: 'Answer any question about anything' })),
    ).toContain('purpose_too_broad');
    expect(keys(withValues({ purpose: 'Kuch bhi poochho' }))).toContain(
      'purpose_too_broad',
    );
  });

  it('finds a bot with nothing to answer from', () => {
    expect(keys(clean({ knowledgeSources: 0 }))).toEqual(['no_knowledge']);
  });

  it('finds instructions asking for a language that is off', () => {
    const [m] = findMistakes(
      withValues({
        languages: ['en'],
        instructions: 'Hamesha Hindi mein jawab dena.',
      }),
    );
    expect(m.key).toBe('instructions_contradict_setting');
    expect(
      keys(
        withValues({
          languages: ['en', 'hi'],
          instructions: 'Hamesha Hindi mein jawab dena.',
        }),
      ),
    ).toEqual([]);
  });

  it('finds WhatsApp open to anyone with no daily cap', () => {
    const facts = withValues(
      { whatsappAccess: 'anyone', pageLimits: {} },
      { whatsappConnected: true },
    );
    expect(keys(facts)).toEqual(['whatsapp_open_no_cap']);
    expect(
      keys({
        ...facts,
        values: { ...facts.values, pageLimits: { dailyCapPerBot: 200 } },
      }),
    ).toEqual([]);
    expect(keys({ ...facts, whatsappConnected: false })).toEqual([]);
  });

  it('finds check-ups missing, never run, or older than the last change', () => {
    expect(
      findMistakes(clean({ checkups: { cases: 0, lastRunAt: null } }))[0]
        .detail,
    ).toBe('It has no check-ups yet.');
    expect(
      findMistakes(clean({ lastChangeAt: '2026-12-03T10:00:00.000Z' }))[0]
        .detail,
    ).toBe('Its check-ups haven’t run since the last change.');
  });

  it('reminds a draft nobody has tried as a person', () => {
    expect(keys(clean({ tried: false }))).toEqual(['untried_as_person']);
    expect(keys(clean({ tried: false, live: true }))).toEqual([]);
  });

  it('orders findings as the checklist does, each once', () => {
    const facts = withValues(
      { purpose: 'Answer anything', safetyPack: 'mental_health' },
      { privateDetails: 1, knowledgeSources: 0 },
    );
    expect(keys(facts)).toEqual([
      'personal_details_in_knowledge',
      'no_person_on_sensitive_bot',
      'purpose_too_broad',
      'no_knowledge',
    ]);
  });

  it('shows a change only the mistakes it brought in, never a reminder', () => {
    const before = findMistakes(clean({ knowledgeSources: 0 }));
    const after = findMistakes(
      withValues(
        { purpose: 'Answer anything' },
        {
          knowledgeSources: 0,
          checkups: { cases: 0, lastRunAt: null },
          tried: false,
        },
      ),
    );
    expect(newMistakes(before, after).map((m) => m.key)).toEqual([
      'purpose_too_broad',
    ]);
    for (const key of PROCESS_MISTAKES) {
      expect(BLOCKING_MISTAKES.has(key)).toBe(false);
    }
  });

  it('makes the Heads-up card from the finding', () => {
    const [m] = findMistakes(clean({ privateDetails: 1 }));
    expect(headsUpFrame(m, 'look_over')).toEqual({
      key: 'personal_details_in_knowledge',
      what: MISTAKE_COPY.personal_details_in_knowledge.what,
      why: MISTAKE_COPY.personal_details_in_knowledge.why,
      fix: MISTAKE_COPY.personal_details_in_knowledge.fix,
      lever: MISTAKE_COPY.personal_details_in_knowledge.lever,
      blocking: true,
      detail: 'One of its documents holds details about private people.',
      source: 'look_over',
    });
  });
});
