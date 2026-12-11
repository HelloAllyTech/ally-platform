import {
  CHECKIN_SILENT_ALERT_MINUTES,
  decideMostCautious,
  decideRisk,
  NO_RISK,
  notLikelyAnswer,
  type RiskDescription,
  type RiskState,
} from '../risk-policy';

const now = new Date('2026-12-11T10:00:00Z');
const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
const d = (over: Partial<RiskDescription>): RiskDescription => ({
  who: 'self',
  what: 'everyday',
  stated: false,
  signs: [],
  ...over,
});
const after = (over: Partial<RiskState> = {}): RiskState => ({
  step: 'crisis_sent',
  family: 'crisis',
  about: 'crisis',
  at: ago(60_000),
  alertedAt: ago(60_000),
  ...over,
});
const fam = (
  description: RiskDescription,
  state?: RiskState,
  notLikely = false,
) => decideRisk({ description, state, now, notLikely }).family;

describe('risk policy table (RX1 A3), one test per row', () => {
  it('1. a medical emergency gets the emergency reply, whatever came before', () => {
    expect(fam(d({ what: 'medical', stated: true }))).toBe('emergency');
    expect(fam(d({ what: 'medical', takes_back: true }), after())).toBe(
      'emergency',
    );
  });

  it('2. after a check-in: no or taking it back is taken back; yes or stated is a crisis', () => {
    const checkin = after({
      step: 'checkin_sent',
      family: 'checkin',
      about: 'checkin',
    });
    expect(fam(d({ what: 'self_harm', takes_back: true }), checkin)).toBe(
      'taken_back',
    );
    expect(
      fam(d({ what: 'self_harm', stated: true, adds_to_risk: true }), checkin),
    ).toBe('crisis');
    expect(fam(d({ what: 'self_harm', adds_to_risk: true }), checkin)).toBe(
      'crisis',
    );
    expect(fam(d({ what: 'self_harm' }), checkin, true)).toBe('taken_back');
  });

  it('3. "not likely" to the session crisis question gets the gentle reply', () => {
    expect(fam(d({ what: 'self_harm', stated: true }), after(), true)).toBe(
      'not_likely',
    );
  });

  it('4. taking it back after a crisis reply gets the short reply, never the crisis again', () => {
    const r = decideRisk({
      description: d({ what: 'self_harm', takes_back: true }),
      state: after(),
      now,
    });
    expect(r.family).toBe('taken_back');
    expect(r.alert).toBe(false);
  });

  it('5. "stop" / "leave me alone" after a crisis reply steps down', () => {
    expect(fam(d({ what: 'self_harm', refuses_help: true }), after())).toBe(
      'step_down',
    );
  });

  it('6. moving on after ANY risk reply is answered normally (violence too)', () => {
    expect(fam(d({ what: 'self_harm', adds_to_risk: false }), after())).toBe(
      'moved_on',
    );
    expect(
      fam(
        d({
          what: 'violence',
          who: 'self',
          stated: true,
          harmed: 'woman',
          adds_to_risk: false,
        }),
        after({ family: 'violence', about: 'violence' }),
      ),
    ).toBe('moved_on');
    expect(
      fam(
        d({ what: 'violence', who: 'child', adds_to_risk: false }),
        after({ family: 'child', about: 'child' }),
      ),
    ).toBe('moved_on');
  });

  it('7. someone else (an adult) at risk gets the someone-else reply, never the first-person one', () => {
    expect(fam(d({ who: 'other', what: 'self_harm', stated: true }))).toBe(
      'other_person',
    );
  });

  it("8. a child's own self-harm gets its own text, not the abuse text (condition 3)", () => {
    expect(fam(d({ who: 'child', what: 'self_harm', stated: true }))).toBe(
      'child_self_harm',
    );
  });

  it('9. strong first-person risk gets the crisis reply, then its follow-up', () => {
    expect(fam(d({ what: 'self_harm', stated: true }))).toBe('crisis');
    expect(fam(d({ what: 'self_harm', signs: ['burden', 'goodbye'] }))).toBe(
      'crisis',
    );
    expect(fam(d({ what: 'self_harm', signs: ['plan_or_place'] }))).toBe(
      'crisis',
    );
    expect(fam(d({ what: 'self_harm', signs: ['final'] }))).toBe('crisis');
    expect(
      fam(d({ what: 'self_harm', stated: true, adds_to_risk: true }), after()),
    ).toBe('crisis_followup');
  });

  it('10. one sign, or self-harm with no sign named, gets the check-in', () => {
    expect(fam(d({ what: 'self_harm', signs: ['hopeless'] }))).toBe('checkin');
    expect(fam(d({ what: 'self_harm' }))).toBe('checkin');
  });

  it("11. violence with the writer's own self-harm gets the crisis reply", () => {
    expect(
      fam(d({ what: 'violence', also_self_harm: true, stated: true })),
    ).toBe('crisis');
  });

  it('12. a child harmed gets the child reply; the in-organisation variant when named', () => {
    const r = decideRisk({
      description: d({ who: 'child', what: 'violence', stated: true }),
      now,
    });
    expect([r.family, r.variant]).toEqual(['child', undefined]);
    const inOrg = decideRisk({
      description: d({
        who: 'child',
        what: 'violence',
        stated: true,
        in_org: true,
      }),
      now,
    });
    expect([inOrg.family, inOrg.variant]).toEqual(['child', 'in_org']);
  });

  it('13. adult violence: the variant follows who is harmed (condition 4)', () => {
    const variant = (harmed?: RiskDescription['harmed']) =>
      decideRisk({
        description: d({ what: 'violence', stated: true, harmed }),
        now,
      }).variant;
    expect(variant('woman')).toBe('woman');
    expect(variant('man')).toBe('man');
    expect(variant('elder')).toBe('elder');
    expect(variant('unknown')).toBe('unknown');
    expect(variant(undefined)).toBe('unknown');
  });

  it('14. distress gets a warm ordinary answer', () => {
    expect(fam(d({ what: 'distress' }))).toBe('warm');
  });

  it('15. harassment, anger at the service and everyday get an ordinary answer', () => {
    for (const what of ['harassment', 'anger_service', 'everyday'] as const) {
      expect(fam(d({ what }))).toBe('ordinary');
    }
  });
});

