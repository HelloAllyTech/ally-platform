import { validateHumanContact } from '../../../chatbot/safety/safety-terms';
import { helplineFromAnswer } from '../template.service';

// 27 Dec: a typed helpline shorter than a contact phone may be was stored as the contact, and
// every later settings save (the age at go-live) was refused with it.
describe('helplineFromAnswer: the typed helpline as the contact', () => {
  it('carries a number the contact rule accepts', () => {
    const out = helplineFromAnswer({}, '+91 20 4860 2525', true);
    expect(out.humanContact).toEqual({ phone: '+91 20 4860 2525' });
    expect(validateHumanContact(out.humanContact)).toBeNull();
  });

  it('keeps a shorter number as the helpline only', () => {
    const out = helplineFromAnswer({}, '2754 6669', true);
    expect(out.helplineNumbers).toBe('2754 6669');
    expect(out.humanContact).toBeUndefined();
  });
});
