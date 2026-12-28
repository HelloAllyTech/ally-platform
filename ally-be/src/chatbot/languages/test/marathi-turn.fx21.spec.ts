import {
  buttonLanguageOf,
  isMarathi,
  messageLanguageOf,
} from '../../engine/reply-language';
import { countQuestions } from '../../sentences/question-counter';

/** FX21 TA-16: a Marathi question is read as Marathi, and each of its parts is counted. */
describe('Marathi turns (FX21 TA-16)', () => {
  it('reads a Marathi word before a danda', () => {
    expect(isMarathi('शिबिराची फी आहे।')).toBe(true);
    expect(messageLanguageOf('शिबिराची फी आहे।')).toBe('mr');
    expect(buttonLanguageOf('हो, मला हवं आहे।')).toBe('en');
  });

  it('reads a plain Marathi question with no word from the old list', () => {
    expect(messageLanguageOf('पुढचं शिबिर केव्हा आहे?')).toBe('mr');
    expect(messageLanguageOf('तुम्हाला वेळ सांगा')).toBe('mr');
  });

  it('keeps Hindi as Hindi', () => {
    expect(messageLanguageOf('अगला कैंप कब है?')).toBe('hi');
    expect(messageLanguageOf('वह रोज़ आता है।')).toBe('hi');
  });

  it('counts both parts of a two-part Marathi question', () => {
    expect(countQuestions('शिबिराची फी किती आहे आणि ते कुठे आहे?')).toBe(2);
    expect(countQuestions('शिबिर कुठे आहे?')).toBe(1);
  });
});
