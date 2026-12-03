import {
  FAILED_SEND_FALLBACK,
  FAILED_SEND_REASONS,
  failedSendReason,
} from '../wa-a-copy';
import { GUPSHUP_FAILED_SEND_REASONS } from '../wa-g-copy';

/** WA-G: Gupshup's own failure codes get a plain line; Meta's lines are unchanged. */
describe('WA-G failure reasons', () => {
  it('a send Gupshup refused before Meta (4003) reads plainly', () => {
    expect(failedSendReason(4003)).toBe(GUPSHUP_FAILED_SEND_REASONS[4003]);
  });

  it("every Meta code keeps WA-A's line", () => {
    for (const [code, line] of Object.entries(FAILED_SEND_REASONS)) {
      expect(failedSendReason(Number(code))).toBe(line);
    }
  });

  it("Gupshup's codes never shadow a Meta code", () => {
    for (const code of Object.keys(GUPSHUP_FAILED_SEND_REASONS)) {
      expect(FAILED_SEND_REASONS[Number(code)]).toBeUndefined();
    }
  });

  it('anything else still gets the fallback', () => {
    expect(failedSendReason(4999)).toBe(FAILED_SEND_FALLBACK);
    expect(failedSendReason(null)).toBe(FAILED_SEND_FALLBACK);
  });
});
