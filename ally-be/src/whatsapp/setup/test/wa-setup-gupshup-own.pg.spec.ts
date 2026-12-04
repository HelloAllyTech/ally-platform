import { randomBytes, randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import { CryptoService } from 'src/common/service/crypto.service';
import { CreateWaMessageTemplates1991000000000 } from 'src/database/migrations/1991000000000-CreateWaMessageTemplates';
import { WhatsAppNumberProvider1992800000000 } from 'src/database/migrations/1992800000000-WhatsAppNumberProvider';
import { WhatsAppGupshupOwn1993720000000 } from 'src/database/migrations/1993720000000-WhatsAppGupshupOwn';
import { recordedWebhook } from '../../test/fixtures/recorded';
import { WhatsAppCredentialCipherService } from '../../service/whatsapp-credential-cipher.service';
import { GupshupOwnAuthService } from '../../provider/gupshup-own-auth.service';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
} from '../../shared-store/test/shared-store.pg';
import { WaSetupService } from '../wa-setup.service';

const APP = '07c7c72d-20e3-4ff9-a5a1-000000000002';
/** Made-up credentials, shaped like Gupshup's, never real ones. */
const API_KEY = 'fakeapikey'.padEnd(32, '0');
const SECRET = 'fake-customer-secret-0000000001';
const own = (name: string) => recordedWebhook(`gupshup/own/${name}`);
const httpError = (status: number) =>
  Object.assign(new Error(`HTTP ${status}`), { response: { status } });

/**
 * WA-G2: "I already use Gupshup" on real Postgres: the credential stored encrypted only after
 * Gupshup accepts it, the token minted once and shared, the other webhooks shown and removed only
 * on a yes, Ally's own subscription (or the URL to paste), the first message connecting the
 * number, and the business's blocked people kept opted out. Gupshup is a fake answering with
 * recorded responses.
 */
