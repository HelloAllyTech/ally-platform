import { BadRequestException } from '@nestjs/common';
import {
  GUPSHUP_SECRET_WARN_MS,
  WhatsAppBusinessNumberService,
  secretExpiry,
} from '../whatsapp-business-number.service';

const DAY = 24 * 60 * 60 * 1000;

/**
 * WA-G2: numbers on an organisation's own Gupshup account. Their credentials (the API key, or
 * today's token from the Customer Secret), a disconnect that removes only Ally's subscription,
 * replacing the key, and Ally admins' expiry alert. Gupshup is never called.
 */
describe('WA-G2 WhatsAppBusinessNumberService, own Gupshup account', () => {
  const OWN_ROW = {
    id: 'num-own',
    phoneNumberId: '105523045970845',
    wabaId: '116676371511027',
    accessTokenEnc: 'enc:fake-customer-secret',
    provider: 'gupshup_own',
    gupshupAppId: 'app-own-1',
    gupshupAuth: 'customer_secret',
    gupshupTokenEnc: 'enc:cat-1',
    gupshupTokenExpiresAt: new Date(Date.now() + 20 * 60 * 60 * 1000),
    gupshupSubscriptionId: 'sub-ally',
    webhookSecretEnc: 'enc:secret',
    connectorId: null,
  };

  let numberRepository: Record<string, jest.Mock>;
  let partner: { deleteSubscription: jest.Mock };
  let ownAuth: { authFor: jest.Mock; verify: jest.Mock };
  let selfServe: { deleteSubscription: jest.Mock };
  let slack: { sendMessage: jest.Mock };
  let admin: boolean;
  let service: WhatsAppBusinessNumberService;
  const cipher = {
    decrypt: jest.fn(async (stored: string) => stored.replace(/^enc:/, '')),
    encrypt: jest.fn(async (plain: string) => `enc:${plain}`),
    configured: true,
  };

  beforeEach(() => {
    admin = true;
    numberRepository = {
      findOne: jest.fn(),
      find: jest.fn(async () => []),
      update: jest.fn(async () => undefined),
      softDelete: jest.fn(async () => undefined),
      query: jest.fn(async () => []),
    };
    partner = { deleteSubscription: jest.fn(async () => undefined) };
    ownAuth = {
      authFor: jest.fn(async () => ({ kind: 'bearer', value: 'cat-1' })),
      verify: jest.fn(async () => ({
        auth: { kind: 'bearer', value: 'cat-2' },
        minted: { token: 'cat-2', expiresAt: new Date('2027-01-01T00:00:00Z') },
        profile: {},
      })),
    };
    selfServe = { deleteSubscription: jest.fn(async () => undefined) };
    slack = { sendMessage: jest.fn(async () => undefined) };
    service = new WhatsAppBusinessNumberService(
      numberRepository as never,
      {} as never,
      {} as never,
      {} as never,
      cipher as never,
      {
        isPlatformAdmin: jest.fn(async () => admin),
      } as never,
      { create: jest.fn() } as never,
      { whatsapp: {}, api: {} } as never,
      partner as never,
      ownAuth as never,
      selfServe as never,
      slack as never,
    );
  });

  it("sends with today's token from the Customer Secret, as Bearer", async () => {
    numberRepository.findOne.mockResolvedValueOnce(OWN_ROW);
    const creds = await service.credentialsFor('num-own');
    expect(creds).toMatchObject({
      provider: 'gupshup_own',
      appId: 'app-own-1',
      accessToken: 'cat-1',
      gupshupAuth: 'bearer',
    });
    expect(ownAuth.authFor).toHaveBeenCalledWith(
      expect.objectContaining({
        table: 'wa_business_numbers',
        id: 'num-own',
        kind: 'customer_secret',
        credentialEnc: 'enc:fake-customer-secret',
      }),
    );
  });

  it('an API key number sends with the key itself', async () => {
    numberRepository.findOne.mockResolvedValueOnce({
      ...OWN_ROW,
      gupshupAuth: 'api_key',
    });
    ownAuth.authFor.mockResolvedValueOnce({
      kind: 'api_key',
      value: 'the-key',
    });
    await expect(service.credentialsFor('num-own')).resolves.toMatchObject({
      accessToken: 'the-key',
      gupshupAuth: 'api_key',
    });
  });

  it("a disconnect removes ONLY Ally's subscription, by its id, and wipes the credential", async () => {
    numberRepository.findOne.mockResolvedValueOnce(OWN_ROW);
    await service.disconnect('num-own');
    expect(selfServe.deleteSubscription).toHaveBeenCalledTimes(1);
    expect(selfServe.deleteSubscription).toHaveBeenCalledWith(
      'app-own-1',
      { kind: 'bearer', value: 'cat-1' },
      'sub-ally',
    );
    expect(partner.deleteSubscription).not.toHaveBeenCalled();
    expect(numberRepository.update).toHaveBeenCalledWith(
      { id: 'num-own' },
      expect.objectContaining({
        accessTokenEnc: '',
        webhookSecretEnc: null,
        gupshupTokenEnc: null,
      }),
    );
    expect(numberRepository.softDelete).toHaveBeenCalledWith({ id: 'num-own' });
  });

  it('a disconnect still wipes when Gupshup refuses', async () => {
    numberRepository.findOne.mockResolvedValueOnce(OWN_ROW);
    selfServe.deleteSubscription.mockRejectedValueOnce(new Error('timeout'));
    await service.disconnect('num-own');
    expect(numberRepository.softDelete).toHaveBeenCalledWith({ id: 'num-own' });
  });

  it('a pasted webhook (no recorded id) removes nothing on their app', async () => {
    numberRepository.findOne.mockResolvedValueOnce({
      ...OWN_ROW,
      gupshupSubscriptionId: null,
    });
    await service.disconnect('num-own');
    expect(selfServe.deleteSubscription).not.toHaveBeenCalled();
    expect(numberRepository.softDelete).toHaveBeenCalled();
  });

  describe('replacing the key', () => {
    it('checks the new secret with Gupshup, then stores it encrypted with its token and date', async () => {
      numberRepository.findOne
        .mockResolvedValueOnce(OWN_ROW)
        .mockResolvedValueOnce(OWN_ROW);
      jest
        .spyOn(service as never, 'view' as never)
        .mockResolvedValue({} as never);
      await service.replaceGupshupCredential('num-own', {
        kind: 'customer_secret',
        value: 'fake-new-secret-000001',
        expiresOn: '2099-03-31',
      });
      expect(ownAuth.verify).toHaveBeenCalledWith(
        'app-own-1',
        'customer_secret',
        'fake-new-secret-000001',
      );
      const patch = numberRepository.update.mock.calls[0][1];
      expect(patch).toMatchObject({
        accessTokenEnc: 'enc:fake-new-secret-000001',
        gupshupAuth: 'customer_secret',
        gupshupSecretAlert: null,
        gupshupTokenEnc: 'enc:cat-2',
      });
      expect(patch.gupshupSecretExpiresAt.toISOString()).toBe(
        '2099-03-31T23:59:59.000Z',
      );
    });

    it('updates every number connected from the same Gupshup account at once, each checked on its own app', async () => {
      const sibling = (id: string, appId: string, enc: string) => ({
        ...OWN_ROW,
        id,
        gupshupAppId: appId,
        accessTokenEnc: enc,
      });
      numberRepository.findOne.mockResolvedValueOnce(OWN_ROW);
      numberRepository.find.mockResolvedValueOnce([
        OWN_ROW,
        sibling('num-2', 'app-own-2', 'enc:fake-customer-secret'),
        sibling('num-3', 'app-own-3', 'enc:fake-customer-secret'),
        // Another account (another secret): never touched.
        sibling('num-x', 'app-other', 'enc:someone-elses-secret'),
        // Same secret but Gupshup refuses the new one for its app: left as it was.
        sibling('num-4', 'app-own-4', 'enc:fake-customer-secret'),
      ]);
      ownAuth.verify.mockImplementation(async (appId: string) => {
        if (appId === 'app-own-4') throw new Error('refused');
        return {
          auth: { kind: 'bearer', value: `cat-${appId}` },
          minted: {
            token: `cat-${appId}`,
            expiresAt: new Date('2027-01-01T00:00:00Z'),
          },
          profile: {},
        };
      });
      jest
        .spyOn(service as never, 'view' as never)
        .mockResolvedValue({} as never);
      await service.replaceGupshupCredential('num-own', {
        kind: 'customer_secret',
        value: 'fake-new-secret-000001',
        expiresOn: '2099-03-31',
      });
      expect(ownAuth.verify.mock.calls.map((c) => c[0])).toEqual([
        'app-own-1',
        'app-own-2',
        'app-own-3',
        'app-own-4',
      ]);
      const updated = numberRepository.update.mock.calls.map((c) => [
        c[0].id,
        c[1].accessTokenEnc,
        c[1].gupshupTokenEnc,
      ]);
      expect(updated).toEqual([
        ['num-own', 'enc:fake-new-secret-000001', 'enc:cat-app-own-1'],
        ['num-2', 'enc:fake-new-secret-000001', 'enc:cat-app-own-2'],
        ['num-3', 'enc:fake-new-secret-000001', 'enc:cat-app-own-3'],
      ]);
    });

    it('an API key replaces only numbers holding that same key', async () => {
      const keyRow = {
        ...OWN_ROW,
        gupshupAuth: 'api_key',
        accessTokenEnc: 'enc:old-key-0001',
      };
      numberRepository.findOne.mockResolvedValueOnce(keyRow);
      numberRepository.find.mockResolvedValueOnce([
        keyRow,
        { ...keyRow, id: 'num-2', gupshupAppId: 'app-own-2' },
        // Same value but stored as a secret: not the same credential.
        {
          ...keyRow,
          id: 'num-s',
          gupshupAppId: 'app-own-s',
          gupshupAuth: 'customer_secret',
        },
      ]);
      ownAuth.verify.mockResolvedValue({
        auth: { kind: 'api_key', value: 'new-key-0001' },
        minted: null,
        profile: {},
      });
      jest
        .spyOn(service as never, 'view' as never)
        .mockResolvedValue({} as never);
      await service.replaceGupshupCredential('num-own', {
        kind: 'api_key',
        value: 'new-key-0001',
      });
      expect(numberRepository.update.mock.calls.map((c) => c[0].id)).toEqual([
        'num-own',
        'num-2',
      ]);
    });

    it('changes nothing when Gupshup refuses', async () => {
      numberRepository.findOne.mockResolvedValueOnce(OWN_ROW);
      ownAuth.verify.mockRejectedValueOnce(
        new BadRequestException({ errorCode: 'gupshup_own_wrong_key' }),
      );
      await expect(
        service.replaceGupshupCredential('num-own', {
          kind: 'api_key',
          value: 'fake-wrong-key-0001',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(numberRepository.update).not.toHaveBeenCalled();
    });

    it("refuses a number that isn't on an own account", async () => {
      numberRepository.findOne.mockResolvedValueOnce({
        ...OWN_ROW,
        provider: 'gupshup',
      });
      await expect(
        service.replaceGupshupCredential('num-own', {
          kind: 'api_key',
          value: 'x'.repeat(10),
        }),
      ).rejects.toMatchObject({
        response: { errorCode: 'gupshup_own_not_own' },
      });
    });
  });

  describe('the secret expiry date', () => {
    const now = new Date('2026-12-04T10:00:00Z');
    it('is the end of the day typed, for a secret only', () => {
      expect(
        secretExpiry('customer_secret', '2027-02-28', now)?.toISOString(),
      ).toBe('2027-02-28T23:59:59.000Z');
      expect(secretExpiry('api_key', undefined, now)).toBeNull();
    });
    it('is required for a secret, and must be after today', () => {
      expect(() => secretExpiry('customer_secret', undefined, now)).toThrow(
        BadRequestException,
      );
      expect(() => secretExpiry('customer_secret', '2026-12-03', now)).toThrow(
        BadRequestException,
      );
      expect(() => secretExpiry('customer_secret', '28/02/2027', now)).toThrow(
        BadRequestException,
      );
    });
  });

  describe("Ally admins' expiry alert", () => {
    const now = new Date('2026-12-04T10:00:00Z');
    const row = (daysLeft: number, alert: string | null = null) => ({
      id: 'num-own',
      display_phone_number: '+91 78350 39205',
      gupshup_secret_expires_at: new Date(now.getTime() + daysLeft * DAY),
      gupshup_secret_alert: alert,
      chatbot_name: 'Sukoon Clinic',
    });

    it('asks only for secrets within 14 days, never an already-expired alert', async () => {
      await service.alertGupshupSecretExpiry(now);
      const [sql, params] = numberRepository.query.mock.calls[0];
      expect(sql).toMatch(/gupshup_auth = 'customer_secret'/);
      expect(sql).toMatch(/IS DISTINCT FROM 'expired'/);
      expect(params[0].getTime()).toBe(now.getTime() + GUPSHUP_SECRET_WARN_MS);
    });

    it('warns once, 14 days ahead, naming the assistant and number, never a key', async () => {
      numberRepository.query.mockResolvedValueOnce([row(10)]);
      await expect(service.alertGupshupSecretExpiry(now)).resolves.toBe(1);
      const text = slack.sendMessage.mock.calls[0][0];
      expect(text).toContain(
        '"Sukoon Clinic" (+91 78350 39205) expires on 2026-12-14',
      );
      expect(text).not.toMatch(/secret-|enc:/);
      expect(numberRepository.update).toHaveBeenCalledWith(
        { id: 'num-own' },
        { gupshupSecretAlert: 'expiring' },
      );
      numberRepository.query.mockResolvedValueOnce([row(9, 'expiring')]);
      await expect(service.alertGupshupSecretExpiry(now)).resolves.toBe(0);
    });

    it('says so again when it has expired', async () => {
      numberRepository.query.mockResolvedValueOnce([row(-1, 'expiring')]);
      await service.alertGupshupSecretExpiry(now);
      expect(slack.sendMessage.mock.calls[0][0]).toMatch(
        /expired on .* stopped answering/,
      );
      expect(numberRepository.update).toHaveBeenCalledWith(
        { id: 'num-own' },
        { gupshupSecretAlert: 'expired' },
      );
    });

    it('a failed Slack message is tried again next day (nothing marked)', async () => {
      numberRepository.query.mockResolvedValueOnce([row(5)]);
      slack.sendMessage.mockRejectedValueOnce(new Error('slack down'));
      await expect(service.alertGupshupSecretExpiry(now)).resolves.toBe(0);
      expect(numberRepository.update).not.toHaveBeenCalled();
    });
  });
});
