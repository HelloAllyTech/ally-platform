import { UsageEventService, isDatedSnapshotOf } from '../usage-event.service';

/**
 * FX2 M5 (TF3): a model missing from Ally admin → Models was priced as any listed model its id
 * started with: gpt-4o-mini, unlisted, was charged as gpt-4o (16.7x), with no unpriced record and
 * no alert. Only a dated snapshot of a listed model may borrow its price now.
 */
describe('model price matching (FX2 M5)', () => {
  it.each([
    ['gpt-4o-mini-2024-07-18', 'gpt-4o-mini', true],
    ['claude-sonnet-4-6-20250514', 'claude-sonnet-4-6', true],
    ['gpt-4o-mini', 'gpt-4o', false],
    ['gpt-5-nano', 'gpt-5', false],
    ['gpt-4.1-nano', 'gpt-4.1', false],
    ['gpt-4o-mini-tts', 'gpt-4o-mini', false],
    ['gpt-4o-2024-08', 'gpt-4o', false],
  ])('%s is a dated snapshot of %s: %s', (model, base, expected) => {
    expect(isDatedSnapshotOf(model, base)).toBe(expected);
  });

  const serviceWith = (models: string[]) => {
    const service = new UsageEventService({} as never, undefined as never);
    const catalogue = new Map(
      models.map((m) => [
        `openai/${m}`,
        {
          model: { id: m, provider: 'openai', model: m },
          prices: [
            {
              id: `${m}-v1`,
              version: 1,
              effectiveFrom: '2026-01-01',
              inputPer1MMicros: 1,
              cachedInputPer1MMicros: null,
              outputPer1MMicros: 1,
            },
          ],
        },
      ]),
    );
    Object.assign(service as object, {
      catalogue,
      catalogueAt: Date.now(),
    });
    return service;
  };

  it('an unlisted model is unpriced, never priced as a listed one it starts with', async () => {
    const service = serviceWith(['gpt-4o']);
    expect(
      await service.priceFor('openai', 'gpt-4o-mini', new Date()),
    ).toBeNull();
  });

  it('a dated snapshot still finds its model', async () => {
    const service = serviceWith(['gpt-4o', 'gpt-4o-mini']);
    const found = await service.priceFor(
      'openai',
      'gpt-4o-mini-2024-07-18',
      new Date(),
    );
    expect(found?.model.model).toBe('gpt-4o-mini');
  });
});
