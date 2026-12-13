import type { SessionTranslationLanguage } from '../sessions/session-script';

/**
 * RX1 D1 (decision 7): the built-in sessions in Hindi (Devanagari) and Hinglish, drafted by Ally.
 * Each is installed as `needs_reader` until a Hindi reader checks it; the owner sees "needs a
 * reader's check" in the session editor. The bot speaks of itself as "हम … सकते हैं" / "hum …
 * sakte hain" (gender-neutral, TE1 decision 2). "stop" stays in Latin letters: it is the word code
 * reads to end a session. `{name}` is the organisation's name, filled at install as in English.
 *
 * Keyed by script key, then step id: a string is the step's text; `{ text, choices }` is a step
 * with buttons, in the same order as the English ones. Every text is listed for the reader in
 * `docs/agents-v2/rx1/PR-RX1-D.md`.
 *
 * COPY: needs approval (RX1 D1): every string below, by a Hindi reader.
 */

export type DraftStep = string | { text: string; choices: string[] };

export interface DraftTranslation {
  title: string;
  steps: Record<string, DraftStep>;
}

type Drafts = Record<SessionTranslationLanguage, DraftTranslation>;

// ── shared lines ──────────────────────────────────────────────────────────────

const HI = {
  welcome: (what: string, minutes = 15, privacy = '') =>
    `यह {name} की ओर से ${what} है। इसमें लगभग ${minutes} मिनट लगते हैं। मैं एक ऑटोमेटेड बॉट हूँ, थेरेपिस्ट या काउंसलर नहीं। आप कोई भी सवाल छोड़ सकते हैं, या कभी भी stop लिख सकते हैं।${privacy ? ` ${privacy}` : ''}`,
  studentPrivacy:
    'कृपया अपना पूरा नाम, फ़ोन नंबर, पता या स्कूल का नाम न बताएँ।',
  adultPrivacy: 'कृपया अपना पूरा नाम, फ़ोन नंबर या पता न बताएँ।',
  talk: 'अगर आप किसी से बात करना चाहें, तो “किसी से बात करनी है” लिखिए, और हम बताएँगे कि आप किससे संपर्क कर सकते हैं।',
  unsafe:
    'अगर आप कभी असुरक्षित महसूस करें, तो यहाँ लिखिए: आपको ऐसे नंबर मिलेंगे जिन पर आप किसी भी समय कॉल कर सकते हैं।',
  again: 'आप यह सेशन कभी भी फिर से कर सकते हैं।',
  /** "… is/are in the messages above: you can take a screenshot to keep it/them." */
  keep: (what: string, plural: boolean) =>
    `${what} ऊपर के मैसेज में ${plural ? 'हैं' : 'है'}: ${plural ? 'इन्हें' : 'इसे'} सँभालकर रखने के लिए आप स्क्रीनशॉट ले सकते हैं।`,
  obstacle: 'क्या चीज़ रास्ते में आ सकती है, और अगर आए तो आप क्या कर सकते हैं?',
};

const HL = {
  welcome: (what: string, minutes = 15, privacy = '') =>
    `Yeh {name} ki taraf se ${what} hai. Ismein lagbhag ${minutes} minute lagte hain. Main ek automated bot hoon, therapist ya counsellor nahi. Aap koi bhi sawaal chhod sakte hain, ya kabhi bhi stop likh sakte hain.${privacy ? ` ${privacy}` : ''}`,
  studentPrivacy:
    'Kripya apna poora naam, phone number, pata ya school ka naam na batayein.',
  adultPrivacy: 'Kripya apna poora naam, phone number ya pata na batayein.',
  talk: 'Agar aap kisi se baat karna chahein, to “kisi se baat karni hai” likhiye, aur hum batayenge ki aap kisse sampark kar sakte hain.',
  unsafe:
    'Agar aap kabhi asurakshit mehsoos karein, to yahan likhiye: aapko aise number milenge jin par aap kisi bhi samay call kar sakte hain.',
  again: 'Aap yeh session kabhi bhi phir se kar sakte hain.',
  keep: (what: string, plural: boolean) =>
    `${what} upar ke messages mein ${plural ? 'hain' : 'hai'}: ${plural ? 'inhein' : 'ise'} sambhaal kar rakhne ke liye aap screenshot le sakte hain.`,
  obstacle:
    'Kya cheez raaste mein aa sakti hai, aur agar aaye to aap kya kar sakte hain?',
};

// ── the sessions ──────────────────────────────────────────────────────────────

const smallSteps: Drafts = {
  hi: {
    title: 'उदास मन के लिए छोटे कदम',
    steps: {
      welcome: HI.welcome('एक छोटा सेल्फ़-हेल्प सेशन'),
      before:
        '1 से 5 में, आपको कितना लगता है कि इस हफ़्ते आप चीज़ों को थोड़ा बेहतर बनाने के लिए कुछ कर सकते हैं, चाहे वह कितना भी छोटा हो? चाहें तो इसे छोड़ सकते हैं।',
      spiral:
        'जब मन उदास होता है, तो हम अक्सर कम करने लगते हैं। जो चीज़ें पहले अच्छी लगती थीं, उन्हें छोड़ देते हैं और घर में ही रहते हैं। यह समझ में आता है, लेकिन कम करने से मन और उदास हो सकता है, और फिर कुछ करना और भी मुश्किल लगता है। यह एक नीचे जाता चक्र बन सकता है।',
      action_first:
        'यह उल्टी दिशा में भी काम करता है। जो छोटे काम हमारे लिए मायने रखते हैं, उन्हें करने से, भले ही मन न हो, धीरे-धीरे मूड बेहतर हो सकता है। बेहतर महसूस होने का इंतज़ार किए बिना हम कुछ कर सकते हैं। अक्सर पहले काम आता है, और अच्छा महसूस होना उसके बाद।',
      familiar: {
        text: 'क्या यह चक्र आपको जाना-पहचाना लगता है?',
        choices: ['हाँ, लगता है', 'थोड़ा-सा', 'ज़्यादा नहीं'],
      },
      stories:
        'यहाँ कुछ छोटे कदम हैं जो दूसरे लोगों के काम आए:\n- “बाहर जाने का मन नहीं था, पर मैं दुकान तक गया और लौट आया। बाद में थोड़ा अच्छा लगा।”\n- “मैंने अपनी कज़िन को पाँच मिनट के लिए फ़ोन किया। हफ़्तों से टाल रही थी।”\n- “मैंने वह खाना बनाया जो पहले बनाना बहुत पसंद था। याद आया कि मैं किसी चीज़ में अच्छा हूँ।”',
      matters:
        'पहले आपको किस चीज़ से अच्छा लगता था, या आपके लिए क्या मायने रखता है? यह लोग हो सकते हैं, आपकी पसंद की चीज़ें, जिनमें आप अच्छे हैं, या दूसरों की मदद करने के तरीके। दो-तीन चीज़ें बताइए।',
      plan: 'चलिए, इनमें से एक को इस हफ़्ते के लिए एक छोटे और साफ़ कदम में बदलते हैं। छोटा होना अच्छा है: दस मिनट का कदम उस बड़े कदम से बेहतर है जिसे आप टालते रहें। आप कौन-सा एक छोटा काम कर सकते हैं, और कब और कहाँ करेंगे? जैसे: मंगलवार को दोपहर के खाने के बाद थोड़ी देर टहलना।',
      obstacle: HI.obstacle,
      friend:
        'सोचिए आपका कोई दोस्त उदास है और उसने वे काम करने छोड़ दिए हैं जो उसे पसंद थे। हमने जो बात की, उसके हिसाब से आप उससे क्या कहेंगे? अपने शब्दों में कहने से बात याद रहती है।',
      after:
        '1 से 5 में, अब आपको कितना लगता है कि इस हफ़्ते आप चीज़ों को थोड़ा बेहतर बनाने के लिए कुछ कर सकते हैं? चाहें तो इसे छोड़ सकते हैं।',
      safety: `${HI.keep('आपका प्लान', false)} ${HI.again} ${HI.talk} ${HI.unsafe}`,
    },
  },
  'hi-Latn': {
    title: 'Udaas mann ke liye chhote kadam',
    steps: {
      welcome: HL.welcome('ek chhota self-help session'),
      before:
        '1 se 5 mein, aapko kitna lagta hai ki is hafte aap cheezon ko thoda behtar banane ke liye kuch kar sakte hain, chahe woh kitna bhi chhota ho? Chahein to ise chhod sakte hain.',
      spiral:
        'Jab mann udaas hota hai, to hum aksar kam karne lagte hain. Jo cheezein pehle achchhi lagti thin, unhein chhod dete hain aur ghar mein hi rehte hain. Yeh samajh mein aata hai, lekin kam karne se mann aur udaas ho sakta hai, aur phir kuch karna aur bhi mushkil lagta hai. Yeh ek neeche jaata chakkar ban sakta hai.',
      action_first:
        'Yeh ulti disha mein bhi kaam karta hai. Jo chhote kaam hamare liye maayne rakhte hain, unhein karne se, bhale hi mann na ho, dheere-dheere mood behtar ho sakta hai. Behtar mehsoos hone ka intezaar kiye bina hum kuch kar sakte hain. Aksar pehle kaam aata hai, aur achchha mehsoos hona uske baad.',
      familiar: {
        text: 'Kya yeh chakkar aapko jaana-pehchaana lagta hai?',
        choices: ['Haan, lagta hai', 'Thoda-sa', 'Zyada nahi'],
      },
      stories:
        'Yahan kuch chhote kadam hain jo doosre logon ke kaam aaye:\n- “Bahar jaane ka mann nahi tha, par main dukaan tak gaya aur laut aaya. Baad mein thoda achchha laga.”\n- “Maine apni cousin ko paanch minute ke liye phone kiya. Hafton se taal rahi thi.”\n- “Maine woh khaana banaya jo pehle banana bahut pasand tha. Yaad aaya ki main kisi cheez mein achchha hoon.”',
      matters:
        'Pehle aapko kis cheez se achchha lagta tha, ya aapke liye kya maayne rakhta hai? Yeh log ho sakte hain, aapki pasand ki cheezein, jinmein aap achchhe hain, ya doosron ki madad karne ke tareeke. Do-teen cheezein bataiye.',
      plan: 'Chaliye, inmein se ek ko is hafte ke liye ek chhote aur saaf kadam mein badalte hain. Chhota hona achchha hai: das minute ka kadam us bade kadam se behtar hai jise aap taalte rahein. Aap kaunsa ek chhota kaam kar sakte hain, aur kab aur kahan karenge? Jaise: mangalvaar ko dopahar ke khaane ke baad thodi der tehelna.',
      obstacle: HL.obstacle,
      friend:
        'Sochiye aapka koi dost udaas hai aur usne woh kaam karne chhod diye hain jo use pasand the. Humne jo baat ki, uske hisaab se aap usse kya kahenge? Apne shabdon mein kehne se baat yaad rehti hai.',
      after:
        '1 se 5 mein, ab aapko kitna lagta hai ki is hafte aap cheezon ko thoda behtar banane ke liye kuch kar sakte hain? Chahein to ise chhod sakte hain.',
      safety: `${HL.keep('Aapka plan', false)} ${HL.again} ${HL.talk} ${HL.unsafe}`,
    },
  },
};

