import { requireParameters } from '../openai-agent.provider';

/** FX20 B3 guard (T20-1): a routed structured call is served only by providers that honour it. */
describe('FX20 B3: require_parameters on routed structured calls', () => {
  const routed = { provider: { zdr: true, allow_fallbacks: true } };

  it('asks for it when the call has a schema, JSON mode or tools', () => {
    expect(requireParameters(routed, true)).toEqual({
      provider: { zdr: true, allow_fallbacks: true, require_parameters: true },
    });
  });

  it('leaves a plain text call, and any non-OpenRouter body, as it was', () => {
    expect(requireParameters(routed, false)).toBe(routed);
    expect(requireParameters(undefined, true)).toEqual({});
    expect(requireParameters({ other: 1 }, true)).toEqual({ other: 1 });
  });
});
