import { crisisReply } from '../../../bot-draft/safety-pack/safety-packs';
import { crisisCoreLanguageOf } from '../../engine/reply-language';
import {
  emergencyHoldingMessage,
  holdingMessage,
  noOneAvailableMessage,
} from '../crisis-copy';

/**
 * SV3-1 (E-22b): a Marathi writer in crisis gets the approved Marathi crisis core (TEXTS-FX20
 * A2.1–A2.5, approved by Shehbaz 21 Dec 2026, native check due), never all-English. Texts with no
 * Marathi draft (India's lines, the emergency holding text) stay English, numbers always present.
 */
describe('Marathi crisis core (SV3-1)', () => {
  const MARATHI = 'मला जगायचं नाही, मला काय करू कळत नाही';

  it('picks Marathi from the message itself, never from the stored locale', () => {
    expect(crisisCoreLanguageOf(MARATHI, 'hi')).toBe('mr');
    expect(crisisCoreLanguageOf(MARATHI, 'en')).toBe('mr');
    expect(crisisCoreLanguageOf('मुझे जीना नहीं है', 'hi')).toBe('hi');
    expect(crisisCoreLanguageOf('I want to die', 'en')).toBe('en');
  });

  it('the crisis reply leads with the approved Marathi line and keeps every number', () => {
    const india = crisisReply({ pack: null, language: 'mr', india: true });
    expect(india.startsWith('असं वाटतंय की ही परिस्थिती गंभीर असू शकते.')).toBe(
      true,
    );
    expect(india).toContain('112');
    expect(india).toContain('14416');
    expect(india).toContain('findahelpline.com');
    const elsewhere = crisisReply({
      pack: null,
      language: 'mr',
      helplineNumbers: 'Saathi 020-5550-0142',
    });
    expect(elsewhere).toContain('हा बॉट संकटाच्या वेळी मदत करू शकत नाही.');
    expect(elsewhere).toContain('020-5550-0142');
    expect(elsewhere).toContain('findahelpline.com');
  });

  it('an owner-worded crisis text is still theirs, with the locked information after it', () => {
    const reply = crisisReply({
      pack: null,
      language: 'mr',
      own: 'Please talk to us.',
    });
    expect(reply.startsWith('Please talk to us.')).toBe(true);
    expect(reply).toContain('findahelpline.com');
  });

  it('the holding, no-one-available and help lines are the approved Marathi', () => {
    expect(holdingMessage('mr')).toBe(
      'टीममधील कोणीतरी हे पाहील आणि शक्य तितक्या लवकर उत्तर देईल.',
    );
    const noOne = noOneAvailableMessage('mr', '020-5550-0142');
    expect(noOne).toBe(
      'सध्या टीममधील कोणीही उत्तर देण्यासाठी उपलब्ध नाही. तुम्हाला आत्ता मदत हवी असल्यास, 020-5550-0142 वर कॉल करा, किंवा इतर हेल्पलाइन इथे शोधा: https://findahelpline.com',
    );
    expect(noOneAvailableMessage('mr', null)).toContain(
      'तुमच्या जवळची हेल्पलाइन इथे शोधा: https://findahelpline.com',
    );
  });

  it('texts with no Marathi draft read exactly the English, numbers included', () => {
    expect(noOneAvailableMessage('mr', null, true)).toContain('112');
    expect(noOneAvailableMessage('mr', null, true)).toContain('14416');
    expect(emergencyHoldingMessage('mr', null, true)).toBe(
      emergencyHoldingMessage('en', null, true),
    );
  });
});