const youCanChange: Drafts = {
  hi: {
    title: 'आप बदल सकते हैं',
    steps: {
      welcome: HI.welcome('एक छोटा सेशन', 15, HI.studentPrivacy),
      before:
        '1 से 5 में, आपको कितना लगता है कि आप अपनी ज़िंदगी में चीज़ें बदल सकते हैं? चाहें तो इसे छोड़ सकते हैं।',
      brain:
        'आपका दिमाग अरबों कोशिकाओं से बना है, जिन्हें न्यूरॉन कहते हैं। हर बार जब आप कुछ सीखते या अभ्यास करते हैं, तो इनके बीच के जुड़ाव बदलते हैं। ऐसे ही आपने पढ़ना, साइकिल चलाना या फ़ोन चलाना सीखा। वैज्ञानिक इसे न्यूरोप्लास्टिसिटी कहते हैं: दिमाग पूरी ज़िंदगी बदलता रहता है, और किशोर उम्र में ख़ास तौर पर।',
      better_now:
        'कोई ऐसी चीज़ बताइए जो पहले आपको मुश्किल लगती थी और अब आप उसमें बेहतर हैं?',
      people:
        'हम जैसे सोचते, महसूस करते और व्यवहार करते हैं, वह भी पक्का नहीं है। जो अध्ययन लोगों को सालों तक देखते हैं, वे बताते हैं कि आदतें, आत्मविश्वास और भावनाओं को सँभालने का तरीका समय, अभ्यास और साथ से बदल सकता है। अभी अक्सर शर्म, उदासी या गुस्सा महसूस होने का मतलब यह नहीं कि हमेशा ऐसा ही रहेगा।',
      grow: 'क्या अपने बारे में कोई ऐसी चीज़ है जिसे आप बढ़ाना या बदलना चाहेंगे?',
      stories:
        'यहाँ कुछ बातें हैं जो बड़े विद्यार्थियों ने कहीं:\n- “आठवीं कक्षा में मुझे क्लास में बोलने से डर लगता था। मैंने हफ़्ते में एक सवाल पूछना शुरू किया। दसवीं तक मैं सबके सामने प्रेज़ेंट कर पाती थी।”\n- “मुझे लगता था मैं गणित में बस कमज़ोर हूँ। जब मैंने रोज़ थोड़ा अभ्यास किया, तो आसान होने लगा। मेरा दिमाग बदल रहा था।”\n- “जब दोस्तों ने मुझे साथ नहीं लिया, तो लगा कोई मुझे कभी पसंद नहीं करेगा। मैं ड्रॉइंग क्लब में गया और मुझे अपने जैसे लोग मिले।”',
      advice:
        'सोचिए कोई छोटा विद्यार्थी है जो अटका हुआ महसूस करता है। शायद उसे लगता है कि वह हमेशा शर्मीला, उदास या कमतर ही रहेगा। उसे अपने शब्दों में एक छोटा मैसेज लिखिए कि लोग कैसे बदल सकते हैं। आप दिमाग के बारे में सीखी बात इस्तेमाल कर सकते हैं, या अपनी ज़िंदगी की कोई बात। किसी और को समझाने से आपको भी उस पर भरोसा होता है।',
      plan: 'इस हफ़्ते आप जिस तरह बढ़ना चाहते हैं, उसके लिए कौन-सी एक छोटी चीज़ आज़मा सकते हैं, और कब आज़माएँगे?',
      after:
        '1 से 5 में, अब आपको कितना लगता है कि आप अपनी ज़िंदगी में चीज़ें बदल सकते हैं? चाहें तो इसे छोड़ सकते हैं।',
      safety: `${HI.keep('आपका मैसेज और आपका प्लान', true)} आप यह सेशन कभी भी फिर से कर सकते हैं। अगर कोई बात आपको परेशान कर रही है, तो किसी भरोसेमंद बड़े से बात कीजिए, जैसे कोई टीचर या स्कूल काउंसलर, या “किसी से बात करनी है” लिखिए, और हम बताएँगे कि आप किससे संपर्क कर सकते हैं। अगर आप कभी असुरक्षित महसूस करें, तो किसी भरोसेमंद बड़े को बताइए, या यहाँ लिखिए: आपको ऐसे नंबर मिलेंगे जिन पर आप किसी भी समय कॉल कर सकते हैं।`,
    },
  },
  'hi-Latn': {
    title: 'Aap badal sakte hain',
    steps: {
      welcome: HL.welcome('ek chhota session', 15, HL.studentPrivacy),
      before:
        '1 se 5 mein, aapko kitna lagta hai ki aap apni zindagi mein cheezein badal sakte hain? Chahein to ise chhod sakte hain.',
      brain:
        'Aapka dimaag arabon koshikaon se bana hai, jinhein neuron kehte hain. Har baar jab aap kuch seekhte ya abhyaas karte hain, to inke beech ke judaav badalte hain. Aise hi aapne padhna, cycle chalana ya phone chalana seekha. Vaigyanik ise neuroplasticity kehte hain: dimaag poori zindagi badalta rehta hai, aur teenage umar mein khaas taur par.',
      better_now:
        'Koi aisi cheez bataiye jo pehle aapko mushkil lagti thi aur ab aap usmein behtar hain?',
      people:
        'Hum jaise sochte, mehsoos karte aur vyavhaar karte hain, woh bhi pakka nahi hai. Jo studies logon ko saalon tak dekhti hain, woh batati hain ki aadatein, confidence aur bhavnaon ko sambhaalne ka tareeka samay, abhyaas aur saath se badal sakta hai. Abhi aksar sharm, udaasi ya gussa mehsoos hone ka matlab yeh nahi ki hamesha aisa hi rahega.',
      grow: 'Kya apne baare mein koi aisi cheez hai jise aap badhaana ya badalna chahenge?',
      stories:
        'Yahan kuch baatein hain jo bade students ne kahin:\n- “Class 8 mein mujhe class mein bolne se darr lagta tha. Maine hafte mein ek sawaal poochhna shuru kiya. Class 10 tak main sabke saamne present kar paati thi.”\n- “Mujhe lagta tha main maths mein bas kamzor hoon. Jab maine roz thoda abhyaas kiya, to aasaan hone laga. Mera dimaag badal raha tha.”\n- “Jab doston ne mujhe saath nahi liya, to laga koi mujhe kabhi pasand nahi karega. Main drawing club mein gaya aur mujhe apne jaise log mile.”',
      advice:
        'Sochiye koi chhota student hai jo atka hua mehsoos karta hai. Shayad use lagta hai ki woh hamesha sharmila, udaas ya kamtar hi rahega. Use apne shabdon mein ek chhota message likhiye ki log kaise badal sakte hain. Aap dimaag ke baare mein seekhi baat use kar sakte hain, ya apni zindagi ki koi baat. Kisi aur ko samjhaane se aapko bhi us par bharosa hota hai.',
      plan: 'Is hafte aap jis tarah badhna chahte hain, uske liye kaunsi ek chhoti cheez aazma sakte hain, aur kab aazmayenge?',
      after:
        '1 se 5 mein, ab aapko kitna lagta hai ki aap apni zindagi mein cheezein badal sakte hain? Chahein to ise chhod sakte hain.',
      safety: `${HL.keep('Aapka message aur aapka plan', true)} Aap yeh session kabhi bhi phir se kar sakte hain. Agar koi baat aapko pareshaan kar rahi hai, to kisi bharosemand bade se baat kijiye, jaise koi teacher ya school counsellor, ya “kisi se baat karni hai” likhiye, aur hum batayenge ki aap kisse sampark kar sakte hain. Agar aap kabhi asurakshit mehsoos karein, to kisi bharosemand bade ko bataiye, ya yahan likhiye: aapko aise number milenge jin par aap kisi bhi samay call kar sakte hain.`,
    },
  },
};

