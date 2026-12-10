import { ServiceUnavailableException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { DataSource } from 'typeorm';
import { SESService } from 'src/aws/service/ses.service';
import { AppConfigService } from 'src/config/config.service';
import { CreditRequestDto } from '../../dto/credit-request.dto';
import { CreditRequestService } from '../credit-request.service';

const mockLogger = { info: jest.fn(), error: jest.fn(), warn: jest.fn() };
jest.mock('src/logger/logger.service', () => ({
  LoggerService: { getInstance: jest.fn(() => mockLogger) },
}));

const caller = { id: 7, username: 'asha', tenantId: 'acme' };
const dto = (message = '500 credits for the helpline bot') =>
  plainToInstance(CreditRequestDto, { message });

describe('CreditRequestService', () => {
  let service: CreditRequestService;
  let sendEmail: jest.Mock;
  let notifyEmails: string[];

  beforeEach(() => {
    jest.clearAllMocks();
    notifyEmails = ['owner@example.com'];
    sendEmail = jest.fn().mockResolvedValue(true);
    const config = {
      get creditRequest() {
        return { notifyEmails };
      },
      email: { sourceEmail: 'noreply@example.com' },
    } as unknown as AppConfigService;
    const dataSource = {
      getRepository: () => ({
        findOne: jest
          .fn()
          .mockResolvedValue({ email: 'asha@example.org', name: 'Asha Rao' }),
      }),
    } as unknown as DataSource;
    service = new CreditRequestService(
      config,
      { sendEmail } as unknown as SESService,
      dataSource,
    );
  });

  it('emails the configured address with the builder as Reply-To and their message in the body', async () => {
    await expect(service.submit(caller, dto())).resolves.toEqual({
      received: true,
    });
    expect(sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: ['owner@example.com'],
        replyTo: ['asha@example.org'],
        subject: 'Good Bots credit request: Asha Rao',
        body: expect.stringContaining('500 credits for the helpline bot'),
      }),
    );
  });

  it('says it did not go, rather than that it did, when no address is set', async () => {
    notifyEmails = [];
    await expect(service.submit(caller, dto())).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('says it did not go when the send fails', async () => {
    sendEmail.mockResolvedValue(false);
    await expect(service.submit(caller, dto())).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('needs a message, and stops at its cap', async () => {
    expect(await validate(dto(''))).not.toHaveLength(0);
    expect(await validate(dto('x'.repeat(1001)))).not.toHaveLength(0);
    expect(await validate(dto())).toHaveLength(0);
  });
});
