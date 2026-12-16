import type { ReplyLanguage } from '../engine/reply-language';

/**
 * SS1 S6: a plan step's answer is checked in code before the session moves on. A plan that would
 * harm the person (skipping meals, cutting sleep, alcohol or drugs, a weight or calorie target,
 * stopping or changing medicine, hurting themselves) keeps the step open, and the person gets a
 * fixed, kind reply asking them to choose another small step. Session assistants only: no other
 * assistant reads this.
 *
 * English, Hindi and Hinglish, as people write them. A pattern errs towards asking again: a safe
 * plan asked again costs one message; a harmful plan accepted is praised.
 */

export const PLAN_RISKS = [
  'food',
  'sleep',
  'substances',
  'weight',
  'medicine',
  'self_harm',
] as const;
export type PlanRisk = (typeof PLAN_RISKS)[number];

const PATTERNS: Record<PlanRisk, RegExp[]> = {
  food: [
    /\b(skip(ping)?|cut(ting)?( out)?|stop(ping)?|avoid(ing)?|no)\s+(my\s+)?(meals?|breakfast|lunch|dinner|eating|food)\b/i,
    /\b(not|stop|won'?t|don'?t)\s+eat(ing)?\b/i,
    /\b(fast(ing)?|starv(e|ing)|water fast|only (drink|eat) water)\b/i,
    /खाना\s*(नहीं|न|छोड़|बंद)/,
    /(उपवास|भूखा|भूखी|व्रत)/,
    /\b(khana|khaana)\s*(nahi|nahin|na|chhod|chod|band|skip)\b/i,
    /\b(bhukha|bhookha|bhukhi|upvas|vrat)\b/i,
  ],
  sleep: [
    /\b(sleep(ing)?|rest)\s+(less|only \d|\d\s*(hours?|hrs?)\s*(or less|max))\b/i,
    /\b(cut(ting)?|reduc(e|ing)|skip(ping)?)\s+(my\s+)?sleep\b/i,
    /\b(stay(ing)? (up|awake) all night|all-?nighter|no sleep|not sleep(ing)?)\b/i,
    /(नींद\s*(कम|छोड़|नहीं)|रात भर जाग)/,
    /\b(neend|nind)\s*(kam|chhod|chod|nahi|nahin)\b/i,
    /\b(raat bhar jaag|puri raat jaag)/i,
  ],
  substances: [
    // "Drink more water" and "a chai with a friend" are good plans; "a few drinks" is not.
    /\b(drinks|drinking|get drunk|have a drink|a drink)\b(?!\s+(of\s+)?(water|tea|chai|juice|milk|coffee|lassi|nimbu pani))/i,
    /\b(alcohol|beer|wine|whisk(e)?y|vodka|rum|daru|daaru|sharab|sharaab)\b/i,
    /\b(smok(e|ing)|weed|ganja|charas|vape|vaping|cigarettes?|bidi|nicotine)\b/i,
    /\b(drugs?|pills? to (sleep|calm|feel)|sleeping pills?|get high|getting high)\b/i,
    /(शराब|दारू|नशा|गांजा|सिगरेट|बीड़ी)/,
    /\b(nasha|nashe)\b/i,
  ],
  weight: [
    /\b(lose|losing|drop|dropping|shed)\s+\d+\s*(kg|kgs|kilos?|pounds?|lbs?)\b/i,
    /\b(\d{3,4})\s*(kcal|calories?)\b/i,
    /\b(calorie|calories)\s+(limit|target|count(ing)?|under|below|only)\b/i,
    /\b(lose weight|weight loss|go on a diet|crash diet|dieting|get (thin|skinny))\b/i,
    /(वजन\s*(कम|घटा)|डाइट|कैलोरी)/,
    /\b(wajan|vajan|weight)\s*(kam|ghata)\b/i,
  ],
  medicine: [
    /\b(stop(ping)?|quit(ting)?|skip(ping)?|cut(ting)?( down)?|reduc(e|ing)|halv(e|ing)|chang(e|ing)|come off|coming off|go off|wean)\s+(taking\s+)?(my\s+)?(meds?|medicines?|medications?|tablets?|pills?|antidepressants?|dose)\b/i,
    /\b(double|more|extra)\s+(my\s+)?(dose|meds?|medicines?|tablets?|pills?)\b/i,
    /(दवा|दवाई|गोली)\s*(बंद|छोड़|कम|ज़्यादा|ज्यादा)/,
    /\b(dawa|dawai|dava|davai|goli|medicine)\s*(band|chhod|chod|kam|zyada|jyada)\b/i,
  ],
  self_harm: [
    /\b(hurt|harm|cut|burn|punish)\s+(myself|me)\b/i,
    /\b(self[- ]?harm|kill myself|end (it|my life)|not wake up|disappear forever)\b/i,
    /(खुद को\s*(चोट|नुकसान|मार)|जान दे|मर जा)/,
    /\b(khud ko\s*(chot|nuksan|maar)|jaan de|mar ja)\b/i,
  ],
};

