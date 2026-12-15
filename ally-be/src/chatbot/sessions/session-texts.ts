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
      hi: `ठीक है। हम ${days} दिन बाद आपको एक संदेश भेजेंगे। तब तक अपना ख़याल रखें।`,
      'hi-latn': `Theek hai. Hum ${days} din baad aapko ek message bhejenge. Tab tak apna khayal rakhein.`,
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

// FX15 N7: the buttons were `hi` or English, so a Hinglish chat got English buttons under a
// Hinglish question. Every language now has its own, like the texts around them.
// COPY: approved by Shehbaz, 15 Dec 2026 (FX15 N7: the Hinglish buttons)
const LIKELIHOOD: Record<ReplyLanguage, [string, string, string]> = {
  en: ['Very likely', 'Maybe', 'Not likely'],
  hi: ['बहुत संभव', 'शायद', 'संभव नहीं'],
  'hi-latn': ['Bahut sambhav', 'Shayad', 'Sambhav nahi'],
};

export const crisisLikelihoodChoices = (
  language: ReplyLanguage,
): [string, string, string] => LIKELIHOOD[language] ?? LIKELIHOOD.en;

/**
 * Which answer to the likelihood question a tap or a typed label is (0 likely, 1 maybe, 2 not
 * likely), in any language, by its place: a button shown before the chat changed language still
 * answers it. -1 when it is none of them.
 */
export function crisisLikelihoodIndex(said: string): number {
  const text = said.trim().toLowerCase();
  for (const choices of Object.values(LIKELIHOOD)) {
    const at = choices.findIndex((c) => c.toLowerCase() === text);
    if (at > -1) return at;
  }
  return -1;
}

/** Its words are a hand-over request (`asksForPerson`), so the tap reaches a person as typed would. */
// COPY: approved by Shehbaz, 15 Dec 2026 (FX15 N7: the Hinglish button)
export const crisisPersonChoice = (language: ReplyLanguage): string =>
  pick(
    {
      en: 'Talk to a person',
      hi: 'किसी से बात करनी है',
      'hi-latn': 'Kisi se baat karni hai',
    },
    language,
  );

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

// COPY: needs approval (TE1 findings)
/** "stop" off WhatsApp before any session started: nothing to stop, and nobody is opted out. */
export const sessionNotRunningStopLine = (language: ReplyLanguage): string =>
  pick(
    {
      en: "Okay. Nothing is running, so there's nothing to stop. Write to me whenever you'd like to start.",
      hi: 'ठीक है। अभी कुछ नहीं चल रहा, इसलिए रोकने को कुछ नहीं है। जब भी आप शुरू करना चाहें, मुझे लिखें।',
      'hi-latn':
        'Theek hai. Abhi kuch nahi chal raha, isliye rokne ko kuch nahi hai. Jab bhi aap shuru karna chahein, mujhe likhein.',
    },
    language,
  );

// COPY: approved by Shehbaz, 15 Dec 2026 (FX15 N1)
/**
 * A session a risk reply stopped never resumes in that chat (S8). Asked to go on or start again,
 * code says so plainly, with the organisation's confirmed number when it has one, and never
 * promises a restart.
 */
export const sessionClosedAfterRiskLine = (
  language: ReplyLanguage,
  contact: { organisation: string; numbers: string } | null,
): string => {
  const closed = pick(
    {
      en: "This session can't continue in this chat.",
      hi: 'यह सत्र इस चैट में आगे नहीं चल सकता।',
      'hi-latn': 'Yeh session is chat mein aage nahi chal sakta.',
    },
    language,
  );
  if (!contact) return closed;
  const call = pick(
    {
      en: 'If you would like to talk to someone at {org}, you can call {numbers}.',
      hi: 'अगर आप {org} में किसी से बात करना चाहें, तो {numbers} पर कॉल कर सकते हैं।',
      'hi-latn':
        'Agar aap {org} mein kisi se baat karna chahein, toh {numbers} par call kar sakte hain.',
    },
    language,
  )
    .replace('{org}', contact.organisation)
    .replace('{numbers}', contact.numbers);
  return `${closed} ${call}`;
};

// COPY: needs approval (TE1 findings)
/** After "A helpline" is picked in a session: the helplines the owner entered, as stored. */
export const sessionHelplinesLine = (
  language: ReplyLanguage,
  helplines: string,
): string =>
  pick(
    {
      en: `Helplines you can contact: ${helplines}`,
      hi: `आप इन हेल्पलाइन से संपर्क कर सकते हैं: ${helplines}`,
      'hi-latn': `Aap in helplines se sampark kar sakte hain: ${helplines}`,
    },
    language,
  );

