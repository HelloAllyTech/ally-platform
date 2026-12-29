import {
  contactPhoneHelpline,
  helplineFromContact,
  withPhoneFirst,
} from '../contact-phone';
import { crisisHelplines } from '../crisis-helplines';

/** RX1 H3: Safety's contact phone and the helpline are one number to the owner. */
describe('contactPhoneHelpline', () => {
  const now = new Date('2026-12-12T10:00:00Z');

  it('a phone typed under "How people reach a person" reaches crisis replies', () => {
    const before = {};
    const next = { humanContact: { phone: '0731-4091122' } };
    const out = contactPhoneHelpline(before, next, now)!;
    expect(out).toEqual({
      helplineNumbers: '0731-4091122',
      helplineSource: 'owner',
      helplineConfirmedAt: now.toISOString(),
    });
    expect(crisisHelplines({ ...next, ...out })).toBe('0731-4091122');
  });

  it('replaces a number setup read and nobody confirmed, never confirming it', () => {
    const before = {
      helplineNumbers: '+91 20 4860 2525',
      helplineSource: 'template' as const,
      helplineConfirmedAt: null,
    };
    const next = { ...before, humanContact: { phone: '0731-4091122' } };
    expect(contactPhoneHelpline(before, next, now)!.helplineNumbers).toBe(
      '0731-4091122',
    );
  });

  it('confirms a number setup wrote when the owner saves the same one', () => {
    const before = {
      helplineNumbers: '+91 20 4860 2525',
      helplineSource: 'template' as const,
      helplineConfirmedAt: null,
    };
    expect(crisisHelplines(before)).toBe('');
    const next = { ...before, humanContact: { phone: '+91 20 4860 2525' } };
    const out = contactPhoneHelpline(before, next, now)!;
    expect(out.helplineNumbers).toBe('+91 20 4860 2525');
    expect(crisisHelplines({ ...next, ...out })).toBe('+91 20 4860 2525');
  });

  it('a changed phone replaces the old one, and keeps other helplines', () => {
    const before = {
      humanContact: { phone: '020 1111 2222' },
      helplineNumbers: '020 1111 2222, iCall 9152987821',
      helplineSource: 'owner' as const,
    };
    const next = { ...before, humanContact: { phone: '020 3333 4444' } };
    expect(contactPhoneHelpline(before, next, now)!.helplineNumbers).toBe(
      '020 3333 4444, iCall 9152987821',
    );
  });

  it('nothing when the phone did not change, or is not a phone', () => {
    const before = { humanContact: { phone: '020 1111 2222' } };
    expect(
      contactPhoneHelpline(
        before,
        { humanContact: { phone: '020-1111-2222' } },
        now,
      ),
    ).toBeNull();
    expect(
      contactPhoneHelpline({}, { humanContact: { email: 'a@b.org' } }, now),
    ).toBeNull();
    expect(
      contactPhoneHelpline({}, { humanContact: { phone: 'call us' } }, now),
    ).toBeNull();
  });

  it('withPhoneFirst puts a new phone first and never twice', () => {
    expect(withPhoneFirst('iCall 9152987821', '020 3333 4444')).toBe(
      '020 3333 4444, iCall 9152987821',
    );
    expect(withPhoneFirst('020 3333 4444', '020-3333-4444')).toBe(
      '020 3333 4444',
    );
  });
});

/** SV3-2 (E-22b): bots saved before the Copilot synced the phone. */
describe('helplineFromContact', () => {
  it('a bot that never stored a helpline reads its contact phone as its own', () => {
    const settings = { humanContact: { phone: '020-5550-0142' } };
    const out = helplineFromContact(settings)!;
    expect(out).toEqual({
      helplineNumbers: '020-5550-0142',
      helplineSource: 'owner',
    });
    expect(crisisHelplines({ ...settings, ...out })).toBe('020-5550-0142');
  });

  it('a stored or cleared helpline, or no phone, is left alone', () => {
    expect(
      helplineFromContact({
        humanContact: { phone: '020-5550-0142' },
        helplineNumbers: '',
      }),
    ).toBeNull();
    expect(
      helplineFromContact({
        humanContact: { phone: '020-5550-0142' },
        helplineNumbers: '181',
      }),
    ).toBeNull();
    expect(
      helplineFromContact({ humanContact: { email: 'a@example.com' } }),
    ).toBeNull();
    expect(
      helplineFromContact({ humanContact: { phone: 'call us' } }),
    ).toBeNull();
    expect(helplineFromContact(null)).toBeNull();
  });
});
