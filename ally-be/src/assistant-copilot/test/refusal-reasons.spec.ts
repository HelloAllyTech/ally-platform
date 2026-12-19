import {
  REFUSAL_REASONS,
  REFUSAL_SCREENS,
  REFUSALS,
} from '../config/refusals-and-guides';

/**
 * FX17 F2 (T17-3, CL-11): every refusal reaches the owner with a reason that is true. The model
 * picks a reason from this list and the owner reads its fixed line; a request the copilot can't do
 * here always has a right reason to pick, so it never borrows a wrong one.
 */
describe('the copilot’s refusal reasons', () => {
  it.each(REFUSAL_REASONS)('%s has a plain line of its own', (reason) => {
    const line = REFUSALS[reason];
    expect(line.trim().length).toBeGreaterThan(10);
    expect(line).not.toMatch(/\{|\}|_/);
  });

  it('no two reasons say the same thing', () => {
    expect(new Set(Object.values(REFUSALS)).size).toBe(REFUSAL_REASONS.length);
  });

  it('a request that cannot be done here has its own reason (T17-3)', () => {
    expect(REFUSAL_REASONS).toEqual(
      expect.arrayContaining(['switched_off', 'not_on_list', 'not_a_setting']),
    );
    // A model that isn't on the list: the button opens the list.
    expect(REFUSAL_SCREENS.not_on_list).toBe('ai_and_cost');
  });
});
