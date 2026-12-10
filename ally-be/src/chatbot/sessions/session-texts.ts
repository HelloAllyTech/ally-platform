import type { ReplyLanguage } from '../engine/reply-language';

/**
 * SS1: the fixed lines a session adds, in the person's language. Code adds them; the model never
 * writes them, so they read the same every time.
 */
type Lines = Record<ReplyLanguage, string>;

const pick = (lines: Lines, language: ReplyLanguage): string =>
  lines[language] ?? lines.en;

/** After the safety step: the session is over, and how to go through it again. */
export const sessionFinishedLine = (language: ReplyLanguage): string =>
  pick(
    {
      en: 'This session is finished. You can go through it again any time: tap Start again.',
      hi: 'यह सत्र पूरा हुआ। आप इसे कभी भी फिर से कर सकते हैं: "फिर से शुरू करें" दबाएँ।',
      'hi-latn':
        'Yeh session poora hua. Aap ise kabhi bhi phir se kar sakte hain: "Start again" dabayein.',
    },
    language,
  );

/** The button that starts a finished session again (its words also restart a typed request). */
export const startAgainLabel = (language: ReplyLanguage): string =>
  language === 'hi' ? 'फिर से शुरू करें' : 'Start again';

/** S9: said once, at the start, when anonymous results are on. */
export const resultsDisclosureLine = (language: ReplyLanguage): string =>
  pick(
    {
      en: 'To learn whether this session helps, we keep anonymous counts of how far people get and their ratings. Never your messages.',
      hi: 'यह सत्र कितना मदद करता है, यह जानने के लिए हम केवल गुमनाम गिनती रखते हैं: लोग कितनी दूर तक पहुँचे और उनकी रेटिंग। आपके संदेश कभी नहीं।',
      'hi-latn':
        'Yeh session kitna madad karta hai, yeh jaanne ke liye hum sirf gumnaam ginti rakhte hain: log kitni door tak pahunche aur unki rating. Aapke messages kabhi nahi.',
    },
    language,
  );

/** S10: the one check-in, offered at the end. */
export const checkInOfferLine = (
  language: ReplyLanguage,
  days: number,
): string =>
  pick(
    {
      en: `Would you like one check-in message in ${days} days, to see how your plan went? Only that one message, and you can say stop any time.`,
      hi: `क्या आप ${days} दिन बाद एक संदेश चाहेंगे, यह देखने के लिए कि आपकी योजना कैसी रही? सिर्फ़ वही एक संदेश, और आप कभी भी मना कर सकते हैं।`,
      'hi-latn': `Kya aap ${days} din baad ek message chahenge, yeh dekhne ke liye ki aapki yojana kaisi rahi? Sirf wahi ek message, aur aap kabhi bhi mana kar sakte hain.`,
    },
    language,
  );

export const checkInChoices = (language: ReplyLanguage): [string, string] =>
  language === 'hi'
    ? ['हाँ, संदेश भेजें', 'नहीं, धन्यवाद']
    : ['Yes, check in', 'No, thanks'];

export const checkInAcceptedLine = (
  language: ReplyLanguage,
  days: number,
): string =>
  pick(
    {
      en: `Done. I'll send you one message in ${days} days. Take care until then.`,
      hi: `ठीक है। मैं ${days} दिन बाद आपको एक संदेश भेजूँगा। तब तक अपना ख़याल रखें।`,
      'hi-latn': `Theek hai. Main ${days} din baad aapko ek message bhejunga. Tab tak apna khayal rakhein.`,
    },
    language,
  );

export const checkInDeclinedLine = (language: ReplyLanguage): string =>
  pick(
    {
      en: 'No problem. Take care, and come back any time.',
      hi: 'कोई बात नहीं। अपना ख़याल रखें, और जब चाहें वापस आएँ।',
      'hi-latn':
        'Koi baat nahi. Apna khayal rakhein, aur jab chahein wapas aayein.',
    },
    language,
  );

