import { estimateTokens, ModelCallService } from '../model-call.service';

/** FX20 B4 guard: a call the vendor may bill is priced, never silently free. */
describe('FX20 B4: failed and cancelled calls get an estimated price', () => {
  const service = new ModelCallService({} as never);
  const base = {
    job: 'whatsapp-agent-step',
    route: 'openrouter',
    modelRequested: 'gpt-5.4-mini',
  };

  it('a failed call with no tokens is priced on its estimated input', () => {
    const row = service.toRow({
      ...base,
      ok: false,
      errorCode: '400',
      estimatedInputTokens: 4000,
    });
    expect(row.costSource).toBe('estimated');
    expect(Number(row.costMicros)).toBeGreaterThan(0);
    expect(row.inputTokens).toBe(4000);
    expect(row.outputTokens).toBe(0);
  });

  it('a call that answered ignores any estimate', () => {
    const row = service.toRow({
      ...base,
      ok: true,
      inputTokens: 100,
      outputTokens: 10,
      estimatedInputTokens: 4000,
    });
    expect(row.costSource).not.toBe('estimated');
    expect(row.inputTokens).toBe(100);
  });

  it('a vendor’s own figure wins over the estimate', () => {
    const row = service.toRow({
      ...base,
      ok: false,
      costUsd: 0.0001,
      estimatedInputTokens: 4000,
    });
    expect(row.costSource).toBe('openrouter');
  });

  it('estimates about four characters a token', () => {
    expect(estimateTokens('abcd', 'efgh', null)).toBe(2);
  });
});
