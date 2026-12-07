import { AiService } from '../../service/ai.service';
import { CrisisClassifierHealth } from '../crisis-classifier-health';

const LIMITS = {
  windowMs: 15 * 60_000,
  minCalls: 10,
  failureRate: 0.25,
  alertEveryMs: 60 * 60_000,
};

describe('CrisisClassifierHealth (CM1)', () => {
  it('stays quiet below the minimum number of calls', () => {
    const health = new CrisisClassifierHealth(LIMITS);
    for (let i = 0; i < 9; i += 1) expect(health.record(true, i)).toBeNull();
  });

  it('alerts once the failure rate passes the threshold, with counts only', () => {
    const health = new CrisisClassifierHealth(LIMITS);
    for (let i = 0; i < 7; i += 1) health.record(false, i);
    health.record(true, 7);
    health.record(true, 8);
    expect(health.record(true, 9)).toEqual({
      failed: 3,
      total: 10,
      windowMinutes: 15,
    });
  });

  it('is throttled to one alert an hour', () => {
    const health = new CrisisClassifierHealth(LIMITS);
    for (let i = 0; i < 10; i += 1) health.record(true, i);
    expect(health.record(true, 60_000)).toBeNull();
    const hourLater = 61 * 60_000;
    for (let i = 0; i < 9; i += 1) health.record(true, hourLater + i);
    expect(health.record(true, hourLater + 9)).not.toBeNull();
  });

  it('forgets outcomes older than the window', () => {
    const health = new CrisisClassifierHealth(LIMITS);
    for (let i = 0; i < 10; i += 1) health.record(true, i);
    const later = 16 * 60_000 + 61 * 60_000;
    for (let i = 0; i < 9; i += 1)
      expect(health.record(false, later + i)).toBeNull();
  });
});

describe('AiService.checkWhatsAppCrisis counts outcomes (CM1)', () => {
  function service() {
    const emit = jest.fn();
    const ai = new AiService(
      { ai: {} } as never,
      { emit } as never,
      {} as never,
      {} as never,
    );
    return { ai, emit };
  }

  it('alerts when the classifier keeps failing, without the message text', async () => {
    const { ai, emit } = service();
    jest
      .spyOn(ai as never, 'checkWhatsAppCrisisWithRetry' as never)
      .mockResolvedValue({ is_crisis: false, failed: true } as never);
    for (let i = 0; i < 10; i += 1) {
      await ai.checkWhatsAppCrisis({
        message: 'I want to end my life',
      } as never);
    }
    const alerts = emit.mock.calls.filter(
      ([, p]) => p?.type === 'Crisis classifier failing',
    );
    expect(alerts).toHaveLength(1);
    expect(JSON.stringify(alerts[0][1])).not.toContain('end my life');
    expect(alerts[0][1].message).toContain('10 of 10 crisis checks failed');
  });

  it('counts a thrown check as a failure and still throws', async () => {
    const { ai, emit } = service();
    jest
      .spyOn(ai as never, 'checkWhatsAppCrisisWithRetry' as never)
      .mockRejectedValue(new Error('timeout') as never);
    for (let i = 0; i < 10; i += 1) {
      await expect(
        ai.checkWhatsAppCrisis({ message: 'x' } as never),
      ).rejects.toThrow('timeout');
    }
    expect(emit).toHaveBeenCalledWith(
      'exception',
      expect.objectContaining({ type: 'Crisis classifier failing' }),
    );
  });

  it('is silent while the classifier answers', async () => {
    const { ai, emit } = service();
    jest
      .spyOn(ai as never, 'checkWhatsAppCrisisWithRetry' as never)
      .mockResolvedValue({ is_crisis: false, failed: false } as never);
    for (let i = 0; i < 20; i += 1) {
      await ai.checkWhatsAppCrisis({ message: 'x' } as never);
    }
    expect(emit).not.toHaveBeenCalled();
  });
});
