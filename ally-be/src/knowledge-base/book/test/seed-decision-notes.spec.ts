import { seedDecisionNotes } from '../seed-decision-notes';

describe('seedDecisionNotes (P7, C8)', () => {
  it('writes the configuration and saved answers as plain notes', () => {
    const notes = seedDecisionNotes({
      name: 'Sunrise',
      purpose: 'helpline',
      purposeNote: 'Help callers find a listener',
      answerMode: 'documents_only',
      accessMode: 'anyone',
      safetyPack: 'mental_health',
      persona: {
        displayName: 'Asha',
        tone: 'warm and calm',
        defaultLanguage: 'hi',
      },
      rules: { never: ['Give medical advice'], avoid: [] },
      draftAnswers: { donate: 'Skipped', volunteer: 'Sign up on the website' },
      templateAnswers: { name: 'Sunrise', helpline: '0800 123 4567' },
      audienceAge: 'includes_minors',
    });
    const texts = notes.map((n) => n.text);
    expect(texts).toEqual(
      expect.arrayContaining([
        'What it is for: Help callers find a listener',
        'It answers as “Asha”',
        'Tone: warm and calm',
        'Default language: hi',
        'Answers only from its own documents and declines anything else',
        'Anyone who messages it can use it',
        'Never: Give medical advice',
        'Helpline: 0800 123 4567',
        'Volunteer: Sign up on the website',
      ]),
    );
    expect(texts).toContain('Its audience includes people under 18');
    expect(texts.some((t) => t.startsWith('Name'))).toBe(false);
    // A skipped question says nothing.
    expect(texts.some((t) => t.startsWith('Donate'))).toBe(false);
    expect(notes.find((n) => n.text.startsWith('Helpline'))?.reason).toMatch(
      /answers/,
    );
    expect(notes.find((n) => n.text.startsWith('Tone'))?.reason).toMatch(
      /settings/,
    );
  });

  it('writes nothing for an empty assistant, and never repeats the name as a persona', () => {
    expect(
      seedDecisionNotes({ name: 'X', persona: { displayName: 'X' } }),
    ).toEqual([]);
  });

  it('says what a purpose code means, and leaves an unknown one out', () => {
    expect(seedDecisionNotes({ purpose: 'answer' })[0].text).toBe(
      'What it is for: answering questions from its own material',
    );
    expect(seedDecisionNotes({ purpose: 'custom' })).toEqual([]);
  });

  it('keeps notes short', () => {
    const [note] = seedDecisionNotes({ purposeNote: 'a'.repeat(1000) });
    expect(note.text.length).toBeLessThanOrEqual(240);
    expect(note.text.endsWith('…')).toBe(true);
  });
});
