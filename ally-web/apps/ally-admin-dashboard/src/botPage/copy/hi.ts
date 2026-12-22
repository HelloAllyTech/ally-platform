import type { BotPageCopy } from "./en";

/** The bot page's own words, in Hindi. To be reviewed by a native speaker before launch. */
export const hi: BotPageCopy = {
  lang: "hi",
  start: "शुरू करें",
  poweredBy: "Ally द्वारा संचालित",
  loading: "लोड हो रहा है…",
  cover: {
    privateNote: "यह चैट केवल आमंत्रित लोगों के लिए है।",
    organisationNote: "संगठन के सदस्यों के लिए। पहले आपको अपना कार्य ईमेल पुष्टि करना होगा।",
    // needs review: drafted in chunk 20d, not yet checked by a Hindi speaker.
    coverAlt: "{business} की कवर तस्वीर",
  },
  access: {
    emailTitle: "अपना ईमेल पुष्टि करें",
    emailHelp: "हम इस पते पर 6 अंकों का कोड भेजेंगे।",
    emailLabel: "ईमेल पता",
    emailPlaceholder: "aap@example.com",
    sendCode: "कोड भेजें",
    codeTitle: "अपना कोड डालें",
    codeHelp:
      "अगर {email} इस चैट का उपयोग कर सकता है, तो कोड भेज दिया गया है। यह 10 मिनट तक मान्य है।",
    codeLabel: "6 अंकों का कोड",
    verify: "आगे बढ़ें",
    resend: "नया कोड भेजें",
    resendIn: "{seconds} सेकंड में नया कोड भेजें",
    changeEmail: "दूसरा ईमेल इस्तेमाल करें",
    noCode:
      "कोड नहीं मिला? यह कोड सिर्फ़ उन्हीं लोगों को मिलता है जिन्हें इस चैट का एक्सेस दिया गया है। वह ईमेल पता आज़माएँ जिससे आपको एक्सेस मिला है।",
    invalidEmail: "सही ईमेल पता डालें।",
    // WA-C §4. COPY: approved 2 Dec 2026 (TEXTS-WA-C.md); needs a native speaker's check.
    whatsappContinue: "WhatsApp से आगे बढ़ें",
    whatsappOr: "या अपना ईमेल इस्तेमाल करें",
    whatsappTitle: "WhatsApp में संदेश भेजें",
    whatsappHelp:
      "WhatsApp एक तैयार संदेश के साथ खुलेगा। भेजें दबाएँ, फिर यहाँ वापस आएँ। यह पेज अपने-आप आगे बढ़ जाएगा।",
    whatsappOpen: "WhatsApp खोलें",
    whatsappWaiting: "आपके संदेश का इंतज़ार है…",
    whatsappExpired: 'समय खत्म हो गया। फिर से "WhatsApp से आगे बढ़ें" दबाएँ।',
    whatsappUseEmail: "इसके बजाय ईमेल इस्तेमाल करें",
    youreIn: "आप जुड़ गए हैं, {name}",
    youreInNoName: "आप जुड़ गए हैं",
    chatOnWhatsApp: "इसके बजाय WhatsApp पर चैट करें",
  },
  prechat: {
    progress: "प्रश्न {n} / {total}",
    next: "आगे",
    back: "पीछे",
    finish: "चैट शुरू करें",
    optional: "वैकल्पिक",
    required: "कृपया इस प्रश्न का उत्तर दें।",
    choose: "एक चुनें",
    agree: "मैं सहमत हूँ",
  },
  chat: {
    inputLabel: "आपका संदेश",
    placeholder: "अपना प्रश्न लिखें…",
    send: "भेजें",
    newChat: "नई चैट",
    suggested: "आप पूछ सकते हैं",
    sources: "स्रोत",
    you: "आप",
    signedInAs: "{email} के रूप में साइन इन",
    // needs review: RX1 G2, not yet checked by a Hindi speaker.
    signOut: "साइन आउट करें",
    /** CR4 C5-C7 (approved). */
    share: {
      left: "आपके हिस्से का {pct}% बाकी है",
      underOne: "आपके हिस्से का 1% से कम बाकी है",
      usedUp:
        "आपने इस बॉट के लिए अपना हिस्सा पूरा इस्तेमाल कर लिया है। कृपया और जोड़ने के लिए {organisation} से कहें।",
    },
    /** TF1 round 2 (Saathi B-2). COPY: needs approval. */
    yourName: "आपका नाम: {name}",
    removeName: "हटाएँ",
    /** TF1 round 2 (Sahyog N-14). COPY: needs approval (TF1 round 2). */
    notSent: "नहीं भेजा गया",
    sendAgain: "फिर से भेजें",
    tooLong: "{count} / {max} अक्षर",
    // needs review: drafted in chunk 20d, not yet checked by a Hindi speaker.
    headerIdle: "{name} की अपनी जानकारी से जवाब",
    // needs review: drafted in chunk 20d, not yet checked by a Hindi speaker.
    typing: "लिख रहे हैं…",
    // needs review: drafted in chunk 11a, not yet checked by a Hindi speaker.
    talkToPerson: "किसी व्यक्ति से बात करें",
    /** COPY: needs approval (and a native speaker's check). */
    start: {
      heading: "हम इनमें मदद कर सकते हैं",
      orAsk: "या पूछें",
      book: { title: "{item} बुक करें", sub: "दिन और समय चुनें", send: "मुझे {item} बुक करना है।" },
      callback: {
        title: "हमसे कॉल करवाएँ",
        sub: "अपना नंबर दें, हम आपको कॉल करेंगे",
        send: "कृपया मुझे वापस कॉल करें।",
      },
      request: { title: "{list}", sub: "यहाँ पूछें", send: "मुझे {list} में मदद चाहिए।" },
      browse: {
        title: "{list}",
        sub: "देखें हम क्या देते हैं",
        send: "मुझे अपने {list} के बारे में बताएँ।",
      },
      // COPY: needs approval and a reader's check (RX1 K30, Ally-drafted Hindi)
      browseSubs: {
        service_locations: "अपने पास की जगह खोजें",
        support_groups: "जुड़ने के लिए समूह खोजें",
        support_contacts: "किससे बात करें, यह जानें",
        mh_resources: "पढ़ने और देखने की चीज़ें",
        ways_to_give: "देखें आप कैसे मदद कर सकते हैं",
        volunteer_shifts: "खाली शिफ़्ट देखें",
        opportunities: "देखें अभी क्या खुला है",
        updates: "देखें क्या नया है",
      } as Record<string, string>,
      image: {
        title: "फ़ोटो देखें",
        sub: "हम आपको दिखाएँगे",
        send: "क्या आप मुझे कुछ फ़ोटो दिखा सकते हैं?",
      },
      video: {
        title: "वीडियो देखें",
        sub: "यहीं चलेगा",
        send: "क्या आप मुझे एक वीडियो दिखा सकते हैं?",
      },
      audio: {
        title: "रिकॉर्डिंग सुनें",
        sub: "यहीं चलेगी",
        send: "क्या आप मुझे एक रिकॉर्डिंग सुना सकते हैं?",
      },
      document: {
        title: "दस्तावेज़ पाएँ",
        sub: "हम फ़ाइल भेजेंगे",
        send: "आप मुझे कौन से दस्तावेज़ भेज सकते हैं?",
      },
      one: { sub: "हम इसे यहीं भेजेंगे", send: 'क्या आप मुझे "{title}" भेज सकते हैं?' },
      person: { title: "किसी व्यक्ति से बात करें", sub: "{business} से कोई जवाब देगा" },
    },
    joined: "{sender} चैट में शामिल हुए हैं।",
    backToAssistant: "अब आप फिर से बॉट से बात कर रहे हैं।",
    // needs review: drafted in chunk Q2a, not yet checked by a Hindi speaker.
    feedback: {
      question: "क्या यह मददगार था?",
      up: "मददगार",
      down: "मददगार नहीं",
      whatWrong: "क्या गलत था?",
      reasons: {
        wrong_info: "गलत जानकारी",
        not_answered: "मेरे सवाल का जवाब नहीं दिया",
        other: "कुछ और",
      },
      notePlaceholder: "और बताएँ (वैकल्पिक)",
      send: "भेजें",
      skip: "छोड़ें",
      thanks: "धन्यवाद, इससे टीम को इसे बेहतर बनाने में मदद मिलती है।",
    },
    status: {
      thinking: "सोच रहा है…",
      searching: "जानकारी खोज रहा है…",
      found: "मिली जानकारी पढ़ रहा है…",
      checking: "उत्तर जाँच रहा है…",
      rewriting: "उत्तर बेहतर कर रहा है…",
      writing: "उत्तर लिख रहा है…",
    },
  },
  /** COPY: needs approval; to be reviewed by a native speaker. */
  crisis: {
    title: "अगर आपको अभी सहायता चाहिए",
    link: "findahelpline.com पर अपने पास की हेल्पलाइन खोजें",
    linkLabel: "findahelpline.com",
    linkUrl: "https://findahelpline.com",
    numbers: "आप {numbers} पर कॉल कर सकते हैं।",
    // COPY: needs approval (TF1 round 2, Saathi B-9)
    emergency: "अगर आप खतरे में हैं, तो अपने यहाँ के आपातकालीन नंबर पर कॉल करें (भारत में 112)।",
    invited: "अगर आपको आमंत्रित किया गया था, तो वही ईमेल पता लिखें जो टीम ने आपके लिए जोड़ा था।",
    // COPY: needs approval (UX2 stop 2)
    urgent: "तुरंत मदद चाहिए?",
    moreHelp: "और मदद",
  },
  blocked: {
    // FX2 M10 (TEXTS-FX2 T41)
    OUT_OF_CREDITS: "यह बॉट अभी उपलब्ध नहीं है।",
    REMOVED_FROM_LIST: "यह बॉट केवल आमंत्रण से उपलब्ध है।",
    crisisLead: "अगर आपको अभी सहायता चाहिए, तो अपने पास की हेल्पलाइन यहाँ खोजें:",
  },
  /** The website widget (copy §22, chunk 13). */
  // needs review: drafted in chunk 6b, not yet checked by a Hindi speaker (all of `steps`).
  steps: {
    doing: {
      reading: "आपका संदेश पढ़ रहे हैं…",
      search: "{business} की जानकारी में खोज रहे हैं…",
      findTimes: "खाली समय देख रहे हैं…",
      find: "{list} में देख रहे हैं…",
      findAny: "देख रहे हैं…",
      create: "{when} बुक कर रहे हैं…",
      createAny: "आपकी जानकारी सेव कर रहे हैं…",
      update: "आपकी बुकिंग बदल रहे हैं…",
      cancel: "आपकी बुकिंग रद्द कर रहे हैं…",
      hand_over: "इसे टीम को भेज रहे हैं…",
      writing: "जवाब लिख रहे हैं…",
      slow: "अभी भी काम चल रहा है…",
    },
    done: {
      search: "{business} की जानकारी में खोजा",
      findTimes: "खाली समय देखे",
      find: "{list} में देखा",
      findAny: "देखा",
      create: "{when} बुक किया",
      createAny: "आपकी जानकारी सेव की",
      update: "आपकी बुकिंग बदली",
      cancel: "आपकी बुकिंग रद्द की",
      hand_over: "इसे टीम को भेजा",
    },
    show: "मैंने क्या किया, देखें",
    hide: "छिपाएँ",
    card: {
      create: "बुक हो गया",
      update: "बदल दिया",
      cancel: "रद्द कर दिया",
    },
    headline: {
      booked: "बुक हो गया",
      registered: "रजिस्टर हो गया",
      callback: "कॉलबैक का अनुरोध भेजा गया",
      application: "आवेदन मिल गया",
      order: "ऑर्डर हो गया",
      request: "अनुरोध दर्ज हो गया",
      sent: "टीम को भेज दिया",
      saved: "सेव हो गया",
      changed: "बदल दिया",
      cancelled: "रद्द कर दिया",
    },
  },
  embed: {
    close: "बंद करें",
  },
  // CP1 (TEXTS-CP1 §4, approved 7 Dec).
  look: {
    playWelcome: "स्वागत संदेश चलाएँ",
    pauseWelcome: "रोकें",
    enlarge: "तस्वीर बड़ी करें",
    closeImage: "बंद करें",
    suggested: "सुझाए गए सवाल",
    audioFailed: "इसे चलाया नहीं जा सका। फिर से कोशिश करें।",
  },
  errors: {
    BOT_PAGE_NOT_FOUND: "यह चैट लिंक उपलब्ध नहीं है। हो सकता है इसे बंद कर दिया गया हो।",
    BOT_PAGE_BOT_CHECK_FAILED: "हम पुष्टि नहीं कर सके कि आप इंसान हैं। कृपया फिर से कोशिश करें।",
    BOT_PAGE_START_AGAIN: "आपका सत्र समाप्त हो गया है। कृपया फिर से शुरू करें।",
    BOT_PAGE_NOT_ALLOWED: "यह ईमेल इस चैट का उपयोग नहीं कर सकता। लिंक भेजने वाले व्यक्ति से पूछें।",
    BOT_PAGE_CODE_WRONG: "यह कोड सही नहीं है। कृपया जाँचें और फिर से कोशिश करें।",
    BOT_PAGE_CODE_EXPIRED: "यह कोड समाप्त हो गया है। नया कोड मँगाएँ।",
    BOT_PAGE_CODE_TOO_MANY: "बहुत सारी कोशिशें हो गईं। नया कोड मँगाएँ।",
    BOT_PAGE_EMAIL_UNAVAILABLE: "अभी ईमेल नहीं भेजा जा सका। कृपया एक मिनट बाद कोशिश करें।",
    BOT_PAGE_THROTTLED:
      "आप बहुत जल्दी संदेश भेज रहे हैं। कृपया {minutes} मिनट रुककर फिर कोशिश करें।",
    BOT_PAGE_THROTTLED_HOURS:
      "आपने कम समय में बहुत संदेश भेजे हैं। कृपया लगभग {hours} घंटे बाद फिर कोशिश करें।",
    BOT_PAGE_THROTTLED_DAY:
      "आज के संदेशों की सीमा पूरी हो गई है। कृपया लगभग {hours} घंटे बाद फिर कोशिश करें।",
    BOT_PAGE_BUSY_UNAVAILABLE: "अभी हम व्यस्त हैं। कृपया बाद में कोशिश करें।",
    BOT_PAGE_MESSAGE_TOO_LONG: "कृपया अपना संदेश {max} अक्षरों से छोटा रखें।",
    BOT_PAGE_INTAKE_REQUIRED: "कृपया पहले प्रश्नों के उत्तर दें।",
    BOT_PAGE_INTAKE_INVALID: "कृपया अपना उत्तर जाँचें।",
    BOT_PAGE_HOST_NOT_ALLOWED: "यह चैट इस वेबसाइट पर उपलब्ध नहीं है।",
    NETWORK: "लगता है आप ऑफ़लाइन हैं। अपना कनेक्शन जाँचें और फिर कोशिश करें।",
    INTERNAL: "कुछ गड़बड़ हो गई। कृपया फिर से कोशिश करें।",
    tryAgain: "फिर कोशिश करें",
    startAgain: "फिर से शुरू करें",
  },
};
