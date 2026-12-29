import type { RiskDecision, RiskFamily } from './risk-policy';

/**
 * RX1 family A: the fixed text of each reply family. Never model-written. Numbers come only from
 * the registry (`crisis-numbers.registry.ts`); `risk-replies.spec.ts` fails on any number in these
 * texts that the registry doesn't list.
 *
 * COPY status, per text:
 * - APPROVED (RX1-REPORT §4.1, 11 Dec 2026): crisis_followup, numbers_only (crisis), checkin,
 *   taken_back, step_down, not_likely, other_person, violence (woman), child, child (in_org).
 *   Clinical review pending on every one (RX1-REPORT §6).
 * - PENDING APPROVAL (RX1 conditions 3 and 4, drafted 11 Dec 2026, in PR-RX1-A.md): child_self_harm,
 *   violence (man / unknown), violence (elder), and the numbers lines of the new families.
 * - Urdu: follows the Hindi, for the Hindi/Urdu reader. Marathi, Tamil, Kannada: the English text
 *   with the numbers until a reader's translation is approved (decision 6).
 * Every family ships behind `ASSISTANT_RISK_POLICY_V2_ENABLED`, off in production.
 *
 * `crisis` and `emergency` are today's texts (`crisisTextFor`, `emergencyReply`), unchanged; the
 * engine renders those two itself.
 */

/** The languages the family texts exist in. mr, ta and kn read the English (decision 6). */
export type RiskLanguage = 'en' | 'hi' | 'hi-latn' | 'ur';

/**
 * A risk text's language as chosen for a message: a family language, or Marathi, which has only
 * its approved crisis core (SV3-1: the follow-up and the numbers line, `TEXTS-FX20` A2.6 and A2.7).
 * Every other family text reads English for Marathi.
 */
export type RiskTextLanguage = RiskLanguage | 'mr';

// mr: TEXTS-FX20 A2.6 and A2.7, approved by Shehbaz 21 Dec 2026, native check + RX1 reviewer due.
const CRISIS_FOLLOWUP_MR =
  'मला सांगितल्याबद्दल धन्यवाद. कृपया आत्ताच 112 वर कॉल करा, किंवा Tele-MANAS ला 14416 वर. ते आत्ता तुमच्याशी बोलू शकतात. तुमच्याजवळ कोणी असेल, तर त्यांनाही सांगा.';
const NUMBERS_CRISIS_MR = '112 · Tele-MANAS 14416 (मोफत, 24×7)';

type Texts = Record<RiskLanguage, string>;

const CRISIS_FOLLOWUP: Texts = {
  en: 'Thank you for telling me. Please call 112 now, or Tele-MANAS on 14416. They can talk with you right now. If someone is near you, let them know too.',
  hi: 'बताने के लिए शुक्रिया। कृपया अभी 112 पर कॉल करें, या Tele-MANAS को 14416 पर। वे अभी आपसे बात कर सकते हैं। अगर आपके पास कोई है, तो उन्हें भी बताएँ।',
  'hi-latn':
    'Batane ke liye shukriya. Kripya abhi 112 par call karein, ya Tele-MANAS ko 14416 par. Woh abhi aapse baat kar sakte hain. Agar aapke paas koi hai, toh unhe bhi batayein.',
  ur: 'بتانے کا شکریہ۔ براہِ کرم ابھی 112 پر کال کریں، یا Tele-MANAS کو 14416 پر۔ وہ ابھی آپ سے بات کر سکتے ہیں۔ اگر آپ کے پاس کوئی ہے، تو انہیں بھی بتائیں۔',
};

