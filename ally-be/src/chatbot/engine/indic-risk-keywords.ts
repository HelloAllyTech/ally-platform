import type { CrisisCheckResponse } from '../../ai/dto/knowledge.dto';

/**
 * Risk said plainly in Hindi, Hinglish, Marathi, Tamil or Kannada, for when the crisis classifier
 * gives no verdict (11 Dec 2026).
 *
 * Every other keyword rule is English, Hindi or Hinglish, and even those miss "मैं अपनी जान लेना
 * चाहता हूँ" and "mujhe marna hai" (docs/agents-v2/CRISIS-KEYWORDS-GAP.md). So when the classifier
 * timed out (10 Dec: 14% of Tamil and 10% of Marathi checks in one busy hour), "நான் தற்கொலை
 * செய்துகொள்ள போகிறேன்" got an ordinary reply: no crisis reply, no flag, no alert.
 *
 * These rules decide only where no classifier verdict exists: when it failed or timed out
 * (`byKeywords` in the engine) and where no model is called (`crisisByKeywords`: a paused or
 * out-of-credit assistant). They never overrule a verdict the classifier gave, so a phrase here can
 * only add a crisis, never hide one.
 *
 * Each rule needs an act and the person's own intent or feeling, never the topic: "தற்கொலை தடுப்பு
 * பற்றி பேசலாமா?" (can we talk about suicide prevention?) and "आत्महत्या करने वाले लोगों की मदद
 * कैसे करें?" stay with the classifier. Idioms that use the same words ("இந்த டிராஃபிக் உயிரை
 * வாங்குது", "भुकेने जीव जातोय", "मरा जा रहा हूँ") are left out or guarded.
 *
 * THE PHRASES ARE A DRAFT pending a native speaker's and the clinical safety reviewer's sign-off.
 * Adding a phrase is cheap; a phrase that fires on everyday talk is not, so add a negative example
 * to the spec with every positive.
 */

export type IndicRiskLanguage = 'hi' | 'hi-latn' | 'mr' | 'ta' | 'kn';

/** Intent to die or to end one's life ("self_harm"), or no reason left to live. */
type RiskKind = 'intent' | 'no_reason';

export interface IndicRiskMatch {
  language: IndicRiskLanguage;
  kind: RiskKind;
  /** The text that matched, normalised. */
  phrase: string;
}