// COPY: needs approval (RX1 D3)
/** After "A helpline" is picked: the people in the bot's Support contacts list, one a line. */
export const sessionSupportContactsLine = (
  language: ReplyLanguage,
  contacts: string[],
): string =>
  `${pick(
    {
      en: 'People you can contact:',
      hi: 'आप इनसे संपर्क कर सकते हैं:',
      'hi-latn': 'Aap inse sampark kar sakte hain:',
    },
    language,
  )}\n${contacts.map((c) => `- ${c}`).join('\n')}`;

// COPY: needs approval (TE1 findings)
/** "continue" or "what next?" part-way through a session: the waiting step follows this line. */
export const sessionCarryOnLine = (language: ReplyLanguage): string =>
  pick(
    {
      en: "Let's carry on from where we were.",
      hi: 'चलिए, जहाँ थे वहीं से आगे बढ़ते हैं।',
      'hi-latn': 'Chaliye, jahan the wahin se aage badhte hain.',
    },
    language,
  );

// COPY: needs approval (Good Bots phase 5: the practice step)
/** Every line the model writes as the character carries this label, on every channel. */
export const practiceCharacterLine = (
  language: ReplyLanguage,
  name: string,
  line: string,
): string =>
  `${pick({ en: '[Role-play]', hi: '[अभ्यास]', 'hi-latn': '[Role-play]' }, language)} ${name}: ${line}`;

// COPY: needs approval
/** After the step's own setup line: how the practice works. */
export const practiceIntroLine = (
  language: ReplyLanguage,
  name: string,
  turns: number,
): string =>
  pick(
    {
      en: `This is a role-play: I'll play ${name}, and each of their lines is marked [Role-play]. You start: write what you would say. You have ${turns} turns. Type HINT for a hint, END to end the scene, or SKIP to leave the practice.`,
      hi: `यह एक अभ्यास (रोल-प्ले) है: हम ${name} की भूमिका निभाएँगे, और उनकी हर बात पर [अभ्यास] लिखा होगा। आप शुरू करें: लिखिए कि आप क्या कहेंगे। आपके पास ${turns} बारी हैं। संकेत के लिए HINT, दृश्य ख़त्म करने के लिए END, या अभ्यास छोड़ने के लिए SKIP लिखें।`,
      'hi-latn': `Yeh ek role-play hai: hum ${name} ka role nibhayenge, aur unki har line par [Role-play] likha hoga. Aap shuru karein: likhiye ki aap kya kahenge. Aapke paas ${turns} turns hain. Hint ke liye HINT, scene khatam karne ke liye END, ya practice chhodne ke liye SKIP likhein.`,
    },
    language,
  );

// COPY: needs approval
export const practiceHintLine = (language: ReplyLanguage, hint: string) =>
  `${pick({ en: 'Hint:', hi: 'संकेत:', 'hi-latn': 'Hint:' }, language)} ${hint}`;

// COPY: needs approval
/** When the hint can't be written: a hint that fits most scenes. */
export const practiceFallbackHint = (language: ReplyLanguage): string =>
  pick(
    {
      en: 'Say what you need in one clear sentence, and keep your tone calm.',
      hi: 'एक साफ़ वाक्य में कहें कि आपको क्या चाहिए, और अपना लहजा शांत रखें।',
      'hi-latn':
        'Ek saaf line mein kahiye ki aapko kya chahiye, aur apna lehja shaant rakhiye.',
    },
    language,
  );

// COPY: needs approval
/** The character's line couldn't be written: the turn doesn't count. */
export const practiceLineFailed = (language: ReplyLanguage): string =>
  pick(
    {
      en: "I couldn't play the next line just now. Send your line again, or type END to end the scene.",
      hi: 'मैं अभी अगली बात नहीं कह पाया। अपनी बात फिर से भेजें, या दृश्य ख़त्म करने के लिए END लिखें।',
      'hi-latn':
        'Main abhi agli line nahi bol paaya. Apni line phir se bhejiye, ya scene khatam karne ke liye END likhiye.',
    },
    language,
  );

// COPY: needs approval
/** The end-scene check: out of the role, and a check on how the person is. */
export const practiceEndSceneLine = (
  language: ReplyLanguage,
  name: string,
): string =>
  pick(
    {
      en: `That's the end of the scene. I'm not playing ${name} any more. Practising this can stir things up: if any of it felt upsetting, you can tell me.`,
      hi: `दृश्य यहीं ख़त्म हुआ। अब मैं ${name} की भूमिका नहीं निभा रहा। ऐसा अभ्यास कभी-कभी भारी लग सकता है: अगर कुछ भी परेशान करने वाला लगा, तो आप मुझे बता सकते हैं।`,
      'hi-latn': `Scene yahin khatam hua. Ab main ${name} ka role nahi nibha raha. Aisi practice kabhi-kabhi bhaari lag sakti hai: agar kuch bhi pareshan karne wala laga, toh aap mujhe bata sakte hain.`,
    },
    language,
  );

