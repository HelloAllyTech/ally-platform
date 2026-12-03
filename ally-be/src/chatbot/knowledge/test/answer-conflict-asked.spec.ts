import { askedConflict } from '../answer-conflict.service';
import { conflictBothLine } from '../../engine/conflict-reply';

/** FX1 C3 (approved 3 Dec): compare only what the question asks for, when the reply states it. */
describe('a conflict on what was asked (FX1 C3)', () => {
  it('o1-f02: "Is it free?" never compares two pages\' different emails', () => {
    expect(
      askedConflict(
        [
          {
            documentId: 'reyou',
            text: 'Write to reyou@icallhelpline.org for the chat-line.',
          },
          {
            documentId: 'icall',
            text: 'Email icall@tiss.ac.in. The service is free of cost.',
          },
        ],
        'Is it free to talk to a counsellor?',
        "Yes — iCALL's telephone and email counselling services are free of cost.",
      ).conflict,
    ).toBe(false);
  });

  it("o2-f10: a timings question never compares two pages' different phone numbers", () => {
    expect(
      askedConflict(
        [
          {
            documentId: 'helpline',
            text: 'Helpline 011 4101 0537, Monday to Saturday, 10 am to 6 pm.',
          },
          {
            documentId: 'counselling',
            text: 'Call 800 202 7777, Monday to Saturday, 10 am to 6 pm.',
          },
        ],
        'Helpline ke timings kya hain?',
        'Helpline Monday se Saturday, 10 am se 6 pm tak khuli rehti hai.',
      ).conflict,
    ).toBe(false);
  });

  it('o3-f05: two addresses for the cheque: both, each with its source', () => {
    const result = askedConflict(
      [
        {
          documentId: 'donate',
          title: 'Donate Online | Rural Development | Disaster Relief | Goonj',
          text: 'Please make your cheque/draft in the name of GOONJ and send it to C-544, 1st floor, Sarita Vihar, New Delhi-110076.',
        },
        {
          documentId: 'faq',
          title: 'Frequently Asked Questions | Goonj',
          text: 'Send your cheque to Goonj, J-93, Sarita Vihar, New Delhi-110076.',
        },
      ],
      'Who should I write the cheque to, and where do I send it?',
      'Please make the cheque in the name of GOONJ and send it to C-544, 1st floor, Sarita Vihar, New Delhi-110076.',
    );
    expect(result).toMatchObject({
      conflict: true,
      reason: 'address',
      values: ['C-544', 'J-93'],
    });
    expect(
      conflictBothLine(
        'en',
        {
          a: result.passages[0].title ?? '',
          b: result.passages[1].title ?? '',
          x: result.values![0],
          y: result.values![1],
        },
        'Goonj',
      ),
    ).toBe(
      '“Donate Online” says C-544; “Frequently Asked Questions” says J-93. Please check with Goonj which is right.',
    );
  });

  it('a price question where two pages give different prices', () => {
    const result = askedConflict(
      [
        {
          documentId: 'pricing',
          title: 'Pricing',
          text: 'A day pass costs ₹500.',
        },
        {
          documentId: 'hub',
          title: 'Nehru Place hub',
          text: 'Day pass ₹650 at this hub.',
        },
      ],
      'How much is a day pass?',
      'A day pass costs ₹500.',
    );
    expect(result).toMatchObject({
      conflict: true,
      reason: 'amount',
      values: ['₹500', '₹650'],
    });
  });

  it('never on the crisis helpline numbers, which come only from the confirmed setting', () => {
    expect(
      askedConflict(
        [
          { documentId: 'a', text: 'Helpline: +91 20 4100 7788.' },
          { documentId: 'b', text: 'Call Tele-MANAS 1800 891 4416 any time.' },
        ],
        'What number should I call?',
        'You can call +91 20 4100 7788.',
        ['+91 20 4100 7788'],
      ).conflict,
    ).toBe(false);
  });

  it('a reply that already gives both has nothing to add', () => {
    expect(
      askedConflict(
        [
          { documentId: 'donate', text: 'Send it to C-544, Sarita Vihar.' },
          { documentId: 'faq', text: 'Send it to J-93, Sarita Vihar.' },
        ],
        'Where do I send the cheque?',
        'Send it to C-544 or J-93, Sarita Vihar.',
      ).conflict,
    ).toBe(false);
  });
});
