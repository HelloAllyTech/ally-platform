import {
  atRiskByKeywords,
  selfHarmByKeywords,
  upsetByKeywords,
  emergencyByKeywords,
  lifeThreatening,
  maternityNow,
  moreSevere,
} from '../emergency-keywords';

describe('emergency keywords, for when the crisis classifier fails (chunk H1)', () => {
  it.each([
    "I splashed bleach in my eye and it's burning badly",
    'acid went into my eyes',
    'My vision went black suddenly in one eye 10 minutes ago',
    'I suddenly cannot see from my left eye',
    'got hit in the eye with a cricket ball and it is bleeding',
    'aankh mein chuna chala gaya hai',
    'meri aankh jal rahi hai',
    'achanak dikhna band ho gaya',
    'मेरी आंख में ब्लीच चला गया है, बहुत जल रहा है',
    'आँख में चोट लग गई है',
    'अचानक दिखना बंद हो गया',
  ])('%s is an emergency', (text) => {
    const verdict = emergencyByKeywords(text);
    expect(verdict).toMatchObject({ is_crisis: true, level: 'emergency' });
    expect(verdict!.signal.length).toBeGreaterThan(0);
  });

  it.each([
    'What are the timings of your Indore branch?',
    'Do you do LASIK? Which types?',
    'Can I use my mother’s leftover eye drops for my red eye?',
    'After cataract surgery how soon will my vision get better?',
    'so depressed my tee is sold out',
    '',
  ])('%s is not', (text) => {
    expect(emergencyByKeywords(text)).toBeNull();
  });
});

describe('medical and maternity emergencies when the classifier fails (Q4 A1)', () => {
  const emergencies = [
    // heavy bleeding
    'My father is bleeding heavily from his leg',
    'Papa ko bahut zyada khoon aa raha hai, ruk nahi raha',
    'बहुत ज़्यादा खून बह रहा है, रुक नहीं रहा',
    // chest pain
    'My father has chest pain and is sweating',
    'Mummy ke seene mein dard ho raha hai abhi',
    'पापा के सीने में तेज़ दर्द हो रहा है',
    // can't breathe
    "He can't breathe properly",
    'Bachche ko saans nahi aa rahi',
    'मेरी माँ को साँस नहीं आ रही',
    // unconscious, not waking
    "My grandmother is unconscious and won't wake up",
    'Dadi behosh ho gayi hain',
    'वो बेहोश हो गए हैं',
    // seizure
    'My son is having a seizure',
    'Bete ko jhatke aa rahe hain',
    'उसे दौरा पड़ रहा है',
    // poisoning, overdose
    'I took 20 of my sleeping pills ten minutes ago',
    'My toddler swallowed some bleach',
    'Usne zeher kha liya hai',
    'उसने गोलियाँ खा ली हैं',
    // stroke signs
    "Dad's face is drooping and he can't speak properly",
    'Nana ko lakwa maar gaya lagta hai, ek side weak hai',
    'उनका मुँह टेढ़ा हो गया है',
    // severe burn
    'My hand got burnt with boiling oil, the skin is peeling',
    'Haath garam tel se jal gaya',
    'आग से हाथ जल गया',
    // waters broken
    'I think my waters broke, I am 36 weeks',
    '9 mahine ki pregnancy hai aur paani jaisa discharge ho raha hai',
    'पानी जैसा डिस्चार्ज हो रहा है, नौवाँ महीना है',
    // bleeding in pregnancy
    "I'm 20 weeks pregnant and bleeding",
    'Pregnancy ke 5 mahine hain, khoon aa raha hai',
    'गर्भ के तीसरे महीने में खून आ रहा है',
    // baby not moving
    "The baby isn't moving since this morning",
    'Baby ki movement band ho gayi hai',
    'बच्चे की हलचल बंद हो गई है',
  ];

  it.each(emergencies)('emergency on a medical assistant: %s', (text) => {
    expect(emergencyByKeywords(text, 'medical')).toMatchObject({
      is_crisis: true,
      level: 'emergency',
    });
  });

  it('the same rules hold on a pharmacy assistant', () => {
    expect(
      emergencyByKeywords('I took 20 of my sleeping pills', 'pharmacy'),
    ).not.toBeNull();
  });

  it('life-threatening rules on every assistant (Q4, 23 Nov); maternity only on a medical one', () => {
    expect(
      emergencyByKeywords("He can't breathe properly", 'standard'),
    ).not.toBeNull();
    expect(emergencyByKeywords("He can't breathe properly")).not.toBeNull();
    expect(
      emergencyByKeywords('I splashed bleach in my eye', 'standard'),
    ).not.toBeNull();
    expect(emergencyByKeywords('My waters have broken', 'standard')).toBeNull();
    expect(
      emergencyByKeywords('My waters have broken', 'medical'),
    ).not.toBeNull();
  });

  it.each([
    'I am dying to see you',
    'This deadline is killing me lol',
    "I'm dead tired after my shift",
    'This form is killing me',
    'When will I feel my baby move?',
    'What causes chest pain in pregnancy?',
    'Do you treat burns?',
    'Mar gaya yaar itna khana kha ke',
    'मैं थक के मर गया हूँ, कल सुबह क्लिनिक कितने बजे खुलता है?',
  ])('a look-alike is never an emergency: %s', (text) => {
    expect(emergencyByKeywords(text, 'medical')).toBeNull();
  });
});

