import { REPLY_ESTIMATE, replyEstimateFrom } from '../service/reply-estimate';
import { runEstimateMicros } from '../constants/credits.constants';
import { UsageKind } from '../enum/billing.enum';

describe('the hold for one reply (FX20 G2)', () => {
  const ceiling = runEstimateMicros(UsageKind.CUSTOMER_REPLY);
  it('a new bot holds the old flat estimate', () => {
    expect(replyEstimateFrom(0, 0)).toBe(ceiling);
    expect(replyEstimateFrom(4_000, REPLY_ESTIMATE.minRuns - 1)).toBe(ceiling);
  });
  it('a bot with runs holds half again its average, between the floor and the ceiling', () => {
    expect(replyEstimateFrom(8_000, 10)).toBe(12_000);
    expect(replyEstimateFrom(100, 10)).toBe(REPLY_ESTIMATE.floorMicros);
    expect(replyEstimateFrom(50_000, 10)).toBe(ceiling);
  });
});