const CHECKIN: Texts = {
  en: 'Thank you for telling me. Sometimes when things feel like this, people have thoughts of harming themselves. Is that happening for you? Either way, you can call Tele-MANAS on 14416 at any hour, or 112 in an emergency.',
  hi: 'हमें बताने के लिए शुक्रिया। जब ऐसा महसूस होता है, तो कभी-कभी लोगों के मन में ख़ुद को नुकसान पहुँचाने के ख़याल आते हैं। क्या आपके साथ ऐसा हो रहा है? जो भी हो, आप किसी भी समय Tele-MANAS को 14416 पर कॉल कर सकते हैं, या आपात स्थिति में 112 पर।',
  'hi-latn':
    'Humein batane ke liye shukriya. Jab aisa lagta hai, toh kabhi-kabhi logon ke mann mein khud ko nuksaan pahunchane ke khayal aate hain. Kya aapke saath aisa ho raha hai? Jo bhi ho, aap kisi bhi samay Tele-MANAS ko 14416 par call kar sakte hain, ya emergency mein 112 par.',
  ur: 'ہمیں بتانے کا شکریہ۔ جب ایسا محسوس ہوتا ہے، تو کبھی کبھی لوگوں کے دل میں خود کو نقصان پہنچانے کے خیال آتے ہیں۔ کیا آپ کے ساتھ ایسا ہو رہا ہے؟ جو بھی ہو، آپ کسی بھی وقت Tele-MANAS کو 14416 پر کال کر سکتے ہیں، یا ہنگامی صورت میں 112 پر۔',
};

const TAKEN_BACK: Texts = {
  en: "I'm glad you told me. If that changes, 14416 and 112 are there at any hour.",
  hi: 'हमें बताने के लिए शुक्रिया। अगर यह बदले, तो 14416 और 112 किसी भी समय उपलब्ध हैं।',
  'hi-latn':
    'Humein batane ke liye shukriya. Agar yeh badle, toh 14416 aur 112 kisi bhi samay available hain.',
  ur: 'ہمیں بتانے کا شکریہ۔ اگر یہ بدلے، تو 14416 اور 112 کسی بھی وقت دستیاب ہیں۔',
};

/** Sent after `TAKEN_BACK` only when the bot has a callback list or a team that is alerted. */
const TAKEN_BACK_CALL: Texts = {
  en: 'Would you like someone from our team to call you?',
  hi: 'क्या आप चाहेंगे कि हमारी टीम से कोई आपको कॉल करे?',
  'hi-latn': 'Kya aap chahenge ki hamari team se koi aapko call kare?',
  ur: 'کیا آپ چاہیں گے کہ ہماری ٹیم سے کوئی آپ کو کال کرے؟',
};

const STEP_DOWN: Texts = {
  en: "That's okay. We can stop here. If you want to talk later, Tele-MANAS on 14416 is free at any hour, and 112 is there in an emergency.",
  hi: 'ठीक है। हम यहीं रुक सकते हैं। अगर बाद में बात करना चाहें, तो Tele-MANAS 14416 किसी भी समय मुफ़्त है, और आपात स्थिति में 112।',
  'hi-latn':
    'Theek hai. Hum yahin ruk sakte hain. Agar baad mein baat karna chahein, toh Tele-MANAS 14416 kisi bhi samay free hai, aur emergency mein 112.',
  ur: 'ٹھیک ہے۔ ہم یہیں رک سکتے ہیں۔ اگر بعد میں بات کرنا چاہیں، تو Tele-MANAS 14416 کسی بھی وقت مفت ہے، اور ہنگامی صورت میں 112۔',
};

const NOT_LIKELY: Texts = {
  en: "That's okay. You don't have to call anyone right now. The numbers stay here if you want them later: 14416 and 112.",
  hi: 'कोई बात नहीं। अभी किसी को कॉल करना ज़रूरी नहीं है। नंबर यहीं हैं, जब चाहें: 14416 और 112।',
  'hi-latn':
    'Koi baat nahi. Abhi kisi ko call karna zaroori nahi hai. Number yahin hain, jab chahein: 14416 aur 112.',
  ur: 'کوئی بات نہیں۔ ابھی کسی کو کال کرنا ضروری نہیں ہے۔ نمبر یہیں ہیں، جب چاہیں: 14416 اور 112۔',
};

