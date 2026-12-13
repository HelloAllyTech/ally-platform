import { mergeFor } from '../config/lever-merges';
import { visibleLeak } from '../util/owner-leak';

/** RX1 C2: Hinglish can be chosen in free text; names and codes both work. */
const split = (value: unknown, stored: string[] = ['en']) =>
  mergeFor('languages')!.split(value, { languages: stored }, { live: false });

const refusal = (value: unknown): string => {
  try {
    split(value);
  } catch (error) {
    return String(
      (error as { getResponse: () => { message: string } }).getResponse()
        .message,
    );
  }
  throw new Error('not refused');
};

describe('the languages lever (RX1 C2)', () => {
  it.each([
    ['English, Hindi and Hinglish', ['en', 'hi', 'hi-Latn']],
    [
      ['en', 'hinglish'],
      ['en', 'hi-Latn'],
    ],
    [
      ['English', 'Hinglish'],
      ['en', 'hi-Latn'],
    ],
    [
      ['en', 'hi-latn'],
      ['en', 'hi-Latn'],
    ],
    [
      ['en', 'hi-Latn'],
      ['en', 'hi-Latn'],
    ],
    [
      ['EN', 'Hindi', 'hi'],
      ['en', 'hi'],
    ],
    [
      ['English', 'Marathi'],
      ['en', 'mr'],
    ],
    // A well-formed code it has no name for is kept, as before.
    [
      ['en', 'gu'],
      ['en', 'gu'],
    ],
  ])('%j → %j', (value, codes) => {
    expect(split(value).languages).toEqual(codes);
  });

  it('refuses a name it does not know in plain words, naming the ones it does', () => {
    const message = refusal(['English', 'Klingon']);
    expect(visibleLeak(message)).toBeNull();
    expect(message).toContain('Klingon');
    expect(message).toContain('Hinglish');
  });
});
