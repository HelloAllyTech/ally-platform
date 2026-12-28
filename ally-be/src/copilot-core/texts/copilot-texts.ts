/**
 * AF1's fixed texts, by id and language: `docs/agents-v2/TEXTS-AF1.md` (approved at Stop 2, 21 Dec
 * 2026), generated from its tables. Every outward line the Copilot's core shows is one of these,
 * filled from a receipt, a read or a card, so a line can never claim more than code saw.
 *
 * Merge condition (Stop 2): the Hindi, Marathi and Hinglish need a native check by the reviewer of
 * FX20 A's safety texts before AF1 merges. Edit TEXTS-AF1.md first, then regenerate this file.
 */
import { COPILOT_TEXTS_AF2 } from './copilot-texts-af2';
import { COPILOT_TEXTS_AF3L } from './copilot-texts-af3l';

export type CopilotTextLanguage = 'en' | 'hi' | 'hinglish' | 'mr';

export const COPILOT_TEXTS: Readonly<
  Record<string, Readonly<Record<CopilotTextLanguage, string>>>
> = {
  'P-1': {
    en: 'Done: {label} is now "{after}".',
    hi: 'हो गया: {label} अब "{after}" है।',
    hinglish: 'Ho gaya: {label} ab "{after}" hai.',
    mr: 'झालं: {label} आता "{after}" आहे.',
  },
  'P-2': {
    en: 'Saved: {label} will be "{after}" once you publish. People chatting now still see the old one.',
    hi: 'सेव हो गया: पब्लिश करने के बाद {label} "{after}" होगा। अभी बात कर रहे लोग पुराना ही देखेंगे।',
    hinglish:
      'Save ho gaya: publish karne ke baad {label} "{after}" hoga. Abhi baat kar rahe log purana hi dekhenge.',
    mr: 'सेव्ह झालं: पब्लिश केल्यावर {label} "{after}" होईल. आत्ता बोलणाऱ्यांना जुनंच दिसेल.',
  },
  'P-3': {
    en: 'Done, {n} changes:',
    hi: 'हो गया, {n} बदलाव:',
    hinglish: 'Ho gaya, {n} badlav:',
    mr: 'झालं, {n} बदल:',
  },
  'P-4': {
    en: "I've put this on a card. Nothing changes until you press Confirm.",
    hi: 'मैंने इसे एक कार्ड पर रखा है। आप Confirm दबाएँगे, तभी कुछ बदलेगा।',
    hinglish:
      'Maine ise ek card par rakha hai. Aap Confirm dabayenge tabhi kuch badlega.',
    mr: 'मी हे एका कार्डवर ठेवलं आहे. तुम्ही Confirm दाबल्याशिवाय काहीही बदलणार नाही.',
  },
  'P-5': {
    en: "OK, I didn't change it.",
    hi: 'ठीक है, मैंने इसे नहीं बदला।',
    hinglish: 'Theek hai, maine ise nahi badla.',
    mr: 'ठीक आहे, मी ते बदललं नाही.',
  },
  'P-6': {
    en: 'I tried to change {label}, but it still says "{before}". It isn\'t changed. You can change it on the screen:',
    hi: 'मैंने {label} बदलने की कोशिश की, पर उसमें अब भी "{before}" है। यह नहीं बदला। आप इसे स्क्रीन पर बदल सकते हैं:',
    hinglish:
      'Maine {label} badalne ki koshish ki, par usme ab bhi "{before}" hai. Yeh nahi badla. Aap ise screen par badal sakte hain:',
    mr: 'मी {label} बदलण्याचा प्रयत्न केला, पण त्यात अजूनही "{before}" आहे. ते बदललं नाही. तुम्ही ते स्क्रीनवर बदलू शकता:',
  },
  'P-7': {
    en: "{label} is changed, but one thing isn't right yet: {check}.",
    hi: '{label} बदल गया है, पर एक बात अभी ठीक नहीं है: {check}।',
    hinglish:
      '{label} badal gaya hai, par ek baat abhi theek nahi hai: {check}.',
    mr: '{label} बदललं आहे, पण एक गोष्ट अजून बरोबर नाही: {check}.',
  },
  'P-8': {
    en: "I couldn't change {label}: {reason}. Nothing was changed.",
    hi: 'मैं {label} नहीं बदल पाया: {reason}। कुछ नहीं बदला।',
    hinglish: 'Main {label} nahi badal paaya: {reason}. Kuch nahi badla.',
    mr: 'मला {label} बदलता आलं नाही: {reason}. काहीही बदललं नाही.',
  },
  'P-9': {
    en: 'Noted.',
    hi: 'ठीक है।',
    hinglish: 'Theek hai.',
    mr: 'ठीक आहे.',
  },
  'P-10': {
    en: 'You can undo this from the card.',
    hi: 'आप इसे कार्ड से वापस कर सकते हैं।',
    hinglish: 'Aap ise card se wapas kar sakte hain.',
    mr: 'तुम्ही हे कार्डवरून परत करू शकता.',
  },
  'P-11': {
    en: 'Waiting for your OK: {label}',
    hi: 'आपकी मंज़ूरी का इंतज़ार: {label}',
    hinglish: 'Aapki manzoori ka intezaar: {label}',
    mr: 'तुमच्या मंजुरीची वाट: {label}',
  },
  'P-12': {
    en: 'No change: you closed this question',
    hi: 'कोई बदलाव नहीं: आपने यह सवाल बंद किया',
    hinglish: 'Koi badlav nahi: aapne yeh sawaal band kiya',
    mr: 'बदल नाही: तुम्ही हा प्रश्न बंद केला',
  },
  'P-13': {
    en: 'you asked a question',
    hi: 'आपने एक सवाल पूछा',
    hinglish: 'aapne ek sawaal poocha',
    mr: 'तुम्ही एक प्रश्न विचारला',
  },
  'C-1': {
    en: 'You asked: "{asked}".',
    hi: 'आपने कहा: "{asked}"।',
    hinglish: 'Aapne kaha: "{asked}".',
    mr: 'तुम्ही सांगितलं: "{asked}".',
  },
  'C-2': {
    en: 'People see this after you publish.',
    hi: 'लोगों को यह पब्लिश करने के बाद दिखेगा।',
    hinglish: 'Logon ko yeh publish karne ke baad dikhega.',
    mr: 'लोकांना हे पब्लिश केल्यावर दिसेल.',
  },
  'C-3': {
    en: "This sets how much {bot} may spend: {amount} a month. Your account's alerts at 50% and 80% stay on.",
    hi: 'इससे तय होगा कि {bot} कितना खर्च कर सकता है: हर महीने {amount}। आपके खाते के 50% और 80% वाले अलर्ट चालू रहेंगे।',
    hinglish:
      'Isse tay hoga ki {bot} kitna kharch kar sakta hai: har mahine {amount}. Aapke account ke 50% aur 80% wale alert chalu rahenge.',
    mr: 'यामुळे {bot} किती खर्च करू शकतो हे ठरेल: दर महिन्याला {amount}. तुमच्या खात्याचे 50% आणि 80% वाले अलर्ट चालू राहतील.',
  },
  'C-4': {
    en: "{amount} is below the lowest limit, {floor}. I've put {floor} on the card instead.",
    hi: '{amount} सबसे कम सीमा {floor} से कम है। मैंने कार्ड पर {floor} रखा है।',
    hinglish:
      '{amount} sabse kam limit {floor} se kam hai. Maine card par {floor} rakha hai.',
    mr: '{amount} ही सर्वात कमी मर्यादा {floor} पेक्षा कमी आहे. मी कार्डवर {floor} ठेवलं आहे.',
  },
  'C-5': {
    en: 'People who ask for a person, or who are in crisis, will be given this number: {value}.',
    hi: 'जो लोग किसी इंसान से बात करना चाहें, या संकट में हों, उन्हें यह नंबर दिया जाएगा: {value}।',
    hinglish:
      'Jo log kisi insaan se baat karna chahen, ya sankat mein hon, unhe yeh number diya jayega: {value}.',
    mr: 'ज्यांना एखाद्या व्यक्तीशी बोलायचं आहे, किंवा जे संकटात आहेत, त्यांना हा नंबर दिला जाईल: {value}.',
  },
  'C-6': {
    en: 'This makes the bot less strict: {what}. Only an owner can confirm this.',
    hi: 'इससे बॉट कम सख़्त होगा: {what}। इसे सिर्फ़ मालिक ही पक्का कर सकते हैं।',
    hinglish:
      'Isse bot kam sakht hoga: {what}. Ise sirf owner hi pakka kar sakte hain.',
    mr: 'यामुळे बॉट कमी कडक होईल: {what}. हे फक्त मालकच पक्कं करू शकतात.',
  },
  'C-7': {
    en: 'Put back: {label}',
    hi: 'वापस करें: {label}',
    hinglish: 'Wapas karein: {label}',
    mr: 'परत करा: {label}',
  },
  'C-8': {
    en: 'This was changed again after that, on {date}. Putting it back also removes that later change: "{current}".',
    hi: 'उसके बाद {date} को यह फिर बदला गया था। इसे वापस करने से वह बाद वाला बदलाव भी हट जाएगा: "{current}"।',
    hinglish:
      'Uske baad {date} ko yeh phir badla gaya tha. Ise wapas karne se woh baad wala badlav bhi hat jayega: "{current}".',
    mr: 'त्यानंतर {date} ला हे पुन्हा बदललं होतं. हे परत केल्यावर तो नंतरचा बदलही जाईल: "{current}".',
  },
  'C-9': {
    en: 'This changed since I suggested it. Here it is again with what it says now.',
    hi: 'मेरे सुझाव के बाद यह बदल गया है। यह फिर से है, अभी जो लिखा है उसके साथ।',
    hinglish:
      'Mere sujhav ke baad yeh badal gaya hai. Yeh phir se hai, abhi jo likha hai uske saath.',
    mr: 'मी सुचवल्यानंतर हे बदललं आहे. आत्ता जे आहे त्यासह हे पुन्हा देत आहे.',
  },
  'C-10': {
    en: 'A newer card replaced this one.',
    hi: 'इसकी जगह एक नया कार्ड आ गया है।',
    hinglish: 'Iski jagah ek naya card aa gaya hai.',
    mr: 'याच्या जागी एक नवीन कार्ड आलं आहे.',
  },
  'C-11': {
    en: 'Source: typed by you, {date}.',
    hi: 'स्रोत: आपने लिखा, {date}।',
    hinglish: 'Source: aapne likha, {date}.',
    mr: 'स्रोत: तुम्ही लिहिलं, {date}.',
  },
  'C-12': {
    en: '{n} places say the old value. All of them will be removed.',
    hi: '{n} जगहों पर पुरानी बात लिखी है। सब हटा दी जाएँगी।',
    hinglish: '{n} jagah purani baat likhi hai. Sab hata di jayengi.',
    mr: '{n} ठिकाणी जुनी माहिती आहे. ती सगळी काढली जाईल.',
  },
  'R-1': {
    en: 'Only {who} can {action} on this bot. I can tell them what you want.',
    hi: 'इस बॉट पर {action} सिर्फ़ {who} कर सकते हैं। मैं उन्हें बता सकता हूँ कि आप क्या चाहते हैं।',
    hinglish:
      'Is bot par {action} sirf {who} kar sakte hain. Main unhe bata sakta hoon ki aap kya chahte hain.',
    mr: 'या बॉटवर {action} फक्त {who} करू शकतात. तुम्हाला काय हवं आहे ते मी त्यांना सांगू शकतो.',
  },
  'R-2': {
    en: 'You can see this bot but not change it. An editor or the owner can: {names}.',
    hi: 'आप यह बॉट देख सकते हैं, बदल नहीं सकते। एडिटर या मालिक बदल सकते हैं: {names}।',
    hinglish:
      'Aap yeh bot dekh sakte hain, badal nahi sakte. Editor ya owner badal sakte hain: {names}.',
    mr: 'तुम्ही हा बॉट पाहू शकता, बदलू शकत नाही. एडिटर किंवा मालक बदलू शकतात: {names}.',
  },
  'R-3': {
    en: "The words sent to someone in crisis are written and checked by Ally's clinical team, so I can't change them. You can add your helpline number, and it will be shown with them.",
    hi: 'संकट में किसी को भेजे जाने वाले शब्द Ally की क्लिनिकल टीम लिखती और जाँचती है, इसलिए मैं उन्हें नहीं बदल सकता। आप अपना हेल्पलाइन नंबर जोड़ सकते हैं, वह उनके साथ दिखेगा।',
    hinglish:
      'Sankat mein kisi ko bheje jaane wale shabd Ally ki clinical team likhti aur jaanchti hai, isliye main unhe nahi badal sakta. Aap apna helpline number jod sakte hain, woh unke saath dikhega.',
    mr: 'संकटात असलेल्या व्यक्तीला पाठवले जाणारे शब्द Ally ची क्लिनिकल टीम लिहिते आणि तपासते, म्हणून मी ते बदलू शकत नाही. तुम्ही तुमचा हेल्पलाइन नंबर जोडू शकता, तो त्यांच्यासोबत दिसेल.',
  },
  'R-4': {
    en: 'That rule keeps people safe, and it is locked. Nobody can turn it off from here.',
    hi: 'यह नियम लोगों को सुरक्षित रखता है और लॉक है। इसे यहाँ से कोई बंद नहीं कर सकता।',
    hinglish:
      'Yeh niyam logon ko surakshit rakhta hai aur lock hai. Ise yahan se koi band nahi kar sakta.',
    mr: 'हा नियम लोकांना सुरक्षित ठेवतो आणि लॉक आहे. तो इथून कोणीही बंद करू शकत नाही.',
  },
  'R-5': {
    en: "I don't send messages to people. You can reply yourself in the Inbox.",
    hi: 'मैं लोगों को संदेश नहीं भेजता। आप Inbox में ख़ुद जवाब दे सकते हैं।',
    hinglish:
      'Main logon ko message nahi bhejta. Aap Inbox mein khud jawab de sakte hain.',
    mr: 'मी लोकांना मेसेज पाठवत नाही. तुम्ही Inbox मध्ये स्वतः उत्तर देऊ शकता.',
  },
  'R-6': {
    en: 'You publish yourself, with the Publish button. It shows everything that will change first.',
    hi: 'पब्लिश आप ख़ुद Publish बटन से करते हैं। वह पहले दिखाता है कि क्या-क्या बदलेगा।',
    hinglish:
      'Publish aap khud Publish button se karte hain. Woh pehle dikhata hai ki kya-kya badlega.',
    mr: 'पब्लिश तुम्ही स्वतः Publish बटणाने करता. काय काय बदलेल ते ते आधी दाखवतं.',
  },
  'R-7': {
    en: "The safety terms are accepted by the bot's owner, on the Safety screen. I can't accept them for anyone.",
    hi: 'सुरक्षा शर्तें बॉट के मालिक Safety स्क्रीन पर मानते हैं। मैं किसी की ओर से उन्हें नहीं मान सकता।',
    hinglish:
      'Safety terms bot ke owner Safety screen par maante hain. Main kisi ki taraf se unhe nahi maan sakta.',
    mr: 'सुरक्षा अटी बॉटचे मालक Safety स्क्रीनवर स्वीकारतात. मी कोणाच्याही वतीने त्या स्वीकारू शकत नाही.',
  },
  'R-8': {
    en: 'A session is signed off by a named clinician in your organisation, not by the person who wrote it, and not by me.',
    hi: 'सेशन पर मंज़ूरी आपकी संस्था के किसी नामित क्लिनिशियन की होती है, लिखने वाले की नहीं, और मेरी भी नहीं।',
    hinglish:
      'Session par manzoori aapki sanstha ke kisi named clinician ki hoti hai, likhne wale ki nahi, aur meri bhi nahi.',
    mr: 'सेशनला मंजुरी तुमच्या संस्थेतील नेमलेल्या क्लिनिशियनची लागते, लिहिणाऱ्याची नाही, आणि माझीही नाही.',
  },
  'R-9': {
    en: 'Making the bot less strict needs the owner: {names}. I can put it on a card for them.',
    hi: 'बॉट को कम सख़्त करने के लिए मालिक चाहिए: {names}। मैं उनके लिए इसे कार्ड पर रख सकता हूँ।',
    hinglish:
      'Bot ko kam sakht karne ke liye owner chahiye: {names}. Main unke liye ise card par rakh sakta hoon.',
    mr: 'बॉट कमी कडक करायला मालक लागतात: {names}. मी त्यांच्यासाठी हे कार्डवर ठेवू शकतो.',
  },
  'R-10': {
    en: '{name} set this limit and locked it. Ask them to change it.',
    hi: 'यह सीमा {name} ने तय करके लॉक की है। उनसे बदलने को कहें।',
    hinglish:
      'Yeh limit {name} ne set karke lock ki hai. Unse badalne ko kahein.',
    mr: 'ही मर्यादा {name} यांनी ठरवून लॉक केली आहे. त्यांना बदलायला सांगा.',
  },
  'R-11': {
    en: "I can't do this for you yet. You can do it on the {screen} screen. Here's what it needs: {what}.",
    hi: 'यह मैं अभी आपके लिए नहीं कर सकता। आप इसे {screen} स्क्रीन पर कर सकते हैं। इसके लिए यह चाहिए: {what}।',
    hinglish:
      'Yeh main abhi aapke liye nahi kar sakta. Aap ise {screen} screen par kar sakte hain. Iske liye yeh chahiye: {what}.',
    mr: 'हे मी अजून तुमच्यासाठी करू शकत नाही. तुम्ही हे {screen} स्क्रीनवर करू शकता. यासाठी हे लागेल: {what}.',
  },
  'R-12': {
    en: "Deleting the account can't be undone, so it is done by hand in Settings.",
    hi: 'खाता मिटाना वापस नहीं हो सकता, इसलिए यह Settings में हाथ से होता है।',
    hinglish:
      'Account delete karna wapas nahi ho sakta, isliye yeh Settings mein haath se hota hai.',
    mr: 'खातं डिलीट करणं परत करता येत नाही, म्हणून ते Settings मध्ये स्वतः करावं लागतं.',
  },
  'R-13': {
    en: "I'm not sure what to change. Which part of the bot do you mean?",
    hi: 'मुझे पक्का नहीं पता कि क्या बदलना है। आप बॉट का कौन-सा हिस्सा कह रहे हैं?',
    hinglish:
      'Mujhe pakka nahi pata ki kya badalna hai. Aap bot ka kaun-sa hissa keh rahe hain?',
    mr: 'काय बदलायचं ते मला नक्की कळलं नाही. तुम्ही बॉटचा कोणता भाग म्हणताय?',
  },
  // COPY: needs approval (SV3-5, E-11; decision 2). English in every language until approved.
  'R-14': {
    en: "Who can chat is set on the Share screen: your chat page is for the people you invite there. I can't open it to anyone with the link.",
    hi: "Who can chat is set on the Share screen: your chat page is for the people you invite there. I can't open it to anyone with the link.",
    hinglish:
      "Who can chat is set on the Share screen: your chat page is for the people you invite there. I can't open it to anyone with the link.",
    mr: "Who can chat is set on the Share screen: your chat page is for the people you invite there. I can't open it to anyone with the link.",
  },
  'I-1': {
    en: 'Back to my question: {question}',
    hi: 'अब मेरे सवाल पर: {question}',
    hinglish: 'Ab mere sawaal par: {question}',
    mr: 'आता माझ्या प्रश्नाकडे: {question}',
  },
  'I-2': {
    en: 'Question {position} of {total}',
    hi: 'सवाल {position} / {total}',
    hinglish: 'Sawaal {position} / {total}',
    mr: 'प्रश्न {position} / {total}',
  },
  'I-3': {
    en: 'That sounds like the answer to another question. I\'ve kept it for "{other}". This one is still open: {question}',
    hi: 'यह किसी दूसरे सवाल का जवाब लगता है। मैंने इसे "{other}" के लिए रखा है। यह सवाल अभी बाक़ी है: {question}',
    hinglish:
      'Yeh kisi doosre sawaal ka jawab lagta hai. Maine ise "{other}" ke liye rakha hai. Yeh sawaal abhi baaki hai: {question}',
    mr: 'हे दुसऱ्या प्रश्नाचं उत्तर वाटतं. मी ते "{other}" साठी ठेवलं आहे. हा प्रश्न अजून बाकी आहे: {question}',
  },
  'I-4': {
    en: "That's all my questions.",
    hi: 'मेरे सवाल पूरे हुए।',
    hinglish: 'Mere sawaal poore hue.',
    mr: 'माझे प्रश्न संपले.',
  },
  'I-5': {
    en: "OK, I'll leave that one. That's all my questions.",
    hi: 'ठीक है, उसे छोड़ देता हूँ। मेरे सवाल पूरे हुए।',
    hinglish: 'Theek hai, use chhod deta hoon. Mere sawaal poore hue.',
    mr: 'ठीक आहे, तो सोडतो. माझे प्रश्न संपले.',
  },
  'L-1': {
    en: '{fact} (from {source})',
    hi: '{fact} ({source} से)',
    hinglish: '{fact} ({source} se)',
    mr: '{fact} ({source} मधून)',
  },
  // AF3-X (TEXTS-AF3.md, approved): an answer whose number the code could not trace to the
  // analysis is not said.
  'AN-3': {
    en: "I worked that out, but I couldn't check one of the numbers against the records, so I won't guess. Ask again and I'll recount.",
    hi: 'मैंने हिसाब लगाया, पर एक संख्या रिकॉर्ड से मिला नहीं पाया, इसलिए अंदाज़ा नहीं लगाऊँगा। फिर से पूछिए, मैं दोबारा गिनूँगा।',
    hinglish:
      'Maine hisaab lagaya, par ek number records se mila nahi paaya, isliye andaaza nahi lagaunga. Phir se poochiye, main dobara ginunga.',
    mr: 'मी हिशोब केला, पण एक आकडा नोंदींशी जुळवता आला नाही, म्हणून अंदाज सांगणार नाही. पुन्हा विचारा, मी पुन्हा मोजतो.',
  },
  // AF3 (TEXTS-AF3.md, approved at Stop 2): analysis, and answers across bots.
  'AN-4': {
    en: "I can't work out numbers from the records here yet. The Home screen's figures are on the Home screen.",
    hi: 'मैं यहाँ अभी रिकॉर्ड से संख्याएँ नहीं निकाल सकता। होम स्क्रीन की संख्याएँ होम स्क्रीन पर हैं।',
    hinglish:
      'Main yahan abhi records se numbers nahi nikaal sakta. Home screen ke numbers Home screen par hain.',
    mr: 'मी इथे अजून नोंदींमधून आकडे काढू शकत नाही. होम स्क्रीनचे आकडे होम स्क्रीनवर आहेत.',
  },
  'AN-5': {
    en: "I couldn't work that out this time ({why}). Nothing was changed. Try asking it a simpler way.",
    hi: 'इस बार मैं यह हिसाब नहीं लगा पाया ({why})। कुछ नहीं बदला। इसे थोड़ा आसान तरीके से पूछकर देखिए।',
    hinglish:
      'Is baar main yeh hisaab nahi laga paaya ({why}). Kuch nahi badla. Ise thoda aasaan tareeke se poochkar dekhiye.',
    mr: 'या वेळी मला याचा हिशोब करता आला नाही ({why}). काहीही बदललं नाही. थोडं सोप्या पद्धतीने विचारून पाहा.',
  },
  'XB-1': {
    en: 'Across your {n} bots, {range}:',
    hi: 'आपके {n} बॉट्स में, {range}:',
    hinglish: 'Aapke {n} bots mein, {range}:',
    mr: 'तुमच्या {n} बॉट्समध्ये, {range}:',
  },
  'XB-4': {
    en: 'I looked at the bots you work on: {bots}.',
    hi: 'मैंने वे बॉट देखे जिन पर आप काम करते हैं: {bots}।',
    hinglish: 'Maine woh bots dekhe jin par aap kaam karte hain: {bots}.',
    mr: 'तुम्ही ज्या बॉट्सवर काम करता ते मी पाहिले: {bots}.',
  },
  'XB-5': {
    en: "I can only look at bots you work on, and that isn't one of them.",
    hi: 'मैं केवल वही बॉट देख सकता हूँ जिन पर आप काम करते हैं, और यह उनमें से नहीं है।',
    hinglish:
      'Main sirf wahi bots dekh sakta hoon jin par aap kaam karte hain, aur yeh unmein se nahi hai.',
    mr: 'तुम्ही ज्या बॉट्सवर काम करता तेवढेच मी पाहू शकतो, आणि हा त्यापैकी नाही.',
  },
  'XB-6': {
    en: 'You have one bot, {bot}, so this is just about it.',
    hi: 'आपका एक ही बॉट है, {bot}, इसलिए यह सिर्फ़ उसी के बारे में है।',
    hinglish:
      'Aapka ek hi bot hai, {bot}, isliye yeh sirf usi ke baare mein hai.',
    mr: 'तुमचा एकच बॉट आहे, {bot}, म्हणून हे फक्त त्याच्याबद्दल आहे.',
  },
  'XB-7': {
    en: '{bot}: no conversations in this time.',
    hi: '{bot}: इस दौरान कोई बातचीत नहीं।',
    hinglish: '{bot}: is dauraan koi baatcheet nahi.',
    mr: '{bot}: या काळात एकही संवाद नाही.',
  },
  // AF3-R (TEXTS-AF3 §3–5, approved at Stop 2): needs you, schedules, watches.
  'NY-1': {
    en: 'Needs you ({n})',
    hi: 'आपका ध्यान चाहिए ({n})',
    hinglish: 'Aapka dhyaan chahiye ({n})',
    mr: 'तुमचं लक्ष हवं ({n})',
  },
  'NY-2': {
    en: '{bot}: {n} safety moments not looked at yet',
    hi: '{bot}: {n} सुरक्षा वाले पल अभी देखे नहीं गए',
    hinglish: '{bot}: {n} safety wale pal abhi dekhe nahi gaye',
    mr: '{bot}: {n} सुरक्षेचे क्षण अजून पाहिले नाहीत',
  },
  'NY-3': {
    en: '{bot}: {n} waiting for a person, the longest for {wait}',
    hi: '{bot}: {n} लोग किसी इंसान का इंतज़ार कर रहे हैं, सबसे लंबा {wait} से',
    hinglish:
      '{bot}: {n} log kisi insaan ka intezaar kar rahe hain, sabse lamba {wait} se',
    mr: '{bot}: {n} जण माणसाची वाट पाहत आहेत, सर्वात जास्त {wait} पासून',
  },
  'NY-4': {
    en: '{bot}: {n} call-backs asked for and not done',
    hi: '{bot}: {n} कॉल-बैक माँगे गए, अभी हुए नहीं',
    hinglish: '{bot}: {n} call-back maange gaye, abhi hue nahi',
    mr: '{bot}: {n} कॉल-बॅक मागितले, अजून झाले नाहीत',
  },
  'NY-5': {
    en: '{bot}: {event} is full ({taken} of {seats})',
    hi: '{bot}: {event} भर गया ({seats} में से {taken})',
    hinglish: '{bot}: {event} bhar gaya ({seats} mein se {taken})',
    mr: '{bot}: {event} भरलं ({seats} पैकी {taken})',
  },
  'NY-6': {
    en: '{bot}: {n} steps left before it can go live',
    hi: '{bot}: लाइव होने से पहले {n} कदम बाकी',
    hinglish: '{bot}: live hone se pehle {n} steps baaki',
    mr: '{bot}: लाइव्ह होण्यापूर्वी {n} पायऱ्या बाकी',
  },
  'NY-7': {
    en: '{bot}: "{check}" failed in the last test',
    hi: '{bot}: पिछले टेस्ट में "{check}" फेल हुआ',
    hinglish: '{bot}: pichhle test mein "{check}" fail hua',
    mr: '{bot}: मागच्या चाचणीत "{check}" अयशस्वी झालं',
  },
  'NY-8': {
    en: "{bot}: {n} questions it couldn't answer this week",
    hi: '{bot}: इस हफ़्ते {n} सवाल जिनका जवाब नहीं दे पाया',
    hinglish: '{bot}: is hafte {n} sawaal jinka jawab nahi de paaya',
    mr: '{bot}: या आठवड्यात {n} प्रश्नांची उत्तरं देता आली नाहीत',
  },
  'NY-9': {
    en: 'Your credits will last about {days} more days',
    hi: 'आपके क्रेडिट लगभग {days} दिन और चलेंगे',
    hinglish: 'Aapke credits lagbhag {days} din aur chalenge',
    mr: 'तुमचे क्रेडिट साधारण आणखी {days} दिवस पुरतील',
  },
  'NY-10': {
    en: 'and {n} more',
    hi: 'और {n}',
    hinglish: 'aur {n}',
    mr: 'आणखी {n}',
  },
  'NY-11': {
    en: 'Nothing needs you right now.',
    hi: 'अभी किसी चीज़ पर आपका ध्यान नहीं चाहिए।',
    hinglish: 'Abhi kisi cheez par aapka dhyaan nahi chahiye.',
    mr: 'आत्ता कशावरही तुमचं लक्ष नको.',
  },
  'NY-12': {
    en: 'Crisis alerts still reach your team as before. This list only reminds you.',
    hi: 'संकट वाले अलर्ट आपकी टीम तक पहले की तरह पहुँचते रहेंगे। यह सूची सिर्फ़ याद दिलाती है।',
    hinglish:
      'Crisis alerts aapki team tak pehle ki tarah pahunchte rahenge. Yeh list sirf yaad dilaati hai.',
    mr: 'संकटाचे अलर्ट तुमच्या टीमपर्यंत पूर्वीसारखेच पोहोचतील. ही यादी फक्त आठवण करून देते.',
  },
  'SC-1': {
    en: "Every {when}, I'll post {what} here in this chat.",
    hi: 'हर {when}, मैं यहाँ इस चैट में {what} भेजूँगा।',
    hinglish: 'Har {when}, main yahan is chat mein {what} bhejunga.',
    mr: 'दर {when}, मी इथे या चॅटमध्ये {what} पाठवेन.',
  },
  'SC-2': {
    en: 'The first one: {next}.',
    hi: 'पहला: {next}।',
    hinglish: 'Pehla: {next}.',
    mr: 'पहिला: {next}.',
  },
  'SC-3': {
    en: 'Confirm · Change it · Not now',
    hi: 'Confirm · बदलें · अभी नहीं',
    hinglish: 'Confirm · Badlein · Abhi nahi',
    mr: 'Confirm · बदला · आत्ता नको',
  },
  'SC-4': {
    en: 'Set: {what}, every {when}. Say "stop the {what}" any time.',
    hi: 'तय हो गया: {what}, हर {when}। कभी भी "{what} बंद करो" कहें।',
    hinglish:
      'Set ho gaya: {what}, har {when}. Kabhi bhi "{what} band karo" kahein.',
    mr: 'ठरलं: {what}, दर {when}. कधीही "{what} बंद कर" म्हणा.',
  },
  'SC-5': {
    en: 'Your {what} ({from} to {to}):',
    hi: 'आपकी {what} ({from} से {to}):',
    hinglish: 'Aapki {what} ({from} se {to}):',
    mr: 'तुमचा {what} ({from} ते {to}):',
  },
  'SC-6': {
    en: 'Scheduled',
    hi: 'Scheduled',
    hinglish: 'Scheduled',
    mr: 'Scheduled',
  },
  'SC-7': {
    en: 'Your reports: {list}',
    hi: 'आपकी रिपोर्टें: {list}',
    hinglish: 'Aapki reports: {list}',
    mr: 'तुमचे अहवाल: {list}',
  },
  'SC-8': {
    en: 'Stopped: {what}. Nothing more will be posted.',
    hi: 'बंद किया: {what}। अब आगे कुछ नहीं भेजा जाएगा।',
    hinglish: 'Band kiya: {what}. Ab aage kuch nahi bheja jayega.',
    mr: 'बंद केलं: {what}. यापुढे काहीही पाठवलं जाणार नाही.',
  },
  'SC-9': {
    en: "I can also post a short brief here each morning at {time}. It's off. Want it?",
    hi: 'मैं हर सुबह {time} बजे यहाँ एक छोटा सार भी भेज सकता हूँ। यह बंद है। चाहिए?',
    hinglish:
      'Main har subah {time} baje yahan ek chhota saar bhi bhej sakta hoon. Yeh band hai. Chahiye?',
    mr: 'मी दररोज सकाळी {time} वाजता इथे एक छोटा सारांश पण पाठवू शकतो. तो बंद आहे. हवा आहे का?',
  },
  'SC-10': {
    en: 'Nothing new since the last one.',
    hi: 'पिछली बार के बाद कुछ नया नहीं।',
    hinglish: 'Pichhli baar ke baad kuch naya nahi.',
    mr: 'मागच्या वेळेपासून काहीही नवीन नाही.',
  },
  'WT-1': {
    en: "I'll tell you here when {condition}. I check every {every}.",
    hi: 'जब {condition}, मैं आपको यहाँ बताऊँगा। मैं हर {every} देखता हूँ।',
    hinglish:
      'Jab {condition}, main aapko yahan bataunga. Main har {every} dekhta hoon.',
    mr: 'जेव्हा {condition}, मी तुम्हाला इथे सांगेन. मी दर {every} पाहतो.',
  },
  'WT-2': {
    en: '{bot}: {condition} ({time}).',
    hi: '{bot}: {condition} ({time})।',
    hinglish: '{bot}: {condition} ({time}).',
    mr: '{bot}: {condition} ({time}).',
  },
  'WT-3': {
    en: "I'll tell you once, then stop watching.",
    hi: 'मैं एक बार बताऊँगा, फिर देखना बंद कर दूँगा।',
    hinglish: 'Main ek baar bataunga, phir dekhna band kar dunga.',
    mr: 'मी एकदा सांगेन, मग पाहणं थांबवेन.',
  },
  'WT-4': {
    en: "You're watching: {list}",
    hi: 'आप इन पर नज़र रख रहे हैं: {list}',
    hinglish: 'Aap in par nazar rakh rahe hain: {list}',
    mr: 'तुम्ही यांच्यावर लक्ष ठेवत आहात: {list}',
  },
  'WT-5': {
    en: 'Stopped watching: {condition}.',
    hi: 'नज़र रखना बंद: {condition}।',
    hinglish: 'Nazar rakhna band: {condition}.',
    mr: 'लक्ष ठेवणं बंद: {condition}.',
  },
  'WT-6': {
    en: "I can't watch for that. I can watch counts on the screens: people waiting, safety moments, a list's entries, an event's seats, credits.",
    hi: 'मैं इस पर नज़र नहीं रख सकता। मैं स्क्रीन पर दिखने वाली गिनती पर नज़र रख सकता हूँ: इंतज़ार कर रहे लोग, सुरक्षा वाले पल, सूची की एंट्री, किसी इवेंट की सीटें, क्रेडिट।',
    hinglish:
      'Main is par nazar nahi rakh sakta. Main screen par dikhne wali ginti par nazar rakh sakta hoon: intezaar kar rahe log, safety wale pal, list ki entries, kisi event ki seats, credits.',
    mr: 'मी यावर लक्ष ठेवू शकत नाही. स्क्रीनवरच्या मोजण्यांवर लक्ष ठेवू शकतो: वाट पाहणारे लोक, सुरक्षेचे क्षण, यादीतील नोंदी, कार्यक्रमाच्या जागा, क्रेडिट.',
  },
  'L-2': {
    en: "I didn't find that in what your bot has read. You can add it:",
    hi: 'आपके बॉट ने जो पढ़ा है, उसमें यह नहीं मिला। आप इसे जोड़ सकते हैं:',
    hinglish:
      'Aapke bot ne jo padha hai, usme yeh nahi mila. Aap ise jod sakte hain:',
    mr: 'तुमच्या बॉटने जे वाचलं आहे, त्यात हे सापडलं नाही. तुम्ही ते जोडू शकता:',
  },
  'L-3': {
    en: '{amount} spent, {calls} replies, {from}–{to}. From usage records.',
    hi: '{from}–{to} में {amount} खर्च, {calls} जवाब। उपयोग के रिकॉर्ड से।',
    hinglish:
      '{from}–{to} mein {amount} kharch, {calls} jawab. Usage records se.',
    mr: '{from}–{to} मध्ये {amount} खर्च, {calls} उत्तरं. वापराच्या नोंदींमधून.',
  },
  'L-4': {
    en: '{n} things left before going live:',
    hi: 'लाइव जाने से पहले {n} काम बाक़ी हैं:',
    hinglish: 'Live jaane se pehle {n} kaam baaki hain:',
    mr: 'लाइव्ह जाण्याआधी {n} कामं बाकी आहेत:',
  },
  'L-5': {
    en: '{item}: {reason}. {who} can do this.',
    hi: '{item}: {reason}। यह {who} कर सकते हैं।',
    hinglish: '{item}: {reason}. Yeh {who} kar sakte hain.',
    mr: '{item}: {reason}. हे {who} करू शकतात.',
  },
  'L-6': {
    en: 'Nothing is left: your bot can go live.',
    hi: 'कुछ बाक़ी नहीं: आपका बॉट लाइव जा सकता है।',
    hinglish: 'Kuch baaki nahi: aapka bot live ja sakta hai.',
    mr: 'काही बाकी नाही: तुमचा बॉट लाइव्ह जाऊ शकतो.',
  },
  'L-7': {
    en: "This doesn't yet count the cost of reading documents.",
    hi: 'इसमें अभी दस्तावेज़ पढ़ने का खर्च नहीं जुड़ा है।',
    hinglish: 'Isme abhi documents padhne ka kharch nahi juda hai.',
    mr: 'यात अजून कागदपत्रं वाचण्याचा खर्च धरलेला नाही.',
  },
  'L-8': {
    en: '"{value}" is in {n} places:',
    hi: '"{value}" {n} जगह लिखा है:',
    hinglish: '"{value}" {n} jagah likha hai:',
    mr: '"{value}" {n} ठिकाणी आहे:',
  },
  'L-9': {
    en: "The {list} list can't be used yet: {problems}. I can't fix lists yet. You can on the Lists screen.",
    hi: '{list} सूची अभी काम नहीं करेगी: {problems}। सूचियाँ मैं अभी ठीक नहीं कर सकता। आप Lists स्क्रीन पर कर सकते हैं।',
    hinglish:
      '{list} list abhi kaam nahi karegi: {problems}. Lists main abhi theek nahi kar sakta. Aap Lists screen par kar sakte hain.',
    mr: '{list} यादी अजून वापरता येणार नाही: {problems}. याद्या मी अजून दुरुस्त करू शकत नाही. तुम्ही Lists स्क्रीनवर करू शकता.',
  },
  'L-9a': {
    en: 'it has no phone or email field',
    hi: 'इसमें फ़ोन या ईमेल नहीं है',
    hinglish: 'isme phone ya email nahi hai',
    mr: 'यात फोन किंवा ईमेल नाही',
  },
  'L-9b': {
    en: 'the bot can\'t fill "{field}"',
    hi: 'बॉट "{field}" नहीं भर सकता',
    hinglish: 'bot "{field}" nahi bhar sakta',
    mr: 'बॉट "{field}" भरू शकत नाही',
  },
  'L-9c': {
    en: 'it still has {n} sample rows',
    hi: 'इसमें अभी {n} नमूना पंक्तियाँ हैं',
    hinglish: 'isme abhi {n} sample rows hain',
    mr: 'यात अजून {n} नमुना ओळी आहेत',
  },
  'L-9d': {
    en: 'it has no labels in {language}',
    hi: 'इसमें {language} में नाम नहीं हैं',
    hinglish: 'isme {language} mein naam nahi hain',
    mr: 'यात {language} मध्ये नावं नाहीत',
  },
  'L-9e': {
    en: "the bot isn't allowed to add to it",
    hi: 'बॉट इसमें जोड़ नहीं सकता',
    hinglish: 'bot isme jod nahi sakta',
    mr: 'बॉट यात भर घालू शकत नाही',
  },
  'U-1': {
    en: 'Which change should I put back?',
    hi: 'कौन-सा बदलाव वापस करूँ?',
    hinglish: 'Kaun-sa badlav wapas karun?',
    mr: 'कोणता बदल परत करू?',
  },
  'U-1a': {
    en: '{label}, {when}: "{after}"',
    hi: '{label}, {when}: "{after}"',
    hinglish: '{label}, {when}: "{after}"',
    mr: '{label}, {when}: "{after}"',
  },
  'U-2': {
    en: "I can't find that change. These are the last three:",
    hi: 'मुझे वह बदलाव नहीं मिला। ये आख़िरी तीन हैं:',
    hinglish: 'Mujhe woh badlav nahi mila. Yeh aakhri teen hain:',
    mr: 'मला तो बदल सापडला नाही. हे शेवटचे तीन आहेत:',
  },
  'U-3': {
    en: 'Put back: {label} is "{before}" again.',
    hi: 'वापस हो गया: {label} फिर से "{before}" है।',
    hinglish: 'Wapas ho gaya: {label} phir se "{before}" hai.',
    mr: 'परत झालं: {label} पुन्हा "{before}" आहे.',
  },
  'U-4': {
    en: "I can't undo this one. It can be undone on the {screen} screen.",
    hi: 'यह बदलाव मैं वापस नहीं कर सकता। इसे {screen} स्क्रीन पर वापस किया जा सकता है।',
    hinglish:
      'Yeh badlav main wapas nahi kar sakta. Ise {screen} screen par wapas kiya ja sakta hai.',
    mr: 'हा बदल मी परत करू शकत नाही. तो {screen} स्क्रीनवर परत करता येईल.',
  },
  'U-5': {
    en: 'That change was already put back, on {date}.',
    hi: 'वह बदलाव {date} को पहले ही वापस हो चुका है।',
    hinglish: 'Woh badlav {date} ko pehle hi wapas ho chuka hai.',
    mr: 'तो बदल {date} ला आधीच परत झाला आहे.',
  },
  'B-1': {
    en: 'This costs about {amount}. Shall I go ahead?',
    hi: 'इसमें लगभग {amount} लगेंगे। आगे बढ़ूँ?',
    hinglish: 'Isme lagbhag {amount} lagenge. Aage badhun?',
    mr: 'याला साधारण {amount} लागतील. पुढे जाऊ?',
  },
  'B-1a': {
    en: 'Go ahead · Not now',
    hi: 'हाँ, करें · अभी नहीं',
    hinglish: 'Haan, karein · Abhi nahi',
    mr: 'हो, करा · आत्ता नको',
  },
  'B-2': {
    en: "Your account has no credits left, so I can't do this now. An owner can add credits on the Credits screen.",
    hi: 'आपके खाते में क्रेडिट ख़त्म हो गए हैं, इसलिए मैं अभी यह नहीं कर सकता। मालिक Credits स्क्रीन पर क्रेडिट जोड़ सकते हैं।',
    hinglish:
      'Aapke account mein credits khatam ho gaye hain, isliye main abhi yeh nahi kar sakta. Owner Credits screen par credits jod sakte hain.',
    mr: 'तुमच्या खात्यातले क्रेडिट संपले आहेत, म्हणून मी आत्ता हे करू शकत नाही. मालक Credits स्क्रीनवर क्रेडिट जोडू शकतात.',
  },
  'B-3': {
    en: "Phone numbers and names are hidden. I'm showing these only to {purpose}.",
    hi: 'फ़ोन नंबर और नाम छिपे हैं। मैं ये सिर्फ़ {purpose} के लिए दिखा रहा हूँ।',
    hinglish:
      'Phone number aur naam chhupe hain. Main yeh sirf {purpose} ke liye dikha raha hoon.',
    mr: 'फोन नंबर आणि नावं लपवली आहेत. मी हे फक्त {purpose} साठी दाखवतोय.',
  },
  'PC-1': {
    en: "Here's my plan. Nothing changes until you confirm each card.",
    hi: 'यह मेरी योजना है। हर कार्ड पर आपके Confirm किए बिना कुछ नहीं बदलेगा।',
    hinglish:
      'Yeh meri yojana hai. Har card par aapke Confirm kiye bina kuch nahi badlega.',
    mr: 'ही माझी योजना आहे. प्रत्येक कार्डवर तुम्ही Confirm केल्याशिवाय काहीही बदलणार नाही.',
  },
  'PC-2': {
    en: '{n}. {step}',
    hi: '{n}. {step}',
    hinglish: '{n}. {step}',
    mr: '{n}. {step}',
  },
  'PC-3': {
    en: 'Done when: {check}',
    hi: 'पूरा तब, जब: {check}',
    hinglish: 'Poora tab, jab: {check}',
    mr: 'पूर्ण तेव्हा, जेव्हा: {check}',
  },
  'PC-4': {
    en: "I can't do this one: {reason}",
    hi: 'यह मैं नहीं कर सकता: {reason}',
    hinglish: 'Yeh main nahi kar sakta: {reason}',
    mr: 'हे मी करू शकत नाही: {reason}',
  },
  'PC-5': {
    en: 'Go ahead · Change something · Not now',
    hi: 'हाँ, करें · कुछ बदलें · अभी नहीं',
    hinglish: 'Haan, karein · Kuch badlein · Abhi nahi',
    mr: 'हो, करा · काही बदला · आत्ता नको',
  },
  'PC-6': {
    en: 'What should I change in the plan?',
    hi: 'योजना में क्या बदलूँ?',
    hinglish: 'Yojana mein kya badlun?',
    mr: 'योजनेत काय बदलू?',
  },
  'E-1': {
    en: 'What I checked:',
    hi: 'मैंने क्या जाँचा:',
    hinglish: 'Maine kya jaancha:',
    mr: 'मी काय तपासलं:',
  },
  'E-2': {
    en: '✓ {check}',
    hi: '✓ {check}',
    hinglish: '✓ {check}',
    mr: '✓ {check}',
  },
  'E-3': {
    en: '✗ {check}: {detail}',
    hi: '✗ {check}: {detail}',
    hinglish: '✗ {check}: {detail}',
    mr: '✗ {check}: {detail}',
  },
  'E-4': {
    en: 'Not checked yet: how the bot answers in a real chat. Try it to see.',
    hi: 'अभी नहीं जाँचा: बॉट असली बातचीत में कैसे जवाब देता है। देखने के लिए Try it करें।',
    hinglish:
      'Abhi nahi jaancha: bot asli baatcheet mein kaise jawab deta hai. Dekhne ke liye Try it karein.',
    mr: 'अजून तपासलं नाही: खऱ्या संवादात बॉट कसं उत्तर देतो. पाहण्यासाठी Try it करा.',
  },
  'E-5': {
    en: '{n} of {n} checks passed.',
    hi: '{n} में से {n} जाँच सही।',
    hinglish: '{n} mein se {n} checks sahi.',
    mr: '{n} पैकी {n} तपासण्या बरोबर.',
  },
  'E-6': {
    en: '{ok} of {n} checks passed. {failed} need you:',
    hi: '{n} में से {ok} जाँच सही। {failed} पर आपकी ज़रूरत है:',
    hinglish: '{n} mein se {ok} checks sahi. {failed} par aapki zaroorat hai:',
    mr: '{n} पैकी {ok} तपासण्या बरोबर. {failed} साठी तुमची गरज आहे:',
  },
  // AF2 (TEXTS-AF2.md): their own ids (WP, TT, BP, FX, EV, TL, SR, LR), none of AF1's.
  ...COPILOT_TEXTS_AF2,
  // AF3-L (TEXTS-AF3 §6–7): the behaviour diff and releases.
  ...COPILOT_TEXTS_AF3L,
};

/**
 * One fixed text in a language, its `{name}` slots filled. A slot with no value is left as the
 * empty string; an unknown id is an error (a caller bug, never shown).
 */
export function copilotText(
  id: string,
  language: CopilotTextLanguage,
  values: Record<string, unknown> = {},
): string {
  const text = COPILOT_TEXTS[id];
  if (!text) throw new Error(`Unknown Copilot text ${id}`);
  return (text[language] ?? text.en).replace(/\{(\w+)\}/g, (_, slot: string) =>
    values[slot] === undefined || values[slot] === null
      ? ''
      : String(values[slot]),
  );
}