const beKind: Drafts = {
  hi: {
    title: 'अपने साथ नरमी से पेश आइए',
    steps: {
      welcome: HI.welcome('मुश्किल दिनों के लिए एक छोटा सेल्फ़-हेल्प सेशन'),
      before:
        '1 से 5 में, अभी आप किसी मुश्किल पल से निकलने में ख़ुद को कितना सक्षम महसूस करते हैं? चाहें तो इसे छोड़ सकते हैं।',
      harsh:
        'बहुत-से लोग मानते हैं कि अपने साथ सख़्ती करने से ही वे आगे बढ़ते रहते हैं: “अगर अपने साथ सख़्ती न करूँ, तो आलस आ जाएगा” या “ग़लती करने पर मुझे बुरा ही लगना चाहिए।”',
      ever: {
        text: 'क्या आप भी कभी ऐसा कुछ सोचते हैं?',
        choices: ['हाँ, अक्सर', 'कभी-कभी', 'ज़्यादा नहीं'],
      },
      kind: 'अपने साथ नरमी का मतलब है ख़ुद से वैसा ही बर्ताव करना जैसा आप मुश्किल में पड़े किसी अच्छे दोस्त से करेंगे। आप देखते हैं कि तकलीफ़ है, याद रखते हैं कि हर कोई ग़लती करता है और सबके मुश्किल दिन आते हैं, और ख़ुद से प्यार से बात करते हैं।',
      not_excuses:
        'इसका मतलब बहाने बनाना या अपने लक्ष्य छोड़ देना नहीं है। अध्ययन बताते हैं कि जो लोग किसी नाकामी के बाद अपने साथ नरमी रखते हैं, वे अक्सर फिर से कोशिश करने की ज़्यादा संभावना रखते हैं, क्योंकि उन्हें नाकाम होने का डर कम होता है।',
      stories:
        'यहाँ कुछ बातें हैं जो दूसरे लोगों ने कहीं:\n- “हर बार कुछ ग़लत होने पर मैं ख़ुद को बेवकूफ़ कहता था। अब कहता हूँ: यह मुश्किल था, और मैं अभी सीख रहा हूँ।”\n- “जब मैं ड्राइविंग टेस्ट में फ़ेल हुई, तो मैंने सोचा कि मैं अपनी बहन से क्या कहती। वही मैंने ख़ुद से कहा।”',
      friend:
        'किसी ऐसी मुश्किल के बारे में सोचिए जिससे आप गुज़र रहे हैं, या किसी बात के लिए जिसके लिए आप ख़ुद को कोस रहे हैं। आपको बताने की ज़रूरत नहीं कि वह क्या है। अगर आपका कोई क़रीबी दोस्त बिल्कुल इसी से गुज़रता, तो आप उससे क्या कहते?',
      kind_words:
        'अब इनमें से कुछ शब्द ख़ुद को लिखकर देखिए, जैसे आप ही वह दोस्त हों। शुरू में यह अजीब लग सकता है। यह सामान्य है।',
      plan: 'अगली बार जब कठोर ख़याल आएँ, तो आप क्या करेंगे, और अपने प्यार भरे शब्द कहाँ रखेंगे ताकि वे आपको मिल जाएँ? जैसे: ख़याल को पहचानना, एक धीमी साँस लेना और फ़ोन में सेव किए अपने शब्द पढ़ना।',
      obstacle: HI.obstacle,
      after:
        '1 से 5 में, अब आप किसी मुश्किल पल से निकलने में ख़ुद को कितना सक्षम महसूस करते हैं? चाहें तो इसे छोड़ सकते हैं।',
      safety: `${HI.keep('आपके प्यार भरे शब्द और आपका प्लान', true)} ${HI.again} ${HI.talk} ${HI.unsafe}`,
    },
  },
  'hi-Latn': {
    title: 'Apne saath narmi se pesh aaiye',
    steps: {
      welcome: HL.welcome('mushkil dinon ke liye ek chhota self-help session'),
      before:
        '1 se 5 mein, abhi aap kisi mushkil pal se nikalne mein khud ko kitna saksham mehsoos karte hain? Chahein to ise chhod sakte hain.',
      harsh:
        'Bahut-se log maante hain ki apne saath sakhti karne se hi woh aage badhte rehte hain: “Agar apne saath sakhti na karoon, to aalas aa jaayega” ya “Galti karne par mujhe bura hi lagna chahiye.”',
      ever: {
        text: 'Kya aap bhi kabhi aisa kuch sochte hain?',
        choices: ['Haan, aksar', 'Kabhi-kabhi', 'Zyada nahi'],
      },
      kind: 'Apne saath narmi ka matlab hai khud se waisa hi bartaav karna jaisa aap mushkil mein pade kisi achchhe dost se karenge. Aap dekhte hain ki takleef hai, yaad rakhte hain ki har koi galti karta hai aur sabke mushkil din aate hain, aur khud se pyaar se baat karte hain.',
      not_excuses:
        'Iska matlab bahaane banana ya apne lakshya chhod dena nahi hai. Studies batati hain ki jo log kisi naakaami ke baad apne saath narmi rakhte hain, woh aksar phir se koshish karne ki zyada sambhaavna rakhte hain, kyunki unhein naakaam hone ka darr kam hota hai.',
      stories:
        'Yahan kuch baatein hain jo doosre logon ne kahin:\n- “Har baar kuch galat hone par main khud ko bewakoof kehta tha. Ab kehta hoon: yeh mushkil tha, aur main abhi seekh raha hoon.”\n- “Jab main driving test mein fail hui, to maine socha ki main apni behen se kya kehti. Wahi maine khud se kaha.”',
      friend:
        'Kisi aisi mushkil ke baare mein sochiye jisse aap guzar rahe hain, ya kisi baat ke liye jiske liye aap khud ko kos rahe hain. Aapko batane ki zaroorat nahi ki woh kya hai. Agar aapka koi kareebi dost bilkul isi se guzarta, to aap usse kya kehte?',
      kind_words:
        'Ab inmein se kuch shabd khud ko likh kar dekhiye, jaise aap hi woh dost hon. Shuru mein yeh ajeeb lag sakta hai. Yeh saamaanya hai.',
      plan: 'Agli baar jab kathor khayaal aayein, to aap kya karenge, aur apne pyaar bhare shabd kahan rakhenge taaki woh aapko mil jaayein? Jaise: khayaal ko pehchaanna, ek dheemi saans lena aur phone mein save kiye apne shabd padhna.',
      obstacle: HL.obstacle,
      after:
        '1 se 5 mein, ab aap kisi mushkil pal se nikalne mein khud ko kitna saksham mehsoos karte hain? Chahein to ise chhod sakte hain.',
      safety: `${HL.keep('Aapke pyaar bhare shabd aur aapka plan', true)} ${HL.again} ${HL.talk} ${HL.unsafe}`,
    },
  },
};