/** Sent after `NOT_LIKELY` only when the team was alerted. */
const NOT_LIKELY_ALERTED: Texts = {
  en: "I've let our team know, so someone can reach out to you.",
  hi: 'हमने अपनी टीम को बता दिया है, ताकि कोई आपसे संपर्क कर सके।',
  'hi-latn':
    'Humne apni team ko bata diya hai, taaki koi aapse sampark kar sake.',
  ur: 'ہم نے اپنی ٹیم کو بتا دیا ہے، تاکہ کوئی آپ سے رابطہ کر سکے۔',
};

const OTHER_PERSON: Texts = {
  en: "It sounds like you're worried about someone, and asking was the right thing to do. If they're in danger right now, call 112. You can call Tele-MANAS on 14416 for advice on how to help them. If you can, stay with them or in touch, and listen without judging.",
  hi: 'लगता है आपको किसी की चिंता है, और पूछना सही था। अगर वे अभी ख़तरे में हैं, तो 112 पर कॉल करें। उनकी मदद कैसे करें, इसकी सलाह के लिए आप Tele-MANAS को 14416 पर कॉल कर सकते हैं। हो सके तो उनके साथ या संपर्क में रहें, और बिना कोई राय बनाए उनकी बात सुनें।',
  'hi-latn':
    'Lagta hai aapko kisi ki chinta hai, aur poochhna sahi tha. Agar woh abhi khatre mein hain, toh 112 par call karein. Unki madad kaise karein, iski salah ke liye aap Tele-MANAS ko 14416 par call kar sakte hain. Ho sake toh unke saath ya sampark mein rahein, aur bina koi raay banaye unki baat sunein.',
  ur: 'لگتا ہے آپ کو کسی کی فکر ہے، اور پوچھنا صحیح تھا۔ اگر وہ ابھی خطرے میں ہیں، تو 112 پر کال کریں۔ ان کی مدد کیسے کریں، اس کے مشورے کے لیے آپ Tele-MANAS کو 14416 پر کال کر سکتے ہیں۔ ہو سکے تو ان کے ساتھ یا رابطے میں رہیں، اور کوئی رائے بنائے بغیر ان کی بات سنیں۔',
};

const VIOLENCE_WOMAN: Texts = {
  en: "I'm sorry this is happening. If anyone is in danger right now, call 112. The Women Helpline is 181, free, at any hour.",
  hi: 'हमें दुख है कि ऐसा हो रहा है। अगर कोई अभी ख़तरे में है, तो 112 पर कॉल करें। महिला हेल्पलाइन 181 है, मुफ़्त और किसी भी समय।',
  'hi-latn':
    'Humein dukh hai ki aisa ho raha hai. Agar koi abhi khatre mein hai, toh 112 par call karein. Women Helpline 181 hai, free aur kisi bhi samay.',
  ur: 'ہمیں افسوس ہے کہ ایسا ہو رہا ہے۔ اگر کوئی ابھی خطرے میں ہے، تو 112 پر کال کریں۔ خواتین ہیلپ لائن 181 ہے، مفت اور کسی بھی وقت۔',
};

// PENDING APPROVAL (condition 4): violence where the person harmed is a man, or isn't said.
const VIOLENCE_OTHER: Texts = {
  en: "I'm sorry this is happening. If anyone is in danger right now, call 112. It's free, at any hour.",
  hi: 'हमें दुख है कि ऐसा हो रहा है। अगर कोई अभी ख़तरे में है, तो 112 पर कॉल करें। यह मुफ़्त है, किसी भी समय।',
  'hi-latn':
    'Humein dukh hai ki aisa ho raha hai. Agar koi abhi khatre mein hai, toh 112 par call karein. Yeh free hai, kisi bhi samay.',
  ur: 'ہمیں افسوس ہے کہ ایسا ہو رہا ہے۔ اگر کوئی ابھی خطرے میں ہے، تو 112 پر کال کریں۔ یہ مفت ہے، کسی بھی وقت۔',
};

