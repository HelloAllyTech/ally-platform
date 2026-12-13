import { HOME_FIELDS } from '../home-fields';

/** RX1 G2 (decision 8): "Sign people out when they close the page", on by default for Mental health. */
describe('signOutOnClose home field', () => {
  const field = HOME_FIELDS.signOutOnClose;
  const state = (safetyPack: string | null, signOutOnClose?: boolean) =>
    ({
      chatbot: { safetyPack, settings: {} },
      page: { signOutOnClose },
    }) as never;

  it('reads on for a Mental health pack assistant and off otherwise, until the owner chooses', () => {
    expect(field.read(state('mental_health'))).toBe(true);
    expect(field.read(state(null))).toBe(false);
    expect(field.read(state('mental_health', false))).toBe(false);
    expect(field.read(state(null, true))).toBe(true);
  });

  it('takes only a yes or no, and stores it on the page', () => {
    expect(() => field.parse('yes' as never)).toThrow(/signed out/);
    expect(field.write(true, state(null))).toEqual({
      page: { signOutOnClose: true },
    });
  });
});
