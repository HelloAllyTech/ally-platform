import { nameCorrection, nameFromIntro } from '../name-from-intro';

/** TF1 round 2 (Saathi B-2): only a name stated outright. */
describe('a name stated outright', () => {
  it.each([
    ['my name is Asha', 'Asha'],
    ['Hi, my name is asha rao.', 'Asha Rao'],
    ['mera naam Asha hai', 'Asha'],
    ['मेरा नाम आशा है', 'आशा'],
    ['My name is Asha and I need help', 'Asha'],
    ["Hi, I'm Asha", 'Asha'],
    ['hello, I am asha rao', 'Asha Rao'],
  ])('%s → %s', (text, name) => {
    expect(nameFromIntro(text)).toBe(name);
  });

  it.each([
    'Can someone call me back tomorrow evening?',
    'call me back',
    'call me tomorrow',
    'call me at 9',
    "I'm stressed",
    "I'm 16",
    "I'm scared",
    "Hi, I'm Asha, are you open now?",
    "I'm feeling low",
    "I'm hopeless",
    'my name is not important',
    'what is my name?',
  ])('never a name: %s', (text) => {
    expect(nameFromIntro(text)).toBeNull();
  });
});

/** FX1 N6 (TF2, Jeevan Dhara): an introduction opening a longer message, on a clarify turn too. */
describe('an introduction that opens a longer message', () => {
  it.each([
    ["Hi, I'm Neha Sharma. I want to donate blood.", 'Neha Sharma'],
    ["I am Vikram Singh and I'd like to volunteer", 'Vikram Singh'],
    ['Hello! I am Priya. Is the centre open?', 'Priya'],
  ])('%s → %s', (text, name) => {
    expect(nameFromIntro(text)).toBe(name);
  });

  it.each([
    "I'm stuck. Can you help?",
    "I'm Pregnant. Is the drive safe for me?",
    "i'm neha. what time do you open?",
    "I'm Worried and can't sleep",
  ])('never a name: %s', (text) => {
    expect(nameFromIntro(text)).toBeNull();
  });
});

describe('a correction of the name (FIX-14DEC P18)', () => {
  it.each([
    ['oops its Ananya not anaya 😅', 'Ananya', 'anaya'],
    ["it's Ananya, not Anaya", 'Ananya', 'Anaya'],
    ['sorry, my name is Ananya not Anaya', 'Ananya', 'Anaya'],
    ["no, not Anaya, it's Ananya", 'Ananya', 'Anaya'],
    ['Anaya nahi, Ananya', 'Ananya', 'Anaya'],
    ['arre Anaya nahi Ananya hai', 'Ananya', 'Anaya'],
  ])('%s', (text, name, was) =>
    expect(nameCorrection(text)).toEqual({ name, was }),
  );

  it.each([
    "it's fine, not great",
    "I'm scared not angry",
    'not now',
    'its Ananya',
    'mujhe nahi pata',
    'Anaya nahi Anaya',
  ])('not a correction: %s', (text) => expect(nameCorrection(text)).toBeNull());
});
