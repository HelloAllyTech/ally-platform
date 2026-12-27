import {
  AGE_ADULTS,
  AGE_MINORS,
  GO_LIVE_DONE,
  NEXT_STEP,
  ageOf,
  contactOf,
  goLiveStep,
  type GoLiveReadiness,
} from '../go-live-steps';

const item = (key: string, done: boolean) => ({
  key,
  state: (done ? 'done' : 'todo') as 'done' | 'todo',
  reason: `Do ${key}.`,
});
const readiness = (done: string[]): GoLiveReadiness => {
  const keys = [
    'audience_age',
    'human_contact',
    'purpose',
    'safety_terms',
    'crisis_check',
  ];
  const items = keys.map((k) => item(k, done.includes(k)));
  return { items, canGoLive: items.every((i) => i.state === 'done') };
};

describe('go-live steps after setup', () => {
  it('asks who will use it first, with two answers to tap', () => {
    const step = goLiveStep(readiness(['purpose']), 'Saathi');
    expect(step.line).toBe('4 steps left before Saathi can go live. First:');
    expect(step.ask?.options).toEqual([AGE_ADULTS, AGE_MINORS]);
    expect(step.openSafety).toBe(false);
    expect([step.position, step.total]).toEqual([2, 5]);
  });

  it("lists the person's own steps in the gate's words and opens Safety", () => {
    const step = goLiveStep(
      readiness(['purpose', 'audience_age', 'human_contact']),
      'Saathi',
    );
    expect(step.line).toContain('2 steps left before Saathi can go live');
    expect(step.line).toContain(
      '1. Do safety_terms. (read “what we promise each other”, then press “I agree”)\n2. Do crisis_check. (press “Run the safety test”; it takes about a minute)',
    );
    expect(step.ask?.options).toEqual([GO_LIVE_DONE]);
    expect(step.openSafety).toBe(true);
  });

  it('says one step in the singular', () => {
    const step = goLiveStep(
      readiness(['purpose', 'audience_age', 'human_contact', 'safety_terms']),
      '',
    );
    expect(step.line).toContain(
      '1 step left before Your bot can go live, and it is yours',
    );
  });

  it('with nothing left, points at Go live and asks nothing', () => {
    const step = goLiveStep(
      readiness([
        'purpose',
        'audience_age',
        'human_contact',
        'safety_terms',
        'crisis_check',
      ]),
      'Saathi',
    );
    expect(step.ask).toBeNull();
    expect(step.openSafety).toBe(true);
    expect(step.line).toContain('Press “Turn it on”');
  });

  it('reads the tapped audience, and nothing else, as an audience', () => {
    expect(ageOf(AGE_ADULTS)).toBe('adults');
    expect(ageOf(AGE_MINORS)).toBe('includes_minors');
    expect(ageOf('adults, mostly')).toBeNull();
  });

  it.each([
    'go ahead',
    'Go ahead.',
    'next',
    'What should I do next?',
    "what's next",
    'what now?',
    'make it live',
    'go live',
    'publish it',
    'aage badho',
    'ab kya karu?',
    'आगे बढ़ो',
    'पुढे चला',
  ])('takes "%s" as carry on', (text) => {
    expect(NEXT_STEP.test(text)).toBe(true);
  });

  it.each([
    'go ahead and make the tone warmer',
    'what should it say next to the greeting?',
    'publish the PDF I sent',
    'Never give medical or legal advice',
  ])('leaves "%s" alone', (text) => {
    expect(NEXT_STEP.test(text)).toBe(false);
  });
  it('asks how to reach a person in the chat once the audience is in', () => {
    const step = goLiveStep(readiness(['purpose', 'audience_age']), 'Saathi');
    expect(step.ask?.prompt).toBe(
      'How can people reach a person on your team?',
    );
    expect(step.cardId).toBe('golive:human_contact');
    expect(step.openSafety).toBe(false);
  });

  it('reads one way to reach a person from a typed answer', () => {
    expect(contactOf('call us on +91 20 4860 2525.')).toEqual({
      phone: '+91 20 4860 2525',
    });
    expect(contactOf('write to help@saathi.example,')).toEqual({
      email: 'help@saathi.example',
    });
    expect(contactOf('www.saathi.example/contact')).toEqual({
      link: 'https://www.saathi.example/contact',
    });
    expect(contactOf('our own company')).toBeNull();
    // Shorter than the contact's own rule allows: asked again, never sent to a save that refuses it.
    expect(contactOf('2754 6669')).toBeNull();
  });
  it('does the terms and the safety test in the chat first when a template adds steps of its own', () => {
    const base = readiness(['purpose', 'audience_age', 'human_contact']);
    const withSignOff = (done: string[]): GoLiveReadiness => ({
      items: [
        ...base.items.map((i) =>
          done.includes(i.key) ? { ...i, state: 'done' as const } : i,
        ),
        item('clinical_signoff', false),
      ],
      canGoLive: false,
    });
    const terms = goLiveStep(withSignOff([]), 'Saathi', { terms: 'One' });
    expect(terms.ask?.options).toEqual(['I agree']);
    expect(terms.openSafety).toBe(false);
    const test = goLiveStep(withSignOff(['safety_terms']), 'Saathi', {
      terms: 'One',
    });
    expect(test.line).toContain('Next, the safety test.');
    expect(test.ask?.options).toEqual(['Run the safety test']);
    const rest = goLiveStep(
      withSignOff(['safety_terms', 'crisis_check']),
      'Saathi',
      { terms: 'One' },
    );
    expect(rest.openSafety).toBe(true);
    expect(rest.line).toContain('1. Do clinical_signoff.');
    expect(rest.ask?.options).toEqual([GO_LIVE_DONE]);
  });
});
