import { ServiceUnavailableException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { SESService } from 'src/aws/service/ses.service';
import { AppConfigService } from 'src/config/config.service';
import { RedisService } from 'src/redis/service/redis.service';
import { ACCOUNT_REQUEST } from '../../constants/account-request.constants';
import { AccountRequestDto } from '../../dto/account-request.dto';
import { AccountRequestService } from '../account-request.service';

const mockLogger = { info: jest.fn(), error: jest.fn(), warn: jest.fn() };
jest.mock('src/logger/logger.service', () => ({
  LoggerService: { getInstance: jest.fn(() => mockLogger) },
}));

const request = (over: Partial<AccountRequestDto> = {}): AccountRequestDto =>
  plainToInstance(AccountRequestDto, {
    name: 'Asha Rao',
    email: 'Asha@Example.org',
    organisation: 'Sunrise Parents Circle',
    jobTitle: 'Programme manager',
    ...over,
  });

describe('AccountRequestService', () => {
  let service: AccountRequestService;
  let sendEmail: jest.Mock;
  let incrWithExpiry: jest.Mock;
  let notifyEmails: string[];

  beforeEach(() => {
    jest.clearAllMocks();
    notifyEmails = ['owner@example.com'];
    sendEmail = jest.fn().mockResolvedValue(true);
    incrWithExpiry = jest
      .fn()
      .mockResolvedValue({ count: 1, ttlSeconds: 86400 });
    const config = {
      get accountRequest() {
        return { notifyEmails };
      },
      email: { sourceEmail: 'noreply@example.com' },
    } as unknown as AppConfigService;
    service = new AccountRequestService(
      config,
      { sendEmail } as unknown as SESService,
      { incrWithExpiry } as unknown as RedisService,
    );
  });

  it('emails every configured address, with the requester as Reply-To', async () => {
    notifyEmails = ['owner@example.com', 'second@example.com'];

    await expect(service.submit(request())).resolves.toEqual({
      received: true,
    });

    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: 'noreply@example.com',
        to: ['owner@example.com', 'second@example.com'],
        replyTo: ['Asha@Example.org'],
        purpose: 'account_request',
        maskRecipientsInLog: true,
      }),
    );
  });

  it('puts every answer in the body, and says "(not given)" for the optional ones left blank', async () => {
    await service.submit(
      request({
        website: 'sunriseparents.org',
        about: 'Answer parents on WhatsApp',
      }),
    );

    const { subject, body } = sendEmail.mock.calls[0][0];
    expect(subject).toBe(
      'Good Bots account request: Asha Rao (Sunrise Parents Circle)',
    );
    expect(body).toContain('Name: Asha Rao');
    expect(body).toContain('Job title: Programme manager');
    expect(body).toContain('Organisation: Sunrise Parents Circle');
    expect(body).toContain('Email: Asha@Example.org');
    expect(body).toContain('Website: sunriseparents.org');
    expect(body).toContain('Phone or WhatsApp: (not given)');
    expect(body).toContain('Looking at: (not given)');
    expect(body).toContain('Answer parents on WhatsApp');
  });

  it('keeps line breaks out of the subject, so a name cannot add headers or a second line', async () => {
    await service.submit(
      request({
        name: 'Asha\r\nBcc: someone@else.com',
        organisation: 'Org\nTwo',
      }),
    );

    const { subject } = sendEmail.mock.calls[0][0];
    expect(subject).not.toMatch(/[\r\n]/);
    expect(subject.length).toBeLessThanOrEqual(200);
  });

  it('answers a filled honeypot as received, and sends nothing', async () => {
    await expect(service.submit(request({ nickname: 'bot' }))).resolves.toEqual(
      { received: true },
    );

    expect(sendEmail).not.toHaveBeenCalled();
    expect(incrWithExpiry).not.toHaveBeenCalled();
  });

  it('refuses with 503, rather than accept and lose the request, when no address is configured', async () => {
    notifyEmails = [];

    await expect(service.submit(request())).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(sendEmail).not.toHaveBeenCalled();
    expect(mockLogger.error).toHaveBeenCalled();
  });

  it('lets a failed send surface, so the visitor is told it did not go', async () => {
    sendEmail.mockRejectedValue(new ServiceUnavailableException());

    await expect(service.submit(request())).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  describe('per email address', () => {
    it('counts on the trimmed, lower-cased address', async () => {
      await service.submit(request({ email: 'Asha@Example.org' }));

      expect(incrWithExpiry).toHaveBeenCalledWith(
        'account_request:asha@example.org',
        ACCOUNT_REQUEST.PER_EMAIL.WINDOW_SECONDS,
      );
    });

    it('mails the first 3 in a day, and answers the 4th as received without mailing it', async () => {
      incrWithExpiry.mockResolvedValue({ count: 3, ttlSeconds: 100 });
      await service.submit(request());
      expect(sendEmail).toHaveBeenCalledTimes(1);

      incrWithExpiry.mockResolvedValue({ count: 4, ttlSeconds: 100 });
      await expect(service.submit(request())).resolves.toEqual({
        received: true,
      });
      expect(sendEmail).toHaveBeenCalledTimes(1);
    });
  });
});

describe('AccountRequestDto', () => {
  const check = (over: Record<string, unknown> = {}) =>
    validate(
      plainToInstance(AccountRequestDto, {
        name: 'Asha Rao',
        email: 'asha@example.org',
        organisation: 'Sunrise Parents Circle',
        jobTitle: 'Programme manager',
        ...over,
      }),
    );
  const failing = async (over: Record<string, unknown>) =>
    (await check(over)).map((e) => e.property);

  it('accepts the four required answers alone', async () => {
    expect(await check()).toEqual([]);
  });

  it('accepts every optional answer too', async () => {
    expect(
      await check({
        website: 'sunriseparents.org',
        phone: '+91 98200 00000',
        about: 'Answer parents on WhatsApp',
        interest: 'Helpline',
        nickname: '',
      }),
    ).toEqual([]);
  });

  it.each(['name', 'email', 'organisation', 'jobTitle'])(
    'needs %s',
    async (field) => {
      expect(await failing({ [field]: undefined })).toContain(field);
      expect(await failing({ [field]: '   ' })).toContain(field);
    },
  );

  it('needs an email address that is one', async () => {
    expect(await failing({ email: 'not-an-email' })).toEqual(['email']);
  });

  it('trims what it is given', () => {
    const dto = plainToInstance(AccountRequestDto, {
      name: '  Asha  ',
      about: '  hello ',
    });
    expect(dto.name).toBe('Asha');
    expect(dto.about).toBe('hello');
  });

  it.each([
    ['name', ACCOUNT_REQUEST.MAX.NAME],
    ['organisation', ACCOUNT_REQUEST.MAX.ORGANISATION],
    ['jobTitle', ACCOUNT_REQUEST.MAX.JOB_TITLE],
    ['website', ACCOUNT_REQUEST.MAX.WEBSITE],
    ['phone', ACCOUNT_REQUEST.MAX.PHONE],
    ['about', ACCOUNT_REQUEST.MAX.ABOUT],
    ['interest', ACCOUNT_REQUEST.MAX.INTEREST],
  ])('caps %s at %i characters', async (field, max) => {
    expect(await failing({ [field]: 'x'.repeat(max) })).toEqual([]);
    expect(await failing({ [field]: 'x'.repeat(max + 1) })).toEqual([field]);
  });
});
