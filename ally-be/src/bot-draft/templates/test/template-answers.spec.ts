import { TEMPLATES } from '../../../chatbot/templates/templates';
import { templateDescription } from '../template-answers';

/**
 * RX1 H2 (TE1 #7, #13): with no name, the description read into "What we learned" began "We:",
 * and the name reader took "We" as the bot's name, so the interview counted the name as given.
 */
describe('templateDescription', () => {
  const helpline = TEMPLATES.find((t) => t.id === 'helpline')!;

  it('writes no name line when there is no name', () => {
    const text = templateDescription(helpline, {}, undefined);
    expect(text).not.toMatch(/^We:/);
    expect(text).not.toMatch(/\bWe:/);
    expect(text.split('\n')[0]).toBe(`${helpline.name}. ${helpline.one_liner}`);
  });

  it('keeps the name the owner gave', () => {
    expect(templateDescription(helpline, {}, 'Umeed').split('\n')[0]).toBe(
      `Umeed: ${helpline.name}. ${helpline.one_liner}`,
    );
  });
});
