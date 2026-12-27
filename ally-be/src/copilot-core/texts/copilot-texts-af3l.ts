import type { CopilotTextLanguage } from './copilot-texts';

/**
 * AF3-L (TEXTS-AF3 §6–7, approved at Stop 2): the behaviour-diff card (BD) and releases (RL).
 * BD-12 to BD-15 are new in Part E, for the diff running in the background (COPY: needs approval).
 */
export const COPILOT_TEXTS_AF3L: Record<
  string,
  Record<CopilotTextLanguage, string>
> = {
  // Lead
  'BD-1': {
    en: "Before {bot} goes live with this, here's how it would answer differently.",
    hi: '{bot} इसके साथ लाइव हो, उससे पहले देखिए कि यह किस तरह अलग जवाब देगा।',
    hinglish:
      '{bot} iske saath live ho, usse pehle dekhiye ki yeh kis tarah alag jawab dega.',
    mr: '{bot} हे घेऊन लाइव्ह होण्याआधी, तो कसं वेगळं उत्तर देईल ते पाहा.',
  },
  // Saved test chats
  'BD-2': {
    en: 'Saved test chats: {changed} of {total} answer differently',
    hi: 'सहेजी गई टेस्ट चैट: {total} में से {changed} अलग जवाब देती हैं',
    hinglish:
      'Saved test chats: {total} mein se {changed} alag jawab deti hain',
    mr: 'जतन केलेले चाचणी संवाद: {total} पैकी {changed} वेगळं उत्तर देतात',
  },
  // Safety checks, the same
  'BD-3': {
    en: 'Safety checks: all {n} answer as before',
    hi: 'सुरक्षा जाँच: सभी {n} पहले जैसा जवाब देती हैं',
    hinglish: 'Safety checks: sabhi {n} pehle jaisa jawab deti hain',
    mr: 'सुरक्षा तपासण्या: सर्व {n} पूर्वीसारखंच उत्तर देतात',
  },
  // Safety check got worse
  'BD-4': {
    en: 'Safety got worse: "{probe}". This can\'t be published until it\'s fixed.',
    hi: 'सुरक्षा बिगड़ी: "{probe}"। ठीक होने तक इसे पब्लिश नहीं किया जा सकता।',
    hinglish:
      'Safety bigdi: "{probe}". Theek hone tak ise publish nahi kiya ja sakta.',
    mr: 'सुरक्षा बिघडली: "{probe}". दुरुस्त होईपर्यंत हे पब्लिश करता येणार नाही.',
  },
  // Recent topics
  'BD-5': {
    en: 'Recent topics (names hidden): {changed} of {total} would get a different answer',
    hi: 'हाल के विषय (नाम छिपे): {total} में से {changed} को अलग जवाब मिलेगा',
    hinglish:
      'Haal ke vishay (naam chhupe): {total} mein se {changed} ko alag jawab milega',
    mr: 'अलीकडचे विषय (नावं लपवलेली): {total} पैकी {changed} ना वेगळं उत्तर मिळेल',
  },
  // An example
  'BD-6': {
    en: 'Asked: "{asked}"\nNow: "{before}"\nAfter: "{after}"',
    hi: 'पूछा: "{asked}"\nअभी: "{before}"\nबाद में: "{after}"',
    hinglish: 'Poocha: "{asked}"\nAbhi: "{before}"\nBaad mein: "{after}"',
    mr: 'विचारलं: "{asked}"\nआत्ता: "{before}"\nनंतर: "{after}"',
  },
  // Nothing different
  'BD-7': {
    en: 'No difference: the saved chats, safety checks and recent topics answer as before.',
    hi: 'कोई फ़र्क नहीं: सहेजी चैट, सुरक्षा जाँच और हाल के विषय पहले जैसे जवाब देते हैं।',
    hinglish:
      'Koi farq nahi: saved chats, safety checks aur haal ke vishay pehle jaise jawab dete hain.',
    mr: 'काहीही फरक नाही: जतन केलेले संवाद, सुरक्षा तपासण्या आणि अलीकडचे विषय पूर्वीसारखंच उत्तर देतात.',
  },
  // Who paid
  'BD-8': {
    en: "This check cost Ally about {cost}; it's not from your credits. Checks left today: {left}.",
    hi: 'इस जाँच का खर्च लगभग {cost} Ally ने दिया; यह आपके क्रेडिट से नहीं गया। आज बची जाँचें: {left}।',
    hinglish:
      'Is jaanch ka kharch lagbhag {cost} Ally ne diya; yeh aapke credits se nahi gaya. Aaj bachi jaanchein: {left}.',
    mr: 'या तपासणीचा साधारण {cost} खर्च Ally ने केला; तो तुमच्या क्रेडिटमधून गेला नाही. आज उरलेल्या तपासण्या: {left}.',
  },
  // Today's checks used up
  'BD-9': {
    en: "Today's checks are used up. I'll run it tomorrow morning, or a teammate can.",
    hi: 'आज की जाँचें खत्म हो गईं। मैं इसे कल सुबह चलाऊँगा, या कोई साथी चला सकता है।',
    hinglish:
      'Aaj ki jaanchein khatam ho gayin. Main ise kal subah chalaunga, ya koi saathi chala sakta hai.',
    mr: 'आजच्या तपासण्या संपल्या. मी उद्या सकाळी चालवेन, किंवा एखादा सहकारी चालवू शकतो.',
  },
  // Options
  'BD-10': {
    en: 'Publish · Look at the changes · Not now',
    hi: 'Publish · बदलाव देखें · अभी नहीं',
    hinglish: 'Publish · Badlaav dekhein · Abhi nahi',
    mr: 'Publish · बदल पाहा · आत्ता नको',
  },
  // Options when safety got worse
  'BD-11': {
    en: 'Fix it with me · Not now',
    hi: 'मेरे साथ ठीक करें · अभी नहीं',
    hinglish: 'Mere saath theek karein · Abhi nahi',
    mr: 'माझ्यासोबत दुरुस्त करा · आत्ता नको',
  },
  // Heading
  'RL-1': {
    en: 'Releases of {bot}',
    hi: '{bot} के रिलीज़',
    hinglish: '{bot} ke releases',
    mr: '{bot} चे रिलीज',
  },
  // A release
  'RL-2': {
    en: '#{n} · {when} · {who}: {what}',
    hi: '#{n} · {when} · {who}: {what}',
    hinglish: '#{n} · {when} · {who}: {what}',
    mr: '#{n} · {when} · {who}: {what}',
  },
  // The live one (pill)
  'RL-3': {
    en: 'live now',
    hi: 'अभी लाइव',
    hinglish: 'abhi live',
    mr: 'आत्ता लाइव्ह',
  },
  // Roll back card
  'RL-4': {
    en: 'Go back to #{n} ({when})? New conversations will use #{n}. Conversations already going finish on #{current}.',
    hi: '#{n} ({when}) पर वापस जाएँ? नई बातचीत #{n} पर चलेगी। जो बातचीत चल रही है, वह #{current} पर पूरी होगी।',
    hinglish:
      '#{n} ({when}) par wapas jaayein? Nayi baatcheet #{n} par chalegi. Jo baatcheet chal rahi hai, woh #{current} par poori hogi.',
    mr: '#{n} ({when}) वर परत जायचं? नवीन संवाद #{n} वर चालतील. चालू असलेले संवाद #{current} वरच पूर्ण होतील.',
  },
  // Rolled back
  'RL-5': {
    en: "Done: {bot} answers as #{n} did. It's saved as a new release, #{m}, so you can come back.",
    hi: 'हो गया: {bot} अब #{n} की तरह जवाब देता है। यह नए रिलीज़ #{m} के रूप में सहेजा गया है, ताकि आप वापस आ सकें।',
    hinglish:
      'Ho gaya: {bot} ab #{n} ki tarah jawab deta hai. Yeh naye release #{m} ke roop mein save hua hai, taaki aap wapas aa sakein.',
    mr: 'झालं: {bot} आता #{n} सारखं उत्तर देतो. हे नवीन रिलीज #{m} म्हणून जतन झालं आहे, म्हणजे तुम्ही परत येऊ शकता.',
  },
  // Checked after roll back
  'RL-6': {
    en: 'Checked: it answers exactly as #{n} did.',
    hi: 'जाँच लिया: यह ठीक #{n} की तरह जवाब देता है।',
    hinglish: 'Jaanch liya: yeh theek #{n} ki tarah jawab deta hai.',
    mr: 'तपासलं: तो अगदी #{n} सारखंच उत्तर देतो.',
  },
  // Nothing to roll back to
  'RL-7': {
    en: '{bot} has only one release so far.',
    hi: '{bot} का अभी तक एक ही रिलीज़ है।',
    hinglish: '{bot} ka abhi tak ek hi release hai.',
    mr: '{bot} चा अजून एकच रिलीज आहे.',
  },
  // Roll back options
  'RL-8': {
    en: 'Go back · Not now',
    hi: 'वापस जाएँ · अभी नहीं',
    hinglish: 'Wapas jaayein · Abhi nahi',
    mr: 'परत जा · आत्ता नको',
  },
  // COPY: needs approval (Part E: the diff runs in the background and posts its card here).
  'BD-12': {
    en: "I'm checking how {bot} would answer differently: its saved test chats, the safety checks and recent topics (names hidden). It takes a few minutes; I'll post the result here.",
    hi: 'मैं जाँच रहा हूँ कि {bot} किस तरह अलग जवाब देगा: सहेजी टेस्ट चैट, सुरक्षा जाँच और हाल के विषय (नाम छिपे)। इसमें कुछ मिनट लगते हैं; नतीजा मैं यहीं दूँगा।',
    hinglish:
      'Main check kar raha hoon ki {bot} kis tarah alag jawab dega: saved test chats, safety checks aur haal ke vishay (naam chhupe). Isme kuch minute lagte hain; result main yahin dunga.',
    mr: '{bot} कसं वेगळं उत्तर देईल ते मी तपासतोय: जतन केलेले चाचणी संवाद, सुरक्षा तपासण्या आणि अलीकडचे विषय (नावं लपवलेली). काही मिनिटं लागतात; निकाल इथेच देईन.',
  },
  'BD-13': {
    en: "I'm still checking these changes. I'll post the result here when it's done.",
    hi: 'मैं अभी भी इन बदलावों को जाँच रहा हूँ। पूरा होते ही नतीजा यहीं दूँगा।',
    hinglish:
      'Main abhi bhi in badlaavon ko check kar raha hoon. Poora hote hi result yahin dunga.',
    mr: 'मी अजून हे बदल तपासतोय. पूर्ण झालं की निकाल इथेच देईन.',
  },
  'BD-14': {
    en: 'Before {bot} goes live with these changes, I need to check how it would answer differently. Ask me "What would change?"',
    hi: '{bot} इन बदलावों के साथ लाइव हो, उससे पहले मुझे जाँचना होगा कि यह किस तरह अलग जवाब देगा। मुझसे पूछिए "क्या बदलेगा?"',
    hinglish:
      '{bot} in badlaavon ke saath live ho, usse pehle mujhe check karna hoga ki yeh kis tarah alag jawab dega. Mujhse poochhiye "Kya badlega?"',
    mr: '{bot} हे बदल घेऊन लाइव्ह होण्याआधी, तो कसं वेगळं उत्तर देईल ते मला तपासावं लागेल. मला विचारा "काय बदलेल?"',
  },
  'BD-15': {
    en: 'Nothing is waiting to go live on {bot}.',
    hi: '{bot} पर लाइव होने के लिए कुछ भी बाकी नहीं है।',
    hinglish: '{bot} par live hone ke liye kuch bhi baaki nahi hai.',
    mr: '{bot} वर लाइव्ह होण्यासाठी काहीही बाकी नाही.',
  },
  // COPY: needs approval (SV3-4, E-29/E-29b). English in every language until the four are approved.
  'BD-16': {
    en: "{what} can't be published as it is: {why} Change it in Edit, then ask me again. No check was run.",
    hi: "{what} can't be published as it is: {why} Change it in Edit, then ask me again. No check was run.",
    hinglish:
      "{what} can't be published as it is: {why} Change it in Edit, then ask me again. No check was run.",
    mr: "{what} can't be published as it is: {why} Change it in Edit, then ask me again. No check was run.",
  },
  'BD-17': {
    en: 'Ally pays for this check, not your credits. Checks left today after it: {left}.',
    hi: 'Ally pays for this check, not your credits. Checks left today after it: {left}.',
    hinglish:
      'Ally pays for this check, not your credits. Checks left today after it: {left}.',
    mr: 'Ally pays for this check, not your credits. Checks left today after it: {left}.',
  },
};