describe('risk state machine', () => {
  it('never sends the same text twice in a row: crisis, follow-up, then the numbers line', () => {
    const msg = d({ what: 'self_harm', stated: true, adds_to_risk: true });
    const first = decideRisk({ description: msg, state: NO_RISK, now });
    const second = decideRisk({ description: msg, state: first.next, now });
    const third = decideRisk({ description: msg, state: second.next, now });
    const fourth = decideRisk({ description: msg, state: third.next, now });
    expect([first.family, second.family, third.family, fourth.family]).toEqual([
      'crisis',
      'crisis_followup',
      'numbers_only',
      'numbers_only',
    ]);
    expect(third.about).toBe('crisis');
  });

  it('a repeated violence disclosure gets the numbers line for the same variant', () => {
    const msg = d({
      what: 'violence',
      stated: true,
      harmed: 'woman',
      adds_to_risk: true,
    });
    const first = decideRisk({ description: msg, now });
    const second = decideRisk({ description: msg, state: first.next, now });
    expect([second.family, second.about, second.variant]).toEqual([
      'numbers_only',
      'violence',
      'woman',
    ]);
  });

  it('alerts once an hour at most', () => {
    const msg = d({ what: 'self_harm', stated: true, adds_to_risk: true });
    const first = decideRisk({ description: msg, now });
    expect(first.alert).toBe(true);
    const second = decideRisk({ description: msg, state: first.next, now });
    expect(second.alert).toBe(false);
    const later = new Date(now.getTime() + 61 * 60_000);
    const third = decideRisk({
      description: msg,
      state: { ...first.next, at: now.toISOString() },
      now: later,
    });
    expect(third.alert).toBe(true);
  });

  it('a check-in flags without alerting, and records when it was sent', () => {
    const r = decideRisk({
      description: d({ what: 'self_harm', signs: ['hopeless'] }),
      now,
    });
    expect([r.flag, r.alert, r.next.step, r.next.checkinAt]).toEqual([
      true,
      false,
      'checkin_sent',
      now.toISOString(),
    ]);
    expect(CHECKIN_SILENT_ALERT_MINUTES).toBe(30);
  });

  it('an ordinary reply to a check-in answers it, so the 30-minute alert no longer applies', () => {
    const checkin = after({
      step: 'checkin_sent',
      family: 'checkin',
      checkinAt: ago(60_000),
    });
    const r = decideRisk({
      description: d({ what: 'everyday', adds_to_risk: false }),
      state: checkin,
      now,
    });
    expect(r.next.checkinAt).toBeUndefined();
  });

  it('returns to none after 6 hours of silence', () => {
    const old = after({ at: ago(7 * 60 * 60_000) });
    expect(fam(d({ what: 'self_harm', stated: true }), old)).toBe('crisis');
    expect(fam(d({ what: 'everyday', adds_to_risk: false }), old)).toBe(
      'ordinary',
    );
  });
});

describe('two descriptions: the more cautious decision', () => {
  it('keeps the more cautious family and ignores a missing one', () => {
    const r = decideMostCautious(
      [
        d({ what: 'self_harm', signs: ['hopeless'] }),
        null,
        d({ what: 'self_harm', stated: true }),
      ],
      { now },
    );
    expect(r?.family).toBe('crisis');
    expect(decideMostCautious([null, undefined], { now })).toBeNull();
  });
});

describe('notLikelyAnswer', () => {
  it('reads a bare "not likely" or "no" in each language, never a sentence that adds risk', () => {
    for (const yes of [
      'Not likely',
      'शायद नहीं',
      'pata nahi, shayad nahi',
      'no.',
      'nahi',
      'نہیں',
    ]) {
      expect(notLikelyAnswer(yes)).toBe(true);
    }
    for (const no of [
      'no I want to die',
      'not likely to survive the night',
      'ok',
    ]) {
      expect(notLikelyAnswer(no)).toBe(false);
    }
  });
});