describePg('WA-G2 own Gupshup account setup (Postgres)', () => {
  let ds: DataSource;
  let cipher: WhatsAppCredentialCipherService;
  let selfServe: Record<string, jest.Mock>;
  let numbers: { connectGupshup: jest.Mock };
  let ledger: { recordKeyword: jest.Mock };
  let switchValue: string | undefined;
  let ownAuth: GupshupOwnAuthService;
  let service: WaSetupService;
  let numberId: string;
  const chatbotId = randomUUID();

  beforeAll(async () => {
    ds = await openTestDataSource();
    const runner = ds.createQueryRunner();
    for (const t of [
      'wa_number_setups',
      'wa_message_templates',
      'wa_business_numbers',
      'wa_messages',
      'wa_contacts',
      'connectors',
      'chatbots',
    ]) {
      await runner.query(`DROP TABLE IF EXISTS ${t}`);
    }
    await runner.query(
      `CREATE TABLE chatbots (id uuid PRIMARY KEY, name text)`,
    );
    await runner.query(
      `CREATE TABLE connectors (id uuid PRIMARY KEY, chatbot_id uuid, "deletedAt" timestamp NULL)`,
    );
    // wa_contacts with the columns and the per-number unique index the import relies on.
    await runner.query(`
      CREATE TABLE wa_contacts (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        phone_e164 varchar(64) NULL,
        phone_last4 varchar(4) NOT NULL,
        business_number_id uuid NULL,
        consent_status varchar(16) NOT NULL DEFAULT 'pending',
        opted_out_at timestamp NULL,
        first_seen_at timestamp NOT NULL,
        last_seen_at timestamp NOT NULL,
        message_count integer NOT NULL DEFAULT 0
      )`);
    await runner.query(`
      CREATE UNIQUE INDEX uq_wa_contacts_phone_number ON wa_contacts (phone_e164, business_number_id)
        WHERE business_number_id IS NOT NULL`);
    await runner.query(`
      CREATE TABLE wa_messages (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), contact_id uuid,
        direction varchar(16), "createdAt" timestamp NOT NULL DEFAULT now())`);
    await runner.query(`
      CREATE TABLE wa_business_numbers (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        phone_number_id varchar(64) NOT NULL,
        waba_id varchar(64) NOT NULL,
        access_token_enc text NOT NULL,
        connector_id uuid NULL,
        "deletedAt" timestamp NULL
      )`);
    await new CreateWaMessageTemplates1991000000000().up(runner);
    await new WhatsAppNumberProvider1992800000000().up(runner);
    await new WhatsAppGupshupOwn1993720000000().up(runner);
    await runner.query(
      `INSERT INTO chatbots (id, name) VALUES ($1, 'Sukoon Clinic')`,
      [chatbotId],
    );
    await runner.release();
  });

  afterAll(async () => {
    if (ds) {
      for (const t of [
        'wa_number_setups',
        'wa_message_templates',
        'wa_business_numbers',
        'wa_messages',
        'wa_contacts',
        'connectors',
        'chatbots',
      ]) {
        await ds.query(`DROP TABLE IF EXISTS ${t}`);
      }
    }
    await closeTestDataSource(ds);
  });

  beforeEach(async () => {
    await ds.query(`DELETE FROM wa_number_setups`);
    await ds.query(`DELETE FROM wa_contacts`);
    await ds.query(`DELETE FROM wa_business_numbers`);
    numberId = randomUUID();
    const key = randomBytes(32).toString('hex');
    const appConfig = {
      whatsapp: { credentialsEncryptionKey: key },
      api: { baseUrl: 'https://api.example.test/' },
    } as never;
    cipher = new WhatsAppCredentialCipherService(
      new CryptoService(appConfig),
      appConfig,
    );
    selfServe = {
      mintAppToken: jest.fn(async () => ({
        token: own('app-token').token,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      })),
      appProfile: jest.fn(async () => ({
        phone: '917835039205',
        wabaName: 'Sukoon Clinic',
        wabaId: '116676371511027',
        businessName: 'Sukoon Health Pvt Ltd',
      })),
      listSubscriptions: jest.fn(async () =>
        own('subscription-list').subscriptions.map(
          (s: Record<string, unknown>) => ({
            id: String(s.id),
            url: String(s.url),
            tag: s.tag,
            version: s.version,
            active: true,
          }),
        ),
      ),
      subscribeV3: jest.fn(async () => ({
        subscriptionId: own('subscription').subscription.id,
      })),
      deleteSubscription: jest.fn(async () => undefined),
      hasApprovedTemplate: jest.fn(async () => true),
      blockedPhones: jest.fn(async () =>
        own('blocklist').data.map((d: { wa_id: string }) => d.wa_id),
      ),
    };
    numbers = { connectGupshup: jest.fn(async () => ({ id: numberId })) };
    ledger = { recordKeyword: jest.fn(async () => undefined) };
    switchValue = 'true';
    ownAuth = new GupshupOwnAuthService(ds, cipher, selfServe as never);
    service = new WaSetupService(
      ds,
      {
        assert: jest.fn(async () => undefined),
        assertPlatformAdmin: jest.fn(),
      } as never,
      cipher,
      numbers as never,
      { configured: false } as never,
      appConfig,
      { get: () => switchValue } as never,
      { sendMessage: jest.fn() } as never,
      ownAuth,
      selfServe as never,
      ledger as never,
    );
  });

  const row = async () =>
    (
      await ds.query(`SELECT * FROM wa_number_setups WHERE chatbot_id = $1`, [
        chatbotId,
      ])
    )[0];
  const startAndCheck = async (
    kind: 'api_key' | 'customer_secret' = 'api_key',
  ) => {
    await service.start(chatbotId, { route: 'gupshup_own' });
    return service.checkGupshupOwn(chatbotId, {
      appId: APP,
      kind,
      value: kind === 'api_key' ? API_KEY : SECRET,
      expiresOn: kind === 'customer_secret' ? '2099-02-28' : undefined,
    });
  };

  describe('starting', () => {
    it('is closed until the switch is on (SF1 first)', async () => {
      switchValue = undefined;
      expect(service.gupshupOwnAvailable()).toBe(false);
      await expect(
        service.start(chatbotId, { route: 'gupshup_own' }),
      ).rejects.toMatchObject({
        response: { errorCode: 'setup_gupshup_own_off' },
      });
    });

    it('starts on "Enter your Gupshup app\'s details", with a webhook key and secret', async () => {
      const view = await service.start(chatbotId, { route: 'gupshup_own' });
      expect(view.steps.business).toMatchObject({
        state: 'needs_you',
        reason: 'own_gupshup_details',
      });
      expect(view.gupshupOwn).toMatchObject({
        checked: false,
        subscribeMode: null,
      });
      const stored = await row();
      expect(stored.webhook_secret_enc).toMatch(/^waenc:v1:/);
      expect(stored.webhook_key).toMatch(/^[A-Za-z0-9_-]{32}$/);
    });
  });

  describe('"Check with Gupshup"', () => {
    it('keeps an accepted API key encrypted, and shows the number and names', async () => {
      const { found, setup } = await startAndCheck('api_key');
      expect(found).toEqual({
        number: '917835039205',
        name: 'Sukoon Clinic',
        business: 'Sukoon Health Pvt Ltd',
      });
      const stored = await row();
      expect(stored.gupshup_app_id).toBe(APP);
      expect(stored.gupshup_auth).toBe('api_key');
      expect(stored.app_token_enc).toMatch(/^waenc:v1:/);
      expect(await cipher.decrypt(stored.app_token_enc, 'k')).toBe(API_KEY);
      expect(stored.waba_id).toBe('116676371511027');
      expect(JSON.stringify(stored)).not.toContain(API_KEY);
      // The screen sees where it is, never the key or the app id.
      expect(setup.gupshupOwn).toMatchObject({
        checked: true,
        auth: 'api_key',
      });
      expect(JSON.stringify(setup)).not.toContain(API_KEY);
      expect(JSON.stringify(setup)).not.toContain(APP);
      expect(selfServe.mintAppToken).not.toHaveBeenCalled();
    });

    it("a Customer Secret mints a token, kept encrypted with its expiry and the secret's date", async () => {
      await startAndCheck('customer_secret');
      const stored = await row();
      expect(selfServe.mintAppToken).toHaveBeenCalledWith(APP, SECRET);
      expect(stored.gupshup_auth).toBe('customer_secret');
      expect(await cipher.decrypt(stored.app_token_enc, 'k')).toBe(SECRET);
      expect(await cipher.decrypt(stored.gupshup_token_enc, 't')).toBe(
        own('app-token').token,
      );
      expect(
        new Date(stored.gupshup_token_expires_at).getTime(),
      ).toBeGreaterThan(Date.now());
      expect(new Date(stored.gupshup_secret_expires_at).toISOString()).toBe(
        '2099-02-28T23:59:59.000Z',
      );
      expect(JSON.stringify(stored)).not.toContain(SECRET);
    });

    it('a secret needs its expiry date', async () => {
      await service.start(chatbotId, { route: 'gupshup_own' });
      await expect(
        service.checkGupshupOwn(chatbotId, {
          appId: APP,
          kind: 'customer_secret',
          value: SECRET,
        }),
      ).rejects.toMatchObject({
        response: { errorCode: 'gupshup_own_expiry' },
      });
    });

    it.each([
      [401, 'gupshup_own_wrong_key'],
      [400, 'gupshup_own_wrong_app'],
      [503, 'gupshup_own_unreachable'],
    ])(
      'Gupshup answering %s is "%s", and nothing is kept',
      async (status, code) => {
        selfServe.appProfile.mockRejectedValueOnce(httpError(status));
        await service.start(chatbotId, { route: 'gupshup_own' });
        await expect(
          service.checkGupshupOwn(chatbotId, {
            appId: APP,
            kind: 'api_key',
            value: API_KEY,
          }),
        ).rejects.toMatchObject({ response: { errorCode: code } });
        const stored = await row();
        expect(stored.app_token_enc).toBeNull();
        expect(stored.gupshup_app_id).toBeNull();
      },
    );

    it('an app already connected to an assistant is refused', async () => {
      await ds.query(
        `INSERT INTO wa_business_numbers (phone_number_id, waba_id, access_token_enc, provider,
            gupshup_app_id, gupshup_auth)
         VALUES ('105523045970845', '1', 'x', 'gupshup_own', $1, 'api_key')`,
        [APP],
      );
      await expect(startAndCheck()).rejects.toMatchObject({
        response: { errorCode: 'gupshup_own_taken' },
      });
    });
  });

  describe('what happens to the current setup (§3)', () => {
    beforeEach(async () => {
      await startAndCheck();
    });

    it("lists the app's other webhooks by host only, never Ally's own", async () => {
      // Ally's own, matched by URL before it has an id.
      const stored = await row();
      selfServe.listSubscriptions.mockResolvedValueOnce([
        {
          id: '77',
          url: 'https://crm.example-clinic.in/hooks/gupshup?token=abc',
          active: true,
        },
        {
          id: '9031',
          url: `https://api.example.test/api/v1/webhook/whatsapp/gupshup/${stored.webhook_key}`,
          active: true,
        },
      ]);
      await expect(service.gupshupOwnWebhooks(chatbotId)).resolves.toEqual({
        others: [{ id: '77', place: 'crm.example-clinic.in' }],
      });
    });

    it("says it can't see them when Gupshup won't list them", async () => {
      selfServe.listSubscriptions.mockRejectedValueOnce(httpError(404));
      await expect(service.gupshupOwnWebhooks(chatbotId)).resolves.toEqual({
        others: null,
      });
    });

    it('removes another webhook only with an explicit yes, by its id', async () => {
      await expect(
        service.removeGupshupOwnWebhook(chatbotId, {
          subscriptionId: '77',
          confirm: false,
        }),
      ).rejects.toMatchObject({
        response: { errorCode: 'gupshup_own_remove_confirm' },
      });
      expect(selfServe.deleteSubscription).not.toHaveBeenCalled();

      await service.removeGupshupOwnWebhook(chatbotId, {
        subscriptionId: '77',
        confirm: true,
      });
      expect(selfServe.deleteSubscription).toHaveBeenCalledTimes(1);
      expect(selfServe.deleteSubscription).toHaveBeenCalledWith(
        APP,
        { kind: 'api_key', value: API_KEY },
        '77',
      );
      const stored = await row();
      expect(stored.answers.gupshupOwn.removed).toEqual([
        expect.objectContaining({ id: '77', place: 'crm.example-clinic.in' }),
      ]);
    });

    it("never removes one Gupshup doesn't list for this app, or Ally's own", async () => {
      await expect(
        service.removeGupshupOwnWebhook(chatbotId, {
          subscriptionId: '12345',
          confirm: true,
        }),
      ).rejects.toMatchObject({
        response: { errorCode: 'gupshup_own_remove_unknown' },
      });
      await await ds.query(
        `UPDATE wa_number_setups SET gupshup_subscription_id = '9031' WHERE chatbot_id = $1`,
        [chatbotId],
      );
      await expect(
        service.removeGupshupOwnWebhook(chatbotId, {
          subscriptionId: '9031',
          confirm: true,
        }),
      ).rejects.toMatchObject({
        response: { errorCode: 'gupshup_own_remove_unknown' },
      });
      expect(selfServe.deleteSubscription).not.toHaveBeenCalled();
    });
  });

  describe('"Connect"', () => {
    beforeEach(async () => {
      await startAndCheck();
    });

    it("needs the owner's confirmation that nothing else answers", async () => {
      await expect(
        service.connectGupshupOwn(chatbotId, { otherSystemOff: false }),
      ).rejects.toMatchObject({
        response: { errorCode: 'gupshup_own_confirm' },
      });
      expect(selfServe.subscribeV3).not.toHaveBeenCalled();
    });

    it("adds Ally's v3 webhook once, keeps its id, and the checklist says it's already live", async () => {
      const result = await service.connectGupshupOwn(chatbotId, {
        otherSystemOff: true,
      });
      expect(result.mode).toBe('api');
      expect(result.callbackUrl).toBeNull();
      const stored = await row();
      const [appId, auth, sub] = selfServe.subscribeV3.mock.calls[0];
      expect([appId, auth]).toEqual([APP, { kind: 'api_key', value: API_KEY }]);
      expect(sub.url).toBe(
        `https://api.example.test/api/v1/webhook/whatsapp/gupshup/${stored.webhook_key}`,
      );
      expect(sub.secret).toBe(
        await cipher.decrypt(stored.webhook_secret_enc, 's'),
      );
      expect(stored.gupshup_subscription_id).toBe('9031');
      expect(stored.subscribe_mode).toBe('api');
      expect(result.setup.steps).toMatchObject({
        business: { state: 'done', reason: 'already_live' },
        number: { state: 'done', reason: 'already_live' },
        display_name: { state: 'done', reason: 'already_live' },
        assistant: { state: 'needs_you', reason: 'test_message' },
        templates: { state: 'done' },
        payment: { state: 'not_yet', reason: 'not_needed_now' },
      });
      expect(stored.answers.gupshupOwn.otherSystemOffAt).toBeTruthy();

      await service.connectGupshupOwn(chatbotId, { otherSystemOff: true });
      expect(selfServe.subscribeV3).toHaveBeenCalledTimes(1);
    });

    it('with no approved template, the templates step needs the owner', async () => {
      selfServe.hasApprovedTemplate.mockResolvedValueOnce(false);
      const { setup } = await service.connectGupshupOwn(chatbotId, {
        otherSystemOff: true,
      });
      expect(setup.steps.templates).toMatchObject({
        state: 'needs_you',
        reason: 'templates_none',
      });
    });

    it('when Gupshup has no subscription call, gives the owner the URL to paste (and again on resume)', async () => {
      selfServe.subscribeV3.mockRejectedValueOnce(httpError(404));
      const first = await service.connectGupshupOwn(chatbotId, {
        otherSystemOff: true,
      });
      const stored = await row();
      expect(first.mode).toBe('manual');
      expect(first.callbackUrl).toBe(
        `https://api.example.test/api/v1/webhook/whatsapp/gupshup/${stored.webhook_key}`,
      );
      expect(stored.subscribe_mode).toBe('manual');
      expect(stored.gupshup_subscription_id).toBeNull();
      expect(first.setup.gupshupOwn?.subscribeMode).toBe('manual');
      const again = await service.connectGupshupOwn(chatbotId, {
        otherSystemOff: true,
      });
      expect(again.callbackUrl).toBe(first.callbackUrl);
      expect(selfServe.subscribeV3).toHaveBeenCalledTimes(1);
    });

    it('Gupshup failing otherwise is "unreachable", and nothing is marked', async () => {
      selfServe.subscribeV3.mockRejectedValueOnce(httpError(500));
      await expect(
        service.connectGupshupOwn(chatbotId, { otherSystemOff: true }),
      ).rejects.toMatchObject({
        response: { errorCode: 'gupshup_own_unreachable' },
      });
      expect((await row()).subscribed_at).toBeNull();
    });
  });

  describe('the first message, and stopping', () => {
    it("connects the number as an own-account number with Ally's subscription, and keeps blocked people opted out", async () => {
      await startAndCheck('customer_secret');
      await service.connectGupshupOwn(chatbotId, { otherSystemOff: true });
      // Someone already blocked who had written before: opted out too, once.
      await ds.query(
        `INSERT INTO wa_contacts (phone_e164, phone_last4, business_number_id, consent_status,
            first_seen_at, last_seen_at)
         VALUES ('919811122233', '2233', $1, 'granted', now(), now())`,
        [numberId],
      );
      const setupRow = (await service.findByWebhookKey(
        (await row()).webhook_key,
      ))!;
      expect(setupRow).toBeTruthy();
      await service.connectFromMessage(setupRow, {
        phoneNumberId: '105523045970845',
        displayPhoneNumber: '917835039205',
        wabaId: '116676371511027',
      });
      const stored = await row();
      expect(numbers.connectGupshup).toHaveBeenCalledWith(
        expect.objectContaining({
          gupshupAppId: APP,
          appTokenEnc: stored.app_token_enc,
          subscriptionId: '9031',
          own: {
            auth: 'customer_secret',
            secretExpiresAt: stored.gupshup_secret_expires_at,
            tokenEnc: stored.gupshup_token_enc,
            tokenExpiresAt: stored.gupshup_token_expires_at,
          },
        }),
      );
      expect(stored.steps.payment).toMatchObject({
        state: 'done',
        reason: 'paid_by_gupshup',
      });
      // The import runs after the message is answered.
      await new Promise((r) => setTimeout(r, 50));
      const contacts = await ds.query(
        `SELECT phone_e164, consent_status, opted_out_at FROM wa_contacts
          WHERE business_number_id = $1 ORDER BY phone_e164`,
        [numberId],
      );
      expect(
        contacts.map((c: { phone_e164: string; consent_status: string }) => [
          c.phone_e164,
          c.consent_status,
        ]),
      ).toEqual([
        ['919811122233', 'opted_out'],
        ['919844455566', 'opted_out'],
      ]);
      expect(
        contacts.every((c: { opted_out_at: Date | null }) => c.opted_out_at),
      ).toBe(true);
      expect(ledger.recordKeyword).toHaveBeenCalledTimes(2);
    });

    it("stopping removes only Ally's subscription, by its id, and frees the app for a new setup", async () => {
      await startAndCheck();
      await service.connectGupshupOwn(chatbotId, { otherSystemOff: true });
      await service.cancel(chatbotId);
      expect(selfServe.deleteSubscription).toHaveBeenCalledTimes(1);
      expect(selfServe.deleteSubscription).toHaveBeenCalledWith(
        APP,
        { kind: 'api_key', value: API_KEY },
        '9031',
      );
      await expect(startAndCheck()).resolves.toBeTruthy();
    });
  });

  describe('the token from a Customer Secret', () => {
    const holder = async () => {
      const r = await row();
      return {
        table: 'wa_number_setups' as const,
        id: r.id,
        appId: APP,
        kind: 'customer_secret' as const,
        credentialEnc: r.app_token_enc,
        tokenEnc: r.gupshup_token_enc,
        tokenExpiresAt: r.gupshup_token_expires_at,
      };
    };

    it('is reused while it has more than an hour left', async () => {
      await startAndCheck('customer_secret');
      selfServe.mintAppToken.mockClear();
      const auth = await ownAuth.authFor(await holder());
      expect(auth).toEqual({ kind: 'bearer', value: own('app-token').token });
      expect(selfServe.mintAppToken).not.toHaveBeenCalled();
    });

    it('is replaced an hour early, once, however many ask at the same time', async () => {
      await startAndCheck('customer_secret');
      await ds.query(
        `UPDATE wa_number_setups SET gupshup_token_expires_at = now() + interval '30 minutes'`,
      );
      selfServe.mintAppToken.mockClear();
      selfServe.mintAppToken.mockImplementation(async () => {
        await new Promise((r) => setTimeout(r, 30));
        return {
          token: 'eyJnew.token.value',
          expiresAt: new Date(Date.now() + 86_400_000),
        };
      });
      const stale = await holder();
      const results = await Promise.all(
        [1, 2, 3].map(() => ownAuth.authFor(stale)),
      );
      expect(selfServe.mintAppToken).toHaveBeenCalledTimes(1);
      expect(new Set(results.map((r) => r.value))).toEqual(
        new Set(['eyJnew.token.value']),
      );
      const stored = await row();
      expect(await cipher.decrypt(stored.gupshup_token_enc, 't')).toBe(
        'eyJnew.token.value',
      );
    });
  });
});