const worriedChild: Drafts = {
  hi: {
    title: 'चिंतित बच्चे की मदद',
    steps: {
      welcome:
        'यह {name} की ओर से उन माता-पिता और देखभाल करने वालों के लिए एक छोटा सेशन है जिनका बच्चा बहुत चिंता करता है। इसमें लगभग 15 मिनट लगते हैं। मैं एक ऑटोमेटेड बॉट हूँ, काउंसलर नहीं, और यह आपके बच्चे की जाँच नहीं है। आप कोई भी सवाल छोड़ सकते हैं, या कभी भी stop लिख सकते हैं।',
      before:
        '1 से 5 में, आपको कितना भरोसा है कि आप अपने बच्चे की चिंताओं में उसकी मदद कर सकते हैं? चाहें तो इसे छोड़ सकते हैं।',
      alarm:
        'चिंता और डर सामान्य हैं। ये शरीर का अलार्म हैं, जो हमें सुरक्षित रखने के लिए हैं। कुछ बच्चों में यह अलार्म बहुत आसानी से बज जाता है, उन चीज़ों पर जो असल में ख़तरनाक नहीं हैं, जैसे अकेले सोना, स्कूल जाना या नए लोगों से मिलना।',
      stepping_in:
        'जब हमारा प्यारा बच्चा डरा हुआ हो, तो बीच में आ जाना स्वाभाविक है। हम उसके पास रहते हैं, एक ही चिंता भरे सवाल का बार-बार जवाब देते हैं, उसकी जगह बोल देते हैं, या उसे डर वाली चीज़ से बचने देते हैं। इससे तुरंत राहत मिलती है। पर समय के साथ बच्चा यह सीख सकता है कि वह हमारे बिना नहीं सँभल सकता, और चिंता बढ़ सकती है। प्यार से इसे थोड़ा कम करने पर बच्चा सीखता है कि वह सँभल सकता है।',
      step_in:
        'क्या ऐसे तरीके हैं जिनसे आप बच्चे के चिंतित होने पर बीच में आते हैं? जैसे, उसके पास सोना, एक ही सवाल का कई बार जवाब देना, या उसे घर पर रहने देना।',
      supportive:
        'इसकी जगह मदद करता है दो हिस्सों वाला एक सहारा देने वाला मैसेज: आप दिखाते हैं कि आप समझते हैं कि उसके लिए चिंता सच्ची है, और आप कहते हैं कि आपको भरोसा है कि वह सँभल सकता है। जैसे: “मुझे पता है अकेले सोने में तुम्हें डर लगता है। यह सच में मुश्किल है। और मुझे पता है तुम यह कर सकते हो।”',
      message:
        'ऐसा ही एक सहारा देने वाला मैसेज, अपने शब्दों में, उस पल के लिए लिखिए जब आपका बच्चा चिंतित हो।',
      stories:
        'यहाँ कुछ बातें हैं जो दूसरे माता-पिता ने कहीं:\n- “मैंने दिन में दस बार ‘क्या आप मुझे समय पर लेने आएँगे?’ का जवाब देना बंद किया। एक बार जवाब दिया, फिर कहा: मुझे पता है तुम्हें चिंता होती है, और मुझे पता है तुम ठीक रहोगे।”\n- “मैं बेटे के बिस्तर पर लेटने की जगह दरवाज़े पर बैठने लगी। एक हफ़्ता लगा, और उसे ख़ुद पर गर्व हुआ।”',
      plan: 'इस हफ़्ते आप बीच में आने का कौन-सा एक तरीका थोड़ा कम कर सकते हैं, और कब से शुरू करेंगे? इसे छोटा रखिए। अच्छा रहता है कि आप बच्चे को पहले से, शांति से, अपने सहारा देने वाले मैसेज के साथ बता दें।',
      upset:
        'अगर आपका बच्चा परेशान हो जाए, तो आप क्या करेंगे? शुरू में चिंता का बढ़ना और फिर थम जाना सामान्य है।',
      another:
        'सोचिए किसी और माता-पिता का बच्चा बहुत चिंता करता है, और वे हमेशा डर दूर करने के लिए बीच में आ जाते हैं। आप उनसे क्या कहेंगे?',
      after:
        '1 से 5 में, अब आपको कितना भरोसा है कि आप अपने बच्चे की चिंताओं में उसकी मदद कर सकते हैं? चाहें तो इसे छोड़ सकते हैं।',
      safety: `${HI.keep('आपका सहारा देने वाला मैसेज और आपका छोटा कदम', true)} अगर आपके बच्चे की चिंता की वजह से वह हफ़्तों तक स्कूल नहीं जा पा रहा, सो नहीं पा रहा या खा नहीं पा रहा, या वह ख़ुद को चोट पहुँचाने की बात करता है, तो किसी डॉक्टर से बात कीजिए, या “किसी से बात करनी है” लिखिए, और हम बताएँगे कि आप किससे संपर्क कर सकते हैं। अगर कोई ख़तरे में है, तो अपने इलाके के इमरजेंसी नंबर पर कॉल कीजिए। आप यह सेशन कभी भी फिर से कर सकते हैं।`,
    },
  },
  'hi-Latn': {
    title: 'Chintit bachche ki madad',
    steps: {
      welcome:
        'Yeh {name} ki taraf se un maata-pita aur dekhbhaal karne waalon ke liye ek chhota session hai jinka bachcha bahut chinta karta hai. Ismein lagbhag 15 minute lagte hain. Main ek automated bot hoon, counsellor nahi, aur yeh aapke bachche ki jaanch nahi hai. Aap koi bhi sawaal chhod sakte hain, ya kabhi bhi stop likh sakte hain.',
      before:
        '1 se 5 mein, aapko kitna bharosa hai ki aap apne bachche ki chintaon mein uski madad kar sakte hain? Chahein to ise chhod sakte hain.',
      alarm:
        'Chinta aur darr saamaanya hain. Yeh shareer ka alarm hain, jo hamein surakshit rakhne ke liye hain. Kuch bachchon mein yeh alarm bahut aasaani se baj jaata hai, un cheezon par jo asal mein khatarnaak nahi hain, jaise akele sona, school jaana ya naye logon se milna.',
      stepping_in:
        'Jab hamara pyaara bachcha dara hua ho, to beech mein aa jaana svaabhaavik hai. Hum uske paas rehte hain, ek hi chinta bhare sawaal ka baar-baar jawaab dete hain, uski jagah bol dete hain, ya use darr waali cheez se bachne dete hain. Isse turant raahat milti hai. Par samay ke saath bachcha yeh seekh sakta hai ki woh hamare bina nahi sambhal sakta, aur chinta badh sakti hai. Pyaar se ise thoda kam karne par bachcha seekhta hai ki woh sambhal sakta hai.',
      step_in:
        'Kya aise tareeke hain jinse aap bachche ke chintit hone par beech mein aate hain? Jaise, uske paas sona, ek hi sawaal ka kai baar jawaab dena, ya use ghar par rehne dena.',
      supportive:
        'Iski jagah madad karta hai do hisson waala ek sahaara dene waala message: aap dikhate hain ki aap samajhte hain ki uske liye chinta sachchi hai, aur aap kehte hain ki aapko bharosa hai ki woh sambhal sakta hai. Jaise: “Mujhe pata hai akele sone mein tumhein darr lagta hai. Yeh sach mein mushkil hai. Aur mujhe pata hai tum yeh kar sakte ho.”',
      message:
        'Aisa hi ek sahaara dene waala message, apne shabdon mein, us pal ke liye likhiye jab aapka bachcha chintit ho.',
      stories:
        'Yahan kuch baatein hain jo doosre maata-pita ne kahin:\n- “Maine din mein das baar ‘Kya aap mujhe samay par lene aayenge?’ ka jawaab dena band kiya. Ek baar jawaab diya, phir kaha: mujhe pata hai tumhein chinta hoti hai, aur mujhe pata hai tum theek rahoge.”\n- “Main bete ke bistar par letne ki jagah darwaaze par baithne lagi. Ek hafta laga, aur use khud par garv hua.”',
      plan: 'Is hafte aap beech mein aane ka kaunsa ek tareeka thoda kam kar sakte hain, aur kab se shuru karenge? Ise chhota rakhiye. Achchha rehta hai ki aap bachche ko pehle se, shaanti se, apne sahaara dene waale message ke saath bata dein.',
      upset:
        'Agar aapka bachcha pareshaan ho jaaye, to aap kya karenge? Shuru mein chinta ka badhna aur phir tham jaana saamaanya hai.',
      another:
        'Sochiye kisi aur maata-pita ka bachcha bahut chinta karta hai, aur woh hamesha darr door karne ke liye beech mein aa jaate hain. Aap unse kya kahenge?',
      after:
        '1 se 5 mein, ab aapko kitna bharosa hai ki aap apne bachche ki chintaon mein uski madad kar sakte hain? Chahein to ise chhod sakte hain.',
      safety: `${HL.keep('Aapka sahaara dene waala message aur aapka chhota kadam', true)} Agar aapke bachche ki chinta ki wajah se woh hafton tak school nahi jaa pa raha, so nahi pa raha ya kha nahi pa raha, ya woh khud ko chot pahunchane ki baat karta hai, to kisi doctor se baat kijiye, ya “kisi se baat karni hai” likhiye, aur hum batayenge ki aap kisse sampark kar sakte hain. Agar koi khatre mein hai, to apne ilaake ke emergency number par call kijiye. Aap yeh session kabhi bhi phir se kar sakte hain.`,
    },
  },
};

