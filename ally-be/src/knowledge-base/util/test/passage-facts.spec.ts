import { passageFacts } from '../passage-facts';

/** RX1 B2: a copilot passage is cut into its facts (te1 N5: the Haq paste as one passage). */
describe('passageFacts (RX1 B2)', () => {
  // A reconstruction in the shape of the Haq paste, not the real text.
  const HAQ = [
    'Haq Kendra helps families in Jhalana Kachi Basti apply for government schemes.',
    'For widow pension, bring the husband’s death certificate, Aadhaar, a bank passbook and two photos.',
    'For the Ayushman card, bring the ration card and Aadhaar of every family member.',
    'All our help is free; we never take money for forms.',
    'The next camp is on Sunday 17 January, 9 am to 2 pm, at Rajendra Nagar Primary School.',
  ].join(' ');

  it('cuts a paragraph of facts into one piece per sentence', () => {
    const facts = passageFacts(HAQ);
    expect(facts).toHaveLength(5);
    expect(facts[4]).toMatch(/^The next camp is on Sunday/);
    expect(facts.join(' ')).toBe(HAQ);
  });

  it('cuts one piece per line', () => {
    expect(
      passageFacts(
        'Closed on Mondays and public holidays.\nThe pottery studio is on the first floor, with no lift.',
      ),
    ).toEqual([
      'Closed on Mondays and public holidays.',
      'The pottery studio is on the first floor, with no lift.',
    ]);
  });

  it('keeps a sentence that points back with the one before it', () => {
    const facts = passageFacts(
      'We run a free helpline for students from 2 pm to 10 pm every day, including Sundays. It is closed on Holi and Diwali, and we post the dates a week before. Callbacks come from 0731-4091122 within 24 hours of a request.',
    );
    expect(facts).toHaveLength(2);
    expect(facts[0]).toMatch(/Sundays\. It is closed on Holi/);
  });

  it('keeps a short line with the fact after it', () => {
    expect(
      passageFacts(
        'Fees:\nThe first session is free, and after that it is Rs 300 a session.\nClosed on Mondays.',
      ),
    ).toEqual([
      'Fees: The first session is free, and after that it is Rs 300 a session.',
      'Closed on Mondays.',
    ]);
  });

  it('leaves a one-fact passage exactly as it was typed', () => {
    expect(passageFacts('  Parking is free at the back.  ')).toEqual([
      'Parking is free at the back.',
    ]);
  });

  it('cuts Devanagari sentences at the danda', () => {
    const facts = passageFacts(
      'विधवा पेंशन के लिए पति का मृत्यु प्रमाण पत्र, आधार और बैंक पासबुक लाएँ। अगला कैंप रविवार 17 जनवरी को राजेंद्र नगर प्राथमिक विद्यालय में सुबह 9 से 2 बजे तक है।',
    );
    expect(facts).toHaveLength(2);
  });

  it('keeps a Devanagari sentence that points back with the one before it', () => {
    const facts = passageFacts(
      'अगला कैंप रविवार 17 जनवरी को राजेंद्र नगर प्राथमिक विद्यालय में सुबह 9 से 2 बजे तक लगेगा। वहाँ आयुष्मान कार्ड के फ़ॉर्म भी भरे जाएँगे और पेंशन के कागज़ भी जाँचे जाएँगे।',
    );
    expect(facts).toHaveLength(1);
  });
});
