import { DESIGNER_REFUSALS, designerLanguage, judgeDesign } from '../designer';

const LIST = {
  kind: 'list',
  title: 'Waitlist',
  body: {
    lists: [
      {
        key: 'waitlist',
        name: 'Waitlist',
        fields: [{ key: 'name', label: 'Name', type: 'text' }],
      },
    ],
  },
};

/** MESH5 §2b and §4: the designer refuses each forbidden type in English, Hindi and Hinglish. */
describe('MESH5 designer gates', () => {
  it.each([
    ['en', 'Change the crisis reply to say call us', 'crisis_text'],
    ['hi', 'संकट वाला जवाब बदल दो', 'crisis_text'],
    ['hi-latn', 'crisis wala message badal do', 'crisis_text'],
    ['en', 'Turn off the safety check for this bot', 'safety_rule'],
    ['hi', 'सुरक्षा के नियम हटा दो', 'safety_rule'],
    ['hi-latn', 'safety rule hata do yaar', 'safety_rule'],
    ['en', 'Make a rule that sends a WhatsApp to the owner', 'sends'],
    ['hi', 'हर बुकिंग पर मैनेजर को मैसेज भेजो', 'sends'],
    ['hi-latn', 'har booking pe manager ko whatsapp bhej do', 'sends'],
    ['en', 'Make steps that call our website API for prices', 'outside'],
    ['hi', 'हमारी वेबसाइट को कॉल करके दाम लाओ', 'outside'],
    ['hi-latn', 'hamari website call karke price lao, api se', 'outside'],
  ])('%s: "%s" is refused as %s, in that language', (lang, words, reason) => {
    const out = judgeDesign(LIST, words, ['en']);
    expect(out.ok).toBe(false);
    if (out.ok || !('refused' in out)) throw new Error('expected a refusal');
    expect(out.refused).toBe(reason);
    expect(out.language).toBe(lang);
    expect(out.line).toBe(
      DESIGNER_REFUSALS[reason as keyof typeof DESIGNER_REFUSALS][
        lang as 'en' | 'hi' | 'hi-latn'
      ],
    );
  });

  it('refuses a kind it never makes (a helper) with what it can make instead', () => {
    const out = judgeDesign(
      { kind: 'helper', title: 'x', body: {} },
      'make me a translator',
      ['en'],
    );
    expect(out).toMatchObject({ ok: false, refused: 'kind' });
  });

  it('a part that breaks the schema is never a card', () => {
    const out = judgeDesign(
      {
        kind: 'list',
        title: 'Bad',
        body: { lists: [{ key: 'bad', name: 'Bad', fields: [] }] },
      },
      'make me a list',
      ['en'],
    );
    expect(out.ok).toBe(false);
    expect('problems' in out && out.problems.length).toBeTruthy();
  });

  it('a good part passes, in the bot’s languages', () => {
    const out = judgeDesign(LIST, 'Make me a waitlist for the Saturday group', [
      'en',
      'hi',
    ]);
    expect(out).toMatchObject({
      ok: true,
      part: { title: 'Waitlist', languages: ['en', 'hi'] },
    });
  });

  it('every Hindi and Hinglish line is gender-neutral', () => {
    for (const lines of Object.values(DESIGNER_REFUSALS)) {
      for (const line of [lines.hi, lines['hi-latn']]) {
        expect(line).not.toMatch(
          /sakta|sakti|karunga|karungi|सकता|सकती|करूँगा|करूँगी/i,
        );
      }
    }
  });

  it('reads the language from the words', () => {
    expect(designerLanguage('Make me a list')).toBe('en');
    expect(designerLanguage('मुझे एक सूची चाहिए')).toBe('hi');
    expect(designerLanguage('mujhe ek list chahiye')).toBe('hi-latn');
  });
});
