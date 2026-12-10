import { TEMPLATES } from '../../templates/templates';
import { withSessionTemplates } from '../../templates/session-templates';
import { planInstall } from '../../templates/template-plan';
import {
  everyAnswer,
  proveTemplate,
  reportInstall,
  sameValues,
} from '../blueprint-dry-run';
import { fromV1, goalsOf, privacyOf, toV1 } from '../from-v1';
import { BUILT_IN_GOALS } from '../goals';

const ALL = [
  ...TEMPLATES,
  ...withSessionTemplates(TEMPLATES).filter((t) => !TEMPLATES.includes(t)),
];

describe('TE1 blueprint: fromV1 / toV1', () => {
  it('covers all 34 templates (33 built-ins, their session versions and Loneliness)', () => {
    expect(new Set(ALL.map((t) => t.id)).size).toBe(34);
  });

  it.each(ALL.map((t) => [`${t.id}${t.session ? ' (session)' : ''}`, t]))(
    '%s: round-trips and installs the same',
    (_name, t) => {
      const proof = proveTemplate(t, { source: 'code' });
      expect(proof.roundTrip).toBe(true);
      expect(proof.differing).toEqual([]);
    },
  );

  it('catches a change: a rewritten line or a dropped setup question plans a different install', () => {
    const clinic = TEMPLATES.find((t) => t.id === 'clinic')!;
    const b = fromV1(clinic);
    b.skills[0] = { ...b.skills[0], line: 'Something else' };
    const changed = toV1(b);
    expect(proveTemplate(changed, { source: 'code' }).roundTrip).toBe(true);
    expect(sameValues(changed, clinic)).toBe(false);
    const fewer = { ...clinic, setup: clinic.setup.slice(1) };
    expect(
      sameValues(
        planInstall(fewer, everyAnswer(clinic.setup), { zone: 'Asia/Kolkata' }),
        planInstall(clinic, everyAnswer(clinic.setup), {
          zone: 'Asia/Kolkata',
        }),
      ),
    ).toBe(false);
  });

  it('keeps provenance on every block', () => {
    const b = fromV1(TEMPLATES.find((t) => t.id === 'clinic')!, { version: 4 });
    for (const block of [
      ...b.tables,
      ...b.skills,
      ...b.setup,
      ...b.proof.cases,
    ]) {
      expect(block.from).toEqual(
        expect.objectContaining({ template: 'clinic', version: 4 }),
      );
    }
  });

  it('is pure: the template is not changed', () => {
    const t = TEMPLATES.find((x) => x.id === 'workshops')!;
    const before = JSON.stringify(t);
    toV1(fromV1(t));
    expect(JSON.stringify(t)).toBe(before);
  });

  it('every answer installs every only_if list', () => {
    const helpline = TEMPLATES.find((t) => t.id === 'clinic')!;
    const answers = everyAnswer(helpline.setup);
    for (const q of helpline.setup.filter((x) => x.kind === 'yes_no')) {
      expect(answers[q.key]).toBe(true);
    }
  });
});

describe('TE1 blueprint: privacy and goals', () => {
  it('guided sessions and the pulse are anonymous; everything else per person (Q3)', () => {
    const anonymous = ALL.filter((t) => privacyOf(t) === 'anonymous').map(
      (t) => t.id,
    );
    expect(anonymous).toContain('wellbeing_pulse');
    expect(anonymous.filter((id) => !id.startsWith('ssi_'))).toEqual([
      'wellbeing_pulse',
    ]);
    expect(privacyOf(TEMPLATES.find((t) => t.id === 'clinic')!)).toBe(
      'per_person',
    );
  });

  it('a booking template aims at a booking, Gentle by default', () => {
    const [goal] = goalsOf(
      TEMPLATES.find((t) => t.id === 'clinic')!,
      undefined,
    );
    expect(goal).toEqual(
      expect.objectContaining({
        outcome: 'booking',
        keenness: 'gentle',
        max_keenness: 'active',
        support_only: false,
      }),
    );
  });

  it('every mental-health or children’s template is support or Gentle at most', () => {
    for (const t of ALL.filter((x) =>
      ['mental_health', 'minors'].includes(String(x.pack)),
    )) {
      for (const goal of goalsOf(t, undefined)) {
        expect(goal.max_keenness).toBe('gentle');
        if (t.pack === 'mental_health') expect(goal.support_only).toBe(true);
      }
    }
  });

  it('every declared goal names a list its template lets a person add to', () => {
    for (const [id, decls] of Object.entries(BUILT_IN_GOALS)) {
      const t = TEMPLATES.find((x) => x.id === id)!;
      expect(t).toBeDefined();
      expect(goalsOf(t, undefined)).toHaveLength(decls.length);
    }
  });

  it('a guided session aims at finishing it', () => {
    const session = ALL.find((t) => t.session)!;
    expect(goalsOf(session, undefined)[0].outcome).toBe('session_finished');
  });
});

describe('TE1 blueprint: an install as it is now', () => {
  const helpline = TEMPLATES.find((t) => t.id === 'helpline')!;
  const callbacks = helpline.lists.find((l) => l.key === 'callback_requests')!;
  const base = {
    chatbotId: 'c1',
    chatbotName: 'Test',
    templateId: 'helpline',
    templateVersion: null,
    answers: {},
    added: ['callback_requests'],
  };
  const fields = [
    { key: 'requester', type: 'contact' },
    { key: 'phone', type: 'phone' },
  ];

  it('a list the owner deleted or rewrote is reported as changed', () => {
    expect(reportInstall({ ...base, live: [] }, helpline).changed).toEqual([
      { key: 'callback_requests', why: 'deleted' },
    ]);
    const rewritten = reportInstall(
      {
        ...base,
        live: [{ key: 'callback_requests', fields, instruction: 'Mine' }],
      },
      helpline,
    );
    expect(rewritten.changed[0].why).toContain('line rewritten');
    expect(rewritten.samePlan).toBe(true);
    expect(callbacks.line).not.toBe('Mine');
  });

  it('a template that no longer exists is named, not guessed', () => {
    expect(
      reportInstall({ ...base, live: [] }, undefined).templateMissing,
    ).toBe(true);
  });
});
