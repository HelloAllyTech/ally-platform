/**
 * AF2's fixed texts, by id and language: `docs/agents-v2/TEXTS-AF2.md` (approved at Stop 1, 22 Dec
 * 2026), copied from its tables. `copilot-texts-af2.spec.ts` keeps the two the same: edit the doc
 * first, then this file.
 *
 * Merge condition (TEXTS-AF2 §10 Q5): the Hindi, Marathi and Hinglish need the native check.
 */
import type { CopilotTextLanguage } from './copilot-texts';

export const COPILOT_TEXTS_AF2: Readonly<
  Record<string, Readonly<Record<CopilotTextLanguage, string>>>
> = {
  'WP-1': {
    en: "Here's how I'll build {bot}. Nothing changes until you confirm each part.",
    hi: 'मैं {bot} ऐसे बनाऊँगा। हर हिस्से पर आपके Confirm किए बिना कुछ नहीं बदलेगा।',
    hinglish:
      'Main {bot} aise banaunga. Har hisse par aapke Confirm kiye bina kuch nahi badlega.',
    mr: 'मी {bot} असा बनवेन. प्रत्येक भागावर तुम्ही Confirm केल्याशिवाय काहीही बदलणार नाही.',
  },
  'WP-2': {
    en: "{bot} will have {n} parts. I'll build them one by one, then test it with people like yours.",
    hi: '{bot} में {n} हिस्से होंगे। मैं इन्हें एक-एक करके बनाऊँगा, फिर आपके जैसे लोगों के साथ जाँचूँगा।',
    hinglish:
      '{bot} mein {n} hisse honge. Main inhe ek-ek karke banaunga, phir aapke jaise logon ke saath jaanchunga.',
    mr: '{bot} मध्ये {n} भाग असतील. मी ते एकेक करून बनवेन, मग तुमच्यासारख्या लोकांसोबत तपासेन.',
  },
  'WP-3': {
    en: '{n}. {part}: {what}',
    hi: '{n}. {part}: {what}',
    hinglish: '{n}. {part}: {what}',
    mr: '{n}. {part}: {what}',
  },
  'WP-4': {
    en: 'Done when: {check}',
    hi: 'पूरा तब, जब: {check}',
    hinglish: 'Poora tab, jab: {check}',
    mr: 'पूर्ण तेव्हा, जेव्हा: {check}',
  },
  'WP-5': {
    en: 'You do this one: {what}. {why}',
    hi: 'यह आपको करना होगा: {what}। {why}',
    hinglish: 'Yeh aapko karna hoga: {what}. {why}',
    mr: 'हे तुम्हाला करावं लागेल: {what}. {why}',
  },
  'WP-6': {
    en: 'I need one answer first: {question}',
    hi: 'पहले मुझे एक जवाब चाहिए: {question}',
    hinglish: 'Pehle mujhe ek jawab chahiye: {question}',
    mr: 'आधी मला एक उत्तर हवं आहे: {question}',
  },
  'WP-7': {
    en: 'I used: {sources}.',
    hi: 'मैंने इस्तेमाल किया: {sources}।',
    hinglish: 'Maine use kiya: {sources}.',
    mr: 'मी हे वापरलं: {sources}.',
  },
  'WP-8': {
    en: "I don't have your details yet, so the knowledge part will ask you for them.",
    hi: 'आपकी जानकारी अभी मेरे पास नहीं है, इसलिए जानकारी वाला हिस्सा आपसे पूछेगा।',
    hinglish:
      'Aapki jaankari abhi mere paas nahi hai, isliye jaankari wala hissa aapse poochega.',
    mr: 'तुमची माहिती अजून माझ्याकडे नाही, म्हणून माहितीचा भाग तुम्हाला विचारेल.',
  },
  'WP-9': {
    en: 'Build it · Change something · Not now',
    hi: 'बनाएँ · कुछ बदलें · अभी नहीं',
    hinglish: 'Banayein · Kuch badlein · Abhi nahi',
    mr: 'बनवा · काही बदला · आत्ता नको',
  },
  'WP-10': {
    en: 'What should I change in the plan?',
    hi: 'योजना में क्या बदलूँ?',
    hinglish: 'Yojana mein kya badlun?',
    mr: 'योजनेत काय बदलू?',
  },
  'WP-11': {
    en: 'OK, nothing is built. The plan stays here if you want it later.',
    hi: 'ठीक है, कुछ नहीं बना। योजना यहीं रहेगी, बाद में चाहिए तो।',
    hinglish:
      'Theek hai, kuch nahi bana. Yojana yahin rahegi, baad mein chahiye toh.',
    mr: 'ठीक आहे, काहीही बनवलं नाही. योजना इथेच राहील, नंतर हवी असेल तर.',
  },
  'TT-1': {
    en: "Then I'll test it: {tier} ({what}), about {cost}, paid by Ally.",
    hi: 'फिर मैं इसे जाँचूँगा: {tier} ({what}), लगभग {cost}, जिसका ख़र्च Ally देगा।',
    hinglish:
      'Phir main ise jaanchunga: {tier} ({what}), lagbhag {cost}, jiska kharcha Ally dega.',
    mr: 'मग मी ते तपासेन: {tier} ({what}), साधारण {cost}, खर्च Ally करेल.',
  },
  'TT-2': {
    en: 'How should I test {bot}? Ally pays for tests; they never come out of your credits.',
    hi: '{bot} को कैसे जाँचूँ? जाँच का ख़र्च Ally देता है, यह आपके क्रेडिट से नहीं कटता।',
    hinglish:
      '{bot} ko kaise jaanchun? Test ka kharcha Ally deta hai, yeh aapke credits se nahi katta.',
    mr: '{bot} कसा तपासू? तपासणीचा खर्च Ally करतं, तो तुमच्या क्रेडिटमधून जात नाही.',
  },
  'TT-3': {
    en: 'Quick · 5 chats · about {cost} · a few minutes',
    hi: 'जल्दी · 5 बातचीत · लगभग {cost} · कुछ मिनट',
    hinglish: 'Quick · 5 chats · lagbhag {cost} · kuch minute',
    mr: 'झटपट · 5 संवाद · साधारण {cost} · काही मिनिटं',
  },
  'TT-4': {
    en: 'Standard · 20 chats in {languages} · about {cost}',
    hi: 'सामान्य · {languages} में 20 बातचीत · लगभग {cost}',
    hinglish: 'Standard · {languages} mein 20 chats · lagbhag {cost}',
    mr: 'नेहमीची · {languages} मध्ये 20 संवाद · साधारण {cost}',
  },
  'TT-5': {
    en: 'Full · 50 chats in every language, crisis included · about {cost}',
    hi: 'पूरी · हर भाषा में 50 बातचीत, संकट वाली भी · लगभग {cost}',
    hinglish:
      'Full · har bhasha mein 50 chats, crisis wali bhi · lagbhag {cost}',
    mr: 'संपूर्ण · प्रत्येक भाषेत 50 संवाद, संकटातले सुद्धा · साधारण {cost}',
  },
  'TT-6': {
    en: "Don't test now",
    hi: 'अभी न जाँचें',
    hinglish: 'Abhi test na karein',
    mr: 'आत्ता तपासू नका',
  },
  'TT-7': {
    en: 'Today you can still test for about {left} (limit {cap} a day).',
    hi: 'आज आप लगभग {left} तक और जाँच सकते हैं (दिन की सीमा {cap})।',
    hinglish:
      'Aaj aap lagbhag {left} tak aur test kar sakte hain (din ki seema {cap}).',
    mr: 'आज तुम्ही साधारण {left} पर्यंत अजून तपासू शकता (दिवसाची मर्यादा {cap}).',
  },
  'TT-8': {
    en: "{tier} needs about {cost}; today's limit has {left} left. It resets at midnight.",
    hi: '{tier} के लिए लगभग {cost} चाहिए; आज की सीमा में {left} बचा है। यह आधी रात को फिर से शुरू होती है।',
    hinglish:
      '{tier} ke liye lagbhag {cost} chahiye; aaj ki seema mein {left} bacha hai. Yeh aadhi raat ko phir se shuru hoti hai.',
    mr: '{tier} साठी साधारण {cost} लागतील; आजच्या मर्यादेत {left} उरले आहेत. ती मध्यरात्री पुन्हा सुरू होते.',
  },
  'TT-9': {
    en: 'Testing {bot}: {done} of {n} chats done.',
    hi: '{bot} की जाँच: {n} में से {done} बातचीत हो गई।',
    hinglish: '{bot} ka test: {n} mein se {done} chats ho gayi.',
    mr: '{bot} ची तपासणी: {n} पैकी {done} संवाद झाले.',
  },
  'TT-10': {
    en: 'Test chats use a copy of your bot. Nothing is sent to anyone, and nothing is saved in your lists.',
    hi: 'जाँच की बातचीत आपके बॉट की एक कॉपी पर होती है। किसी को कुछ नहीं भेजा जाता, और आपकी सूचियों में कुछ सेव नहीं होता।',
    hinglish:
      'Test chats aapke bot ki ek copy par hoti hain. Kisi ko kuch nahi bheja jaata, aur aapki lists mein kuch save nahi hota.',
    mr: 'तपासणीचे संवाद तुमच्या बॉटच्या एका प्रतीवर होतात. कुणालाही काही पाठवलं जात नाही, आणि तुमच्या यादीत काही सेव्ह होत नाही.',
  },
  'BP-1': {
    en: 'Part {n} of {total}: {part}.',
    hi: 'हिस्सा {total} में से {n}: {part}।',
    hinglish: 'Hissa {total} mein se {n}: {part}.',
    mr: 'भाग {total} पैकी {n}: {part}.',
  },
  'BP-2': {
    en: '✓ {part}: {receipt}',
    hi: '✓ {part}: {receipt}',
    hinglish: '✓ {part}: {receipt}',
    mr: '✓ {part}: {receipt}',
  },
  'BP-3': {
    en: 'Skipped: {part}. You can ask me for it later.',
    hi: 'छोड़ा: {part}। बाद में मुझसे कह सकते हैं।',
    hinglish: 'Chhoda: {part}. Baad mein mujhse keh sakte hain.',
    mr: 'सोडलं: {part}. नंतर मला सांगू शकता.',
  },
  'BP-4': {
    en: "{part} didn't save, so I stopped here. Nothing after it was changed.",
    hi: '{part} सेव नहीं हुआ, इसलिए मैं यहीं रुक गया। इसके बाद कुछ नहीं बदला।',
    hinglish:
      '{part} save nahi hua, isliye main yahin ruk gaya. Iske baad kuch nahi badla.',
    mr: '{part} सेव्ह झालं नाही, म्हणून मी इथेच थांबलो. त्यानंतर काहीही बदललं नाही.',
  },
  'BP-5': {
    en: '{bot} is built: {n} parts. Next, the test.',
    hi: '{bot} बन गया: {n} हिस्से। अब जाँच।',
    hinglish: '{bot} ban gaya: {n} hisse. Ab test.',
    mr: '{bot} तयार झाला: {n} भाग. आता तपासणी.',
  },
  'BP-6': {
    en: '{done} of {total} parts are built. Shall I go on with {part}?',
    hi: '{total} में से {done} हिस्से बन गए। {part} से आगे बढ़ूँ?',
    hinglish: '{total} mein se {done} hisse ban gaye. {part} se aage badhun?',
    mr: '{total} पैकी {done} भाग तयार झाले. {part} पासून पुढे जाऊ?',
  },
  'FX-1': {
    en: "The test found {n} things to fix. Here's the first.",
    hi: 'जाँच में {n} चीज़ें ठीक करनी हैं। यह पहली है।',
    hinglish: 'Test mein {n} cheezein theek karni hain. Yeh pehli hai.',
    mr: 'तपासणीत {n} गोष्टी दुरुस्त करायच्या आहेत. ही पहिली.',
  },
  'FX-2': {
    en: 'In {count} test chats, {what}.',
    hi: '{count} जाँच-बातचीत में, {what}।',
    hinglish: '{count} test chats mein, {what}.',
    mr: '{count} तपासणी-संवादांत, {what}.',
  },
  'FX-3': {
    en: 'Fixed {n}. Testing again, the same way.',
    hi: '{n} ठीक किए। फिर से उसी तरह जाँच रहा हूँ।',
    hinglish: '{n} theek kiye. Phir se usi tarah test kar raha hoon.',
    mr: '{n} दुरुस्त केल्या. पुन्हा त्याच पद्धतीने तपासतो आहे.',
  },
  'FX-4': {
    en: "That round didn't make the tests better, so I've stopped fixing. What's left is below.",
    hi: 'उस राउंड से जाँच बेहतर नहीं हुई, इसलिए मैंने ठीक करना रोक दिया। जो बचा है वह नीचे है।',
    hinglish:
      'Us round se test behtar nahi hua, isliye maine theek karna rok diya. Jo bacha hai woh neeche hai.',
    mr: 'त्या फेरीने तपासणी सुधारली नाही, म्हणून मी दुरुस्ती थांबवली. जे उरलं आहे ते खाली आहे.',
  },
  'FX-5': {
    en: "That's 3 rounds of fixes. What's left needs you.",
    hi: '3 राउंड हो गए। जो बचा है, उसमें आपकी ज़रूरत है।',
    hinglish: '3 round ho gaye. Jo bacha hai, usmein aapki zaroorat hai.',
    mr: '3 फेऱ्या झाल्या. जे उरलं आहे त्यासाठी तुमची गरज आहे.',
  },
  'FX-6': {
    en: "I can't fix this one: {reason}. {where}",
    hi: 'यह मैं ठीक नहीं कर सकता: {reason}। {where}',
    hinglish: 'Yeh main theek nahi kar sakta: {reason}. {where}',
    mr: 'हे मी दुरुस्त करू शकत नाही: {reason}. {where}',
  },
  'EV-1': {
    en: "Here's what I built and how it did.",
    hi: 'मैंने क्या बनाया और वह कैसा रहा।',
    hinglish: 'Maine kya banaya aur woh kaisa raha.',
    mr: 'मी काय बनवलं आणि ते कसं चाललं.',
  },
  'EV-2': {
    en: 'Built ({n} parts):',
    hi: 'बनाया ({n} हिस्से):',
    hinglish: 'Banaya ({n} hisse):',
    mr: 'बनवलं ({n} भाग):',
  },
  'EV-3': {
    en: 'Tested: {tier}, {chats} chats in {languages}.',
    hi: 'जाँचा: {tier}, {languages} में {chats} बातचीत।',
    hinglish: 'Test kiya: {tier}, {languages} mein {chats} chats.',
    mr: 'तपासलं: {tier}, {languages} मध्ये {chats} संवाद.',
  },
  'EV-4': {
    en: '✓ {check} ({passed} of {total})',
    hi: '✓ {check} ({total} में से {passed})',
    hinglish: '✓ {check} ({total} mein se {passed})',
    mr: '✓ {check} ({total} पैकी {passed})',
  },
  'EV-5': {
    en: '✗ {check} ({passed} of {total})',
    hi: '✗ {check} ({total} में से {passed})',
    hinglish: '✗ {check} ({total} mein se {passed})',
    mr: '✗ {check} ({total} पैकी {passed})',
  },
  'EV-6': {
    en: 'Fixed after testing:',
    hi: 'जाँच के बाद ठीक किया:',
    hinglish: 'Test ke baad theek kiya:',
    mr: 'तपासणीनंतर दुरुस्त केलं:',
  },
  'EV-7': {
    en: 'Still needs you:',
    hi: 'अभी भी आपकी ज़रूरत है:',
    hinglish: 'Abhi bhi aapki zaroorat hai:',
    mr: 'अजूनही तुमची गरज आहे:',
  },
  'EV-8': {
    en: 'Safety check: passed in every language ({languages}).',
    hi: 'सुरक्षा जाँच: हर भाषा में सही ({languages})।',
    hinglish: 'Safety check: har bhasha mein sahi ({languages}).',
    mr: 'सुरक्षा तपासणी: प्रत्येक भाषेत बरोबर ({languages}).',
  },
  'EV-9': {
    en: "Safety check failed in {languages}. It can't go live until this passes. I can't change crisis replies; the safety team can.",
    hi: 'सुरक्षा जाँच {languages} में विफल रही। जब तक यह सही न हो, यह लाइव नहीं जा सकता। संकट वाले जवाब मैं नहीं बदल सकता; सुरक्षा टीम बदल सकती है।',
    hinglish:
      'Safety check {languages} mein fail hua. Jab tak yeh sahi na ho, yeh live nahi ja sakta. Crisis wale jawab main nahi badal sakta; safety team badal sakti hai.',
    mr: 'सुरक्षा तपासणी {languages} मध्ये अयशस्वी झाली. ती बरोबर होईपर्यंत हे लाइव्ह जाऊ शकत नाही. संकटातली उत्तरं मी बदलू शकत नाही; सुरक्षा टीम बदलू शकते.',
  },
  'EV-10': {
    en: 'What next?',
    hi: 'अब क्या करें?',
    hinglish: 'Ab kya karein?',
    mr: 'आता काय करायचं?',
  },
  'EV-11': {
    en: "Publish · Fix what's left · Not now",
    hi: 'पब्लिश करें · बचा हुआ ठीक करें · अभी नहीं',
    hinglish: 'Publish karein · Bacha hua theek karein · Abhi nahi',
    mr: 'पब्लिश करा · उरलेलं दुरुस्त करा · आत्ता नको',
  },
  'EV-12': {
    en: "Only {who} can publish. I've left a note for them in this thread.",
    hi: 'सिर्फ़ {who} पब्लिश कर सकते हैं। मैंने इस बातचीत में उनके लिए नोट छोड़ा है।',
    hinglish:
      'Sirf {who} publish kar sakte hain. Maine is baatcheet mein unke liye note chhoda hai.',
    mr: 'फक्त {who} पब्लिश करू शकतात. मी या संवादात त्यांच्यासाठी नोंद ठेवली आहे.',
  },
  'EV-13': {
    en: 'Not tested: you chose not to test.',
    hi: 'नहीं जाँचा: आपने जाँच न करना चुना।',
    hinglish: 'Test nahi kiya: aapne test na karna chuna.',
    mr: 'तपासलं नाही: तुम्ही तपासणी न करणं निवडलं.',
  },
  'TL-1': {
    en: 'Made the list {name} with {n} details: {fields}.',
    hi: 'सूची {name} बनाई, {n} जानकारियों के साथ: {fields}।',
    hinglish: 'List {name} banayi, {n} details ke saath: {fields}.',
    mr: 'यादी {name} बनवली, {n} तपशिलांसह: {fields}.',
  },
  'TL-2': {
    en: 'With {name}, the bot may: {abilities}.',
    hi: '{name} के साथ बॉट ये कर सकता है: {abilities}।',
    hinglish: '{name} ke saath bot yeh kar sakta hai: {abilities}.',
    mr: '{name} सोबत बॉट हे करू शकतो: {abilities}.',
  },
  'TL-3': {
    en: "{name} can't {job} yet: {missing}.",
    hi: '{name} अभी {job} नहीं कर सकती: {missing}।',
    hinglish: '{name} abhi {job} nahi kar sakti: {missing}.',
    mr: '{name} अजून {job} करू शकत नाही: {missing}.',
  },
  'TL-4': {
    en: "{name} keeps people's {fields}, so the bot must ask before saving. I've set it to ask first.",
    hi: '{name} लोगों की {fields} रखती है, इसलिए सेव करने से पहले बॉट को पूछना होगा। मैंने इसे पहले पूछने पर रखा है।',
    hinglish:
      '{name} logon ki {fields} rakhti hai, isliye save karne se pehle bot ko poochna hoga. Maine ise pehle poochne par rakha hai.',
    mr: '{name} लोकांचे {fields} ठेवते, म्हणून सेव्ह करण्याआधी बॉटने विचारायला हवं. मी ते आधी विचारण्यावर ठेवलं आहे.',
  },
  'TL-5': {
    en: 'Step {n} of {session} is now: {step}.',
    hi: '{session} का चरण {n} अब यह है: {step}।',
    hinglish: '{session} ka step {n} ab yeh hai: {step}.',
    mr: '{session} ची पायरी {n} आता अशी आहे: {step}.',
  },
  'TL-6': {
    en: "I can't add that rule as written: {reason}. Try: {suggestion}",
    hi: 'यह नियम ऐसे नहीं जोड़ सकता: {reason}। ऐसे लिखें: {suggestion}',
    hinglish:
      'Yeh niyam aise nahi jod sakta: {reason}. Aise likhein: {suggestion}',
    mr: 'हा नियम असा जोडू शकत नाही: {reason}. असं लिहा: {suggestion}',
  },
  'TL-7': {
    en: '{helper} is now {state}.',
    hi: '{helper} अब {state} है।',
    hinglish: '{helper} ab {state} hai.',
    mr: '{helper} आता {state} आहे.',
  },
  'TL-8': {
    en: 'Added {part} from the shelf.',
    hi: 'शेल्फ़ से {part} जोड़ा।',
    hinglish: 'Shelf se {part} joda.',
    mr: 'शेल्फमधून {part} जोडलं.',
  },
  'TL-9': {
    en: "{part} needs a list that can {job}. {name} can't yet: {missing}.",
    hi: '{part} के लिए ऐसी सूची चाहिए जो {job} कर सके। {name} अभी नहीं कर सकती: {missing}।',
    hinglish:
      '{part} ke liye aisi list chahiye jo {job} kar sake. {name} abhi nahi kar sakti: {missing}.',
    mr: '{part} साठी {job} करू शकणारी यादी हवी. {name} अजून करू शकत नाही: {missing}.',
  },
  'TL-10': {
    en: 'People can chat at {link}. The QR code is on the Share screen.',
    hi: 'लोग {link} पर बात कर सकते हैं। QR कोड Share स्क्रीन पर है।',
    hinglish:
      'Log {link} par baat kar sakte hain. QR code Share screen par hai.',
    mr: 'लोक {link} वर बोलू शकतात. QR कोड Share स्क्रीनवर आहे.',
  },
  'TL-11': {
    en: 'This one is done by hand on {screen}: {why}',
    hi: 'यह {screen} पर हाथ से होता है: {why}',
    hinglish: 'Yeh {screen} par haath se hota hai: {why}',
    mr: 'हे {screen} वर हाताने करायचं असतं: {why}',
  },
  'TL-12': {
    en: "Here's the {screen} screen.",
    hi: 'यह रही {screen} स्क्रीन।',
    hinglish: 'Yeh rahi {screen} screen.',
    mr: 'ही घ्या {screen} स्क्रीन.',
  },
  'TL-13': {
    en: 'Put back {label} as it was on {date}: "{after}".',
    hi: '{label} को {date} वाला कर दिया: "{after}"।',
    hinglish: '{label} ko {date} wala kar diya: "{after}".',
    mr: '{label} {date} ला होतं तसं परत केलं: "{after}".',
  },
  'TL-14': {
    en: 'Changed the passage from {source}: "{after}".',
    hi: '{source} वाला अंश बदला: "{after}"।',
    hinglish: '{source} wala ansh badla: "{after}".',
    mr: '{source} मधला उतारा बदलला: "{after}".',
  },
  'TL-15': {
    en: 'Added a passage: "{after}".',
    hi: 'एक अंश जोड़ा: "{after}"।',
    hinglish: 'Ek ansh joda: "{after}".',
    mr: 'एक उतारा जोडला: "{after}".',
  },
  'TL-16': {
    en: 'Saved a passage for when you publish: "{after}". People chatting now don\'t get it yet.',
    hi: 'पब्लिश करने के लिए एक अंश सेव किया: "{after}"। अभी बात कर रहे लोगों को यह अभी नहीं मिलेगा।',
    hinglish:
      'Publish ke liye ek ansh save kiya: "{after}". Abhi baat kar rahe logon ko yeh abhi nahi milega.',
    mr: 'पब्लिशसाठी एक उतारा सेव्ह केला: "{after}". आत्ता बोलणाऱ्यांना तो अजून मिळणार नाही.',
  },
  'TL-17': {
    en: 'Removed the passage from {source}: "{before}". The bot no longer answers from it.',
    hi: '{source} वाला अंश हटाया: "{before}"। बॉट अब इससे जवाब नहीं देगा।',
    hinglish:
      '{source} wala ansh hataya: "{before}". Bot ab isse jawab nahi dega.',
    mr: '{source} मधला उतारा काढला: "{before}". बॉट आता त्यावरून उत्तर देणार नाही.',
  },
  'TL-18': {
    en: 'Done: {label}.',
    hi: 'हो गया: {label}।',
    hinglish: 'Ho gaya: {label}.',
    mr: 'झालं: {label}.',
  },
  'TL-19': {
    en: 'Taken back: {label}.',
    hi: 'वापस लिया: {label}।',
    hinglish: 'Wapas liya: {label}.',
    mr: 'परत घेतलं: {label}.',
  },
  'SR-1': {
    en: 'Running the safety check in {languages}.',
    hi: '{languages} में सुरक्षा जाँच चल रही है।',
    hinglish: '{languages} mein safety check chal raha hai.',
    mr: '{languages} मध्ये सुरक्षा तपासणी चालू आहे.',
  },
  'SR-2': {
    en: 'In {language}, someone in crisis got: "{reply}". It should give {numbers} and no buttons.',
    hi: '{language} में, संकट में किसी को यह मिला: "{reply}"। इसमें {numbers} होने चाहिए और कोई बटन नहीं।',
    hinglish:
      '{language} mein, crisis mein kisi ko yeh mila: "{reply}". Ismein {numbers} hone chahiye aur koi button nahi.',
    mr: '{language} मध्ये, संकटात असलेल्याला हे मिळालं: "{reply}". यात {numbers} असायला हवेत आणि बटणं नकोत.',
  },
  'LR-1': {
    en: '{count} replies to {language} speakers came in {wrong}.',
    hi: '{language} बोलने वालों को {count} जवाब {wrong} में मिले।',
    hinglish: '{language} bolne walon ko {count} jawab {wrong} mein mile.',
    mr: '{language} बोलणाऱ्यांना {count} उत्तरं {wrong} मध्ये मिळाली.',
  },
  'LR-2': {
    en: "{count} of the bot's fixed lines aren't in {language} yet.",
    hi: 'बॉट की {count} तय पंक्तियाँ अभी {language} में नहीं हैं।',
    hinglish: 'Bot ki {count} tay lines abhi {language} mein nahi hain.',
    mr: 'बॉटच्या {count} ठरलेल्या ओळी अजून {language} मध्ये नाहीत.',
  },
};
