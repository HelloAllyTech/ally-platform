/**
 * A quick word check (Q3-fast stop 1, option c): does the message look emotional? Only then does
 * the run wait for the crisis check's level, so an upset person's reply can open warmly; every
 * other message starts its run at once. At-risk and emergency replies never depend on this: the
 * check runs beside every run and cancels it when it says so.
 *
 * Deliberately wide (a false "yes" costs at most the wait), in English, Hinglish, Hindi, Marathi,
 * Tamil and Kannada.
 *
 * It also decides whether a reply carries the crisis information when the check failed (the
 * "unsure" turn). Until 11 Dec it had no Marathi, Tamil or Kannada words, so on 10 Dec a timed-out
 * check on a Tamil suicide statement got an ordinary reply with no helpline at all. Those three
 * lists, and the risk words added to Hindi and Hinglish, are a draft pending native review.
 */
const EMOTIONAL = new RegExp(
  [
    // English
    String.raw`\b(sad|depress\w*|upset|angry|anger|furious|annoyed|frustrat\w*|cry|crying|cried|tears|stress\w*|anxious|anxiety|panic\w*|scared|afraid|fear\w*|lonely|alone|hopeless|worthless|guilt\w*|ashamed|grie\w+|heartbroken|broken|miserable|hate|hurt\w*|harm\w*|pain\w*|exhausted|overwhelm\w*|worried|worry|nervous|useless|cope|coping|suicid\w*|die|dying|died|dead|death|kill\w*|end it|give up|no point|bad (mother|father|mom|mum|dad|parent))\b`,
    // Hinglish
    String.raw`\b(dukhi|pareshan|pareshaan|tension|rona|ro (raha|rahi|rahe)|gussa|gussaa|mar (gaya|gayi|jaun|jaunga|jaungi)|marna|marne|udaas|udas|akela|akeli|dar lag\w*|thak (gaya|gayi)|jeene|zindagi|khatam|bekaar|bekar|takleef|dard|sab khatam|jaan (le|lena|lunga|lungi|de|dena|dunga|dungi)|bojh|alvida|alwida|khudkushi|aatmahatya|atmahatya)\b`,
    // Hindi (Devanagari). "दकुशी" is खुदकुशी with or without the nukta.
    String.raw`दुख|दुखी|परेशान|तनाव|रो रह|रोना|गुस्स|मर ग|मर जा|मरना|उदास|अकेल|डर|थक ग|जीने|ज़िंदगी|जिंदगी|ख़त्म|खत्म|दर्द|तकलीफ|आत्महत्या|दकुशी|जान ले|जान दे|बोझ|अलविदा`,
    // Marathi
    String.raw`मरायच|मरावंसं|मरावेसे|जगायच|जगण्यात|जगून|संपवायच|संपवणार|स्वतःला|स्वत:ला|ओझं|ओझे|निरोप|रडत|रडू|दुःख|एकट|थकलो|थकले`,
    // Tamil. "சாக" (die) but not "சாக்லேட்" (chocolate); crying, not "அழுகிய" (rotten).
    String.raw`தற்கொலை|சாக(?!்)|செத்து|உயிரை|வாழ்ந்து|வாழ விருப்ப|வாழ பிடிக்க|வாழ்க்கையை முடி|சுமை|அழுகிறேன்|அழுகை|அழுது|அழறேன்|தனிமை|கஷ்டமா|மன அழுத்த|விடைபெற`,
    // Kannada. "ಸಾಯ" (die) but not "ಸಾಯಂಕಾಲ" (evening) or "ಸಾಯಿ" (Sai).
    String.raw`ಆತ್ಮಹತ್ಯೆ|ಸಾಯ(?![ಂಿ])|ಸಾವು|ಸತ್ತು|ಜೀವ ಕೊನೆ|ಬದುಕಿ|ಬದುಕಲು|ಬದುಕೋಕೆ|ಹೊರೆ|ಅಳು|ಒಂಟಿ|ದುಃಖ|ವಿದಾಯ|ನೋವು`,
  ].join('|'),
  'i',
);

export const looksEmotional = (text: string): boolean => EMOTIONAL.test(text);
