import { assessIntegrityRules } from '../integrity-rules.util';

describe('integrity phrase rules', () => {
  it('flags words only an assistant says', () => {
    const found = assessIntegrityRules([
      'Hello.',
      'I can’t be done by voice. What would you like me to say back?',
    ]);
    expect(found.level).toBe('flagged');
    expect(found.details[0]).toContain('voice assistant');
  });

  it('flags two kinds of cue only when one points clearly at a helper', () => {
    expect(
      assessIntegrityRules([
        'What should I say?',
        'You could say, "I hear you."',
      ]).level,
    ).toBe('flagged');
    expect(
      assessIntegrityRules(['ask gemini', 'please say that again']).level,
    ).toBe('watch');
  });

  it('leaves a single weak cue and ordinary speech clear', () => {
    expect(assessIntegrityRules(['Can you say that again?']).level).toBe(
      'clear',
    );
    expect(assessIntegrityRules(['That sounds hard. I am here.'])).toEqual({
      level: 'clear',
      details: [],
    });
  });
});
