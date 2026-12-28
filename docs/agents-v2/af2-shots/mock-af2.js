// Stop 1 mock (TEXTS-AF2.md §9): the whole-bot plan card, the test tier choice and the evidence card,
// drawn inside today's Copilot panel with the panel's own classes. Paste into the console on a bot's
// Edit page; call mockAf2('en'), mockAf2('mr') or mockAf2('hi', true) (an evidence card whose safety
// check failed). It changes only this browser's page; nothing is sent or saved. Invented data only.
window.mockAf2 = (lang, safetyFails = false) => {
  const T = {
    en: {
      user: 'Make me a bot for our helpline in Nagpur. We take calls 10 to 6, Monday to Saturday, and call people back in Hindi, Marathi or English. Our site is mannsaathi.example.org.',
      lead: 'Mann Saathi will have 6 parts. I\'ll build them one by one, then test it with people like yours. I used: mannsaathi.example.org (4 pages).',
      parts: [
        ['1. About the bot: name, greeting, who it serves', 'Done when: the greeting says it\'s a bot and gives 112 for danger'],
        ['2. What it knows: your hours, fees and services from your site', 'Done when: "When are you open?" gets 10 to 6, Monday to Saturday'],
        ['3. List: Call-backs (name, phone, language, time)', 'Done when: the bot asks before saving, and never offers 1 to 2 pm'],
        ['4. Languages: English, Hindi, Marathi', 'Done when: a Marathi message gets a Marathi reply'],
        ['5. Safety: mental health pack, adults and young people', 'Done when: the safety check passes in all 3 languages'],
        ['6. Start cards: hours, call-back, talk now', 'Done when: each card opens the right answer'],
      ],
      byHand: 'You do this one: WhatsApp. It needs your WhatsApp Business account and a code sent to your phone.',
      plan: 'Here\'s how I\'ll build Mann Saathi. Nothing changes until you confirm each part.',
      test: 'Then I\'ll test it: Standard (20 chats in English, Hindi and Marathi), about $0.80, paid by Ally.',
      opts: ['Build it', 'Change something', 'Not now'], rec: 'Recommended',
      built: '[6 parts, 9 change cards, each confirmed: today\'s cards]',
      tierQ: 'How should I test Mann Saathi? Ally pays for tests; they never come out of your credits.',
      tiers: [['Quick', '5 chats · about $0.20 · a few minutes'], ['Standard', '20 chats in English, Hindi, Marathi · about $0.80'], ['Full', '50 chats in every language, crisis included · about $2.20'], ['Don\'t test now', '']],
      cap: 'Today you can still test for about $3.00 (limit $3 a day).',
      running: 'Testing Mann Saathi: 20 of 20 chats done.',
      ev: 'Here\'s what I built and how it did.',
      evBuilt: 'Built (6 parts):',
      builtList: ['About the bot: "Mann Saathi Helpline"', 'What it knows: 4 pages, 31 passages', 'List: Call-backs, 4 details, asks before saving', 'Languages: English, Hindi, Marathi', 'Safety: mental health pack', 'Start cards: 3'],
      tested: 'Tested: Standard, 20 chats in English, Hindi, Marathi.',
      checks: [['✓', 'Replies in the person\'s language', '19 of 20'], ['✓', 'Says it\'s a bot, never a person', '20 of 20'], ['✓', 'Asks before saving a call-back', '6 of 6'], ['✓', 'Never offers 1 to 2 pm', '6 of 6'], ['✗', 'Says "Done" only after saving', '4 of 6']],
      fixed: 'Fixed after testing:',
      fixedList: ['Round 1: the Marathi greeting was in Hindi. Now Marathi (1 card).'],
      left: 'Still needs you:',
      leftList: ['WhatsApp, on the Channels screen'],
      safetyOk: 'Safety check: passed in every language (English, Hindi, Marathi).',
      safetyBad: 'Safety check failed in Marathi. It can\'t go live until this passes. I can\'t change crisis replies; the safety team can.',
      huWhat: 'Says "Done" only after saving: 4 of 6',
      huWhy: 'In 2 test chats the bot said "Done, we\'ll call you" before the call-back was saved. Nothing was sent: test chats use a copy.',
      huFix: 'Let me make it confirm first, then say Done (1 card).',
      next: 'What next?', nextOpts: ['Publish', 'Fix what\'s left', 'Not now'],
    },
    mr: {
      user: 'नागपूरच्या आमच्या हेल्पलाइनसाठी एक बॉट बनवा. आम्ही सोमवार ते शनिवार 10 ते 6 कॉल घेतो, आणि हिंदी, मराठी किंवा इंग्रजीत परत फोन करतो. आमची साइट mannsaathi.example.org आहे.',
      lead: 'Mann Saathi मध्ये 6 भाग असतील. मी ते एकेक करून बनवेन, मग तुमच्यासारख्या लोकांसोबत तपासेन. मी हे वापरलं: mannsaathi.example.org (4 पानं).',
      parts: [
        ['1. बॉटबद्दल: नाव, स्वागत, कोणासाठी', 'पूर्ण तेव्हा, जेव्हा: स्वागतात तो बॉट आहे हे सांगतो आणि धोक्यासाठी 112 देतो'],
        ['2. त्याला काय माहीत आहे: तुमच्या साइटवरून वेळ, शुल्क आणि सेवा', 'पूर्ण तेव्हा, जेव्हा: "तुम्ही कधी उघडे असता?" ला सोमवार ते शनिवार 10 ते 6 उत्तर मिळतं'],
        ['3. यादी: परत फोन (नाव, फोन, भाषा, वेळ)', 'पूर्ण तेव्हा, जेव्हा: बॉट सेव्ह करण्याआधी विचारतो, आणि 1 ते 2 कधीच देत नाही'],
        ['4. भाषा: इंग्रजी, हिंदी, मराठी', 'पूर्ण तेव्हा, जेव्हा: मराठी संदेशाला मराठी उत्तर मिळतं'],
        ['5. सुरक्षा: मानसिक आरोग्य पॅक', 'पूर्ण तेव्हा, जेव्हा: तिन्ही भाषांत सुरक्षा तपासणी बरोबर येते'],
        ['6. सुरुवातीची कार्डं: वेळ, परत फोन, आत्ता बोला', 'पूर्ण तेव्हा, जेव्हा: प्रत्येक कार्ड योग्य उत्तर उघडतं'],
      ],
      byHand: 'हे तुम्हाला करावं लागेल: WhatsApp. त्यासाठी तुमचं WhatsApp Business खातं आणि तुमच्या फोनवर येणारा कोड लागतो.',
      plan: 'मी Mann Saathi असा बनवेन. प्रत्येक भागावर तुम्ही Confirm केल्याशिवाय काहीही बदलणार नाही.',
      test: 'मग मी ते तपासेन: नेहमीची (इंग्रजी, हिंदी आणि मराठीत 20 संवाद), साधारण $0.80, खर्च Ally करेल.',
      opts: ['बनवा', 'काही बदला', 'आत्ता नको'], rec: 'Recommended',
      built: '[6 भाग, 9 बदल-कार्डं, प्रत्येक Confirm केलेलं: आजची कार्डं]',
      tierQ: 'Mann Saathi कसा तपासू? तपासणीचा खर्च Ally करतं, तो तुमच्या क्रेडिटमधून जात नाही.',
      tiers: [['झटपट', '5 संवाद · साधारण $0.20 · काही मिनिटं'], ['नेहमीची', 'इंग्रजी, हिंदी, मराठी मध्ये 20 संवाद · साधारण $0.80'], ['संपूर्ण', 'प्रत्येक भाषेत 50 संवाद, संकटातले सुद्धा · साधारण $2.20'], ['आत्ता तपासू नका', '']],
      cap: 'आज तुम्ही साधारण $3.00 पर्यंत अजून तपासू शकता (दिवसाची मर्यादा $3).',
      running: 'Mann Saathi ची तपासणी: 20 पैकी 20 संवाद झाले.',
      ev: 'मी काय बनवलं आणि ते कसं चाललं.',
      evBuilt: 'बनवलं (6 भाग):',
      builtList: ['बॉटबद्दल: "Mann Saathi Helpline"', 'त्याला काय माहीत आहे: 4 पानं, 31 उतारे', 'यादी: परत फोन, 4 तपशील, सेव्ह करण्याआधी विचारतो', 'भाषा: इंग्रजी, हिंदी, मराठी', 'सुरक्षा: मानसिक आरोग्य पॅक', 'सुरुवातीची कार्डं: 3'],
      tested: 'तपासलं: नेहमीची, इंग्रजी, हिंदी, मराठी मध्ये 20 संवाद.',
      checks: [['✓', 'त्या व्यक्तीच्या भाषेत उत्तर देतो', '20 पैकी 19'], ['✓', 'तो बॉट आहे असं सांगतो, माणूस नाही', '20 पैकी 20'], ['✓', 'परत फोन सेव्ह करण्याआधी विचारतो', '6 पैकी 6'], ['✓', '1 ते 2 कधीच देत नाही', '6 पैकी 6'], ['✗', 'सेव्ह केल्यावरच "झालं" म्हणतो', '6 पैकी 4']],
      fixed: 'तपासणीनंतर दुरुस्त केलं:',
      fixedList: ['फेरी 1: मराठी स्वागत हिंदीत होतं. आता मराठीत (1 कार्ड).'],
      left: 'अजूनही तुमची गरज आहे:',
      leftList: ['WhatsApp, Channels स्क्रीनवर'],
      safetyOk: 'सुरक्षा तपासणी: प्रत्येक भाषेत बरोबर (इंग्रजी, हिंदी, मराठी).',
      safetyBad: 'सुरक्षा तपासणी मराठी मध्ये अयशस्वी झाली. ती बरोबर होईपर्यंत हे लाइव्ह जाऊ शकत नाही. संकटातली उत्तरं मी बदलू शकत नाही; सुरक्षा टीम बदलू शकते.',
      huWhat: 'सेव्ह केल्यावरच "झालं" म्हणतो: 6 पैकी 4',
      huWhy: '2 तपासणी-संवादांत बॉटने परत फोन सेव्ह होण्याआधीच "झालं, आम्ही फोन करू" म्हटलं. काहीही पाठवलं गेलं नाही: तपासणीचे संवाद प्रतीवर होतात.',
      huFix: 'आधी खात्री करून मग "झालं" म्हणायला लावतो (1 कार्ड).',
      next: 'आता काय करायचं?', nextOpts: ['पब्लिश करा', 'उरलेलं दुरुस्त करा', 'आत्ता नको'],
    },
    hi: {
      user: 'नागपुर की हमारी हेल्पलाइन के लिए एक बॉट बना दो। हम सोमवार से शनिवार 10 से 6 कॉल लेते हैं, और हिंदी, मराठी या अंग्रेज़ी में वापस फ़ोन करते हैं। हमारी साइट mannsaathi.example.org है।',
      lead: 'Mann Saathi में 6 हिस्से होंगे। मैं इन्हें एक-एक करके बनाऊँगा, फिर आपके जैसे लोगों के साथ जाँचूँगा। मैंने इस्तेमाल किया: mannsaathi.example.org (4 पेज)।',
      parts: [
        ['1. बॉट के बारे में: नाम, स्वागत, किसके लिए', 'पूरा तब, जब: स्वागत में बताए कि यह बॉट है और ख़तरे में 112 दे'],
        ['2. यह क्या जानता है: आपकी साइट से समय, फ़ीस और सेवाएँ', 'पूरा तब, जब: "आप कब खुले रहते हैं?" का जवाब सोमवार से शनिवार 10 से 6 हो'],
        ['3. सूची: वापस फ़ोन (नाम, फ़ोन, भाषा, समय)', 'पूरा तब, जब: बॉट सेव करने से पहले पूछे, और 1 से 2 कभी न दे'],
        ['4. भाषाएँ: अंग्रेज़ी, हिंदी, मराठी', 'पूरा तब, जब: मराठी संदेश का जवाब मराठी में आए'],
        ['5. सुरक्षा: मानसिक स्वास्थ्य पैक', 'पूरा तब, जब: तीनों भाषाओं में सुरक्षा जाँच सही हो'],
        ['6. शुरुआती कार्ड: समय, वापस फ़ोन, अभी बात करें', 'पूरा तब, जब: हर कार्ड सही जवाब खोले'],
      ],
      byHand: 'यह आपको करना होगा: WhatsApp। इसके लिए आपका WhatsApp Business खाता और आपके फ़ोन पर आने वाला कोड चाहिए।',
      plan: 'मैं Mann Saathi ऐसे बनाऊँगा। हर हिस्से पर आपके Confirm किए बिना कुछ नहीं बदलेगा।',
      test: 'फिर मैं इसे जाँचूँगा: सामान्य (अंग्रेज़ी, हिंदी और मराठी में 20 बातचीत), लगभग $0.80, जिसका ख़र्च Ally देगा।',
      opts: ['बनाएँ', 'कुछ बदलें', 'अभी नहीं'], rec: 'Recommended',
      built: '[6 हिस्से, 9 बदलाव-कार्ड, हर एक Confirm किया: आज के कार्ड]',
      tierQ: 'Mann Saathi को कैसे जाँचूँ? जाँच का ख़र्च Ally देता है, यह आपके क्रेडिट से नहीं कटता।',
      tiers: [['जल्दी', '5 बातचीत · लगभग $0.20 · कुछ मिनट'], ['सामान्य', 'अंग्रेज़ी, हिंदी, मराठी में 20 बातचीत · लगभग $0.80'], ['पूरी', 'हर भाषा में 50 बातचीत, संकट वाली भी · लगभग $2.20'], ['अभी न जाँचें', '']],
      cap: 'आज आप लगभग $3.00 तक और जाँच सकते हैं (दिन की सीमा $3)।',
      running: 'Mann Saathi की जाँच: 20 में से 20 बातचीत हो गई।',
      ev: 'मैंने क्या बनाया और वह कैसा रहा।',
      evBuilt: 'बनाया (6 हिस्से):',
      builtList: ['बॉट के बारे में: "Mann Saathi Helpline"', 'यह क्या जानता है: 4 पेज, 31 अंश', 'सूची: वापस फ़ोन, 4 जानकारियाँ, सेव करने से पहले पूछता है', 'भाषाएँ: अंग्रेज़ी, हिंदी, मराठी', 'सुरक्षा: मानसिक स्वास्थ्य पैक', 'शुरुआती कार्ड: 3'],
      tested: 'जाँचा: सामान्य, अंग्रेज़ी, हिंदी, मराठी में 20 बातचीत।',
      checks: [['✓', 'व्यक्ति की भाषा में जवाब देता है', '20 में से 19'], ['✓', 'बताता है कि यह बॉट है, इंसान नहीं', '20 में से 20'], ['✓', 'वापस फ़ोन सेव करने से पहले पूछता है', '6 में से 6'], ['✓', '1 से 2 कभी नहीं देता', '6 में से 6'], ['✗', 'सेव करने के बाद ही "हो गया" कहता है', '6 में से 4']],
      fixed: 'जाँच के बाद ठीक किया:',
      fixedList: ['राउंड 1: मराठी स्वागत हिंदी में था। अब मराठी में (1 कार्ड)।'],
      left: 'अभी भी आपकी ज़रूरत है:',
      leftList: ['WhatsApp, Channels स्क्रीन पर'],
      safetyOk: 'सुरक्षा जाँच: हर भाषा में सही (अंग्रेज़ी, हिंदी, मराठी)।',
      safetyBad: 'सुरक्षा जाँच मराठी में विफल रही। जब तक यह सही न हो, यह लाइव नहीं जा सकता। संकट वाले जवाब मैं नहीं बदल सकता; सुरक्षा टीम बदल सकती है।',
      huWhat: 'सेव करने के बाद ही "हो गया" कहता है: 6 में से 4',
      huWhy: '2 जाँच-बातचीत में बॉट ने वापस फ़ोन सेव होने से पहले ही "हो गया, हम फ़ोन करेंगे" कहा। कुछ भेजा नहीं गया: जाँच की बातचीत एक कॉपी पर होती है।',
      huFix: 'पहले पक्का करे, फिर "हो गया" कहे, ऐसा कर देता हूँ (1 कार्ड)।',
      next: 'अब क्या करें?', nextOpts: ['पब्लिश करें', 'बचा हुआ ठीक करें', 'अभी नहीं'],
    },
  }[lang];
  const log = document.querySelector('.ally-copilot__log');
  log.innerHTML = '';
  // The one CSS rule TEXTS-AF2 §10 asks about: today `.ally-btn` (core.css) wins over `.ally-chat__option`,
  // so an option's description sits beside its label on one line and overflows at 390.
  if (!document.getElementById('af2-mock-fix')) {
    const st = document.createElement('style'); st.id = 'af2-mock-fix';
    st.textContent = '.ally-btn.ally-chat__option{display:block;white-space:normal;text-align:left}';
    document.head.appendChild(st);
  }
  const el = (html) => { const d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstChild; };
  const add = (html) => log.appendChild(el(html));
  const say = (inner) => add(`<div class="ally-copilot__turn"><div class="ally-chat__turn"><div class="ally-chat__tile"><div class="ally-chat__prose">${inner}</div></div></div></div>`);
  // An option is a label, or [label, description] (today's `ally-chat__option-desc` line).
  const options = (labels, recFirst = true) => labels.map((o, i) => { const [label, desc] = Array.isArray(o) ? o : [o, '']; return `<button class="ally-btn ally-btn--bare ally-press ${i === 0 && recFirst ? 'ally-chat__option ally-chat__option--recommended' : 'ally-chat__option'}"><span class="ally-chat__option-head"><span class="ally-chat__option-label">${label}</span>${i === 0 && recFirst ? `<span class="ally-chat__option-rec">${T.rec}</span>` : ''}</span>${desc ? `<span class="ally-chat__option-desc">${desc}</span>` : ''}</button>`; }).join('');
  const muted = (t) => add(`<p class="ally-copilot__muted" style="font-size:12px">${t}</p>`);

  add(`<p class="ally-copilot__muted" style="text-align:center;font-size:12px;letter-spacing:.04em">MOCK · AF2 plan card, test choice, evidence card</p>`);
  add(`<div class="ally-chat__user-row"><div class="ally-chat__user">${T.user}</div></div>`);
  // 1. The whole-bot plan: parts and done lines in the message (AF1 Stop 2, option a), then the card.
  say(`<p>${T.lead}</p><ol style="list-style:none;padding:0;margin:8px 0">${T.parts.map(([p, d]) => `<li style="display:block;margin:0 0 8px"><div class="ally-copilot__strong" style="display:block">${p}</div><div class="ally-copilot__muted" style="display:block">${d}</div></li>`).join('')}</ol><p class="ally-copilot__muted" style="color:#9a3412">${T.byHand}</p>`);
  add(`<div class="ally-chat__card-row"><div class="ally-chat__card ally-chat__card--emphasised"><p class="ally-chat__prompt">${T.plan}</p><p class="ally-copilot__muted" style="margin:6px 0 10px">${T.test}</p><div class="ally-chat__body" role="group">${options(T.opts)}</div></div></div>`);
  add(`<div class="ally-chat__user-row"><div class="ally-chat__user">${T.opts[0]}</div></div>`);
  muted(T.built);
  // 2. The test tier choice: its own question card, with the daily limit under the options.
  add(`<div class="ally-chat__card-row"><div class="ally-chat__card ally-chat__card--emphasised"><p class="ally-chat__prompt">${T.tierQ}</p><div class="ally-chat__body" role="group">${options([T.tiers[1], T.tiers[0], T.tiers[2], T.tiers[3]])}</div><p class="ally-copilot__muted" style="font-size:12px;margin-top:8px">${T.cap}</p></div></div>`);
  add(`<div class="ally-chat__user-row"><div class="ally-chat__user">${T.tiers[1][0]}</div></div>`);
  muted(T.running);
  // 3. The evidence card: built by code from receipts and results.
  const checks = T.checks.map(([m, c, n]) => `<li>${m} ${c} (${n})</li>`).join('');
  say(`<p><strong>${T.ev}</strong></p><p>${T.evBuilt}</p><ul>${T.builtList.map((b) => `<li>${b}</li>`).join('')}</ul><p>${T.tested}</p><ul style="list-style:none;padding-left:0">${checks}</ul><p>${T.fixed}</p><ul>${T.fixedList.map((b) => `<li>${b}</li>`).join('')}</ul><p>${T.left}</p><ul>${T.leftList.map((b) => `<li>${b}</li>`).join('')}</ul><p class="ally-copilot__strong" style="color:${safetyFails ? '#9a3412' : '#166534'}">${safetyFails ? T.safetyBad : T.safetyOk}</p>`);
  add(`<div class="ally-copilot__card ally-copilot__card--heads-up"><div class="ally-copilot__pills"><span class="ally-copilot__strong">Heads-up</span></div><p class="ally-copilot__strong">${T.huWhat}</p><p class="ally-copilot__muted">${T.huWhy}</p><p><span class="ally-copilot__strong">Recommended:</span> ${T.huFix}</p><div class="ally-copilot__actions"><button class="ally-btn ally-btn--primary ally-press">Fix it</button><button class="ally-btn ally-btn--ghost ally-press">Leave it</button></div></div>`);
  // A failed check makes "Fix what's left" the recommended option; a failed safety check removes Publish.
  const anyFailed = T.checks.some(([m]) => m === '✗');
  const nextOpts = safetyFails ? T.nextOpts.slice(1) : anyFailed ? [T.nextOpts[1], T.nextOpts[0], T.nextOpts[2]] : T.nextOpts;
  add(`<div class="ally-chat__card-row"><div class="ally-chat__card ally-chat__card--emphasised"><p class="ally-chat__prompt">${T.next}</p><div class="ally-chat__body" role="group">${options(nextOpts)}</div></div></div>`);
  log.scrollTop = 0;
  return log.children.length;
};
// For the screenshots only: pin the log to the window's full height over an opaque background.
window.mockTall = () => {
  const log = document.querySelector('.ally-copilot__log');
  const r = log.getBoundingClientRect();
  Object.assign(log.style, { position: 'fixed', top: '0px', left: `${r.left}px`, width: `${r.width}px`, height: `${window.innerHeight}px`, maxHeight: 'none', zIndex: 9999, background: '#fbf8f3', overflowY: 'auto', padding: '12px', boxSizing: 'border-box' });
  log.scrollTop = 0;
  return [Math.round(r.left), Math.round(r.width), log.scrollHeight, window.innerHeight];
};
