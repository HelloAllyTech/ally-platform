import {
  bareModelId,
  BUILDER_MODEL_ALLOWLIST,
  directVendorFor,
  isAllowedOwnModel,
  OPENROUTER_AUTO,
  toOpenRouterModel,
} from '../openrouter-model';
import {
  defaultPrivacyForPack,
  openRouterProviderPrefs,
  privacyAfterPackChange,
} from '../privacy';
import { PrivacyLevel } from '../router.types';

describe('MESH1 model ids', () => {
  it.each([
    ['gpt-5.4-mini', 'openai/gpt-5.4-mini'],
    ['gpt-6-luna', 'openai/gpt-6-luna'],
    ['o4-mini', 'openai/o4-mini'],
    ['text-embedding-3-small', 'openai/text-embedding-3-small'],
    ['claude-sonnet-5-5', 'anthropic/claude-sonnet-5.5'],
    ['claude-haiku-4-5-20251001', 'anthropic/claude-haiku-4.5'],
    ['gemini-3.8-flash', 'google/gemini-3.8-flash'],
    ['models/gemini-3.5-flash-lite', 'google/gemini-3.5-flash-lite'],
    ['openai/gpt-5.4', 'openai/gpt-5.4'],
  ])('names %s as OpenRouter does: %s', (ours, theirs) => {
    expect(toOpenRouterModel(ours)).toBe(theirs);
  });

  it.each([
    ['openai/gpt-5.4', 'gpt-5.4'],
    ['anthropic/claude-sonnet-5.5', 'claude-sonnet-5-5'],
    ['google/gemini-3.8-flash', 'gemini-3.8-flash'],
    ['gpt-5.4-mini', 'gpt-5.4-mini'],
  ])('spells %s our way: %s', (theirs, ours) => {
    expect(bareModelId(theirs)).toBe(ours);
  });

  it('round-trips every allowlisted model', () => {
    for (const model of BUILDER_MODEL_ALLOWLIST) {
      expect(toOpenRouterModel(bareModelId(model))).toBe(model);
    }
  });

  it('knows which vendor serves a model directly', () => {
    expect(directVendorFor('gpt-5.4')).toBe('openai');
    expect(directVendorFor('openai/gpt-5.4')).toBe('openai');
    expect(directVendorFor('claude-sonnet-5-5')).toBe('anthropic');
    expect(directVendorFor('google/gemini-3.8-flash')).toBe('gemini');
    expect(directVendorFor('mistralai/mistral-large')).toBeUndefined();
    expect(directVendorFor(OPENROUTER_AUTO)).toBeUndefined();
  });

  it('allows only allowlisted models, and never openrouter/*', () => {
    expect(isAllowedOwnModel('gpt-5.4')).toBe(true);
    expect(isAllowedOwnModel('claude-sonnet-5-5')).toBe(true);
    expect(isAllowedOwnModel(OPENROUTER_AUTO)).toBe(false);
    expect(isAllowedOwnModel(OPENROUTER_AUTO, [OPENROUTER_AUTO])).toBe(false);
    expect(isAllowedOwnModel('mistralai/mistral-large')).toBe(false);
  });
});

describe('MESH1 privacy levels', () => {
  it('starts Mental health, Young people, Medical and Care team bots at Strict, others at Standard', () => {
    for (const pack of [
      'mental_health',
      'minors',
      'medical',
      'pharmacy',
      'care_team_internal',
    ]) {
      expect(defaultPrivacyForPack(pack)).toBe(PrivacyLevel.STRICT);
    }
    for (const pack of [
      'standard',
      'legal_financial',
      null,
      undefined,
      'unknown',
    ]) {
      expect(defaultPrivacyForPack(pack)).toBe(PrivacyLevel.STANDARD);
    }
  });

  it('follows a pack change only while the level is still the old default', () => {
    expect(
      privacyAfterPackChange(
        PrivacyLevel.STANDARD,
        'standard',
        'mental_health',
      ),
    ).toBe(PrivacyLevel.STRICT);
    expect(
      privacyAfterPackChange(PrivacyLevel.STRICT, 'mental_health', 'standard'),
    ).toBe(PrivacyLevel.STANDARD);
    // Set by hand: stays.
    expect(
      privacyAfterPackChange(
        PrivacyLevel.STRICT,
        'standard',
        'legal_financial',
      ),
    ).toBe(PrivacyLevel.STRICT);
    expect(
      privacyAfterPackChange(PrivacyLevel.OPEN, 'standard', 'mental_health'),
    ).toBe(PrivacyLevel.OPEN);
  });

  it('asks OpenRouter for zero retention at Strict and no training at Standard', () => {
    expect(openRouterProviderPrefs(PrivacyLevel.STRICT)).toEqual({
      zdr: true,
      data_collection: 'deny',
    });
    expect(openRouterProviderPrefs(PrivacyLevel.STANDARD)).toEqual({
      data_collection: 'deny',
    });
    expect(openRouterProviderPrefs(PrivacyLevel.OPEN)).toEqual({});
  });
});
