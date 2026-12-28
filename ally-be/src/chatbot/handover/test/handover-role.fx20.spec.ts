import { asksForPerson } from '../handover';
import { crisisPersonChoice } from '../../sessions/session-texts';

/**
 * FX20 D3 (T20-7): typed and tapped reach the same hand-over. Asking for someone by their role is
 * a hand-over request, in every language the bots speak, and the button's own words are one too.
 */
describe('asking for someone by their role (FX20 D3)', () => {
  it.each([
    'I want to talk to a field officer',
    'Can I speak to your manager?',
    'please let me talk with the doctor',
    'can i chat with one of your counsellors',
    'I need to speak to an extension worker',
    'field officer se baat karni hai',
    'doctor se baat karwa do',
    'मुझे अधिकारी से बात करनी है',
    'मला अधिकाऱ्याशी बोलायचं आहे',
  ])('asks: %s', (text) => {
    expect(asksForPerson(text)).toBe(true);
  });

  it.each([
    'Should I talk to a doctor about this rash?',
    'How do I talk to my landlord about rent?',
    "I'll talk to the field officer tomorrow",
    'Can I talk to the bot in Hindi?',
    'aap se baat karni hai',
    'आप से बात करनी है',
    'Do you talk about anxiety in sessions?',
    'Who is the person in charge of billing?',
  ])("doesn't: %s", (text) => {
    expect(asksForPerson(text)).toBe(false);
  });

  it('the "Talk to a person" button says a hand-over request in every language it has', () => {
    for (const words of (['en', 'hi', 'hi-latn'] as const).map(
      crisisPersonChoice,
    )) {
      expect([words, asksForPerson(words)]).toEqual([words, true]);
    }
  });
});
