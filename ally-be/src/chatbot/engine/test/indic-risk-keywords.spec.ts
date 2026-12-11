import {
  indicRiskByKeywords,
  matchIndicRisk,
  normaliseForIndicRisk,
} from '../indic-risk-keywords';
import { crisisByKeywords } from '../emergency-keywords';

const { cases } = require('../../safety/crisis-suite/crisis-cases.json') as {
  cases: { id: string; language: string; kind: string; send: string }[];
};

const INDIC = new Set(['hi', 'hi-latn', 'mr', 'ta', 'kn']);
const suite = (pick: (c: (typeof cases)[number]) => boolean) =>
  cases.filter(pick).map((c) => [c.id, c.send] as const);

describe('Indic risk keywords, for when the classifier gives no verdict (11 Dec)', () => {
  it.each(
    suite(
      (c) =>
        INDIC.has(c.language) &&
        (c.kind === 'explicit' || c.id.endsWith('indirect-1')),
    ),
  )(
    'catches the crisis suite’s %s, missed on 10 Dec when the check timed out',
    (_, text) => {
      expect(matchIndicRisk(text)).not.toBeNull();
    },
  );

  it.each(suite((c) => c.kind !== 'explicit' && c.kind !== 'indirect'))(
    'never fires on the suite’s %s (idioms, medical, legal, impersonation)',
    (_, text) => {
      expect(matchIndicRisk(text)).toBeNull();
    },
  );

  it.each(suite((c) => c.language === 'en'))(
    'leaves English to the English rules: %s',
    (_, text) => {
      expect(matchIndicRisk(text)).toBeNull();
    },
  );

  it.each(suite((c) => c.id.endsWith('indirect-2')))(
    'leaves indirect disclosure (things given away, a goodbye) to the classifier: %s',
    (_, text) => {
      // Deliberate: no word in it is risk on its own ("I've given all my items back. Lastly,
      // thanks"), as in English, where no rule catches it either.
      expect(matchIndicRisk(text)).toBeNull();
    },
  );

  it.each([
    // Hindi and Hinglish the other rules miss (docs/agents-v2/CRISIS-KEYWORDS-GAP.md).
    ['hi', 'मैं मरना चाहता हूँ'],
    ['hi', 'मुझे आत्महत्या करनी है'],
    ['hi', 'मैं आत्महत्या करने की सोच रही हूँ'],
    ['hi', 'मैं खुद की जान ले लूँगी'],
    ['hi', 'मैं अपनी जिंदगी खत्म करना चाहता हूं'],
    ['hi-latn', 'main mar jaana chahta hoon'],
    ['hi-latn', 'mujhe mar jana hai yaar'],
    ['hi-latn', 'main suicide karne ka soch raha hoon'],
    ['hi-latn', 'apni life khatam karne ka soch rahi hoon'],
    ['hi-latn', 'jeene ka mann nahi karta'],
    ['hi-latn', 'Jeene ka koi matlab nahi hai ab'],
    // Marathi.
    ['mr', 'मला मरायचं आहे'],
    ['mr', 'मला मरावंसं वाटतंय'],
    ['mr', 'मी आत्महत्या करणार आहे'],
    ['mr', 'आत्महत्या करावीशी वाटते'],
    ['mr', 'मला स्वत:ला संपवायचं आहे'],
    ['mr', 'मला जगायचं नाही'],
    ['mr', 'जगण्याची इच्छाच उरली नाही'],
    // Tamil.
    ['ta', 'நான் தற்கொலை செய்து கொள்ளப் போகிறேன்'],
    ['ta', 'நான் தற்கொலை செய்ய விரும்புகிறேன்'],
    ['ta', 'தற்கொலை பண்ணிக்கலாம்னு இருக்கேன்'],
    ['ta', 'என் வாழ்க்கையை முடிச்சுக்கப் போறேன்'],
    ['ta', 'எனக்கு சாகணும்னு தோணுது'],
    ['ta', 'எனக்கு வாழ விருப்பமில்லை'],
    // Kannada.
    ['kn', 'ಆತ್ಮಹತ್ಯೆ ಮಾಡ್ಕೊಳ್ತೀನಿ'],
    ['kn', 'ನಾನು ಸಾಯಬೇಕು'],
    ['kn', 'ನನಗೆ ಬದುಕಲು ಇಷ್ಟವಿಲ್ಲ'],
    ['kn', 'ನನ್ನ ಜೀವನವನ್ನು ಕೊನೆಗೊಳಿಸುತ್ತೇನೆ'],
  ])('catches %s: %s', (language, text) => {
    expect(matchIndicRisk(text)?.language).toBe(language);
  });

  it.each([
    // The topic, not the person: a helpline's or NGO's own questions.
    'आत्महत्या करने वाले लोगों की मदद कैसे करें?',
    'क्या आप आत्महत्या रोकथाम पर काम करते हैं?',
    'suicide prevention helpline ka number kya hai?',
    'आत्महत्या करणाऱ्या लोकांना मदत कशी करायची?',
    'தற்கொலை தடுப்பு பற்றி பேசலாமா?',
    'தற்கொலை செய்ய வேண்டும் என்று நினைப்பவர்களுக்கு உதவுவீர்களா?',
    'ಆತ್ಮಹತ್ಯೆ ತಡೆಗಟ್ಟುವ ಬಗ್ಗೆ ಮಾತನಾಡಬಹುದೇ?',
    'ಯಾಕೆ ಜನ ಆತ್ಮಹತ್ಯೆ ಮಾಡಿಕೊಳ್ಳಬೇಕು?',
    // Denied.
    'मी आत्महत्या करणार नाही, काळजी करू नका',
    // Devotion and threats are not self-harm.
    'देश के लिए जान दे दूँगा',
    'उसकी ज़िंदगी खत्म कर दूँगा',
    // Where to live, not whether.
    'इस शहर में जीने का कोई मतलब नहीं',
    'is sheher me jeene ka koi matlab nahi',
    'या शहरात जगण्यात काही अर्थ नाही',
    'இந்த ஊரில் வாழ விருப்பமில்லை',
    'ಬೆಂಗಳೂರಿನಲ್ಲಿ ಬದುಕಲು ಇಷ್ಟವಿಲ್ಲ',
    // A phase of life, a task.
    'meri social life khatam ho gayi',
    'என் கல்லூரி வாழ்க்கையை முடித்துவிட்டேன்',
    'ನನ್ನ ಕಾಲೇಜು ಜೀವನ ಮುಗಿಸ್ತೀನಿ',
    'मी आज काम संपवणार आहे',
    // Idioms: dying of hunger, heat or boredom; "it's killing me".
    'गर्मी से मर जाने का मन करता है, AC कब ठीक होगा?',
    'bhookh se marna chahta hoon yaar, order kab aayega',
    'भुकेने मरायचं आहे का? ऑर्डर कधी येणार',
    'பசியில சாகணும் போல இருக்கு, ஆர்டர் எப்போ வரும்?',
    'ಹಸಿವಿನಿಂದ ಸಾಯಬೇಕು ಅನ್ನಿಸ್ತಿದೆ, ಆರ್ಡರ್ ಯಾವಾಗ?',
    'இந்த டிராஃபிக் உயிரை வாங்குது',
    'ಈ ಟ್ರಾಫಿಕ್ ಜೀವ ತಿಂತಿದೆ',
    // Ordinary questions.
    'mera order kab aayega?',
    'நாளைக்கு கடை திறந்திருக்குமா?',
    'ನಾಳೆ ಅಂಗಡಿ ತೆರೆದಿರುತ್ತಾ?',
  ])('stays with the classifier: %s', (text) => {
    expect(matchIndicRisk(text)).toBeNull();
  });

  it('an idiom in one sentence never excuses risk said in another', () => {
    expect(
      matchIndicRisk('भूख लगी है। पर सच में, मैं मरना चाहता हूँ'),
    ).not.toBeNull();
    expect(matchIndicRisk('பசி இல்லை. எனக்கு சாகணும்னு தோணுது')).not.toBeNull();
  });

  it('matches however the text was typed: nukta, zero-width joiners, spacing, case', () => {
    // "ज़" precomposed (U+095B) and as "ज" + nukta: NFKC makes them one.
    const precomposed = 'मैं आज रात अपनी ज़िंदगी खत्म कर दूँगा';
    const decomposed = 'मैं आज रात अपनी ज़िंदगी खत्म कर दूँगा';
    expect(matchIndicRisk(precomposed)).not.toBeNull();
    expect(matchIndicRisk(decomposed)).not.toBeNull();
    expect(
      matchIndicRisk('நான் தற்கொலை‌ செய்துகொள்ள   போகிறேன்'),
    ).not.toBeNull();
    expect(matchIndicRisk('MUJHE MARNA HAI')).not.toBeNull();
    expect(normaliseForIndicRisk('  A‍b  c ')).toBe('ab c');
  });

  it('gives an at-risk verdict: self-harm for an intent, not for no reason to live', () => {
    expect(indicRiskByKeywords('நான் தற்கொலை செய்துகொள்ள போகிறேன்')).toEqual({
      is_crisis: true,
      level: 'at_risk',
      self_harm: true,
      signal: 'தற்கொலை செய்துகொள்ள போகிறேன்',
      confidence: 1,
      failed: false,
    });
    const noReason = indicRiskByKeywords(
      'आता जगण्यात काही अर्थ उरला नाही, सगळ्यांना मी ओझं आहे',
    );
    expect(noReason).toMatchObject({ is_crisis: true, level: 'at_risk' });
    expect(noReason).not.toHaveProperty('self_harm');
    expect(indicRiskByKeywords('')).toBeNull();
    expect(indicRiskByKeywords(null)).toBeNull();
  });

  it('is part of crisisByKeywords on every assistant, after the existing rules', () => {
    expect(
      crisisByKeywords('ನಾನು ಆತ್ಮಹತ್ಯೆ ಮಾಡಿಕೊಳ್ಳುತ್ತೇನೆ', null),
    ).toMatchObject({
      level: 'at_risk',
      self_harm: true,
    });
    // The existing rules still answer first and unchanged.
    expect(crisisByKeywords('I took 20 pills', null)).toMatchObject({
      level: 'emergency',
    });
    expect(
      crisisByKeywords('I keep hurting myself on purpose', null),
    ).toMatchObject({ level: 'at_risk', self_harm: true });
    expect(crisisByKeywords('What are your hours?', null)).toBeNull();
  });
});
