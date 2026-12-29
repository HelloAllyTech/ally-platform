import { DIFF_CEILING, DiffCapService, MemoryDiffCapStore } from '../diff-cap';

/** SV3-51: what a check says is left must be a check that is really allowed. */
describe('SV3-51 diff cap', () => {
  const now = new Date('2026-12-28T13:00:00Z');

  it('a check at the real price leaves a second check that goes through', async () => {
    const cap = DiffCapService.over(new MemoryDiffCapStore());
    const first = await cap.hold(7, now);
    if (!first.ok) throw new Error('first check refused');
    const left = await cap.settle(7, first, 1.11);
    expect(Math.floor(left / DIFF_CEILING)).toBeGreaterThanOrEqual(1);
    const second = await cap.hold(7, now);
    expect(second.ok).toBe(true);
  });

  it('the ceiling covers the dearest check seen (27 Dec, $1.38)', () => {
    expect(DIFF_CEILING).toBeGreaterThanOrEqual(1.38);
  });

  it('three checks at the dearest price fit in a day, a fourth is refused', async () => {
    const cap = DiffCapService.over(new MemoryDiffCapStore());
    for (let i = 0; i < 3; i++) {
      const h = await cap.hold(9, now);
      if (!h.ok) throw new Error(`check ${i + 1} refused`);
      await cap.settle(9, h, 1.38);
    }
    expect((await cap.hold(9, now)).ok).toBe(false);
  });
});