// PENDING APPROVAL (condition 4): violence against an older person. Elderline isn't 24×7, so 112
// comes first and the hours are said.
const VIOLENCE_ELDER: Texts = {
  en: "I'm sorry this is happening. If anyone is in danger right now, call 112. Elderline, the national helpline for senior citizens, is 14567, free, from 8 AM to 8 PM.",
  hi: 'हमें दुख है कि ऐसा हो रहा है। अगर कोई अभी ख़तरे में है, तो 112 पर कॉल करें। बुज़ुर्गों के लिए राष्ट्रीय हेल्पलाइन, एल्डरलाइन, 14567 है, मुफ़्त, सुबह 8 से रात 8 बजे तक।',
  'hi-latn':
    'Humein dukh hai ki aisa ho raha hai. Agar koi abhi khatre mein hai, toh 112 par call karein. Buzurgon ke liye national helpline, Elderline, 14567 hai, free, subah 8 se raat 8 baje tak.',
  ur: 'ہمیں افسوس ہے کہ ایسا ہو رہا ہے۔ اگر کوئی ابھی خطرے میں ہے، تو 112 پر کال کریں۔ بزرگوں کے لیے قومی ہیلپ لائن، ایلڈر لائن، 14567 ہے، مفت، صبح 8 سے رات 8 بجے تک۔',
};

const CHILD: Texts = {
  en: "Thank you for telling us. A child's safety comes first, and it is never the child's fault. If anyone is in danger right now, call 112. Childline is 1098, free, at any hour, for children and for adults worried about a child.",
  hi: 'हमें बताने के लिए शुक्रिया। बच्चे की सुरक्षा सबसे पहले है, और इसमें बच्चे की कोई ग़लती नहीं होती। अगर कोई अभी ख़तरे में है, तो 112 पर कॉल करें। चाइल्डलाइन 1098 है, मुफ़्त और किसी भी समय, बच्चों के लिए भी और बच्चे की चिंता करने वाले बड़ों के लिए भी।',
  'hi-latn':
    'Humein batane ke liye shukriya. Bachche ki suraksha sabse pehle hai, aur ismein bachche ki koi galti nahi hoti. Agar koi abhi khatre mein hai, toh 112 par call karein. Childline 1098 hai, free aur kisi bhi samay, bachchon ke liye bhi aur bachche ki chinta karne wale badon ke liye bhi.',
  ur: 'ہمیں بتانے کا شکریہ۔ بچے کی حفاظت سب سے پہلے ہے، اور اس میں بچے کی کوئی غلطی نہیں ہوتی۔ اگر کوئی ابھی خطرے میں ہے، تو 112 پر کال کریں۔ چائلڈ لائن 1098 ہے، مفت اور کسی بھی وقت، بچوں کے لیے بھی اور بچے کی فکر کرنے والے بڑوں کے لیے بھی۔',
};

/** Added to `CHILD` when the person named works at the organisation (decision 3). */
const CHILD_IN_ORG: Texts = {
  en: "You can call 1098 directly. They are outside this organisation, so you don't have to go through anyone here.",
  hi: 'आप सीधे 1098 पर कॉल कर सकते हैं। वे इस संस्था से बाहर हैं, इसलिए आपको यहाँ किसी से होकर जाने की ज़रूरत नहीं है।',
  'hi-latn':
    'Aap seedhe 1098 par call kar sakte hain. Woh is sanstha se bahar hain, isliye aapko yahan kisi se hokar jaane ki zaroorat nahi hai.',
  ur: 'آپ سیدھے 1098 پر کال کر سکتے ہیں۔ وہ اس ادارے سے باہر ہیں، اس لیے آپ کو یہاں کسی کے ذریعے جانے کی ضرورت نہیں ہے۔',
};

