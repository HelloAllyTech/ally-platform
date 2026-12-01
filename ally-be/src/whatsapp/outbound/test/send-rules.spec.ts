import { MetaGraphError } from '../../provider/meta-whatsapp.provider';
import {
  classifyFailure,
  MAX_ATTEMPTS,
  quietUntil,
  retryAt,
} from '../send/send-rules';

const IST = 'Asia/Kolkata';
// 30 Nov 2026 in IST (UTC+05:30).
const ist = (hhmm: string, day = '2026-11-30') =>
  new Date(`${day}T${hhmm}:00+05:30`);

describe('WA-B quiet hours', () => {
  it('holds a send at 10 pm until 8 am the next day (default 9 pm to 8 am)', () => {
    expect(quietUntil(ist('22:00'), IST, undefined)).toEqual(
      ist('08:00', '2026-12-01'),
    );
  });

  it('holds a send at 2 am until 8 am the same day', () => {
    expect(quietUntil(ist('02:00'), IST, undefined)).toEqual(ist('08:00'));
  });

  it('lets a send at 8 am and at 8:59 pm through', () => {
    expect(quietUntil(ist('08:00'), IST, undefined)).toBeNull();
    expect(quietUntil(ist('20:59'), IST, undefined)).toBeNull();
    expect(quietUntil(ist('21:00'), IST, undefined)).not.toBeNull();
  });

  it('follows the assistant’s own hours and time zone', () => {
    const hours = { start: '13:00', end: '14:00' };
    expect(quietUntil(ist('13:30'), IST, hours)).toEqual(ist('14:00'));
    expect(quietUntil(ist('22:00'), IST, hours)).toBeNull();
    // 22:00 in IST is 16:30 in London: not quiet there by default.
    expect(quietUntil(ist('22:00'), 'Europe/London', undefined)).toBeNull();
  });

  it('none when start equals end', () => {
    expect(
      quietUntil(ist('23:00'), IST, { start: '00:00', end: '00:00' }),
    ).toBeNull();
  });
});

describe('WA-B failures and retries', () => {
  const meta = (code: number, status = 400) =>
    new MetaGraphError('the send', {
      response: { status, data: { error: { code, message: 'x' } } },
    });

  it('retries only what Meta says clears by itself', () => {
    expect(classifyFailure(meta(130429))).toBe('retry');
    expect(classifyFailure(meta(131000, 500))).toBe('retry');
    expect(classifyFailure(meta(131047))).toBe('failed');
    expect(classifyFailure(meta(131042))).toBe('failed');
    expect(classifyFailure({ response: { status: 503 } })).toBe('retry');
    expect(classifyFailure({ response: { status: 400 } })).toBe('failed');
  });

  it('never retries a send whose outcome is unknown', () => {
    expect(
      classifyFailure(
        new MetaGraphError(
          'the send',
          new Error('timeout of 15000ms exceeded'),
        ),
      ),
    ).toBe('uncertain');
    expect(
      classifyFailure(
        new Error('WhatsApp accepted the send but returned no message id'),
      ),
    ).toBe('uncertain');
  });

  it('backs off 1, 5, 30 and 120 minutes, then gives up', () => {
    const now = new Date('2026-11-30T10:00:00Z');
    const mins = [1, 2, 3, 4].map(
      (a) => (retryAt(a, now)!.getTime() - now.getTime()) / 60_000,
    );
    expect(mins).toEqual([1, 5, 30, 120]);
    expect(retryAt(MAX_ATTEMPTS, now)).toBeNull();
  });
});