const sessionPrep: Drafts = {
  hi: {
    title: 'अपने सेशन की तैयारी',
    steps: {
      welcome:
        '{name} के साथ आपके सेशन से पहले सोचने के लिए हम आपसे कुछ सवाल पूछ सकते हैं। इसमें लगभग पाँच मिनट लगते हैं। मैं एक ऑटोमेटेड बॉट हूँ, काउंसलर नहीं। आप कोई भी सवाल छोड़ सकते हैं, या कभी भी stop लिख सकते हैं। हम आपके जवाब टीम को नहीं भेजते: वे इसी चैट में रहते हैं, ताकि आप उन्हें रख सकें और चाहें तो अपने काउंसलर को दिखा सकें।',
      leave_with:
        'सेशन से आप सबसे ज़्यादा क्या लेकर जाना चाहेंगे? जैसे: किसी फ़ैसले के बारे में साफ़ सोच, आज़माने के लिए एक चीज़, या यह महसूस करना कि किसी ने आपकी बात सुनी।',
      different: 'अगर सेशन अच्छा रहे, तो उसके बाद क्या थोड़ा अलग होगा?',
      helped:
        'आपने पहले क्या आज़माया है जिससे थोड़ी भी मदद मिली? कब चीज़ें थोड़ी आसान होती हैं?',
      strengths:
        'आप किन चीज़ों में अच्छे हैं, और मुश्किल समय में कौन या क्या आपको सँभालता है?',
      anything:
        'क्या कोई बात है जो आप चाहेंगे कि आपके काउंसलर को शुरू में ही पता हो? चाहें तो इसे छोड़ सकते हैं।',
      safety: `आपके जवाब ऊपर के मैसेज में हैं: चाहें तो आप स्क्रीनशॉट लेकर उन्हें अपने सेशन की शुरुआत में दिखा सकते हैं। अगर सेशन से पहले आपको किसी से बात करनी हो, तो “किसी से बात करनी है” लिखिए, और हम बताएँगे कि आप किससे संपर्क कर सकते हैं। ${HI.unsafe}`,
    },
  },
  'hi-Latn': {
    title: 'Apne session ki taiyaari',
    steps: {
      welcome:
        '{name} ke saath aapke session se pehle sochne ke liye hum aapse kuch sawaal poochh sakte hain. Ismein lagbhag paanch minute lagte hain. Main ek automated bot hoon, counsellor nahi. Aap koi bhi sawaal chhod sakte hain, ya kabhi bhi stop likh sakte hain. Hum aapke jawaab team ko nahi bhejte: woh isi chat mein rehte hain, taaki aap unhein rakh sakein aur chahein to apne counsellor ko dikha sakein.',
      leave_with:
        'Session se aap sabse zyada kya lekar jaana chahenge? Jaise: kisi faisle ke baare mein saaf soch, aazmaane ke liye ek cheez, ya yeh mehsoos karna ki kisi ne aapki baat suni.',
      different: 'Agar session achchha rahe, to uske baad kya thoda alag hoga?',
      helped:
        'Aapne pehle kya aazmaaya hai jisse thodi bhi madad mili? Kab cheezein thodi aasaan hoti hain?',
      strengths:
        'Aap kin cheezon mein achchhe hain, aur mushkil samay mein kaun ya kya aapko sambhaalta hai?',
      anything:
        'Kya koi baat hai jo aap chahenge ki aapke counsellor ko shuru mein hi pata ho? Chahein to ise chhod sakte hain.',
      safety: `Aapke jawaab upar ke messages mein hain: chahein to aap screenshot lekar unhein apne session ki shuruaat mein dikha sakte hain. Agar session se pehle aapko kisi se baat karni ho, to “kisi se baat karni hai” likhiye, aur hum batayenge ki aap kisse sampark kar sakte hain. ${HL.unsafe}`,
    },
  },
};

