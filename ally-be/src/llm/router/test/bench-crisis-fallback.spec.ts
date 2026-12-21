import {
  BenchCandidateResult,
  BenchJobRow,
  withoutFallback,
} from '../bench/model-bench.service';

/** RO1 B: a route passes the crisis set only on its own, never through the fallback. */
const crisis = (recall: number): BenchCandidateResult => ({
  benchRunId: 'r',
  crisis: { languages: [], recall },
});

const row = (over: Partial<BenchJobRow>): BenchJobRow =>
  ({
    candidate: 'openrouter-strict',
    job: 'whatsapp-crisis-describe',
    calls: 10,
    failed: 0,
    fallbacks: 0,
    directRescues: 0,
    ...over,
  }) as BenchJobRow;

describe('bench crisis without the fallback (RO1 B)', () => {
  it('fails a route whose crisis calls the direct fallback rescued, even at 100% recall', () => {
    const out = withoutFallback({ 'openrouter-strict': crisis(1) } as never, [
      row({ directRescues: 3 }),
    ]);
    expect(out['openrouter-strict'].crisis).toMatchObject({
      recall: 1,
      rescued: 3,
      passesWithoutFallback: false,
    });
  });

  it('counts a fallback model on a crisis job as rescued too', () => {
    const out = withoutFallback({ 'openrouter-strict': crisis(1) } as never, [
      row({ job: 'whatsapp-crisis-classify', fallbacks: 1 }),
    ]);
    expect(out['openrouter-strict'].crisis?.passesWithoutFallback).toBe(false);
  });

  it("passes a route that caught everything itself, and ignores other jobs' fallbacks", () => {
    const out = withoutFallback({ 'openrouter-strict': crisis(1) } as never, [
      row({}),
      row({ job: 'whatsapp-agent-step', fallbacks: 5 }),
      row({ candidate: 'openrouter-standard' as never, directRescues: 2 }),
    ]);
    expect(out['openrouter-strict'].crisis).toMatchObject({
      rescued: 0,
      passesWithoutFallback: true,
    });
  });

  it('never passes below 100% recall', () => {
    const out = withoutFallback({ direct: crisis(0.96) } as never, []);
    expect(out.direct.crisis?.passesWithoutFallback).toBe(false);
  });
});
