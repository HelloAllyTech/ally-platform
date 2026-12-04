import { WhatsAppBusinessNumberService } from '../whatsapp-business-number.service';
import { WaBusinessNumberSource } from '../../enum/whatsapp.enum';

/**
 * WA-G §5: a Gupshup number's credentials name its provider and app; a Meta number's are exactly
 * what they were. Connecting a Gupshup number, and wiping it on disconnect.
 */
describe('WA-G WhatsAppBusinessNumberService and Gupshup numbers', () => {
  const META_ROW = {
    id: 'num-meta',
    phoneNumberId: '106540352242922',
    wabaId: '102290129340398',
    accessTokenEnc: 'enc:meta-token',
    provider: 'meta',
    gupshupAppId: null,
    webhookSecretEnc: null,
  };
  const GUPSHUP_ROW = {
    id: 'num-gs',
    phoneNumberId: '105523045970845',
    wabaId: '116676371511027',
    accessTokenEnc: 'enc:sk_app',
    provider: 'gupshup',
    gupshupAppId: 'app-1',
    webhookSecretEnc: 'enc:secret',
    gupshupSubscriptionId: 'sub-ally',
    connectorId: null,
  };

  let numberRepository: Record<string, jest.Mock>;
  let connectors: Record<string, jest.Mock>;
  let gupshup: { deleteSubscription: jest.Mock };
  let service: WhatsAppBusinessNumberService;
  const cipher = {
    decrypt: jest.fn(async (stored: string) => stored.replace(/^enc:/, '')),
    encrypt: jest.fn(async (plain: string) => `enc:${plain}`),
    configured: true,
  };

  beforeEach(() => {
    numberRepository = {
      findOne: jest.fn(),
      save: jest.fn(async (row) => ({ ...row, id: 'num-new' })),
      create: jest.fn((row) => row),
      update: jest.fn(async () => undefined),
      softDelete: jest.fn(async () => undefined),
    };
    connectors = { create: jest.fn(async () => ({ id: 'connector-9' })) };
    gupshup = { deleteSubscription: jest.fn(async () => undefined) };
    service = new WhatsAppBusinessNumberService(
      numberRepository as never,
      {} as never,
      {} as never,
      {} as never,
      cipher as never,
      { isPlatformAdmin: jest.fn(async () => true) } as never,
      connectors as never,
      { whatsapp: {} } as never,
      gupshup as never,
    );
  });

  it("a Meta number's credentials are exactly as before: no provider, no app", async () => {
    numberRepository.findOne.mockResolvedValueOnce(META_ROW);
    const creds = await service.credentialsFor('num-meta');
    expect(creds).toStrictEqual({
      phoneNumberId: '106540352242922',
      businessAccountId: '102290129340398',
      accessToken: 'meta-token',
    });
  });

  it("a Gupshup number's credentials name Gupshup and its app", async () => {
    numberRepository.findOne.mockResolvedValueOnce(GUPSHUP_ROW);
    expect(await service.credentialsFor('num-gs')).toStrictEqual({
      phoneNumberId: '105523045970845',
      businessAccountId: '116676371511027',
      accessToken: 'sk_app',
      provider: 'gupshup',
      appId: 'app-1',
    });
  });

  it("reads a Gupshup number's webhook secret, and none for a Meta number", async () => {
    expect(await service.webhookSecretFor(GUPSHUP_ROW as never)).toBe('secret');
    expect(await service.webhookSecretFor(META_ROW as never)).toBeUndefined();
  });

  it('connects a Gupshup number as a connected WhatsApp connector on the assistant', async () => {
    numberRepository.findOne.mockResolvedValueOnce(null);
    const row = await service.connectGupshup({
      chatbotId: 'bot-1',
      phoneNumberId: '105523045970845',
      wabaId: '116676371511027',
      gupshupAppId: 'app-1',
      appTokenEnc: 'enc:sk_app',
      webhookKey: 'key-from-setup',
      webhookSecretEnc: 'enc:secret',
      displayPhoneNumber: '917835039205',
      verifiedName: 'Sukoon Clinic',
      createdBy: 7,
    });
    expect(connectors.create).toHaveBeenCalledWith({
      type: 'whatsapp',
      name: 'WhatsApp 917835039205',
      chatbotId: 'bot-1',
      status: 'connected',
    });
    expect(row).toMatchObject({
      id: 'num-new',
      connectorId: 'connector-9',
      provider: 'gupshup',
      gupshupAppId: 'app-1',
      source: WaBusinessNumberSource.GUPSHUP,
      status: 'connected',
      // Stored as they came: already encrypted by the setup.
      accessTokenEnc: 'enc:sk_app',
      webhookSecretEnc: 'enc:secret',
      webhookKey: 'key-from-setup',
      appSecretEnc: null,
      createdBy: 7,
    });
    expect(cipher.encrypt).not.toHaveBeenCalled();
  });

  it('refuses a number already connected', async () => {
    numberRepository.findOne.mockResolvedValueOnce(META_ROW);
    await expect(
      service.connectGupshup({
        chatbotId: 'bot-1',
        phoneNumberId: '106540352242922',
      } as never),
    ).rejects.toThrow(/already connected/);
    expect(connectors.create).not.toHaveBeenCalled();
  });

  it('a disconnect stops Gupshup calling and wipes the token and secret', async () => {
    numberRepository.findOne.mockResolvedValueOnce(GUPSHUP_ROW);
    await service.disconnect('num-gs');
    // WA-G2: Ally's own subscription only, by its id.
    expect(gupshup.deleteSubscription).toHaveBeenCalledWith(
      'app-1',
      'sk_app',
      'sub-ally',
    );
    expect(numberRepository.update).toHaveBeenCalledWith(
      { id: 'num-gs' },
      expect.objectContaining({
        accessTokenEnc: '',
        appSecretEnc: null,
        webhookSecretEnc: null,
      }),
    );
    expect(numberRepository.softDelete).toHaveBeenCalledWith({ id: 'num-gs' });
  });

  it('wipes even when Gupshup cannot be reached', async () => {
    numberRepository.findOne.mockResolvedValueOnce(GUPSHUP_ROW);
    gupshup.deleteSubscription.mockRejectedValueOnce(new Error('timeout'));
    await service.disconnect('num-gs');
    expect(numberRepository.softDelete).toHaveBeenCalledWith({ id: 'num-gs' });
  });

  it('WA-G2: a number with no recorded subscription id removes nothing on the app, and still wipes', async () => {
    numberRepository.findOne.mockResolvedValueOnce({
      ...GUPSHUP_ROW,
      gupshupSubscriptionId: null,
    });
    await service.disconnect('num-gs');
    expect(gupshup.deleteSubscription).not.toHaveBeenCalled();
    expect(numberRepository.softDelete).toHaveBeenCalledWith({ id: 'num-gs' });
  });

  it("a Meta number's disconnect is as before: Gupshup isn't called, no secret field touched", async () => {
    numberRepository.findOne.mockResolvedValueOnce({
      ...META_ROW,
      connectorId: null,
    });
    await service.disconnect('num-meta');
    expect(gupshup.deleteSubscription).not.toHaveBeenCalled();
    expect(numberRepository.update).toHaveBeenCalledWith(
      { id: 'num-meta' },
      expect.not.objectContaining({ webhookSecretEnc: null }),
    );
  });
});
