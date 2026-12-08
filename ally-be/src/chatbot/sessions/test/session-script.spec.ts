import {
  choicesOf,
  parseSessionScript,
  scriptWithSignOff,
  SessionScriptInvalid,
  sessionScriptProblems,
  storedSessionScript,
  takeawayOf,
} from '../session-script';
import { sampleScript } from './session-fixtures';

describe('session scripts (SS1 S4)', () => {
  it('accepts a well-formed script and keeps only its own keys', () => {
    const parsed = parseSessionScript({
      ...sampleScript(),
      extra: 'dropped',
      steps: sampleScript().steps.map((s) => ({ ...s, text: `  ${s.text}  ` })),
    });
    expect(parsed.steps[0].text).toBe('Welcome. This takes about 8 minutes.');
    expect(
      (parsed as unknown as Record<string, unknown>).extra,
    ).toBeUndefined();
    expect(parsed.version).toBe(1);
  });

  it('needs 3 to 20 steps, ending with exactly one safety step', () => {
    const two = sampleScript({ steps: sampleScript().steps.slice(-2) });
    expect(sessionScriptProblems(two).map((p) => p.path)).toContain('steps');

    const steps = sampleScript().steps;
    const safetyFirst = sampleScript({
      steps: [steps[6], ...steps.slice(0, 6)],
    });
    expect(
      sessionScriptProblems(safetyFirst).some((p) =>
        p.message.includes('must be the last step'),
      ),
    ).toBe(true);

    const noSafety = sampleScript({ steps: steps.slice(0, 6) });
    expect(
      sessionScriptProblems(noSafety).some((p) =>
        p.message.includes('exactly one safety step'),
      ),
    ).toBe(true);
  });

  it('needs plan fields on a plan step, and only there', () => {
    const steps = sampleScript().steps.map((s) =>
      s.kind === 'plan' ? { ...s, fields: [] } : s,
    );
    expect(
      sessionScriptProblems(sampleScript({ steps })).map((p) => p.path),
    ).toContain('steps[4].fields');
    const wrong = sampleScript().steps.map((s) =>
      s.id === 'hard' ? { ...s, fields: ['what' as const] } : s,
    );
    expect(
      sessionScriptProblems(sampleScript({ steps: wrong })).map((p) => p.path),
    ).toContain('steps[3].fields');
  });

  it('caps buttons at 10 of 24 characters, on question steps only', () => {
    const many = sampleScript().steps.map((s) =>
      s.id === 'hard'
        ? { ...s, choices: Array.from({ length: 11 }, (_, i) => `c${i}`) }
        : s,
    );
    expect(
      sessionScriptProblems(sampleScript({ steps: many })).map((p) => p.path),
    ).toContain('steps[3].choices');
    const long = sampleScript().steps.map((s) =>
      s.id === 'hard' ? { ...s, choices: ['x'.repeat(25)] } : s,
    );
    expect(
      sessionScriptProblems(sampleScript({ steps: long })).map((p) => p.path),
    ).toContain('steps[3].choices');
  });

  it('refuses duplicate ids, a second "before" rating and over-long text', () => {
    const steps = sampleScript().steps.map((s) =>
      s.id === 'after'
        ? { ...s, id: 'before', measure: 'before' as const }
        : s.id === 'welcome'
          ? { ...s, text: 'x'.repeat(901) }
          : s,
    );
    const paths = sessionScriptProblems(sampleScript({ steps })).map(
      (p) => p.path,
    );
    expect(paths).toEqual(
      expect.arrayContaining([
        'steps[0].text',
        'steps[5].id',
        'steps[5].measure',
      ]),
    );
  });

  it('needs a step that waits for the person', () => {
    const steps = [
      { id: 'a', kind: 'say' as const, text: 'One' },
      { id: 'b', kind: 'say' as const, text: 'Two' },
      { id: 'c', kind: 'safety' as const, text: 'Help' },
    ];
    expect(
      sessionScriptProblems(sampleScript({ steps })).some((p) =>
        p.message.includes('waits for the person'),
      ),
    ).toBe(true);
  });

  it('throws with every problem, and a stored script that no longer validates is not run', () => {
    expect(() => parseSessionScript({})).toThrow(SessionScriptInvalid);
    expect(storedSessionScript({ title: 'x' })).toBeNull();
    expect(storedSessionScript(undefined)).toBeNull();
    expect(storedSessionScript(sampleScript())?.key).toBe('sample');
  });

  it('builds the takeaway from important steps, and rating buttons are 1 to 5', () => {
    expect(takeawayOf(sampleScript())).toBe(
      'Small steps can change how we feel.',
    );
    expect(takeawayOf(sampleScript({ takeaway: 'Own words.' }))).toBe(
      'Own words.',
    );
    expect(choicesOf(sampleScript().steps[1])).toEqual([
      '1',
      '2',
      '3',
      '4',
      '5',
    ]);
    expect(choicesOf(sampleScript().steps[0])).toEqual([]);
  });

  it('checks the check-in days', () => {
    expect(
      sessionScriptProblems(
        sampleScript({ checkIn: { offer: true, days: 30 } }),
      ).map((p) => p.path),
    ).toContain('checkIn.days');
    expect(
      sessionScriptProblems(
        sampleScript({ checkIn: { offer: true, days: 7 } }),
      ),
    ).toEqual([]);
  });
});

describe("a session script's sign-off (SS1 S11)", () => {
  const signed = { by: 'Asha', at: '2026-12-08T10:00:00.000Z' };
  const script = parseSessionScript(sampleScript());
  const stored = { ...script, signedOff: signed };

  it('never takes a sign-off sent with the script', () => {
    const next = parseSessionScript(
      sampleScript({ signedOff: { by: 'Someone', at: 'now' } }),
    );
    expect(scriptWithSignOff(null, next).signedOff).toBeUndefined();
  });

  it('keeps the stored sign-off only while the script is exactly what was reviewed', () => {
    expect(scriptWithSignOff(stored, script).signedOff).toEqual(signed);
    const edited = parseSessionScript(
      sampleScript({ title: 'A different title' }),
    );
    expect(scriptWithSignOff(stored, edited).signedOff).toBeUndefined();
  });

  it("stamps an owner's sign-off, and trusts an Undo's recorded value", () => {
    const stamp = { by: 'Ravi', at: '2026-12-09T09:00:00.000Z' };
    expect(
      scriptWithSignOff(null, script, { signOff: stamp }).signedOff,
    ).toEqual(stamp);
    expect(
      scriptWithSignOff(null, stored, { trusted: true }).signedOff,
    ).toEqual(signed);
  });
});
