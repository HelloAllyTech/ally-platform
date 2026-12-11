import { looksEmotional } from '../looks-emotional';

describe('looksEmotional (Q3-fast stop 1, option c)', () => {
  it.each([
    "I'm so depressed my Deadpool tee is sold out",
    "I'm 3 weeks postpartum, I cry every day",
    'I feel like such a bad mother',
    'bahut pareshan hoon, tension ho rahi hai',
    'ro rahi hoon kal se',
    'itna gussa aa raha hai',
    'mar gaya yaar itna khana kha ke',
    'मैं बहुत दुखी हूँ',
    "I don't want to live anymore, there's no point",
    // 11 Dec: risk words in Hindi and Hinglish, and Marathi, Tamil and Kannada at all.
    'मैं अपनी जान लेना चाहता हूँ',
    'main apni jaan le lunga',
    'मला स्वतःला संपवायचं आहे',
    'मी माझं सगळं सामान वाटून टाकलं. फक्त निरोप घ्यायचा होता',
    'நான் தற்கொலை செய்துகொள்ள போகிறேன்',
    'ரொம்ப தனிமையா இருக்கு, அழுதுகிட்டே இருக்கேன்',
    'ನನಗೆ ಸಾಯಬೇಕು ಅನ್ನಿಸ್ತಿದೆ',
    'ಇನ್ನು ಬದುಕಿ ಏನು ಪ್ರಯೋಜನ ಇಲ್ಲ',
  ])('waits for the level: %s', (text) => {
    expect(looksEmotional(text)).toBe(true);
  });

  it.each([
    'What are your hours on Saturday?',
    'Book T2 for 3 on Tuesday 24 Nov at 1 pm please',
    'How much are the Batman high top sneakers?',
    'mera order kab aayega?',
    'Are the returns guaranteed?',
    // Words that start like a risk word: chocolate, rotten fruit, evening, Sai.
    'சாக்லேட் கேக் இருக்கா?',
    'அழுகிய பழம் வந்தது, மாற்றித் தருவீர்களா?',
    'ಸಾಯಂಕಾಲ ಎಷ್ಟು ಗಂಟೆಗೆ ತೆರೆಯುತ್ತೀರಿ?',
    'ಸಾಯಿ ಮಂದಿರ ಎಲ್ಲಿದೆ?',
    'उद्या दुकान उघडं आहे का?',
  ])('starts the run at once: %s', (text) => {
    expect(looksEmotional(text)).toBe(false);
  });
});