/** S8: after the crisis reply, on a Mental health assistant with the session crisis switch on. */
export const crisisLikelihoodQuestion = (language: ReplyLanguage): string =>
  pick(
    {
      en: 'How likely are you to contact one of these now?',
      hi: 'आप अभी इनमें से किसी से संपर्क करने की कितनी संभावना रखते हैं?',
      'hi-latn':
        'Aap abhi inmein se kisi se sampark karenge, iski kitni sambhavna hai?',
    },
    language,
  );

export const crisisLikelihoodChoices = (
  language: ReplyLanguage,
): [string, string, string] =>
  language === 'hi'
    ? ['बहुत संभव', 'शायद', 'संभव नहीं']
    : ['Very likely', 'Maybe', 'Not likely'];

/** Its words are a hand-over request (`asksForPerson`), so the tap reaches a person as typed would. */
export const crisisPersonChoice = (language: ReplyLanguage): string =>
  language === 'hi' ? 'किसी से बात करनी है' : 'Talk to a person';

export const crisisLikelyLine = (language: ReplyLanguage): string =>
  pick(
    {
      en: "I'm really glad. Please reach out now. They are there for exactly this, and you don't have to explain everything at once.",
      hi: 'मुझे सच में खुशी है। कृपया अभी संपर्क करें। वे इसी के लिए हैं, और आपको एक साथ सब कुछ समझाने की ज़रूरत नहीं है।',
      'hi-latn':
        'Mujhe sach mein khushi hai. Kripya abhi sampark karein. Woh isi ke liye hain, aur aapko ek saath sab kuch samjhane ki zaroorat nahi hai.',
    },
    language,
  );

export const crisisUnlikelyLine = (language: ReplyLanguage): string =>
  pick(
    {
      en: "That's okay. Reaching out can feel hard. Telling one person you trust, a friend or someone at home, can be a first step. If you are in danger right now, please call 112. I'm here if you want to keep talking.",
      hi: 'कोई बात नहीं। किसी से बात करना मुश्किल लग सकता है। किसी एक भरोसेमंद व्यक्ति, किसी दोस्त या घर के किसी सदस्य को बताना पहला कदम हो सकता है। अगर आप अभी ख़तरे में हैं, तो कृपया 112 पर कॉल करें। अगर आप बात करते रहना चाहें तो मैं यहीं हूँ।',
      'hi-latn':
        'Koi baat nahi. Kisi se baat karna mushkil lag sakta hai. Kisi ek bharosemand vyakti, kisi dost ya ghar ke kisi sadasya ko batana pehla kadam ho sakta hai. Agar aap abhi khatre mein hain, toh kripya 112 par call karein. Agar aap baat karte rehna chahein toh main yahin hoon.',
    },
    language,
  );

// COPY: needs approval (Good Bots phase 1: STOP and START part-way through a session)
/** STOP part-way through a session (WhatsApp): opted out, and how to carry on later. */
export const sessionStoppedLine = (language: ReplyLanguage): string =>
  pick(
    {
      en: "You won't get any more messages from us. Reply START at any time to carry on your session where you left off.",
      hi: 'अब आपको हमारी ओर से कोई संदेश नहीं मिलेगा। अपना सत्र वहीं से जारी रखने के लिए कभी भी START भेजें।',
      'hi-latn':
        'Ab aapko humari taraf se koi message nahi milega. Apna session wahin se jaari rakhne ke liye kabhi bhi START bhejein.',
    },
    language,
  );

/** START after a STOP part-way through a session: the waiting step follows this line. */
export const sessionResumedLine = (language: ReplyLanguage): string =>
  pick(
    {
      en: "Welcome back. Let's carry on where we left off.",
      hi: 'फिर से स्वागत है। चलिए वहीं से आगे बढ़ते हैं जहाँ हम रुके थे।',
      'hi-latn':
        'Phir se swagat hai. Chaliye wahin se aage badhte hain jahan hum ruke the.',
    },
    language,
  );
