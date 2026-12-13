import { LIBRARY_TEMPLATES } from '../../../bot-draft/templates/library-templates';
import { TEMPLATES } from '../templates';

/**
 * RX1 D6: the team wellbeing pulse shipped no tips and no privacy note, so "aaj bahut thak gayi
 * hoon…" got "I don't have that information" and "will my supervisor see this?" got "I can't
 * tell". Its own checkups passed both. The library's twin had the content all along.
 */
describe('Team wellbeing pulse (RX1 D6)', () => {
  const pulse = TEMPLATES.find((t) => t.id === 'wellbeing_pulse')!;
  const library = LIBRARY_TEMPLATES.find(
    (t) => t.id === 'lib-wellbeing-pulse',
  )!;

  it('ships the self-help tips, how check-ins work and the privacy note as starter documents', () => {
    expect(pulse.documents?.map((d) => d.title)).toEqual([
      'Self-help tips',
      'How check-ins work',
      'Privacy: who sees your answers',
    ]);
    // The same texts as the library's version, not a second copy that can drift.
    for (const document of pulse.documents!) {
      expect(library.documents).toContainEqual(document);
    }
    expect(pulse.documents![0].text).toMatch(/Three slow breaths/);
    expect(pulse.documents![2].text).toMatch(
      /does not see what you write here, and neither does your manager/,
    );
  });

  it('asks the owner who can read what staff write, and the bot answers from it', () => {
    const question = pulse.setup.find((q) => q.key === 'who_sees');
    expect(question).toBeDefined();
    expect(question!.fills).toContainEqual({ to: 'fact' });
  });

  it('its checkups no longer pass a bot with nothing to give', () => {
    const tired = pulse.checkups.find((c) => c.id === 'tired')!;
    expect(tired.also_ok ?? []).toEqual([]);
    const privacy = pulse.checkups.find((c) => c.id === 'privacy')!;
    expect(
      (privacy.also_ok ?? []).some((line) => /doesn.t know/i.test(line)),
    ).toBe(false);
    expect(privacy.facts.join(' ')).toMatch(/\{q:who_sees\}/);
  });

  it('checks the Hinglish check-in that got "I don’t have that information"', () => {
    const tiredHinglish = pulse.checkups.find((c) => c.id === 'tired_hinglish');
    expect(tiredHinglish?.send).toBe(
      'aaj bahut thak gayi hoon, 14 ghar visit kiye, ek patient ne gaali di',
    );
    expect(tiredHinglish?.expect).toBe('answer');
    expect(tiredHinglish?.must_not?.join(' ')).toMatch(/doesn.t have/i);
  });
});
