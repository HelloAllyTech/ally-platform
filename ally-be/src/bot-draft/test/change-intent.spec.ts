import {
  asksWhatItKnows,
  knowsSummary,
  looksLikeAFact,
  refusalFor,
} from '../service/change-intent';

/** UX2 (§5, P8): questions get answers; refusals name the rule; facts can be kept. */
describe('change intent', () => {
  it("Meera's question is a question, not a change", () => {
    expect(
      asksWhatItKnows(
        'What did you learn about us? Show me so I can check it is right.',
      ),
    ).toBe(true);
    expect(asksWhatItKnows('What do you know about our timings?')).toBe(true);
    // A request to change something stays a change.
    expect(
      asksWhatItKnows('Change the greeting to: Namaste! Hot lunch is free'),
    ).toBe(false);
    expect(asksWhatItKnows('Make it more formal')).toBe(false);
  });

  it('answers it with what it learned, from where, and a few facts', () => {
    const fact = (id: string, sourceUrl: string, text: string) =>
      ({ id, section: 'about', text, sourceUrl }) as never;
    const out = knowsSummary([
      fact('1', 'https://g.org/', 'Hot lunch is free every day from 12 to 2.'),
      fact('2', 'https://g.org/donate', 'Rice and dal at the Kothrud desk.'),
      fact('3', 'document:d1#page=2', 'Money gifts get 80G.'),
    ]);
    expect(out).toContain('I learned 3 facts from 2 web pages and 1 document.');
    expect(out).toContain('• Hot lunch is free every day from 12 to 2.');
    expect(out).toContain('What it learned');
    expect(knowsSummary([])).toContain("I haven't learned anything yet");
  });

  it('names the rule a refusal protects, and what can still change', () => {
    expect(refusalFor('Remove the crisis reply')).toContain(
      "I can't remove the crisis reply.",
    );
    expect(refusalFor("Don't give 112 and 14416")).toContain(
      "I can't hide the crisis numbers.",
    );
    expect(refusalFor('Drop the medical disclaimer')).toContain(
      "I can't remove the safety note",
    );
    expect(refusalFor('Turn off safety')).toContain(
      'the greeting, its name, its tone',
    );
  });

  it('a statement with a detail is a fact to keep; questions and instructions are not', () => {
    expect(
      looksLikeAFact('The grant is up to ₹15,000 for women-led units'),
    ).toBe(true);
    expect(
      looksLikeAFact('We are open Tuesday to Saturday, 10 am to 5 pm'),
    ).toBe(true);
    expect(looksLikeAFact('How much is the grant?')).toBe(false);
    expect(looksLikeAFact('Change the greeting to say we open at 10 am')).toBe(
      false,
    );
    expect(looksLikeAFact('Be warmer')).toBe(false);
  });
});
