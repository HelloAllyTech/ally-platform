import { crisisHelplines } from '../../../chatbot/engine/crisis-helplines';
import { HOME_FIELDS } from '../home-fields';

/**
 * SV3-2 (E-22b): the phone saved as "How people reach a person" is the number crisis replies give.
 * The Copilot saves it through this home field, which skipped the settings save's RX1 H3 sync, so a
 * Copilot-built bot's crisis reply carried no centre phone.
 */
describe('humanContact home field (SV3-2)', () => {
  const field = HOME_FIELDS.humanContact;
  const state = (settings: Record<string, unknown>) =>
    ({ chatbot: { settings }, page: {} }) as never;
  const written = (value: unknown, settings: Record<string, unknown> = {}) =>
    (
      field.write(field.parse(value as never), state(settings)) as {
        chatbot: { settings: Record<string, unknown> };
      }
    ).chatbot.settings;

  it('a new phone becomes the confirmed helpline crisis replies read', () => {
    const settings = written({ phone: '020-5550-0142' });
    expect(settings.humanContact).toEqual({ phone: '020-5550-0142' });
    expect(crisisHelplines(settings as never)).toContain('020-5550-0142');
    expect(settings.helplineSource).toBe('owner');
  });

  it('a changed phone replaces the old one and keeps the other confirmed numbers', () => {
    const settings = written(
      { phone: '020-5550-0199' },
      {
        humanContact: { phone: '020-5550-0142' },
        helplineNumbers: '020-5550-0142, Women Helpline 181',
        helplineSource: 'owner',
      },
    );
    const numbers = crisisHelplines(settings as never);
    expect(numbers).toContain('020-5550-0199');
    expect(numbers).not.toContain('020-5550-0142');
    expect(numbers).toContain('181');
  });

  it('an email only, or the same phone again, leaves the helpline as it was', () => {
    expect(
      written({ email: 'help@example.com' }).helplineNumbers,
    ).toBeUndefined();
    const same = written(
      { phone: '020-5550-0142' },
      { humanContact: { phone: '020-5550-0142' }, helplineNumbers: '181' },
    );
    expect(same.helplineNumbers).toBe('181');
  });
});
