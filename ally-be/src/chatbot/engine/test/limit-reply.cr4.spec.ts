import { limitReasonFor, limitReply } from '../limit-reply';

/** TEXTS-CR4 C1–C3 (approved 4 Dec), with and without a sourced contact, in every language. */
describe('limit replies (CR4)', () => {
  it('maps the ledger’s reasons to the person’s own reply', () => {
    expect(limitReasonFor('person_share')).toBe('share_used');
    expect(limitReasonFor('person_daily')).toBe('visitor_day');
    expect(limitReasonFor('person_monthly')).toBe('visitor_month');
    for (const other of [
      'budget_empty',
      'pool_empty',
      'account_suspended',
      null,
    ])
      expect(limitReasonFor(other)).toBe('customers');
  });

  it('C1 needs no contact and names the organisation', () => {
    expect(limitReply('share_used', 'en', { business: 'Sahay Kendra' })).toBe(
      "You've used your share for this assistant. Please ask Sahay Kendra to add more.",
    );
    expect(
      limitReply('share_used', 'hi-latn', { business: 'Sahay Kendra' }),
    ).toBe(
      'Aapne is assistant ke liye apna hissa poora use kar liya hai. Please aur add karne ke liye Sahay Kendra se kahein.',
    );
  });

  it('C2 with a contact, and with none ("directly")', () => {
    expect(
      limitReply('visitor_day', 'en', {
        business: 'Sahay Kendra',
        contact: 'help@sahay.example',
      }),
    ).toBe(
      "You've reached today's limit for this assistant. Please try again tomorrow, or contact Sahay Kendra: help@sahay.example.",
    );
    expect(limitReply('visitor_month', 'hi', { business: 'Sahay' })).toBe(
      'आप इस महीने के लिए इस सहायक की सीमा तक पहुँच गए हैं। कृपया अगले महीने फिर कोशिश करें, या सीधे Sahay से संपर्क करें।',
    );
  });

  it('never a dollar amount', () => {
    for (const reason of [
      'customers',
      'share_used',
      'visitor_day',
      'visitor_month',
    ] as const)
      for (const lang of ['en', 'hi', 'hi-latn'] as const)
        expect(
          limitReply(reason, lang, { business: 'X', contact: 'y' }),
        ).not.toMatch(/\$/);
  });
});