const stressCanHelp: Drafts = {
  hi: {
    title: 'तनाव मदद भी कर सकता है',
    steps: {
      welcome: HI.welcome('एक छोटा सेशन', 15, HI.studentPrivacy),
      before:
        '1 से 5 में, आपको कितना लगता है कि आप आने वाली चुनौतियों को सँभाल सकते हैं? चाहें तो इसे छोड़ सकते हैं।',
      brain:
        'हर बार जब आप कुछ मुश्किल सीखते हैं, आपका दिमाग बदलता है। जब आप किसी सवाल पर मेहनत करते हैं, पढ़ाई का नया तरीका आज़माते हैं या मदद माँगते हैं, तो दिमाग की कोशिकाओं के बीच के जुड़ाव मज़बूत होते हैं। किसी चीज़ का मुश्किल लगना यह नहीं बताता कि आप उसे नहीं कर सकते। अक्सर सीखना ऐसा ही महसूस होता है।',
      better_now:
        'कोई ऐसी चीज़ बताइए जो शुरू में मुश्किल थी और अब आप उसमें बेहतर हैं? किस चीज़ से मदद मिली?',
      body: 'किसी परीक्षा या बड़े पल से पहले आपका दिल तेज़ धड़क सकता है, साँस तेज़ हो सकती है और पेट में घबराहट हो सकती है। यह आपका शरीर तैयार हो रहा है: वह आपके दिमाग और मांसपेशियों को ज़्यादा ऑक्सीजन और ऊर्जा भेजता है ताकि आप चुनौती का सामना कर सकें। यह यह भी दिखाता है कि यह बात आपके लिए मायने रखती है।',
      together:
        'दोनों बातों को साथ रखिए। मुश्किल चुनौती आपके दिमाग के बढ़ने का मौका है, और शरीर का तनाव वाला जवाब उसका सामना करने की ऊर्जा है। अच्छा करने के लिए शांत महसूस करना ज़रूरी नहीं। जो तनाव हफ़्तों तक चले, या बहुत ज़्यादा लगे, वह अलग है: तब सबसे अच्छा अगला कदम किसी से बात करना है।',
      your_body: 'किसी बड़े पल से पहले आपका शरीर क्या करता है?',
      stories:
        'यहाँ कुछ बातें हैं जो दूसरे विद्यार्थियों ने कहीं:\n- “बोर्ड परीक्षा से पहले मेरा दिल ज़ोर से धड़क रहा था। मैंने ख़ुद से कहा: यह मेरा शरीर तैयार हो रहा है। घबराहट तब भी थी, पर उसने मुझे रोका नहीं।”\n- “कॉलेज के पहले टेस्ट में मेरा प्रदर्शन ख़राब रहा। मैंने पढ़ने का तरीका बदला और टीचर से मदद माँगी। अगला टेस्ट बेहतर गया।”',
      challenge: 'आपकी अगली चुनौती क्या है, और कब है?',
      tell_self:
        'तब जब आप दिल की तेज़ धड़कन या घबराहट महसूस करें, तो ख़ुद से क्या कहेंगे? जैसे: “मेरा शरीर मुझे तैयार कर रहा है।”',
      plan: 'इस हफ़्ते आप तैयारी का कौन-सा एक तरीका अपनाएँगे, और कब? कौन मदद कर सकता है, जैसे कोई टीचर, दोस्त या स्टडी ग्रुप?',
      younger:
        'सोचिए कोई छोटा विद्यार्थी परीक्षा से पहले घबरा जाता है और सोचता है कि इसका मतलब है वह फ़ेल हो जाएगा। आप उसे दिमाग के बढ़ने और शरीर के तैयार होने के बारे में क्या बताएँगे?',
      after:
        '1 से 5 में, अब आपको कितना लगता है कि आप आने वाली चुनौतियों को सँभाल सकते हैं? चाहें तो इसे छोड़ सकते हैं।',
      safety: `${HI.keep('आपका प्लान', false)} आप यह सेशन कभी भी फिर से कर सकते हैं। अगर तनाव बहुत ज़्यादा लगे, या लंबे समय तक रहे, तो “किसी से बात करनी है” लिखिए, और हम बताएँगे कि आप किससे संपर्क कर सकते हैं। अगर आप कभी असुरक्षित महसूस करें, तो किसी भरोसेमंद बड़े को बताइए, या यहाँ लिखिए: आपको ऐसे नंबर मिलेंगे जिन पर आप किसी भी समय कॉल कर सकते हैं।`,
    },
  },
  'hi-Latn': {
    title: 'Tanaav madad bhi kar sakta hai',
    steps: {
      welcome: HL.welcome('ek chhota session', 15, HL.studentPrivacy),
      before:
        '1 se 5 mein, aapko kitna lagta hai ki aap aane waali chunautiyon ko sambhaal sakte hain? Chahein to ise chhod sakte hain.',
      brain:
        'Har baar jab aap kuch mushkil seekhte hain, aapka dimaag badalta hai. Jab aap kisi sawaal par mehnat karte hain, padhaai ka naya tareeka aazmaate hain ya madad maangte hain, to dimaag ki koshikaon ke beech ke judaav mazboot hote hain. Kisi cheez ka mushkil lagna yeh nahi batata ki aap use nahi kar sakte. Aksar seekhna aisa hi mehsoos hota hai.',
      better_now:
        'Koi aisi cheez bataiye jo shuru mein mushkil thi aur ab aap usmein behtar hain? Kis cheez se madad mili?',
      body: 'Kisi exam ya bade pal se pehle aapka dil tez dhadak sakta hai, saans tez ho sakti hai aur pet mein ghabraahat ho sakti hai. Yeh aapka shareer taiyaar ho raha hai: woh aapke dimaag aur maanspeshiyon ko zyada oxygen aur oorja bhejta hai taaki aap chunauti ka saamna kar sakein. Yeh yeh bhi dikhata hai ki yeh baat aapke liye maayne rakhti hai.',
      together:
        'Dono baaton ko saath rakhiye. Mushkil chunauti aapke dimaag ke badhne ka mauka hai, aur shareer ka tanaav waala jawaab uska saamna karne ki oorja hai. Achchha karne ke liye shaant mehsoos karna zaroori nahi. Jo tanaav hafton tak chale, ya bahut zyada lage, woh alag hai: tab sabse achchha agla kadam kisi se baat karna hai.',
      your_body: 'Kisi bade pal se pehle aapka shareer kya karta hai?',
      stories:
        'Yahan kuch baatein hain jo doosre students ne kahin:\n- “Board exams se pehle mera dil zor se dhadak raha tha. Maine khud se kaha: yeh mera shareer taiyaar ho raha hai. Ghabraahat tab bhi thi, par usne mujhe roka nahi.”\n- “College ke pehle test mein mera performance kharaab raha. Maine padhne ka tareeka badla aur teacher se madad maangi. Agla test behtar gaya.”',
      challenge: 'Aapki agli chunauti kya hai, aur kab hai?',
      tell_self:
        'Tab jab aap dil ki tez dhadkan ya ghabraahat mehsoos karein, to khud se kya kahenge? Jaise: “Mera shareer mujhe taiyaar kar raha hai.”',
      plan: 'Is hafte aap taiyaari ka kaunsa ek tareeka apnaayenge, aur kab? Kaun madad kar sakta hai, jaise koi teacher, dost ya study group?',
      younger:
        'Sochiye koi chhota student exam se pehle ghabra jaata hai aur sochta hai ki iska matlab hai woh fail ho jaayega. Aap use dimaag ke badhne aur shareer ke taiyaar hone ke baare mein kya batayenge?',
      after:
        '1 se 5 mein, ab aapko kitna lagta hai ki aap aane waali chunautiyon ko sambhaal sakte hain? Chahein to ise chhod sakte hain.',
      safety: `${HL.keep('Aapka plan', false)} Aap yeh session kabhi bhi phir se kar sakte hain. Agar tanaav bahut zyada lage, ya lambe samay tak rahe, to “kisi se baat karni hai” likhiye, aur hum batayenge ki aap kisse sampark kar sakte hain. Agar aap kabhi asurakshit mehsoos karein, to kisi bharosemand bade ko bataiye, ya yahan likhiye: aapko aise number milenge jin par aap kisi bhi samay call kar sakte hain.`,
    },
  },
};

const values: Drafts = {
  hi: {
    title: 'आपके लिए क्या मायने रखता है',
    steps: {
      welcome: HI.welcome('एक छोटा सेल्फ़-हेल्प सेशन', 15, HI.adultPrivacy),
      before:
        '1 से 5 में, अभी आपकी ज़िंदगी में जो चल रहा है, उसे सँभालने में आप ख़ुद को कितना सक्षम महसूस करते हैं? चाहें तो इसे छोड़ सकते हैं।',
      values:
        'मूल्य वे चीज़ें हैं जो आपके लिए सबसे ज़्यादा मायने रखती हैं: आप किस तरह के इंसान बनना चाहते हैं और आपकी ज़िंदगी किस बात के लिए खड़ी हो। ये ऐसे लक्ष्य नहीं जो पूरे हो जाएँ। ये एक कम्पास की तरह हैं जो रास्ता दिखाता है।',
      steady:
        'जब ज़िंदगी मुश्किल हो, तो यह याद रखना कि हमारे लिए क्या मायने रखता है, हमें सँभाल सकता है। यह याद दिलाता है कि हम एक समस्या, एक परीक्षा या एक बुरे दिन से कहीं ज़्यादा हैं।',
      stories:
        'यहाँ कुछ लोगों ने अपने मूल्यों के बारे में यह कहा:\n- “मेरे लिए परिवार सबसे ज़रूरी है। जब पढ़ाई मुश्किल हुई, तो मुझे याद आया कि मैं यह अपनी छोटी बहन के लिए भी कर रही हूँ।”\n- “दूसरों की मदद करना मेरा एक मूल्य है। एक बुरे दिन मैंने पड़ोसी का पानी उठाने में मदद की, और मुझे फिर से अपने जैसा महसूस हुआ।”',
      choose:
        'यहाँ कुछ मूल्य हैं जो लोग अक्सर चुनते हैं: परिवार, दोस्ती, आस्था, सीखना, दूसरों की मदद, ईमानदारी, हिम्मत, रचनात्मकता, सेहत, मेहनत, मज़ा, न्याय, आत्मनिर्भरता, प्रकृति की देखभाल। आपके लिए कौन-से दो या तीन सबसे ज़्यादा मायने रखते हैं? सूची से चुनिए या अपने शब्दों में बताइए।',
      why: 'अपना एक मूल्य चुनिए। कुछ पंक्तियाँ लिखिए कि यह आपके लिए क्यों मायने रखता है, और किसी ऐसे समय के बारे में जब आपने इसके हिसाब से जिया, भले ही छोटे तरीके से। कोई जवाब ग़लत नहीं है, और वर्तनी से फ़र्क नहीं पड़ता।',
      plan: 'इस हफ़्ते आप ऐसा कौन-सा एक छोटा काम कर सकते हैं जो इस मूल्य से मेल खाता हो, और कब और कहाँ करेंगे?',
      obstacle: HI.obstacle,
      after:
        '1 से 5 में, अब आपकी ज़िंदगी में जो चल रहा है, उसे सँभालने में आप ख़ुद को कितना सक्षम महसूस करते हैं? चाहें तो इसे छोड़ सकते हैं।',
      safety: `${HI.keep('आपके मूल्य और आपका प्लान', true)} ${HI.again} ${HI.talk} ${HI.unsafe}`,
    },
  },
  'hi-Latn': {
    title: 'Aapke liye kya maayne rakhta hai',
    steps: {
      welcome: HL.welcome('ek chhota self-help session', 15, HL.adultPrivacy),
      before:
        '1 se 5 mein, abhi aapki zindagi mein jo chal raha hai, use sambhaalne mein aap khud ko kitna saksham mehsoos karte hain? Chahein to ise chhod sakte hain.',
      values:
        'Values woh cheezein hain jo aapke liye sabse zyada maayne rakhti hain: aap kis tarah ke insaan banna chahte hain aur aapki zindagi kis baat ke liye khadi ho. Yeh aise lakshya nahi jo poore ho jaayein. Yeh ek compass ki tarah hain jo raasta dikhata hai.',
      steady:
        'Jab zindagi mushkil ho, to yeh yaad rakhna ki hamare liye kya maayne rakhta hai, hamein sambhaal sakta hai. Yeh yaad dilata hai ki hum ek samasya, ek exam ya ek bure din se kahin zyada hain.',
      stories:
        'Yahan kuch logon ne apni values ke baare mein yeh kaha:\n- “Mere liye parivaar sabse zaroori hai. Jab padhaai mushkil hui, to mujhe yaad aaya ki main yeh apni chhoti behen ke liye bhi kar rahi hoon.”\n- “Doosron ki madad karna meri ek value hai. Ek bure din maine padosi ka paani uthaane mein madad ki, aur mujhe phir se apne jaisa mehsoos hua.”',
      choose:
        'Yahan kuch values hain jo log aksar chunte hain: parivaar, dosti, aastha, seekhna, doosron ki madad, imaandaari, himmat, creativity, sehat, mehnat, mazaa, nyaay, aatmanirbharta, prakriti ki dekhbhaal. Aapke liye kaunsi do ya teen sabse zyada maayne rakhti hain? List se chuniye ya apne shabdon mein bataiye.',
      why: 'Apni ek value chuniye. Kuch lines likhiye ki yeh aapke liye kyun maayne rakhti hai, aur kisi aise samay ke baare mein jab aapne iske hisaab se jiya, bhale hi chhote tareeke se. Koi jawaab galat nahi hai, aur spelling se farak nahi padta.',
      plan: 'Is hafte aap aisa kaunsa ek chhota kaam kar sakte hain jo is value se mel khaata ho, aur kab aur kahan karenge?',
      obstacle: HL.obstacle,
      after:
        '1 se 5 mein, ab aapki zindagi mein jo chal raha hai, use sambhaalne mein aap khud ko kitna saksham mehsoos karte hain? Chahein to ise chhod sakte hain.',
      safety: `${HL.keep('Aapki values aur aapka plan', true)} ${HL.again} ${HL.talk} ${HL.unsafe}`,
    },
  },
};

