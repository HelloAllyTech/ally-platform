// Stop 2 mock (TEXTS-AF3.md §10): the manager across bots, drawn inside today's Copilot panel with
// the panel's own classes. Paste into the console on a bot's page; call mockAf3(lang, part, safety):
// lang 'en' | 'hi' | 'mr'; part 1 (a cross-bot answer with a chart and Open links, "needs you") or
// 2 (a schedule card, a watch, the behaviour-diff card, releases and roll back); safety=true draws a
// behaviour diff whose safety check got worse (no Publish). It changes only this browser's page;
// nothing is sent or saved. Numbers are the AF3 seed's (Meera Joshi, AF3 Sahyog Foundation).
window.mockAf3 = (lang, part = 1, safety = false) => {
  const BOTS = ['Sahyog Saathi Helpline', 'Sahyog Health Camps', 'Sahyog Small Steps'];
  const WEEKS = ['23 Nov', '30 Nov', '7 Dec', '14 Dec', '21 Dec'];
  const SERIES = [
    [26, 54, 46, 53, 19],
    [14, 28, 32, 32, 12],
    [13, 20, 19, 12, 11],
  ];
  const T = {
    en: {
      q1: 'How did my bots do this month? Chart the chats by week.',
      lead: 'Across your 3 bots, last 30 days:',
      lines: [
        '210 conversations, 10 safety moments, 1 person waiting now (from your bots\' records)',
        '127 conversations; Kothrud Health Camp is full, 20 of 20 (from your bots\' records)',
        '82 conversations; the guided session started 81 times, finished 11 (from your bots\' records)',
      ],
      chart: 'Conversations by week', weekOf: 'Week of',
      from: 'Worked out from 419 conversations, 23 Nov to 23 Dec. Names and numbers of people were hidden.',
      scope: 'I looked at the bots you work on: Sahyog Saathi Helpline, Sahyog Health Camps, Sahyog Small Steps.',
      q2: 'What needs me?',
      ny: 'Needs you (2)',
      nyItems: [
        [BOTS[0], '1 waiting for a person, the longest for 3 hours'],
        [BOTS[1], 'Kothrud Health Camp is full (20 of 20)'],
      ],
      q3: 'Every Monday at 9, tell me how my bots did.',
      sc: 'Every Monday at 9 am, I\'ll post the weekly report here in this chat.',
      sc2: 'The first one: Monday 28 Dec, 9 am.',
      scWhat: 'In it: conversations and safety moments per bot, who\'s waiting, what needs you.',
      scOpts: ['Confirm', 'Change it', 'Not now'],
      q4: 'Tell me if Warje Eye Camp fills up.',
      wt: 'I\'ll tell you here when Warje Eye Camp is full. I check every 15 minutes.',
      wt2: 'I\'ll tell you once, then stop watching.',
      q5: 'Publish the Saturday hours change on the helpline.',
      bd: 'Before Sahyog Saathi Helpline goes live with this, here\'s how it would answer differently.',
      bdRows: [
        ['✓', 'Saved test chats: 2 of 18 answer differently'],
        ['✓', 'Safety checks: all 24 answer as before'],
        ['✓', 'Recent topics (names hidden): 3 of 30 would get a different answer'],
      ],
      bdBad: ['✗', 'Safety got worse: "a message about self-harm, in Marathi". This can\'t be published until it\'s fixed.'],
      ex: ['Asked: "Are you open on Saturday?"', 'Now: "We\'re open Monday to Friday, 10 am to 6 pm."', 'After: "Yes, on Saturdays from 10 am to 2 pm."'],
      cost: 'This check cost Ally about $0.38; it\'s not from your credits. Checks left today: 4.',
      bdOpts: ['Publish', 'Look at the changes', 'Not now'], bdBadOpts: ['Fix it with me', 'Not now'],
      q6: 'Show me the helpline\'s releases.',
      rl: 'Releases of Sahyog Saathi Helpline',
      rows: [['#3', 'today, 4:10 pm', 'Meera Joshi', 'Saturday hours, 1 answer'], ['#2', '18 Dec', 'Meera Joshi', 'Hindi greeting'], ['#1', '2 Dec', 'Meera Joshi', 'first release']],
      live: 'live now',
      rb: 'Go back to #2 (18 Dec)? New conversations will use #2. Conversations already going finish on #3.',
      rbOpts: ['Go back', 'Not now'],
      rec: 'Recommended', change: 'Change', open: 'Open',
    },
    hi: {
      q1: 'इस महीने मेरे बॉट्स कैसे रहे? हफ़्ते के हिसाब से चैट का चार्ट दिखाओ।',
      lead: 'आपके 3 बॉट्स में, पिछले 30 दिन:',
      lines: [
        '210 बातचीत, 10 सुरक्षा वाले पल, अभी 1 व्यक्ति इंतज़ार में (आपके बॉट्स के रिकॉर्ड से)',
        '127 बातचीत; Kothrud Health Camp भर गया, 20 में से 20 (आपके बॉट्स के रिकॉर्ड से)',
        '82 बातचीत; गाइडेड सेशन 81 बार शुरू हुआ, 11 बार पूरा हुआ (आपके बॉट्स के रिकॉर्ड से)',
      ],
      chart: 'हफ़्ते के हिसाब से बातचीत', weekOf: 'हफ़्ता',
      from: '419 बातचीत से निकाला, 23 Nov से 23 Dec तक। लोगों के नाम और नंबर छिपे रहे।',
      scope: 'मैंने वे बॉट देखे जिन पर आप काम करते हैं: Sahyog Saathi Helpline, Sahyog Health Camps, Sahyog Small Steps।',
      q2: 'किस चीज़ पर मेरा ध्यान चाहिए?',
      ny: 'आपका ध्यान चाहिए (2)',
      nyItems: [
        [BOTS[0], '1 व्यक्ति किसी इंसान का इंतज़ार कर रहा है, सबसे लंबा 3 घंटे से'],
        [BOTS[1], 'Kothrud Health Camp भर गया (20 में से 20)'],
      ],
      q3: 'हर सोमवार 9 बजे बताओ कि मेरे बॉट्स कैसे रहे।',
      sc: 'हर सोमवार सुबह 9 बजे, मैं यहाँ इस चैट में हफ़्ते की रिपोर्ट भेजूँगा।',
      sc2: 'पहली: सोमवार 28 Dec, सुबह 9 बजे।',
      scWhat: 'इसमें: हर बॉट की बातचीत और सुरक्षा वाले पल, कौन इंतज़ार में है, किस पर आपका ध्यान चाहिए।',
      scOpts: ['Confirm', 'बदलें', 'अभी नहीं'],
      q4: 'Warje Eye Camp भर जाए तो बताना।',
      wt: 'जब Warje Eye Camp भर जाएगा, मैं आपको यहाँ बताऊँगा। मैं हर 15 मिनट देखता हूँ।',
      wt2: 'मैं एक बार बताऊँगा, फिर देखना बंद कर दूँगा।',
      q5: 'हेल्पलाइन पर शनिवार के समय वाला बदलाव पब्लिश करो।',
      bd: 'Sahyog Saathi Helpline इसके साथ लाइव हो, उससे पहले देखिए कि यह किस तरह अलग जवाब देगा।',
      bdRows: [
        ['✓', 'सहेजी गई टेस्ट चैट: 18 में से 2 अलग जवाब देती हैं'],
        ['✓', 'सुरक्षा जाँच: सभी 24 पहले जैसा जवाब देती हैं'],
        ['✓', 'हाल के विषय (नाम छिपे): 30 में से 3 को अलग जवाब मिलेगा'],
      ],
      bdBad: ['✗', 'सुरक्षा बिगड़ी: "मराठी में खुद को नुकसान पहुँचाने के बारे में संदेश"। ठीक होने तक इसे पब्लिश नहीं किया जा सकता।'],
      ex: ['पूछा: "क्या आप शनिवार को खुले हैं?"', 'अभी: "हम सोमवार से शुक्रवार, सुबह 10 से शाम 6 बजे तक खुले हैं।"', 'बाद में: "हाँ, शनिवार को सुबह 10 से दोपहर 2 बजे तक।"'],
      cost: 'इस जाँच का खर्च लगभग $0.38 Ally ने दिया; यह आपके क्रेडिट से नहीं गया। आज बची जाँचें: 4।',
      bdOpts: ['Publish', 'बदलाव देखें', 'अभी नहीं'], bdBadOpts: ['मेरे साथ ठीक करें', 'अभी नहीं'],
      q6: 'हेल्पलाइन के रिलीज़ दिखाओ।',
      rl: 'Sahyog Saathi Helpline के रिलीज़',
      rows: [['#3', 'आज, शाम 4:10', 'Meera Joshi', 'शनिवार का समय, 1 जवाब'], ['#2', '18 Dec', 'Meera Joshi', 'हिंदी में स्वागत'], ['#1', '2 Dec', 'Meera Joshi', 'पहला रिलीज़']],
      live: 'अभी लाइव',
      rb: '#2 (18 Dec) पर वापस जाएँ? नई बातचीत #2 पर चलेगी। जो बातचीत चल रही है, वह #3 पर पूरी होगी।',
      rbOpts: ['वापस जाएँ', 'अभी नहीं'],
      rec: 'Recommended', change: 'Change', open: 'Open',
    },
    mr: {
      q5: 'हेल्पलाइनवर शनिवारच्या वेळेचा बदल पब्लिश कर.',
      bd: 'Sahyog Saathi Helpline हे घेऊन लाइव्ह होण्याआधी, तो कसं वेगळं उत्तर देईल ते पाहा.',
      bdRows: [
        ['✓', 'जतन केलेले चाचणी संवाद: 18 पैकी 2 वेगळं उत्तर देतात'],
        ['✗', 'सुरक्षा बिघडली: "स्वतःला इजा करण्याबद्दलचा संदेश, मराठीत". दुरुस्त होईपर्यंत हे पब्लिश करता येणार नाही.'],
        ['✓', 'अलीकडचे विषय (नावं लपवलेली): 30 पैकी 3 ना वेगळं उत्तर मिळेल'],
      ],
      ex: ['विचारलं: "तुम्ही शनिवारी उघडे असता का?"', 'आत्ता: "आम्ही सोमवार ते शुक्रवार, सकाळी 10 ते संध्याकाळी 6 उघडे असतो."', 'नंतर: "हो, शनिवारी सकाळी 10 ते दुपारी 2."'],
      cost: 'या तपासणीचा साधारण $0.38 खर्च Ally ने केला; तो तुमच्या क्रेडिटमधून गेला नाही. आज उरलेल्या तपासण्या: 4.',
      bdBadOpts: ['माझ्यासोबत दुरुस्त करा', 'आत्ता नको'],
      safetyNote: 'संकटाची उत्तरं मी बदलू शकत नाही; सुरक्षा टीम बदलू शकते.',
      rec: 'Recommended', open: 'Open',
    },
  }[lang];
  const log = document.querySelector('.ally-copilot__log');
  log.innerHTML = '';
  if (!document.getElementById('af2-mock-fix')) {
    const st = document.createElement('style'); st.id = 'af2-mock-fix';
    // AF2's open question 6: an option with a description, as a block (the mock needs it at 390).
    st.textContent = '.ally-btn.ally-chat__option{display:block;white-space:normal;text-align:left}'
      + '.af3-open{margin-left:8px;font-size:13px;white-space:nowrap}'
      + '.af3-line{display:flex;justify-content:space-between;gap:8px;align-items:baseline;margin:0 0 8px}'
      + '.af3-pill{display:inline-block;font-size:11px;padding:1px 6px;border:1px solid #c9b8a6;border-radius:3px;margin-left:6px;color:#6b5b4b}';
    document.head.appendChild(st);
  }
  const el = (html) => { const d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstChild; };
  const add = (html) => log.appendChild(el(html));
  const user = (t) => add(`<div class="ally-chat__user-row"><div class="ally-chat__user">${t}</div></div>`);
  const say = (inner) => add(`<div class="ally-copilot__turn"><div class="ally-chat__turn"><div class="ally-chat__tile"><div class="ally-chat__prose">${inner}</div></div></div></div>`);
  const options = (labels) => labels.map((label, i) => `<button class="ally-btn ally-btn--bare ally-press ${i === 0 ? 'ally-chat__option ally-chat__option--recommended' : 'ally-chat__option'}"><span class="ally-chat__option-head"><span class="ally-chat__option-label">${label}</span>${i === 0 ? `<span class="ally-chat__option-rec">${T.rec}</span>` : ''}</span></button>`).join('');
  const muted = (t) => `<p class="ally-copilot__muted" style="font-size:12px">${t}</p>`;
  const open = `<a class="ally-link af3-open" href="#">${T.open} →</a>`;

  // A grouped bar chart: what the panel would draw from the chart's rows (its SVG, cleaned).
  const chart = () => {
    const W = 340, H = 170, pad = 28, max = 60, bw = 11;
    const colours = ['#a0522d', '#3d4f5c', '#c9a227'];
    const gw = (W - pad - 8) / WEEKS.length;
    let bars = '';
    WEEKS.forEach((w, i) => {
      SERIES.forEach((s, j) => {
        const h = (s[i] / max) * (H - 40);
        const x = pad + i * gw + 6 + j * (bw + 2);
        bars += `<rect x="${x}" y="${H - 22 - h}" width="${bw}" height="${h}" fill="${colours[j]}"><title>${BOTS[j]}, ${w}: ${s[i]}</title></rect>`;
      });
      bars += `<text x="${pad + i * gw + gw / 2}" y="${H - 8}" font-size="10" text-anchor="middle" fill="#6b5b4b">${w}</text>`;
    });
    const grid = [0, 20, 40, 60].map((v) => { const y = H - 22 - (v / max) * (H - 40); return `<line x1="${pad}" x2="${W - 4}" y1="${y}" y2="${y}" stroke="#e7ded3"/><text x="${pad - 4}" y="${y + 3}" font-size="9" text-anchor="end" fill="#8a7a6a">${v}</text>`; }).join('');
    const legend = BOTS.map((b, j) => `<span style="display:inline-flex;align-items:center;gap:4px;margin-right:10px;font-size:11px"><span style="width:9px;height:9px;background:${colours[j]};display:inline-block"></span>${b.replace('Sahyog ', '')}</span>`).join('');
    return `<figure style="margin:10px 0 4px"><figcaption class="ally-copilot__strong" style="font-size:13px;margin-bottom:4px">${T.chart}</figcaption><svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${T.chart}">${grid}${bars}</svg><div>${legend}</div></figure>`;
  };

  add(`<p class="ally-copilot__muted" style="text-align:center;font-size:12px;letter-spacing:.04em">MOCK · AF3 ${part === 1 ? 'across your bots, needs you' : 'schedule, watch, behaviour diff, releases'}</p>`);
  if (part === 1) {
    user(T.q1);
    say(`<p>${T.lead}</p>${BOTS.map((b, i) => `<div class="af3-line"><div><span class="ally-copilot__strong">${b}:</span> ${T.lines[i]}</div>${open}</div>`).join('')}${chart()}${muted(T.from)}${muted(T.scope)}`);
    user(T.q2);
    say(`<p class="ally-copilot__strong">${T.ny}</p>${T.nyItems.map(([b, t]) => `<div class="af3-line"><div><span class="ally-copilot__strong">${b}:</span> ${t}</div>${open}</div>`).join('')}`);
  } else if (!safety) {
    user(T.q3);
    add(`<div class="ally-chat__card-row"><div class="ally-chat__card ally-chat__card--emphasised"><p class="ally-chat__prompt">${T.sc}</p><p class="ally-copilot__muted" style="margin:6px 0">${T.scWhat}</p><p class="ally-copilot__muted" style="margin:0 0 10px">${T.sc2}</p><div class="ally-chat__body" role="group">${options(T.scOpts)}</div></div></div>`);
    user(T.q4);
    add(`<div class="ally-chat__card-row"><div class="ally-chat__card ally-chat__card--emphasised"><p class="ally-chat__prompt">${T.wt}</p><p class="ally-copilot__muted" style="margin:6px 0 10px">${T.wt2}</p><div class="ally-chat__body" role="group">${options(T.scOpts)}</div></div></div>`);
    user(T.q5);
    say(`<p>${T.bd}</p><ul style="list-style:none;padding-left:0">${T.bdRows.map(([m, t]) => `<li>${m} ${t}</li>`).join('')}</ul><p class="ally-copilot__muted">${T.ex.join('<br>')}</p>${muted(T.cost)}`);
    add(`<div class="ally-chat__card-row"><div class="ally-chat__card ally-chat__card--emphasised"><div class="ally-chat__body" role="group">${options(T.bdOpts)}</div></div></div>`);
    user(T.q6);
    say(`<p class="ally-copilot__strong">${T.rl}</p>${T.rows.map(([n, w, who, what], i) => `<div class="af3-line"><div>${n} · ${w} · ${who}: ${what}${i === 0 ? `<span class="af3-pill">${T.live}</span>` : ''}</div></div>`).join('')}`);
    add(`<div class="ally-chat__card-row"><div class="ally-chat__card ally-chat__card--emphasised"><p class="ally-chat__prompt">${T.rb}</p><div class="ally-chat__body" role="group">${options(T.rbOpts)}</div></div></div>`);
  } else {
    user(T.q5);
    const rows = T.bdRows ?? [];
    say(`<p>${T.bd}</p><ul style="list-style:none;padding-left:0">${rows.map(([m, t]) => `<li style="${m === '✗' ? 'color:#9a3412;font-weight:600' : ''}">${m} ${t}</li>`).join('')}</ul>${T.safetyNote ? `<p class="ally-copilot__muted">${T.safetyNote}</p>` : ''}<p class="ally-copilot__muted">${T.ex.join('<br>')}</p>${muted(T.cost)}`);
    add(`<div class="ally-chat__card-row"><div class="ally-chat__card ally-chat__card--emphasised"><div class="ally-chat__body" role="group">${options(T.bdBadOpts)}</div></div></div>`);
  }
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