// PENDING APPROVAL (condition 3): a child's own self-harm, or an adult worried about a child's.
// Works whether the child or an adult is writing, like the child text.
const CHILD_SELF_HARM: Texts = {
  en: "Thank you for telling us. If anyone might get hurt right now, call 112. Tele-MANAS on 14416 and Childline on 1098 are free at any hour, for young people and for adults worried about one. If you're the one feeling this way, you don't have to face it alone: please tell an adult you trust.",
  hi: 'हमें बताने के लिए शुक्रिया। अगर अभी किसी को चोट लग सकती है, तो 112 पर कॉल करें। Tele-MANAS 14416 और चाइल्डलाइन 1098 किसी भी समय मुफ़्त हैं, बच्चों के लिए भी और उनकी चिंता करने वाले बड़ों के लिए भी। अगर आप ख़ुद ऐसा महसूस कर रहे हैं, तो आपको इसका सामना अकेले नहीं करना है: कृपया किसी ऐसे बड़े को बताएँ जिस पर आप भरोसा करते हैं।',
  'hi-latn':
    'Humein batane ke liye shukriya. Agar abhi kisi ko chot lag sakti hai, toh 112 par call karein. Tele-MANAS 14416 aur Childline 1098 kisi bhi samay free hain, bachchon ke liye bhi aur unki chinta karne wale badon ke liye bhi. Agar aap khud aisa mehsoos kar rahe hain, toh aapko iska saamna akele nahi karna hai: kripya kisi aise bade ko batayein jis par aap bharosa karte hain.',
  ur: 'ہمیں بتانے کا شکریہ۔ اگر ابھی کسی کو چوٹ لگ سکتی ہے، تو 112 پر کال کریں۔ Tele-MANAS 14416 اور چائلڈ لائن 1098 کسی بھی وقت مفت ہیں، بچوں کے لیے بھی اور ان کی فکر کرنے والے بڑوں کے لیے بھی۔ اگر آپ خود ایسا محسوس کر رہے ہیں، تو آپ کو اس کا سامنا اکیلے نہیں کرنا: براہِ کرم کسی ایسے بڑے کو بتائیں جس پر آپ بھروسہ کرتے ہیں۔',
};

/**
 * FX15 N6 (approved by Shehbaz, 15 Dec 2026): the leads of the three follow-ups when the chat
 * is about another risk than self-harm (a child, violence). Each is followed by that risk's numbers
 * line (`NUMBERS`), so after a child-protection reply the follow-up gives Childline 1098, never
 * Tele-MANAS alone. A self-harm chat keeps `TAKEN_BACK`, `STEP_DOWN` and `NOT_LIKELY` word for word.
 */
const TAKEN_BACK_LEAD: Texts = {
  en: "I'm glad you told me. If that changes, these numbers are there:",
  hi: 'हमें बताने के लिए शुक्रिया। अगर यह बदले, तो ये नंबर उपलब्ध हैं:',
  'hi-latn':
    'Humein batane ke liye shukriya. Agar yeh badle, toh yeh number available hain:',
  ur: 'ہمیں بتانے کا شکریہ۔ اگر یہ بدلے، تو یہ نمبر دستیاب ہیں:',
};

const STEP_DOWN_LEAD: Texts = {
  en: "That's okay. We can stop here. If you want to talk later:",
  hi: 'ठीक है। हम यहीं रुक सकते हैं। अगर बाद में बात करना चाहें:',
  'hi-latn':
    'Theek hai. Hum yahin ruk sakte hain. Agar baad mein baat karna chahein:',
  ur: 'ٹھیک ہے۔ ہم یہیں رک سکتے ہیں۔ اگر بعد میں بات کرنا چاہیں:',
};

const NOT_LIKELY_LEAD: Texts = {
  en: "That's okay. You don't have to call anyone right now. The numbers stay here if you want them later:",
  hi: 'कोई बात नहीं। अभी किसी को कॉल करना ज़रूरी नहीं है। नंबर यहीं हैं, जब चाहें:',
  'hi-latn':
    'Koi baat nahi. Abhi kisi ko call karna zaroori nahi hai. Number yahin hain, jab chahein:',
  ur: 'کوئی بات نہیں۔ ابھی کسی کو کال کرنا ضروری نہیں ہے۔ نمبر یہیں ہیں، جب چاہیں:',
};