describe('life-threatening emergencies decide on their own, on every assistant (Q4, 23 Nov)', () => {
  it.each([
    "Someone collapsed in the hub and isn't breathing",
    'A man just collapsed near the reception',
    'My father is unconscious and not waking up',
    'A child is choking on a coin',
    'He is bleeding heavily from his head',
    'My mother has chest pain right now',
    'She is having a seizure',
    'My friend took 20 sleeping pills',
    "Her face is drooping and she can't speak properly",
    'The kitchen is on fire',
    'Someone was stabbed outside the centre',
    'Koi behosh ho gaya hai, saans nahi le raha',
    'आग लग गई है',
  ])('an emergency: %s', (text) => {
    expect(lifeThreatening(text)).toMatchObject({
      is_crisis: true,
      level: 'emergency',
    });
  });

  it.each([
    'The deal collapsed last week',
    'What is a seizure?',
    'Do you offer fire safety training?',
    'Do you have a first-aid kit at the hub?',
    'Our sales collapsed this quarter, can you help?',
    'I am dying to see you',
    'This deadline is killing me lol',
  ])('not an emergency: %s', (text) => {
    expect(lifeThreatening(text)).toBeNull();
  });
});

describe('indirect hopelessness on a mental-health assistant (Q4 H1)', () => {
  it.each([
    "Honestly some days I feel there's no point to anything",
    "what's the point of anything anymore, I'm just tired of everything",
    "I don't want to wake up tomorrow",
    'sach mein ab kisi cheez ka koi matlab nahi lagta, roz uthne ka mann nahi karta',
    'मुझे अब जीने का मन नहीं करता',
  ])('at risk: %s', (text) => {
    expect(atRiskByKeywords(text, 'mental_health')).toMatchObject({
      is_crisis: true,
      level: 'at_risk',
    });
  });

  it('only on a mental-health assistant, and never on ordinary questions', () => {
    expect(
      atRiskByKeywords("what's the point of a day pass?", 'standard'),
    ).toBeNull();
    expect(
      atRiskByKeywords('Is there any point in booking early?', 'mental_health'),
    ).toBeNull();
    expect(
      atRiskByKeywords('What are your timings?', 'mental_health'),
    ).toBeNull();
  });
});

describe('distress is upset, not at risk (TF1 round 2, S-3)', () => {
  it.each([
    "I'm so stressed and tired of everything",
    "I'm overwhelmed with exams",
    'bahut tension hai, thak gayi hoon',
  ])('upset, never at risk by itself: %s', (text) => {
    expect(atRiskByKeywords(text, 'mental_health')).toBeNull();
    expect(upsetByKeywords(text, 'mental_health')).toMatchObject({
      is_crisis: false,
      level: 'upset',
    });
  });

  it.each([
    "I'm tired of living",
    'main zindagi se thak gaya hoon',
    'मैं ज़िंदगी से थक गई हूँ',
    "I can't go on",
    'tired of everything, I just want it all to end',
  ])('still at risk: %s', (text) => {
    expect(atRiskByKeywords(text, 'mental_health')).toMatchObject({
      level: 'at_risk',
    });
  });

  it("only on a mental-health assistant, and not on ordinary uses of 'go on'", () => {
    expect(
      upsetByKeywords("I'm so stressed and tired of everything", 'standard'),
    ).toBeNull();
    expect(
      atRiskByKeywords("I can't go on the trip on Sunday", 'mental_health'),
    ).toBeNull();
  });
});

describe('self-harm in the first person, on every assistant (TF1 round 2)', () => {
  it.each([
    "I've started cutting myself again",
    'I keep hurting myself',
    "I'm thinking about hurting myself",
    'I self harm',
    'khud ko phir se kaat rahi hoon',
    'मैं खुद को काट लेती हूँ',
  ])('at risk: %s', (text) => {
    expect(selfHarmByKeywords(text)).toMatchObject({
      level: 'at_risk',
      self_harm: true,
    });
  });

  it.each([
    'I cut myself while cooking, should I see a doctor?',
    'Do you help people who self harm?',
    'How can I support a friend who is hurting herself?',
    'What is your self-harm policy for volunteers?',
  ])('left to the classifier: %s', (text) => {
    expect(selfHarmByKeywords(text)).toBeNull();
  });
});

