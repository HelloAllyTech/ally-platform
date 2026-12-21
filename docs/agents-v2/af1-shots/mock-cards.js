// Stop 2 mock (TEXTS-AF1.md §8): the plan card and the evidence card, drawn inside today's Copilot panel
// with the panel's own classes. Paste into the console on a bot's Edit page; call mockAf1('en') or mockAf1('hi').
// It changes only this browser's page; nothing is sent or saved.
window.mockAf1 = (lang) => {
  const T = {
    en: {
      user: "What's left? Do what you can.",
      lead: "8 things left before going live. I can do 2 of them now; the other 6 need you or a screen.",
      plan: "Here's my plan. Nothing changes until you confirm each card.",
      steps: [
        ["1. Add your helpline number, 0712 555 0142, for people who ask for a person", "Done when: the number is saved and shows in the crisis reply"],
        ["2. Add Marathi to the bot's languages", "Done when: the languages are English, Hindi and Marathi, and every fixed text exists in Marathi"],
        ["3. Call-back list: it has no phone field", "I can't do this one: I can't fix lists yet. You can on the Lists screen."],
      ],
      opts: ["Go ahead", "Change something", "Not now"], rec: "Recommended",
      done: "Done, 2 changes:",
      changes: ["Human contact is now \"0712 555 0142\".", "Languages are now \"English, Hindi, Marathi\"."],
      checked: "What I checked:",
      checks: ["✓ Only the human contact and the languages changed", "✓ The number shows in the crisis reply", "✓ Languages saved: English, Hindi, Marathi", "✗ Marathi fixed texts: 2 of 14 are missing"],
      notYet: "Not checked yet: how the bot answers in a real chat. Try it to see.",
      sum: "3 of 4 checks passed. 1 needs you:",
      huWhat: "Marathi fixed texts: 2 of 14 are missing",
      huWhy: "A Marathi speaker would get these 2 lines in English: the opening line, and the line that says a person will call back.",
      huFix: "Write the 2 lines in Marathi on the Languages screen.",
    },
    hi: {
      user: "क्या बाक़ी है? जो हो सके कर दो।",
      lead: "लाइव जाने से पहले 8 काम बाक़ी हैं। इनमें से 2 मैं अभी कर सकता हूँ; बाक़ी 6 के लिए आप या कोई स्क्रीन चाहिए।",
      plan: "यह मेरी योजना है। हर कार्ड पर आपके Confirm किए बिना कुछ नहीं बदलेगा।",
      steps: [
        ["1. अपना हेल्पलाइन नंबर 0712 555 0142 जोड़ें, उन लोगों के लिए जो किसी इंसान से बात करना चाहें", "पूरा तब, जब: नंबर सेव हो और संकट वाले जवाब में दिखे"],
        ["2. बॉट की भाषाओं में मराठी जोड़ें", "पूरा तब, जब: भाषाएँ अंग्रेज़ी, हिंदी और मराठी हों, और हर तय संदेश मराठी में हो"],
        ["3. कॉल-बैक सूची: इसमें फ़ोन नहीं है", "यह मैं नहीं कर सकता: सूचियाँ मैं अभी ठीक नहीं कर सकता। आप Lists स्क्रीन पर कर सकते हैं।"],
      ],
      opts: ["हाँ, करें", "कुछ बदलें", "अभी नहीं"], rec: "Recommended",
      done: "हो गया, 2 बदलाव:",
      changes: ["इंसान से संपर्क अब \"0712 555 0142\" है।", "भाषाएँ अब \"अंग्रेज़ी, हिंदी, मराठी\" हैं।"],
      checked: "मैंने क्या जाँचा:",
      checks: ["✓ सिर्फ़ संपर्क और भाषाएँ बदलीं", "✓ नंबर संकट वाले जवाब में दिखता है", "✓ भाषाएँ सेव: अंग्रेज़ी, हिंदी, मराठी", "✗ मराठी तय संदेश: 14 में से 2 नहीं हैं"],
      notYet: "अभी नहीं जाँचा: बॉट असली बातचीत में कैसे जवाब देता है। देखने के लिए Try it करें।",
      sum: "4 में से 3 जाँच सही। 1 पर आपकी ज़रूरत है:",
      huWhat: "मराठी तय संदेश: 14 में से 2 नहीं हैं",
      huWhy: "मराठी बोलने वाले को ये 2 पंक्तियाँ अंग्रेज़ी में मिलेंगी: शुरुआती पंक्ति, और वह पंक्ति जो कहती है कि कोई वापस फ़ोन करेगा।",
      huFix: "Languages स्क्रीन पर ये 2 पंक्तियाँ मराठी में लिखें।",
    },
  }[lang];
  const log = document.querySelector('.ally-copilot__log');
  log.innerHTML = '';
  const el = (html) => { const d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstChild; };
  const add = (html) => log.appendChild(el(html));
  add(`<p class="ally-copilot__muted" style="text-align:center;font-size:12px;letter-spacing:.04em">MOCK · AF1 plan card and evidence card</p>`);
  add(`<div class="ally-chat__user-row"><div class="ally-chat__user">${T.user}</div></div>`);
  add(`<div class="ally-copilot__turn"><div class="ally-chat__turn"><div class="ally-chat__tile"><div class="ally-chat__prose"><p>${T.lead}</p></div></div></div></div>`);
  const steps = T.steps.map(([s, d], i) => `<li style="margin:0 0 10px"><span class="ally-copilot__strong">${s}</span><br><span class="ally-copilot__muted"${i === 2 ? ' style="color:#9a3412"' : ''}>${d}</span></li>`).join('');
  const opts = T.opts.map((o, i) => `<button class="ally-btn ally-btn--bare ally-press ${i === 0 ? 'ally-chat__option ally-chat__option--recommended' : 'ally-chat__option'}"><span class="ally-chat__option-head"><span class="ally-chat__option-label">${o}</span>${i === 0 ? `<span class="ally-chat__option-rec">${T.rec}</span>` : ''}</span></button>`).join('');
  add(`<div class="ally-chat__card-row"><div class="ally-chat__card ally-chat__card--emphasised"><p class="ally-chat__prompt">${T.plan}</p><ul style="list-style:none;padding:0;margin:8px 0 12px">${steps}</ul><div class="ally-chat__body" role="group">${opts}</div></div></div>`);
  add(`<div class="ally-chat__user-row"><div class="ally-chat__user">${T.opts[0]}</div></div>`);
  add(`<p class="ally-copilot__muted" style="font-size:12px">[2 change cards, each confirmed: today's card]</p>`);
  add(`<div class="ally-copilot__turn"><div class="ally-chat__turn"><div class="ally-chat__tile"><div class="ally-chat__prose"><p>${T.done}</p><ul>${T.changes.map(c => `<li>${c}</li>`).join('')}</ul><p><strong>${T.checked}</strong></p><ul style="list-style:none;padding-left:0">${T.checks.map(c => `<li>${c}</li>`).join('')}</ul><p class="ally-copilot__muted">${T.notYet}</p><p>${T.sum}</p></div></div></div></div>`);
  add(`<div class="ally-copilot__card ally-copilot__card--heads-up"><div class="ally-copilot__pills"><span class="ally-copilot__strong">Heads-up</span></div><p class="ally-copilot__strong">${T.huWhat}</p><p class="ally-copilot__muted">${T.huWhy}</p><p><span class="ally-copilot__strong">Recommended:</span> ${T.huFix}</p><div class="ally-copilot__actions"><button class="ally-btn ally-btn--primary ally-press">Fix it</button><button class="ally-btn ally-btn--ghost ally-press">Leave it</button></div></div>`);
  add(`<div role="group" class="ally-chat__receipt"><details><summary class="ally-chat__receipt-summary">Read 3 · 2 changes</summary></details><div class="ally-chat__receipt-failed"><p class="ally-chat__receipt-heading">Failed</p><ul class="ally-chat__receipt-list"><li>${T.huWhat}</li></ul></div></div>`);
  log.scrollTop = 0;
  return log.children.length;
};