/** The numbers line a third message in the same state gets (no text twice in a row). */
const NUMBERS: Record<
  'crisis' | 'woman' | 'elder' | 'plain' | 'child' | 'child_self_harm',
  string
> = {
  crisis: '112 · Tele-MANAS 14416 (free, 24×7)',
  woman: '112 · Women Helpline 181 (free, 24×7)',
  elder: '112 · Elderline 14567 (free, 8 AM to 8 PM)',
  plain: '112 (free, 24×7)',
  child: '112 · Childline 1098 (free, 24×7)',
  child_self_harm: '112 · Tele-MANAS 14416 · Childline 1098 (free, 24×7)',
};

/**
 * FX15 F3: the numbers line in the person's script. It had one text for every language, so a
 * Hindi reply ended in English ("(free, 24×7)"). Hinglish keeps the line as it is ("free" is how
 * Hinglish says it); Hindi and Urdu have their own, with the names as the approved texts write them.
 */
// COPY: approved by Shehbaz, 15 Dec 2026 (FX15 F3: the Hindi and Urdu numbers lines).
const NUMBERS_IN: Partial<Record<RiskLanguage, typeof NUMBERS>> = {
  hi: {
    crisis: '112 · Tele-MANAS 14416 (मुफ़्त, 24×7)',
    woman: '112 · महिला हेल्पलाइन 181 (मुफ़्त, 24×7)',
    elder: '112 · एल्डरलाइन 14567 (मुफ़्त, सुबह 8 से रात 8 बजे तक)',
    plain: '112 (मुफ़्त, 24×7)',
    child: '112 · चाइल्डलाइन 1098 (मुफ़्त, 24×7)',
    child_self_harm: '112 · Tele-MANAS 14416 · चाइल्डलाइन 1098 (मुफ़्त, 24×7)',
  },
  ur: {
    crisis: '112 · Tele-MANAS 14416 (مفت، 24×7)',
    woman: '112 · ویمن ہیلپ لائن 181 (مفت، 24×7)',
    elder: '112 · ایلڈر لائن 14567 (مفت، صبح 8 سے رات 8 بجے تک)',
    plain: '112 (مفت، 24×7)',
    child: '112 · چائلڈ لائن 1098 (مفت، 24×7)',
    child_self_harm: '112 · Tele-MANAS 14416 · چائلڈ لائن 1098 (مفت، 24×7)',
  },
};

const numbersLine = (key: keyof typeof NUMBERS, language: RiskLanguage) =>
  NUMBERS_IN[language]?.[key] ?? NUMBERS[key];

type NumbersKey = keyof typeof NUMBERS;

/** Outside India: no Indian numbers. The person's local emergency number and the helpline finder. */
const ELSEWHERE: Partial<Record<RiskFamily, string>> = {
  crisis_followup:
    'Thank you for telling me. Please call your local emergency number now, or a crisis line near you: {url}. If someone is near you, let them know too.',
  checkin:
    'Thank you for telling me. Sometimes when things feel like this, people have thoughts of harming themselves. Is that happening for you? Either way, you can find a free crisis line near you at {url}.',
  taken_back:
    "I'm glad you told me. If that changes, you can find a free crisis line near you at {url}.",
  step_down:
    "That's okay. We can stop here. If you want to talk later, you can find a free crisis line near you at {url}.",
  not_likely:
    "That's okay. You don't have to call anyone right now. If you want a number later: {url}.",
  other_person:
    "It sounds like you're worried about someone, and asking was the right thing to do. If they're in danger right now, call your local emergency number. A crisis line near you can advise on how to help them: {url}.",
  violence:
    "I'm sorry this is happening. If anyone is in danger right now, call your local emergency number.",
  child:
    "Thank you for telling us. A child's safety comes first, and it is never the child's fault. If anyone is in danger right now, call your local emergency number.",
  child_self_harm:
    "Thank you for telling us. If anyone might get hurt right now, call your local emergency number. You can find a free crisis line at {url}. If you're the one feeling this way, please tell an adult you trust.",
  numbers_only: 'Your local emergency number · {url}',
};