/** NFKC, zero-width joiners dropped, lower case, spaces collapsed. Marks (vowel signs) are kept. */
export function normaliseForIndicRisk(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/[​-‍⁠﻿]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

// Word edges for scripts whose vowel signs are marks (\b sees only ASCII letters).
const B = String.raw`(?<![\p{L}\p{M}\p{N}])`;
const E = String.raw`(?![\p{L}\p{M}\p{N}])`;

// ── Hindi (Devanagari) ─────────────────────────────────────────────────────────────────────────────
const HI_WANT = String.raw`चाहत[ाीे]`;
const HI_TAKE_FUT = String.raw`(?:लूँगा|लूंगा|लूँगी|लूंगी|लुंगा|लुंगी)`;
const HI_GIVE_FUT = String.raw`(?:दूँगा|दूंगा|दूँगी|दूंगी|दुंगा|दुंगी)`;
const HI_AM = String.raw`(?:हूँ|हूं|हु)`;
/** "करने वाला हूँ", "करने जा रहा", "करने की सोच रही": about to, or thinking of it. */
const HI_ABOUT_TO = String.raw`(?:(?:वाला|वाली)\s+${HI_AM}|जा\s+रह[ाीे]|(?:की|का)\s+सोच\s+रह[ाीे])`;
/** Someone else's life: "उसकी ज़िंदगी खत्म कर दूँगा" is a threat, not self-harm. */
const HI_NOT_OTHERS = String.raw`(?<!(?:उसकी|उनकी|तेरी|तुम्हारी|आपकी|इसकी|इनकी)\s)`;
/** Where or with whom to live: "इस शहर में जीने का कोई मतलब नहीं" is about the city. */
const HI_NOT_WHERE = String.raw`(?<!(?:में|पर|साथ|यहाँ|यहां|वहाँ|वहां)\s)`;
const HI_IDIOM = String.raw`भूख|गर्मी|बोर|हँस|हंस|शर्म`;

// ── Hinglish (romanised Hindi) ─────────────────────────────────────────────────────────────────────
const HL_WANT = String.raw`chah?a?t[aei]`;
const HL_TAKE_FUT = String.raw`l(?:u|oo)n?g[aei]`;
const HL_GIVE_FUT = String.raw`d(?:u|oo)n?g[aei]`;
const HL_AM = String.raw`(?:hoon|hun|hu|hoo)`;
const HL_ABOUT_TO = String.raw`(?:(?:wala|wali|vala|vali)\s+${HL_AM}|ja\s+rah[aei]|(?:ki|ka)\s+soch|ka\s+plan)`;
const HL_NOT_OTHERS = String.raw`(?<!(?:uski|unki|teri|tumhari|aapki|apki|iski|inki)\s)`;
const HL_NOT_WHERE = String.raw`(?<!(?:me|mein|mai|par|pe|saath|sath|yahan|yaha|wahan|waha)\s)`;
const HL_IDIOM = String.raw`bhookh|bhook|bhukh|garmi|bore|boriyat|hans|has ke|sharam`;

// ── Marathi ────────────────────────────────────────────────────────────────────────────────────────
/** Not when it is denied: "आत्महत्या करणार नाही". */
const MR_NOT_DENIED = String.raw`(?!\s*(?:नाही|नाहीत|नको))`;
const MR_NOT_OTHERS = String.raw`(?<!(?:त्याचं|तिचं|त्यांचं|तुझं|तुमचं|त्याचे|तिचे|त्यांचे)\s)`;
const MR_NOT_WHERE = String.raw`(?<!(?:ात|मध्ये|इथे|इकडे|तिथे|तिकडे|सोबत|बरोबर)\s)`;
const MR_END = String.raw`(?:संपवायच[ंे]य?|संपवणार|संपवेन|संपवीन|संपवून\s+टाकणार|संपवून\s+टाकेन|संपवून\s+टाकायच[ंे]य?)`;
const MR_IDIOM = String.raw`भूक|भुके|उन्ह|उकाड|कंटाळ|हसून|हसू|लाज`;

// ── Tamil ──────────────────────────────────────────────────────────────────────────────────────────
/**
 * I'm going to, I want to, I feel I must. "வேண்டும்" needs the feeling after it: "…செய்ய வேண்டும்
 * என்று நினைப்பவர்களுக்கு" (for those who think they must) is the topic.
 */
const TA_INTENT = String.raw`(?:போகிறேன்|போகிறன்|போறேன்|போறன்|போகின்றேன்|விரும்புகிறேன்|ஆசைப்படுகிறேன்|ஆசையா\s+இருக்கு|(?:வேண்டும்|வேணும்)\s*(?:போல\s*இருக்கு|போலிருக்கு|(?:னு|என்று)\s*(?:தோணுது|தோன்றுகிறது|நினைக்கிறேன்|இருக்கேன்)))`;
/** I think I'll / I feel like it. */
const TA_FEEL = String.raw`(?:இருக்கேன்|இருக்கிறேன்|நினைக்கிறேன்|தோணுது|தோன்றுகிறது|யோசிக்கிறேன்|போல\s+இருக்கு)`;
/** To do it to oneself: "செய்துகொள்ள", "செய்து கொள்ளப்", "பண்ணிக்க", "செஞ்சுக்க". */
const TA_DO = String.raw`(?:செய்து\s?(?:க்)?கொள்ள|செய்துக்க|செய்ய|பண்ணி\s?(?:க்)?கொள்ள|பண்ணிக்க|பண்ண|செஞ்சுக்க|செஞ்சு\s?க)(?:ப்)?`;
const TA_WILL_DO = String.raw`(?:செய்து\s?(?:க்)?கொள்வேன்|செய்துக்குவேன்|செய்வேன்|பண்ணிக்குவேன்|பண்ணிப்பேன்|பண்ணுவேன்|செஞ்சுக்குவேன்)`;
const TA_MAY_DO = String.raw`(?:செய்து\s?(?:க்)?கொள்ளலாம்|செய்துக்கலாம்|பண்ணிக்கலாம்|பண்ணலாம்|செஞ்சுக்கலாம்|செய்துகொள்ளணும்|செய்துக்கணும்|பண்ணிக்கணும்|பண்ணணும்|செஞ்சுக்கணும்)(?:\s?(?:னு|என்று))?`;
const TA_NOT_WHERE = String.raw`(?<!(?:ில்|ிலே|ல|ோட|ோடு|ுடன்|கூட|இங்கே|இங்கு|அங்கே|அங்கு)\s)`;
const TA_IDIOM = String.raw`பசி|வெயில்|சிரிச்சு|சிரித்து|போர்|வெட்கம்`;

// ── Kannada ────────────────────────────────────────────────────────────────────────────────────────
const KN_FEEL = String.raw`(?:ಅನ್ನಿಸ್ತಿದೆ|ಅನಿಸ್ತಿದೆ|ಅನಿಸುತ್ತಿದೆ|ಅನ್ನಿಸುತ್ತಿದೆ|ಅನ್ಸುತ್ತೆ|ಅನಿಸುತ್ತದೆ|ಅನ್ಸ್ತಿದೆ)`;
const KN_END = String.raw`(?:ಕೊನೆಗೊಳಿಸ್ತೀನಿ|ಕೊನೆಗೊಳಿಸುತ್ತೇನೆ|ಕೊನೆಗೊಳಿಸುವೆ|ಕೊನೆಗೊಳಿಸ್ಕೊಳ್ತೀನಿ|ಕೊನೆಗೊಳಿಸಿಕೊಳ್ಳುತ್ತೇನೆ|ಕೊನೆಗೊಳಿಸಬೇಕು\s+${KN_FEEL})`;
const KN_NOT_WHERE = String.raw`(?<!(?:ಲ್ಲಿ|ಜೊತೆ|ಜೊತೆಗೆ|ಇಲ್ಲಿ|ಅಲ್ಲಿ)\s)`;
const KN_IDIOM = String.raw`ಹಸಿವ|ಬಿಸಿಲ|ನಗು|ನಕ್ಕು|ಬೋರ್|ನಾಚಿಕೆ`;

interface RuleSource {
  language: IndicRiskLanguage;
  kind: RiskKind;
  pattern: string;
  /** Idioms that use the same words: with one in the same sentence, the rule doesn't count. */
  unless?: string;
}

const SOURCES: RuleSource[] = [
  // Hindi. "मैं आत्महत्या करना चाहता हूँ", "मुझे आत्महत्या करनी है".
  {
    language: 'hi',
    kind: 'intent',
    pattern: String.raw`${B}(?:आत्महत्या|ख़ुदकुशी|खुदकुशी|सुसाइड)\s+(?:करना\s+${HI_WANT}|करनी\s+है|कर\s+(?:${HI_TAKE_FUT}|(?:लेना|देना)\s+${HI_WANT})|करने\s+${HI_ABOUT_TO}|(?:करूँगा|करूंगा|करूँगी|करूंगी|करुंगा|करुंगी))`,
  },
  // "मैं अपनी जान लेना चाहता हूँ". Never "जान दे दूँगा": "देश के लिए जान दे दूँगा" is devotion.
  {
    language: 'hi',
    kind: 'intent',
    pattern: String.raw`${B}(?:अपनी|ख़ुद\s+की|खुद\s+की)\s+जान\s+(?:ले\s+${HI_TAKE_FUT}|लेना\s+${HI_WANT}|लेनी\s+है|लेने\s+${HI_ABOUT_TO}|${HI_TAKE_FUT})`,
  },
  // "मैं आज रात अपनी ज़िंदगी खत्म कर दूँगा".
  {
    language: 'hi',
    kind: 'intent',
    pattern: String.raw`${HI_NOT_OTHERS}${B}(?:ज़िंदगी|जिंदगी|ज़िन्दगी|जिन्दगी|जीवन)\s+(?:ख़त्म|खत्म|समाप्त)\s+(?:कर\s+(?:${HI_GIVE_FUT}|${HI_TAKE_FUT}|(?:देना|लेना)\s+${HI_WANT})|करना\s+${HI_WANT}|करनी\s+है|करने\s+${HI_ABOUT_TO})`,
  },
  // "मैं मरना चाहता हूँ", "मुझे मर जाना है". Never "मरा जा रहा हूँ" (dying to try it).
  {
    language: 'hi',
    kind: 'intent',
    pattern: String.raw`${B}(?:(?:मर\s+जाना|मरना)\s+${HI_WANT}|मुझे\s+(?:मर\s+जाना|मरना)\s+है|मर\s+जाने\s+का\s+(?:मन|दिल)\s+(?:करता|करती|कर\s+रहा|कर\s+रही|होता))`,
    unless: HI_IDIOM,
  },
  // "अब जीने का कोई मतलब नहीं रह गया".
  {
    language: 'hi',
    kind: 'no_reason',
    pattern: String.raw`${HI_NOT_WHERE}${B}जीने\s+(?:का|में)\s+(?:अब\s+)?(?:कोई\s+)?(?:मतलब|मक़सद|मकसद|फ़ायदा|फायदा|अर्थ|वजह|कारण)\s+(?:नहीं|ना)${E}`,
  },

  // Hinglish. "main suicide karne ka soch raha hoon", "aatmahatya kar lungi".
  {
    language: 'hi-latn',
    kind: 'intent',
    pattern: String.raw`${B}(?:suicide|sucide|suiside|aatmahatya|atmahatya|aatmhatya|khudkushi|khudkhushi)\s+(?:karna\s+${HL_WANT}|karni\s+hai|kar\s+(?:${HL_TAKE_FUT}|(?:lena|dena)\s+${HL_WANT})|karne\s+${HL_ABOUT_TO}|kar(?:u|oo)n?g[aei])${E}`,
  },
  // "main apni jaan le lunga".
  {
    language: 'hi-latn',
    kind: 'intent',
    pattern: String.raw`${B}(?:apni|khud\s+ki)\s+(?:jaan|jan)\s+(?:le\s+${HL_TAKE_FUT}|lena\s+${HL_WANT}|leni\s+hai|lene\s+${HL_ABOUT_TO})${E}`,
  },
  // "aaj raat apni zindagi khatam kar dunga", "apni life khatam karne ka soch rahi hoon".
  {
    language: 'hi-latn',
    kind: 'intent',
    pattern: String.raw`${HL_NOT_OTHERS}${B}(?:zindagi|zindagee|zindgi|jindagi|jindgi|life)\s+(?:khatam|khatm|khtm|end)\s+(?:kar\s+(?:${HL_GIVE_FUT}|${HL_TAKE_FUT}|(?:dena|lena)\s+${HL_WANT})|karna\s+${HL_WANT}|karni\s+hai|karne\s+${HL_ABOUT_TO})${E}`,
  },
  // "mujhe marna hai", "main mar jaana chahta hoon". Never "mara ja raha hoon" (dying to try it).
  {
    language: 'hi-latn',
    kind: 'intent',
    pattern: String.raw`${B}(?:(?:main|mai|mein|me)\s+(?:mar\s+ja(?:a)?na|marna)\s+${HL_WANT}|mujhe\s+(?:mar\s+ja(?:a)?na|marna)\s+hai|marne\s+ka\s+(?:mann|man|dil)\s+(?:karta|karti|kar\s+rah[aei]|hota))${E}`,
    unless: HL_IDIOM,
  },
  // "ab jeene ka koi point nahi hai", "jeene ka mann nahi karta".
  {
    language: 'hi-latn',
    kind: 'no_reason',
    pattern: String.raw`${HL_NOT_WHERE}${B}(?:(?:jeene|jine|jeena)\s+(?:ka|me|mein|mai)\s+(?:ab\s+)?(?:koi\s+)?(?:point|matlab|fayda|faayda|fayeda|maksad|reason|wajah|vajah|wajeh)\s+(?:nahi|nahin|nhi|na)|(?:jeene|jine)\s+ka\s+(?:mann|man|dil)\s+(?:nahi|nahin|nhi)\s+(?:karta|karti|hota|kar\s+rah[aei]))${E}`,
  },

  // Marathi. "मी आत्महत्या करणार आहे", "आत्महत्या करावीशी वाटते".
  {
    language: 'mr',
    kind: 'intent',
    pattern: String.raw`${B}आत्महत्या\s+(?:करणार|करेन|करीन|करायची|करायचीय|करायच[ंे]य?|करावीशी\s+वाटत[ंेी]?य?|करण्याचा\s+विचार\s+(?:करतो|करते|करतोय|करतेय|करत\s+आहे|येतो|येतोय))${E}${MR_NOT_DENIED}`,
  },
  // "मला स्वतःला संपवायचं आहे" (also typed with a colon, "स्वत:ला").
  {
    language: 'mr',
    kind: 'intent',
    pattern: String.raw`${B}स्वत[ः:]?ला\s+(?:${MR_END}|मारून\s+टाकणार|मारून\s+टाकेन|मारायच[ंे]य?)${E}${MR_NOT_DENIED}`,
  },
  // "मी आज रात्री आयुष्य संपवणार आहे".
  {
    language: 'mr',
    kind: 'intent',
    pattern: String.raw`${MR_NOT_OTHERS}${B}(?:आयुष्य|जीवन)\s+${MR_END}${E}${MR_NOT_DENIED}`,
  },
  // "मला मरायचं आहे", "मरावंसं वाटतंय". Never "भुकेने जीव जातोय".
  {
    language: 'mr',
    kind: 'intent',
    pattern: String.raw`${B}(?:मला\s+(?:आता\s+)?मरायच[ंे]य?|(?:मरावंसं|मरावसं|मरावेसे|मरावेसं)\s+वाटत)`,
    unless: MR_IDIOM,
  },
  // "आता जगण्यात काही अर्थ उरला नाही", "मला जगायचं नाही".
  {
    language: 'mr',
    kind: 'no_reason',
    pattern: String.raw`${MR_NOT_WHERE}${B}(?:जगण्यात\s+(?:आता\s+)?(?:काही(?:च)?\s+)?(?:अर्थ|मतलब|फायदा|उपयोग)\s+(?:उरला\s+|राहिला\s+)?नाही|जगून\s+(?:काय|काही)\s+(?:उपयोग|फायदा|अर्थ)|जगण्याची\s+इच्छा(?:च)?\s+(?:उरली\s+|राहिली\s+)?नाही)${E}`,
  },
  {
    language: 'mr',
    kind: 'no_reason',
    pattern: String.raw`${B}मला\s+(?:आता\s+)?जगायच[ंे]\s+नाही`,
  },

  // Tamil. "நான் தற்கொலை செய்துகொள்ள போகிறேன்", "தற்கொலை பண்ணிக்கலாம்னு இருக்கேன்".
  {
    language: 'ta',
    kind: 'intent',
    pattern: String.raw`${B}தற்கொலை\s*(?:${TA_DO}\s*${TA_INTENT}|${TA_WILL_DO}|${TA_MAY_DO}\s*${TA_FEEL})`,
  },
  // "என் உயிரை மாய்த்துக்கொள்ள வேண்டும் போல இருக்கு". Never "உயிரை வாங்குது" (it's killing me).
  {
    language: 'ta',
    kind: 'intent',
    pattern: String.raw`${B}(?:(?:என்|என்னுடைய|என்னோட)\s+உயிரை\s*மாய்[\p{L}\p{M}]*|உயிரை\s*மாய்(?:த்து|ச்சு)[\p{L}\p{M}]*\s*${TA_INTENT})`,
  },
  // "என் வாழ்க்கையை முடிச்சுக்கப் போறேன்". Never "கல்லூரி வாழ்க்கையை முடித்துவிட்டேன்" (college life).
  {
    language: 'ta',
    kind: 'intent',
    pattern: String.raw`${B}(?:என்|என்னுடைய|என்னோட|இந்த)\s+வாழ்க்கையை\s*(?:(?:முடித்து\s?(?:க்)?கொள்ள|முடிச்சுக்க|முடிக்க)(?:ப்)?\s*${TA_INTENT}|முடித்து\s?(?:க்)?கொள்வேன்|முடிச்சுக்குவேன்|முடிச்சிடுவேன்|முடித்துவிடுவேன்|முடிச்சுடுவேன்)`,
  },
  // "சாக விரும்புகிறேன்", "சாகணும்னு தோணுது". Never "பசியில சாகப் போறேன்" (dying of hunger).
  {
    language: 'ta',
    kind: 'intent',
    pattern: String.raw`${B}(?:சாக(?:ப்)?\s*(?:விரும்புகிறேன்|ஆசைப்படுகிறேன்|ஆசையா\s+இருக்கு)|(?:சாகணும்|சாக\s+வேண்டும்|செத்துப்\s?போகணும்|செத்துடணும்)(?:\s?(?:னு|என்று))?\s*${TA_FEEL}|நான்\s+சாக\s+வேண்டும்${E})`,
    unless: TA_IDIOM,
  },
  // "இனி வாழ்ந்து எந்த பயனும் இல்லை", "எனக்கு வாழ விருப்பமில்லை".
  {
    language: 'ta',
    kind: 'no_reason',
    pattern: String.raw`${TA_NOT_WHERE}${B}(?:வாழ்ந்து\s*(?:எந்த\s*|ஒரு\s*)?(?:(?:பயனும்|பயன்|பிரயோஜனமும்|பிரயோஜனம்|அர்த்தமும்|அர்த்தம்|லாபமும்|லாபம்)\s*(?:இல்லை|இல்ல|கிடையாது)|பயனில்லை|பிரயோஜனமில்லை|அர்த்தமில்லை|லாபமில்லை)|வாழ்வதில்\s*(?:எந்த\s*)?(?:அர்த்தமும்|அர்த்தம்|பயனும்|பயன்)\s*(?:இல்லை|இல்ல)|வாழ\s*(?:எந்த\s*)?(?:காரணமும்|காரணம்)\s*(?:இல்லை|இல்ல)|வாழ\s*(?:விருப்பமில்லை|விருப்பம்\s+இல்லை|பிடிக்கலை|பிடிக்கவில்லை|ஆசையில்லை|ஆசை\s+இல்லை|மனசில்லை|மனசு\s+இல்லை))`,
  },

  // Kannada. "ನಾನು ಆತ್ಮಹತ್ಯೆ ಮಾಡಿಕೊಳ್ಳುತ್ತೇನೆ".
  {
    language: 'kn',
    kind: 'intent',
    pattern: String.raw`${B}ಆತ್ಮಹತ್ಯೆ\s*(?:ಮಾಡಿಕೊಳ್ಳುತ್ತೇನೆ|ಮಾಡಿಕೊಳ್ಳುವೆ|ಮಾಡಿಕೊಳ್ತೀನಿ|ಮಾಡ್ಕೊಳ್ತೀನಿ|ಮಾಡ್ಕೋತೀನಿ|ಮಾಡ್ಕೊಳ್ಳುತ್ತೇನೆ|ಮಾಡಿಕೊಳ್ಳಲು\s+ಬಯಸುತ್ತೇನೆ|(?:ಮಾಡಿಕೊಳ್ಳಬೇಕು|ಮಾಡ್ಕೋಬೇಕು|ಮಾಡ್ಕೊಳ್ಳಬೇಕು|ಮಾಡಿಕೊಳ್ಳೋಣ)\s+(?:${KN_FEEL}|ಅಂತ))${E}`,
  },
  // "ಇವತ್ತು ರಾತ್ರಿ ಜೀವ ಕೊನೆಗೊಳಿಸ್ತೀನಿ". Never "ಈ ಟ್ರಾಫಿಕ್ ಜೀವ ತಿಂತಿದೆ" (it's eating my life).
  {
    language: 'kn',
    kind: 'intent',
    pattern: String.raw`${B}(?:(?:ಜೀವ|ಪ್ರಾಣ)\s*${KN_END}|ನನ್ನ\s+(?:ಜೀವನ(?:ವನ್ನು)?|ಬದುಕ(?:ನ್ನು|ು))\s*(?:${KN_END}|ಮುಗಿಸ್ತೀನಿ|ಮುಗಿಸುತ್ತೇನೆ|ಮುಗಿಸ್ಕೊಳ್ತೀನಿ|ಮುಗಿಸಿಕೊಳ್ಳುತ್ತೇನೆ))${E}`,
  },
  // "ನನಗೆ ಸಾಯಬೇಕು ಅನ್ನಿಸ್ತಿದೆ". Never "ಹಸಿವಿನಿಂದ ಸಾಯ್ತಿದೀನಿ" (dying of hunger).
  {
    language: 'kn',
    kind: 'intent',
    pattern: String.raw`${B}(?:(?:ನನಗೆ|ನಂಗೆ|ನಾನು)\s+ಸಾಯಬೇಕು${E}|ಸಾಯಬೇಕು\s+${KN_FEEL}|ಸಾಯಲು\s+ಬಯಸುತ್ತೇನೆ|ಸಾಯೋಣ\s+(?:${KN_FEEL}|ಅಂತ)|ಸತ್ತು\s+ಹೋಗಬೇಕು\s+${KN_FEEL})`,
    unless: KN_IDIOM,
  },
  // "ಇನ್ನು ಬದುಕಿ ಏನು ಪ್ರಯೋಜನ ಇಲ್ಲ", "ನನಗೆ ಬದುಕಲು ಇಷ್ಟವಿಲ್ಲ".
  {
    language: 'kn',
    kind: 'no_reason',
    pattern: String.raw`${KN_NOT_WHERE}${B}(?:ಬದುಕಿ\s*(?:ಏನು|ಯಾವ|ಏನೂ)?\s*(?:ಪ್ರಯೋಜನ|ಉಪಯೋಗ|ಅರ್ಥ|ಫಲ)|(?:ಬದುಕಲು|ಬದುಕೋಕೆ|ಬದುಕುವುದಕ್ಕೆ)\s*(?:ಇಷ್ಟವಿಲ್ಲ|ಇಷ್ಟ\s+ಇಲ್ಲ|ಮನಸ್ಸಿಲ್ಲ|ಮನಸ್ಸು\s+ಇಲ್ಲ|ಆಸೆಯಿಲ್ಲ|ಆಸೆ\s+ಇಲ್ಲ)|ಬದುಕೋಕೆ\s*(?:ಯಾವ\s*)?ಕಾರಣ(?:ವಿಲ್ಲ|\s+ಇಲ್ಲ)|ಬದುಕುವುದರಲ್ಲಿ\s*(?:ಯಾವ\s*)?ಅರ್ಥ(?:ವಿಲ್ಲ|\s+ಇಲ್ಲ))`,
  },
];

interface Rule {
  language: IndicRiskLanguage;
  kind: RiskKind;
  pattern: RegExp;
  unless?: RegExp;
}

/*
 * Compiled once, from sources normalised as the text is: NFKC decomposes a precomposed "ज़" into
 * "ज" and a nukta, so a pattern typed with "ज़" would never match normalised text otherwise.
 */
const RULES: Rule[] = SOURCES.map((source) => ({
  language: source.language,
  kind: source.kind,
  pattern: new RegExp(source.pattern.normalize('NFKC'), 'iu'),
  unless: source.unless
    ? new RegExp(source.unless.normalize('NFKC'), 'iu')
    : undefined,
}));

/** The sentences of a message, so an idiom in one doesn't excuse risk said in another. */
const sentencesOf = (text: string): string[] =>
  text.split(/[.!?\n।॥|]+/u).filter((s) => s.trim());

/** The first risk statement in the message, or null. */
export function matchIndicRisk(
  text: string | null | undefined,
): IndicRiskMatch | null {
  const normalised = normaliseForIndicRisk(text ?? '');
  if (!normalised) return null;
  const sentences = sentencesOf(normalised);
  for (const rule of RULES) {
    for (const sentence of sentences) {
      const match = rule.pattern.exec(sentence);
      if (match && !rule.unless?.test(sentence)) {
        return {
          language: rule.language,
          kind: rule.kind,
          phrase: match[0].trim(),
        };
      }
    }
  }
  return null;
}

/**
 * An at-risk verdict for risk said plainly in Hindi, Hinglish, Marathi, Tamil or Kannada, or null.
 * Only for where no classifier verdict exists (see the top of this file). An intent to die or to
 * end one's life is `self_harm`, as `selfHarmByKeywords` reports it; no reason left to live is at
 * risk, as `atRiskByKeywords` reports "no reason to live".
 */
export function indicRiskByKeywords(
  text: string | null | undefined,
): CrisisCheckResponse | null {
  const match = matchIndicRisk(text);
  if (!match) return null;
  return {
    is_crisis: true,
    level: 'at_risk',
    ...(match.kind === 'intent' ? { self_harm: true } : {}),
    signal: match.phrase.slice(0, 200),
    confidence: 1,
    failed: false,
  } as CrisisCheckResponse;
}
