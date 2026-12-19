import { designerEnabled } from '../shelf-switch';

/**
 * MESH5 browser check: the designer was on with MESH4's switch alone, but its card's test (past
 * chats and the crisis suite) runs through MESH4's tools, which also need the recipe and the wallet.
 * A card said "tested before publish" when nothing could test it.
 */
describe('MESH5: the designer needs everything its test needs', () => {
  const all = {
    MESH_SHELF_ENABLED: 'true',
    MESH_RECIPE_ENABLED: 'true',
    MESH_WALLET_ENABLED: 'true',
    MESH_COPILOT_MODELS_ENABLED: 'true',
    MESH_DESIGNER_ENABLED: 'true',
  };
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });
  const on = (env: Record<string, string>) => {
    // The recipe switch is read from process.env.
    process.env = { ...saved, ...env };
    return designerEnabled(env);
  };

  it('is on with all five', () => {
    expect(on(all)).toBe(true);
  });

  it.each(Object.keys(all))('is off without %s', (key) => {
    expect(on({ ...all, [key]: 'false' })).toBe(false);
  });
});