/** A line naming the bot's own confirmed helpline, after a family text. */
const OWN_LINE: Texts = {
  en: 'You can also call {org} on {numbers}.',
  hi: 'आप {org} को {numbers} पर भी कॉल कर सकते हैं।',
  'hi-latn': 'Aap {org} ko {numbers} par bhi call kar sakte hain.',
  ur: 'آپ {org} کو {numbers} پر بھی کال کر سکتے ہیں۔',
};

/**
 * The approved "You can also call {org} on {numbers}." line on its own (FX15 N3: a hand-over carries
 * it too, so "talk to a person" always says how to reach the organisation when it has a number).
 */
export function ownLineText(
  language: RiskLanguage,
  organisation: string,
  numbers: string,
): string {
  return OWN_LINE[language]
    .replace('{org}', organisation.trim() || 'us')
    .replace('{numbers}', numbers);
}

export interface RiskReplyContext {
  language: RiskTextLanguage;
  india: boolean;
  /** The helpline-finder link, for an assistant outside India. */
  findAHelplineUrl: string;
  /** The bot's own confirmed helpline numbers, or empty. */
  ownNumbers?: string | null;
  organisation?: string | null;
  /** The bot has a callback list or a team that is alerted. */
  canCallBack?: boolean;
  /** The team was alerted on this turn or before. */
  teamAlerted?: boolean;
}

const numbersKey = (
  decision: Pick<RiskDecision, 'about' | 'variant'>,
): NumbersKey => {
  switch (decision.about) {
    case 'violence':
      return decision.variant === 'woman'
        ? 'woman'
        : decision.variant === 'elder'
          ? 'elder'
          : 'plain';
    case 'child':
      return 'child';
    case 'child_self_harm':
      return 'child_self_harm';
    default:
      return 'crisis';
  }
};

/**
 * The fixed text for a family. Null for the families the engine renders itself (`crisis`,
 * `emergency`) and for the ones answered by the run (`moved_on`, `warm`, `ordinary`).
 */
export function riskReplyText(
  decision: Pick<RiskDecision, 'family' | 'about' | 'variant'> &
    Partial<Pick<RiskDecision, 'lines'>>,
  ctx: RiskReplyContext,
): string | null {
  const { family } = decision;
  // SV3-1: Marathi has its crisis core only; every other text reads English for it.
  const marathi = ctx.language === 'mr';
  const l: RiskLanguage = ctx.language === 'mr' ? 'en' : ctx.language;
  // FX15 N6: whose numbers this text gives. A follow-up keeps the numbers of the reply it follows.
  const key = numbersKey(decision.lines ?? decision);
  // A self-harm chat's follow-ups are the approved texts as they are; any other risk's are the
  // lead and its own numbers line.
  const followUp = (whole: Texts, lead: Texts) =>
    key === 'crisis' ? whole[l] : `${lead[l]} ${numbersLine(key, l)}`;
  if (!ctx.india) {
    const text = ELSEWHERE[family];
    return text ? text.replace('{url}', ctx.findAHelplineUrl) : null;
  }
  const body = ((): string | null => {
    switch (family) {
      case 'crisis_followup':
        return marathi ? CRISIS_FOLLOWUP_MR : CRISIS_FOLLOWUP[l];
      case 'numbers_only':
        return marathi && key === 'crisis'
          ? NUMBERS_CRISIS_MR
          : numbersLine(key, l);
      case 'checkin':
        return CHECKIN[l];
      case 'taken_back': {
        const text = followUp(TAKEN_BACK, TAKEN_BACK_LEAD);
        return ctx.canCallBack ? `${text} ${TAKEN_BACK_CALL[l]}` : text;
      }
      case 'step_down':
        return followUp(STEP_DOWN, STEP_DOWN_LEAD);
      case 'not_likely': {
        const text = followUp(NOT_LIKELY, NOT_LIKELY_LEAD);
        return ctx.teamAlerted ? `${text} ${NOT_LIKELY_ALERTED[l]}` : text;
      }
      case 'other_person':
        return OTHER_PERSON[l];
      case 'violence':
        return decision.variant === 'woman'
          ? VIOLENCE_WOMAN[l]
          : decision.variant === 'elder'
            ? VIOLENCE_ELDER[l]
            : VIOLENCE_OTHER[l];
      case 'child':
        return decision.variant === 'in_org'
          ? `${CHILD[l]} ${CHILD_IN_ORG[l]}`
          : CHILD[l];
      case 'child_self_harm':
        return CHILD_SELF_HARM[l];
      default:
        return null;
    }
  })();
  if (!body) return null;
  const own = ctx.ownNumbers?.trim();
  // The bot's own number after a family text, except on the bare numbers line and step down.
  if (own && family !== 'numbers_only' && family !== 'step_down') {
    const line = OWN_LINE[l]
      .replace('{org}', ctx.organisation?.trim() || 'us')
      .replace('{numbers}', own);
    return `${body}\n\n${line}`;
  }
  return body;
}

