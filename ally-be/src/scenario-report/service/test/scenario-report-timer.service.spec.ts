import { EventEmitter } from 'events';
import { LoggerService } from '../../../logger/logger.service';
import { ScenarioReportTimerService } from '../scenario-report-timer.service';
import { EXPIRED_CHANNEL } from '../../constants/scenario-report.constant';

/**
 * FX21 TA-33: the expiry listener hears every expiring key in Redis, including
 * keys built from a person's email address (sign-in codes, OTP counters). It
 * must never write that key text to the logs.
 */
describe('ScenarioReportTimerService: expiry logging (TA-33)', () => {
  const EMAIL = 'builder.person@example.com';

  function build() {
    const client = Object.assign(new EventEmitter(), {
      config: jest.fn().mockResolvedValue('OK'),
      subscribe: jest.fn().mockResolvedValue(1),
      unsubscribe: jest.fn().mockResolvedValue(1),
      disconnect: jest.fn(),
    });
    const redisService = { createClient: jest.fn().mockReturnValue(client) };
    const appConfigService = { redis: { prefix: 'ally_test' } };
    const scenarioReportService = {
      handleExpiredReportGeneration: jest.fn().mockResolvedValue(undefined),
    };
    const service = new ScenarioReportTimerService(
      appConfigService as never,
      redisService as never,
      scenarioReportService as never,
    );
    return { service, client, scenarioReportService };
  }

  let logged: string[];
  beforeEach(() => {
    logged = [];
    const capture = (...args: unknown[]) => {
      logged.push(args.map((a) => String(a)).join(' '));
    };
    for (const level of ['log', 'info', 'debug', 'warn', 'error'] as const) {
      jest.spyOn(console, level).mockImplementation(capture);
    }
    for (const level of ['info', 'debug', 'warn', 'error'] as const) {
      jest.spyOn(LoggerService.prototype, level).mockImplementation(capture);
    }
  });
  afterEach(() => jest.restoreAllMocks());

  it('never logs the text of an expired key that holds an email address', async () => {
    const { service, client, scenarioReportService } = build();
    await service.onModuleInit();

    for (const key of [
      `ally_test:otp:${EMAIL}`,
      `ally_test:otp_guesses:${EMAIL}`,
      `ally_test:auth_attempt:${EMAIL}`,
    ]) {
      client.emit('message', EXPIRED_CHANNEL, key);
    }

    expect(logged.join('\n')).not.toContain(EMAIL);
    expect(
      scenarioReportService.handleExpiredReportGeneration,
    ).not.toHaveBeenCalled();
  });

  it('still hands an expired scenario-report key to the report service', async () => {
    const { service, client, scenarioReportService } = build();
    await service.onModuleInit();

    client.emit('message', EXPIRED_CHANNEL, 'ally_test:scenario-report:r-42');

    expect(
      scenarioReportService.handleExpiredReportGeneration,
    ).toHaveBeenCalledWith('r-42');
  });
});
