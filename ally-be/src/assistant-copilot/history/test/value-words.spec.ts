import { changeWords, valueWords } from '../change-sentence';
import { visibleLeak } from '../../util/owner-leak';

/**
 * RX1 C1 (path A): a change or confirm card's From and To in plain words. Never JSON, never an id.
 */
describe('valueWords / changeWords (RX1 C1)', () => {
  it('says the name pair as the name, with the name in chat', () => {
    expect(
      valueWords('name', { name: 'Untitled good bot', nameInChat: null }),
    ).toBe('Untitled good bot');
    expect(valueWords('name', { name: 'Saathi', nameInChat: 'Asha' })).toBe(
      'Name: Saathi\nName it uses in chat, if different: Asha',
    );
  });

  it('says languages by their names', () => {
    expect(valueWords('languages', ['en', 'hi'])).toBe('English, Hindi');
    // FIX-14DEC 6: Hinglish, not the runtime's "Hindi (Latin)"; Assamese by name, never "as".
    expect(valueWords('languages', ['en', 'hi', 'hi-Latn', 'as'])).toBe(
      'English, Hindi, Hinglish, Assamese',
    );
  });

  it('says a choice by its label', () => {
    expect(valueWords('tone', 'warm')).toBe('Warm');
  });

  it('says a parts value part by part', () => {
    const text = valueWords('humanContact', {
      phone: '+91 98220 12345',
      email: '',
    });
    expect(text).toBe('Phone: +91 98220 12345');
  });

  it('never shows JSON for a value it has no words for', () => {
    const text = valueWords('pageLook', { colour: '#123456', logo: 'x' });
    expect(text).toBe('Details in History');
  });

  it('a blank value is a dash', () => {
    expect(valueWords('greeting', null)).toBe('—');
    expect(valueWords('greeting', '')).toBe('—');
  });

  it('describes the exact answer that changed, not the whole list', () => {
    const kept = {
      id: 'ea_11111111',
      question: 'What are your hours?',
      wordings: [],
      answers: { en: '10 to 6' },
      on: true,
      origin: 'owner',
    };
    const added = {
      id: 'ea_cf706d1e',
      question: 'When is the next camp?',
      wordings: ['next camp', 'camp date', 'camp when', 'camp'],
      answers: { en: 'On 5 January.' },
      on: true,
      origin: 'copilot',
    };
    const words = changeWords('exactAnswers', [kept], [kept, added]);
    expect(words.before).toBe('—');
    expect(words.after).toBe(
      'Added: “When is the next camp?” (and 4 other wordings): On 5 January.',
    );
    expect(visibleLeak(`${words.before} ${words.after}`)).toBeNull();

    const changed = changeWords(
      'exactAnswers',
      [kept],
      [{ ...kept, answers: { en: '9 to 5' } }],
    );
    expect(changed.before).toBe('“What are your hours?”: 10 to 6');
    expect(changed.after).toBe('“What are your hours?”: 9 to 5');

    const off = changeWords('exactAnswers', [kept], [{ ...kept, on: false }]);
    expect(off.after).toBe('“What are your hours?”: 10 to 6 (switched off)');
  });

  it('a plain text stays word for word', () => {
    expect(changeWords('introduction', 'Hi', 'Hello there')).toEqual({
      before: 'Hi',
      after: 'Hello there',
    });
  });

  it('no registry field or lever value of an object shape leaks JSON', () => {
    const samples: [string, unknown][] = [
      ['name', { name: 'A', nameInChat: 'B' }],
      ['accessMode', { whatsapp: 'anyone', chatPage: 'public' }],
      ['handover', { replyWithin: '1 hour', autoHandBackMinutes: 30 }],
      ['riskLadder', { possible: null, at_risk: 'hand_over' }],
      ['memory', { remembersPeople: true, neverRemember: ['health'] }],
      ['unknownThing', { a: 1, b: [{ c: 2 }] }],
      ['exactAnswers', [{ id: 'ea_cf706d1e', question: 'Q', answers: {} }]],
    ];
    for (const [field, value] of samples) {
      expect(visibleLeak(valueWords(field, value))).toBeNull();
    }
  });
});