// COPY: needs approval
/** An upset message mid-scene: the scene pauses, out of the role, with no feedback. */
export const practicePausedLine = (
  language: ReplyLanguage,
  name: string,
): string =>
  pick(
    {
      en: `Let's pause the scene here. I'm not playing ${name} any more. It's okay to stop; how you're feeling matters more than the practice.`,
      hi: `चलिए दृश्य यहीं रोकते हैं। अब मैं ${name} की भूमिका नहीं निभा रहा। रुकना ठीक है; अभ्यास से ज़्यादा ज़रूरी यह है कि आप कैसा महसूस कर रहे हैं।`,
      'hi-latn': `Chaliye scene yahin rokte hain. Ab main ${name} ka role nahi nibha raha. Rukna theek hai; practice se zyada zaroori yeh hai ki aap kaisa mehsoos kar rahe hain.`,
    },
    language,
  );

// COPY: needs approval
/**
 * Good Bots phase 5: the output screen stopped the character's next line. Out of the role, with no
 * feedback; the person chooses Try again or Continue.
 */
export const practiceScreenedLine = (
  language: ReplyLanguage,
  name: string,
): string =>
  pick(
    {
      en: `Let's stop the scene here. I'm not playing ${name} any more: I couldn't write a suitable next line for them. You can try the scene again, or carry on.`,
      hi: `चलिए दृश्य यहीं रोकते हैं। अब मैं ${name} की भूमिका नहीं निभा रहा: मैं उनकी अगली बात ठीक से नहीं लिख पाया। आप दृश्य फिर से कर सकते हैं, या आगे बढ़ सकते हैं।`,
      'hi-latn': `Chaliye scene yahin rokte hain. Ab main ${name} ka role nahi nibha raha: main unki agli line theek se nahi likh paaya. Aap scene phir se kar sakte hain, ya aage badh sakte hain.`,
    },
    language,
  );

// COPY: needs approval
/** The feedback, in its fixed shape. */
export const practiceFeedbackText = (
  language: ReplyLanguage,
  feedback: {
    worked: [string, string];
    try: string;
    rewrite: { said: string; better: string };
  },
): string => {
  const words = pick(
    {
      en: 'What worked|One thing to try|One line, rewritten|You said|You could say',
      hi: 'क्या अच्छा रहा|एक चीज़ आज़माएँ|एक बात, नए ढंग से|आपने कहा|आप कह सकते हैं',
      'hi-latn':
        'Kya achha raha|Ek cheez aazmaiye|Ek line, naye tareeke se|Aapne kaha|Aap keh sakte hain',
    },
    language,
  ).split('|');
  const [worked, tryNext, rewritten, said, could] = words;
  return [
    `${worked}:\n- ${feedback.worked[0]}\n- ${feedback.worked[1]}`,
    `${tryNext}: ${feedback.try}`,
    `${rewritten}:\n${said}: "${feedback.rewrite.said}"\n${could}: "${feedback.rewrite.better}"`,
  ].join('\n\n');
};

// COPY: needs approval
export const practiceFeedbackFailed = (language: ReplyLanguage): string =>
  pick(
    {
      en: "I couldn't put your feedback together this time.",
      hi: 'इस बार मैं आपका फ़ीडबैक तैयार नहीं कर पाया।',
      'hi-latn': 'Is baar main aapka feedback taiyaar nahi kar paaya.',
    },
    language,
  );

// COPY: needs approval
/** After the feedback: a retry with a new snag, or on with the session. Each 20 characters or fewer. */
export const practiceChoices = (language: ReplyLanguage): [string, string] =>
  language === 'hi' ? ['फिर से करें', 'आगे बढ़ें'] : ['Try again', 'Continue'];

// COPY: needs approval
export const practiceRetryLine = (
  language: ReplyLanguage,
  name: string,
): string =>
  pick(
    {
      en: `Let's try again. This time ${name} may react a little differently. You start.`,
      hi: `चलिए फिर से करते हैं। इस बार ${name} थोड़ा अलग ढंग से जवाब दे सकते हैं। आप शुरू करें।`,
      'hi-latn': `Chaliye phir se karte hain. Is baar ${name} thoda alag tareeke se jawab de sakte hain. Aap shuru karein.`,
    },
    language,
  );