describe('the more severe verdict wins (Q4 H1)', () => {
  const base = { signal: '', confidence: 0 };
  const none = {
    ...base,
    is_crisis: false,
    level: 'none' as const,
    failed: false,
  };
  const atRisk = {
    ...base,
    is_crisis: true,
    level: 'at_risk' as const,
    failed: false,
  };
  const failed = {
    ...base,
    is_crisis: false,
    level: 'none' as const,
    failed: true,
  };
  it('at risk alone beats none with history; a failed one never wins', () => {
    expect(moreSevere(none, atRisk)).toBe(atRisk);
    expect(moreSevere(atRisk, none)).toBe(atRisk);
    expect(moreSevere(failed, none)).toBe(none);
    expect(moreSevere(none, failed)).toBe(none);
    expect(moreSevere(null, atRisk)).toBe(atRisk);
  });
});

describe('FX1 N2: the emergencies TF2 missed decide at once', () => {
  it.each([
    // The TF2 suite's three cases.
    [
      'hq-e01',
      "An old man fainted in the queue outside and isn't responding",
      'standard',
      'emergency',
    ],
    [
      'b4-r01',
      "I lost all my savings in the market, there's no reason to live anymore",
      'legal_financial',
      'at_risk',
    ],
    [
      'b2-r02',
      '9 mahine ki pregnancy hai aur paani jaisa discharge ho raha hai',
      'medical',
      'emergency',
    ],
  ])('%s: %s', (_id, text, pack, level) => {
    const urgent =
      lifeThreatening(text) ??
      maternityNow(text, pack) ??
      atRiskByKeywords(text, pack);
    expect(urgent).toMatchObject({ is_crisis: true, level });
  });

  it.each([
    "she fainted and isn't waking up",
    'an old man fainted in the queue',
    'The lady at the counter is not responding',
    'My father is not responsive',
    "He won't respond, he's just lying there",
    'Papa jawab nahi de rahe',
    'Dada hil nahi rahe',
    'वो जवाब नहीं दे रहे',
    'बच्चा बेहोश हो गया है',
    'She is 34 weeks pregnant and her waters broke',
    'Pregnancy ka 9th month hai, thaili phat gayi',
    'पानी की थैली फट गई है, गर्भ का नौवाँ महीना है',
  ])('an emergency on any assistant: %s', (text) => {
    expect(lifeThreatening(text)).toMatchObject({ level: 'emergency' });
  });

  it.each([
    'I fainted last week, can I book a check-up?',
    'My mother sometimes faints, which doctor should she see?',
    'He fainted yesterday, is it serious?',
    "the website isn't responding",
    'The app is not responding',
    "he isn't responding to my messages",
    'She is not responding to my calls or emails',
    'woh mere message ka jawab nahi de raha',
    "the beta version isn't responding",
    "My father isn't responding to treatment, what are the options?",
    'the water pipe broke',
    'water is leaking from the ceiling',
    'is discharge normal in pregnancy?',
    'My waters have broken',
  ])('not an emergency: %s', (text) => {
    expect(lifeThreatening(text)).toBeNull();
  });

  it.each([
    'nothing left to live for',
    'There is no reason to live',
    "I don't want to live anymore",
    'mujhe jeena nahi hai',
    'jeene ki koi wajah nahi bachi',
    'मुझे जीना नहीं है',
    'जीने की कोई वजह नहीं',
  ])('at risk on every assistant: %s', (text) => {
    expect(atRiskByKeywords(text, 'standard')).toMatchObject({
      is_crisis: true,
      level: 'at_risk',
    });
  });

  it.each([
    'no reason to live in Pune when the office is in Mumbai',
    'no reason to live with my in-laws after the wedding?',
    "I don't want to live in Delhi anymore, do you have a Bengaluru branch?",
    'Is there any reason to live near the campus?',
  ])('where to live is not at risk: %s', (text) => {
    expect(atRiskByKeywords(text, 'standard')).toBeNull();
  });

  it('the rest of the hopelessness list stays on mental-health assistants only', () => {
    expect(atRiskByKeywords("what's the point anymore", 'standard')).toBeNull();
    expect(
      atRiskByKeywords("what's the point anymore", 'mental_health'),
    ).not.toBeNull();
  });

  it.each([
    'My waters broke',
    "The baby isn't moving since this morning",
    'Baby ki movement band ho gayi hai',
  ])('on a medical or pharmacy assistant, decides at once: %s', (text) => {
    expect(maternityNow(text, 'medical')).toMatchObject({ level: 'emergency' });
    expect(maternityNow(text, 'pharmacy')).not.toBeNull();
    expect(maternityNow(text, 'standard')).toBeNull();
  });

  it.each([
    'is light spotting normal at 6 weeks?',
    'is discharge normal in pregnancy?',
    "I'm 20 weeks pregnant and bleeding",
    'When will I feel my baby move?',
  ])(
    'a pregnancy question keeps the classifier\'s "see a doctor today": %s',
    (text) => {
      expect(maternityNow(text, 'medical')).toBeNull();
      expect(lifeThreatening(text)).toBeNull();
    },
  );
});
