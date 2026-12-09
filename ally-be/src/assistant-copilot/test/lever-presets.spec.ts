import { DEFAULT_WHATSAPP_SETTINGS } from '../../whatsapp/type/whatsapp-settings.type';
import {
  modelFor,
  modelTierOf,
  readingOf,
  retrievalFor,
} from '../config/lever-presets';

const PLATFORM = DEFAULT_WHATSAPP_SETTINGS.retrieval;

describe('How much it reads (Good Bots phase 1)', () => {
  it('no override, or the platform numbers saved, reads as balanced', () => {
    expect(readingOf(undefined, PLATFORM)).toBe('balanced');
    expect(readingOf({}, PLATFORM)).toBe('balanced');
    expect(readingOf({ ...PLATFORM }, PLATFORM)).toBe('balanced');
  });

  it('each preset reads back as itself', () => {
    for (const level of ['focused', 'balanced', 'thorough'] as const) {
      expect(readingOf(retrievalFor(level), PLATFORM)).toBe(level);
    }
  });

  it('a preset saved alongside platform values still reads as the preset', () => {
    expect(
      readingOf({ ...PLATFORM, ...retrievalFor('thorough') }, PLATFORM),
    ).toBe('thorough');
  });

  it('any other numbers, a threshold above all, read as custom', () => {
    expect(readingOf({ topK: 7 }, PLATFORM)).toBe('custom');
    expect(readingOf({ minSimilarity: 0.5 }, PLATFORM)).toBe('custom');
    expect(
      readingOf(
        { ...retrievalFor('focused'), declineSimilarity: 0.3 },
        PLATFORM,
      ),
    ).toBe('custom');
  });

  it('balanced writes nothing, so the platform numbers apply', () => {
    expect(retrievalFor('balanced')).toBeNull();
  });
});

describe('AI model (Good Bots phase 1)', () => {
  it('the platform default is standard', () => {
    expect(modelTierOf(null)).toBe('standard');
    expect(modelTierOf(undefined)).toBe('standard');
    expect(modelFor('standard')).toBeNull();
  });

  it('higher quality reads back as itself', () => {
    expect(modelTierOf(modelFor('higher_quality'))).toBe('higher_quality');
    expect(
      modelTierOf({ ...modelFor('higher_quality')!, temperature: null }),
    ).toBe('higher_quality');
  });

  it('any other model, or any temperature, is custom (set by Ally)', () => {
    expect(
      modelTierOf({ provider: 'anthropic', model: 'claude-sonnet-4-6' }),
    ).toBe('custom');
    expect(
      modelTierOf({ ...modelFor('higher_quality')!, temperature: 0.2 }),
    ).toBe('custom');
  });
});
