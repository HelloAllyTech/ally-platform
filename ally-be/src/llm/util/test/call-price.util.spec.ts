import { computeCostUsd } from 'src/analytics/constants/llm-pricing.constants';
import { ModelRouterCheckService } from '../../router/model-router-check.service';
import { ModelCallService } from '../../service/model-call.service';
import { priceModelCall, reportedCostStands } from '../call-price.util';

/**
 * RO1 E (M12-9): routed calls were recorded at $0 (OpenRouter's figure taken as the price even
 * when it was 0 for a call that used tokens), and an unpriced call could pass unnoticed. One
 * per-call price now serves the call log, the ledger and the bench estimate.
 */
/** The router check with a call log that answers `rows` and an events spy. */
const ModelCallRouterCheck = (rows: unknown[]) => {
  const emit = jest.fn();
  const service = new ModelRouterCheckService(
    { query: jest.fn(async () => rows) } as any,
    {} as any,
    { emit } as any,
  );
  return { service, emit };
};

describe('the one per-call price (RO1 E)', () => {
  const tokens = { inputTokens: 1200, outputTokens: 200 };
  const table = computeCostUsd('gpt-5.4-mini', 1200, 200).costUsd;

  it('takes OpenRouter’s own figure when it is a real one', () => {
    expect(
      priceModelCall({
        reportedUsd: 0.0002,
        model: 'openai/gpt-5.4-mini',
        ...tokens,
      }),
    ).toEqual({ usd: 0.0002, source: 'openrouter' });
  });

  it('prices the tokens when OpenRouter says $0 for a call that used them', () => {
    const price = priceModelCall({
      reportedUsd: 0,
      model: 'openai/gpt-5.4-mini',
      ...tokens,
    });
    expect(price.source).toBe('price_table');
    expect(price.usd).toBeCloseTo(table, 9);
    expect(price.usd).toBeGreaterThan(0);
  });

  it('prices our spelling and OpenRouter’s alike', () => {
    expect(
      priceModelCall({ model: 'gpt-5.4-mini', ...tokens }).usd,
    ).toBeCloseTo(
      priceModelCall({ model: 'openai/gpt-5.4-mini', ...tokens }).usd!,
      12,
    );
  });

  it('has no price, never $0, for a model it can’t price', () => {
    expect(
      priceModelCall({ reportedUsd: 0, model: 'someone/unlisted', ...tokens }),
    ).toEqual({ usd: null, source: null });
    expect(priceModelCall({ model: null, ...tokens })).toEqual({
      usd: null,
      source: null,
    });
  });

  it('records the call log’s row with that price', () => {
    const service = new ModelCallService({} as any);
    const row = service.toRow({
      job: 'assistant-copilot-interview-turn',
      route: 'openrouter',
      modelServed: 'gpt-4o-mini',
      costUsd: 0,
      ok: true,
      ...tokens,
    });
    expect(row.costSource).toBe('price_table');
    expect(Number(row.costMicros)).toBeGreaterThan(0);
    const unpriced = service.toRow({
      job: 'x',
      route: 'openrouter',
      modelServed: 'someone/unlisted',
      ok: true,
      ...tokens,
    });
    expect(unpriced.costMicros).toBeNull();
  });

  it('lets the ledger keep OpenRouter’s figure only when it is a price', () => {
    expect(reportedCostStands(200, 1200, 200)).toBe(true);
    expect(reportedCostStands(0, 1200, 200)).toBe(false);
    expect(reportedCostStands(0, 0, 0)).toBe(true);
    expect(reportedCostStands(null, 1200, 200)).toBe(false);
    expect(reportedCostStands(-1, 0, 0)).toBe(false);
  });

  it('alerts hourly on calls with no price, with counts only', async () => {
    const { service, emit } = ModelCallRouterCheck([
      { route: 'openrouter', model: 'gpt-4o-mini', calls: '3' },
    ]);
    const rows = await service.checkUnpriced(new Date('2026-12-17T10:00:00Z'));
    expect(rows).toHaveLength(1);
    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit.mock.calls[0][1].message).toBe(
      'gpt-4o-mini via openrouter: 3 calls',
    );
    const quiet = ModelCallRouterCheck([]);
    await quiet.service.checkUnpriced();
    expect(quiet.emit).not.toHaveBeenCalled();
  });
});