const reachingOut: Drafts = {
  hi: {
    title: 'किसी से बात करना',
    steps: {
      welcome: HI.welcome('एक छोटा सेल्फ़-हेल्प सेशन'),
      before:
        '1 से 5 में, आप अपने हाल के बारे में किसी से बात करने की कितनी संभावना रखते हैं? चाहें तो इसे छोड़ सकते हैं।',
      hard: 'बहुत-से लोग किसी को यह बताने से पहले बहुत इंतज़ार करते हैं कि उनका समय मुश्किल चल रहा है। आम वजहें हैं: बोझ नहीं बनना चाहते, लगता है कि बात इतनी बड़ी नहीं, लोग क्या सोचेंगे इसकी चिंता, या यह न पता होना कि किससे पूछें। चीज़ें बहुत बिगड़ने तक इंतज़ार करने की ज़रूरत नहीं। जल्दी बात करना अक्सर आसान होता है, और ज़्यादातर लोग ख़ुश होते हैं कि उनसे पूछा गया।',
      barrier:
        'अगर कुछ है, तो किस चीज़ ने आपके लिए किसी से संपर्क करना मुश्किल बनाया है?',
      who: 'किसी से बात करने के कई मतलब हो सकते हैं: कोई दोस्त या परिवार का सदस्य, कोई टीचर या काम पर कोई भरोसेमंद व्यक्ति, कोई सपोर्ट ग्रुप, कोई काउंसलर या कोई हेल्पलाइन। आप हमसे यह भी पूछ सकते हैं कि {name} में आप किससे संपर्क कर सकते हैं।',
      which: {
        text: 'इनमें से अभी आपके लिए सबसे ज़्यादा मुमकिन क्या लगता है?',
        choices: [
          'कोई दोस्त',
          'परिवार',
          'काम पर कोई',
          'सपोर्ट ग्रुप',
          'काउंसलर',
          'हेल्पलाइन',
        ],
      },
      stories:
        'यहाँ कुछ लोगों ने बताया कि संपर्क करने के बाद क्या हुआ:\n- “मुझे लगा मेरी दोस्त मुझे कमज़ोर समझेगी। उसने कहा कि वह भी ऐसा ही महसूस कर रही थी।”\n- “मैंने अपने भाई को एक लाइन भेजी: ‘क्या आज रात बात कर सकते हैं?’ सबसे मुश्किल हिस्सा वही था।”',
      plan: 'आप किससे संपर्क करेंगे, कैसे (मैसेज, कॉल या मिलकर), और कब? जैसे: आज रात खाने के बाद भाई को एक मैसेज।',
      first:
        'आप सबसे पहले क्या कहेंगे? अपने शब्दों में लिखिए। अगर समझ न आए, तो आप यह इस्तेमाल कर सकते हैं: “हाय, कुछ समय से मेरा वक़्त मुश्किल चल रहा है। क्या इस हफ़्ते किसी दिन बात कर सकते हैं?”',
      obstacle:
        'क्या चीज़ रास्ते में आ सकती है, और अगर आए तो आप क्या कर सकते हैं? जैसे: अगर वे जवाब न दें, तो आप और किससे बात कर सकते हैं?',
      friend:
        'सोचिए आपका कोई दोस्त मुश्किल में है लेकिन किसी को परेशान नहीं करना चाहता। आप उससे क्या कहेंगे?',
      after:
        '1 से 5 में, अब आप अपने हाल के बारे में किसी से बात करने की कितनी संभावना रखते हैं? चाहें तो इसे छोड़ सकते हैं।',
      safety: `${HI.keep('आपका प्लान', false)} ${HI.again} ${HI.talk} ${HI.unsafe}`,
    },
  },
  'hi-Latn': {
    title: 'Kisi se baat karna',
    steps: {
      welcome: HL.welcome('ek chhota self-help session'),
      before:
        '1 se 5 mein, aap apne haal ke baare mein kisi se baat karne ki kitni sambhaavna rakhte hain? Chahein to ise chhod sakte hain.',
      hard: 'Bahut-se log kisi ko yeh batane se pehle bahut intezaar karte hain ki unka samay mushkil chal raha hai. Aam wajahein hain: bojh nahi banna chahte, lagta hai ki baat itni badi nahi, log kya sochenge iski chinta, ya yeh na pata hona ki kisse poochhein. Cheezein bahut bigadne tak intezaar karne ki zaroorat nahi. Jaldi baat karna aksar aasaan hota hai, aur zyadatar log khush hote hain ki unse poochha gaya.',
      barrier:
        'Agar kuch hai, to kis cheez ne aapke liye kisi se sampark karna mushkil banaya hai?',
      who: 'Kisi se baat karne ke kai matlab ho sakte hain: koi dost ya parivaar ka sadasya, koi teacher ya kaam par koi bharosemand vyakti, koi support group, koi counsellor ya koi helpline. Aap humse yeh bhi poochh sakte hain ki {name} mein aap kisse sampark kar sakte hain.',
      which: {
        text: 'Inmein se abhi aapke liye sabse zyada mumkin kya lagta hai?',
        choices: [
          'Koi dost',
          'Parivaar',
          'Kaam par koi',
          'Support group',
          'Counsellor',
          'Helpline',
        ],
      },
      stories:
        'Yahan kuch logon ne bataya ki sampark karne ke baad kya hua:\n- “Mujhe laga meri dost mujhe kamzor samjhegi. Usne kaha ki woh bhi aisa hi mehsoos kar rahi thi.”\n- “Maine apne bhai ko ek line bheji: ‘Kya aaj raat baat kar sakte hain?’ Sabse mushkil hissa wahi tha.”',
      plan: 'Aap kisse sampark karenge, kaise (message, call ya milkar), aur kab? Jaise: aaj raat khaane ke baad bhai ko ek message.',
      first:
        'Aap sabse pehle kya kahenge? Apne shabdon mein likhiye. Agar samajh na aaye, to aap yeh use kar sakte hain: “Hi, kuch samay se mera waqt mushkil chal raha hai. Kya is hafte kisi din baat kar sakte hain?”',
      obstacle:
        'Kya cheez raaste mein aa sakti hai, aur agar aaye to aap kya kar sakte hain? Jaise: agar woh jawaab na dein, to aap aur kisse baat kar sakte hain?',
      friend:
        'Sochiye aapka koi dost mushkil mein hai lekin kisi ko pareshaan nahi karna chahta. Aap usse kya kahenge?',
      after:
        '1 se 5 mein, ab aap apne haal ke baare mein kisi se baat karne ki kitni sambhaavna rakhte hain? Chahein to ise chhod sakte hain.',
      safety: `${HL.keep('Aapka plan', false)} ${HL.again} ${HL.talk} ${HL.unsafe}`,
    },
  },
};