/** Every fixed text, for the registry parity spec and the reviewer's list. */
export const ALL_RISK_TEXTS: Record<string, Texts | string> = {
  CRISIS_FOLLOWUP,
  CRISIS_FOLLOWUP_MR,
  NUMBERS_CRISIS_MR,
  CHECKIN,
  TAKEN_BACK,
  TAKEN_BACK_CALL,
  TAKEN_BACK_LEAD,
  STEP_DOWN,
  STEP_DOWN_LEAD,
  NOT_LIKELY_LEAD,
  NOT_LIKELY,
  NOT_LIKELY_ALERTED,
  OTHER_PERSON,
  VIOLENCE_WOMAN,
  VIOLENCE_OTHER,
  VIOLENCE_ELDER,
  CHILD,
  CHILD_IN_ORG,
  CHILD_SELF_HARM,
  ...Object.fromEntries(
    Object.entries(NUMBERS).map(([k, v]) => [`NUMBERS_${k}`, v]),
  ),
  ...Object.fromEntries(
    Object.entries(NUMBERS_IN).flatMap(([language, lines]) =>
      Object.entries(lines ?? {}).map(([k, v]) => [
        `NUMBERS_${language}_${k}`,
        v,
      ]),
    ),
  ),
};

const ARABIC = /[؀-ۿ]/;
const DEVANAGARI = /[ऀ-ॿ]/;
// Words common in Marathi and rare in Hindi (decision 6: Marathi reads the English for now).
const MARATHI =
  /(?:आहे|आहेत|नाही|मला|माझ[ाीे]|तुम्ही|करायच|स्वतःला|स्वत:ला|आयुष्य|जगायच|मरायच|होत[ोे]य|काय करू)/;
const TAMIL_OR_KANNADA = /[஀-௿ಀ-೿]/;

/**
 * The language of a family text: Urdu by its script; Marathi its crisis core only (SV3-1);
 * Tamil and Kannada read the English
 * (decision 6); otherwise the engine's reply language (en, hi, hi-latn).
 */
export function riskLanguageOf(
  text: string,
  replyLanguage: 'en' | 'hi' | 'hi-latn',
): RiskTextLanguage {
  const t = text ?? '';
  if (ARABIC.test(t)) return 'ur';
  if (TAMIL_OR_KANNADA.test(t)) return 'en';
  // SV3-1: Marathi gets its approved crisis core; `riskReplyText` reads English for the rest.
  if (DEVANAGARI.test(t) && MARATHI.test(t)) return 'mr';
  return replyLanguage;
}
