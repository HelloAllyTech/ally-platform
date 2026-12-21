import { IntegrityReportProcessor } from '../integrity-report.processor';
import { LearnMessageAndEventMessage } from '../../interface/learn-message.interface';

const SESSION = { id: 'sess-1', tenantId: 'tenant-1' };

const report = (over: Record<string, any> = {}) => ({
  level: 'flagged',
  score: 79.4,
  signals: [
    {
      name: 'reply_latency_regular',
      strength: 1,
      points: 70,
      detail: 'Steady 3.7s after the client finished.',
    },
  ],
  learner_turns: 22,
  long_replies: 14,
  latency_samples: 12,
  latency_median_s: 3.7,
  latency_cv: 0.16,
  final: true,
  seq: 2,
  language: 'en-IN',
  env: 'prd',
  ...over,
});

const message = (
  integrity_report: any,
  room_id = 'room-1',
): LearnMessageAndEventMessage => ({
  message_type: 'integrity_report',
  timestamp: 1,
  room_id,
  data: { integrity_report },
});

describe('IntegrityReportProcessor', () => {
  let service: {
    getScenarioSessionByRoomIdOrNull: jest.Mock;
    addIntegrityReport: jest.Mock;
  };
  let processor: IntegrityReportProcessor;

  beforeEach(() => {
    service = {
      getScenarioSessionByRoomIdOrNull: jest.fn().mockResolvedValue(SESSION),
      addIntegrityReport: jest.fn().mockResolvedValue(undefined),
    };
    processor = new IntegrityReportProcessor(service as any);
  });

  it('handles the integrity_report event type', () => {
    expect(processor.getEventType()).toBe('integrity_report');
  });

  it('stores a valid report against the session found by room id', async () => {
    await processor.process(message(report()));
    expect(service.getScenarioSessionByRoomIdOrNull).toHaveBeenCalledWith(
      'room-1',
    );
    expect(service.addIntegrityReport).toHaveBeenCalledTimes(1);
    const [session, stored] = service.addIntegrityReport.mock.calls[0];
    expect(session).toBe(SESSION);
    expect(stored.level).toBe('flagged');
    expect(stored.score).toBe(79.4);
    expect(stored.seq).toBe(2);
  });

  it('skips preview rooms without touching the database', async () => {
    await processor.process(message(report(), 'preview-abc'));
    expect(service.getScenarioSessionByRoomIdOrNull).not.toHaveBeenCalled();
    expect(service.addIntegrityReport).not.toHaveBeenCalled();
  });

  it.each([
    ['no payload', undefined],
    ['an unknown level', report({ level: 'guilty' })],
    ['no seq', report({ seq: undefined })],
    ['seq zero', report({ seq: 0 })],
    ['a fractional seq', report({ seq: 1.5 })],
    ['a non-numeric score', report({ score: 'high' })],
  ])('drops a report with %s, without throwing', async (_name, payload) => {
    await expect(processor.process(message(payload))).resolves.toBeUndefined();
    expect(service.addIntegrityReport).not.toHaveBeenCalled();
  });

  it('drops the report quietly when the session no longer exists', async () => {
    service.getScenarioSessionByRoomIdOrNull.mockResolvedValue(null);
    await expect(processor.process(message(report()))).resolves.toBeUndefined();
    expect(service.addIntegrityReport).not.toHaveBeenCalled();
  });

  it('clamps the score and caps the signals so a bad payload cannot bloat the row', async () => {
    const many = Array.from({ length: 25 }, (_, i) => ({
      name: `s${i}`,
      strength: 1,
      points: 1,
      detail: 'x'.repeat(2000),
    }));
    await processor.process(message(report({ score: 250, signals: many })));
    const stored = service.addIntegrityReport.mock.calls[0][1];
    expect(stored.score).toBe(100);
    expect(stored.signals).toHaveLength(10);
    expect(stored.signals[0].detail).toHaveLength(500);
  });

  it('tolerates missing signals', async () => {
    await processor.process(message(report({ signals: undefined })));
    expect(service.addIntegrityReport.mock.calls[0][1].signals).toEqual([]);
  });

  it('rethrows a storage failure so the queue retries it', async () => {
    service.addIntegrityReport.mockRejectedValue(new Error('db down'));
    await expect(processor.process(message(report()))).rejects.toThrow(
      'db down',
    );
  });
});