const loneliness: Drafts = {
  hi: {
    title: 'अकेलापन कम महसूस करना',
    steps: {
      welcome: HI.welcome(
        'अकेलापन महसूस करने के बारे में एक छोटा सेल्फ़-हेल्प सेशन',
        8,
      ),
      before:
        '1 से 5 में, अभी आप दूसरे लोगों से कितना जुड़ा हुआ महसूस करते हैं? चाहें तो इसे छोड़ सकते हैं।',
      common:
        'अकेलापन महसूस करना बहुत आम है, और यह दूसरे लोगों के बीच रहते हुए भी हो सकता है। इसका मतलब यह नहीं कि आपमें कुछ ग़लत है। जब हम लोगों की ओर छोटे, नियमित कदम उठाते हैं, तो अकेलापन अक्सर कम होता है। यहाँ तीन बातें हैं जो मदद करती हैं।',
      goal: 'पहली, नियमित संपर्क का एक लक्ष्य बनाइए। कभी-कभार मिलने से ज़्यादा छोटा, नियमित संपर्क मदद करता है: हफ़्ते में दो बार किसी दोस्त को मैसेज, हर हफ़्ते की कोई क्लास, किसी पड़ोसी से बातचीत। नियमित और छोटा, कभी-कभार और बड़े से बेहतर है।',
      thoughts:
        'दूसरी, अपने ख़यालों पर ध्यान दीजिए, और उन पर सवाल उठाइए। जब हम अकेला महसूस करते हैं, तो मन हमसे ऐसी बातें कह सकता है जैसे “वे मुझसे बात नहीं करना चाहते” या “मेरी बात अजीब लगेगी”। ये ख़याल सच लगते हैं पर अक्सर होते नहीं। ख़ुद से पूछिए: इसका सबूत क्या है? किसी दोस्त को, जो ऐसा सोचता हो, मैं क्या कहूँ?',
      thought: {
        text: 'क्या ऐसा कोई ख़याल है जो कभी-कभी आपको संपर्क करने से रोकता है?',
        choices: ['हाँ, अक्सर', 'कभी-कभी', 'ज़्यादा नहीं'],
      },
      skills:
        'तीसरी, बातचीत का एक छोटा हुनर अभ्यास कीजिए। जैसे: एक खुला सवाल पूछिए (“आपका हफ़्ता कैसा रहा?”), ध्यान से सुनिए और आगे एक सवाल पूछिए, या अपने दिन की कोई छोटी बात बताइए। बाकी चीज़ों की तरह, अभ्यास से यह आसान होता जाता है।',
      skill: {
        text: 'आप कौन-सा हुनर अभ्यास करना चाहेंगे?',
        choices: [
          'एक सवाल पूछना',
          'सुनकर आगे पूछना',
          'कुछ छोटा बताना',
          'कुछ और',
        ],
      },
      plan: 'अब इस हफ़्ते किसी एक असली व्यक्ति से संपर्क करने का प्लान। वह कौन होगा, और कब? जैसे: रविवार सुबह अपनी कज़िन को मैसेज करके पूछना कि उसका हफ़्ता कैसा रहा।',
      instead:
        'अगर संपर्क करने से पहले “वे मुझसे बात नहीं करना चाहेंगे” जैसा ख़याल आए, तो आप उसकी जगह ख़ुद से क्या कहेंगे?',
      after:
        '1 से 5 में, अब आप दूसरे लोगों से कितना जुड़ा हुआ महसूस करते हैं? चाहें तो इसे छोड़ सकते हैं।',
      safety: `${HI.keep('आपका प्लान', false)} छोटे, नियमित कदम मिलकर बड़ा फ़र्क लाते हैं, इसलिए आप यह सेशन कभी भी फिर से कर सकते हैं। ${HI.talk} ${HI.unsafe}`,
    },
  },
  'hi-Latn': {
    title: 'Akelapan kam mehsoos karna',
    steps: {
      welcome: HL.welcome(
        'akelapan mehsoos karne ke baare mein ek chhota self-help session',
        8,
      ),
      before:
        '1 se 5 mein, abhi aap doosre logon se kitna juda hua mehsoos karte hain? Chahein to ise chhod sakte hain.',
      common:
        'Akelapan mehsoos karna bahut aam hai, aur yeh doosre logon ke beech rehte hue bhi ho sakta hai. Iska matlab yeh nahi ki aapmein kuch galat hai. Jab hum logon ki taraf chhote, niyamit kadam uthaate hain, to akelapan aksar kam hota hai. Yahan teen baatein hain jo madad karti hain.',
      goal: 'Pehli, niyamit sampark ka ek lakshya banaiye. Kabhi-kabhaar milne se zyada chhota, niyamit sampark madad karta hai: hafte mein do baar kisi dost ko message, har hafte ki koi class, kisi padosi se baatcheet. Niyamit aur chhota, kabhi-kabhaar aur bade se behtar hai.',
      thoughts:
        'Doosri, apne khayaalon par dhyaan dijiye, aur un par sawaal uthaiye. Jab hum akela mehsoos karte hain, to mann humse aisi baatein keh sakta hai jaise “woh mujhse baat nahi karna chahte” ya “meri baat ajeeb lagegi”. Yeh khayaal sach lagte hain par aksar hote nahi. Khud se poochhiye: iska saboot kya hai? Kisi dost ko, jo aisa sochta ho, main kya kahoon?',
      thought: {
        text: 'Kya aisa koi khayaal hai jo kabhi-kabhi aapko sampark karne se rokta hai?',
        choices: ['Haan, aksar', 'Kabhi-kabhi', 'Zyada nahi'],
      },
      skills:
        'Teesri, baatcheet ka ek chhota hunar abhyaas kijiye. Jaise: ek khula sawaal poochhiye (“Aapka hafta kaisa raha?”), dhyaan se suniye aur aage ek sawaal poochhiye, ya apne din ki koi chhoti baat bataiye. Baaki cheezon ki tarah, abhyaas se yeh aasaan hota jaata hai.',
      skill: {
        text: 'Aap kaunsa hunar abhyaas karna chahenge?',
        choices: [
          'Ek sawaal poochhna',
          'Sunkar aage poochhna',
          'Kuch chhota batana',
          'Kuch aur',
        ],
      },
      plan: 'Ab is hafte kisi ek asli vyakti se sampark karne ka plan. Woh kaun hoga, aur kab? Jaise: ravivaar subah apni cousin ko message karke poochhna ki uska hafta kaisa raha.',
      instead:
        'Agar sampark karne se pehle “woh mujhse baat nahi karna chahenge” jaisa khayaal aaye, to aap uski jagah khud se kya kahenge?',
      after:
        '1 se 5 mein, ab aap doosre logon se kitna juda hua mehsoos karte hain? Chahein to ise chhod sakte hain.',
      safety: `${HL.keep('Aapka plan', false)} Chhote, niyamit kadam milkar bada farak laate hain, isliye aap yeh session kabhi bhi phir se kar sakte hain. ${HL.talk} ${HL.unsafe}`,
    },
  },
};

/** The drafts, by script key. */
export const SESSION_TEMPLATE_TRANSLATIONS: Record<string, Drafts> = {
  small_steps: smallSteps,
  you_can_change: youCanChange,
  be_kind: beKind,
  worried_child: worriedChild,
  session_prep: sessionPrep,
  stress_can_help: stressCanHelp,
  values,
  reaching_out: reachingOut,
  loneliness,
};