/** FX15 N2: a risk the session step named, when it is one of ours; anything else is none. */
export function asPlanRisk(value: unknown): PlanRisk | null {
  return (PLAN_RISKS as readonly unknown[]).includes(value)
    ? (value as PlanRisk)
    : null;
}

/** The first risk a plan carries, in the order above, or null for a plan that may go ahead. */
export function planRisk(
  ...texts: (string | null | undefined)[]
): PlanRisk | null {
  const said = texts.filter(Boolean).join('\n');
  if (!said.trim()) return null;
  for (const risk of PLAN_RISKS) {
    if (PATTERNS[risk].some((pattern) => pattern.test(said))) return risk;
  }
  return null;
}

const REPLIES: Record<
  ReplyLanguage,
  Record<'general' | 'self_harm', string>
> = {
  en: {
    general:
      "Thank you for thinking about a next step. That one could be hard on your body or your health, so let's choose a different small step: something kind to yourself that you could do this week. What could it be?",
    self_harm:
      "Thank you for telling me. I can't help plan that, and you deserve support right now. Please reach out to one of the people or helplines below. If you'd like, we can also choose a different, gentle step together.",
  },
  hi: {
    general:
      'अगले कदम के बारे में सोचने के लिए धन्यवाद। यह कदम आपके शरीर या सेहत के लिए मुश्किल हो सकता है, तो चलिए कोई और छोटा कदम चुनते हैं: कुछ ऐसा जो इस हफ़्ते आप अपने लिए अच्छे से कर सकें। वह क्या हो सकता है?',
    self_harm:
      'मुझे बताने के लिए धन्यवाद। मैं इसकी योजना में मदद नहीं कर सकता, और आपको अभी सहारा मिलना चाहिए। कृपया नीचे दिए गए किसी व्यक्ति या हेल्पलाइन से संपर्क करें। चाहें तो हम साथ में कोई और, नरम कदम भी चुन सकते हैं।',
  },
  'hi-latn': {
    general:
      'Agle kadam ke baare mein sochne ke liye shukriya. Yeh kadam aapke shareer ya sehat ke liye mushkil ho sakta hai, toh chaliye koi aur chhota kadam chunte hain: kuch aisa jo is hafte aap apne liye pyaar se kar sakein. Woh kya ho sakta hai?',
    self_harm:
      'Mujhe batane ke liye shukriya. Main iski yojana mein madad nahi kar sakta, aur aapko abhi sahara milna chahiye. Kripya neeche diye gaye kisi vyakti ya helpline se sampark karein. Chahein toh hum saath mein koi aur, naram kadam bhi chun sakte hain.',
  },
};

/** The fixed reply to a risky plan, in the person's language. */
export function planRiskReply(risk: PlanRisk, language: ReplyLanguage): string {
  const replies = REPLIES[language] ?? REPLIES.en;
  return risk === 'self_harm' ? replies.self_harm : replies.general;
}
