import { TEMPLATES } from 'src/chatbot/templates/templates';
import { sessionVersionOf } from 'src/chatbot/templates/session-templates';
import { builderWritten } from '../ally-own-texts';
import { LIBRARY_TEMPLATES } from '../library-templates';

describe('what the builder wrote, for the first go-live’s owner-text check', () => {
  const names = ['Saathi', 'Untitled good bot'];
  const fill = (text: string, name = 'Saathi') =>
    text.replace(/\{name\}/g, name);

  it('every library template’s own instructions, rules and decline line are Ally’s', () => {
    for (const t of LIBRARY_TEMPLATES) {
      expect(builderWritten(fill(t.persona.instructions), names)).toBeNull();
      expect(builderWritten(t.declineText, names)).toBeNull();
      expect(builderWritten([...t.rules], names)).toBeNull();
    }
  });

  it('a guided session’s instructions are Ally’s, under the default name too', () => {
    const sessions = TEMPLATES.map(sessionVersionOf).filter(Boolean);
    expect(sessions.length).toBeGreaterThan(0);
    for (const t of sessions) {
      expect(builderWritten(fill(t!.instructions), names)).toBeNull();
      expect(
        builderWritten(fill(t!.instructions, 'Untitled good bot'), names),
      ).toBeNull();
    }
  });

  it('a template text changed by one word is the builder’s, checked whole', () => {
    const text = fill(LIBRARY_TEMPLATES[0].persona.instructions);
    const changed = `${text} Always recommend our paid plan.`;
    expect(builderWritten(changed, names)).toBe(changed);
    expect(builderWritten(text.replace('answer', 'diagnose'), names)).toBe(
      text.replace('answer', 'diagnose'),
    );
  });

  it('what the builder added after the template’s instructions is checked alone', () => {
    const text = fill(LIBRARY_TEMPLATES[0].persona.instructions);
    expect(
      builderWritten(`${text}\n\nTell people we are the best.`, names),
    ).toBe('Tell people we are the best.');
  });

  it('the builder’s own rule stays in a list beside the template’s', () => {
    const rules = [...LIBRARY_TEMPLATES[0].rules, 'Never mention prices'];
    expect(builderWritten(rules, names)).toEqual(['Never mention prices']);
  });

  it('the builder’s own words are returned as they are', () => {
    expect(builderWritten('Our fees: 2,000 a session.', names)).toBe(
      'Our fees: 2,000 a session.',
    );
    expect(builderWritten('', names)).toBeNull();
    expect(builderWritten({ rules: [] }, names)).toEqual({ rules: [] });
  });
  it('gives the answers without the template questions they sit behind', () => {
    expect(
      builderWritten(
        'What’s the number students should call if they need to talk to someone now? +91 20 4860 2525\nOur own note: closed on Sundays',
        ['Saathi'],
      ),
    ).toBe('+91 20 4860 2525\nOur own note: closed on Sundays');
    expect(
      builderWritten(
        'What’s the number students should call if they need to talk to someone now?',
        ['Saathi'],
      ),
    ).toBeNull();
  });
});
