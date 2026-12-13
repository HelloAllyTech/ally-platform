import { askedConflict, askedKinds } from '../answer-conflict.service';

/**
 * RX1 J3: a "when" question about an event is not an hours question, so two camps on two dates
 * (or at two times) are two answers, not two sources disagreeing.
 */
describe('RX1 J3: conflicts only on the same subject', () => {
  const camps = [
    {
      documentId: 'camps-jan',
      text: 'Eye camp at Malviya Nagar on 17 January, 10 am to 1 pm.',
    },
    {
      documentId: 'camps-feb',
      text: 'Eye camp at Sanganer on 3 February, 2 pm to 5 pm.',
    },
  ];

  it.each([
    'When is the next camp?',
    'Agla camp kab hai?',
    'अगला कैंप कब है?',
    'What time does the camp start?',
  ])('"%s" is not an hours question', (q) => {
    expect(askedKinds(q)).not.toContain('hours');
  });

  it.each([
    'What are your hours?',
    'When do you open on Saturday?',
    'Office kitne baje khulta hai?',
    'Helpline ke timings kya hain?',
    'ऑफिस का समय क्या है?',
  ])('"%s" is still an hours question', (q) => {
    expect(askedKinds(q)).toContain('hours');
  });

  it('two camps on two dates: no conflict', () => {
    expect(
      askedConflict(
        camps,
        'When is the next camp?',
        'The next eye camp is at Malviya Nagar on 17 January, 10 am to 1 pm.',
      ).conflict,
    ).toBe(false);
  });

  it('one office with two phones: still a conflict', () => {
    const result = askedConflict(
      [
        { documentId: 'site', text: 'Call our office on 98290 11111.' },
        { documentId: 'brochure', text: 'Office phone: 98290 22222.' },
      ],
      'What is the office phone number?',
      'You can call the office on 98290 11111.',
    );
    expect(result.conflict).toBe(true);
    expect(result.reason).toBe('phone');
  });
});
